import React from "react";
import { Link } from "react-router-dom";
import { Activity, BrainCircuit } from "lucide-react";
import { useLoad } from "../../lib/hooks.js";
import { formatINR, formatDate, aprText, shortHash } from "../../lib/format.js";
import { KIND_STYLE } from "../../lib/rules.js";
import { Card, TierBadge, Empty, Notice, Spinner } from "../../components/ui.jsx";
import ScoreChart, { KindLegend } from "../../components/ScoreChart.jsx";

const RULES = [
  ["EMI paid on time", "+⌊(900 − score) × 25 ÷ 1000⌋"],
  ["Paid 3+ days early", "+1 extra"],
  ["6 on-time EMIs in a row", "+3"],
  ["Paid late", "−(8 + ⌊days late ÷ 3⌋), up to −40"],
  ["90+ days overdue", "−120, borrowing frozen"],
  ["Loan fully repaid", "+15"],
  ["New AI assessment", "(3 × score + AI score) ÷ 4"],
];

/** The Trust Score for one borrower: summary, chart and every change with its arithmetic. */
export function ScoreView({ v, title = "Your Trust Score" }) {
  const b = v.onChain;
  if (!b) {
    return <Card><Empty icon={BrainCircuit} title="No score yet">The Trust Score starts once an AI assessment is recorded on the blockchain.</Empty></Card>;
  }
  return (
    <div className="space-y-6">
      <Card className="p-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-6">
          <div>
            <h2 className="font-cinzel text-2xl font-bold">{title}</h2>
            <div className="flex items-end gap-3 mt-2">
              <span className="font-cinzel text-5xl font-bold tabular">{b.trustScore}</span>
              <TierBadge tier={b.terms.tier} className="mb-1.5" />
            </div>
          </div>
          <dl className="grid grid-cols-3 gap-6 text-sm">
            <div><dt className="text-[#64748B] text-xs">Rate</dt><dd className="font-bold text-[#0F766E]">{b.terms.aprBps ? aprText(b.terms.aprBps) : "Not eligible"}</dd></div>
            <div><dt className="text-[#64748B] text-xs">Limit</dt><dd className="font-bold tabular">{formatINR(b.limitInr)}</dd></div>
            <div><dt className="text-[#64748B] text-xs">AI score</dt><dd className="font-bold tabular">{b.aiScore}</dd></div>
          </dl>
        </div>
        <ScoreChart timeline={v.timeline} height={300} />
        <div className="mt-4"><KindLegend /></div>
      </Card>

      <Card className="p-8">
        <h3 className="font-cinzel text-xl font-bold mb-4">Score history</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-[#64748B] border-b border-[#E2E8F0]">
                <th className="py-2 pr-3 font-semibold">Date</th><th className="py-2 pr-3 font-semibold">What happened</th>
                <th className="py-2 pr-3 font-semibold">How it was calculated</th><th className="py-2 pr-3 font-semibold text-right">Change</th>
                <th className="py-2 pr-3 font-semibold text-right">Score</th><th className="py-2 font-semibold">Proof</th>
              </tr>
            </thead>
            <tbody>
              {[...v.timeline].reverse().map((e, i) => (
                <tr key={`${e.txHash}-${i}`} className="border-b border-[#F1F5F9] align-top">
                  <td className="py-2.5 pr-3 whitespace-nowrap text-[#64748B]">{formatDate(e.timestamp)}</td>
                  <td className="py-2.5 pr-3">
                    <span className="inline-flex items-center gap-2 font-semibold">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: KIND_STYLE[e.kind]?.color }} />{e.label}
                    </span>
                    {e.loanId ? <span className="block text-xs text-[#94A3B8] pl-4">Loan #{e.loanId}</span> : null}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[12px] text-[#475569]">{e.rule}</td>
                  <td className={`py-2.5 pr-3 text-right font-bold tabular ${e.kind === "ONBOARD" ? "text-[#64748B]" : e.delta > 0 ? "text-[#059669]" : e.delta < 0 ? "text-[#DC2626]" : "text-[#64748B]"}`}>
                    {e.kind === "ONBOARD" ? "start" : `${e.delta > 0 ? "+" : ""}${e.delta}`}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-bold tabular">{e.after}</td>
                  <td className="py-2.5 font-mono text-[11px] text-[#0F766E]" title={e.txHash}>{shortHash(e.txHash)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <details className="mt-6 text-sm">
          <summary className="cursor-pointer font-semibold text-[#0F766E]">What changes the score</summary>
          <table className="mt-3 text-xs w-full max-w-xl">
            <tbody>
              {RULES.map(([a, r]) => (
                <tr key={a} className="border-b border-[#F1F5F9] last:border-0">
                  <td className="py-1.5 pr-4 text-[#475569]">{a}</td><td className="py-1.5 font-mono">{r}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </Card>
    </div>
  );
}

export default function Score() {
  const { data: v, loading, error } = useLoad("/borrower/dashboard");
  if (loading && !v) return <Spinner />;
  if (error) return <Notice tone="error">{error.message}</Notice>;
  return (
    <>
      <ScoreView v={v} />
      {!v.onChain && <p className="text-center mt-6"><Link to="/app/apply" className="font-semibold text-[#0F766E]">Start my AI assessment</Link></p>}
    </>
  );
}

export { Activity };
