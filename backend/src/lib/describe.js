import { KINDS, eventLabel } from "./rules.js";

const inr = (v) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(v || 0));
const apr = (bps) => `${(bps / 100).toFixed(1)}% p.a.`;

/** One readable sentence per contract event, with names instead of addresses. */
export function describeEvent(e, nameOf) {
  const a = e.args;
  switch (e.name) {
    case "Assessed": return `AI score ${a.aiScore} recorded for ${nameOf(a.borrower)}${a.reviewRequired ? " (flagged for review)" : ""}`;
    case "TrustScoreUpdated": {
      const ev = { kind: KINDS[a.kind], daysLate: a.daysLate, emiNumber: a.emiNumber };
      const change = ev.kind === "ONBOARD" ? "start" : `${a.delta >= 0 ? "+" : ""}${a.delta}`;
      return `${nameOf(a.borrower)}: ${eventLabel(ev)} → Trust Score ${a.newScore} (${change})`;
    }
    case "LoanRequested": return `Loan #${a.loanId} requested by ${nameOf(a.borrower)}: ${inr(a.principalInr)} over ${a.tenure} months at ${apr(a.aprBps)}`;
    case "LoanReviewed": return `Loan #${a.loanId} ${a.approved ? "approved" : "rejected"} by the platform`;
    case "LoanFunded": return `${nameOf(a.lender)} funded ${inr(a.amountInr)} of loan #${a.loanId}`;
    case "LoanActivated": return `Loan #${a.loanId} fully funded: ${inr(a.principalInr)} sent to the borrower`;
    case "EmiPaid": return `EMI ${a.emiNumber} of loan #${a.loanId} paid: ${inr(a.amountInr)}, shared with lenders`;
    case "LoanCompleted": return `Loan #${a.loanId} fully repaid`;
    case "LoanDefaulted": return `Loan #${a.loanId} defaulted with ${inr(a.outstandingInr)} unpaid`;
    case "LoanCancelled": return `Loan #${a.loanId} cancelled; lenders refunded`;
    default: return e.name;
  }
}

export function ledger(events, nameOf, filter = () => true, limit = 30) {
  return events.filter(filter).slice(-limit).reverse().map((e) => ({
    text: describeEvent(e, nameOf), timestamp: e.timestamp, txHash: e.txHash, name: e.name,
  }));
}
