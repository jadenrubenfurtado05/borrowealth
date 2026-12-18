import React from "react";
import { Banknote, History } from "lucide-react";
import { api } from "../lib/api.js";
import { useAction } from "../lib/hooks.js";
import { formatINR, formatDate, aprText, shortHash } from "../lib/format.js";
import { Button, DarkCard } from "./ui.jsx";

const KIND_TEXT = { EARLY: "early", ON_TIME: "on time" };

/** Borrower's active loan with the Pay EMI action. `readOnly` for admin views. */
export function ActiveLoanCard({ loan, chainNow, periodSeconds = 2592000, onChange, readOnly = false, className = "" }) {
  const { busy, run } = useAction();
  const p = loan.payment;
  const daysToDue = Math.round((loan.nextDue - chainNow) / (periodSeconds / 30));
  const canPay = p && ["EARLY", "ON_TIME", "LATE"].includes(p.kind);

  async function pay() {
    await run(`Pay EMI ${loan.emisPaid + 1}`, () => api(`/borrower/loans/${loan.id}/pay`, { method: "POST" }),
      { success: `EMI ${loan.emisPaid + 1} paid` });
    onChange?.();
  }

  return (
    <DarkCard className={`p-7 ${className}`}>
      <div className="flex justify-between items-start mb-4 gap-3">
        <div>
          <p className="text-[#94A3B8] text-xs font-semibold">Active loan #{loan.id}</p>
          <h3 className="font-cinzel text-3xl font-bold mt-1 tabular">{formatINR(loan.principalInr)}</h3>
          <p className="text-sm text-[#94A3B8] mt-1">{loan.purpose} · {aprText(loan.aprBps)}</p>
        </div>
        <span className={`text-xs font-bold px-2 py-1 rounded border shrink-0 ${loan.daysPastDue > 0
          ? "bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/30" : "bg-[#10B981]/15 text-[#34D399] border-[#10B981]/30"}`}>
          {loan.daysPastDue > 0 ? `${loan.daysPastDue} days overdue` : "On track"}
        </span>
      </div>
      <div className="bg-white/10 p-4 rounded-xl border border-white/10">
        <div className="flex justify-between items-end">
          <div>
            <p className="text-[#94A3B8] text-[11px] font-semibold mb-1">EMI {loan.emisPaid + 1} of {loan.tenure}</p>
            <p className="font-bold text-lg tabular">{formatINR(loan.emiInr)}</p>
          </div>
          <div className="text-right">
            <p className="text-[#94A3B8] text-[11px] font-semibold mb-1">Due</p>
            <p className="font-bold text-sm">{formatDate(loan.nextDue)}</p>
            <p className="text-[11px] text-[#94A3B8]">{daysToDue >= 0 ? `in ${daysToDue} days` : `${-daysToDue} days ago`}</p>
          </div>
        </div>
        <div className="w-full bg-[#1E293B] rounded-full h-1.5 mt-4">
          <div className="bg-[#10B981] h-1.5 rounded-full" style={{ width: `${(loan.emisPaid / loan.tenure) * 100}%` }} />
        </div>
        <p className="text-[11px] text-[#94A3B8] mt-1 text-right">{loan.emisPaid} of {loan.tenure} paid</p>
      </div>
      <div className="mt-4 text-sm text-[#CBD5E1]">
        {p?.kind === "NOT_OPEN" && <p className="text-[#94A3B8]">You can pay this EMI from {formatDate(p.opensAt)}.</p>}
        {canPay && (
          <p>Paying now counts as <strong className="text-white">{p.kind === "LATE" ? (p.daysLate ? `${p.daysLate} days late` : "late") : KIND_TEXT[p.kind]}</strong>:
            {" "}Trust Score <strong className={p.scoreChange >= 0 ? "text-[#34D399]" : "text-[#FCA5A5]"}>{p.scoreChange >= 0 ? "+" : ""}{p.scoreChange}</strong>
            {p.completesLoan && <>, then <strong className="text-[#34D399]">+15</strong> for repaying the loan</>}</p>
        )}
        {p?.kind === "IN_DEFAULT" && <p className="text-[#FCA5A5]">{p.daysLate} days past due. This loan is in default.</p>}
      </div>
      {!readOnly && canPay && (
        <Button variant="teal" className="mt-5" disabled={busy} onClick={pay}>
          <Banknote className="w-4 h-4" /> Pay {formatINR(loan.emiInr)}
        </Button>
      )}
    </DarkCard>
  );
}

export function Schedule({ loan }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-[#64748B] border-b border-[#E2E8F0]">
            <th className="py-2 pr-3 font-semibold">EMI</th><th className="py-2 pr-3 font-semibold">Due</th>
            <th className="py-2 pr-3 font-semibold">Amount</th><th className="py-2 pr-3 font-semibold">Status</th>
            <th className="py-2 font-semibold">Paid on</th>
          </tr>
        </thead>
        <tbody>
          {loan.schedule.map((r) => (
            <tr key={r.n} className="border-b border-[#F1F5F9]">
              <td className="py-2 pr-3 tabular">{r.n}</td>
              <td className="py-2 pr-3">{formatDate(r.due)}</td>
              <td className="py-2 pr-3 tabular">{formatINR(r.amountInr)}</td>
              <td className={`py-2 pr-3 font-semibold ${r.paidAt ? (r.late ? "text-[#B45309]" : "text-[#047857]")
                : /overdue|Defaulted/.test(r.status) ? "text-[#B91C1C]" : r.status === "Next due" ? "text-[#0F766E]" : "text-[#94A3B8]"}`}>{r.status}</td>
              <td className="py-2 text-[#64748B]">{r.paidAt ? formatDate(r.paidAt) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Ledger({ rows }) {
  if (!rows?.length) return <p className="text-sm text-[#94A3B8] py-6 text-center">No blockchain activity yet.</p>;
  return (
    <ul className="divide-y divide-[#F1F5F9]">
      {rows.map((e, i) => (
        <li key={`${e.txHash}-${i}`} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <span className="text-sm text-[#0F172A]">{e.text}</span>
          <span className="text-[11px] text-[#94A3B8] shrink-0 sm:ml-4">
            {formatDate(e.timestamp)} · <span className="font-mono text-[#0F766E]" title={e.txHash}>{shortHash(e.txHash)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export const LedgerIcon = History;
