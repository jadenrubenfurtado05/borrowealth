// Labels and arithmetic explanations for on-chain events. The numbers always
// come from the contract; this module only explains them in plain language.

export const KINDS = ["ONBOARD", "REASSESS", "EARLY", "ON_TIME", "LATE", "DEFAULT", "COMPLETED"];
export const STATUS = ["Pending review", "Open for funding", "Active", "Completed", "Defaulted", "Cancelled"];
export const STATUS_KEY = ["review", "open", "active", "completed", "defaulted", "cancelled"];

/** Mirrors BorroWealth.tierFor() */
export function tierFor(score) {
  if (score >= 700) return { tier: "A", aprBps: 1100, base: 150000, category: "Low", minScore: 700 };
  if (score >= 660) return { tier: "B", aprBps: 1400, base: 100000, category: "Low", minScore: 660 };
  if (score >= 630) return { tier: "C", aprBps: 1700, base: 60000, category: "Medium", minScore: 630 };
  if (score >= 600) return { tier: "D", aprBps: 2100, base: 30000, category: "High", minScore: 600 };
  return { tier: "E", aprBps: 0, base: 0, category: "High", minScore: 300 };
}

export function eventLabel(e) {
  switch (e.kind) {
    case "ONBOARD": return "AI score recorded";
    case "REASSESS": return "AI re-assessment";
    case "EARLY": return `EMI ${e.emiNumber} paid early`;
    case "ON_TIME": return `EMI ${e.emiNumber} paid on time`;
    case "LATE": return e.daysLate === 0 ? `EMI ${e.emiNumber} paid late (under a day)` : `EMI ${e.emiNumber} paid ${e.daysLate} day${e.daysLate === 1 ? "" : "s"} late`;
    case "DEFAULT": return "Loan defaulted";
    case "COMPLETED": return "Loan fully repaid";
    default: return e.kind;
  }
}

export function explainTrust(e) {
  const { kind, before, after, delta, daysLate, ai } = e;
  if (e.frozen) return "Account blacklisted after 2 defaults; score no longer changes";
  switch (kind) {
    case "ONBOARD": return `Starts at your AI score: ${after}`;
    case "REASSESS": return `(3 × ${before} + ${ai ?? "AI"}) ÷ 4 = ${after}`;
    case "EARLY":
    case "ON_TIME": {
      const base = Math.max(1, Math.floor(((900 - before) * 25) / 1000));
      const early = kind === "EARLY" ? 1 : 0;
      const streak = delta - base - early;
      let s = `⌊(900 − ${before}) × 25 ÷ 1000⌋ = +${base}`;
      if (early) s += ", early +1";
      if (streak > 0) s += `, 6-in-a-row +${streak}`;
      return s;
    }
    case "LATE": {
      const p = Math.min(40, 8 + Math.floor(daysLate / 3));
      return `−(8 + ⌊${daysLate} ÷ 3⌋) = −${p}${p === 40 ? " (maximum)" : ""}`;
    }
    case "DEFAULT": return "−120; new borrowing frozen";
    case "COMPLETED": return "+15; next loan limit grows 25%";
    default: return "";
  }
}

/** Preview of the contract's rule for the next EMI (display only). */
export function previewDelta(b, kind, daysLate = 0) {
  const s = b.trustScore;
  if (b.blacklisted) return 0;
  const clamp = (x) => Math.max(300, Math.min(900, x));
  if (kind === "EARLY" || kind === "ON_TIME") {
    let g = Math.max(1, Math.floor(((900 - s) * 25) / 1000)) + (kind === "EARLY" ? 1 : 0);
    if ((b.streak + 1) % 6 === 0) g += 3;
    return clamp(s + g) - s;
  }
  if (kind === "LATE") return clamp(s - Math.min(40, 8 + Math.floor(daysLate / 3))) - s;
  return 0;
}
