import React from "react";
import { Link } from "react-router-dom";
import { Wallet, Coins, ArrowDownToLine, Activity, PieChart, History } from "lucide-react";
import { useLoad } from "../../lib/hooks.js";
import { formatINR } from "../../lib/format.js";
import { Card, Heading, TierBadge, Empty, Notice, Spinner } from "../../components/ui.jsx";
import { WalletCard } from "../../components/Account.jsx";
import { Ledger } from "../../components/Loans.jsx";

export default function Portfolio() {
  const { data: d, loading, error, reload } = useLoad("/loans/portfolio");
  if (loading && !d) return <Spinner />;
  if (error) return <Notice tone="error">{error.message}</Notice>;
  const t = d.totals;
  const stats = [
    { label: "Invested", value: formatINR(t.investedInr), sub: `${d.loans.length} loan${d.loans.length === 1 ? "" : "s"}`, icon: Coins },
    { label: "Received so far", value: formatINR(t.receivedInr), sub: "principal + interest", icon: ArrowDownToLine },
    { label: "Expected total", value: formatINR(t.expectedInr), sub: "if every EMI is paid", icon: Activity },
    { label: "Lost to defaults", value: formatINR(t.lostInr), sub: t.lostInr ? "unrecovered principal" : "none so far", icon: PieChart },
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <WalletCard wallet={d.wallet} onChange={reload} note="Money you fund comes from here, and EMI repayments land here." />
        <div className="xl:col-span-2 grid grid-cols-2 gap-4">
          {stats.map((s) => (
            <Card key={s.label} className="p-6">
              <div className="p-3 rounded-2xl bg-[#F0FDF4] text-[#0F766E] w-fit mb-5"><s.icon className="w-5 h-5" /></div>
              <p className="text-[#64748B] text-xs font-semibold mb-1">{s.label}</p>
              <p className="font-cinzel text-2xl font-bold tabular">{s.value}</p>
              <p className="text-[11px] text-[#94A3B8] mt-1">{s.sub}</p>
            </Card>
          ))}
        </div>
      </div>
      <Card className="p-8">
        <Heading icon={Wallet}>Your loans</Heading>
        {d.loans.length === 0 ? (
          <Empty title="You haven't funded a loan yet" action={<Link to="/app/market" className="inline-flex px-5 py-3 rounded-xl font-semibold text-sm bg-[#0F172A] text-white">Browse the marketplace</Link>}>
            Spread your money across several borrowers: fractional funding limits what one default can cost you.
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-[#64748B] border-b border-[#E2E8F0]">
                <th className="py-2 pr-3 font-semibold">Loan</th><th className="py-2 pr-3 font-semibold">Borrower</th><th className="py-2 pr-3 font-semibold">Tier</th>
                <th className="py-2 pr-3 font-semibold text-right">Your share</th><th className="py-2 pr-3 font-semibold text-right">Received</th>
                <th className="py-2 pr-3 font-semibold">Repaid</th><th className="py-2 font-semibold">Status</th>
              </tr></thead>
              <tbody>
                {d.loans.map((l) => (
                  <tr key={l.id} className="border-b border-[#F1F5F9]">
                    <td className="py-3 pr-3">#{l.id} <span className="text-[#94A3B8]">{l.purpose}</span></td>
                    <td className="py-3 pr-3">{l.borrowerName}</td>
                    <td className="py-3 pr-3"><TierBadge tier={l.tier} /></td>
                    <td className="py-3 pr-3 text-right tabular">{formatINR(l.myContributionInr)} <span className="text-[#94A3B8]">({Math.round(l.share * 100)}%)</span></td>
                    <td className="py-3 pr-3 text-right tabular">{formatINR(l.receivedInr)}</td>
                    <td className="py-3 pr-3 tabular">{l.emisPaid}/{l.tenure}</td>
                    <td className={`py-3 font-semibold ${l.status === 4 ? "text-[#B91C1C]" : l.status === 3 ? "text-[#047857]" : "text-[#0F766E]"}`}>
                      {l.statusLabel}{l.status === 2 && l.daysPastDue > 0 ? ` · ${l.daysPastDue}d overdue` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card className="p-8">
        <Heading icon={History}>Activity on your loans</Heading>
        <Ledger rows={d.ledger} />
      </Card>
    </div>
  );
}
