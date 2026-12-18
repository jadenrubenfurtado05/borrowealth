/**
 * Deploys the BW₹ test-rupee token and the BorroWealth lending contract, then
 * writes their addresses + ABIs to backend/src/deployment.json.
 *   local : npx hardhat run scripts/deploy.js --network localhost
 *   amoy  : npx hardhat run scripts/deploy.js --network amoy
 * The deployer account becomes the platform ORACLE and token owner - give the
 * backend the same private key (ORACLE_PRIVATE_KEY in backend/.env).
 */
const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const net = hre.network.name;
  const local = net === "hardhat" || net === "localhost";
  // one loan "month": 30 real days locally (the admin panel can fast-forward), 5 minutes on a public testnet
  const period = Number(process.env.PERIOD_SECONDS || (local ? 30 * 86400 : 300));

  const [deployer] = await hre.ethers.getSigners();
  console.log(`Deploying to ${net} from ${deployer.address}`);

  const token = await (await hre.ethers.getContractFactory("BWRupee")).deploy();
  await token.waitForDeployment();
  const BW = await hre.ethers.getContractFactory("BorroWealth");
  const bw = await BW.deploy(period, await token.getAddress());
  await bw.waitForDeployment();
  const receipt = await bw.deploymentTransaction().wait();
  const { chainId } = await hre.ethers.provider.getNetwork();

  const out = {
    network: net,
    chainId: Number(chainId),
    periodSeconds: period,
    deployBlock: receipt.blockNumber,
    oracle: deployer.address,
    deployedAt: new Date().toISOString(),
    borroWealth: { address: await bw.getAddress(), abi: (await hre.artifacts.readArtifact("BorroWealth")).abi },
    rupee: { address: await token.getAddress(), abi: (await hre.artifacts.readArtifact("BWRupee")).abi },
  };
  const file = path.join(__dirname, "..", "..", "backend", "src", "deployment.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log(`BW₹ token    ${out.rupee.address}`);
  console.log(`BorroWealth  ${out.borroWealth.address} (block ${receipt.blockNumber})`);
  console.log(`1 loan month = ${period} seconds`);
  console.log("Wrote backend/src/deployment.json - restart the backend if it is running.");
}

main().catch((e) => { console.error(e); process.exit(1); });
