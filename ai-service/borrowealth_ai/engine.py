"""
CreditRiskEngine - the single object the FastAPI service (and your Node.js
backend through it) talks to.

    engine = CreditRiskEngine.load("artifacts/credit_engine.joblib")
    result = engine.assess(applicant_dict)          # raw L&T-schema fields
    results = engine.assess_batch(dataframe)        # many applicants
"""
from __future__ import annotations

from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd

from . import explain, scoring
from .features import build_features


class CreditRiskEngine:
    def __init__(self, bundle: dict):
        self.model = bundle["model"]
        self.calibrator = bundle["calibrator"]
        self.threshold = bundle["threshold"]
        self.features = bundle["features"]
        self.background = bundle["background"]
        self.version = bundle["model_version"]
        self.gate = bundle.get("gate", explain.GATE)

    @classmethod
    def load(cls, path: str = "artifacts/credit_engine.joblib") -> "CreditRiskEngine":
        return cls(joblib.load(path))

    # ------------------------------------------------------------------ core
    def _pd(self, X: pd.DataFrame) -> np.ndarray:
        return self.calibrator.transform(self.model.predict_proba(X))

    def assess(self, applicant: dict, completed_loans: int = 0, platform_defaults: int = 0,
               run_gate: bool = True) -> dict:
        raw = pd.DataFrame([applicant])
        X = build_features(raw)
        margin = float(self.model.margin(X)[0])
        pd_raw = float(1 / (1 + np.exp(-margin)))
        pd_ = float(self.calibrator.transform(np.array([pd_raw]))[0])
        decision = scoring.score_applicant(pd_, completed_loans, platform_defaults)
        odds = (1 - pd_) / pd_
        pipeline = {
            "engineered_features": {k: (None if pd.isna(v) else round(float(v), 4))
                                    for k, v in X.iloc[0].items()},
            "model_log_odds": round(margin, 4),
            "raw_probability": round(pd_raw, 4),
            "calibrated_pd": round(pd_, 4),
            "odds_good_to_bad": round(odds, 3),
            "score_formula": {"offset": round(scoring.OFFSET, 3), "factor": round(scoring.FACTOR, 3),
                              "pdo": scoring.PDO, "anchor_score": scoring.ANCHOR_SCORE,
                              "anchor_odds": scoring.ANCHOR_ODDS},
            "score_unclamped": round(scoring.OFFSET + scoring.FACTOR * float(np.log(odds)), 2),
        }

        contrib = self.model.contributions(X)[0]
        reasons = explain.reason_codes(contrib[:-1], X.iloc[0], self.features)

        gate = None
        if run_gate:
            g = explain.fidelity_checks(self.model, X, self.background, self.gate).iloc[0]
            gate = {
                "passed": bool(g["gate_pass"]),
                "additivity_error": float(g["additivity_error"]),
                # ratio is only meaningful when SHAP attributes a material effect to the top-k features
                "fidelity_ratio": None if (g["small_effect"] or np.isnan(g["fidelity_ratio"]))
                else round(float(g["fidelity_ratio"]), 3),
                "top_k_effect_is_small": bool(g["small_effect"]),
                "stability_jaccard": round(float(g["stability_jaccard"]), 3),
                "checks": {"additivity": bool(g["additivity_pass"]),
                           "deletion_fidelity": bool(g["deletion_pass"]),
                           "stability": bool(g["stability_pass"])},
            }
            # Explanation-fidelity gate: an unreliable explanation cannot drive an automated decision
            if not gate["passed"] and decision["decision"] in ("APPROVE", "APPROVE_WITH_CONDITIONS", "REJECT"):
                decision["decision"] = "MANUAL_REVIEW"
                decision["gate_override"] = True

        payload = {
            "model_version": self.version,
            "features": {k: (None if pd.isna(v) else round(float(v), 4)) for k, v in X.iloc[0].items()},
            **decision,
            "reasons": reasons,
            "fidelity_gate": gate,
        }
        return {
            **decision,
            "reasons": reasons,
            "fidelity_gate": gate,
            "pipeline": pipeline,
            "model_version": self.version,
            "explanation_hash": explain.explanation_hash(payload),   # -> smart contract
            "scored_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }

    def assess_batch(self, raw: pd.DataFrame) -> pd.DataFrame:
        X = build_features(raw)
        pd_ = self._pd(X)
        score = scoring.pd_to_score(pd_)
        tiers = [scoring.assign_tier(int(s)) for s in score]
        return pd.DataFrame({
            "probability_of_default": pd_.round(4),
            "risk_score_0_100": np.round(pd_ * 100).astype(int),
            "ai_credit_score": score,
            "risk_tier": [t.name for t in tiers],
            "risk_category": [t.category for t in tiers],
            "decision": [t.decision for t in tiers],
        }, index=raw.index)
