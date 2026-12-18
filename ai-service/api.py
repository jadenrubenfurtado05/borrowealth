"""
BorroWealth AI inference service (FastAPI).

    uvicorn api:app --reload --port 8000
    -> open http://localhost:8000/docs for the interactive Swagger UI

The React frontend calls /v1/credit/assess, shows the full calculation, and the
platform ORACLE key then posts the score + explanation hash to the smart
contract. Only hashes and scores go on-chain - never personal data.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from borrowealth_ai import scoring, trust
from borrowealth_ai.engine import CreditRiskEngine

ENGINE_PATH = os.getenv("BW_ENGINE_PATH", "artifacts/credit_engine.joblib")
METRICS_PATH = os.getenv("BW_METRICS_PATH", "artifacts/metrics.json")
engine = CreditRiskEngine.load(ENGINE_PATH)

app = FastAPI(title="BorroWealth Credit Risk API", version=engine.version,
              description="AI credit scoring + reason codes + explanation-fidelity gate + Trust Score rules")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("BW_CORS_ORIGINS", "*").split(","),
    allow_methods=["*"], allow_headers=["*"],
)


# ---------------------------------------------------------------------------- schemas
class PlatformHistory(BaseModel):
    """Repayment record on BorroWealth itself (read from the smart contract by
    the frontend). It is fed back into the model as extra credit 'tradelines',
    so the AI score itself reacts to on-platform behaviour."""
    loans_taken: int = 0
    loans_taken_6m: int = 0
    active_loans: int = 0
    overdue_loans: int = 0
    delinquent_loans_6m: int = 0       # loans with a late EMI or default in the last 6 months
    total_principal: float = 0
    outstanding_principal: float = 0
    active_emi: float = 0
    months_on_platform: int = 0
    completed_loans: int = 0
    defaults: int = 0


class Applicant(BaseModel):
    """Field names follow the L&T dataset so the model sees what it was trained on.
    For a new-to-credit borrower leave every bureau field at 0 and
    bureau_description = 'No Bureau History Available'."""
    disbursed_amount: float = Field(..., gt=0, examples=[55000])
    asset_cost: float = Field(..., gt=0, examples=[72000])
    ltv: Optional[float] = Field(None, gt=0, le=100, description="computed from amount/asset if omitted")
    date_of_birth: str = Field(..., pattern=r"^\d{2}-\d{2}-\d{2}$", description="dd-mm-yy", examples=["15-06-92"])
    application_date: Optional[str] = Field(None, pattern=r"^\d{2}-\d{2}-\d{2}$", description="dd-mm-yy, default today")
    employment_type: Optional[Literal["Salaried", "Self employed"]] = None
    aadhar_flag: int = 1
    pan_flag: int = 0
    voterid_flag: int = 0
    driving_flag: int = 0
    passport_flag: int = 0
    bureau_score: float = 0
    bureau_description: str = "No Bureau History Available"
    pri_no_of_accts: int = 0
    pri_active_accts: int = 0
    pri_overdue_accts: int = 0
    pri_current_balance: float = 0
    pri_sanctioned_amount: float = 0
    pri_disbursed_amount: float = 0
    sec_no_of_accts: int = 0
    sec_active_accts: int = 0
    sec_overdue_accts: int = 0
    sec_current_balance: float = 0
    sec_sanctioned_amount: float = 0
    sec_disbursed_amount: float = 0
    primary_instal_amt: float = 0
    sec_instal_amt: float = 0
    new_accts_last_6m: int = 0
    delinquent_accts_last_6m: int = 0
    average_acct_age: str = Field("0yrs 0mon", pattern=r"^\d+yrs \d+mon$")
    credit_history_length: str = Field("0yrs 0mon", pattern=r"^\d+yrs \d+mon$")
    no_of_inquiries: int = 0
    # affordability (rule-based, not used by the ML model)
    monthly_income: Optional[float] = Field(None, gt=0)
    tenure_months: int = Field(12, ge=3, le=36)
    # on-platform repayment record
    platform_history: Optional[PlatformHistory] = None

    def to_raw(self) -> tuple[dict, dict]:
        ltv = self.ltv if self.ltv else min(95.0, round(100 * self.disbursed_amount / self.asset_cost, 2))
        app_date = self.application_date or datetime.now(timezone.utc).strftime("%d-%m-%y")
        raw = {
            "disbursed_amount": self.disbursed_amount, "asset_cost": self.asset_cost, "ltv": ltv,
            "Date.of.Birth": self.date_of_birth, "DisbursalDate": app_date,
            "Employment.Type": self.employment_type,
            "Aadhar_flag": self.aadhar_flag, "PAN_flag": self.pan_flag, "VoterID_flag": self.voterid_flag,
            "Driving_flag": self.driving_flag, "Passport_flag": self.passport_flag,
            "PERFORM_CNS.SCORE": self.bureau_score, "PERFORM_CNS.SCORE.DESCRIPTION": self.bureau_description,
            "PRI.NO.OF.ACCTS": self.pri_no_of_accts, "PRI.ACTIVE.ACCTS": self.pri_active_accts,
            "PRI.OVERDUE.ACCTS": self.pri_overdue_accts, "PRI.CURRENT.BALANCE": self.pri_current_balance,
            "PRI.SANCTIONED.AMOUNT": self.pri_sanctioned_amount, "PRI.DISBURSED.AMOUNT": self.pri_disbursed_amount,
            "SEC.NO.OF.ACCTS": self.sec_no_of_accts, "SEC.ACTIVE.ACCTS": self.sec_active_accts,
            "SEC.OVERDUE.ACCTS": self.sec_overdue_accts, "SEC.CURRENT.BALANCE": self.sec_current_balance,
            "SEC.SANCTIONED.AMOUNT": self.sec_sanctioned_amount, "SEC.DISBURSED.AMOUNT": self.sec_disbursed_amount,
            "PRIMARY.INSTAL.AMT": self.primary_instal_amt, "SEC.INSTAL.AMT": self.sec_instal_amt,
            "NEW.ACCTS.IN.LAST.SIX.MONTHS": self.new_accts_last_6m,
            "DELINQUENT.ACCTS.IN.LAST.SIX.MONTHS": self.delinquent_accts_last_6m,
            "AVERAGE.ACCT.AGE": self.average_acct_age, "CREDIT.HISTORY.LENGTH": self.credit_history_length,
            "NO.OF_INQUIRIES": self.no_of_inquiries,
        }
        return raw, _apply_platform_history(raw, self.platform_history)


def _months(s: str) -> int:
    y, m = s.replace("yrs", "").replace("mon", "").split()
    return int(y) * 12 + int(m)


def _fmt_months(m: int) -> str:
    return f"{m // 12}yrs {m % 12}mon"


def _apply_platform_history(raw: dict, h: Optional[PlatformHistory]) -> dict:
    """Turn BorroWealth loans into bureau-style tradelines the model understands."""
    if not h or h.loans_taken == 0:
        return {}
    before = {k: raw[k] for k in ["PRI.NO.OF.ACCTS", "PRI.ACTIVE.ACCTS", "PRI.OVERDUE.ACCTS",
                                  "DELINQUENT.ACCTS.IN.LAST.SIX.MONTHS", "NEW.ACCTS.IN.LAST.SIX.MONTHS",
                                  "CREDIT.HISTORY.LENGTH", "AVERAGE.ACCT.AGE"]}
    n_before = raw["PRI.NO.OF.ACCTS"] + raw["SEC.NO.OF.ACCTS"]
    raw["PRI.NO.OF.ACCTS"] += h.loans_taken
    raw["PRI.ACTIVE.ACCTS"] += h.active_loans
    raw["PRI.OVERDUE.ACCTS"] += h.overdue_loans
    raw["PRI.CURRENT.BALANCE"] += h.outstanding_principal
    raw["PRI.SANCTIONED.AMOUNT"] += h.total_principal
    raw["PRI.DISBURSED.AMOUNT"] += h.total_principal
    raw["PRIMARY.INSTAL.AMT"] += h.active_emi
    raw["NEW.ACCTS.IN.LAST.SIX.MONTHS"] += h.loans_taken_6m
    raw["DELINQUENT.ACCTS.IN.LAST.SIX.MONTHS"] += h.delinquent_loans_6m
    hist = max(_months(raw["CREDIT.HISTORY.LENGTH"]), h.months_on_platform)
    raw["CREDIT.HISTORY.LENGTH"] = _fmt_months(hist)
    avg_before = _months(raw["AVERAGE.ACCT.AGE"])
    platform_avg = max(1, h.months_on_platform // 2)
    total = n_before + h.loans_taken
    raw["AVERAGE.ACCT.AGE"] = _fmt_months(round((avg_before * n_before + platform_avg * h.loans_taken) / total))
    return {k: {"before": before[k], "after": raw[k]} for k in before if before[k] != raw[k]}


# ---------------------------------------------------------------------------- routes
@app.get("/health")
def health():
    return {"status": "ok", "model_version": engine.version}


@app.get("/v1/policy")
def policy():
    """Everything the UI needs to explain the rules - single source of truth."""
    metrics = {}
    if os.path.exists(METRICS_PATH):
        m = json.load(open(METRICS_PATH))
        metrics = {"oot_roc_auc": m["final_oot"]["roc_auc"], "oot_gini": m["final_oot"]["gini"],
                   "oot_ks": m["final_oot"]["ks"], "cv_auc_mean": m["cv_auc_mean"],
                   "train_rows": m["data"]["train_rows"], "oot_rows": m["data"]["oot_rows"],
                   "fidelity_gate_pass_rate": m["fidelity_gate_oot"]["gate_pass_rate"]}
    return {
        "model_version": engine.version,
        "dataset": "L&T Vehicle Loan Default (India), Aug-Oct 2018",
        "metrics": metrics,
        "score_formula": {"offset": scoring.OFFSET, "factor": scoring.FACTOR, "pdo": scoring.PDO,
                          "anchor_score": scoring.ANCHOR_SCORE, "anchor_odds": scoring.ANCHOR_ODDS,
                          "min": scoring.SCORE_MIN, "max": scoring.SCORE_MAX},
        "tiers": [{"name": t.name, "min_score": t.min_score, "category": t.category,
                   "apr_bps": 0 if t.annual_rate != t.annual_rate else int(round(t.annual_rate * 10000)),
                   "base_limit_inr": t.base_limit_inr, "decision": t.decision} for t in scoring.TIERS],
        "progressive_lending": {"first_loan_pct": 50, "pct_per_completed_loan": 25, "max_pct": 200},
        "trust_rules": {
            "gain_rate_per_mille": trust.GAIN_RATE_PER_MILLE, "early_bonus": trust.EARLY_BONUS,
            "streak_every": trust.STREAK_EVERY, "streak_bonus": trust.STREAK_BONUS,
            "late_base_penalty": trust.LATE_BASE_PENALTY, "late_max_penalty": trust.LATE_MAX_PENALTY,
            "default_penalty": trust.DEFAULT_PENALTY, "completion_bonus": trust.COMPLETION_BONUS,
            "blacklist_after_defaults": trust.BLACKLIST_AFTER_DEFAULTS,
            "reanchor": "trust = (3 * trust + new_ai_score) // 4",
        },
        "foir_limit": scoring.FOIR_LIMIT,
    }


@app.post("/v1/credit/assess")
def assess(a: Applicant):
    """Steps 03-04 of the working flow: AI credit analysis -> risk tier, rate, limit."""
    try:
        raw, history_changes = a.to_raw()
        h = a.platform_history or PlatformHistory()
        result = engine.assess(raw, h.completed_loans, h.defaults)
    except Exception as e:  # malformed dates etc.
        raise HTTPException(status_code=422, detail=str(e))

    review_reasons = []
    if result["risk_tier"] == "D":
        review_reasons.append("score in tier D (600-629) needs a person to approve")
    if result["fidelity_gate"] and not result["fidelity_gate"]["passed"]:
        review_reasons.append("the explanation reliability check failed")
    afford = None
    if a.monthly_income and result["interest_rate_apr"]:
        apr_bps = int(round(result["interest_rate_apr"] * 10000))
        principal = min(a.disbursed_amount, result["max_loan_inr"]) if result["max_loan_inr"] else a.disbursed_amount
        existing = a.primary_instal_amt + a.sec_instal_amt + h.active_emi
        afford = scoring.affordability(a.monthly_income, existing, int(principal), apr_bps, a.tenure_months)
        if not afford["affordable"]:
            review_reasons.append(f"EMI burden {afford['foir']:.0%} of income exceeds 50%")
    result["affordability"] = afford
    result["platform_history_applied"] = history_changes
    result["review_required"] = bool(review_reasons)
    result["review_reasons"] = review_reasons
    return result


@app.get("/v1/terms")
def terms(score: int = Query(..., ge=300, le=900), completed_loans: int = 0, defaults: int = 0):
    """Tier / APR / limit for any score - same mapping the smart contract enforces."""
    t = scoring.assign_tier(score)
    return {"score": score, "tier": t.name, "category": t.category, "decision": t.decision,
            "apr": None if t.annual_rate != t.annual_rate else t.annual_rate,
            "max_loan_inr": scoring.loan_limit(t, completed_loans, defaults),
            "implied_pd": round(float(scoring.score_to_pd(score)), 4)}


class TrustStateIn(BaseModel):
    score: int = Field(..., ge=300, le=900)
    ai_score_at_onboarding: int = Field(..., ge=300, le=900)
    on_time: int = 0
    early: int = 0
    late: int = 0
    defaults: int = 0
    completed_loans: int = 0
    streak: int = 0
    blacklisted: bool = False


class TrustEventIn(BaseModel):
    state: TrustStateIn
    event: trust.Event
    days_late: int = 0


@app.post("/v1/trust/event")
def trust_event(body: TrustEventIn):
    """Off-chain mirror of the contract's Trust Score rule (for what-if previews)."""
    st = trust.TrustState(**body.state.model_dump())
    delta = trust.apply_event(st, body.event, body.days_late)
    out = st.to_dict()
    out.pop("history")
    return {"delta": delta, "state": out}
