export const formatINR = (value) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 })
    .format(Number(value || 0));

export const formatCompactINR = (value) => {
  const v = Number(value || 0);
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(2)}Cr`;
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(v % 1e5 === 0 ? 0 : 2)}L`;
  return formatINR(v);
};

export const pct = (v, d = 0) => `${(Number(v) * 100).toFixed(d)}%`;
export const aprText = (bps) => (bps ? `${(Number(bps) / 100).toFixed(1)}% p.a.` : "—");

export const shortAddr = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—");
export const shortHash = (h) => (h ? `${h.slice(0, 8)}…${h.slice(-6)}` : "—");

export const formatDate = (unixSeconds) =>
  unixSeconds
    ? new Date(Number(unixSeconds) * 1000).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "—";

export const formatDateTime = (unixSeconds) =>
  unixSeconds
    ? new Date(Number(unixSeconds) * 1000).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—";

/** "dd-mm-yy" as the AI service expects */
export const ddmmyy = (unixSeconds) => {
  const d = new Date(Number(unixSeconds) * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCFullYear() % 100)}`;
};

export const firstName = (name) => (name || "").replace(/^(Dr|Mr|Ms|Mrs)\.?\s+/, "").split(" ")[0];

/** Reducing-balance EMI in whole rupees - identical integer maths to the smart contract. */
export function emiFor(principal, aprBps, tenure) {
  const P = BigInt(Math.round(principal)), n = Number(tenure);
  if (!aprBps) return Number((P + BigInt(n) - 1n) / BigInt(n));
  const one = 10n ** 18n;
  const r = (BigInt(aprBps) * one) / 120000n;
  let pow = one;
  for (let i = 0; i < n; i++) pow = (pow * (one + r)) / one;
  const num = P * r * pow;
  const den = (pow - one) * one;
  return Number((num + den - 1n) / den);
}
