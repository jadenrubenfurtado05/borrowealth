import React from "react";
import { Link } from "react-router-dom";
import { Fingerprint, BrainCircuit, ShieldCheck, Layers, Scale, CheckCircle2, Info } from "lucide-react";
import { Brand } from "../components/Layout.jsx";
import { TrustCircle } from "../components/ui.jsx";

const LAYERS = [
  { icon: Fingerprint, title: "Verified identity", desc: "Every borrower and lender completes KYC before using the platform." },
  { icon: BrainCircuit, title: "AI credit scoring", desc: "An XGBoost model trained on Indian L&T loan data estimates each applicant's probability of default. Scores below 600 are declined." },
  { icon: ShieldCheck, title: "Reliability and affordability checks", desc: "If the model's explanation fails its reliability check, or EMIs would exceed 50% of income, a person reviews the loan." },
  { icon: Layers, title: "Fractional funding", desc: "Lenders fund pieces from ₹5,000, so a single default costs only that slice." },
  { icon: Scale, title: "Progressive limits", desc: "First loans are capped at 50% of the tier limit; every repaid loan adds 25%. A default freezes borrowing." },
  { icon: CheckCircle2, title: "On-chain audit trail", desc: "Every loan, EMI and Trust Score change is a smart-contract event anyone can verify. Personal data stays off-chain." },
];

const COMPARE = [
  ["Borrowing rate", "14%–24% p.a. for personal loans", "11%–21% p.a., set by your Trust Score tier"],
  ["First-time borrowers", "Often declined without a CIBIL score", "Scored by the AI model on loan, KYC and profile data"],
  ["Approval", "Days of paperwork", "Score in seconds; flagged cases reviewed by a person"],
  ["Lender return", "6%–7% on fixed deposits", "The borrower's rate, minus any defaults (not guaranteed)"],
  ["Transparency", "Internal records", "Every loan and score change is a public contract event"],
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-[#F5F7F9]">
      <header className="max-w-6xl mx-auto px-6 py-6 flex justify-between items-center gap-4">
        <Brand />
        <nav className="flex items-center gap-2">
          <Link to="/login" className="px-4 py-2.5 rounded-xl text-sm font-semibold text-[#0F172A] hover:bg-white">Log in</Link>
          <Link to="/register" className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#0F172A] text-white hover:bg-[#1E293B]">Create account</Link>
        </nav>
      </header>

      <section className="max-w-6xl mx-auto px-6 pt-10 pb-20 grid lg:grid-cols-2 gap-12 items-center">
        <div>
          <h1 className="font-cinzel text-4xl sm:text-5xl font-bold leading-tight text-[#0F172A]">Credit that grows with every EMI you pay</h1>
          <p className="text-lg text-[#475569] mt-6 max-w-xl leading-relaxed">
            BorroWealth scores you with AI, even without a CIBIL history, then lets your repayment record on the blockchain
            raise your Trust Score, lower your rate and increase your limit.
          </p>
          <div className="flex flex-wrap gap-3 mt-8">
            <Link to="/register" className="px-7 py-4 rounded-xl font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white shadow-[0_8px_25px_-8px_rgba(15,118,110,0.6)]">I want to borrow</Link>
            <Link to="/register" className="px-7 py-4 rounded-xl font-semibold bg-white border border-[#E2E8F0] text-[#0F172A] hover:bg-[#F8FAFC]">I want to lend</Link>
          </div>
        </div>
        <div className="bg-[#020617] rounded-[2rem] p-8 text-white border border-[#1E293B] shadow-2xl">
          <div className="flex items-center gap-6">
            <div className="bg-white rounded-full p-1"><TrustCircle score={713} size={120} /></div>
            <div>
              <p className="text-[#94A3B8] text-xs">An example borrower after 12 on-time EMIs</p>
              <p className="font-cinzel text-4xl font-bold mt-1">Tier A</p>
              <p className="text-[#5EEAD4] text-sm mt-1">11% p.a. · limit up to ₹1,12,000</p>
            </div>
          </div>
          <ul className="mt-8 space-y-2 text-sm font-mono text-[#CBD5E1]">
            <li className="flex justify-between"><span>AI score recorded</span><span>648</span></li>
            <li className="flex justify-between"><span>EMI paid on time</span><span className="text-[#34D399]">+6</span></li>
            <li className="flex justify-between"><span>EMI paid 12 days late</span><span className="text-[#FCA5A5]">−12</span></li>
            <li className="flex justify-between"><span>Loan fully repaid</span><span className="text-[#34D399]">+15</span></li>
          </ul>
        </div>
      </section>

      <section className="bg-white border-y border-[#E2E8F0]">
        <div className="max-w-6xl mx-auto px-6 py-16">
          <h2 className="font-cinzel text-3xl font-bold">How lenders are protected</h2>
          <ol className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 mt-8">
            {LAYERS.map((l, i) => (
              <li key={l.title} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-6">
                <l.icon className="w-6 h-6 text-[#0F766E]" />
                <p className="font-bold mt-4">{i + 1}. {l.title}</p>
                <p className="text-sm text-[#64748B] mt-1 leading-relaxed">{l.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-6 py-16">
        <h2 className="font-cinzel text-3xl font-bold">BorroWealth and a bank loan</h2>
        <div className="overflow-x-auto mt-8 bg-white rounded-[2rem] border border-[#E2E8F0] p-4">
          <table className="w-full text-left text-sm">
            <thead><tr>
              <th className="p-4 border-b border-[#E2E8F0]" />
              <th className="p-4 border-b border-[#E2E8F0] font-bold">Traditional bank</th>
              <th className="p-4 border-b border-[#0F766E] text-[#0F766E] font-bold font-cinzel">BorroWealth</th>
            </tr></thead>
            <tbody>
              {COMPARE.map(([f, bank, bw]) => (
                <tr key={f}>
                  <td className="p-4 border-b border-[#F1F5F9] text-[#475569] font-medium">{f}</td>
                  <td className="p-4 border-b border-[#F1F5F9] text-[#64748B]">{bank}</td>
                  <td className="p-4 border-b border-[#F1F5F9] font-semibold">{bw}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-6 text-xs text-[#94A3B8] flex gap-2"><Info className="w-4 h-4 shrink-0" />
          Student project prototype running on a test blockchain with test rupees. A live P2P platform in India must be registered with the RBI as an NBFC-P2P.</p>
      </section>
    </div>
  );
}
