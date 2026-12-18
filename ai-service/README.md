# BorroWealth — AI Credit Risk Engine

AI credit scoring, default prediction, SHAP reason codes, an **explanation-fidelity gate** and a
repayment-driven **Trust Score** for the BorroWealth P2P lending platform
(DBIT Major Project, Group 1).

## Quick start

```bash
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# data/train.csv  = L&T Vehicle Loan Default train.csv  (233,154 rows)
# data/test.csv   = L&T test.csv (unlabeled, Nov 2018)  -> scored as "new applicants"
# data/av_loan_prediction_train.csv = Analytics Vidhya Loan Prediction train (614 rows)

python train.py                      # ~5-8 min -> artifacts/ (model, metrics, plots)
python score_test.py                 # scores data/test.csv -> artifacts/test_scored.csv
python secondary_av_loan.py          # methodology check on the 2nd dataset
uvicorn api:app --reload --port 8000 # then open http://localhost:8000/docs
```

`BorroWealth_Credit_Risk_Model.ipynb` is the full walkthrough with outputs (use it for the review).

## Project layout

| File | What it does | Architecture box |
|---|---|---|
| `borrowealth_ai/features.py` | Leak-free, stateless feature engineering (37 features) | Input data → Data processing |
| `borrowealth_ai/modeling.py` | LR, Decision Tree, RF, XGBoost; focal loss; SMOTE; tuning; Platt calibration; metrics | ML models |
| `borrowealth_ai/pipeline.py` | Out-of-time training pipeline, model/imbalance comparison, tiers, gate report, plots | — |
| `borrowealth_ai/scoring.py` | PD → AI Credit Score (300-900), Risk Score (0-100), tier A-E, Low/Med/High, APR, loan limit | Risk score output |
| `borrowealth_ai/explain.py` | TreeSHAP reason codes + **explanation-fidelity gate** + explanation hash | Explainable AI |
| `borrowealth_ai/trust.py` | Trust Score rules (integer-only, portable to Solidity) | Working-flow step 09 |
| `borrowealth_ai/engine.py` | `CreditRiskEngine.assess()` — single entry point used by the API | — |
| `api.py` | FastAPI service (`/v1/credit/assess`, `/v1/trust/onboard`, `/v1/trust/event`) | Python AI inference API |

## Results (L&T dataset, out-of-time test = October 2018, 98,364 loans)

Trained on Aug + Sep 2018; every choice made on a validation split; October never seen until the end.

| Model | Valid AUC | **OOT AUC** | Gini | KS | PR-AUC | Recall | F1 |
|---|---|---|---|---|---|---|---|
| Logistic Regression | 0.637 | 0.617 | 0.233 | 0.166 | 0.319 | 0.672 | 0.405 |
| Decision Tree | 0.627 | 0.612 | 0.223 | 0.170 | 0.310 | 0.735 | 0.406 |
| Random Forest | 0.641 | 0.624 | 0.249 | 0.183 | 0.322 | 0.678 | 0.412 |
| **XGBoost (tuned)** | **0.650** | **0.632** | **0.263** | **0.193** | **0.332** | 0.675 | **0.414** |

* 5-fold CV AUC on the development period: **0.651 ± 0.003**
* For borrowers who have a bureau score: model **0.663** vs bureau score alone 0.589
* For the **55% with no bureau score**: model 0.606 (the bureau score can't rank them at all)
* Reference point: in the original L&T FinHack (1,300+ teams) the rank-1 AUC was 0.673, using
  branch/dealer/employee IDs that we deliberately exclude.

**Class imbalance** (XGBoost, same hyper-parameters): none 0.632 · scale_pos_weight 0.631 ·
focal loss 0.625 · SMOTE 0.610 OOT AUC. Re-balancing did not help ranking and hurt calibration,
so the final model uses no re-balancing plus a validation-chosen threshold and calibrated PDs.

**Risk tiers** (OOT observed default rate): A 11.7% · B 18.0% · C 25.2% · D 31.4% · E 41.9% — monotonic.

**Explanation-fidelity gate** (3,000 OOT applicants): additivity 100% · deletion fidelity 96.1% ·
stability 96.6% · **overall pass 92.9%** (the other 7.1% are routed to manual review).

**Secondary dataset** (AV Loan Prediction, 5×5 CV AUC): XGBoost 0.784 · RF 0.785 · LR 0.755 ·
DT 0.752 · Credit_History alone 0.714 · fidelity-gate pass 100%.

## Why the reference notebooks' 99% is wrong

Both compute a "count of zeros" feature with `(df == 0).sum(axis=1)` while `loan_default` is still
in `df`, so the feature contains the answer. With the identical XGBoost: leaky feature → AUC 0.9996,
same feature without the target → 0.64. See section 1 of the notebook.

## How it plugs into BorroWealth

```
React ──► Node/Express ──► FastAPI /v1/credit/assess ──► JSON (PD, score, tier, APR, limit,
                │                                          reasons, fidelity_gate, explanation_hash)
                ├──► MongoDB: full JSON (reasons shown on borrower & lender dashboards)
                └──► Smart contract LoanCreated(loanId, aiScore, tier, explanationHash, modelVersion)
EMI paid/late ──► Node ──► /v1/trust/event ──► new Trust Score ──► contract TrustScoreUpdated(...)
```

* Only the **hash** of the explanation goes on-chain (no personal data); anyone can later re-hash the
  stored JSON and prove the explanation wasn't altered.
* If `fidelity_gate.passed` is false, the decision is forced to `MANUAL_REVIEW` — an unreliable
  explanation can never drive an automated approve/reject.
* `trust.py` uses only integer `+ - * //`, so the Solidity version returns exactly the same number.

## Things to fix on your slides

* Slide 14 (Dataset Details) still says **Lending Club + Home Credit**; update it to L&T + AV Loan Prediction.
* The AV dataset's label is **approval**, not **default**, and it shares no columns with L&T. Present
  it as "methodology transfers to a second Indian lending environment", not "the model generalises".
* Report AUC / Gini / KS, not accuracy: a model that predicts "no one defaults" gets 77% accuracy.
