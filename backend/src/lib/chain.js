import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ethers } from "ethers";
import { config } from "../config.js";
import { encrypt, decrypt } from "./crypto.js";
import { KINDS, STATUS, STATUS_KEY, tierFor, eventLabel, explainTrust, previewDelta } from "./rules.js";

const DEPLOYMENT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "deployment.json");

let dep = null;
let provider = null;
let oracle = null;
let bw = null;
let rupee = null;
export let chainReady = false;
export let chainError = null;

export const deployment = () => dep;
export const getProvider = () => provider;
export const PERIOD = () => dep.periodSeconds;
export const DAY = () => dep.periodSeconds / 30;
export const isLocal = () => dep?.chainId === 31337;
const UNIT = 10n ** 18n;
export const toUnits = (inr) => BigInt(Math.round(Number(inr))) * UNIT;
export const fromUnits = (u) => Number(BigInt(u) / UNIT);

export const NETWORK_NAME = (id) =>
  ({ 31337: "Hardhat local chain", 80002: "Polygon Amoy testnet", 11155111: "Ethereum Sepolia testnet" }[id] || `Chain ${id}`);
export const EXPLORER = (id) =>
  ({ 80002: "https://amoy.polygonscan.com/tx/", 11155111: "https://sepolia.etherscan.io/tx/" }[id] || null);

export async function initChain() {
  chainReady = false;
  if (!fs.existsSync(DEPLOYMENT)) {
    chainError = "Contracts not deployed yet. Run: cd blockchain && npx hardhat run scripts/deploy.js --network localhost";
    return false;
  }
  dep = JSON.parse(fs.readFileSync(DEPLOYMENT, "utf8"));
  managers.clear();
  cache = { block: -1, state: null };
  blockTimes.clear();
  provider = new ethers.JsonRpcProvider(config.rpcUrl, undefined, { pollingInterval: 1000 });
  oracle = new ethers.Wallet(config.oracleKey, provider);
  bw = new ethers.Contract(dep.borroWealth.address, dep.borroWealth.abi, provider);
  rupee = new ethers.Contract(dep.rupee.address, dep.rupee.abi, provider);
  try {
    const code = await provider.getCode(dep.borroWealth.address);
    if (code === "0x") throw new Error("No contract at the deployed address. The chain was restarted: deploy the contracts again.");
    const onChainOracle = await bw.oracle();
    if (onChainOracle.toLowerCase() !== oracle.address.toLowerCase()) {
      throw new Error(`ORACLE_PRIVATE_KEY (${oracle.address}) is not the contract oracle (${onChainOracle}).`);
    }
    chainReady = true;
    chainError = null;
  } catch (e) {
    chainError = e.shortMessage || e.message;
  }
  return chainReady;
}

/** Identifies this exact chain + deployment, so we notice a restarted Hardhat node. */
export async function chainKey() {
  const [net, genesis] = await Promise.all([provider.getNetwork(), provider.getBlock(0)]);
  return `${net.chainId}:${dep.borroWealth.address.toLowerCase()}:${genesis.hash}`;
}

// ------------------------------------------------------------------ transaction queues
// One queue per signer so nonces never collide when requests arrive together.
const queues = new Map();
function enqueue(key, job) {
  const prev = queues.get(key) || Promise.resolve();
  const run = prev.then(job, job);
  queues.set(key, run.catch(() => {}));
  return run;
}

// Each signer gets a persistent NonceManager so back-to-back transactions never reuse
// a stale nonce; it is reset whenever a transaction fails.
const managers = new Map();
function managed(wallet) {
  const k = wallet.address.toLowerCase();
  if (!managers.has(k)) managers.set(k, new ethers.NonceManager(wallet));
  return managers.get(k);
}

async function send(signer, fn) {
  try {
    const tx = await fn({ bw: bw.connect(signer), rupee: rupee.connect(signer), signer });
    return await tx.wait();
  } catch (e) {
    signer.reset();
    throw e;
  }
}

/** Run a transaction as the platform oracle (posting scores, minting, reviews). */
export function asOracle(fn) {
  return enqueue("oracle", () => send(managed(oracle), fn));
}

/** Run a transaction as a user, signing with their custodial key. */
export function asUser(user, fn) {
  const w = new ethers.Wallet(decrypt(user.wallet.encryptedKey), provider);
  return enqueue(w.address.toLowerCase(), () => send(managed(w), fn));
}

export function parseEvents(receipt) {
  return receipt.logs.map((l) => { try { return bw.interface.parseLog(l); } catch { return null; } }).filter(Boolean);
}

export function revertReason(e) {
  return e?.reason || e?.revert?.args?.[0] || e?.shortMessage?.replace(/^execution reverted: ?/, "") ||
    e?.info?.error?.message || e?.message || String(e);
}

// ------------------------------------------------------------------ wallets
const defaultGas = () => config.gasFund || (isLocal() ? "10" : "0.02");

/** Create (if needed) and fund a user's custodial wallet on the current chain. */
export async function provisionWallet(user, { startingInr, key }) {
  if (!user.wallet?.address) {
    const w = ethers.Wallet.createRandom();
    user.wallet = { address: w.address, encryptedKey: encrypt(w.privateKey) };
    await user.save();
  }
  const addr = user.wallet.address;
  const gas = ethers.parseEther(defaultGas());
  if ((await provider.getBalance(addr)) < gas / 2n) {
    await asOracle(({ signer }) => signer.sendTransaction({ to: addr, value: gas }));
  }
  if (startingInr > 0) await asOracle(({ rupee: r }) => r.mint(addr, toUnits(startingInr)));
  await asUser(user, ({ rupee: r }) => r.approve(dep.borroWealth.address, ethers.MaxUint256));
  user.provisionedChain = key;
  await user.save();
}

export async function mintTo(address, inr) {
  return asOracle(({ rupee: r }) => r.mint(address, toUnits(inr)));
}

export async function balanceInr(address) {
  return address ? fromUnits(await rupee.balanceOf(address)) : 0;
}

// ------------------------------------------------------------------ reading state
const blockTimes = new Map();
let cache = { block: -1, state: null };

export async function readState() {
  // raw RPC call: ethers may serve a slightly stale cached "latest" block right after a transaction
  const raw = await provider.send("eth_getBlockByNumber", ["latest", false]);
  const latest = { number: parseInt(raw.number, 16), timestamp: parseInt(raw.timestamp, 16) };
  if (cache.block === latest.number && cache.state) return cache.state;
  const now = Number(latest.timestamp);
  const period = PERIOD();
  const [loanCount, disbursed, repaid] = await Promise.all([bw.loanCount(), bw.totalDisbursedInr(), bw.totalRepaidInr()]);

  const loans = [];
  for (let id = 1; id <= Number(loanCount); id++) {
    const [L, lenders] = await Promise.all([bw.getLoan(id), bw.getLenders(id)]);
    const status = Number(L.status);
    const startTime = Number(L.startTime);
    const emisPaid = Number(L.emisPaid);
    const nextDue = status === 2 ? startTime + (emisPaid + 1) * period : null;
    loans.push({
      id, borrower: L.borrower, status, statusKey: STATUS_KEY[status], statusLabel: STATUS[status],
      tier: ethers.toUtf8String(L.tier), tenure: Number(L.tenure), emisPaid, aprBps: Number(L.aprBps),
      scoreAtRequest: Number(L.scoreAtRequest), requestedAt: Number(L.requestedAt), startTime,
      principalInr: Number(L.principalInr), emiInr: Number(L.emiInr), fundedInr: Number(L.fundedInr),
      repaidInr: Number(L.repaidInr),
      lenders: lenders.addrs.map((a, i) => ({ address: a, amountInr: Number(lenders.amountsInr[i]) })),
      nextDue, daysPastDue: nextDue && now > nextDue ? Math.floor((now - nextDue) / DAY()) : 0,
    });
  }

  const logs = await provider.getLogs({ address: dep.borroWealth.address, fromBlock: dep.deployBlock || 0, toBlock: latest.number });
  const events = [];
  for (const log of logs) {
    const parsed = (() => { try { return bw.interface.parseLog(log); } catch { return null; } })();
    if (!parsed) continue;
    if (!blockTimes.has(log.blockNumber)) blockTimes.set(log.blockNumber, Number((await provider.getBlock(log.blockNumber)).timestamp));
    const args = {};
    parsed.fragment.inputs.forEach((inp, i) => { const v = parsed.args[i]; args[inp.name] = typeof v === "bigint" ? Number(v) : v; });
    events.push({ name: parsed.name, args, blockNumber: log.blockNumber, logIndex: log.index,
                  txHash: log.transactionHash, timestamp: blockTimes.get(log.blockNumber) });
  }

  const state = { block: latest.number, now, loanCount: Number(loanCount), totalDisbursedInr: Number(disbursed),
                  totalRepaidInr: Number(repaid), loans, events };
  cache = { block: latest.number, state };
  return state;
}

export async function readBorrower(address) {
  const [b, limit] = await Promise.all([bw.getBorrower(address), bw.loanLimitInr(address)]);
  const out = {
    registered: b.registered, reviewRequired: b.reviewRequired, blacklisted: b.blacklisted,
    aiScore: Number(b.aiScore), trustScore: Number(b.trustScore), onTime: Number(b.onTime),
    early: Number(b.early), late: Number(b.late), defaults: Number(b.defaults),
    completedLoans: Number(b.completedLoans), streak: Number(b.streak),
    explanationHash: b.explanationHash, activeLoanId: Number(b.activeLoanId), limitInr: Number(limit),
  };
  out.terms = out.registered ? tierFor(out.trustScore) : null;
  return out;
}

export function trustTimeline(state, address, blacklisted = false) {
  const a = address.toLowerCase();
  const aiByTx = new Map(state.events.filter((e) => e.name === "Assessed" && e.args.borrower.toLowerCase() === a)
    .map((e) => [e.txHash, e.args.aiScore]));
  return state.events
    .filter((e) => e.name === "TrustScoreUpdated" && e.args.borrower.toLowerCase() === a)
    .map((e) => {
      const kind = KINDS[e.args.kind];
      const ev = {
        kind, delta: e.args.delta, after: e.args.newScore, before: e.args.newScore - e.args.delta,
        daysLate: e.args.daysLate, emiNumber: e.args.emiNumber, loanId: e.args.loanId || null,
        ai: aiByTx.get(e.txHash), timestamp: e.timestamp, txHash: e.txHash,
      };
      ev.frozen = blacklisted && ev.delta === 0 && !["ONBOARD", "REASSESS"].includes(kind);
      ev.label = eventLabel(ev);
      ev.rule = explainTrust(ev);
      ev.tierAfter = tierFor(ev.after).tier;
      return ev;
    });
}

/** What paying the next EMI right now would count as (same rule as payEmi). */
export function paymentClass(loan, now, borrower) {
  if (!loan?.nextDue) return null;
  const due = loan.nextDue;
  const period = PERIOD();
  let r;
  if (now + period < due) r = { kind: "NOT_OPEN", daysLate: 0, opensAt: due - period };
  else if (now > due) {
    const d = Math.floor((now - due) / DAY());
    r = d >= 90 ? { kind: "IN_DEFAULT", daysLate: d } : { kind: "LATE", daysLate: d };
  } else if (now + 3 * DAY() <= due) r = { kind: "EARLY", daysLate: 0 };
  else r = { kind: "ON_TIME", daysLate: 0 };
  if (["EARLY", "ON_TIME", "LATE"].includes(r.kind) && borrower) {
    r.scoreChange = previewDelta(borrower, r.kind, r.daysLate);
    r.completesLoan = loan.emisPaid + 1 === loan.tenure;
  }
  return r;
}

export function schedule(state, loan) {
  const paid = new Map(state.events.filter((e) => e.name === "EmiPaid" && e.args.loanId === loan.id)
    .map((e) => [e.args.emiNumber, e]));
  return Array.from({ length: loan.tenure }, (_, i) => {
    const n = i + 1;
    const due = loan.startTime + n * PERIOD();
    const p = paid.get(n);
    let status;
    if (p) {
      const k = KINDS[p.args.kind];
      status = k === "LATE" ? `Paid ${p.args.daysLate} days late` : k === "EARLY" ? "Paid early" : "Paid on time";
    } else if (loan.status === 4 && n === loan.emisPaid + 1) status = "Defaulted";
    else if (loan.status === 2 && n === loan.emisPaid + 1) status = state.now > due ? `${Math.floor((state.now - due) / DAY())} days overdue` : "Next due";
    else status = loan.status === 4 ? "Not paid" : "Upcoming";
    return { n, due, amountInr: loan.emiInr, status, paidAt: p ? p.timestamp : null, late: p ? KINDS[p.args.kind] === "LATE" : false };
  });
}

/** BorroWealth repayment record in the shape the AI service accepts. */
export function platformHistory(state, address, borrower) {
  const a = address.toLowerCase();
  const mine = state.loans.filter((l) => l.borrower.toLowerCase() === a && [2, 3, 4].includes(l.status));
  if (!mine.length) return null;
  const six = 6 * PERIOD();
  const recent = (t) => state.now - t <= six;
  const delinquent = new Set(trustTimeline(state, address)
    .filter((e) => (e.kind === "LATE" || e.kind === "DEFAULT") && recent(e.timestamp)).map((e) => e.loanId));
  const active = mine.filter((l) => l.status === 2);
  const first = Math.min(...mine.map((l) => l.startTime));
  return {
    loans_taken: mine.length,
    loans_taken_6m: mine.filter((l) => recent(l.startTime)).length,
    active_loans: active.length,
    overdue_loans: active.filter((l) => l.daysPastDue > 0).length,
    delinquent_loans_6m: delinquent.size,
    total_principal: mine.reduce((s, l) => s + l.principalInr, 0),
    outstanding_principal: Math.round(active.reduce((s, l) => s + (l.principalInr * (l.tenure - l.emisPaid)) / l.tenure, 0)),
    active_emi: active.reduce((s, l) => s + l.emiInr, 0),
    months_on_platform: Math.max(0, Math.floor((state.now - first) / PERIOD())),
    completed_loans: borrower?.completedLoans || 0,
    defaults: borrower?.defaults || 0,
  };
}

export async function timeTravel(seconds) {
  if (!isLocal()) throw new Error("The simulation clock only works on the local Hardhat chain.");
  await provider.send("evm_increaseTime", [Math.round(seconds)]);
  await provider.send("evm_mine", []);
}

export async function emiFor(principal, aprBps, tenure) {
  return Number(await bw.emiFor(principal, aprBps, tenure));
}
