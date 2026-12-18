import React, { useState } from "react";
import { Link } from "react-router-dom";
import { BrainCircuit, Loader2, CheckCircle2, XCircle, ShieldCheck, Link2, RotateCcw, Info } from "lucide-react";
import { api } from "../../lib/api.js";
import { useLoad, useAction } from "../../lib/hooks.js";
import { formatINR, pct, emiFor } from "../../lib/format.js";
import { Card, DarkCard, Heading, Button, Field, FieldError, inputCls, TierBadge, Label, Notice, Spinner } from "../../components/ui.jsx";

const GRADES = [
  "A-Very Low Risk", "B-Very Low Risk", "C-Very Low Risk", "D-Very Low Risk", "E-Low Risk", "F-Low Risk",
  "G-Low Risk", "H-Medium Risk", "I-Medium Risk", "J-High Risk", "K-High Risk", "L-Very High Risk", "M-Very High Risk",
  "Not Scored: Sufficient History Not Available", "Not Scored: Not Enough Info available on the customer",
];
const TENURES = [3, 6, 9, 12, 18, 24, 36];
const EMPTY_BUREAU = { score: "", grade: "", totalAccounts: "", activeAccounts: "", overdueAccounts: "", outstandingBalance: "",
  sanctionedAmount: "", existingEmi: "", newAccounts6m: "", missedPayments6m: "", enquiries: "", historyYears: "", historyMonths: "" };
const EMPTY = { amount: "", assetValue: "", tenureMonths: "", purpose: "", monthlyIncome: "", dateOfBirth: "", employmentType: "",
  docs: { voterId: false, drivingLicence: false, passport: false }, hasBureau: null, bureau: EMPTY_BUREAU };

const isInt = (v) => v !== "" && Number.isInteger(Number(v)) && Number(v) >= 0;

function validate(f) {
  const e = {};
  const amt = Number(f.amount);
  if (!isInt(f.amount) || amt < 5000) e.amount = "Enter an amount of at least ₹5,000";
  else if (amt > 1000000) e.amount = "Maximum loan is ₹10,00,000";
  if (!(Number(f.assetValue) > 0)) e.assetValue = "Enter the value of what you're buying";
  else if (!e.amount && Number(f.assetValue) < amt) e.assetValue = "The value can't be less than the loan amount";
  if (!f.tenureMonths) e.tenureMonths = "Choose a repayment period";
  if (f.purpose.trim().length < 3) e.purpose = "Tell lenders what the loan is for";
  if (!(Number(f.monthlyIncome) > 0)) e.monthlyIncome = "Enter your monthly income";
  if (!f.dateOfBirth) e.dateOfBirth = "Enter your date of birth";
  else {
    const age = (Date.now() - new Date(f.dateOfBirth).getTime()) / (365.25 * 86400000);
    if (age < 18 || age > 75) e.dateOfBirth = "You must be between 18 and 75 years old";
  }
  if (!f.employmentType) e.employmentType = "Choose your employment type";
  if (f.hasBureau === null) e.hasBureau = "Choose yes or no";
  if (f.hasBureau) {
    const b = f.bureau;
    const need = (k, msg) => { if (!isInt(b[k])) e[`bureau.${k}`] = msg; };
    if (!isInt(b.score) || Number(b.score) < 300 || Number(b.score) > 900) e["bureau.score"] = "Bureau scores run from 300 to 900";
    if (!b.grade) e["bureau.grade"] = "Choose your risk grade";
    need("totalAccounts", "Enter a number"); need("activeAccounts", "Enter a number"); need("overdueAccounts", "Enter a number (0 if none)");
    need("outstandingBalance", "Enter an amount (0 if none)"); need("sanctionedAmount", "Enter an amount");
    need("existingEmi", "Enter an amount (0 if none)"); need("newAccounts6m", "Enter a number (0 if none)");
    need("missedPayments6m", "Enter a number (0 if none)"); need("enquiries", "Enter a number (0 if none)");
    need("historyYears", "Enter years"); need("historyMonths", "Enter months");
    if (isInt(b.historyMonths) && Number(b.historyMonths) > 11) e["bureau.historyMonths"] = "0 to 11";
    if (isInt(b.activeAccounts) && isInt(b.totalAccounts) && Number(b.activeAccounts) > Number(b.totalAccounts)) e["bureau.activeAccounts"] = "Can't exceed total accounts";
    if (isInt(b.overdueAccounts) && isInt(b.activeAccounts) && Number(b.overdueAccounts) > Number(b.activeAccounts)) e["bureau.overdueAccounts"] = "Can't exceed active accounts";
  }
  return e;
}

export default function Apply() {
  const { data: view, loading, reload, setData } = useLoad("/borrower/dashboard");
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [running, setRunning] = useState(false);
  const [fresh, setFresh] = useState(null);   // { id, result, trustBefore } from this session
  const [showForm, setShowForm] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  if (loading && !view) return <Spinner />;
  if (!view) return <Notice tone="error">Couldn't load your account. Check that the backend is running.</Notice>;

  const busyLoan = view.activeLoan || view.pendingLoan;
  const latest = view.latestAssessment;
  const shown = fresh || (!dismissed && latest && !latest.recorded ? { id: latest.id, result: latest.result, trustBefore: view.onChain?.trustScore ?? null } : null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setB = (k) => (e) => setForm((f) => ({ ...f, bureau: { ...f.bureau, [k]: e.target.value } }));
  const setDoc = (k) => (e) => setForm((f) => ({ ...f, docs: { ...f.docs, [k]: e.target.checked } }));
  const err = (k) => <FieldError>{errors[k]}</FieldError>;
  const ltv = Number(form.amount) > 0 && Number(form.assetValue) > 0 ? (100 * Number(form.amount)) / Number(form.assetValue) : null;

  async function submit(e) {
    e.preventDefault();
    setServerError(null);
    const errs = validate(form);
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.querySelector(`[data-field="${Object.keys(errs)[0]}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const n = (v) => Number(v);
    const body = {
      amount: n(form.amount), assetValue: n(form.assetValue), tenureMonths: n(form.tenureMonths), purpose: form.purpose.trim(),
      monthlyIncome: n(form.monthlyIncome), dateOfBirth: form.dateOfBirth, employmentType: form.employmentType,
      docs: form.docs, hasBureau: form.hasBureau,
      ...(form.hasBureau ? { bureau: Object.fromEntries(Object.entries(form.bureau).map(([k, v]) => [k, k === "grade" ? v : n(v)])) } : {}),
    };
    setRunning(true);
    try {
      setFresh(await api("/borrower/assess", { method: "POST", body }));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (ex) {
      if (ex.field) setErrors({ [ex.field]: ex.message }); else setServerError(ex.message);
    } finally { setRunning(false); }
  }

  function useLast() {
    const f = latest?.form;
    if (!f) return;
    setForm({ ...EMPTY, ...f, amount: String(f.amount), assetValue: String(f.assetValue), tenureMonths: String(f.tenureMonths),
      monthlyIncome: String(f.monthlyIncome), docs: { ...EMPTY.docs, ...f.docs },
      bureau: f.bureau ? Object.fromEntries(Object.entries({ ...EMPTY_BUREAU, ...f.bureau }).map(([k, v]) => [k, String(v)])) : EMPTY_BUREAU });
    setErrors({});
  }

  return (
    <div className="max-w-6xl mx-auto">
      <Card className="p-8 md:p-10">
        <div className="flex flex-col md:flex-row md:items-center gap-6 border-b border-[#F1F5F9] pb-8 mb-8">
          <div className="w-16 h-16 bg-[#F0FDF4] border border-[#BBF7D0] text-[#0F766E] rounded-2xl flex items-center justify-center shrink-0">
            <BrainCircuit className="w-8 h-8" />
          </div>
          <div>
            <h2 className="font-cinzel text-3xl font-bold">AI credit assessment</h2>
            <p className="text-[#64748B] text-sm mt-1 max-w-2xl">
              Our model, trained on 1,07,832 Indian vehicle loans, estimates your probability of default and turns it into a 300–900 credit score.
              {view.onChain && " Your BorroWealth repayment record is added automatically."}
            </p>
          </div>
        </div>

        {busyLoan && !shown ? (
          <Notice tone={busyLoan.status === 1 ? "success" : "info"}>
            Loan #{busyLoan.id} for {formatINR(busyLoan.principalInr)} is {busyLoan.status === 0 ? "waiting for the platform to review it"
              : busyLoan.status === 1 ? "open for lenders to fund" : "being repaid"}. You can apply again once it's closed.{" "}
            <Link to="/app/credit" className="font-semibold text-[#0F766E]">Go to my credit</Link>
          </Notice>
        ) : shown ? (
          <Result data={shown} view={view}
                  onRedo={() => { setFresh(null); setDismissed(true); setShowForm(true); }}
                  onRecorded={(v) => { setFresh(null); setShowForm(false); setData(v); }} />
        ) : view.onChain && !showForm ? (
          <Recorded view={view} purpose={latest?.form?.purpose} onReassess={() => setShowForm(true)} onDone={setData} />
        ) : (
          <form onSubmit={submit} className="space-y-10" noValidate>
            {latest?.form && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4 text-sm">
                <span className="text-[#475569]">Applying again? You can start from the details you entered last time.</span>
                <Button type="button" variant="light" className="!py-2" onClick={useLast}>Use my last details</Button>
              </div>
            )}
            <section>
              <h3 className="font-semibold mb-4">The loan</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                <div data-field="amount"><Field label="Amount needed (₹)"><input className={inputCls} inputMode="numeric" value={form.amount} onChange={set("amount")} />{err("amount")}</Field></div>
                <div data-field="tenureMonths"><Field label="Repay over">
                  <select className={inputCls} value={form.tenureMonths} onChange={set("tenureMonths")}>
                    <option value="" disabled>Select</option>
                    {TENURES.map((m) => <option key={m} value={m}>{m} months</option>)}
                  </select>{err("tenureMonths")}</Field></div>
                <div data-field="assetValue"><Field label="Value of what you're buying (₹)" hint={ltv ? `Loan-to-value ${ltv.toFixed(1)}%` : "Used to work out loan-to-value"}>
                  <input className={inputCls} inputMode="numeric" value={form.assetValue} onChange={set("assetValue")} />{err("assetValue")}</Field></div>
                <div data-field="purpose"><Field label="Purpose (shown to lenders)"><input className={inputCls} maxLength={80} value={form.purpose} onChange={set("purpose")} />{err("purpose")}</Field></div>
              </div>
            </section>

            <section>
              <h3 className="font-semibold mb-4">About you</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                <div data-field="dateOfBirth"><Field label="Date of birth"><input className={inputCls} type="date" value={form.dateOfBirth} onChange={set("dateOfBirth")} />{err("dateOfBirth")}</Field></div>
                <div data-field="employmentType"><Field label="Employment">
                  <select className={inputCls} value={form.employmentType} onChange={set("employmentType")}>
                    <option value="" disabled>Select</option>
                    <option value="Salaried">Salaried</option>
                    <option value="Self employed">Self-employed / freelancer</option>
                    <option value="Not declared">Prefer not to say</option>
                  </select>{err("employmentType")}</Field></div>
                <div data-field="monthlyIncome"><Field label="Monthly income (₹)" hint="Used for the affordability check only">
                  <input className={inputCls} inputMode="numeric" value={form.monthlyIncome} onChange={set("monthlyIncome")} />{err("monthlyIncome")}</Field></div>
                <div>
                  <span className="text-xs font-semibold text-[#475569]">Other ID documents you hold</span>
                  <p className="text-[11px] text-[#94A3B8]">Aadhaar and PAN are already verified.</p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {[["voterId", "Voter ID"], ["drivingLicence", "Driving licence"], ["passport", "Passport"]].map(([k, l]) => (
                      <label key={k} className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${form.docs[k] ? "bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]" : "bg-[#F8FAFC] border-[#E2E8F0] text-[#64748B]"}`}>
                        <input type="checkbox" className="sr-only" checked={form.docs[k]} onChange={setDoc(k)} />{l}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section data-field="hasBureau">
              <h3 className="font-semibold">Credit history</h3>
              <p className="text-sm text-[#64748B] mt-1 mb-4">Do you have a credit bureau (CIBIL) record from earlier loans or credit cards?</p>
              <div className="flex gap-3">
                {[[true, "Yes"], [false, "No, this is my first loan"]].map(([v, l]) => (
                  <label key={l} className={`px-5 py-3 rounded-xl border text-sm font-semibold cursor-pointer ${form.hasBureau === v ? "bg-[#F0FDFA] border-[#0F766E] text-[#0F766E]" : "bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]"}`}>
                    <input type="radio" name="hasBureau" className="sr-only" checked={form.hasBureau === v} onChange={() => setForm((f) => ({ ...f, hasBureau: v }))} />{l}
                  </label>
                ))}
              </div>
              {err("hasBureau")}
              {form.hasBureau === false && <Notice className="mt-4">That's fine. 55% of borrowers in the training data had no bureau score, so the model can assess first-time borrowers from your loan and profile details.</Notice>}
              {form.hasBureau && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-5 mt-6">
                  <div data-field="bureau.score"><Field label="Bureau score (300–900)"><input className={inputCls} inputMode="numeric" value={form.bureau.score} onChange={setB("score")} />{err("bureau.score")}</Field></div>
                  <div data-field="bureau.grade"><Field label="Risk grade on your report">
                    <select className={inputCls} value={form.bureau.grade} onChange={setB("grade")}>
                      <option value="" disabled>Select</option>{GRADES.map((g) => <option key={g}>{g}</option>)}
                    </select>{err("bureau.grade")}</Field></div>
                  {[["totalAccounts", "Credit accounts, total"], ["activeAccounts", "Still active"], ["overdueAccounts", "Currently overdue"],
                    ["outstandingBalance", "Outstanding balance (₹)"], ["sanctionedAmount", "Total credit sanctioned (₹)"], ["existingEmi", "Existing EMIs per month (₹)"],
                    ["newAccounts6m", "New accounts, last 6 months"], ["missedPayments6m", "Missed payments, last 6 months"], ["enquiries", "Recent credit enquiries"]].map(([k, l]) => (
                    <div key={k} data-field={`bureau.${k}`}><Field label={l}><input className={inputCls} inputMode="numeric" value={form.bureau[k]} onChange={setB(k)} />{err(`bureau.${k}`)}</Field></div>
                  ))}
                  <div data-field="bureau.historyYears"><Field label="Length of credit history">
                    <div className="flex gap-2">
                      <input className={inputCls} inputMode="numeric" aria-label="Years" value={form.bureau.historyYears} onChange={setB("historyYears")} />
                      <input className={inputCls} inputMode="numeric" aria-label="Months" value={form.bureau.historyMonths} onChange={setB("historyMonths")} />
                    </div>
                    <span className="block text-[11px] text-[#94A3B8]">years, months</span>
                    {err("bureau.historyYears")}{err("bureau.historyMonths")}</Field></div>
                </div>
              )}
            </section>

            {Object.keys(errors).length > 0 && <Notice tone="error">Some details are missing or need fixing. They're marked in red above.</Notice>}
            {serverError && <Notice tone="error">{serverError}</Notice>}
            <Button type="submit" variant="teal" className="w-full !py-5 !text-base" disabled={running}>
              {running ? <><Loader2 className="w-5 h-5 animate-spin" /> Scoring with the model…</> : <><BrainCircuit className="w-5 h-5" /> Get my AI credit score</>}
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}

// ------------------------------------------------------------------------------------------ result
function Step({ n, title, children, last }) {
  return (
    <li className="relative pl-12 pb-7">
      {!last && <span className="absolute left-[15px] top-9 bottom-0 w-px bg-[#E2E8F0]" />}
      <span className="absolute left-0 top-0 w-8 h-8 rounded-full bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] font-bold text-sm flex items-center justify-center">{n}</span>
      <p className="font-semibold pt-1">{title}</p>
      <div className="text-sm text-[#475569] mt-2">{children}</div>
    </li>
  );
}
const Mono = ({ children }) => <span className="font-mono text-[13px] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md px-1.5 py-0.5 text-[#0F172A]">{children}</span>;

function Result({ data, view, purpose, onRedo, onRecorded }) {
  const r = data.result;
  const p = r.pipeline;
  const f = p.engineered_features;
  const { busy, run } = useAction();
  const decision = r.review_required && r.decision !== "REJECT" ? "Sent for manual review"
    : { APPROVE: "Approved", APPROVE_WITH_CONDITIONS: "Approved with conditions", MANUAL_REVIEW: "Sent for manual review", REJECT: "Not eligible right now" }[r.decision];
  const features = [
    ["Loan-to-value", `${f.ltv?.toFixed(1)}%`], ["Age", `${f.age} yrs`], ["Bureau score", f.has_bureau_score ? f.bureau_score : "none"],
    ["Credit accounts", f.total_accts], ["Overdue accounts", f.overdue_accts], ["Missed payments (6m)", f.delinquent_accts_6m],
    ["Credit history", `${f.credit_history_m} months`], ["ID documents", f.id_doc_count],
  ];
  const tb = data.trustBefore;

  async function record() {
    const v = await run("Record score on-chain", () => api(`/borrower/assessments/${data.id}/record`, { method: "POST" }), { success: "Score recorded on the blockchain" });
    onRecorded(v);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
      <div className="lg:col-span-3">
        <div className="flex items-center justify-between mb-6">
          <h3 className="font-cinzel text-xl font-bold">How your score was calculated</h3>
          <Button variant="ghost" onClick={onRedo}><RotateCcw className="w-4 h-4" /> Start again</Button>
        </div>
        <ol>
          <Step n={1} title="Your details become 37 model features">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {features.map(([k, v]) => (
                <div key={k} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-2">
                  <p className="text-[11px] text-[#64748B] leading-tight">{k}</p><p className="font-semibold text-[#0F172A] tabular">{v}</p>
                </div>
              ))}
            </div>
            {Object.keys(r.platform_history_applied || {}).length > 0 && (
              <p className="mt-3 text-xs bg-[#F5F3FF] border border-[#DDD6FE] rounded-xl p-3 text-[#4C1D95]">
                Your BorroWealth loans were added to your credit history ({Object.keys(r.platform_history_applied).length} fields updated).
              </p>
            )}
          </Step>
          <Step n={2} title="The model estimates the chance of default">
            log-odds <Mono>{p.model_log_odds.toFixed(3)}</Mono> → calibrated probability of default <Mono>{pct(p.calibrated_pd, 1)}</Mono>
          </Step>
          <Step n={3} title="That probability becomes a 300–900 score">
            score = {p.score_formula.offset.toFixed(1)} + {p.score_formula.factor.toFixed(2)} × ln({p.odds_good_to_bad.toFixed(2)}) = <Mono>{p.score_unclamped.toFixed(1)}</Mono> → <strong>{r.ai_credit_score}</strong>
            <p className="text-xs text-[#94A3B8] mt-1">Odds of repaying are {p.odds_good_to_bad.toFixed(2)} to 1. Every 50 points doubles them.</p>
          </Step>
          <Step n={4} title="Safety checks" last>
            <ul className="space-y-1.5">
              <li className="flex items-center gap-2">{r.fidelity_gate?.passed ? <CheckCircle2 className="w-4 h-4 text-[#10B981]" /> : <XCircle className="w-4 h-4 text-[#EF4444]" />}
                Explanation reliability check {r.fidelity_gate?.passed ? "passed" : "failed: a person will review"}</li>
              {r.affordability && <li className="flex items-center gap-2">{r.affordability.affordable ? <CheckCircle2 className="w-4 h-4 text-[#10B981]" /> : <XCircle className="w-4 h-4 text-[#EF4444]" />}
                EMIs would be {pct(r.affordability.foir)} of your income (limit 50%)</li>}
            </ul>
          </Step>
        </ol>
      </div>

      <div className="lg:col-span-2 space-y-5">
        <DarkCard className="p-7">
          <p className="text-[#94A3B8] text-xs font-semibold mb-2">Your AI credit score</p>
          <div className="flex items-end gap-3"><span className="font-cinzel text-6xl font-bold tabular">{r.ai_credit_score}</span><TierBadge tier={r.risk_tier} className="mb-2" /></div>
          <p className="text-sm text-[#CBD5E1] mt-3">{decision}</p>
          {r.review_reasons?.length > 0 && <p className="text-xs text-[#FCD34D] mt-2">Review needed: {r.review_reasons.join("; ")}</p>}
        </DarkCard>
        <Card className="p-6">
          <div className="flex items-center gap-2 mb-2"><Link2 className="w-4 h-4 text-[#0F766E]" /><p className="font-semibold">Record it on the blockchain</p></div>
          <p className="text-sm text-[#64748B] mb-4">
            {tb != null ? <>Your Trust Score is {tb}. This assessment moves it to (3 × {tb} + {r.ai_credit_score}) ÷ 4 = <strong>{Math.floor((3 * tb + r.ai_credit_score) / 4)}</strong>.</>
              : <>Your Trust Score will start at {r.ai_credit_score}. After that, every EMI you pay moves it.</>}
          </p>
          <Button variant="teal" className="w-full" onClick={record} disabled={busy}><ShieldCheck className="w-4 h-4" /> Record score on-chain</Button>
        </Card>
      </div>
    </div>
  );
}

function Recorded({ view, purpose, onReassess, onDone }) {
  const b = view.onChain;
  const frozen = b.defaults > 0 || b.blacklisted;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
      <div className="lg:col-span-2 space-y-5">
        <DarkCard className="p-7">
          <p className="text-[#94A3B8] text-xs font-semibold mb-2">Your Trust Score on-chain</p>
          <div className="flex items-end gap-3"><span className="font-cinzel text-6xl font-bold tabular">{b.trustScore}</span><TierBadge tier={b.terms.tier} className="mb-2" /></div>
          <p className="text-sm text-[#CBD5E1] mt-3">
            {b.trustScore === b.aiScore ? "This is your starting Trust Score. Every EMI you pay will move it."
              : `Latest AI score ${b.aiScore}. Your repayments since then have moved your Trust Score to ${b.trustScore}.`}
          </p>
        </DarkCard>
        <Button variant="light" className="w-full" onClick={onReassess}><RotateCcw className="w-4 h-4" /> Re-assess with updated details</Button>
      </div>
      <div className="lg:col-span-3">
        {frozen ? <Notice tone="error">Borrowing is frozen after a default on BorroWealth.</Notice>
          : b.terms.tier === "E" ? <Notice tone="warn">A Trust Score below 600 (tier E) can't borrow yet. If your situation has improved, re-assess with updated details.</Notice>
          : <LoanRequestCard view={view} purpose={purpose} onDone={onDone} />}
      </div>
    </div>
  );
}

export function LoanRequestCard({ view, purpose: initialPurpose, onDone }) {
  const b = view.onChain;
  const t = b.terms;
  const [amount, setAmount] = useState("");
  const [tenure, setTenure] = useState("");
  const [purpose, setPurpose] = useState(initialPurpose || "");
  const [errs, setErrs] = useState({});
  const { busy, run } = useAction();
  const n = Number(amount);
  const emi = n >= 5000 && tenure && t.aprBps ? emiFor(n, t.aprBps, Number(tenure)) : null;

  async function submit(e) {
    e.preventDefault();
    const x = {};
    if (!Number.isInteger(n) || n < 5000) x.amount = "Enter at least ₹5,000";
    else if (n > b.limitInr) x.amount = `Your limit is ${formatINR(b.limitInr)}`;
    if (!tenure) x.tenure = "Choose a repayment period";
    if (purpose.trim().length < 3) x.purpose = "Tell lenders what it's for";
    setErrs(x);
    if (Object.keys(x).length) return;
    const res = await run("Publish loan request", () => api("/borrower/loans", { method: "POST", body: { amount: n, tenureMonths: Number(tenure), purpose } }),
      { success: "Loan request published" });
    onDone(res.view);
  }

  return (
    <Card className="p-6">
      <p className="font-semibold">Request a loan</p>
      <p className="text-xs text-[#64748B] mt-1 mb-4">Your terms come from your Trust Score ({b.trustScore}); the smart contract enforces them.</p>
      <div className="grid grid-cols-3 gap-2 mb-4">
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3"><Label>Tier</Label><TierBadge tier={t.tier} /></div>
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3"><Label>Rate</Label><p className="font-bold text-[#0F766E] text-sm">{(t.aprBps / 100).toFixed(0)}% p.a.</p></div>
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3"><Label>Your limit</Label><p className="font-bold text-sm tabular">{formatINR(b.limitInr)}</p></div>
      </div>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)"><input className={inputCls} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /><FieldError>{errs.amount}</FieldError></Field>
          <Field label="Repay over">
            <select className={inputCls} value={tenure} onChange={(e) => setTenure(e.target.value)}>
              <option value="" disabled>Select</option>{TENURES.map((m) => <option key={m} value={m}>{m} months</option>)}
            </select><FieldError>{errs.tenure}</FieldError></Field>
        </div>
        <Field label="Purpose (shown to lenders)"><input className={inputCls} maxLength={80} value={purpose} onChange={(e) => setPurpose(e.target.value)} /><FieldError>{errs.purpose}</FieldError></Field>
        <p className="text-sm text-[#475569] min-h-[1.25rem]">{emi ? <>EMI <strong className="tabular">{formatINR(emi)}</strong> × {tenure} months · total {formatINR(emi * Number(tenure))}</> : null}</p>
        {(t.tier === "D" || b.reviewRequired) && <p className="text-xs text-[#9A3412]">This request will be reviewed by the platform before lenders can fund it.</p>}
        <Button type="submit" variant="dark" className="w-full" disabled={busy}>Publish loan request</Button>
      </form>
    </Card>
  );
}

export { Info };
