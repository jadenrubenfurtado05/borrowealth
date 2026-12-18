"""Score the unlabeled L&T test set (Nov 2018) as 'simulated new applicants'.

    python score_test.py --data data/test.csv --out artifacts/test_scored.csv
"""
import argparse

import pandas as pd

from borrowealth_ai.engine import CreditRiskEngine

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/test.csv")
    ap.add_argument("--out", default="artifacts/test_scored.csv")
    a = ap.parse_args()
    raw = pd.read_csv(a.data)
    eng = CreditRiskEngine.load()
    scored = pd.concat([raw[["UniqueID"]], eng.assess_batch(raw)], axis=1)
    scored.to_csv(a.out, index=False)
    print(scored.head())
    print("\nTier mix:\n", scored["risk_tier"].value_counts(normalize=True).sort_index().round(3))
    print("\nDecision mix:\n", scored["decision"].value_counts(normalize=True).round(3))
    print(f"\nSaved {len(scored):,} rows -> {a.out}")
