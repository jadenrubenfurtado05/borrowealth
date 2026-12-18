# BorroWealth

### An Explanation-Fidelity-Gated AI–Blockchain Framework for Trustworthy Peer-to-Peer Lending

<p align="center">
  <strong>Explainable AI &nbsp;·&nbsp; Blockchain &nbsp;·&nbsp; FinTech &nbsp;·&nbsp; Full-Stack Development</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Project-Working%20Prototype-64748b?style=flat-square" />
  <img src="https://img.shields.io/badge/AI-XGBoost%20%7C%20SHAP-334155?style=flat-square" />
  <img src="https://img.shields.io/badge/Blockchain-Solidity-334155?style=flat-square" />
  <img src="https://img.shields.io/badge/Network-Hardhat-64748b?style=flat-square" />
  <img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" />
</p>

---

BorroWealth is a full-stack, AI-powered peer-to-peer (P2P) lending platform built to integrate **Explainable Artificial Intelligence (XAI)** with **blockchain-based financial transactions** for a transparent, auditable, and behaviour-driven lending ecosystem.

The platform combines a calibrated machine-learning credit-risk model, SHAP-based explanation verification, Solidity smart contracts, and an on-chain Trust Score to connect borrowers and lenders without relying entirely on conventional credit evaluation systems.

Unlike conventional credit scoring systems that produce static assessments, BorroWealth maintains a dynamic Trust Score that evolves strictly from actual repayment behaviour. Its explanation-fidelity gate ensures automated decisions are acted upon only when their accompanying AI explanations pass objective reliability checks.

### Project Information

| Attribute | Details |
|:--|:--|
| **Project Type** | Full-Stack Development, Artificial Intelligence, Explainable AI, Blockchain, FinTech |
| **Project Status** | Working Prototype |
| **Development Environment** | Local Ethereum Network (Hardhat) |
| **Blockchain Testnet** | Polygon Amoy deployment scripts prepared |
| **Repository** | [github.com/jadenrubenfurtado05/borrowealth](https://github.com/jadenrubenfurtado05/borrowealth) |
| **Author** | Jaden Furtado |

---

## Table of Contents

| # | Section |
|:--:|:--|
| 01 | [Project Overview](#1-project-overview) |
| 02 | [Key Features](#2-key-features) |
| 03 | [System Architecture](#3-system-architecture) |
| 04 | [Technology Stack](#4-technology-stack) |
| 05 | [How BorroWealth Works](#5-how-borrowealth-works) |
| 06 | [AI Credit Assessment](#6-ai-credit-assessment) |
| 07 | [Explanation-Fidelity Gate](#7-explanation-fidelity-gate) |
| 08 | [Credit Score and Risk Classification](#8-credit-score-and-risk-classification) |
| 09 | [Blockchain and Smart Contracts](#9-blockchain-and-smart-contracts) |
| 10 | [Dynamic Trust Score](#10-dynamic-trust-score) |
| 11 | [Database Architecture](#11-database-architecture) |
| 12 | [Project Structure](#12-project-structure) |
| 13 | [Prerequisites](#13-prerequisites) |
| 14 | [Installation and Setup](#14-installation-and-setup) |
| 15 | [Running the Application](#15-running-the-application) |
| 16 | [Application Modules](#16-application-modules) |
| 17 | [Backend API Overview](#17-backend-api-overview) |
| 18 | [Testing and Validation](#18-testing-and-validation) |
| 19 | [Model Performance and Evaluation](#19-model-performance-and-evaluation) |
| 20 | [Security and Data Privacy](#20-security-and-data-privacy) |
| 21 | [Demo Workflow](#21-demo-workflow) |
| 22 | [Known Limitations](#22-known-limitations) |
| 23 | [Future Enhancements](#23-future-enhancements) |
| 24 | [Author & License](#24-author--license) |

---

# 01. Project Overview

Traditional lending platforms face three major challenges:

- **Lack of transparency:** Borrowers often receive credit decisions without understanding the factors influencing their eligibility.
- **Centralised financial records:** Loan agreements, repayment histories, and default records live in operator-controlled databases that can be modified without trace.
- **Static creditworthiness:** Conventional credit scores capture a snapshot at application time and do not necessarily reflect how borrowers behave after receiving a loan.

BorroWealth addresses these challenges through an integrated AI–blockchain architecture.

A calibrated XGBoost model estimates the probability of default, converts it into a **300–900 credit score**, and maps it to five risk tiers. SHAP generates explanations for individual predictions, which must pass an automated fidelity-verification gate before an automated lending decision is permitted.

Once approved, lending operations execute through Solidity smart contracts that handle loan funding, escrow, disbursement, pro-rata EMI distribution, and deterministic Trust Score updates.

### Core Innovation

**01 — AI-Driven Credit Assessment**

Predicts default probability using a leakage-free pipeline and establishes initial creditworthiness.

**02 — Explanation-Fidelity Verification**

Tests whether generated SHAP explanations reliably represent the model's decision before acting on it automatically.

**03 — Behaviour-Driven Blockchain Trust Score**

Evolves borrower reputation through transparent, immutable, and deterministic repayment rules.

---

# 02. Key Features

The platform is organised around three primary user roles, supported by an integrated AI and blockchain infrastructure.

### Borrower Module

- User registration and JWT-based authentication.
- PAN and Aadhaar format validation with masked KYC storage.
- Custodial blockchain wallet generation (AES-256-GCM encrypted keys).
- AI-powered credit assessment, including thin-file / first-loan path.
- Credit score (`300–900`) and risk-tier (`A–E`) classification.
- Progressive borrowing limits and FOIR affordability checks.
- Loan requests enforced independently by the smart contract.
- Fixed-point EMI calculation and repayment tracking.
- Dynamic Trust Score chart, history, and rule-based ledger.

### Lender Module

- User registration and authentication.
- Blockchain wallet funded with `BWINR` test tokens.
- Loan marketplace with status filters and borrower risk tiers.
- Partial or full loan funding alongside other lenders.
- Automatic principal disbursement upon full funding.
- Investment portfolio and pro-rata EMI recovery tracking.

### Administrator Module

- Separate administrator authentication endpoint and role guards.
- Centralised platform overview, borrower directory, and assessment history.
- Manual review queue for Tier D, FOIR-flagged, or fidelity-gate-failed applications.
- Approve or reject pending loan requests on-chain.
- Monitor overdue loans and mark 90+ day overdue loans as defaulted.
- Local simulation clock (`+1`, `+7`, `+15`, `+30`, `+91` days) for testing repayment scenarios.

### AI and Blockchain Features

- Platt-calibrated XGBoost credit-default prediction.
- Stateless, leakage-free feature engineering.
- TreeSHAP attribution generation.
- Additivity, deletion-fidelity, and stability checks.
- SHA-256 canonical explanation hashing anchored on-chain.
- Smart-contract-controlled escrow, auto-disbursement, and pro-rata EMI splits.
- Cross-language Python–Solidity scoring and Trust Score parity validation.

---

# 03. System Architecture

BorroWealth follows a modular architecture across five core components.

| Component | Technology | Responsibility |
|:--|:--|:--|
| **Frontend** | React 18, Vite 8, Tailwind CSS v4 | Borrower, Lender, and Admin dashboards |
| **Backend** | Node.js, Express 4, ethers.js v6 | Authentication, APIs, custodial wallets, and transaction orchestration |
| **Database** | MongoDB, Mongoose 9 | User profiles, masked KYC, assessments, and loan metadata |
| **AI Service** | Python 3.11, FastAPI, XGBoost, SHAP | Feature engineering, credit scoring, fidelity gate, and hashing |
| **Blockchain** | Solidity 0.8.24, Hardhat 2, Ethereum | Escrow, loan state machine, EMI splits, and Trust Score |

### Architecture Diagram

```text
                       BORROWEALTH PLATFORM
                                |
                                v
                       REACT FRONTEND (5173)
                    Borrower | Lender | Admin
                                |
                          REST API + JWT
                                |
                                v
                 NODE.JS / EXPRESS BACKEND (4000)
                                |
               +----------------+----------------+
               |                |                |
               v                v                v
            MongoDB           FastAPI         Blockchain
            (27017)        AI Service (8000)  Hardhat (8545)
               |                |                |
               |                v                |
               |          XGBoost Model           |
               |                |                |
               |            SHAP + Gate            |
               |                |                |
               |                v                |
               |        Credit Assessment         |
               |                |                |
               |           SHA-256 Hash            |
               |                |                |
               |                +----------------+
               |                                 |
               |                                 v
               |                         Solidity Contracts
               |                                 |
               |                      +----------+----------+
               |                      |                     |
               |                 BorroWealth.sol        BWRupee.sol
               |                      |                     |
               |                  Loan Logic            Test Token
               |                      |                  (BWINR)
               |                 Escrow and EMI
               |                      |
               |                  Trust Score
               |
               +---- Users, KYC, Assessments,
                     Loan Metadata & History
```

### Component Communication

1. The React frontend communicates with the Express backend over REST APIs with JWT auth.
2. The backend authenticates users, enforces role/KYC guards, and orchestrates requests.
3. Credit assessment requests are forwarded to the stateless FastAPI AI service.
4. The AI service predicts default probability, scales it to a credit score, assigns a tier, and runs SHAP + the fidelity gate.
5. The backend persists the full assessment off-chain in MongoDB and submits the score and SHA-256 explanation hash on-chain via the oracle account.
6. Solidity contracts enforce lending rules, hold funds in escrow, disburse principal, split EMIs, and update the Trust Score.
7. Smart-contract events serve as the immutable audit trail from which the backend reconstructs score and ledger histories.

---

# 04. Technology Stack

The project uses a combination of modern frontend frameworks, backend technologies, machine-learning libraries, and blockchain development tools.

| Layer | Technologies |
|:--|:--|
| **Frontend** | React 18, Vite 8, JavaScript, Tailwind CSS v4, React Router 6, Recharts 3, Lucide React |
| **Backend** | Node.js (22 LTS recommended; 18+ minimum), Express.js 4, MongoDB, Mongoose 9, JWT, `bcryptjs`, `zod` 3, `ethers.js` v6, `dotenv` |
| **AI / ML** | Python 3.11, FastAPI, Uvicorn, XGBoost 3.2, Scikit-learn 1.8, SHAP 0.51, Pandas, NumPy, SciPy, Imbalanced-learn, Joblib, Matplotlib |
| **Blockchain** | Ethereum (Hardhat local network; Polygon Amoy ready), Solidity 0.8.24, Hardhat 2, OpenZeppelin Contracts 5, ERC-20 (`BWINR`) |
| **Database & Tooling** | MongoDB Community Server / Atlas, MongoDB Compass, VS Code, Git & GitHub, Hardhat/Mocha/Chai, Pytest, Playwright |

---

# 05. How BorroWealth Works

The lending workflow combines AI-driven assessment with blockchain-enforced financial operations.

### End-to-End Workflow

**01. User Registration**

Users sign up as borrowers or lenders; admins use a dedicated login route.

**02. KYC Capture**

Borrowers submit PAN and Aadhaar details for format validation and masked storage (no live government verification in the prototype).

**03. AI Credit Assessment**

The borrower submits loan and financial details. The AI service builds stateless features, predicts and calibrates `PD`, converts it to a `300–900` score, assigns a tier, generates SHAP reason codes, runs the fidelity gate, and checks FOIR affordability.

**04. Decision Verification**

Applications are routed according to the following rules:

- Tiers A–C passing the fidelity gate proceed through the automated path.
- Fidelity-gate failures, Tier D scores, or FOIR violations are routed to manual admin review.
- Tier E applications are rejected.

**05. On-Chain Anchoring**

The oracle calls `postAssessment()` to record the AI score, SHA-256 explanation hash, and review flag. The initial Trust Score starts at the AI score.

**06. Loan Request**

The borrower calls `requestLoan()` within their tier and progressive limit. The contract independently validates tenure (`3–36` months), active-loan status, and amount (`₹5,000–₹10,00,000`).

**07. Loan Funding & Disbursement**

Lenders contribute `BWINR` into contract escrow (`fundLoan()`). Once fully funded, the loan activates and principal is auto-disbursed to the borrower.

**08. EMI Repayment**

The borrower pays each EMI (`payEmi()`). The contract classifies the payment as early, on time, or late from `block.timestamp`, distributes funds pro rata to lenders, updates the Trust Score, and emits events.

**09. Completion or Default**

Paying the final EMI completes the loan (`+15` Trust Score). Any EMI overdue by **90+ days** can be marked defaulted (`markDefault()`), deducting `120` points and freezing borrowing.

---

# 06. AI Credit Assessment

The AI service is responsible for credit-risk prediction, probability calibration, scorecard scaling, risk classification, and explanation generation.

### Dataset & Validation Split

- **Primary dataset:** L&T Vehicle Loan Default Prediction dataset (`233,154` loans, `21.71%` default rate, `50.16%` thin-file borrowers with bureau score `0`).
- **Out-of-time split by disbursal month:**
  - **Training:** August–September 2018
  - **Out-of-time test:** October 2018
- **Target-leakage audit:** Public reference notebooks computed a row-wise zero count over the full DataFrame including `loan_default`, inflating ROC-AUC to `0.9996`. BorroWealth excludes the target and all lender-internal identifiers and uses a strictly stateless `build_features()` function.
- **Secondary dataset:** Analytics Vidhya Loan Prediction dataset is included only as a reference/auxiliary script (`secondary_av_loan.py`), not to train the production scorer.

### Model & Calibration

| Component | Implementation |
|:--|:--|
| **Algorithm** | XGBoost (gradient-boosted decision trees) trained on CPU |
| **Calibration** | Platt (logistic) scaling |
| **Output** | Calibrated probability of default |

Platt scaling converts raw log-odds margins into smooth, calibrated default probabilities without the step artefacts produced by isotonic regression.

### AI Service Modules (`ai-service/`)

| File | Responsibility |
|:--|:--|
| `borrowealth_ai/features.py` | Stateless feature engineering and parsing |
| `borrowealth_ai/modeling.py` | Model comparison, tuning, and Platt calibration |
| `borrowealth_ai/scoring.py` | Scorecard scaling, risk tiers, progressive limits, EMI, FOIR |
| `borrowealth_ai/explain.py` | TreeSHAP explanations, fidelity gate, SHA-256 hashing |
| `borrowealth_ai/trust.py` | Python reference implementation of Trust Score rules |
| `borrowealth_ai/engine.py` | Artifact loader and single-application scoring |
| `borrowealth_ai/pipeline.py` | End-to-end training and artifact export |
| `train.py` | Training CLI entry point |
| `api.py` | FastAPI application and endpoints |

---

# 07. Explanation-Fidelity Gate

Generating an explanation does not automatically make a decision trustworthy.

BorroWealth verifies every **TreeSHAP** explanation (`pred_contribs`) with three checks before allowing automated decisions.

### 1. Additivity Check

Verifies that the SHAP attributions reconstruct the model's raw output:

$$
\left|\phi_0 + \sum_i \phi_i - f(x)\right| \leq \epsilon
$$

### 2. Deletion-Fidelity Check

Replaces the top-`k` attributed features with background reference values and compares the prediction shift against replacing `k` random features.

The result is reported as `N/A` if the shift is too small to measure reliably.

### 3. Stability Check

Applies small input perturbations and checks whether the leading explanation reasons remain consistent.

### Verification Outcome

If required checks fail, the assessment is routed to the **Administrator Review Queue** for human-in-the-loop review.

A **SHA-256** hash of the canonical JSON assessment record (score, tier, decision, reasons, and gate result) is stored on-chain so any later tampering with the off-chain record is detectable.

---

# 08. Credit Score and Risk Classification

### Scorecard Formula

The credit score uses:

- `PDO = 50` (points to double the odds).
- Anchor score `650` at `4:1` good-to-bad odds (`p = 0.20`).
- `Factor ≈ 72.13`.
- `Offset ≈ 550`.

The probability of default is converted into a credit score using:

$$
\text{Odds} = \frac{1-p}{p}
$$

$$
\text{Score} =
\operatorname{clip}
\left(
\operatorname{round}
\left(
550 + 72.13 \ln\left(\frac{1-p}{p}\right)
\right),
300,\ 900
\right)
$$

### Risk Tiers (Mirrored in Python & Solidity)

| Tier | Credit Score | Risk Category | APR | Base Loan Limit | Decision Path |
|:--:|:--:|:--|:--:|--:|:--|
| **A** | `>= 700` | Low | 11% | ₹1,50,000 | Approve |
| **B** | `660–699` | Low | 14% | ₹1,00,000 | Approve |
| **C** | `630–659` | Medium | 17% | ₹60,000 | Approve with conditions |
| **D** | `600–629` | High | 21% | ₹30,000 | Manual review |
| **E** | `< 600` | High | — | ₹0 | Reject |

### Progressive Loan Limits & Affordability

**Progressive Limit**

New borrowers start at 50% of their tier's base limit and scale by `+25%` per completed loan `c` (capped at `200%`), floored to the nearest ₹1,000 using identical integer math in Python and Solidity (`0` if any default exists).

$$
L =
\left\lfloor
\frac{
B_{\text{tier}} \times \min(50+25c,\ 200)/100
}{1000}
\right\rfloor
\times 1000
$$

**FOIR Affordability Rule**

Because monthly income is absent from the L&T dataset, affordability is enforced separately:

$$
\text{FOIR} =
\frac{\text{Existing EMIs}+\text{New EMI}}
{\text{Monthly Income}}
\leq 0.50
$$

---

# 09. Blockchain and Smart Contracts

Two Solidity contracts (`0.8.24`) are deployed.

### `BorroWealth.sol`

Manages borrower records, Trust Scores, loan requests, risk-tier enforcement, lender escrow, auto-disbursement, pro-rata EMI splits (with rounding remainder sent to the last lender), default enforcement, and audit events.

Security mechanisms include `onlyOracle`, `SafeERC20`, and re-entrancy guards on `payEmi`.

### `BWRupee.sol`

OpenZeppelin ERC-20 test token (`BWINR`, 18 decimals). Minting is restricted to the oracle account.

> **Note:** `BWINR` is a test token, not real money.

### Main Contract Functions

| Function | Responsibility |
|:--|:--|
| `postAssessment` | Records AI score, explanation hash, and review flag (oracle only) |
| `requestLoan` | Validates tier, limit, tenure, and creates loan request |
| `reviewLoan` | Approves or rejects a pending review request (oracle only) |
| `fundLoan` | Accepts lender contributions into escrow; auto-disburses when full |
| `cancelLoan` | Cancels an unfunded loan request |
| `payEmi` | Classifies repayment timing, splits EMI pro rata, updates Trust Score |
| `markDefault` | Marks loans 90+ days overdue as defaulted (callable by anyone) |
| `tierFor`, `loanLimitInr`, `emiFor` | View functions exposing exact on-chain policy math |
| `getBorrower`, `getLoan`, `getLenders` | Read views for backend/frontend state |

### Loan Lifecycle & Audit Events

Every transition emits events, enabling the backend to rebuild score and transaction histories directly from the chain.

Events include:

`Assessed`, `TrustScoreUpdated`, `LoanRequested`, `LoanReviewed`, `LoanFunded`, `LoanActivated`, `EmiPaid`, `LoanCompleted`, `LoanDefaulted`, `LoanCancelled`.

---

# 10. Dynamic Trust Score

The Trust Score `T` lives inside `BorroWealth.sol` and is clamped to `[300, 900]` using deterministic integer arithmetic, with a matching Python reference implementation in `trust.py`.

### Trust Score Rules

| Event | Trust Score Change |
|:--|:--|
| First assessment recorded | `T = s_AI` |
| Re-assessment | `floor((3*T + s_AI) / 4)` (75% earned record, 25% new AI score) |
| On-time EMI | `+max(1, floor((900 - T) * 25 / 1000))` |
| Early EMI (`>= 3` days before due) | On-time gain `+1` |
| Every 6th consecutive good EMI | Additional `+3` |
| Late EMI (`d` days late) | `-min(40, 8 + floor(d / 3))`; streak reset |
| Loan fully repaid | `+15` |
| Default (`90+` days overdue) | `-120`; borrowing frozen; blacklisted after 2 defaults |

Diminishing gains paired with firm penalties make the Trust Score hard to inflate and quick to reflect deterioration.

---

# 11. Database Architecture

Personal and bulky data stays off-chain in MongoDB (`borrowealth`), while commitments and financial state stay on-chain.

| Collection | Purpose |
|:--|:--|
| `users` | Login credentials, role, masked PAN/Aadhaar, AES-256-GCM encrypted wallet keys |
| `assessments` | Full AI input payload, result, SHAP reasons, fidelity gate outcome, tx hash |
| `loanmetas` | Loan purpose and borrower reference keyed by `(chainKey, loanId)` |
| `metas` | Active blockchain instance fingerprint (`chainId`, contract address, genesis hash) |

This separation keeps sensitive and bulky application data off-chain while maintaining verifiable blockchain records and transaction histories.

---

# 12. Project Structure

The repository is organised into four primary application modules, alongside setup scripts and project configuration files.

```text
borrowealth-mvp/
│
├── ai-service/
│   ├── borrowealth_ai/
│   │   ├── engine.py
│   │   ├── explain.py
│   │   ├── features.py
│   │   ├── modeling.py
│   │   ├── pipeline.py
│   │   ├── scoring.py
│   │   └── trust.py
│   │
│   ├── artifacts/                   # Trained booster, joblib bundle, metrics, CSVs, plots
│   ├── data/                        # Secondary AV CSV (place L&T CSV here to retrain)
│   ├── tests/test_core.py           # 13 pytest tests
│   ├── api.py                       # FastAPI service
│   ├── train.py
│   └── requirements.txt
│
├── backend/
│   ├── src/
│   │   ├── lib/                     # chain.js, crypto.js, rules.js, platform.js, ai.js
│   │   ├── middleware/auth.js
│   │   ├── routes/                  # auth, account, borrower, loans, admin, util
│   │   ├── config.js
│   │   ├── models.js
│   │   ├── seed-demo.js
│   │   └── server.js
│   │
│   ├── .env.example
│   └── package.json
│
├── blockchain/
│   ├── contracts/
│   │   ├── BorroWealth.sol
│   │   └── BWRupee.sol
│   │
│   ├── scripts/deploy.js
│   ├── test/
│   │   ├── BorroWealth.test.js      # 10 Hardhat tests incl. parity check
│   │   └── trust_parity_fixture.json
│   │
│   ├── hardhat.config.js
│   ├── .env.example
│   └── package.json
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── lib/
│   │   └── pages/                   # Landing, Auth, Market, borrower/, lender/, admin/
│   │
│   ├── .env.example
│   ├── vite.config.js
│   └── package.json
│
├── setup.ps1
├── start.ps1
├── .gitignore
└── README.md
```

---

# 13. Prerequisites

Ensure the following software is installed before setting up the application.

| Requirement | Version / Configuration |
|:--|:--|
| **Node.js** | `18+` (`20` or `22 LTS` recommended) with `npm` |
| **Python** | `3.11` |
| **MongoDB** | Local Community Server (`mongodb://127.0.0.1:27017/borrowealth`) or MongoDB Atlas |
| **Git** | Required |
| **PowerShell** | Required for the automated Windows scripts |

---

# 14. Installation and Setup

### Step 1 — Clone the Repository

```bash
git clone https://github.com/jadenrubenfurtado05/borrowealth.git

cd borrowealth
```

### Step 2 — Configure Environment Variables

Copy the provided `.env.example` templates and fill in local values.

```bash
cp backend/.env.example backend/.env

cp frontend/.env.example frontend/.env

cp blockchain/.env.example blockchain/.env
```

#### Key `backend/.env` Variables

```env
MONGODB_URI=mongodb://127.0.0.1:27017/borrowealth

JWT_SECRET=REPLACE_WITH_A_SECURE_RANDOM_SECRET

WALLET_SECRET=REPLACE_WITH_A_DIFFERENT_SECURE_SECRET

ADMIN_EMAIL=your-admin-email@example.com

ADMIN_PASSWORD=YOUR_SECURE_ADMIN_PASSWORD

RPC_URL=http://127.0.0.1:8545

ORACLE_PRIVATE_KEY=YOUR_LOCAL_TEST_ACCOUNT_PRIVATE_KEY

AI_URL=http://127.0.0.1:8000

START_BALANCE_BORROWER=25000

START_BALANCE_LENDER=500000
```

> **Security:** Never commit `.env` files, private keys, or real secrets to GitHub.

### Step 3 — Automated Windows Setup

Run the provided setup script from the project root:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```

---

# 15. Running the Application

There are two ways to start the application.

### Option A — Automated Startup (Windows)

From the project root, execute:

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

Pass `-SeedDemo` to seed demo borrowers and lenders.

### Option B — Manual Startup (All Platforms)

Open separate terminals for each service.

**Terminal 1 — Local Hardhat Blockchain**

```bash
cd blockchain && npx hardhat node
```

**Terminal 2 — Deploy Smart Contracts**

This writes `backend/src/deployment.json`.

```bash
cd blockchain && npx hardhat run scripts/deploy.js --network localhost
```

**Terminal 3 — AI Credit Service (Windows)**

```bash
cd ai-service && .venv\Scripts\python.exe -m uvicorn api:app --port 8000
```

macOS/Linux:

```bash
cd ai-service && .venv/bin/python -m uvicorn api:app --port 8000
```

**Terminal 4 — Backend API**

```bash
cd backend && npm start
```

**Terminal 5 — Frontend**

```bash
cd frontend && npm run dev
```

### Default Service Ports

| Service | Port | URL |
|:--|:--:|:--|
| React Frontend | `5173` | `http://localhost:5173` |
| Node.js Backend | `4000` | `http://localhost:4000` |
| FastAPI AI Service | `8000` | `http://localhost:8000` |
| Hardhat Blockchain | `8545` | `http://127.0.0.1:8545` |
| MongoDB | `27017` | `mongodb://127.0.0.1:27017` |

*Note: Restarting the local Hardhat node resets on-chain state. The backend detects the new chain fingerprint and re-provisions wallets automatically when accounts are next used.*

---

# 16. Application Modules

| Module | Functionality |
|:--|:--|
| **Borrower Dashboard** | Profile, KYC, wallet balance, AI credit form (with thin-file path), four-step score breakdown, loan request form, EMI schedule, and Trust Score engine chart. |
| **Lender Dashboard** | Wallet balance, marketplace listings, partial/full funding, and portfolio recovery tracking. |
| **Administrator Dashboard** | Platform stats, flagged application review queue, overdue/default controls, global ledger, and local simulation clock. |
| **AI Credit Service** | Stateless feature engineering, calibrated XGBoost scoring, TreeSHAP reasons, fidelity gate, and SHA-256 hashing. |
| **Blockchain Module** | Assessment anchoring, escrow, disbursement, pro-rata EMI splits, Trust Score updates, and event audit logs. |

---

# 17. Backend API Overview

The Express backend exposes REST endpoints for authentication, account management, borrower operations, lending, and administration.

### API Route Groups

| Route Group | Endpoints |
|:--|:--|
| `/api/auth` | `POST /register`, `POST /login`, `POST /admin/login`, `GET /me` |
| `/api/account` | `POST /kyc`, `GET /wallet`, `POST /wallet/deposit` |
| `/api/borrower` | `GET /dashboard`, `POST /assess`, `POST /assessments/:id/record`, `POST /loans`, `POST /loans/:id/pay`, `POST /loans/:id/cancel` |
| `/api/loans` | `GET /`, `POST /:id/fund`, `GET /portfolio` |
| `/api/admin` | `GET /overview`, `GET /borrowers/:id`, `POST /loans/:id/review`, `POST /loans/:id/default`, `POST /clock` |
| `/api/health` | Status of MongoDB, blockchain, AI service, and model version |

**AI Service Endpoints**

`/v1/policy`, `/v1/credit/assess`, `/v1/terms`, `/v1/trust/event`

---

# 18. Testing and Validation

BorroWealth includes dedicated test suites for smart-contract behaviour, AI-service functionality, scoring rules, and cross-language parity.

### Running the Test Suites

**Smart Contract & Python–Solidity Parity Suite (10 tests)**

```bash
cd blockchain && npx hardhat test
```

**AI Service & Scoring Unit Tests (13 tests)**

```bash
cd ai-service && .venv\Scripts\python.exe -m pytest -q tests
```

### Validation Coverage

Both suites validate:

- Score scaling and risk-tier enforcement.
- Progressive borrowing limits.
- Fixed-point EMI mathematics.
- Loan funding and repayment.
- Default state transitions.
- Exact Python–Solidity Trust Score parity using `trust_parity_fixture.json`.

---

# 19. Model Performance and Evaluation

The model was evaluated on the **October 2018 out-of-time test set**, trained on August–September 2018.

### Evaluation Metrics

| Metric | Value |
|:--|--:|
| **ROC-AUC** | `≈ 0.63` |
| **Gini Coefficient** (`2 × AUC − 1`) | `≈ 0.26` |
| **KS Statistic** | `≈ 0.19` |
| **Brier Score** | `≈ 0.17` |

### Interpretation

An AUC of `0.63` is modest and honest.

The L&T dataset:

- Only observes first-EMI default on two-wheeler loans.
- Lacks applicant income.
- Has `50.16%` thin-file records.
- Exhibits default-rate drift between training and October 2018.

Plain accuracy is intentionally excluded because predicting "no default" for everyone would appear `~78.3%` accurate due to class imbalance.

### Evaluation Artifacts

Exact saved artifacts live in:

| File | Contents |
|:--|:--|
| `ai-service/artifacts/metrics.json` | Model evaluation metrics |
| `ai-service/artifacts/tier_table_oot.csv` | Out-of-time tier evaluation |
| `ai-service/artifacts/calibration_oot.csv` | Out-of-time calibration data |

---

# 20. Security and Data Privacy

Security is implemented across authentication, personal information handling, custodial wallet management, and smart-contract execution.

### Authentication & Role-Based Access Control

- `bcrypt` password hashing (10 salt rounds).
- Signed JWTs.
- Strict `requireAuth`, `requireRole`, and `requireKyc` middleware.
- Separate administrator login route.

### Validation & KYC

- `zod` request-body schemas.
- PAN/Aadhaar format checks with masked storage only.

### Custodial Wallet Security

- Private keys encrypted with **AES-256-GCM**.
- Uses an `scrypt`-derived key from `WALLET_SECRET`.
- Keys are decrypted in memory only when signing.

### Smart Contract Safeguards

- `onlyOracle` restrictions.
- `SafeERC20`.
- Checks-effects-interactions pattern.
- Re-entrancy guards on `payEmi`.
- Startup oracle-key verification.

### Nonce & Block Safety

- Persistent `ethers.NonceManager` queues.
- Direct `eth_getBlockByNumber` reads prevent stale timestamp classification and nonce collisions.

---

# 21. Demo Workflow

The following sequence demonstrates the complete borrower-to-lender lifecycle.

1. Register a **Borrower** and **Lender** account and complete masked KYC for the borrower.
2. Run an **AI Credit Assessment** and inspect the four-step breakdown, SHAP reasons, and fidelity-gate status.
3. Record the assessment on-chain via the oracle and publish a **Loan Request**.
4. Log in as the **Lender** and fund the loan from the marketplace to trigger automatic disbursement.
5. Use the **Admin Simulation Clock** (`+15` / `+30` / `+91` days) to demonstrate early, on-time, late, completed, and defaulted EMI effects on the **Trust Score** ledger.

---

# 22. Known Limitations

The current implementation is a working prototype and has the following limitations:

- Uses `BWINR` test tokens rather than real currency.
- KYC performs format validation only (no live NSDL/UIDAI integration).
- Custodial wallets store encrypted keys on the backend server rather than requiring browser extensions.
- Primary credit model is trained only on the L&T dataset in this release.
- Polygon Amoy deployment scripts are prepared, while full verification currently runs on the local Hardhat network.

---

# 23. Future Enhancements

The following improvements are planned for subsequent iterations:

**01. Additional Credit Dataset Integration**

Integrate the **Home Credit Default Risk** dataset under the same out-of-time evaluation protocol (reported separately from L&T).

**02. Borrower-Facing Explainability**

Add plain-language borrower explanation screens with **counterfactual suggestions** ("what would improve my score").

**03. Explainability Benchmarking**

Compare SHAP against LIME and explainer ensembles; empirically calibrate fidelity-gate tolerances.

**04. Fairness Evaluation**

Conduct **fairness evaluations** across age and employment groups.

**05. Blockchain Deployment**

Complete **Polygon Amoy** testnet deployment, gas profiling, static contract analysis, and optional non-custodial wallet support.

---

# 24. Author & License

### Designed and Built By

**Jaden Furtado**

Computer Engineering | Artificial Intelligence | Full-Stack Development

[GitHub Profile — @jadenrubenfurtado05](https://github.com/jadenrubenfurtado05)

---

### License

Licensed under the **MIT License** — see the `LICENSE` file for details.

---

<p align="center">
  <sub>BorroWealth · AI × Blockchain × Trust</sub>
</p>
