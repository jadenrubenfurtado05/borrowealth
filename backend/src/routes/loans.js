import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole, requireKyc } from "../middleware/auth.js";
import { LoanMeta } from "../models.js";
import { ensureWallet, currentChainKey, nameDirectory } from "../lib/platform.js";
import * as chain from "../lib/chain.js";
import { ledger } from "../lib/describe.js";
import { wrap, parse, HttpError } from "./util.js";

const r = Router();
r.use(requireAuth);

/** Loans enriched with names, purposes and the borrower's live Trust Score. */
export async function enrichedLoans(state, viewerAddress) {
  const key = await currentChainKey();
  const [dir, metas] = await Promise.all([nameDirectory(), LoanMeta.find({ chainKey: key })]);
  const purposeOf = new Map(metas.map((m) => [m.loanId, m.purpose]));
  const trust = new Map();
  for (const l of state.loans) {
    const k = l.borrower.toLowerCase();
    if (!trust.has(k)) trust.set(k, (await chain.readBorrower(l.borrower)).trustScore);
  }
  const me = viewerAddress?.toLowerCase();
  return state.loans.map((l) => {
    const who = dir.get(l.borrower);
    const mine = l.lenders.find((x) => x.address.toLowerCase() === me);
    return {
      ...l,
      purpose: purposeOf.get(l.id) || "Personal loan",
      borrowerName: who?.name || `${l.borrower.slice(0, 6)}…${l.borrower.slice(-4)}`,
      borrowerTrustScore: trust.get(l.borrower.toLowerCase()),
      isMine: l.borrower.toLowerCase() === me,
      myContributionInr: mine?.amountInr || 0,
      lenders: l.lenders.map((x) => ({ ...x, name: dir.nameOf(x.address) })),
    };
  }).reverse();
}

r.get("/", wrap(async (req, res) => {
  if (req.user.role !== "admin") await ensureWallet(req.user);
  const state = await chain.readState();
  res.json({ chainNow: state.now, loans: await enrichedLoans(state, req.user.wallet?.address) });
}));

r.post("/:id/fund", requireRole("lender"), requireKyc, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { amount } = parse(z.object({
    amount: z.coerce.number({ invalid_type_error: "Enter an amount" }).int("Whole rupees only").positive("Enter an amount"),
  }), req.body);
  await ensureWallet(req.user);
  const state = await chain.readState();
  const loan = state.loans.find((l) => l.id === id);
  if (!loan) throw new HttpError(404, "Loan not found.");
  if (loan.status !== 1) throw new HttpError(400, "This loan isn't open for funding.");
  const remaining = loan.principalInr - loan.fundedInr;
  if (amount > remaining) throw new HttpError(400, `Only ₹${remaining.toLocaleString("en-IN")} is left to fund.`);
  if (amount < 5000 && amount !== remaining) throw new HttpError(400, "Minimum ₹5,000 unless you're funding the rest.");
  const bal = await chain.balanceInr(req.user.wallet.address);
  if (bal < amount) throw new HttpError(400, `Your wallet has ₹${bal.toLocaleString("en-IN")}. Add money first.`);
  const rc = await chain.asUser(req.user, ({ bw }) => bw.fundLoan(id, amount));
  res.json({ txHash: rc.hash });
}));

r.get("/portfolio", requireRole("lender"), wrap(async (req, res) => {
  await ensureWallet(req.user);
  const state = await chain.readState();
  const me = req.user.wallet.address.toLowerCase();
  const all = await enrichedLoans(state, me);
  const dir = await nameDirectory();
  const mine = all.filter((l) => l.myContributionInr > 0).map((l) => {
    const share = l.myContributionInr / l.principalInr;
    const received = state.events.filter((e) => e.name === "EmiPaid" && e.args.loanId === l.id)
      .reduce((s, e) => s + e.args.amountInr * share, 0);
    return { ...l, share, receivedInr: Math.round(received), expectedInr: Math.round(l.emiInr * l.tenure * share) };
  });
  const live = mine.filter((m) => m.status !== 5);
  const ids = new Set(mine.map((m) => m.id));
  res.json({
    wallet: { address: req.user.wallet.address, balanceInr: await chain.balanceInr(req.user.wallet.address) },
    loans: mine,
    totals: {
      investedInr: live.reduce((s, m) => s + m.myContributionInr, 0),
      receivedInr: mine.reduce((s, m) => s + m.receivedInr, 0),
      expectedInr: mine.filter((m) => [1, 2, 3].includes(m.status)).reduce((s, m) => s + m.expectedInr, 0),
      lostInr: mine.filter((m) => m.status === 4).reduce((s, m) => s + Math.max(0, m.myContributionInr - m.receivedInr), 0),
    },
    ledger: ledger(state.events, dir.nameOf, (e) => e.args.loanId && ids.has(e.args.loanId) && e.name !== "TrustScoreUpdated", 25),
  });
}));

export default r;
