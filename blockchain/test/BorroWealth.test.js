const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");
const fixture = require("./trust_parity_fixture.json");

const DAY = 86400;
const PERIOD = 30 * DAY;
const UNIT = 10n ** 18n;                 // BW₹ token units per rupee
const H = ethers.id("explanation");      // any bytes32

const inr = (x) => BigInt(x) * UNIT;

async function deploy() {
  const [oracle, borrower, lender1, lender2, other] = await ethers.getSigners();
  const token = await (await ethers.getContractFactory("BWRupee")).deploy();
  const BW = await ethers.getContractFactory("BorroWealth");
  const bw = await BW.deploy(PERIOD, await token.getAddress());
  for (const s of [borrower, lender1, lender2, other]) {
    await token.mint(s.address, inr(10_000_000));
    await token.connect(s).approve(await bw.getAddress(), ethers.MaxUint256);
  }
  return { bw, token, oracle, borrower, lender1, lender2, other };
}

async function fundFully(bw, id, lenders) {
  const L = await bw.getLoan(id);
  const total = L.principalInr;
  const first = total / 3n;
  await bw.connect(lenders[0]).fundLoan(id, first);
  await bw.connect(lenders[1]).fundLoan(id, total - first);
}

async function payAt(bw, borrower, id, offsetDaysFromDue) {
  const L = await bw.getLoan(id);
  const due = await bw.dueTime(id, Number(L.emisPaid) + 1);
  await time.setNextBlockTimestamp(Number(due) + offsetDaysFromDue * DAY);
  return bw.connect(borrower).payEmi(id);
}

describe("BorroWealth", () => {
  it("computes a sensible reducing-balance EMI", async () => {
    const { bw } = await deploy();
    // Rs 1,00,000 @ 12% for 12 months = Rs 8,885 (standard EMI tables)
    expect(await bw.emiFor(100000, 1200, 12)).to.equal(8885n);
  });

  it("derives tier, APR and progressive limit from the Trust Score", async () => {
    const { bw, oracle, borrower } = await deploy();
    await bw.connect(oracle).postAssessment(borrower.address, 645, H, false);
    const t = await bw.tierFor(645);
    expect(ethers.toUtf8String(t.tier)).to.equal("C");
    expect(t.aprBps).to.equal(1700);
    expect(await bw.loanLimitInr(borrower.address)).to.equal(30000n); // 60k * 50%
  });

  it("only the oracle can post AI scores", async () => {
    const { bw, borrower } = await deploy();
    await expect(bw.connect(borrower).postAssessment(borrower.address, 850, H, false)).to.be.revertedWith("only oracle");
  });

  it("enforces the progressive limit and blocks tier E", async () => {
    const { bw, oracle, borrower, other } = await deploy();
    await bw.postAssessment(borrower.address, 645, H, false);
    await expect(bw.connect(borrower).requestLoan(40000, 6)).to.be.revertedWith("above progressive limit");
    await bw.postAssessment(other.address, 560, H, false);
    await expect(bw.connect(other).requestLoan(10000, 6)).to.be.revertedWith("tier E: rejected");
  });

  it("routes tier D / flagged applicants to manual review", async () => {
    const { bw, oracle, borrower, lender1 } = await deploy();
    await bw.postAssessment(borrower.address, 610, H, false);
    await bw.connect(borrower).requestLoan(10000, 6);
    expect((await bw.getLoan(1)).status).to.equal(0n); // PendingReview
    await expect(bw.connect(lender1).fundLoan(1, 10000)).to.be.revertedWith("not open for funding");
    await bw.reviewLoan(1, true);
    expect((await bw.getLoan(1)).status).to.equal(1n); // Open
  });

  it("fractional funding disburses automatically and repays lenders pro-rata", async () => {
    const { bw, token, borrower, lender1, lender2 } = await deploy();
    await bw.postAssessment(borrower.address, 720, H, false);
    await bw.connect(borrower).requestLoan(60000, 6);
    await expect(bw.connect(lender1).fundLoan(1, 4000)).to.be.revertedWith("min Rs 5,000");
    const before = await token.balanceOf(borrower.address);
    await bw.connect(lender1).fundLoan(1, 20000);
    await bw.connect(lender2).fundLoan(1, 40000);
    expect((await bw.getLoan(1)).status).to.equal(2n); // Active
    expect(await token.balanceOf(borrower.address)).to.equal(before + inr(60000));

    const l1 = await token.balanceOf(lender1.address);
    const l2 = await token.balanceOf(lender2.address);
    await payAt(bw, borrower, 1, -1);
    const emi = (await bw.getLoan(1)).emiInr;
    const got1 = (await token.balanceOf(lender1.address)) - l1;
    const got2 = (await token.balanceOf(lender2.address)) - l2;
    expect(got1 + got2).to.equal(inr(emi));
    expect(got2).to.be.closeTo(got1 * 2n, 10n);
  });

  it("cannot pre-pay future EMIs to farm score", async () => {
    const { bw, borrower, lender1, lender2 } = await deploy();
    await bw.postAssessment(borrower.address, 720, H, false);
    await bw.connect(borrower).requestLoan(30000, 6);
    await fundFully(bw, 1, [lender1, lender2]);
    const emi = (await bw.getLoan(1)).emiInr;
    await bw.connect(borrower).payEmi(1); // EMI 1 (early) ok
    await expect(bw.connect(borrower).payEmi(1)).to.be.revertedWith("EMI window not open yet");
  });

  it("Trust Score on-chain matches trust.py step for step (parity test)", async () => {
    const { bw, borrower, lender1, lender2 } = await deploy();
    const scores = [];
    const snap = async () => scores.push(Number((await bw.getBorrower(borrower.address)).trustScore));

    await bw.postAssessment(borrower.address, 640, H, false); await snap();       // onboard 640
    await bw.connect(borrower).requestLoan(30000, 6);
    await fundFully(bw, 1, [lender1, lender2]);
    await payAt(bw, borrower, 1, -10); await snap();                              // EARLY
    await payAt(bw, borrower, 1, -1); await snap();                               // ON_TIME
    await payAt(bw, borrower, 1, 20); await snap();                               // LATE 20
    await payAt(bw, borrower, 1, -1); await snap();
    await payAt(bw, borrower, 1, -1); await snap();
    // last EMI also triggers completion -> two updates; record both
    const L1 = await bw.getLoan(1);
    const due6 = await bw.dueTime(1, 6);
    await time.setNextBlockTimestamp(Number(due6) - DAY);
    const tx = await bw.connect(borrower).payEmi(1);
    const rc = await tx.wait();
    const upd = rc.logs.map((l) => { try { return bw.interface.parseLog(l); } catch { return null; } })
                       .filter((e) => e && e.name === "TrustScoreUpdated").map((e) => Number(e.args.newScore));
    scores.push(...upd);                                                          // ON_TIME, COMPLETED
    expect((await bw.getLoan(1)).status).to.equal(3n);

    await bw.postAssessment(borrower.address, 700, H, false); await snap();       // REASSESS 700
    await bw.connect(borrower).requestLoan(50000, 6);
    await fundFully(bw, 2, [lender1, lender2]);
    await payAt(bw, borrower, 2, -1); await snap();                               // ON_TIME
    await payAt(bw, borrower, 2, 25); await snap();                               // LATE 25
    await payAt(bw, borrower, 2, -4); await snap();                               // EARLY
    const due4 = await bw.dueTime(2, 4);
    await expect(bw.markDefault(2)).to.be.revertedWith("not 90 days past due");
    await time.setNextBlockTimestamp(Number(due4) + 91 * DAY);
    await bw.markDefault(2); await snap();                                        // DEFAULT

    expect(scores).to.deep.equal(fixture.map((f) => f.score));
    const b = await bw.getBorrower(borrower.address);
    expect(b.defaults).to.equal(1n);
    expect(await bw.loanLimitInr(borrower.address)).to.equal(0n);                // lending frozen
    await expect(bw.connect(borrower).requestLoan(10000, 6)).to.be.revertedWith("lending frozen after default");
  });

  it("refuses payment once 90+ days past due (must be marked default)", async () => {
    const { bw, borrower, lender1, lender2 } = await deploy();
    await bw.postAssessment(borrower.address, 720, H, false);
    await bw.connect(borrower).requestLoan(30000, 6);
    await fundFully(bw, 1, [lender1, lender2]);
    await expect(payAt(bw, borrower, 1, 95)).to.be.revertedWith("90+ days past due: loan is in default");
  });

  it("cancel refunds lenders", async () => {
    const { bw, token, borrower, lender1 } = await deploy();
    await bw.postAssessment(borrower.address, 720, H, false);
    await bw.connect(borrower).requestLoan(30000, 6);
    await bw.connect(lender1).fundLoan(1, 10000);
    const before = await token.balanceOf(lender1.address);
    await bw.connect(borrower).cancelLoan(1);
    expect(await token.balanceOf(lender1.address)).to.equal(before + inr(10000));
  });
});
