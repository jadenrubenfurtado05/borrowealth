import "dotenv/config";

// Hardhat's well-known account #0 (public test key, only valid on the local chain).
const HARDHAT_ACCOUNT_0 = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

const num = (v, d) => (v === undefined || v === "" ? d : Number(v));

export const config = {
  port: num(process.env.PORT, 4000),
  mongoUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/borrowealth",
  jwtSecret: process.env.JWT_SECRET || "dev-only-jwt-secret-change-me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  walletSecret: process.env.WALLET_SECRET || "dev-only-wallet-secret-change-me",
  rpcUrl: process.env.RPC_URL || "http://127.0.0.1:8545",
  oracleKey: process.env.ORACLE_PRIVATE_KEY || HARDHAT_ACCOUNT_0,
  aiUrl: (process.env.AI_URL || "http://127.0.0.1:8000").replace(/\/$/, ""),
  corsOrigins: (process.env.CORS_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173").split(","),
  admin: {
    name: process.env.ADMIN_NAME || "BorroWealth Admin",
    email: (process.env.ADMIN_EMAIL || "admin@borrowealth.in").toLowerCase(),
    password: process.env.ADMIN_PASSWORD || "Admin@12345",
  },
  // test money given to every new account (BW₹ = rupees)
  startingBalance: {
    borrower: num(process.env.START_BALANCE_BORROWER, 25_000),
    lender: num(process.env.START_BALANCE_LENDER, 500_000),
  },
  maxDeposit: num(process.env.MAX_DEPOSIT_INR, 1_000_000),
  // native coin (ETH / POL) sent to each custodial wallet for gas
  gasFund: process.env.GAS_FUND, // default chosen per network in lib/chain.js
};
