/**
 * Optional: creates ready-to-use demo accounts (KYC done, wallets funded) so a
 * review can start straight away. Safe to run more than once.
 *   npm run seed:demo
 */
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { config } from "./config.js";
import { User } from "./models.js";
import { initChain, chainError } from "./lib/chain.js";
import { ensureWallet, seedAdmin } from "./lib/platform.js";

const DEMO_PASSWORD = "Demo@1234";
const DEMO = [
  { name: "Anil Desai", email: "anil@demo.in", phone: "9820012345", role: "borrower", pan: "ABCPD1234K", aadhaar: "XXXX XXXX 4821" },
  { name: "Vikram Joshi", email: "vikram@demo.in", phone: "9820054321", role: "borrower", pan: "BKVPJ5678L", aadhaar: "XXXX XXXX 3307" },
  { name: "Priya Patel", email: "priya@demo.in", phone: "9819098190", role: "lender", pan: "AQRPP4321M", aadhaar: "XXXX XXXX 1188" },
  { name: "Sneha Rao", email: "sneha@demo.in", phone: "9867012340", role: "lender", pan: "CFGPR8765N", aadhaar: "XXXX XXXX 9054" },
];

await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
await seedAdmin(bcrypt);
if (!(await initChain())) { console.error(chainError); process.exit(1); }
for (const d of DEMO) {
  let u = await User.findOne({ email: d.email });
  const existed = Boolean(u);
  if (!u) {
    u = await User.create({
      name: d.name, email: d.email, phone: d.phone, role: d.role,
      passwordHash: await bcrypt.hash(DEMO_PASSWORD, 10),
      kyc: { verified: true, panMasked: `${d.pan.slice(0, 2)}XXX${d.pan.slice(5, 7)}XX${d.pan.slice(9)}`, aadhaarMasked: d.aadhaar, verifiedAt: new Date() },
    });
  }
  await ensureWallet(u);
  console.log(`${d.role.padEnd(8)} ${d.email.padEnd(16)} ${existed ? "already existed (password unchanged)" : `password ${DEMO_PASSWORD}`}`);
}
await mongoose.disconnect();
