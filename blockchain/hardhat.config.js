require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

// Optional: compile with the npm-bundled solc (offline / firewalled machines).
// Normal machines download the compiler automatically - leave BW_LOCAL_SOLC unset.
if (process.env.BW_LOCAL_SOLC === "1") {
  const path = require("path");
  const { subtask } = require("hardhat/config");
  const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require("hardhat/builtin-tasks/task-names");
  subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args, hre, runSuper) => {
    if (args.solcVersion === "0.8.24") {
      return {
        compilerPath: path.join(__dirname, "node_modules", "solc", "soljson.js"),
        isSolcJs: true,
        version: args.solcVersion,
        longVersion: "0.8.24+commit.e11b9ed9",
      };
    }
    return runSuper();
  });
}

const AMOY_RPC = process.env.AMOY_RPC_URL || "https://rpc-amoy.polygon.technology";
const PK = process.env.DEPLOYER_PRIVATE_KEY;

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "paris" },
  },
  networks: {
    hardhat: { chainId: 31337 },  // `npx hardhat node` serves this network on 127.0.0.1:8545
    localhost: { url: "http://127.0.0.1:8545", chainId: 31337 },
    amoy: { url: AMOY_RPC, chainId: 80002, accounts: PK ? [PK] : [] },
  },
};
