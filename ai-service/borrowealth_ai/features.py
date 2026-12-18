"""
Leak-free feature engineering for the L&T Vehicle Loan Default dataset.

Design rules (fixing the problems found in the two reference notebooks):
  1. Every transform here is STATELESS: each row is turned into features using
     only that row. Nothing is fitted on the data, so the same function can be
     applied to train, validation, test and a live API request with no leakage.
  2. The target column `loan_default` is never touched by feature code.
     (Both reference notebooks computed `(df == 0).sum(axis=1)` while the
     target was still in the frame, which leaked the label and produced the
     fake 0.999 AUC.)
  3. Operational IDs of L&T (branch, dealer, employee, pincode, state) are
     dropped: they do not exist on a P2P platform, and pincode/state based
     scoring is a fairness (geographic redlining) risk.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

TARGET = "loan_default"
ID_COL = "UniqueID"

# Columns that are dropped and why
DROP_COLS = [
    "branch_id", "supplier_id", "Current_pincode_ID", "State_ID",
    "Employee_code_ID",        # L&T-internal operational identifiers
    "manufacturer_id",         # vehicle-specific, not meaningful for P2P loans
    "MobileNo_Avl_Flag",       # constant (always 1)
]

# Bureau score description -> ordinal band (higher = safer). Unscored = -1.
_BAND = {
    "Very Low Risk": 4, "Low Risk": 3, "Medium Risk": 2,
    "High Risk": 1, "Very High Risk": 0,
}
# Letter grades A (best) ... M (worst) -> 13 ... 1. Unscored = 0.
_GRADE = {g: 13 - i for i, g in enumerate("ABCDEFGHIJKLM")}

# Raw bureau columns used to measure "thin file" depth (target NOT included)
_BUREAU_COLS = [
    "PERFORM_CNS.SCORE", "PRI.NO.OF.ACCTS", "PRI.ACTIVE.ACCTS", "PRI.OVERDUE.ACCTS",
    "PRI.CURRENT.BALANCE", "PRI.SANCTIONED.AMOUNT", "PRI.DISBURSED.AMOUNT",
    "SEC.NO.OF.ACCTS", "SEC.ACTIVE.ACCTS", "SEC.OVERDUE.ACCTS", "SEC.CURRENT.BALANCE",
    "SEC.SANCTIONED.AMOUNT", "SEC.DISBURSED.AMOUNT", "PRIMARY.INSTAL.AMT", "SEC.INSTAL.AMT",
    "NEW.ACCTS.IN.LAST.SIX.MONTHS", "DELINQUENT.ACCTS.IN.LAST.SIX.MONTHS", "NO.OF_INQUIRIES",
]

# Final model features (order matters for the saved model)
FEATURES = [
    # loan / collateral
    "disbursed_amount", "asset_cost", "ltv", "loan_to_asset",
    # borrower profile
    "age", "emp_salaried", "emp_self_employed", "emp_missing",
    # KYC documents
    "aadhar_flag", "pan_flag", "voterid_flag", "driving_flag", "passport_flag", "id_doc_count",
    # bureau score
    "bureau_score", "bureau_band", "bureau_grade", "has_bureau_score", "bureau_not_scored",
    # bureau accounts (primary + secondary combined)
    "total_accts", "active_accts", "inactive_accts", "overdue_accts",
    "current_balance", "sanctioned_amount", "disbursed_total", "total_instal",
    "overdue_ratio", "active_ratio", "utilisation", "instal_to_loan",
    # behaviour
    "new_accts_6m", "delinquent_accts_6m", "inquiries",
    "avg_acct_age_m", "credit_history_m", "bureau_zero_count",
]

# Human-readable names used in reason codes / SHAP plots
FEATURE_LABELS = {
    "disbursed_amount": "Loan amount",
    "asset_cost": "Asset / purpose value",
    "ltv": "Loan-to-value ratio",
    "loan_to_asset": "Loan-to-asset ratio",
    "age": "Borrower age",
    "emp_salaried": "Salaried employment",
    "emp_self_employed": "Self-employed",
    "emp_missing": "Employment not declared",
    "aadhar_flag": "Aadhaar provided",
    "pan_flag": "PAN provided",
    "voterid_flag": "Voter ID provided",
    "driving_flag": "Driving licence provided",
    "passport_flag": "Passport provided",
    "id_doc_count": "Number of KYC documents",
    "bureau_score": "Bureau (CIBIL-type) score",
    "bureau_band": "Bureau risk band",
    "bureau_grade": "Bureau risk grade",
    "has_bureau_score": "Has a bureau score",
    "bureau_not_scored": "Bureau record exists but not scored",
    "total_accts": "Number of credit accounts",
    "active_accts": "Active credit accounts",
    "inactive_accts": "Closed credit accounts",
    "overdue_accts": "Overdue accounts",
    "current_balance": "Outstanding balance",
    "sanctioned_amount": "Total sanctioned credit",
    "disbursed_total": "Total disbursed credit",
    "total_instal": "Existing EMI amount",
    "overdue_ratio": "Share of active accounts overdue",
    "active_ratio": "Share of accounts still active",
    "utilisation": "Balance-to-sanctioned ratio",
    "instal_to_loan": "Existing EMI relative to new loan",
    "new_accts_6m": "New accounts in last 6 months",
    "delinquent_accts_6m": "Delinquent accounts in last 6 months",
    "inquiries": "Recent credit enquiries",
    "avg_acct_age_m": "Average account age (months)",
    "credit_history_m": "Credit history length (months)",
    "bureau_zero_count": "Thin-file depth (empty bureau fields)",
}

BINARY_FEATURES = [
    "emp_salaried", "emp_self_employed", "emp_missing", "aadhar_flag", "pan_flag",
    "voterid_flag", "driving_flag", "passport_flag", "has_bureau_score", "bureau_not_scored",
]


# ----------------------------------------------------------------------------- helpers
def _parse_date(s: pd.Series) -> pd.Series:
    """Dates are dd-mm-yy. pandas maps yy 00-68 to 20xx, which is fine for
    disbursal dates but wrong for births (e.g. 01-01-64 -> 2064)."""
    return pd.to_datetime(s, format="%d-%m-%y", errors="coerce")


def _age_years(dob: pd.Series, ref: pd.Series) -> pd.Series:
    dob = dob.copy()
    future = dob > ref
    dob[future] = dob[future] - pd.DateOffset(years=100)   # century fix
    return ((ref - dob).dt.days / 365.25).round(1)


def _duration_to_months(s: pd.Series) -> pd.Series:
    """'1yrs 11mon' -> 23"""
    parts = s.astype(str).str.extract(r"(\d+)\s*yrs\s*(\d+)\s*mon")
    return parts[0].astype(float) * 12 + parts[1].astype(float)


def _split_bureau_description(desc: pd.Series):
    desc = desc.fillna("No Bureau History Available").astype(str)
    has_grade = desc.str.match(r"^[A-M]-")
    grade = np.where(has_grade, desc.str[0].map(_GRADE), 0)
    band = np.where(has_grade, desc.str[2:].map(_BAND), -1)
    not_scored = desc.str.startswith("Not Scored").astype(int)
    return (pd.Series(grade, index=desc.index).fillna(0).astype(int),
            pd.Series(band, index=desc.index).fillna(-1).astype(int),
            not_scored)


def _safe_div(a, b):
    return np.where(b > 0, a / np.where(b > 0, b, 1), 0.0)


# ----------------------------------------------------------------------------- main
def build_features(raw: pd.DataFrame) -> pd.DataFrame:
    """Raw L&T-schema rows -> model feature frame (columns = FEATURES)."""
    df = raw.copy()
    out = pd.DataFrame(index=df.index)

    # --- loan / collateral
    out["disbursed_amount"] = df["disbursed_amount"].astype(float)
    out["asset_cost"] = df["asset_cost"].astype(float)
    out["ltv"] = df["ltv"].astype(float)
    out["loan_to_asset"] = _safe_div(out["disbursed_amount"], out["asset_cost"])

    # --- age at disbursal (not "age today", which drifts every time you rerun)
    disb = _parse_date(df["DisbursalDate"])
    dob = _parse_date(df["Date.of.Birth"])
    age = _age_years(dob, disb)
    out["age"] = age.where(age.between(18, 80))          # impossible ages -> NaN (XGBoost handles NaN)

    # --- employment (7.6k missing values kept as their own category)
    emp = df["Employment.Type"]
    out["emp_salaried"] = (emp == "Salaried").astype(int)
    out["emp_self_employed"] = (emp == "Self employed").astype(int)
    out["emp_missing"] = emp.isna().astype(int)

    # --- KYC
    for src, dst in [("Aadhar_flag", "aadhar_flag"), ("PAN_flag", "pan_flag"),
                     ("VoterID_flag", "voterid_flag"), ("Driving_flag", "driving_flag"),
                     ("Passport_flag", "passport_flag")]:
        out[dst] = df[src].astype(int)
    out["id_doc_count"] = out[["aadhar_flag", "pan_flag", "voterid_flag",
                               "driving_flag", "passport_flag"]].sum(axis=1)

    # --- bureau score
    grade, band, not_scored = _split_bureau_description(df["PERFORM_CNS.SCORE.DESCRIPTION"])
    out["bureau_score"] = df["PERFORM_CNS.SCORE"].astype(float)
    out["bureau_band"] = band
    out["bureau_grade"] = grade
    out["has_bureau_score"] = (grade > 0).astype(int)
    out["bureau_not_scored"] = not_scored

    # --- accounts: clip negative balances (data errors), then combine PRI + SEC
    pri_bal = df["PRI.CURRENT.BALANCE"].clip(lower=0)
    sec_bal = df["SEC.CURRENT.BALANCE"].clip(lower=0)
    out["total_accts"] = df["PRI.NO.OF.ACCTS"] + df["SEC.NO.OF.ACCTS"]
    out["active_accts"] = df["PRI.ACTIVE.ACCTS"] + df["SEC.ACTIVE.ACCTS"]
    out["inactive_accts"] = (out["total_accts"] - out["active_accts"]).clip(lower=0)
    out["overdue_accts"] = df["PRI.OVERDUE.ACCTS"] + df["SEC.OVERDUE.ACCTS"]
    out["current_balance"] = pri_bal + sec_bal
    out["sanctioned_amount"] = df["PRI.SANCTIONED.AMOUNT"] + df["SEC.SANCTIONED.AMOUNT"]
    out["disbursed_total"] = df["PRI.DISBURSED.AMOUNT"] + df["SEC.DISBURSED.AMOUNT"]
    out["total_instal"] = df["PRIMARY.INSTAL.AMT"] + df["SEC.INSTAL.AMT"]

    out["overdue_ratio"] = _safe_div(out["overdue_accts"], out["active_accts"])
    out["active_ratio"] = _safe_div(out["active_accts"], out["total_accts"])
    out["utilisation"] = np.clip(_safe_div(out["current_balance"], out["sanctioned_amount"]), 0, 5)
    out["instal_to_loan"] = np.clip(_safe_div(out["total_instal"], out["disbursed_amount"]), 0, 10)

    # --- behaviour
    out["new_accts_6m"] = df["NEW.ACCTS.IN.LAST.SIX.MONTHS"]
    out["delinquent_accts_6m"] = df["DELINQUENT.ACCTS.IN.LAST.SIX.MONTHS"]
    out["inquiries"] = df["NO.OF_INQUIRIES"]
    out["avg_acct_age_m"] = _duration_to_months(df["AVERAGE.ACCT.AGE"])
    out["credit_history_m"] = _duration_to_months(df["CREDIT.HISTORY.LENGTH"])

    # --- the notebooks' "count of zeros" idea, done correctly:
    #     only bureau feature columns, NEVER the target.
    out["bureau_zero_count"] = (df[_BUREAU_COLS] == 0).sum(axis=1)

    return out[FEATURES].astype(float)


def load_lt(path: str) -> pd.DataFrame:
    df = pd.read_csv(path)
    df["_disbursal_date"] = _parse_date(df["DisbursalDate"])
    return df
