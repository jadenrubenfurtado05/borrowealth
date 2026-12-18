import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { User, Assessment, LoanMeta } from "../models.js";
import { currentChainKey, nameDirectory } from "../lib/platform.js";
import * as chain from "../lib/chain.js";
import { tierFor } from "../lib/rules.js";
import { ledger } from "../lib/describe.js";
import { enrichedLoans } from "./loans.js";
import { borrowerView } from "./borrower.js";
import { wrap, parse, HttpError } from "./util.js";

const r = Router();
r.use(requireAuth, requireRole("admin"));

r.get("/overview", wrap(async (req, res) => {
  const key = await currentChainKey();
  const state = await chain.readState();
  const dep = chain.deployment();
  const [users, loans, dir] = await Promise.all([
    User.find({ role: { $ne: "admin" } }).sort({ createdAt: -1 }), enrichedLoans(state), nameDirectory(),
  ]);
  const userRows = [];
  for (const u of users) {
    const fresh = u.wallet?.address && u.provisionedChain === key;
    const b = fresh && u.role === "borrower" ? await chain.readBorrower(u.wallet.address) : null;
    userRows.push({
      ...u.toPublic(),
      balanceInr: fresh ? await chain.balanceInr(u.wallet.address) : null,
      credit: b?.registered ? {
        aiScore: b.aiScore, trustScore: b.trustScore, tier: tierFor(b.trustScore).tier, limitInr: b.limitInr,
        onTime: b.onTime + b.early, late: b.late, defaults: b.defaults, blacklisted: b.blacklisted, reviewRequired: b.reviewRequired,
      } : null,
    });
  }
  // why each pending loan needs review (from the borrower's latest assessment)
  const pending = [];
  for (const l of loans.filter((x) => x.status === 0)) {
    const owner = await User.findOne({ "wallet.address": new RegExp(`^${l.borrower}$`, "i") });
    const a = owner ? await Assessment.findOne({ user: owner._id, chainKey: key }).sort({ createdAt: -1 }) : null;
    pending.push({ ...l, reviewReasons: a?.result?.review_reasons?.length ? a.result.review_reasons : [`Tier ${l.tier} requires approval`],
                   affordability: a?.result?.affordability || null });
  }
  res.json({
    chain: {
      network: chain.NETWORK_NAME(dep.chainId), chainId: dep.chainId, block: state.block, now: state.now,
      contract: dep.borroWealth.address, token: dep.rupee.address, oracle: dep.oracle,
      periodSeconds: dep.periodSeconds, canTimeTravel: chain.isLocal(),
    },
    stats: {
      users: users.length, borrowers: users.filter((u) => u.role === "borrower").length,
      lenders: users.filter((u) => u.role === "lender").length, loans: state.loanCount,
      disbursedInr: state.totalDisbursedInr, repaidInr: state.totalRepaidInr,
      active: loans.filter((l) => l.status === 2).length, defaulted: loans.filter((l) => l.status === 4).length,
    },
    users: userRows,
    pending,
    overdue: loans.filter((l) => l.status === 2 && l.daysPastDue > 0),
    activeLoans: loans.filter((l) => l.status === 2),
    ledger: ledger(state.events, dir.nameOf, () => true, 50),
  });
}));

r.get("/borrowers/:id", wrap(async (req, res) => {
  const u = await User.findOne({ _id: req.params.id, role: "borrower" });
  if (!u) throw new HttpError(404, "Borrower not found.");
  res.json({ user: u.toPublic(), view: await borrowerView(u) });
}));

r.post("/loans/:id/review", wrap(async (req, res) => {
  const { approve } = parse(z.object({ approve: z.boolean() }), req.body);
  const rc = await chain.asOracle(({ bw }) => bw.reviewLoan(Number(req.params.id), approve));
  res.json({ txHash: rc.hash });
}));

r.post("/loans/:id/default", wrap(async (req, res) => {
  const rc = await chain.asOracle(({ bw }) => bw.markDefault(Number(req.params.id)));
  res.json({ txHash: rc.hash });
}));

/** Local chain only: move block time forward to demonstrate early / late / defaulted EMIs. */
r.post("/clock", wrap(async (req, res) => {
  const { days } = parse(z.object({ days: z.coerce.number().min(1).max(400) }), req.body);
  await chain.timeTravel(days * chain.DAY());
  const state = await chain.readState();
  res.json({ chainNow: state.now });
}));

export default r;
