import React from "react";
import { Link, useParams } from "react-router-dom";
import { ClipboardCheck, AlertTriangle, Users, History, CheckCircle2, XCircle, Gavel, FastForward, ArrowLeft } from "lucide-react";
import { api } from "../../lib/api.js";
import { useLoad, useAction } from "../../lib/hooks.js";
import { formatINR, formatDate, aprText, shortAddr } from "../../lib/format.js";
import { Card, Heading, Button, TierBadge, Empty, Notice, Spinner } from "../../components/ui.jsx";
import { Ledger, ActiveLoanCard, Schedule } from "../../components/Loans.jsx";
import { ScoreView } from "../borrower/Score.jsx";

export default function Admin() {
  const { data: d, loading, error, reload } = useLoad("/admin/overview");
  const { busy, run } = useAction();
  if (loading && !d) return <Spinner />;
  if (error) return <Notice tone="error">{error.message}</Notice>;

  const act = async (label, path, body, success) => { await run(label, () => api(path, { method: "POST", body }), { success }); reload(); };
  const c = d.chain;
  const month = c.periodSeconds >= 86400 ? `${c.periodSeconds / 86400} days` : `${c.periodSeconds} seconds`;
  const stats = [
    ["Users", `${d.stats.borrowers} borrowers · ${d.stats.lenders} lenders`], ["Loans", d.stats.loans],
    ["Disbursed", formatINR(d.stats.disbursedInr)], ["Repaid to lenders", formatINR(d.stats.repaidInr)],
    ["Active / defaulted", `${d.stats.active} / ${d.stats.defaulted}`],
  ];

  return (
    <div className="space-y-6">
      <Card className="p-8">
        <h2 className="font-cinzel text-3xl font-bold">Platform operations</h2>
        <p className="text-xs text-[#94A3B8] mt-2">
          {c.network} · chain date {formatDate(c.now)} · block {c.block} · contract <span className="font-mono">{shortAddr(c.contract)}</span> · 1 loan month = {month}
        </p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-6">
          {stats.map(([k, v]) => (
            <div key={k} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl px-4 py-3">
              <p className="text-[11px] text-[#64748B] font-semibold">{k}</p><p className="font-bold tabular">{v}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card className="p-8">
          <Heading icon={ClipboardCheck} sub="Tier D scores, failed explanation checks and EMIs above 50% of income wait here.">Review queue</Heading>
          {d.pending.length === 0 ? <Empty icon={CheckCircle2} title="Nothing to review" /> : (
            <ul className="space-y-3">
              {d.pending.map((l) => (
                <li key={l.id} className="border border-[#E2E8F0] rounded-2xl p-4">
                  <div className="flex justify-between gap-3">
                    <div>
                      <p className="font-semibold">{l.borrowerName} · loan #{l.id}</p>
                      <p className="text-sm text-[#64748B]">{formatINR(l.principalInr)} over {l.tenure} months at {aprText(l.aprBps)} · {l.purpose}</p>
                      <p className="text-xs text-[#9A3412] mt-1">{l.reviewReasons.join("; ")}</p>
                      {l.affordability && <p className="text-xs text-[#64748B] mt-0.5">EMIs would be {Math.round(l.affordability.foir * 100)}% of income</p>}
                    </div>
                    <TierBadge tier={l.tier} className="self-start" />
                  </div>
                  <div className="flex gap-3 mt-4">
                    <Button variant="teal" disabled={busy} onClick={() => act(`Approve loan #${l.id}`, `/admin/loans/${l.id}/review`, { approve: true }, `Loan #${l.id} approved`)}><CheckCircle2 className="w-4 h-4" /> Approve</Button>
                    <Button variant="danger" disabled={busy} onClick={() => act(`Reject loan #${l.id}`, `/admin/loans/${l.id}/review`, { approve: false }, `Loan #${l.id} rejected`)}><XCircle className="w-4 h-4" /> Reject</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-8">
          <Heading icon={AlertTriangle} sub="An EMI 90+ days past due can be marked as a default; the contract checks the dates.">Overdue loans</Heading>
          {d.overdue.length === 0 ? <Empty icon={CheckCircle2} title="No overdue EMIs" /> : (
            <ul className="space-y-3">
              {d.overdue.map((l) => (
                <li key={l.id} className="border border-[#E2E8F0] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">{l.borrowerName} · loan #{l.id}</p>
                    <p className="text-sm text-[#64748B]">EMI {l.emisPaid + 1} was due {formatDate(l.nextDue)} · <strong className={l.daysPastDue >= 90 ? "text-[#B91C1C]" : "text-[#B45309]"}>{l.daysPastDue} days overdue</strong></p>
                  </div>
                  <Button variant="danger" disabled={busy || l.daysPastDue < 90} onClick={() => act(`Mark loan #${l.id} as defaulted`, `/admin/loans/${l.id}/default`, {}, `Loan #${l.id} marked as defaulted`)}>
                    <Gavel className="w-4 h-4" /> {l.daysPastDue < 90 ? `Default possible in ${90 - l.daysPastDue} days` : "Mark as defaulted"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {c.canTimeTravel && (
        <Card className="p-8">
          <Heading icon={FastForward} sub="Local test chain only. Moves blockchain time forward so you can show early, on-time, late and defaulted EMIs without waiting.">Simulation clock</Heading>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">Chain date <strong>{formatDate(c.now)}</strong></span>
            {[1, 7, 15, 30, 91].map((days) => (
              <Button key={days} variant="light" className="!px-4 !py-2" disabled={busy}
                onClick={() => act("Move time forward", "/admin/clock", { days }, `Moved forward ${days} day${days === 1 ? "" : "s"}`)}>
                +{days} day{days === 1 ? "" : "s"}
              </Button>
            ))}
          </div>
          {d.activeLoans.length > 0 && (
            <ul className="mt-5 text-sm text-[#475569] space-y-1">
              {d.activeLoans.map((l) => (
                <li key={l.id}>Loan #{l.id} ({l.borrowerName}): EMI {l.emisPaid + 1} due {formatDate(l.nextDue)}{l.daysPastDue > 0 ? `, ${l.daysPastDue} days overdue` : ""}</li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card className="p-8">
        <Heading icon={Users}>Users</Heading>
        {d.users.length === 0 ? <Empty title="No users yet">People appear here when they register.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-[#64748B] border-b border-[#E2E8F0]">
                <th className="py-2 pr-3 font-semibold">Name</th><th className="py-2 pr-3 font-semibold">Role</th><th className="py-2 pr-3 font-semibold">KYC</th>
                <th className="py-2 pr-3 font-semibold text-right">Wallet</th><th className="py-2 pr-3 font-semibold text-right">Trust Score</th>
                <th className="py-2 pr-3 font-semibold">Tier</th><th className="py-2 pr-3 font-semibold">EMIs on time / late</th><th className="py-2 font-semibold">Joined</th>
              </tr></thead>
              <tbody>
                {d.users.map((u) => (
                  <tr key={u.id} className="border-b border-[#F1F5F9]">
                    <td className="py-3 pr-3">
                      {u.role === "borrower" ? <Link to={`/admin/borrowers/${u.id}`} className="font-semibold text-[#0F766E] hover:underline">{u.name}</Link> : <span className="font-semibold">{u.name}</span>}
                      <span className="block text-xs text-[#94A3B8]">{u.email}</span>
                    </td>
                    <td className="py-3 pr-3 capitalize">{u.role}</td>
                    <td className="py-3 pr-3">{u.kycVerified ? "Verified" : <span className="text-[#B45309]">Pending</span>}</td>
                    <td className="py-3 pr-3 text-right tabular">{u.balanceInr == null ? "—" : formatINR(u.balanceInr)}</td>
                    <td className="py-3 pr-3 text-right tabular font-bold">{u.credit?.trustScore ?? "—"}</td>
                    <td className="py-3 pr-3">{u.credit ? <TierBadge tier={u.credit.tier} /> : "—"}</td>
                    <td className="py-3 pr-3 tabular">{u.credit ? `${u.credit.onTime} / ${u.credit.late}${u.credit.defaults ? ` · ${u.credit.defaults} default` : ""}` : "—"}</td>
                    <td className="py-3 text-[#64748B]">{new Date(u.createdAt).toLocaleDateString("en-IN")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-8">
        <Heading icon={History}>Blockchain ledger</Heading>
        <Ledger rows={d.ledger} />
      </Card>
    </div>
  );
}

export function AdminBorrower() {
  const { id } = useParams();
  const { data, loading, error } = useLoad(`/admin/borrowers/${id}`);
  if (loading && !data) return <Spinner />;
  if (error) return <Notice tone="error">{error.message}</Notice>;
  const v = data.view;
  return (
    <div className="space-y-6">
      <Link to="/admin" className="inline-flex items-center gap-2 text-sm font-semibold text-[#0F766E]"><ArrowLeft className="w-4 h-4" /> Back to operations</Link>
      <ScoreView v={v} title={`${data.user.name}'s Trust Score`} />
      {v.activeLoan && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <ActiveLoanCard loan={v.activeLoan} chainNow={v.chainNow} periodSeconds={v.periodSeconds} readOnly />
          <Card className="xl:col-span-2 p-8"><Heading>Repayment schedule</Heading><Schedule loan={v.activeLoan} /></Card>
        </div>
      )}
    </div>
  );
}
