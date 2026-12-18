import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { config } from "./config.js";
import { initChain, chainError, chainReady, deployment, NETWORK_NAME } from "./lib/chain.js";
import { seedAdmin } from "./lib/platform.js";
import { aiCall } from "./lib/ai.js";
import authRoutes from "./routes/auth.js";
import accountRoutes from "./routes/account.js";
import borrowerRoutes from "./routes/borrower.js";
import loanRoutes from "./routes/loans.js";
import adminRoutes from "./routes/admin.js";
import { errorHandler } from "./routes/util.js";

const app = express();
app.use(cors({ origin: config.corsOrigins }));
app.use(express.json({ limit: "100kb" }));

app.get("/api/health", async (req, res) => {
  let ai = false;
  let policy = null;
  try { policy = await aiCall("/v1/policy"); ai = true; } catch { /* reported below */ }
  if (!chainReady) await initChain();
  const d = deployment();
  res.json({
    database: mongoose.connection.readyState === 1,
    blockchain: chainReady, blockchainError: chainReady ? null : chainError,
    network: d ? NETWORK_NAME(d.chainId) : null,
    ai, modelVersion: policy?.model_version || null, modelMetrics: policy?.metrics || null,
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/account", accountRoutes);
app.use("/api/borrower", borrowerRoutes);
app.use("/api/loans", loanRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));
app.use(errorHandler);

async function main() {
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  } catch (e) {
    console.error(`\nCould not connect to MongoDB at ${config.mongoUri}\n` +
      "Start MongoDB (or set MONGODB_URI in backend/.env to your Atlas connection string) and try again.\n");
    process.exit(1);
  }
  console.log(`MongoDB connected (${mongoose.connection.name})`);
  await seedAdmin(bcrypt);
  if (await initChain()) console.log(`Blockchain: ${NETWORK_NAME(deployment().chainId)} at ${config.rpcUrl}`);
  else console.warn(`Blockchain not ready: ${chainError}`);
  app.listen(config.port, () => console.log(`BorroWealth API on http://localhost:${config.port}`));
}

main();
