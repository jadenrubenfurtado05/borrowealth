import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { ensureWallet } from "../lib/platform.js";
import { balanceInr, mintTo } from "../lib/chain.js";
import { config } from "../config.js";
import { wrap, parse, HttpError } from "./util.js";

const r = Router();
r.use(requireAuth, requireRole("borrower", "lender"));

// ---------------------------------------------------------------- KYC
// Format checks only: a production build would verify through DigiLocker / an e-KYC provider.
const kycSchema = z.object({
  pan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, "PAN must look like ABCDE1234F"),
  aadhaar: z.preprocess((v) => String(v ?? "").replace(/\s/g, ""),
    z.string().regex(/^[2-9]\d{11}$/, "Aadhaar must be 12 digits and can't start with 0 or 1")),
  consent: z.literal(true, { errorMap: () => ({ message: "Tick the consent box to continue" }) }),
});

r.post("/kyc", wrap(async (req, res) => {
  const body = parse(kycSchema, req.body);
  req.user.kyc = {
    verified: true,
    // store only masked values - full ID numbers never leave this request
    panMasked: `${body.pan.slice(0, 2)}XXX${body.pan.slice(5, 7)}XX${body.pan.slice(9)}`,
    aadhaarMasked: `XXXX XXXX ${body.aadhaar.slice(8)}`,
    verifiedAt: new Date(),
  };
  await req.user.save();
  res.json({ user: req.user.toPublic() });
}));

// ---------------------------------------------------------------- wallet
r.get("/wallet", wrap(async (req, res) => {
  await ensureWallet(req.user);
  res.json({ address: req.user.wallet.address, balanceInr: await balanceInr(req.user.wallet.address) });
}));

r.post("/wallet/deposit", wrap(async (req, res) => {
  const { amount } = parse(z.object({
    amount: z.coerce.number().int("Whole rupees only").min(100, "Minimum ₹100").max(config.maxDeposit, `Maximum ₹${config.maxDeposit.toLocaleString("en-IN")} per deposit`),
  }), req.body);
  if (!req.user.kyc?.verified) throw new HttpError(403, "Complete KYC before adding money.");
  await ensureWallet(req.user);
  const rc = await mintTo(req.user.wallet.address, amount);
  res.json({ txHash: rc.hash, balanceInr: await balanceInr(req.user.wallet.address) });
}));

export default r;
