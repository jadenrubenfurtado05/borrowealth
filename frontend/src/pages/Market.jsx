import React, { useState } from "react";
import { PieChart, ShieldCheck, BrainCircuit, CheckCircle2 } from "lucide-react";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useLoad, useAction } from "../lib/hooks.js";
import { formatINR, formatCompactINR } from "../lib/format.js";
import { Card, TierBadge, Button, Empty, Notice, Spinner, inputCls } from "../components/ui.jsx";

const FILTERS = [
  ["open", "Open for funding", (l) => l.status === 1],
  ["active", "Being repaid", (l) => l.status === 2],
  ["review", "Awaiting review", (l) => l.status === 0],
  ["closed", "Closed", (l) => l.status >= 3],
];
const SEGMENT = ["#0F766E", "#14B8A6", "#0369A1", "#6D28D9", "#D97706"];

export default function Market() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useLoad("/loans");
  const [filter, setFilter] = useState("open");
  if (loading && !data) return <Spinner />;
  if (error) return <Notice tone="error">{error.message}</Notice>;
  const fn = FILTERS.find((f) => f[0] === filter)[2];
  const loans = data.loans.filter(fn);

  return (
    <div className="space-y-6">
      <Card className="p-8 flex flex-col md:flex-row justify-between md:items-end gap-6">
        <div className="max-w-xl">
          <h2 className="font-cinzel text-3xl font-bold">Marketplace</h2>
          <p className="text-[#64748B] mt-2 text-sm leading-relaxed">
            {user.role === "lender"
              ? "Fund AI-assessed loans from ₹5,000. When a loan is fully funded the contract sends the money to the borrower, and every EMI is shared between lenders by what they put in."
              : "Loans on BorroWealth and how far each is funded."}
          </p>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map(([id, label, f]) => (
            <button key={id} onClick={() => setFilter(id)}
              className={`px-4 py-2.5 rounded-xl text-sm font-semibold border whitespace-nowrap ${filter === id ? "bg-[#0F172A] text-white border-[#0F172A]" : "bg-[#F8FAFC] text-[#475569] border-[#E2E8F0] hover:bg-white"}`}>
              {label} <span className="opacity-60 tabular">{data.loans.filter(f).length}</span>
            </button>
          ))}
        </div>
      </Card>
      {loans.length === 0 ? (
        <Card><Empty icon={PieChart} title="No loans here yet">{filter === "open" ? "New loan requests appear here as borrowers publish them." : "Loans move here as they progress."}</Empty></Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {loans.map((l) => <LoanCard key={l.id} loan={l} canFund={user.role === "lender" && user.kycVerified} onFunded={reload} />)}
        </div>
      )}
    </div>
  );
}

function LoanCard({ loan, canFund, onFunded }) {
  const remaining = loan.principalInr - loan.fundedInr;
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState(null);
  const { busy, run } = useAction();
  const open = loan.status === 1;

  async function fund(e) {
    e.preventDefault();
    const n = Number(amount);
    if (!Number.isInteger(n) || n <= 0) return setErr("Enter a whole amount");
    if (n > remaining) return setErr(`Only ${formatINR(remaining)} is left to fund`);
    if (n < 5000 && n !== remaining) return setErr("Minimum ₹5,000 unless you fund the rest");
    setErr(null);
    await run(`Fund loan #${loan.id}`, () => api(`/loans/${loan.id}/fund`, { method: "POST", body: { amount: n } }), { success: `You funded ${formatINR(n)} of loan #${loan.id}` });
    setAmount("");
    onFunded();
  }

  return (
    <Card className="overflow-hidden flex flex-col">
      <div className="p-7 flex-1">
        <div className="flex justify-between items-start mb-6 gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] flex items-center justify-center font-cinzel font-bold text-[#0F766E] text-xl shrink-0">{loan.borrowerName.charAt(0)}</div>
            <div className="min-w-0">
              <h3 className="font-bold text-lg truncate">{loan.borrowerName}</h3>
              <p className="text-xs text-[#64748B]">Loan #{loan.id} · {loan.statusLabel}</p>
            </div>
          </div>
          <TierBadge tier={loan.tier} />
        </div>
        <div className="grid grid-cols-2 gap-6 mb-6 border-b border-[#F1F5F9] pb-6">
          <div>
            <p className="text-[#64748B] text-xs font-semibold mb-1">Principal</p>
            <p className="font-cinzel text-3xl font-bold tabular">{formatCompactINR(loan.principalInr)}</p>
            <p className="text-xs text-[#64748B] mt-1 bg-[#F8FAFC] inline-block px-2 py-1 rounded">For {loan.purpose}</p>
          </div>
          <div className="text-right">
            <p className="text-[#64748B] text-xs font-semibold mb-1">Lender yield</p>
            <p className="font-cinzel text-3xl font-bold text-[#0F766E]">{(loan.aprBps / 100).toFixed(0)}%</p>
            <p className="text-xs text-[#64748B] mt-1 tabular">{loan.tenure} months · EMI {formatINR(loan.emiInr)}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 mb-6">
          <div className="bg-[#F8FAFC] p-4 rounded-2xl border border-[#E2E8F0] flex items-center justify-between">
            <div><p className="text-[#64748B] text-[11px] font-semibold mb-1">Score at request</p><p className="text-lg font-bold tabular">{loan.scoreAtRequest}</p></div>
            <BrainCircuit className="w-6 h-6 text-[#CBD5E1]" />
          </div>
          <div className="bg-[#F8FAFC] p-4 rounded-2xl border border-[#E2E8F0] flex items-center justify-between">
            <div><p className="text-[#64748B] text-[11px] font-semibold mb-1">Trust Score now</p><p className="text-lg font-bold text-[#B45309] tabular">{loan.borrowerTrustScore}</p></div>
            <ShieldCheck className="w-6 h-6 text-[#CBD5E1]" />
          </div>
        </div>
        <div className="flex justify-between text-xs mb-2 font-semibold">
          <span className="text-[#64748B]">{formatINR(loan.fundedInr)} of {formatINR(loan.principalInr)}</span>
          <span className="text-[#0F766E] tabular">{Math.round((loan.fundedInr / loan.principalInr) * 100)}% funded</span>
        </div>
        <div className="w-full bg-[#E2E8F0] rounded-full h-2.5 flex overflow-hidden">
          {loan.lenders.map((x, i) => (
            <div key={x.address} className="h-full border-r-2 border-white last:border-r-0" title={`${x.name}: ${formatINR(x.amountInr)}`}
                 style={{ width: `${(x.amountInr / loan.principalInr) * 100}%`, background: SEGMENT[i % SEGMENT.length] }} />
          ))}
        </div>
        <p className="text-[11px] text-[#94A3B8] mt-2">
          {loan.lenders.length ? loan.lenders.map((x) => `${x.name} ${formatCompactINR(x.amountInr)}`).join(", ") : "No lenders yet"}
          {loan.status === 2 && ` · ${loan.emisPaid}/${loan.tenure} EMIs repaid`}
        </p>
      </div>
      <div className="p-4 bg-[#F8FAFC] border-t border-[#E2E8F0]">
        {open && canFund ? (
          <form onSubmit={fund} noValidate>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex gap-2 flex-1">
                <input className={`${inputCls} !py-2.5`} inputMode="numeric" aria-label="Amount to fund in rupees" value={amount} onChange={(e) => setAmount(e.target.value)} />
                <Button type="button" variant="light" className="!px-3 !py-2 shrink-0" onClick={() => setAmount(String(remaining))}>Fund the rest</Button>
              </div>
              <Button type="submit" variant="dark" disabled={busy}>Fund</Button>
            </div>
            {err && <p className="text-xs text-[#B91C1C] mt-2">{err}</p>}
          </form>
        ) : (
          <p className="text-sm text-center text-[#64748B] py-2">
            {loan.myContributionInr > 0 ? <span className="inline-flex items-center gap-1.5 text-[#0F766E] font-semibold"><CheckCircle2 className="w-4 h-4" />You funded {formatINR(loan.myContributionInr)}</span>
              : loan.isMine ? "This is your loan." : open ? "Lender accounts can fund this loan." : loan.status === 0 ? "The platform reviews this request before lenders can fund it." : loan.statusLabel}
          </p>
        )}
      </div>
    </Card>
  );
}
