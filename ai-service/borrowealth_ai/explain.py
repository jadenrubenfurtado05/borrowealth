"""
Explainability + the Explanation-Fidelity Gate.

For every credit decision we compute exact TreeSHAP values (XGBoost's native
`pred_contribs`, log-odds space) and turn them into reason codes. Before a
decision is allowed to be AUTO-approved/rejected and written on-chain, the
explanation itself must pass three checks:

 1. ADDITIVITY  - base value + sum(SHAP) must reproduce the model's output.
                  Catches model / explainer version mismatches.
 2. DELETION FIDELITY - if the top-k features really drive the decision,
                  replacing them with values from real background borrowers
                  must move the model output by about the amount SHAP claims,
                  in the same direction.
 3. STABILITY   - tiny (+/-2%) perturbations of continuous inputs must not
                  reshuffle the top reasons. An explanation that flips under
                  noise is not one we can show a borrower.

PASS on all three -> decision can be automated; the explanation is hashed
(SHA-256) and that hash is what goes into the smart-contract event.
FAIL on any       -> decision is routed to MANUAL_REVIEW.
"""
from __future__ import annotations

import hashlib
import json

import numpy as np
import pandas as pd

from .features import BINARY_FEATURES, FEATURE_LABELS

# Continuous features that get perturbed in the stability test
CONTINUOUS = [
    "disbursed_amount", "asset_cost", "ltv", "loan_to_asset", "age", "bureau_score",
    "current_balance", "sanctioned_amount", "disbursed_total", "total_instal",
    "utilisation", "instal_to_loan", "avg_acct_age_m", "credit_history_m",
]

# Gate thresholds (chosen on the validation set - see pipeline.fidelity_report)
GATE = {
    "top_k": 3,
    "additivity_tol": 1e-3,       # log-odds
    "fidelity_ratio_min": 0.5,    # actual / expected change when top-k removed
    "fidelity_ratio_max": 2.0,
    "small_effect": 0.10,         # if SHAP says top-k move < 0.10 log-odds, only require |actual| < 0.25
    "stability_min_jaccard": 0.5, # mean Jaccard of top-k sets under noise
    "n_background": 50,
    "n_perturb": 10,
    "noise": 0.02,
}


# ============================================================================ reason codes
def _fmt(feature: str, value: float) -> str:
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return "not available"
    if feature in BINARY_FEATURES:
        return "yes" if value >= 0.5 else "no"
    if feature in ("ltv",):
        return f"{value:.1f}%"
    if feature in ("loan_to_asset", "overdue_ratio", "active_ratio", "utilisation", "instal_to_loan"):
        return f"{value:.2f}"
    if feature in ("disbursed_amount", "asset_cost", "current_balance", "sanctioned_amount",
                   "disbursed_total", "total_instal"):
        return f"INR {value:,.0f}"
    if float(value).is_integer():
        return f"{int(value)}"
    return f"{value:.1f}"


def reason_codes(contribs_row: np.ndarray, x_row: pd.Series, feature_names: list,
                 n_up: int = 3, n_down: int = 2) -> dict:
    """contribs_row: SHAP values for one applicant (without bias column)."""
    order = np.argsort(-contribs_row)
    total_abs = float(np.abs(contribs_row).sum()) or 1.0

    def item(i):
        f = feature_names[i]
        return {
            "feature": f,
            "label": FEATURE_LABELS.get(f, f),
            "value": _fmt(f, x_row[f]),
            "shap_log_odds": round(float(contribs_row[i]), 4),
            "share_of_explanation_pct": round(100 * abs(float(contribs_row[i])) / total_abs, 1),
        }

    up = [item(i) for i in order if contribs_row[i] > 0][:n_up]
    down = [item(i) for i in order[::-1] if contribs_row[i] < 0][:n_down]
    return {"increases_risk": up, "decreases_risk": down}


# ============================================================================ fidelity gate
def fidelity_checks(model, X: pd.DataFrame, background: pd.DataFrame,
                    gate: dict = GATE, seed: int = 0) -> pd.DataFrame:
    """Vectorised fidelity checks for many applicants at once."""
    rng = np.random.default_rng(seed)
    feats = model.feature_names
    X = X[feats].reset_index(drop=True)
    n, k = len(X), gate["top_k"]

    contribs = model.contributions(X)
    phi, bias = contribs[:, :-1], contribs[:, -1]
    margin = model.margin(X)

    # 1. additivity
    additivity_err = np.abs(phi.sum(axis=1) + bias - margin)

    # 2. deletion fidelity (interventional: swap top-k with background rows)
    topk = np.argsort(-np.abs(phi), axis=1)[:, :k]
    expected = np.take_along_axis(phi, topk, axis=1).sum(axis=1)
    bg = background[feats].sample(gate["n_background"], random_state=seed).to_numpy()
    Xv = X.to_numpy()
    rep = np.repeat(Xv, len(bg), axis=0)
    bg_tiled = np.tile(bg, (n, 1))
    rows = np.repeat(np.arange(n), len(bg))
    for j in range(k):
        cols = topk[rows, j]
        rep[np.arange(len(rep)), cols] = bg_tiled[np.arange(len(rep)), cols]
    m_del = model.margin(pd.DataFrame(rep, columns=feats)).reshape(n, len(bg)).mean(axis=1)
    actual = margin - m_del
    with np.errstate(divide="ignore", invalid="ignore"):
        ratio = np.where(np.abs(expected) > 1e-9, actual / expected, np.nan)
    small = np.abs(expected) < gate["small_effect"]
    deletion_pass = np.where(
        small,
        np.abs(actual) < 2.5 * gate["small_effect"],
        (ratio >= gate["fidelity_ratio_min"]) & (ratio <= gate["fidelity_ratio_max"]),
    )

    # 3. stability of the top-k set under small noise
    cont_idx = [feats.index(c) for c in CONTINUOUS if c in feats]
    jac = np.zeros(n)
    top_sets = [set(r) for r in topk]
    for _ in range(gate["n_perturb"]):
        Xp = Xv.copy()
        noise = 1 + rng.normal(0, gate["noise"], size=(n, len(cont_idx)))
        Xp[:, cont_idx] = Xp[:, cont_idx] * noise
        php = model.contributions(pd.DataFrame(Xp, columns=feats))[:, :-1]
        tp = np.argsort(-np.abs(php), axis=1)[:, :k]
        jac += np.array([len(top_sets[i] & set(tp[i])) / len(top_sets[i] | set(tp[i])) for i in range(n)])
    jac /= gate["n_perturb"]

    out = pd.DataFrame({
        "additivity_error": additivity_err,
        "additivity_pass": additivity_err < gate["additivity_tol"],
        "topk_expected_change": expected,
        "topk_actual_change": actual,
        "fidelity_ratio": ratio,
        "small_effect": small,
        "deletion_pass": deletion_pass,
        "stability_jaccard": jac,
        "stability_pass": jac >= gate["stability_min_jaccard"],
    })
    out["gate_pass"] = out["additivity_pass"] & out["deletion_pass"] & out["stability_pass"]
    return out


def explanation_hash(payload: dict) -> str:
    """Canonical JSON -> SHA-256. Only this hash goes on-chain (no personal data)."""
    blob = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    return "0x" + hashlib.sha256(blob.encode()).hexdigest()
