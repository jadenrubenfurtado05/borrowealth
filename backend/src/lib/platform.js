import { config } from "../config.js";
import { User, Meta } from "../models.js";
import * as chain from "./chain.js";

let keyCache = { at: 0, key: null };

/** Current chain instance id; re-checks at most every 3 s. Reconnects if the node restarted. */
export async function currentChainKey() {
  if (Date.now() - keyCache.at < 3000 && keyCache.key) return keyCache.key;
  if (!chain.chainReady) await chain.initChain();
  if (!chain.chainReady) {
    const e = new Error(chain.chainError || "Blockchain not reachable. Is `npx hardhat node` running?");
    e.status = 503;
    throw e;
  }
  let key;
  try { key = await chain.chainKey(); }
  catch {
    await chain.initChain();
    if (!chain.chainReady) { const e = new Error(chain.chainError || "Blockchain not reachable."); e.status = 503; throw e; }
    key = await chain.chainKey();
  }
  const meta = await Meta.findOne({ key: "chainKey" });
  if (meta?.value !== key) {
    // A fresh chain (e.g. Hardhat restarted + redeployed). Wallets get re-funded lazily.
    await chain.initChain();
    await Meta.updateOne({ key: "chainKey" }, { $set: { value: key } }, { upsert: true });
    if (meta) console.log("New blockchain instance detected; accounts will be re-funded on their next action.");
  }
  keyCache = { at: Date.now(), key };
  return key;
}

/** Make sure a user's custodial wallet exists and is funded on the current chain. */
export async function ensureWallet(user) {
  if (user.role === "admin") return;
  const key = await currentChainKey();
  if (user.provisionedChain === key && user.wallet?.address) return;
  await chain.provisionWallet(user, { startingInr: config.startingBalance[user.role] || 0, key });
}

/** address -> display name for every account we know. */
export async function nameDirectory() {
  const users = await User.find({ "wallet.address": { $exists: true } }, { name: 1, role: 1, "wallet.address": 1 });
  const map = new Map(users.map((u) => [u.wallet.address.toLowerCase(), { id: u._id.toString(), name: u.name, role: u.role }]));
  const d = chain.deployment();
  return {
    get: (addr) => map.get(addr?.toLowerCase()),
    nameOf: (addr) => map.get(addr?.toLowerCase())?.name.split(" ")[0] ||
      (d && addr?.toLowerCase() === d.oracle.toLowerCase() ? "Platform" : `${addr.slice(0, 6)}…${addr.slice(-4)}`),
  };
}

export async function seedAdmin(bcrypt) {
  const existing = await User.findOne({ email: config.admin.email });
  if (existing) {
    if (existing.role !== "admin") console.warn(`ADMIN_EMAIL ${config.admin.email} belongs to a non-admin account.`);
    return;
  }
  await User.create({
    name: config.admin.name, email: config.admin.email, role: "admin",
    passwordHash: await bcrypt.hash(config.admin.password, 10), kyc: { verified: true },
  });
  console.log(`Created admin account ${config.admin.email}`);
}
