"""
End-to-end training pipeline for the BorroWealth AI credit-risk engine.

Validation design (no leakage):
    Aug + Sep 2018 disbursals  -> DEVELOPMENT  (80% train / 20% validation, stratified)
    Oct 2018 disbursals        -> OUT-OF-TIME TEST, untouched until the very end
    (Nov 2018 = Kaggle test.csv, unlabeled -> scored as "simulated new applicants")

Everything that is *chosen* (hyper-parameters, imbalance strategy, calibration,
decision threshold, tier cut-offs, gate thresholds) is chosen on the validation
set. The out-of-time set only reports how the frozen model performs on
borrowers from a later month - the honest estimate of real-world performance.
"""
from __future__ import annotations

import json
import os
import time
from datetime import datetime, timezone

import joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.metrics import roc_auc_score, roc_curve
from sklearn.model_selection import train_test_split

from . import explain, scoring, trust
from .features import FEATURE_LABELS, FEATURES, TARGET, build_features, load_lt
from .modeling import (SEED, Calibrator, XGBModel, best_f1_threshold, calibration_table,
                       evaluate, make_baselines, tune_xgb)

# palette (validated categorical order) + recessive ink
C = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4"]
INK, INK2, GRID = "#0b0b0b", "#52514e", "#e4e3df"
plt.rcParams.update({
    "figure.dpi": 130, "axes.spines.top": False, "axes.spines.right": False,
    "axes.edgecolor": INK2, "axes.labelcolor": INK, "xtick.color": INK2, "ytick.color": INK2,
    "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.8, "axes.axisbelow": True,
    "font.size": 10, "axes.titlesize": 12, "axes.titleweight": "bold", "legend.frameon": False,
})


def _save(fig, path):
    fig.tight_layout()
    fig.savefig(path, bbox_inches="tight", facecolor="white")
    plt.close(fig)


# =============================================================================== main
def train_all(data_path: str = "data/train.csv", out_dir: str = "artifacts",
              n_tune: int = 14, log=print) -> dict:
    t_start = time.time()
    os.makedirs(f"{out_dir}/plots", exist_ok=True)
    R: dict = {}

    # ------------------------------------------------------------------ data
    log("[1/9] Loading data and building leak-free features")
    raw = load_lt(data_path)
    X_all = build_features(raw)
    y_all = raw[TARGET].astype(int)
    month = raw["_disbursal_date"].dt.month

    dev, oot = month.isin([8, 9]), month.eq(10)
    X_dev, y_dev = X_all[dev], y_all[dev]
    X_oot, y_oot = X_all[oot].reset_index(drop=True), y_all[oot].reset_index(drop=True)
    X_tr, X_va, y_tr, y_va = train_test_split(X_dev, y_dev, test_size=0.2, stratify=y_dev,
                                              random_state=SEED)
    R["data"] = {
        "rows_total": int(len(raw)), "features": len(FEATURES),
        "train_rows": int(len(X_tr)), "valid_rows": int(len(X_va)), "oot_rows": int(len(X_oot)),
        "default_rate_train": round(float(y_tr.mean()), 4),
        "default_rate_valid": round(float(y_va.mean()), 4),
        "default_rate_oot": round(float(y_oot.mean()), 4),
        "share_without_bureau_score": round(float((X_all["has_bureau_score"] == 0).mean()), 4),
    }
    log(f"      {R['data']}")

    # ------------------------------------------------------------------ bureau-only baseline
    bureau_auc = {
        "all_borrowers": round(roc_auc_score(y_oot, -X_oot["bureau_score"]), 4),
        "scored_borrowers_only": round(roc_auc_score(
            y_oot[X_oot["has_bureau_score"] == 1], -X_oot.loc[X_oot["has_bureau_score"] == 1, "bureau_score"]), 4),
    }
    R["bureau_score_only_auc_oot"] = bureau_auc

    # ------------------------------------------------------------------ baselines
    log("[2/9] Training baseline models (LR, Decision Tree, Random Forest)")
    comp_rows, roc_data = [], {}
    for name, mdl in make_baselines().items():
        t0 = time.time()
        mdl.fit(X_tr, y_tr)
        p_va, p_oot = mdl.predict_proba(X_va)[:, 1], mdl.predict_proba(X_oot)[:, 1]
        thr = best_f1_threshold(y_va, p_va)
        comp_rows.append({"model": name, "fit_s": round(time.time() - t0, 1),
                          **{f"valid_{k}": v for k, v in evaluate(y_va, p_va, thr).items()
                             if k in ("roc_auc",)},
                          **{f"oot_{k}": v for k, v in evaluate(y_oot, p_oot, thr).items()}})
        roc_data[name] = p_oot
        log(f"      {name:20s} valid AUC {comp_rows[-1]['valid_roc_auc']:.4f} | OOT AUC {comp_rows[-1]['oot_roc_auc']:.4f}")

    # ------------------------------------------------------------------ tune XGBoost
    log(f"[3/9] Tuning XGBoost ({n_tune} random-search trials, early stopping on validation)")
    best_params, trials = tune_xgb(X_tr, y_tr, X_va, y_va, n_iter=n_tune, log=log)
    trials.to_csv(f"{out_dir}/xgb_tuning_trials.csv", index=False)
    R["xgb_best_params"] = best_params
    log(f"      best params: {best_params}")

    # ------------------------------------------------------------------ imbalance strategies
    log("[4/9] Comparing class-imbalance strategies for XGBoost")
    imb_rows, models = [], {}
    for strat in ["none", "scale_pos_weight", "smote", "focal"]:
        params = dict(best_params)
        if strat == "focal":
            params["min_child_weight"] = max(1, params["min_child_weight"] // 10)  # focal hessians are smaller
        m = XGBModel(params=params, strategy=strat).fit(X_tr, y_tr, X_va, y_va)
        p_va, p_oot = m.predict_proba(X_va), m.predict_proba(X_oot)
        thr = best_f1_threshold(y_va, p_va)
        ev_va, ev_oot = evaluate(y_va, p_va, thr), evaluate(y_oot, p_oot, thr)
        imb_rows.append({"strategy": strat, "trees": m.best_iteration + 1, "fit_s": m.fit_seconds,
                         "valid_roc_auc": ev_va["roc_auc"], "valid_brier_raw": ev_va["brier"],
                         **{f"oot_{k}": v for k, v in ev_oot.items()}})
        models[strat] = m
        log(f"      {strat:17s} valid AUC {ev_va['roc_auc']:.4f} | OOT AUC {ev_oot['roc_auc']:.4f} "
            f"| OOT F1 {ev_oot['f1']:.4f} | raw Brier {ev_va['brier']:.4f}")
    imb = pd.DataFrame(imb_rows)
    imb.to_csv(f"{out_dir}/imbalance_comparison.csv", index=False)

    # pick on VALIDATION AUC; within 0.001 prefer the simplest (no resampling)
    best_auc = imb["valid_roc_auc"].max()
    order = ["none", "scale_pos_weight", "focal", "smote"]
    chosen = next(s for s in order if imb.set_index("strategy").loc[s, "valid_roc_auc"] >= best_auc - 0.001)
    final = models[chosen]
    R["chosen_imbalance_strategy"] = chosen
    log(f"      -> chosen strategy: {chosen}")

    # ------------------------------------------------------------------ calibration + threshold
    log("[5/9] Calibrating PD (Platt scaling, fitted on validation) and choosing threshold")
    cal = Calibrator("platt").fit(final.predict_proba(X_va), y_va)
    pd_va = cal.transform(final.predict_proba(X_va))
    pd_oot = cal.transform(final.predict_proba(X_oot))
    thr = best_f1_threshold(y_va, pd_va)
    R["final_valid"] = evaluate(y_va, pd_va, thr)
    R["final_oot"] = evaluate(y_oot, pd_oot, thr)
    calib = calibration_table(y_oot, pd_oot)
    calib.to_csv(f"{out_dir}/calibration_oot.csv", index=False)
    log(f"      OOT: {R['final_oot']}")

    comp_rows.append({"model": f"XGBoost (tuned, {chosen})", "fit_s": final.fit_seconds,
                      "valid_roc_auc": R["final_valid"]["roc_auc"],
                      **{f"oot_{k}": v for k, v in R["final_oot"].items()}})
    comp = pd.DataFrame(comp_rows)
    comp.to_csv(f"{out_dir}/model_comparison.csv", index=False)
    roc_data[f"XGBoost ({chosen})"] = pd_oot

    # ------------------------------------------------------------------ CV stability
    log("[6/9] 5-fold stratified CV on the development period (stability check)")
    p = {"objective": "binary:logistic", "eval_metric": "auc", "tree_method": "hist",
         "seed": SEED, **best_params}
    cv = xgb.cv(p, xgb.DMatrix(X_dev, label=y_dev), num_boost_round=final.best_iteration + 1,
                nfold=5, stratified=True, seed=SEED, verbose_eval=False)
    R["cv_auc_mean"] = round(float(cv["test-auc-mean"].iloc[-1]), 4)
    R["cv_auc_std"] = round(float(cv["test-auc-std"].iloc[-1]), 4)
    log(f"      CV AUC = {R['cv_auc_mean']} +/- {R['cv_auc_std']}")

    # ------------------------------------------------------------------ segments
    seg = {}
    for name, mask in [("no_bureau_score", X_oot["has_bureau_score"] == 0),
                       ("has_bureau_score", X_oot["has_bureau_score"] == 1)]:
        seg[name] = {"n": int(mask.sum()), "default_rate": round(float(y_oot[mask].mean()), 4),
                     "model_auc": round(roc_auc_score(y_oot[mask], pd_oot[mask]), 4)}
    seg["has_bureau_score"]["bureau_score_only_auc"] = bureau_auc["scored_borrowers_only"]
    R["segments_oot"] = seg

    # ------------------------------------------------------------------ scores & tiers
    log("[7/9] Credit scores, risk tiers and tier validation")
    sc_oot = scoring.pd_to_score(pd_oot)
    tiers_oot = scoring.tier_names(sc_oot)
    tt = (pd.DataFrame({"tier": tiers_oot, "y": y_oot, "pd": pd_oot, "score": sc_oot})
          .groupby("tier").agg(borrowers=("y", "size"), observed_default_rate=("y", "mean"),
                               mean_predicted_pd=("pd", "mean"), min_score=("score", "min"),
                               max_score=("score", "max")))
    tt["share_of_borrowers"] = tt["borrowers"] / tt["borrowers"].sum()
    tmeta = {t.name: t for t in scoring.TIERS}
    tt["category"] = [tmeta[i].category for i in tt.index]
    tt["decision"] = [tmeta[i].decision for i in tt.index]
    tt["apr"] = [tmeta[i].annual_rate for i in tt.index]
    tt = tt.round(4)
    tt.to_csv(f"{out_dir}/tier_table_oot.csv")
    R["tier_default_rates_monotonic"] = bool(tt["observed_default_rate"].is_monotonic_increasing)
    log(tt.to_string())

    # ------------------------------------------------------------------ fidelity gate
    log("[8/9] Explanation-fidelity gate on 3,000 out-of-time applicants")
    bg = X_tr.sample(500, random_state=SEED)
    sample = X_oot.sample(3000, random_state=SEED)
    fid = explain.fidelity_checks(final, sample, bg)
    fid.describe().to_csv(f"{out_dir}/fidelity_summary.csv")
    R["fidelity_gate_oot"] = {
        "applicants_checked": int(len(fid)),
        "additivity_pass_rate": round(float(fid["additivity_pass"].mean()), 4),
        "deletion_pass_rate": round(float(fid["deletion_pass"].mean()), 4),
        "stability_pass_rate": round(float(fid["stability_pass"].mean()), 4),
        "gate_pass_rate": round(float(fid["gate_pass"].mean()), 4),
        "median_fidelity_ratio": round(float(np.nanmedian(fid["fidelity_ratio"])), 3),
        "median_stability_jaccard": round(float(fid["stability_jaccard"].median()), 3),
    }
    log(f"      {R['fidelity_gate_oot']}")

    # ------------------------------------------------------------------ save model
    log("[9/9] Saving model, metrics and plots")
    version = "bw-credit-" + datetime.now(timezone.utc).strftime("%Y%m%d-%H%M")
    bundle = {"model": final, "calibrator": cal, "threshold": thr, "features": FEATURES,
              "background": bg, "model_version": version, "strategy": chosen,
              "params": best_params, "gate": explain.GATE}
    joblib.dump(bundle, f"{out_dir}/credit_engine.joblib")
    final.booster.save_model(f"{out_dir}/xgb_booster.json")
    R["model_version"] = version

    _plots(out_dir, y_oot, roc_data, X_oot, bureau_auc, calib, tt, sc_oot, final, sample)
    R["runtime_minutes"] = round((time.time() - t_start) / 60, 1)
    with open(f"{out_dir}/metrics.json", "w") as f:
        json.dump(R, f, indent=2, default=str)
    log(f"Done in {R['runtime_minutes']} min. Artifacts in ./{out_dir}")
    R["tables"] = {"model_comparison": comp, "imbalance": imb, "tiers": tt, "calibration": calib,
                   "tuning": trials, "fidelity": fid}
    return R


# =============================================================================== plots
def _plots(out_dir, y_oot, roc_data, X_oot, bureau_auc, calib, tt, sc_oot, final, sample):
    P = f"{out_dir}/plots"

    # ROC - one axis, bureau score as dashed reference
    fig, ax = plt.subplots(figsize=(6.2, 5.2))
    for i, (name, p) in enumerate(roc_data.items()):
        fpr, tpr, _ = roc_curve(y_oot, p)
        ax.plot(fpr, tpr, lw=2, color=C[i % len(C)], label=f"{name}  AUC {roc_auc_score(y_oot, p):.3f}")
    fpr, tpr, _ = roc_curve(y_oot, -X_oot["bureau_score"])
    ax.plot(fpr, tpr, lw=1.5, ls="--", color=INK2,
            label=f"Bureau score only  AUC {bureau_auc['all_borrowers']:.3f}\n(55% have no score)")
    ax.plot([0, 1], [0, 1], lw=1, color=GRID)
    ax.set(xlabel="False positive rate", ylabel="True positive rate",
           title="ROC - out-of-time test (Oct 2018)")
    ax.legend(loc="lower right", fontsize=8.5)
    _save(fig, f"{P}/roc_oot.png")

    # Calibration
    fig, ax = plt.subplots(figsize=(5.2, 5))
    lim = max(calib["predicted_pd"].max(), calib["observed_default_rate"].max()) * 1.1
    ax.plot([0, lim], [0, lim], color=GRID, lw=1.2)
    ax.plot(calib["predicted_pd"], calib["observed_default_rate"], "-o", color=C[0], lw=2, ms=6)
    ax.set(xlim=(0, lim), ylim=(0, lim), xlabel="Predicted PD (decile mean)",
           ylabel="Observed default rate", title="Calibration - out-of-time test")
    _save(fig, f"{P}/calibration_oot.png")

    # Tier default rates (ordinal magnitude -> one hue)
    fig, ax = plt.subplots(figsize=(6.2, 4.2))
    bars = ax.bar(tt.index, tt["observed_default_rate"] * 100, color=C[0], width=0.6)
    for b, (_, r) in zip(bars, tt.iterrows()):
        ax.text(b.get_x() + b.get_width() / 2, b.get_height() + 0.6,
                f"{r['observed_default_rate'] * 100:.1f}%\n{r['share_of_borrowers'] * 100:.0f}% of borrowers",
                ha="center", va="bottom", fontsize=8, color=INK)
    ax.set(xlabel="Risk tier (A = safest)", ylabel="Observed default rate (%)",
           title="Default rate by risk tier - out-of-time test")
    ax.set_ylim(0, tt["observed_default_rate"].max() * 100 * 1.35)
    _save(fig, f"{P}/tier_default_rates.png")

    # Score distribution by outcome
    fig, ax = plt.subplots(figsize=(6.4, 4.2))
    bins = np.arange(sc_oot.min() // 10 * 10, sc_oot.max() + 10, 10)
    ax.hist(sc_oot[y_oot == 0], bins=bins, density=True, histtype="step", lw=2, color=C[0], label="Repaid")
    ax.hist(sc_oot[y_oot == 1], bins=bins, density=True, histtype="step", lw=2, color=C[1], label="Defaulted")
    ax.set(xlabel="AI Credit Score (300-900)", ylabel="Density", title="AI Credit Score by outcome")
    ax.legend()
    _save(fig, f"{P}/score_distribution.png")

    # SHAP beeswarm + one waterfall (shap library only used for plotting)
    try:
        import shap
        contrib = final.contributions(sample.iloc[:2000])
        exp = shap.Explanation(values=contrib[:, :-1], base_values=contrib[:, -1],
                               data=sample.iloc[:2000].to_numpy(),
                               feature_names=[FEATURE_LABELS[f] for f in final.feature_names])
        plt.figure()
        shap.plots.beeswarm(exp, max_display=15, show=False)
        plt.title("SHAP - what drives predicted default risk", fontsize=12, fontweight="bold")
        _save(plt.gcf(), f"{P}/shap_summary.png")
        plt.figure()
        i = int(np.argmax(contrib[:, :-1].sum(1)))   # a high-risk applicant
        shap.plots.waterfall(exp[i], max_display=10, show=False)
        plt.title("One applicant's explanation (log-odds)", fontsize=12, fontweight="bold")
        _save(plt.gcf(), f"{P}/shap_waterfall_example.png")
    except Exception as e:                                   # plotting is optional
        print("SHAP plot skipped:", e)

    # Trust Score journeys
    E = trust.Event
    journeys = {
        "Always on time (2 loans)": [E.ON_TIME] * 12 + [E.LOAN_COMPLETED] + [E.ON_TIME] * 12 + [E.LOAN_COMPLETED],
        "Occasionally late": ([E.ON_TIME] * 3 + [(E.LATE, 12)]) * 6 + [E.LOAN_COMPLETED],
        "Defaults at EMI 8": [E.ON_TIME] * 7 + [(E.LATE, 30), (E.LATE, 60), E.DEFAULT],
    }
    fig, ax = plt.subplots(figsize=(6.8, 4.2))
    for i, (name, ev) in enumerate(journeys.items()):
        st = trust.simulate(640, ev)
        ys = [640] + [h[2] for h in st.history]
        ax.plot(range(len(ys)), ys, lw=2, color=C[i], label=name)
        ax.annotate(f"{ys[-1]}", (len(ys) - 1, ys[-1]), xytext=(4, 0), textcoords="offset points",
                    va="center", fontsize=8.5, color=INK)
    ax.set(xlabel="Repayment events on BorroWealth", ylabel="Trust Score",
           title="Trust Score journeys (all start at AI score 640)")
    ax.legend(fontsize=8.5, loc="lower left")
    _save(fig, f"{P}/trust_score_journeys.png")
