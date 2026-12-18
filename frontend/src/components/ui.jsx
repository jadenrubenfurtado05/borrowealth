import React from "react";
import { CheckCircle2, XCircle, Loader2, Info, X, ExternalLink } from "lucide-react";
import { TIER_THEME } from "../lib/rules.js";
import { shortHash } from "../lib/format.js";
import { useToast } from "../lib/toast.jsx";

export const Card = ({ className = "", children, ...rest }) => (
  <div className={`bg-white rounded-[2rem] border border-[#E2E8F0] shadow-[0_8px_30px_rgb(0,0,0,0.04)] ${className}`} {...rest}>
    {children}
  </div>
);

export const DarkCard = ({ className = "", children }) => (
  <div className={`bg-[#020617] rounded-[2rem] text-white relative overflow-hidden shadow-2xl border border-[#1E293B] ${className}`}>
    <div className="absolute top-0 right-0 w-40 h-40 bg-[#0F766E]/30 blur-[60px] rounded-full pointer-events-none" />
    <div className="relative">{children}</div>
  </div>
);

export const Heading = ({ icon: Icon, children, right, sub }) => (
  <div className="mb-6">
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center">
        {Icon && <Icon className="w-5 h-5 text-[#0F766E] mr-3 shrink-0" />}
        <h3 className="font-cinzel text-xl font-bold text-[#0F172A]">{children}</h3>
      </div>
      {right}
    </div>
    {sub && <p className="text-sm text-[#64748B] mt-2 max-w-2xl">{sub}</p>}
  </div>
);

export const Label = ({ children }) => (
  <p className="text-[#64748B] text-xs font-semibold mb-1">{children}</p>
);

export const TierBadge = ({ tier, className = "" }) => (
  <span className={`inline-flex items-center whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-bold border ${TIER_THEME[tier] || TIER_THEME.E} ${className}`}>
    Tier {tier}
  </span>
);

export function Button({ variant = "dark", className = "", children, disabled, ...rest }) {
  const base = "inline-flex items-center justify-center gap-2 font-semibold rounded-xl transition-colors disabled:cursor-not-allowed disabled:opacity-50 px-5 py-3 text-sm";
  const styles = {
    dark: "bg-[#0F172A] hover:bg-[#1E293B] text-white",
    teal: "bg-[#0F766E] hover:bg-[#115E59] text-white shadow-[0_8px_25px_-8px_rgba(15,118,110,0.6)]",
    light: "bg-[#F8FAFC] hover:bg-white border border-[#E2E8F0] text-[#0F172A]",
    danger: "bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B]",
    ghost: "text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]",
  };
  return <button className={`${base} ${styles[variant]} ${className}`} disabled={disabled} {...rest}>{children}</button>;
}

/** Score ring on the 300-900 scale. */
export function TrustCircle({ score, size = 132, label = "Trust" }) {
  const radius = size * 0.36;
  const c = 2 * Math.PI * radius;
  const frac = score ? Math.max(0, Math.min(1, (score - 300) / 600)) : 0;
  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}
         role="img" aria-label={`${label} score ${score ?? "not set"} out of 900`}>
      <svg className="w-full h-full -rotate-90">
        <circle cx="50%" cy="50%" r={radius} stroke="#F1F5F9" strokeWidth="9" fill="transparent" />
        <circle cx="50%" cy="50%" r={radius} stroke="#0F766E" strokeWidth="9" fill="transparent"
                strokeDasharray={c} strokeDashoffset={c - frac * c} strokeLinecap="round"
                className="transition-all duration-1000 ease-out" />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="font-cinzel font-bold text-[#0F172A] tabular" style={{ fontSize: size * 0.24 }}>{score ?? "—"}</span>
        <span className="text-[#64748B] font-semibold" style={{ fontSize: Math.max(10, size * 0.085) }}>{label}</span>
      </div>
    </div>
  );
}

export const Stat = ({ label, value, sub, accent }) => (
  <div className="bg-[#F8FAFC] p-4 rounded-2xl border border-[#E2E8F0]">
    <Label>{label}</Label>
    <p className={`text-lg font-bold tabular ${accent || "text-[#0F172A]"}`}>{value}</p>
    {sub && <p className="text-[11px] text-[#94A3B8] mt-0.5">{sub}</p>}
  </div>
);

export function Empty({ icon: Icon = Info, title, children, action }) {
  return (
    <div className="text-center py-12 px-6">
      <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] flex items-center justify-center">
        <Icon className="w-6 h-6" />
      </div>
      <p className="font-semibold text-[#0F172A]">{title}</p>
      {children && <p className="text-sm text-[#64748B] mt-1 max-w-md mx-auto">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Toasts() {
  const { toasts, dismiss } = useToast();
  return (
    <div className="fixed bottom-24 lg:bottom-6 right-4 z-[60] space-y-3 w-[min(380px,calc(100vw-2rem))]" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`rounded-2xl border p-4 shadow-lg bg-white flex gap-3 ${
          t.kind === "error" ? "border-[#FECACA]" : t.kind === "success" ? "border-[#BBF7D0]" : "border-[#E2E8F0]"}`}>
          {t.kind === "pending" && <Loader2 className="w-5 h-5 text-[#0F766E] animate-spin shrink-0" />}
          {t.kind === "success" && <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0" />}
          {t.kind === "error" && <XCircle className="w-5 h-5 text-[#EF4444] shrink-0" />}
          {t.kind === "info" && <Info className="w-5 h-5 text-[#0369A1] shrink-0" />}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#0F172A]">{t.title}</p>
            {t.body && <p className="text-xs text-[#64748B] mt-0.5 break-words">{t.body}</p>}
            {t.hash && (t.href
              ? <a href={t.href} target="_blank" rel="noreferrer" className="text-xs font-mono text-[#0F766E] inline-flex items-center gap-1 mt-1">{shortHash(t.hash)} <ExternalLink className="w-3 h-3" /></a>
              : <p className="text-xs font-mono text-[#0F766E] mt-1">Tx {shortHash(t.hash)}</p>)}
          </div>
          {t.kind !== "pending" && (
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="text-[#94A3B8] hover:text-[#0F172A] self-start">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export const Field = ({ label, hint, children }) => (
  <label className="block space-y-1.5">
    <span className="text-xs font-semibold text-[#475569]">{label}</span>
    {children}
    {hint && <span className="block text-[11px] text-[#94A3B8]">{hint}</span>}
  </label>
);

export const inputCls = "w-full px-4 py-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl focus:ring-2 focus:ring-[#0F766E] focus:border-[#0F766E] outline-none font-semibold text-[#0F172A] tabular";

export function FieldError({ children }) {
  return children ? <span className="block text-xs text-[#B91C1C] font-medium" role="alert">{children}</span> : null;
}

export function Notice({ tone = "info", children, className = "" }) {
  const tones = {
    info: "bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]",
    error: "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]",
    success: "bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]",
    warn: "bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]",
  };
  return <div className={`rounded-2xl border p-4 text-sm ${tones[tone]} ${className}`}>{children}</div>;
}

export function Spinner({ label = "Loading…" }) {
  return <p className="text-center text-[#64748B] py-16 text-sm">{label}</p>;
}
