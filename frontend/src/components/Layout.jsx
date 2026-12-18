import React, { useEffect, useState } from "react";
import { NavLink, Link, useNavigate } from "react-router-dom";
import { LayoutDashboard, BrainCircuit, Activity, PieChart, Wallet, Gavel, LogOut, Globe, Cpu, Database, AlertCircle } from "lucide-react";
import { useAuth } from "../lib/auth.jsx";
import { api } from "../lib/api.js";
import { Toasts } from "./ui.jsx";

export const AntLogo = ({ className }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" className={className} fill="currentColor" aria-hidden="true">
    <path d="M 28 50 C 28 43, 36 43, 36 50 C 36 57, 28 57, 28 50 Z" />
    <path d="M 39 50 C 39 46, 51 46, 51 50 C 51 54, 39 54, 39 50 Z" />
    <path d="M 54 50 C 54 42, 74 42, 74 50 C 74 58, 54 58, 54 50 Z" />
    {["M 42 47 Q 38 34 26 38", "M 45 47 Q 45 34 53 30", "M 48 47 Q 56 34 68 38",
      "M 42 53 Q 38 66 26 62", "M 45 53 Q 45 66 53 70", "M 48 53 Q 56 66 68 62"].map((d) => (
      <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    ))}
    <path d="M 30 46 Q 24 34 16 38" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M 30 54 Q 24 66 16 62" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export function Brand({ to = "/" }) {
  return (
    <Link to={to} className="flex items-center shrink-0" aria-label="BorroWealth home">
      <span className="w-11 h-11 bg-gradient-to-br from-[#0F766E] to-[#115E59] rounded-xl flex items-center justify-center mr-3 shadow-lg shadow-[#0F766E]/20 border border-[#134E4A]">
        <AntLogo className="text-[#CCFBF1] w-7 h-7" />
      </span>
      <span className="hidden sm:flex flex-col items-start">
        <span className="font-cinzel font-bold text-2xl tracking-tight leading-none text-[#0F172A]">BorroWealth</span>
        <span className="text-[11px] text-[#64748B] font-medium mt-1">Smart P2P credit</span>
      </span>
    </Link>
  );
}

const NAV = {
  borrower: [
    { to: "/app/credit", label: "My credit", icon: LayoutDashboard },
    { to: "/app/apply", label: "AI credit", icon: BrainCircuit },
    { to: "/app/score", label: "Score engine", icon: Activity },
    { to: "/app/market", label: "Marketplace", icon: PieChart },
  ],
  lender: [
    { to: "/app/portfolio", label: "Portfolio", icon: Wallet },
    { to: "/app/market", label: "Marketplace", icon: PieChart },
  ],
  admin: [
    { to: "/admin", label: "Operations", icon: Gavel, end: true },
    { to: "/admin/market", label: "Marketplace", icon: PieChart },
  ],
};

function StatusBar() {
  const [h, setH] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => api("/health").then((d) => alive && setH(d)).catch(() => alive && setH({ down: true }));
    load();
    const t = setInterval(load, 15000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  const dot = (ok) => (ok ? "text-[#10B981]" : "text-[#F87171]");
  return (
    <div className="bg-[#020617] text-[#94A3B8] text-xs py-2 px-4 border-b border-[#1E293B]">
      <div className="max-w-[90rem] mx-auto flex flex-wrap gap-x-6 gap-y-1 items-center justify-between">
        {h?.down ? (
          <span className="text-[#FCA5A5] flex items-center"><AlertCircle className="w-3 h-3 mr-1.5" />Server offline: start the backend (cd backend, npm start)</span>
        ) : (
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <span className="flex items-center"><Globe className={`w-3 h-3 mr-1.5 ${dot(h?.blockchain)}`} />{h?.network || "Blockchain"}{h && !h.blockchain && <span className="text-[#FCA5A5] ml-1">offline</span>}</span>
            <span className="flex items-center"><Database className={`w-3 h-3 mr-1.5 ${dot(h?.database)}`} />MongoDB</span>
            <span className="flex items-center"><Cpu className={`w-3 h-3 mr-1.5 ${dot(h?.ai)}`} />AI model {h?.modelVersion ? <strong className="text-white ml-1">{h.modelVersion}</strong> : h ? <span className="text-[#FCA5A5] ml-1">offline</span> : ""}</span>
          </div>
        )}
        {h?.blockchainError && <span className="text-[#FCA5A5]">{h.blockchainError}</span>}
      </div>
    </div>
  );
}

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const nav = NAV[user.role] || [];
  const navigate = useNavigate();
  const out = () => { logout(); navigate(user.role === "admin" ? "/admin/login" : "/login"); };
  const roleLabel = { borrower: "Borrower", lender: "Lender", admin: "Administrator" }[user.role];

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <StatusBar />
      <nav className="bg-white/90 backdrop-blur-md border-b border-[#E2E8F0] sticky top-0 z-50 shadow-sm">
        <div className="max-w-[90rem] mx-auto px-4 sm:px-6 lg:px-8 flex justify-between items-center h-20 gap-4">
          <div className="flex items-center gap-8 min-w-0">
            <Brand to={nav[0]?.to || "/"} />
            <div className="hidden lg:flex gap-1 bg-[#F1F5F9] p-1.5 rounded-2xl border border-[#E2E8F0]">
              {nav.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.end}
                  className={({ isActive }) => `px-4 py-2.5 rounded-xl flex items-center text-sm font-semibold transition-colors border ${
                    isActive ? "bg-white text-[#0F766E] shadow-sm border-[#E2E8F0]" : "text-[#475569] hover:text-[#0F172A] border-transparent"}`}>
                  <n.icon className="w-4 h-4 mr-2" />{n.label}
                </NavLink>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center bg-white border border-[#E2E8F0] rounded-2xl pl-1.5 pr-4 py-1.5 shadow-sm">
              <span className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#0F766E] to-[#14B8A6] flex items-center justify-center text-white font-cinzel font-bold mr-3">
                {user.name.charAt(0)}
              </span>
              <span className="flex flex-col min-w-0">
                <span className="text-[11px] text-[#64748B] font-medium">{roleLabel}{user.role !== "admin" && (user.kycVerified ? " · KYC verified" : " · KYC pending")}</span>
                <span className="text-sm font-bold text-[#0F172A] leading-tight truncate max-w-[9rem] sm:max-w-[12rem]">{user.name}</span>
              </span>
            </div>
            <button onClick={out} className="p-3 rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]" aria-label="Log out" title="Log out">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </nav>
      <main className="max-w-[90rem] mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-10">{children}</main>
      {nav.length > 0 && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-md border-t border-[#E2E8F0] flex justify-around p-2 z-50">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => `flex flex-col items-center px-3 py-2 rounded-2xl min-w-[64px] ${isActive ? "text-[#0F766E] bg-[#F1F5F9]" : "text-[#64748B]"}`}>
              <n.icon className="w-5 h-5 mb-1" />
              <span className="text-[10px] font-semibold">{n.label.split(" ")[0]}</span>
            </NavLink>
          ))}
        </div>
      )}
      <Toasts />
    </div>
  );
}
