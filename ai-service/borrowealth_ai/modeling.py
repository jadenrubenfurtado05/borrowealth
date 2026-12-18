"""
Model zoo, imbalance strategies, metrics and calibration for BorroWealth.

Models (as in the architecture slide): Logistic Regression, Decision Tree,
Random Forest, XGBoost.
Imbalance strategies compared for XGBoost (as in the implementation plan):
  none | scale_pos_weight | SMOTE (train fold only) | focal loss.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.ensemble import RandomForestClassifier
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, average_precision_score, brier_score_loss,
                             confusion_matrix, f1_score, log_loss, precision_score,
                             recall_score, roc_auc_score, roc_curve)
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.impute import SimpleImputer
from sklearn.tree import DecisionTreeClassifier

SEED = 42


# ============================================================================ metrics
def ks_statistic(y, p) -> float:
    fpr, tpr, _ = roc_curve(y, p)
    return float(np.max(tpr - fpr))


def best_f1_threshold(y, p) -> float:
    """Threshold that maximises F1 - chosen on VALIDATION data only."""
    grid = np.linspace(0.05, 0.95, 181)
    f1s = [f1_score(y, p >= t, zero_division=0) for t in grid]
    return float(grid[int(np.argmax(f1s))])


def evaluate(y, p, threshold: float) -> dict:
    """Ranking metrics (threshold-free) + classification metrics at `threshold`."""
    y = np.asarray(y)
    pred = (p >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    auc = roc_auc_score(y, p)
    return {
        "roc_auc": round(auc, 4),
        "gini": round(2 * auc - 1, 4),
        "ks": round(ks_statistic(y, p), 4),
        "pr_auc": round(average_precision_score(y, p), 4),
        "brier": round(brier_score_loss(y, np.clip(p, 0, 1)), 4),
        "log_loss": round(log_loss(y, np.clip(p, 1e-6, 1 - 1e-6)), 4),
        "threshold": round(threshold, 3),
        "accuracy": round(accuracy_score(y, pred), 4),
        "precision": round(precision_score(y, pred, zero_division=0), 4),
        "recall": round(recall_score(y, pred, zero_division=0), 4),
        "f1": round(f1_score(y, pred, zero_division=0), 4),
        "tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp),
    }


# ============================================================================ focal loss
def _sigmoid(z):
    return 1.0 / (1.0 + np.exp(-z))


def focal_grad_hess(margin: np.ndarray, y: np.ndarray, gamma: float = 2.0, alpha: float = 0.5):
    """Binary focal loss  L = -a_t (1-p_t)^g log(p_t)  w.r.t. the raw margin z.

    With q = p_t = sigmoid(s*z), s = +1 for y=1 / -1 for y=0, u = 1-q:
        dL/dz   = s * a_t * [ g*q*u^g*log q - u^(g+1) ]
        d2L/dz2 = a_t * q*u * [ g*u^g*log q - g^2*q*u^(g-1)*log q + (2g+1)*u^g ]
    gamma=0, alpha=0.5 reduces to 0.5 * ordinary log-loss (checked in tests).
    """
    s = np.where(y == 1, 1.0, -1.0)
    a_t = np.where(y == 1, alpha, 1.0 - alpha)
    q = np.clip(_sigmoid(s * margin), 1e-12, 1 - 1e-12)
    u = 1.0 - q
    logq = np.log(q)
    g = gamma
    grad = s * a_t * (g * q * u ** g * logq - u ** (g + 1))
    hess = a_t * q * u * (g * u ** g * logq - g * g * q * u ** (g - 1) * logq + (2 * g + 1) * u ** g)
    return grad, np.maximum(hess, 1e-6)


def focal_objective(gamma=2.0, alpha=0.5):
    def obj(preds, dtrain):
        return focal_grad_hess(preds, dtrain.get_label(), gamma, alpha)
    return obj


# ============================================================================ XGBoost wrapper
@dataclass
class XGBModel:
    """Thin wrapper around the native xgboost Booster so every imbalance
    variant (incl. custom focal objective) is trained/predicted the same way."""
    params: dict
    strategy: str = "none"          # none | scale_pos_weight | smote | focal
    focal_gamma: float = 2.0
    num_boost_round: int = 3000
    early_stopping_rounds: int = 150
    booster: xgb.Booster | None = None
    best_iteration: int | None = None
    feature_names: list = field(default_factory=list)
    fit_seconds: float = 0.0

    def fit(self, X_tr, y_tr, X_va, y_va):
        t0 = time.time()
        self.feature_names = list(X_tr.columns)
        params = {"objective": "binary:logistic", "eval_metric": "auc",
                  "tree_method": "hist", "seed": SEED, "nthread": -1, **self.params}
        obj = None

        if self.strategy == "scale_pos_weight":
            params["scale_pos_weight"] = float((y_tr == 0).sum() / (y_tr == 1).sum())
        elif self.strategy == "smote":
            from imblearn.over_sampling import SMOTE
            # SMOTE cannot handle NaN -> median-impute for the synthetic step only
            med = X_tr.median()
            X_tr, y_tr = SMOTE(random_state=SEED).fit_resample(X_tr.fillna(med), y_tr)
        elif self.strategy == "focal":
            params.pop("objective")
            params["base_score"] = 0.5   # margin 0 start; trees learn the offset
            obj = focal_objective(self.focal_gamma, alpha=0.5)

        dtr = xgb.DMatrix(X_tr, label=y_tr, feature_names=self.feature_names)
        dva = xgb.DMatrix(X_va, label=y_va, feature_names=self.feature_names)
        self.booster = xgb.train(
            params, dtr, num_boost_round=self.num_boost_round, obj=obj,
            evals=[(dva, "valid")], early_stopping_rounds=self.early_stopping_rounds,
            verbose_eval=False,
        )
        self.best_iteration = int(self.booster.best_iteration)
        self.fit_seconds = round(time.time() - t0, 1)
        return self

    def _dm(self, X):
        return xgb.DMatrix(X[self.feature_names], feature_names=self.feature_names)

    def margin(self, X) -> np.ndarray:
        return self.booster.predict(self._dm(X), output_margin=True,
                                    iteration_range=(0, self.best_iteration + 1))

    def predict_proba(self, X) -> np.ndarray:
        """Raw (uncalibrated) probability of default."""
        return _sigmoid(self.margin(X))

    def contributions(self, X) -> np.ndarray:
        """Exact TreeSHAP values in log-odds space (last column = bias)."""
        return self.booster.predict(self._dm(X), pred_contribs=True,
                                    iteration_range=(0, self.best_iteration + 1))


def tune_xgb(X_tr, y_tr, X_va, y_va, n_iter: int = 14, seed: int = SEED, log=print):
    """Small random search with early stopping on the validation set.
    (Validation set is only used for model selection; the out-of-time test
    set is never seen during tuning.)"""
    rng = np.random.default_rng(seed)
    space = {
        "max_depth": [3, 4, 5, 6, 7],
        "min_child_weight": [1, 5, 20, 50, 100],
        "subsample": [0.7, 0.8, 0.9],
        "colsample_bytree": [0.5, 0.7, 0.9],
        "reg_lambda": [1, 5, 10, 20],
        "gamma": [0, 0.5, 1, 2],
    }
    trials = []
    for i in range(n_iter):
        p = {k: v[rng.integers(len(v))] for k, v in space.items()}
        p = {k: (float(v) if isinstance(v, (np.floating,)) else int(v) if isinstance(v, np.integer) else v)
             for k, v in p.items()}
        p["eta"] = 0.05
        m = XGBModel(params=p).fit(X_tr, y_tr, X_va, y_va)
        auc = roc_auc_score(y_va, m.predict_proba(X_va))
        trials.append({**p, "valid_auc": round(auc, 5), "trees": m.best_iteration + 1})
        log(f"  trial {i + 1:2d}/{n_iter}  AUC={auc:.4f}  trees={m.best_iteration + 1:4d}  {p}")
    trials = pd.DataFrame(trials).sort_values("valid_auc", ascending=False)
    best = trials.iloc[0].drop(["valid_auc", "trees"]).to_dict()
    best = {k: (int(v) if k in ("max_depth", "min_child_weight") else float(v)) for k, v in best.items()}
    return best, trials


# ============================================================================ baselines
def make_baselines():
    """The other three models from the architecture slide."""
    imp = SimpleImputer(strategy="median")
    return {
        "Logistic Regression": make_pipeline(
            imp, StandardScaler(),
            LogisticRegression(max_iter=2000, class_weight="balanced", C=0.5)),
        "Decision Tree": make_pipeline(
            SimpleImputer(strategy="median"),
            DecisionTreeClassifier(max_depth=7, min_samples_leaf=200,
                                   class_weight="balanced", random_state=SEED)),
        "Random Forest": make_pipeline(
            SimpleImputer(strategy="median"),
            RandomForestClassifier(n_estimators=250, max_depth=14, min_samples_leaf=40,
                                   max_features=0.4, class_weight="balanced_subsample",
                                   n_jobs=-1, random_state=SEED)),
    }


# ============================================================================ calibration
class Calibrator:
    """Maps raw model probability -> calibrated probability of default (PD).
    Fitted on the validation set. Needed because class-weighting / SMOTE /
    focal loss distort probabilities, and the credit score must be built on
    a real PD.

    method="platt"    : logistic regression on the raw log-odds (default).
                        Smooth and strictly monotone, so every borrower keeps a
                        distinct score and the model's ranking (AUC) is unchanged.
    method="isotonic" : step function; more flexible but collapses borrowers
                        onto a few identical scores.
    """

    def __init__(self, method: str = "platt"):
        self.method = method

    def fit(self, p_raw, y):
        p_raw = np.clip(np.asarray(p_raw, dtype=float), 1e-6, 1 - 1e-6)
        if self.method == "isotonic":
            self.iso = IsotonicRegression(out_of_bounds="clip", y_min=1e-4, y_max=1 - 1e-4).fit(p_raw, y)
        else:
            z = np.log(p_raw / (1 - p_raw)).reshape(-1, 1)
            self.lr = LogisticRegression(C=1e6, max_iter=1000).fit(z, y)
        return self

    def transform(self, p_raw):
        p_raw = np.clip(np.asarray(p_raw, dtype=float), 1e-6, 1 - 1e-6)
        if self.method == "isotonic":
            return self.iso.transform(p_raw)
        z = np.log(p_raw / (1 - p_raw)).reshape(-1, 1)
        return self.lr.predict_proba(z)[:, 1]


def calibration_table(y, p, bins: int = 10) -> pd.DataFrame:
    df = pd.DataFrame({"y": np.asarray(y), "p": p})
    df["bin"] = pd.qcut(df["p"], bins, duplicates="drop")
    t = df.groupby("bin", observed=True).agg(n=("y", "size"), predicted_pd=("p", "mean"),
                                             observed_default_rate=("y", "mean"))
    return t.round(4).reset_index(drop=True)
