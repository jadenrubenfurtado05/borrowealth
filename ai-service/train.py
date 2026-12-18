"""Train the BorroWealth credit-risk engine.

    python train.py --data data/train.csv --out artifacts --n-tune 14
"""
import argparse

from borrowealth_ai.pipeline import train_all

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/train.csv")
    ap.add_argument("--out", default="artifacts")
    ap.add_argument("--n-tune", type=int, default=14)
    a = ap.parse_args()
    train_all(a.data, a.out, a.n_tune)
