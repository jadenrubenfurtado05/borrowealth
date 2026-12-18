import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Eye, EyeOff, HandCoins, Landmark, ShieldCheck, Loader2, Lock } from "lucide-react";
import { useAuth } from "../lib/auth.jsx";
import { Brand } from "../components/Layout.jsx";
import { Button, Field, FieldError, inputCls, Notice } from "../components/ui.jsx";

export const homeFor = (user) => (user.role === "admin" ? "/admin" : user.role === "lender" ? "/app/portfolio" : "/app/credit");

function Shell({ title, sub, children, dark = false }) {
  return (
    <div className={`min-h-screen flex flex-col ${dark ? "bg-[#020617]" : "bg-[#F5F7F9]"}`}>
      <header className="max-w-6xl w-full mx-auto px-6 py-6 flex justify-between items-center">
        {dark ? (
          <Link to="/" className="flex items-center gap-3 text-white">
            <span className="w-10 h-10 rounded-xl bg-[#0F766E] flex items-center justify-center"><Lock className="w-5 h-5" /></span>
            <span className="font-cinzel font-bold text-xl">BorroWealth Admin</span>
          </Link>
        ) : <Brand />}
      </header>
      <main className="flex-1 flex items-start sm:items-center justify-center px-4 pb-16">
        <div className={`w-full max-w-md rounded-[2rem] border p-8 sm:p-10 ${dark ? "bg-[#0F172A] border-[#1E293B] text-white" : "bg-white border-[#E2E8F0] shadow-[0_8px_30px_rgb(0,0,0,0.04)]"}`}>
          <h1 className="font-cinzel text-3xl font-bold">{title}</h1>
          {sub && <p className={`text-sm mt-2 ${dark ? "text-[#94A3B8]" : "text-[#64748B]"}`}>{sub}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}

function PasswordInput({ value, onChange, autoComplete, id, dark }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={show ? "text" : "password"} value={value} onChange={onChange} autoComplete={autoComplete}
             className={`${inputCls} pr-12 ${dark ? "!bg-[#020617] !border-[#334155] !text-white" : ""}`} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#475569]">
        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}

// ------------------------------------------------------------------------------- login
export function Login({ admin = false }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!email.trim() || !password) { setError("Enter your email and password."); return; }
    setBusy(true); setError(null);
    try {
      const user = admin ? await auth.adminLogin(email, password) : await auth.login(email, password);
      navigate(location.state?.from || homeFor(user), { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const dark = admin;
  const label = dark ? "text-[#CBD5E1]" : "";
  return (
    <Shell dark={dark} title={admin ? "Administrator sign in" : "Welcome back"}
      sub={admin ? "Platform operations: loan reviews, defaults and users." : "Log in to your borrower or lender account."}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        <label className="block space-y-1.5">
          <span className={`text-xs font-semibold text-[#475569] ${label}`}>Email</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)}
                 className={`${inputCls} ${dark ? "!bg-[#020617] !border-[#334155] !text-white" : ""}`} />
        </label>
        <label className="block space-y-1.5" htmlFor="pw">
          <span className={`text-xs font-semibold text-[#475569] ${label}`}>Password</span>
          <PasswordInput id="pw" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dark={dark} />
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" variant="teal" className="w-full !py-4" disabled={busy}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />} Log in
        </Button>
      </form>
      {admin ? (
        <p className="text-xs text-[#64748B] mt-8">Not an administrator? <Link to="/login" className="text-[#5EEAD4] font-semibold">Go to the user login</Link></p>
      ) : (
        <div className="text-sm text-[#64748B] mt-8 space-y-2">
          <p>New to BorroWealth? <Link to="/register" className="text-[#0F766E] font-semibold">Create an account</Link></p>
          <p className="text-xs">Platform administrator? <Link to="/admin/login" className="text-[#0F766E] font-semibold">Admin login</Link></p>
        </div>
      )}
    </Shell>
  );
}

// ------------------------------------------------------------------------------- register
const RULES = {
  name: (v) => (v.trim().length >= 2 ? null : "Enter your full name"),
  email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? null : "Enter a valid email address"),
  phone: (v) => (/^(\+91[\s-]?)?[6-9]\d{9}$/.test(v.trim()) ? null : "Enter a 10-digit Indian mobile number"),
  password: (v) => (v.length < 8 ? "Use at least 8 characters" : !/[A-Za-z]/.test(v) || !/\d/.test(v) ? "Include at least one letter and one number" : null),
};

export function Register() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [f, setF] = useState({ role: "", name: "", email: "", phone: "", password: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  function validate() {
    const e = {};
    if (!f.role) e.role = "Choose whether you want to borrow or lend";
    for (const k of ["name", "email", "phone", "password"]) { const m = RULES[k](f[k]); if (m) e[k] = m; }
    if (!e.password && f.confirm !== f.password) e.confirm = "Passwords don't match";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev) {
    ev.preventDefault();
    setServerError(null);
    if (!validate()) return;
    setBusy(true);
    try {
      const { confirm, ...body } = f;
      const user = await auth.register(body);
      navigate(homeFor(user), { replace: true });
    } catch (err) {
      if (err.field) setErrors((x) => ({ ...x, [err.field]: err.message })); else setServerError(err.message);
    } finally { setBusy(false); }
  }

  const roles = [
    { id: "borrower", title: "Borrow", text: "Get an AI credit score and a loan from verified lenders.", icon: HandCoins },
    { id: "lender", title: "Lend", text: "Fund pieces of AI-assessed loans and earn interest.", icon: Landmark },
  ];

  return (
    <Shell title="Create your account" sub="One account type per person. You can't switch roles later.">
      <form onSubmit={submit} className="space-y-5" noValidate>
        <fieldset>
          <legend className="text-xs font-semibold text-[#475569] mb-2">I want to</legend>
          <div className="grid grid-cols-2 gap-3">
            {roles.map((r) => (
              <label key={r.id} className={`cursor-pointer rounded-2xl border p-4 transition-colors ${f.role === r.id
                ? "border-[#0F766E] bg-[#F0FDFA] ring-2 ring-[#0F766E]/20" : "border-[#E2E8F0] bg-[#F8FAFC] hover:bg-white"}`}>
                <input type="radio" name="role" value={r.id} checked={f.role === r.id} onChange={set("role")} className="sr-only" />
                <r.icon className={`w-6 h-6 mb-2 ${f.role === r.id ? "text-[#0F766E]" : "text-[#94A3B8]"}`} />
                <span className="block font-bold text-[#0F172A]">{r.title}</span>
                <span className="block text-xs text-[#64748B] mt-1 leading-snug">{r.text}</span>
              </label>
            ))}
          </div>
          <FieldError>{errors.role}</FieldError>
        </fieldset>
        <Field label="Full name"><input className={inputCls} autoComplete="name" value={f.name} onChange={set("name")} /><FieldError>{errors.name}</FieldError></Field>
        <Field label="Email"><input className={inputCls} type="email" autoComplete="email" value={f.email} onChange={set("email")} /><FieldError>{errors.email}</FieldError></Field>
        <Field label="Mobile number"><input className={inputCls} type="tel" autoComplete="tel" inputMode="numeric" value={f.phone} onChange={set("phone")} /><FieldError>{errors.phone}</FieldError></Field>
        <label className="block space-y-1.5" htmlFor="pw1">
          <span className="text-xs font-semibold text-[#475569]">Password</span>
          <PasswordInput id="pw1" value={f.password} onChange={set("password")} autoComplete="new-password" />
          <span className="block text-[11px] text-[#94A3B8]">At least 8 characters, with a letter and a number</span>
          <FieldError>{errors.password}</FieldError>
        </label>
        <label className="block space-y-1.5" htmlFor="pw2">
          <span className="text-xs font-semibold text-[#475569]">Confirm password</span>
          <PasswordInput id="pw2" value={f.confirm} onChange={set("confirm")} autoComplete="new-password" />
          <FieldError>{errors.confirm}</FieldError>
        </label>
        {serverError && <Notice tone="error">{serverError}</Notice>}
        <Button type="submit" variant="teal" className="w-full !py-4" disabled={busy}>
          {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Creating your account and wallet…</> : "Create account"}
        </Button>
      </form>
      <p className="text-sm text-[#64748B] mt-8">Already have an account? <Link to="/login" className="text-[#0F766E] font-semibold">Log in</Link></p>
    </Shell>
  );
}
