// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title BorroWealth - P2P lending with an on-chain, repayment-driven Trust Score
 *
 * Flow (matches the 10-step working flow on the project slides):
 *   1-3  Borrower completes KYC off-chain; the AI service scores them.
 *   4    The ORACLE (backend key) posts the AI Credit Score + explanation hash
 *        here -> Trust Score is initialised to the AI score.
 *   5    Borrower requests a loan. Tier, APR and max amount are derived ON-CHAIN
 *        from the current Trust Score (progressive lending).
 *   6-7  Lenders fund fractions (min Rs 5,000). When fully funded the contract
 *        disburses to the borrower automatically.
 *   8    Borrower pays EMIs. The contract timestamps each payment against its due
 *        date and classifies it EARLY / ON_TIME / LATE (n days).
 *   9    Trust Score is updated by the same integer rules as trust.py, and every
 *        change is emitted as an event (the audit trail the UI reads).
 *   10   After the last EMI the loan completes (+bonus, higher next limit).
 *        90+ days past due -> anyone can mark default (-120, lending frozen).
 *
 * Money: amounts are stored in whole rupees and move as the BW₹ test-rupee
 * ERC-20 token (1 token = Rs 1). Users approve this contract once.
 * Time: one "month" = `periodSeconds` (30 days locally, a few minutes on testnet).
 */
contract BorroWealth {
    using SafeERC20 for IERC20;

    // ------------------------------------------------------------------ config
    address public oracle;
    uint256 public immutable periodSeconds;
    IERC20 public immutable rupee;
    uint256 public constant UNIT = 1e18;          // token units per rupee

    uint16 public constant MIN_SCORE = 300;
    uint16 public constant MAX_SCORE = 900;
    uint256 public constant MIN_CONTRIBUTION_INR = 5_000;
    uint8 public constant MAX_TENURE = 36;

    // Trust Score rules (identical to borrowealth_ai/trust.py)
    uint256 public constant GAIN_RATE_PER_MILLE = 25;
    uint256 public constant EARLY_BONUS = 1;
    uint256 public constant STREAK_EVERY = 6;
    uint256 public constant STREAK_BONUS = 3;
    uint256 public constant LATE_BASE_PENALTY = 8;
    uint256 public constant LATE_MAX_PENALTY = 40;
    uint256 public constant DEFAULT_PENALTY = 120;
    uint256 public constant COMPLETION_BONUS = 15;
    uint8 public constant BLACKLIST_AFTER_DEFAULTS = 2;
    uint256 public constant EARLY_DAYS = 3;
    uint256 public constant DEFAULT_AFTER_DAYS = 90;

    // ------------------------------------------------------------------ types
    enum Status { PendingReview, Open, Active, Completed, Defaulted, Cancelled }
    enum Kind { ONBOARD, REASSESS, EARLY, ON_TIME, LATE, DEFAULT, COMPLETED }

    struct Borrower {
        bool registered;
        bool reviewRequired;
        bool blacklisted;
        uint16 aiScore;
        uint16 trustScore;
        uint16 onTime;
        uint16 early;
        uint16 late;
        uint8 defaults;
        uint16 completedLoans;
        uint16 streak;
        uint64 firstAssessedAt;
        bytes32 explanationHash;
        uint256 activeLoanId;      // 0 = none (loan ids start at 1)
    }

    struct Loan {
        address borrower;
        Status status;
        bytes1 tier;
        uint8 tenure;
        uint8 emisPaid;
        uint16 aprBps;
        uint16 scoreAtRequest;
        uint64 requestedAt;
        uint64 startTime;
        uint256 principalInr;
        uint256 emiInr;
        uint256 fundedInr;
        uint256 repaidInr;
        bytes32 explanationHash;
    }

    mapping(address => Borrower) private borrowers;
    mapping(uint256 => Loan) private loans;
    mapping(uint256 => address[]) private _lenders;
    mapping(uint256 => mapping(address => uint256)) public contributionInr;
    mapping(address => uint256[]) private _borrowerLoans;
    mapping(address => uint256[]) private _lenderLoans;

    uint256 public loanCount;
    uint256 public totalDisbursedInr;
    uint256 public totalRepaidInr;
    bool private _locked;

    // ------------------------------------------------------------------ events
    event Assessed(address indexed borrower, uint16 aiScore, uint16 trustBefore, uint16 trustAfter,
                   bytes32 explanationHash, bool reviewRequired);
    event TrustScoreUpdated(address indexed borrower, uint256 indexed loanId, Kind kind, int256 delta,
                            uint16 newScore, uint256 daysLate, uint8 emiNumber);
    event LoanRequested(uint256 indexed loanId, address indexed borrower, uint256 principalInr, uint8 tenure,
                        uint16 aprBps, bytes1 tier, uint256 emiInr, Status status);
    event LoanReviewed(uint256 indexed loanId, bool approved);
    event LoanFunded(uint256 indexed loanId, address indexed lender, uint256 amountInr, uint256 totalFundedInr);
    event LoanActivated(uint256 indexed loanId, uint64 startTime, uint256 principalInr);
    event EmiPaid(uint256 indexed loanId, uint8 emiNumber, uint256 amountInr, Kind kind, uint256 daysLate);
    event LoanCompleted(uint256 indexed loanId);
    event LoanDefaulted(uint256 indexed loanId, uint256 outstandingInr);
    event LoanCancelled(uint256 indexed loanId);

    modifier onlyOracle() { require(msg.sender == oracle, "only oracle"); _; }
    modifier nonReentrant() { require(!_locked, "reentrant"); _locked = true; _; _locked = false; }

    constructor(uint256 _periodSeconds, IERC20 _rupee) {
        require(_periodSeconds >= 30, "period too short");
        oracle = msg.sender;
        periodSeconds = _periodSeconds;
        rupee = _rupee;
    }

    function setOracle(address next) external onlyOracle { oracle = next; }

    // =================================================================== step 4: AI assessment
    /// Posted by the backend after the AI model scores the applicant.
    /// First assessment initialises the Trust Score to the AI score.
    /// Later re-assessments re-anchor: trust = (3 * trust + ai) / 4,
    /// i.e. 75% earned repayment record, 25% fresh AI view.
    function postAssessment(address who, uint16 aiScore, bytes32 explanationHash, bool reviewRequired)
        external onlyOracle
    {
        require(aiScore >= MIN_SCORE && aiScore <= MAX_SCORE, "score out of range");
        Borrower storage b = borrowers[who];
        uint16 before = b.trustScore;
        Kind kind;
        if (!b.registered) {
            b.registered = true;
            b.trustScore = aiScore;
            b.firstAssessedAt = uint64(block.timestamp);
            kind = Kind.ONBOARD;
        } else {
            if (!b.blacklisted) b.trustScore = uint16((uint256(b.trustScore) * 3 + aiScore) / 4);
            kind = Kind.REASSESS;
        }
        b.aiScore = aiScore;
        b.reviewRequired = reviewRequired;
        b.explanationHash = explanationHash;
        emit Assessed(who, aiScore, before, b.trustScore, explanationHash, reviewRequired);
        emit TrustScoreUpdated(who, 0, kind, int256(uint256(b.trustScore)) - int256(uint256(before)),
                               b.trustScore, 0, 0);
    }

    // =================================================================== tiers & limits (scoring.py)
    function tierFor(uint16 score) public pure returns (bytes1 tier, uint16 aprBps, uint256 baseLimitInr) {
        if (score >= 700) return ("A", 1100, 150_000);
        if (score >= 660) return ("B", 1400, 100_000);
        if (score >= 630) return ("C", 1700, 60_000);
        if (score >= 600) return ("D", 2100, 30_000);
        return ("E", 0, 0);
    }

    /// Progressive lending: first loan 50% of the tier limit, +25 pp per
    /// completed loan, capped at 200%. Any default freezes lending.
    function loanLimitInr(address who) public view returns (uint256) {
        Borrower storage b = borrowers[who];
        if (!b.registered || b.blacklisted || b.defaults > 0) return 0;
        (, , uint256 base) = tierFor(b.trustScore);
        uint256 pct = 50 + 25 * uint256(b.completedLoans);
        if (pct > 200) pct = 200;
        return (base * pct / 100) / 1000 * 1000;
    }

    /// Reducing-balance EMI in whole rupees (rounded up).
    function emiFor(uint256 principalInr, uint16 aprBps, uint8 tenure) public pure returns (uint256) {
        require(tenure > 0, "tenure");
        if (aprBps == 0) return (principalInr + tenure - 1) / tenure;
        uint256 one = 1e18;
        uint256 r = uint256(aprBps) * one / 120_000;           // monthly rate, 1e18 fixed point
        uint256 pow = one;
        for (uint8 i = 0; i < tenure; i++) pow = pow * (one + r) / one;
        uint256 num = principalInr * r * pow;
        uint256 den = (pow - one) * one;
        return (num + den - 1) / den;
    }

    // =================================================================== step 5: request
    function requestLoan(uint256 principalInr, uint8 tenure) external returns (uint256 id) {
        Borrower storage b = borrowers[msg.sender];
        require(b.registered, "not assessed");
        require(!b.blacklisted, "blacklisted");
        require(b.defaults == 0, "lending frozen after default");
        require(b.activeLoanId == 0, "existing loan in progress");
        require(tenure >= 3 && tenure <= MAX_TENURE, "tenure 3-36");
        (bytes1 tier, uint16 apr, ) = tierFor(b.trustScore);
        require(tier != bytes1("E"), "tier E: rejected");
        require(principalInr >= MIN_CONTRIBUTION_INR, "amount too small");
        require(principalInr <= loanLimitInr(msg.sender), "above progressive limit");

        id = ++loanCount;
        Loan storage L = loans[id];
        L.borrower = msg.sender;
        L.tier = tier;
        L.tenure = tenure;
        L.aprBps = apr;
        L.scoreAtRequest = b.trustScore;
        L.requestedAt = uint64(block.timestamp);
        L.principalInr = principalInr;
        L.emiInr = emiFor(principalInr, apr, tenure);
        L.explanationHash = b.explanationHash;
        L.status = (tier == bytes1("D") || b.reviewRequired) ? Status.PendingReview : Status.Open;
        b.activeLoanId = id;
        _borrowerLoans[msg.sender].push(id);
        emit LoanRequested(id, msg.sender, principalInr, tenure, apr, tier, L.emiInr, L.status);
    }

    /// Manual review (tier D, failed explanation-fidelity gate, or affordability flag).
    function reviewLoan(uint256 id, bool approve) external onlyOracle {
        Loan storage L = loans[id];
        require(L.status == Status.PendingReview, "not pending");
        if (approve) {
            L.status = Status.Open;
        } else {
            L.status = Status.Cancelled;
            borrowers[L.borrower].activeLoanId = 0;
        }
        emit LoanReviewed(id, approve);
    }

    // =================================================================== steps 6-7: fractional funding
    function fundLoan(uint256 id, uint256 amount) external nonReentrant {
        Loan storage L = loans[id];
        require(L.status == Status.Open, "not open for funding");
        require(msg.sender != L.borrower, "borrower cannot fund own loan");
        require(amount > 0, "amount");
        uint256 remaining = L.principalInr - L.fundedInr;
        require(amount <= remaining, "exceeds remaining");
        require(amount >= MIN_CONTRIBUTION_INR || amount == remaining, "min Rs 5,000");

        if (contributionInr[id][msg.sender] == 0) {
            _lenders[id].push(msg.sender);
            _lenderLoans[msg.sender].push(id);
        }
        rupee.safeTransferFrom(msg.sender, address(this), amount * UNIT);
        contributionInr[id][msg.sender] += amount;
        L.fundedInr += amount;
        emit LoanFunded(id, msg.sender, amount, L.fundedInr);

        if (L.fundedInr == L.principalInr) {
            L.status = Status.Active;
            L.startTime = uint64(block.timestamp);
            totalDisbursedInr += L.principalInr;
            emit LoanActivated(id, L.startTime, L.principalInr);
            rupee.safeTransfer(L.borrower, L.principalInr * UNIT);   // automatic disbursement
        }
    }

    function cancelLoan(uint256 id) external nonReentrant {
        Loan storage L = loans[id];
        require(msg.sender == L.borrower, "only borrower");
        require(L.status == Status.Open || L.status == Status.PendingReview, "cannot cancel");
        L.status = Status.Cancelled;
        borrowers[L.borrower].activeLoanId = 0;
        address[] storage ls = _lenders[id];
        for (uint256 i = 0; i < ls.length; i++) {
            uint256 c = contributionInr[id][ls[i]];
            if (c > 0) rupee.safeTransfer(ls[i], c * UNIT);
        }
        emit LoanCancelled(id);
    }

    // =================================================================== steps 8-10: repayment
    function dueTime(uint256 id, uint8 emiNumber) public view returns (uint256) {
        return uint256(loans[id].startTime) + uint256(emiNumber) * periodSeconds;
    }

    function nextDue(uint256 id) external view returns (uint256) {
        return dueTime(id, loans[id].emisPaid + 1);
    }

    function secondsPerDay() public view returns (uint256) { return periodSeconds / 30; }

    function payEmi(uint256 id) external nonReentrant {
        Loan storage L = loans[id];
        require(L.status == Status.Active, "loan not active");
        require(msg.sender == L.borrower, "only borrower");
        uint8 n = L.emisPaid + 1;
        uint256 due = dueTime(id, n);
        // window for EMI n opens at the previous due date -> no pre-paying future EMIs to farm score
        require(block.timestamp + periodSeconds >= due, "EMI window not open yet");

        uint256 day = secondsPerDay();
        Kind kind;
        uint256 daysLate;
        if (block.timestamp > due) {
            daysLate = (block.timestamp - due) / day;
            require(daysLate < DEFAULT_AFTER_DAYS, "90+ days past due: loan is in default");
            kind = Kind.LATE;
        } else if (block.timestamp + EARLY_DAYS * day <= due) {
            kind = Kind.EARLY;
        } else {
            kind = Kind.ON_TIME;
        }

        L.emisPaid = n;
        L.repaidInr += L.emiInr;
        totalRepaidInr += L.emiInr;
        emit EmiPaid(id, n, L.emiInr, kind, daysLate);
        _applyTrust(L.borrower, id, kind, daysLate, n);

        if (n == L.tenure) {
            L.status = Status.Completed;
            borrowers[L.borrower].activeLoanId = 0;
            emit LoanCompleted(id);
            _applyTrust(L.borrower, id, Kind.COMPLETED, 0, n);
        }
        rupee.safeTransferFrom(msg.sender, address(this), L.emiInr * UNIT);
        _distribute(id, L.emiInr * UNIT);
    }

    /// Callable by anyone (a keeper / the platform) once an EMI is 90+ days overdue.
    function markDefault(uint256 id) external {
        Loan storage L = loans[id];
        require(L.status == Status.Active, "loan not active");
        uint256 due = dueTime(id, L.emisPaid + 1);
        require(block.timestamp > due + DEFAULT_AFTER_DAYS * secondsPerDay(), "not 90 days past due");
        L.status = Status.Defaulted;
        borrowers[L.borrower].activeLoanId = 0;
        uint256 outstanding = uint256(L.tenure - L.emisPaid) * L.emiInr;
        emit LoanDefaulted(id, outstanding);
        _applyTrust(L.borrower, id, Kind.DEFAULT, (block.timestamp - due) / secondsPerDay(), L.emisPaid + 1);
    }

    // =================================================================== Trust Score engine
    function _clamp(int256 x) private pure returns (uint16) {
        if (x < int256(uint256(MIN_SCORE))) return MIN_SCORE;
        if (x > int256(uint256(MAX_SCORE))) return MAX_SCORE;
        return uint16(uint256(x));
    }

    function _applyTrust(address who, uint256 loanId, Kind kind, uint256 daysLate, uint8 emiNumber) private {
        Borrower storage b = borrowers[who];
        uint16 before = b.trustScore;
        if (b.blacklisted) {
            emit TrustScoreUpdated(who, loanId, kind, 0, before, daysLate, emiNumber);
            return;
        }
        int256 s = int256(uint256(before));
        if (kind == Kind.ON_TIME || kind == Kind.EARLY) {
            uint256 gain = (uint256(MAX_SCORE) - before) * GAIN_RATE_PER_MILLE / 1000;
            if (gain < 1) gain = 1;
            if (kind == Kind.EARLY) { gain += EARLY_BONUS; b.early += 1; } else { b.onTime += 1; }
            b.streak += 1;
            if (b.streak % STREAK_EVERY == 0) gain += STREAK_BONUS;
            s += int256(gain);
        } else if (kind == Kind.LATE) {
            uint256 penalty = LATE_BASE_PENALTY + daysLate / 3;
            if (penalty > LATE_MAX_PENALTY) penalty = LATE_MAX_PENALTY;
            b.late += 1;
            b.streak = 0;
            s -= int256(penalty);
        } else if (kind == Kind.DEFAULT) {
            b.defaults += 1;
            b.streak = 0;
            s -= int256(DEFAULT_PENALTY);
            if (b.defaults >= BLACKLIST_AFTER_DEFAULTS) b.blacklisted = true;
        } else if (kind == Kind.COMPLETED) {
            b.completedLoans += 1;
            s += int256(COMPLETION_BONUS);
        }
        b.trustScore = _clamp(s);
        emit TrustScoreUpdated(who, loanId, kind, int256(uint256(b.trustScore)) - int256(uint256(before)),
                               b.trustScore, daysLate, emiNumber);
    }

    // =================================================================== payouts
    function _distribute(uint256 id, uint256 amountWei) private {
        address[] storage ls = _lenders[id];
        uint256 principal = loans[id].principalInr;
        uint256 paid;
        for (uint256 i = 0; i < ls.length; i++) {
            uint256 share = (i == ls.length - 1)
                ? amountWei - paid
                : amountWei * contributionInr[id][ls[i]] / principal;
            paid += share;
            rupee.safeTransfer(ls[i], share);
        }
    }

    // =================================================================== views for the UI
    function getLenders(uint256 id) external view returns (address[] memory addrs, uint256[] memory amountsInr) {
        addrs = _lenders[id];
        amountsInr = new uint256[](addrs.length);
        for (uint256 i = 0; i < addrs.length; i++) amountsInr[i] = contributionInr[id][addrs[i]];
    }

    function getBorrower(address who) external view returns (Borrower memory) { return borrowers[who]; }
    function getLoan(uint256 id) external view returns (Loan memory) { return loans[id]; }

    function getBorrowerLoans(address who) external view returns (uint256[] memory) { return _borrowerLoans[who]; }
    function getLenderLoans(address who) external view returns (uint256[] memory) { return _lenderLoans[who]; }
}
