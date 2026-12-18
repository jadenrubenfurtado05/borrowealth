import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole, requireKyc } from "../middleware/auth.js";
import { Assessment, LoanMeta } from "../models.js";
import { ensureWallet, currentChainKey, nameDirectory } from "../lib/platform.js";
import * as chain from "../lib/chain.js";
import { tierFor } from "../lib/rules.js";
import { ledger } from "../lib/describe.js";
import { aiCall } from "../lib/ai.js";
import { wrap, parse, HttpError } from "./util.js";

const r = Router();
r.use(requireAuth, requireRole("borrower"));

const GRADES = [
  "A-Very Low Risk", "B-Very Low Risk", "C-Very Low Risk", "D-Very Low Risk", "E-Low Risk", "F-Low Risk",
  "G-Low Risk", "H-Medium Risk", "I-Medium Risk", "J-High Risk", "K-High Risk", "L-Very High Risk", "M-Very High Risk",
  "Not Scored: Sufficient History Not Available", "Not Scored: Not Enough Info available on the customer",
];

const int = (msg) => z.coerce.number({ invalid_type_error: msg }).int(msg).min(0, msg);

const formSchema = z.object({
  amount: z.coerce.number({ invalid_type_error: "Enter the loan amount" }).int("Whole rupees only").min(5000, "Minimum loan is ₹5,000").max(1_000_000, "Maximum loan is ₹10,00,000"),
  assetValue: z.coerce.number({ invalid_type_error: "Enter the value of what you're buying" }).positive("Enter the value of what you're buying"),
  tenureMonths: z.coerce.number({ invalid_type_error: "Choose a repayment period" }).int().min(3, "Choose a repayment period").max(36),
  purpose: z.string().trim().min(3, "Tell lenders what the loan is for").max(80),
  monthlyIncome: z.coerce.number({ invalid_type_error: "Enter your monthly income" }).positive("Enter your monthly income"),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your date of birth"),
  employmentType: z.enum(["Salaried", "Self employed", "Not declared"], { errorMap: () => ({ message: "Choose your employment type" }) }),
  docs: z.object({ voterId: z.boolean().default(false), drivingLicence: z.boolean().default(false), passport: z.boolean().default(false) }).default({}),
  hasBureau: z.boolean({ required_error: "Tell us whether you have a credit bureau record" }),
  bureau: z.object({
    score: z.coerce.number({ invalid_type_error: "Enter your bureau score" }).int().min(300, "Bureau scores run from 300 to 900").max(900, "Bureau scores run from 300 to 900"),
    grade: z.enum(GRADES, { errorMap: () => ({ message: "Choose your bureau risk grade" }) }),
    totalAccounts: int("Enter how many credit accounts you've had"),
    activeAccounts: int("Enter how many accounts are still active"),
    overdueAccounts: int("Enter how many accounts are overdue (0 if none)"),
    outstandingBalance: int("Enter your outstanding balance (0 if none)"),
    sanctionedAmount: int("Enter your total sanctioned credit"),
    existingEmi: int("Enter your existing monthly EMIs (0 if none)"),
    newAccounts6m: int("Enter new accounts opened in the last 6 months (0 if none)"),
    missedPayments6m: int("Enter missed payments in the last 6 months (0 if none)"),
    enquiries: int("Enter recent credit enquiries (0 if none)"),
    historyYears: int("Enter the years of credit history"),
    historyMonths: z.coerce.number({ invalid_type_error: "Enter months (0-11)" }).int().min(0).max(11, "Months must be 0-11"),
  }).optional(),
}).superRefine((f, ctx) => {
  if (f.assetValue < f.amount) ctx.addIssue({ path: ["assetValue"], code: "custom", message: "The value can't be less than the loan amount" });
  const dob = new Date(f.dateOfBirth);
  const age = (Date.now() - dob.getTime()) / (365.25 * 86400000);
  if (!(age >= 18 && age <= 75)) ctx.addIssue({ path: ["dateOfBirth"], code: "custom", message: "You must be between 18 and 75 years old" });
  if (f.hasBureau) {
    const b = f.bureau;
    if (!b) return ctx.addIssue({ path: ["bureau"], code: "custom", message: "Fill in your credit history details" });
    if (b.activeAccounts > b.totalAccounts) ctx.addIssue({ path: ["bureau", "activeAccounts"], code: "custom", message: "Active accounts can't exceed total accounts" });
    if (b.overdueAccounts > b.activeAccounts) ctx.addIssue({ path: ["bureau", "overdueAccounts"], code: "custom", message: "Overdue accounts can't exceed active accounts" });
  }
});

const ddmmyy = (unix) => {
  const d = new Date(unix * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCFullYear() % 100)}`;
};
const isoToDdmmyy = (iso) => { const [y, m, d] = iso.split("-"); return `${d}-${m}-${y.slice(2)}`; };
const ym = (months) => `${Math.floor(months / 12)}yrs ${months % 12}mon`;

/** Form fields -> the L&T-schema payload the AI service expects. */
function toAiPayload(f, now, history) {
  const b = f.hasBureau ? f.bureau : null;
  const histM = b ? b.historyYears * 12 + b.historyMonths : 0;
  return {
    disbursed_amount: f.amount,
    asset_cost: f.assetValue,
    tenure_months: f.tenureMonths,
    monthly_income: f.monthlyIncome,
    date_of_birth: isoToDdmmyy(f.dateOfBirth),
    application_date: ddmmyy(now),
    employment_type: f.employmentType === "Not declared" ? null : f.employmentType,
    aadhar_flag: 1, pan_flag: 1,                                   // both verified in KYC
    voterid_flag: f.docs.voterId ? 1 : 0, driving_flag: f.docs.drivingLicence ? 1 : 0, passport_flag: f.docs.passport ? 1 : 0,
    bureau_score: b ? b.score : 0,
    bureau_description: b ? b.grade : "No Bureau History Available",
    pri_no_of_accts: b?.totalAccounts || 0, pri_active_accts: b?.activeAccounts || 0, pri_overdue_accts: b?.overdueAccounts || 0,
    pri_current_balance: b?.outstandingBalance || 0, pri_sanctioned_amount: b?.sanctionedAmount || 0,
    pri_disbursed_amount: b?.sanctionedAmount || 0, primary_instal_amt: b?.existingEmi || 0,
    new_accts_last_6m: b?.newAccounts6m || 0, delinquent_accts_last_6m: b?.missedPayments6m || 0,
    no_of_inquiries: b?.enquiries || 0,
    credit_history_length: ym(histM),
    average_acct_age: ym(Math.floor(histM / 2)),                    // approximation: half the history length
    platform_history: history,
  };
}

async function borrowerView(user) {
  await ensureWallet(user);
  const key = await currentChainKey();
  const [state, onChain, dir, latest, metas] = await Promise.all([
    chain.readState(), chain.readBorrower(user.wallet.address), nameDirectory(),
    Assessment.findOne({ user: user._id }).sort({ createdAt: -1 }),
    LoanMeta.find({ chainKey: key, borrower: user._id }),
  ]);
  const purposeOf = new Map(metas.map((m) => [m.loanId, m.purpose]));
  const a = user.wallet.address.toLowerCase();
  const loans = state.loans.filter((l) => l.borrower.toLowerCase() === a).map((l) => ({
    ...l, purpose: purposeOf.get(l.id) || "Personal loan",
    lenders: l.lenders.map((x) => ({ ...x, name: dir.nameOf(x.address) })),
    schedule: l.startTime ? chain.schedule(state, l) : [],
    payment: l.status === 2 ? chain.paymentClass(l, state.now, onChain) : null,
  })).reverse();
  const myLoanIds = new Set(loans.map((l) => l.id));
  return {
    chainNow: state.now,
    periodSeconds: chain.PERIOD(),
    wallet: { address: user.wallet.address, balanceInr: await chain.balanceInr(user.wallet.address) },
    onChain: onChain.registered ? onChain : null,
    timeline: onChain.registered ? chain.trustTimeline(state, user.wallet.address, onChain.blacklisted) : [],
    loans,
    activeLoan: loans.find((l) => l.status === 2) || null,
    pendingLoan: loans.find((l) => l.status === 0 || l.status === 1) || null,
    latestAssessment: latest && latest.chainKey === key ? {
      id: latest._id.toString(), createdAt: latest.createdAt, recorded: Boolean(latest.recordedTx),
      recordedTx: latest.recordedTx, result: latest.result, form: latest.request?.form || null,
    } : null,
    ledger: ledger(state.events, dir.nameOf, (e) =>
      (e.args.borrower && e.args.borrower.toLowerCase() === a) || (e.args.loanId && myLoanIds.has(e.args.loanId)), 25),
  };
}

r.get("/dashboard", wrap(async (req, res) => res.json(await borrowerView(req.user))));

r.post("/assess", requireKyc, wrap(async (req, res) => {
  const form = parse(formSchema, req.body);
  await ensureWallet(req.user);
  const key = await currentChainKey();
  const [state, onChain] = await Promise.all([chain.readState(), chain.readBorrower(req.user.wallet.address)]);
  if (onChain.activeLoanId) throw new HttpError(400, "You can re-assess once your current loan is closed.");
  const history = onChain.registered ? chain.platformHistory(state, req.user.wallet.address, onChain) : null;
  const payload = toAiPayload(form, state.now, history);
  const result = await aiCall("/v1/credit/assess", payload);
  const doc = await Assessment.create({ user: req.user._id, request: { form, payload }, result, chainKey: key });
  res.json({ id: doc._id.toString(), result, trustBefore: onChain.registered ? onChain.trustScore : null });
}));

r.post("/assessments/:id/record", requireKyc, wrap(async (req, res) => {
  const doc = await Assessment.findOne({ _id: req.params.id, user: req.user._id });
  if (!doc) throw new HttpError(404, "Assessment not found.");
  const latest = await Assessment.findOne({ user: req.user._id }).sort({ createdAt: -1 });
  if (latest._id.toString() !== doc._id.toString()) throw new HttpError(400, "Only your latest assessment can be recorded.");
  if (doc.recordedTx) throw new HttpError(400, "This assessment is already recorded.");
  await ensureWallet(req.user);
  const onChain = await chain.readBorrower(req.user.wallet.address);
  if (onChain.activeLoanId) throw new HttpError(400, "You can re-assess once your current loan is closed.");
  const r0 = doc.result;
  const rc = await chain.asOracle(({ bw }) =>
    bw.postAssessment(req.user.wallet.address, r0.ai_credit_score, r0.explanation_hash, Boolean(r0.review_required)));
  doc.recordedTx = rc.hash;
  doc.recordedAt = new Date();
  await doc.save();
  res.json(await borrowerView(req.user));
}));

r.post("/loans", requireKyc, wrap(async (req, res) => {
  const body = parse(z.object({
    amount: z.coerce.number({ invalid_type_error: "Enter an amount" }).int("Whole rupees only").min(5000, "Minimum loan is ₹5,000"),
    tenureMonths: z.coerce.number().int().min(3).max(36),
    purpose: z.string().trim().min(3, "Tell lenders what the loan is for").max(80),
  }), req.body);
  await ensureWallet(req.user);
  const key = await currentChainKey();
  const b = await chain.readBorrower(req.user.wallet.address);
  if (!b.registered) throw new HttpError(400, "Get your AI credit score first.");
  if (b.defaults > 0) throw new HttpError(400, "Borrowing is frozen after a default.");
  if (b.activeLoanId) throw new HttpError(400, "You already have a loan in progress.");
  if (tierFor(b.trustScore).tier === "E") throw new HttpError(400, "A Trust Score below 600 can't borrow yet.");
  if (body.amount > b.limitInr) throw new HttpError(400, `Your current limit is ₹${b.limitInr.toLocaleString("en-IN")}.`);
  const rc = await chain.asUser(req.user, ({ bw }) => bw.requestLoan(body.amount, body.tenureMonths));
  const ev = chain.parseEvents(rc).find((e) => e.name === "LoanRequested");
  const loanId = Number(ev.args.loanId);
  await LoanMeta.create({ chainKey: key, loanId, borrower: req.user._id, purpose: body.purpose, requestTx: rc.hash });
  res.status(201).json({ loanId, status: Number(ev.args.status), view: await borrowerView(req.user) });
}));

r.post("/loans/:id/pay", requireKyc, wrap(async (req, res) => {
  const id = Number(req.params.id);
  await ensureWallet(req.user);
  const state = await chain.readState();
  const loan = state.loans.find((l) => l.id === id);
  if (!loan || loan.borrower.toLowerCase() !== req.user.wallet.address.toLowerCase()) throw new HttpError(404, "Loan not found.");
  const bal = await chain.balanceInr(req.user.wallet.address);
  if (bal < loan.emiInr) throw new HttpError(400, `Your wallet has ₹${bal.toLocaleString("en-IN")} but the EMI is ₹${loan.emiInr.toLocaleString("en-IN")}. Add money first.`);
  await chain.asUser(req.user, ({ bw }) => bw.payEmi(id));
  res.json(await borrowerView(req.user));
}));

r.post("/loans/:id/cancel", requireKyc, wrap(async (req, res) => {
  await ensureWallet(req.user);
  await chain.asUser(req.user, ({ bw }) => bw.cancelLoan(Number(req.params.id)));
  res.json(await borrowerView(req.user));
}));

export { borrowerView };
export default r;
