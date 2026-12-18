// Display-only constants. All scoring logic and explanations come from the backend / contract.
export const KIND_STYLE = {
  ONBOARD: { label: "AI score recorded", color: "#0F766E" },
  REASSESS: { label: "AI re-assessment", color: "#6D28D9" },
  EARLY: { label: "Paid early", color: "#059669" },
  ON_TIME: { label: "Paid on time", color: "#10B981" },
  LATE: { label: "Paid late", color: "#D97706" },
  DEFAULT: { label: "Defaulted", color: "#DC2626" },
  COMPLETED: { label: "Loan repaid", color: "#0369A1" },
};

export const TIER_BANDS = [
  { tier: "A", from: 700, to: 900, fill: "#ECFDF5" },
  { tier: "B", from: 660, to: 700, fill: "#F0F9FF" },
  { tier: "C", from: 630, to: 660, fill: "#FFFBEB" },
  { tier: "D", from: 600, to: 630, fill: "#FFF7ED" },
  { tier: "E", from: 300, to: 600, fill: "#FEF2F2" },
];

export const TIER_THEME = {
  A: "bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]",
  B: "bg-[#F0F9FF] text-[#075985] border-[#BAE6FD]",
  C: "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]",
  D: "bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]",
  E: "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]",
};

export const TIERS = [
  { tier: "A", min: 700, apr: "11% p.a.", base: 150000 },
  { tier: "B", min: 660, apr: "14% p.a.", base: 100000 },
  { tier: "C", min: 630, apr: "17% p.a.", base: 60000 },
  { tier: "D", min: 600, apr: "21% p.a.", base: 30000 },
];
