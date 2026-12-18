import React, { useState } from "react";
import { ShieldCheck, Loader2, Wallet, Plus } from "lucide-react";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useAction } from "../lib/hooks.js";
import { formatINR, shortAddr } from "../lib/format.js";
import { Card, DarkCard, Button, Field, FieldError, inputCls, Notice } from "./ui.jsx";

/** KYC form shown until the user is verified. */
export function KycForm() {
  const { user, setUser } = useAuth();
  const [f, setF] = useState({ pan: "", aadhaar: "", consent: false });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(f.pan.trim().toUpperCase())) errs.pan = "PAN must look like ABCDE1234F";
    if (!/^[2-9]\d{11}$/.test(f.aadhaar.replace(/\s/g, ""))) errs.aadhaar = "Aadhaar must be 12 digits and can't start with 0 or 1";
    if (!f.consent) errs.consent = "Tick the consent box to continue";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true); setError(null);
    try { setUser((await api("/account/kyc", { method: "POST", body: f })).user); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  return (
    <Card className="max-w-2xl mx-auto p-8 md:p-12 relative overflow-hidden">
      <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-[#0F766E] via-[#F59E0B] to-[#0F766E]" />
      <div className="w-16 h-16 bg-[#F0FDF4] border border-[#BBF7D0] text-[#0F766E] rounded-2xl flex items-center justify-center mb-6">
        <ShieldCheck className="w-8 h-8" />
      </div>
      <h2 className="font-cinzel text-3xl font-bold">Verify your identity</h2>
      <p className="text-[#64748B] mt-2 mb-8">
        {user.role === "borrower" ? "KYC is required before you can get a credit score or borrow." : "KYC is required before you can add money or fund loans."}
      </p>
      <form onSubmit={submit} className="space-y-5" noValidate>
        <Field label="PAN number">
          <input className={`${inputCls} uppercase`} maxLength={10} autoComplete="off" value={f.pan}
                 onChange={(e) => setF((x) => ({ ...x, pan: e.target.value.toUpperCase() }))} />
          <FieldError>{errors.pan}</FieldError>
        </Field>
        <Field label="Aadhaar number" hint="We store only the last 4 digits.">
          <input className={inputCls} inputMode="numeric" maxLength={14} autoComplete="off" value={f.aadhaar}
                 onChange={(e) => setF((x) => ({ ...x, aadhaar: e.target.value }))} />
          <FieldError>{errors.aadhaar}</FieldError>
        </Field>
        <label className="flex gap-3 text-sm text-[#475569] cursor-pointer">
          <input type="checkbox" className="w-4 h-4 mt-0.5 accent-[#0F766E]" checked={f.consent}
                 onChange={(e) => setF((x) => ({ ...x, consent: e.target.checked }))} />
          <span>I consent to BorroWealth verifying these documents for KYC.</span>
        </label>
        <FieldError>{errors.consent}</FieldError>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" variant="teal" className="w-full !py-4" disabled={busy}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />} Verify and continue
        </Button>
        <p className="text-xs text-[#94A3B8]">Prototype: documents are format-checked only. A live platform would verify them through DigiLocker.</p>
      </form>
    </Card>
  );
}

/** Wallet balance with an "add test money" form. */
export function WalletCard({ wallet, onChange, note }) {
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState(null);
  const { busy, run } = useAction();
  async function deposit(e) {
    e.preventDefault();
    const n = Number(amount);
    if (!Number.isInteger(n) || n < 100) { setErr("Enter a whole amount of at least ₹100"); return; }
    setErr(null);
    await run("Add money", () => api("/account/wallet/deposit", { method: "POST", body: { amount: n } }), { success: `${formatINR(n)} added` });
    setAmount("");
    onChange?.();
  }
  return (
    <DarkCard className="p-7 h-full">
      <div className="flex items-center gap-2 text-[#94A3B8] text-xs font-semibold"><Wallet className="w-4 h-4" /> Wallet</div>
      <p className="font-cinzel text-4xl font-bold mt-3 tabular">{formatINR(wallet.balanceInr)}</p>
      <p className="text-xs text-[#64748B] mt-1 font-mono" title={wallet.address}>{shortAddr(wallet.address)}</p>
      {note && <p className="text-xs text-[#94A3B8] mt-3">{note}</p>}
      <form onSubmit={deposit} className="mt-5 flex gap-2">
        <input aria-label="Amount to add in rupees" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)}
               className="flex-1 min-w-0 px-4 py-2.5 rounded-xl bg-white/10 border border-white/15 text-white font-semibold outline-none focus:ring-2 focus:ring-[#14B8A6]" />
        <Button type="submit" variant="teal" className="!py-2.5" disabled={busy}><Plus className="w-4 h-4" /> Add</Button>
      </form>
      {err && <p className="text-xs text-[#FCA5A5] mt-2">{err}</p>}
      <p className="text-[11px] text-[#64748B] mt-3">Test rupees (BW₹) for this prototype. In production this would be a UPI deposit.</p>
    </DarkCard>
  );
}
