"""
Secondary dataset: Analytics Vidhya "Loan Prediction" (Dream Housing Finance).

IMPORTANT - what this can and cannot show
  * This dataset has 614 rows and NO bureau columns, and its label is loan
    APPROVAL (Loan_Status Y/N), not DEFAULT. The L&T model cannot be run on
    it (zero overlapping features), so it is NOT an external test of that model.
  * What it CAN show: the BorroWealth *methodology* (leak-free features ->
    LR/DT/RF/XGBoost comparison -> calibrated XGBoost -> SHAP reason codes ->
    explanation-fidelity gate) transfers to a second Indian lending
    environment with a different schema. Present it that way.

Target here = 1 if the loan was REJECTED (Loan_Status == 'N'), so a high
score still means "risky", consistent with the L&T model.

    python secondary_av_loan.py --data data/av_loan_prediction_train.csv
"""
from __future__ import annotations

import argparse
import json
import os

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import RepeatedStratifiedKFold, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

from borrowealth_ai import explain
from borrowealth_ai.modeling import XGBModel

SEED = 42


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Stateless, leak-free. Gender and Married are deliberately NOT used
    (protected attributes - a lending model should not price on them)."""
    out = pd.DataFrame(index=df.index)
    out["dependents"] = df["Dependents"].replace("3+", "3").astype(float)
    out["graduate"] = (df["Education"] == "Graduate").astype(int)
    out["self_employed"] = df["Self_Employed"].map({"Yes": 1, "No": 0})
    out["applicant_income"] = df["ApplicantIncome"].astype(float)
    out["coapplicant_income"] = df["CoapplicantIncome"].astype(float)
    out["total_income"] = out["applicant_income"] + out["coapplicant_income"]
    out["loan_amount"] = df["LoanAmount"].astype(float)          # in INR thousands
    out["loan_term_m"] = df["Loan_Amount_Term"].astype(float)
    out["emi"] = out["loan_amount"] * 1000 / out["loan_term_m"]
    out["emi_to_income"] = out["emi"] / out["total_income"].replace(0, np.nan)
    out["loan_to_income"] = out["loan_amount"] * 1000 / out["total_income"].replace(0, np.nan)
    out["credit_history"] = df["Credit_History"].astype(float)   # NaN kept: "no record"
    out["credit_history_missing"] = df["Credit_History"].isna().astype(int)
    out["area_urban"] = (df["Property_Area"] == "Urban").astype(int)
    out["area_semiurban"] = (df["Property_Area"] == "Semiurban").astype(int)
    return out


def main(path: str, out_dir: str = "artifacts/secondary_av"):
    os.makedirs(out_dir, exist_ok=True)
    df = pd.read_csv(path)
    X = build_features(df)
    y = (df["Loan_Status"] == "N").astype(int)
    print(f"{len(df)} rows, rejection rate {y.mean():.3f}, {X.shape[1]} features")

    # ---- repeated stratified CV (small data -> 5x5 folds for a stable estimate)
    xgb_params = {"max_depth": 3, "eta": 0.05, "min_child_weight": 5, "subsample": 0.8,
                  "colsample_bytree": 0.8, "reg_lambda": 5, "objective": "binary:logistic",
                  "eval_metric": "auc", "seed": SEED}
    models = {
        "Logistic Regression": make_pipeline(SimpleImputer(strategy="median"), StandardScaler(),
                                             LogisticRegression(max_iter=2000, class_weight="balanced")),
        "Decision Tree": make_pipeline(SimpleImputer(strategy="median"),
                                       DecisionTreeClassifier(max_depth=4, min_samples_leaf=15,
                                                              class_weight="balanced", random_state=SEED)),
        "Random Forest": make_pipeline(SimpleImputer(strategy="median"),
                                       RandomForestClassifier(n_estimators=300, max_depth=6, min_samples_leaf=5,
                                                              class_weight="balanced_subsample", random_state=SEED)),
    }
    cv = RepeatedStratifiedKFold(n_splits=5, n_repeats=5, random_state=SEED)
    scores = {k: [] for k in [*models, "XGBoost", "Credit_History only"]}
    for tr, te in cv.split(X, y):
        for name, m in models.items():
            m.fit(X.iloc[tr], y.iloc[tr])
            scores[name].append(roc_auc_score(y.iloc[te], m.predict_proba(X.iloc[te])[:, 1]))
        b = xgb.train(xgb_params, xgb.DMatrix(X.iloc[tr], label=y.iloc[tr]), num_boost_round=150)
        scores["XGBoost"].append(roc_auc_score(y.iloc[te], b.predict(xgb.DMatrix(X.iloc[te]))))
        ch = -X["credit_history"].iloc[te].fillna(0.5)
        scores["Credit_History only"].append(roc_auc_score(y.iloc[te], ch))
    table = pd.DataFrame({k: {"cv_auc_mean": np.mean(v), "cv_auc_std": np.std(v)} for k, v in scores.items()}).T.round(4)
    print("\n5x5 repeated stratified CV:\n", table)
    table.to_csv(f"{out_dir}/model_comparison_cv.csv")

    # ---- SHAP + fidelity gate on a held-out 25%
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.25, stratify=y, random_state=SEED)
    X_fit, X_es, y_fit, y_es = train_test_split(X_tr, y_tr, test_size=0.25, stratify=y_tr, random_state=SEED)
    m = XGBModel(params={k: v for k, v in xgb_params.items() if k not in ("objective", "eval_metric", "seed")},
                 early_stopping_rounds=50).fit(X_fit, y_fit, X_es, y_es)
    holdout_auc = roc_auc_score(y_te, m.predict_proba(X_te))
    contrib = m.contributions(X_te)[:, :-1]
    importance = pd.Series(np.abs(contrib).mean(0), index=X.columns).sort_values(ascending=False).round(4)
    print("\nMean |SHAP| (hold-out):\n", importance.head(8))

    gate = dict(explain.GATE, n_background=min(50, len(X_fit)))
    fid = explain.fidelity_checks(m, X_te, X_fit, gate)
    res = {
        "rows": int(len(df)), "rejection_rate": round(float(y.mean()), 4),
        "note": "Label = approval decision (rejected=1), not default. Methodology-transfer test only.",
        "cv": table.to_dict(orient="index"),
        "xgb_holdout_auc": round(float(holdout_auc), 4),
        "shap_mean_abs": importance.to_dict(),
        "fidelity_gate_pass_rate": round(float(fid["gate_pass"].mean()), 4),
        "additivity_pass_rate": round(float(fid["additivity_pass"].mean()), 4),
        "deletion_pass_rate": round(float(fid["deletion_pass"].mean()), 4),
        "stability_pass_rate": round(float(fid["stability_pass"].mean()), 4),
    }
    print(f"\nXGBoost hold-out AUC {holdout_auc:.4f} | fidelity gate pass rate {res['fidelity_gate_pass_rate']:.3f}")
    with open(f"{out_dir}/metrics.json", "w") as f:
        json.dump(res, f, indent=2)
    return res


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/av_loan_prediction_train.csv")
    main(ap.parse_args().data)
