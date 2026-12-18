import React from "react";
import { Link } from "react-router-dom";
import { BrainCircuit, CalendarClock, History, TrendingUp, Activity } from "lucide-react";
import { useLoad } from "../../lib/hooks.js";
import { formatINR, aprText } from "../../lib/format.js";
import { TIERS } from "../../lib/rules.js";
import { Card, Heading, TrustCircle, TierBadge, Empty, Stat, Notice, Spinner } from "../../components/ui.jsx";
import { WalletCard } from "../../components/Account.jsx";
import { ActiveLoanCard, Schedule, Ledger } from "../../components/Loans.jsx";
import ScoreChart from "../../components/ScoreChart.jsx";

export default function Dashboard() {
  const { data: v, loading, error, reload } = useLoad("/borrower/dashboard");
  if (loading && !v) return <Spinner />;
  if (error) return <Notice tone="error">{error.message}</Notice>;
  const b = v.onChain;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {b ? (
          <Card className="xl:col-span-2 p-8">
            <div className="flex flex-col md:flex-row md:items-center gap-8">
              <TrustCircle score={b.trustScore} size={150} />
              <div className="flex-1 min-w-0">
                <p className="text-[#64748B] text-xs font-semibold mb-1">Trust Score on the blockchain</p>
                <div className="flex items-end gap-3 flex-wrap">
                  <h2 className="font-cinzel text-5xl font-bold tabular">{b.trustScore}</h2>
                  <TierBadge tier={b.terms.tier} className="mb-1.5" />
                  {b.blacklisted && <span className="mb-1.5 text-xs font-bold px-2 py-1 rounded bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]">Blacklisted</span>}
                </div>
                <p className="text-sm text-[#64748B] mt-2 max-w-md">It started at your AI score and moves with every EMI. It sets your interest rate and borrowing limit.</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
                  <Stat label="Interest rate" value={b.terms.aprBps ? aprText(b.terms.aprBps) : "—"} accent="text-[#0F766E]" />
                  <Stat label="Borrowing limit" value={formatINR(b.limitInr)} sub={b.defaults ? "frozen after default" : `tier ${b.terms.tier}`} />
                  <Stat label="EMIs on time" value={`${b.onTime + b.early} / ${b.onTime + b.early + b.late}`} sub={`${b.late} late`} />
                  <Stat label="Loans repaid" value={b.completedLoans} sub={`${b.defaults} defaults`} />
                </div>
              </div>
            </div>
          </Card>
        ) : (
          <Card className="xl:col-span-2">
            <Empty icon={BrainCircuit} title="Get your credit score"
              action={<Link to="/app/apply" className="inline-flex items-center gap-2 px-5 py-3 rounded-xl font-semibold text-sm bg-[#0F766E] text-white"><BrainCircuit className="w-4 h-4" /> Start my AI assessment</Link>}>
              The AI model scores you in seconds, even without a CIBIL history. That score becomes your starting Trust Score on the blockchain.
            </Empty>
          </Card>
        )}
        <WalletCard wallet={v.wallet} onChange={reload} note="EMIs are paid from this balance. Your loan amount arrives here once lenders fully fund it." />
      </div>

      {v.activeLoan && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <ActiveLoanCard loan={v.activeLoan} chainNow={v.chainNow} periodSeconds={v.periodSeconds} onChange={reload} />
          <Card className="xl:col-span-2 p-8">
            <Heading icon={CalendarClock}>Repayment schedule</Heading>
            <Schedule loan={v.activeLoan} />
          </Card>
        </div>
      )}

      {v.pendingLoan && (
        <Card className="p-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <p className="text-[#64748B] text-xs font-semibold">Loan #{v.pendingLoan.id} · {v.pendingLoan.statusLabel}</p>
              <p className="font-cinzel text-3xl font-bold mt-1 tabular">{formatINR(v.pendingLoan.principalInr)}</p>
              <p className="text-sm text-[#64748B] mt-1">{v.pendingLoan.purpose} · {aprText(v.pendingLoan.aprBps)} · {v.pendingLoan.tenure} months</p>
            </div>
            <div className="md:w-80">
              <div className="w-full bg-[#E2E8F0] rounded-full h-2.5"><div className="bg-[#0F766E] h-2.5 rounded-full" style={{ width: `${(v.pendingLoan.fundedInr / v.pendingLoan.principalInr) * 100}%` }} /></div>
              <p className="text-xs text-[#64748B] mt-2">{formatINR(v.pendingLoan.fundedInr)} funded by {v.pendingLoan.lenders.length} lender{v.pendingLoan.lenders.length === 1 ? "" : "s"}
                {v.pendingLoan.status === 0 && " · waiting for platform review"}</p>
            </div>
          </div>
        </Card>
      )}

      {b && !v.activeLoan && !v.pendingLoan && !b.defaults && b.terms.tier !== "E" && (
        <Notice tone="success">You can borrow up to <strong>{formatINR(b.limitInr)}</strong> at {aprText(b.terms.aprBps)}. <Link to="/app/apply" className="font-semibold underline">Apply for a loan</Link></Notice>
      )}

      {b && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <Card className="xl:col-span-2 p-8">
            <Heading icon={Activity} right={<Link to="/app/score" className="text-sm font-semibold text-[#0F766E]">See every change</Link>}>Trust Score history</Heading>
            <ScoreChart timeline={v.timeline} height={240} />
          </Card>
          <Card className="p-8">
            <Heading icon={TrendingUp} sub="Each repaid loan adds 25% to your limit, up to 200%.">Your path to better terms</Heading>
            <ol className="relative border-l-2 border-[#E2E8F0] ml-3 space-y-5">
              {TIERS.map((t) => {
                const here = b.terms.tier === t.tier;
                const reached = b.trustScore >= t.min;
                return (
                  <li key={t.tier} className={`relative pl-7 ${reached ? "" : "opacity-55"}`}>
                    <span className={`absolute -left-[9px] top-1 w-4 h-4 rounded-full border-4 ${here ? "bg-[#0F766E] border-[#CCFBF1]" : reached ? "bg-[#10B981] border-white" : "bg-[#CBD5E1] border-white"}`} />
                    <p className={`text-xs font-semibold ${here ? "text-[#0F766E]" : "text-[#64748B]"}`}>Tier {t.tier} · score {t.min}+{here ? " · you are here" : ""}</p>
                    <p className="font-semibold">{t.apr}</p>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>
      )}

      <Card className="p-8">
        <Heading icon={History} right={<span className="text-[11px] font-semibold text-[#94A3B8] bg-[#F8FAFC] px-2 py-1 rounded border border-[#E2E8F0]">Read from the smart contract</span>}>Blockchain record</Heading>
        <Ledger rows={v.ledger} />
      </Card>
    </div>
  );
}
