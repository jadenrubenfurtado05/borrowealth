"""
Turns a calibrated probability of default (PD) into the numbers BorroWealth
shows and acts on:

  * AI Credit Score (300-900, CIBIL-like) - standard scorecard scaling
        score = OFFSET + FACTOR * ln(odds_good),  odds_good = (1-PD)/PD
        FACTOR = PDO / ln 2   (every PDO points doubles the good:bad odds)
  * Risk Score (0-100)  = PD x 100  (architecture slide: "Risk Score 0-100")
  * Risk Tier A-E  ->  Risk Category Low / Medium / High
  * Risk-based interest rate and a progressive loan limit.

The tier cut-offs below were chosen on the VALIDATION set and then checked on
the out-of-time test set (default rate must rise monotonically A -> E).
"""
from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

# ---- scorecard scaling --------------------------------------------------------
PDO = 50               # points to double the odds
ANCHOR_SCORE = 650     # score given at the anchor odds
ANCHOR_ODDS = 4.0      # 4 good : 1 bad  (PD = 20%, close to the portfolio average)
FACTOR = PDO / math.log(2)
OFFSET = ANCHOR_SCORE - FACTOR * math.log(ANCHOR_ODDS)
SCORE_MIN, SCORE_MAX = 300, 900


def pd_to_score(pd_: np.ndarray | float) -> np.ndarray | int:
    p = np.clip(np.asarray(pd_, dtype=float), 1e-4, 1 - 1e-4)
    s = OFFSET + FACTOR * np.log((1 - p) / p)
    s = np.clip(np.round(s), SCORE_MIN, SCORE_MAX).astype(int)
    return int(s) if s.ndim == 0 else s


def score_to_pd(score: np.ndarray | float) -> np.ndarray | float:
    """Inverse mapping - lets the Trust Score (which lives on the same
    300-900 scale) be translated back into an implied PD."""
    odds = np.exp((np.asarray(score, dtype=float) - OFFSET) / FACTOR)
    return 1 / (1 + odds)


# ---- tiers --------------------------------------------------------------------
@dataclass(frozen=True)
class Tier:
    name: str
    min_score: int
    category: str          # Low / Medium / High (architecture slide)
    annual_rate: float     # borrower APR offered on the marketplace
    base_limit_inr: int    # max first-loan size before progressive growth
    decision: str          # APPROVE | APPROVE_WITH_CONDITIONS | MANUAL_REVIEW | REJECT


# Ordered best -> worst.  Cut-offs set from the validation-set score distribution.
TIERS = [
    Tier("A", 700, "Low",    0.11, 150_000, "APPROVE"),
    Tier("B", 660, "Low",    0.14, 100_000, "APPROVE"),
    Tier("C", 630, "Medium", 0.17,  60_000, "APPROVE_WITH_CONDITIONS"),
    Tier("D", 600, "High",   0.21,  30_000, "MANUAL_REVIEW"),
    Tier("E", SCORE_MIN, "High", float("nan"), 0, "REJECT"),
]


def assign_tier(score: int) -> Tier:
    for t in TIERS:
        if score >= t.min_score:
            return t
    return TIERS[-1]


def tier_names(scores: np.ndarray) -> np.ndarray:
    return np.array([assign_tier(int(s)).name for s in scores])


# ---- progressive lending ------------------------------------------------------
def loan_limit(tier: Tier, completed_loans: int = 0, defaults: int = 0) -> int:
    """First loan on the platform gets 50% of the tier limit; every loan
    repaid without default adds 25 percentage points, capped at 200%.
    Any default on the platform freezes new lending."""
    if defaults > 0 or tier.base_limit_inr == 0:
        return 0
    pct = min(50 + 25 * completed_loans, 200)            # integer maths, identical to the smart contract
    return tier.base_limit_inr * pct // 100 // 1000 * 1000


def score_applicant(pd_: float, completed_loans: int = 0, defaults: int = 0) -> dict:
    score = pd_to_score(pd_)
    t = assign_tier(score)
    return {
        "probability_of_default": round(float(pd_), 4),
        "risk_score_0_100": int(round(100 * float(pd_))),
        "ai_credit_score": score,
        "risk_tier": t.name,
        "risk_category": t.category,
        "decision": t.decision,
        "interest_rate_apr": None if math.isnan(t.annual_rate) else t.annual_rate,
        "max_loan_inr": loan_limit(t, completed_loans, defaults),
    }


# ---- EMI & affordability (identical integer maths to BorroWealth.sol) ---------
def emi_for(principal_inr: int, apr_bps: int, tenure: int) -> int:
    """Reducing-balance EMI in whole rupees, rounded up - same fixed-point
    arithmetic as the smart contract, so the UI and chain always agree."""
    if apr_bps == 0:
        return (principal_inr + tenure - 1) // tenure
    one = 10 ** 18
    r = apr_bps * one // 120_000
    pow_ = one
    for _ in range(tenure):
        pow_ = pow_ * (one + r) // one
    num = principal_inr * r * pow_
    den = (pow_ - one) * one
    return (num + den - 1) // den


FOIR_LIMIT = 0.50   # Fixed Obligation to Income Ratio - standard Indian lending affordability rule


def affordability(monthly_income: float, existing_emi: float, principal_inr: int,
                  apr_bps: int, tenure: int) -> dict:
    """Rule-based check (not ML): total EMIs must stay within 50% of income."""
    new_emi = emi_for(int(principal_inr), int(apr_bps), int(tenure)) if apr_bps else 0
    foir = (existing_emi + new_emi) / monthly_income if monthly_income > 0 else None
    return {
        "monthly_income": monthly_income,
        "existing_emi": existing_emi,
        "new_emi": new_emi,
        "foir": None if foir is None else round(foir, 3),
        "foir_limit": FOIR_LIMIT,
        "affordable": foir is not None and foir <= FOIR_LIMIT,
    }
