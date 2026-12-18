"""Run with:  python -m pytest -q tests"""
import numpy as np
import pandas as pd
import pytest

from borrowealth_ai import scoring, trust
from borrowealth_ai.features import FEATURES, build_features
from borrowealth_ai.modeling import _sigmoid, focal_grad_hess

SAMPLE = "data/train.csv"


@pytest.fixture(scope="module")
def raw():
    return pd.read_csv(SAMPLE, nrows=5000)


def test_features_do_not_depend_on_target(raw):
    """The bug in both reference notebooks: changing the label changed a feature."""
    a = build_features(raw)
    flipped = raw.assign(loan_default=1 - raw["loan_default"])
    b = build_features(flipped)
    c = build_features(raw.drop(columns="loan_default"))
    pd.testing.assert_frame_equal(a, b)
    pd.testing.assert_frame_equal(a, c)


def test_feature_frame_shape(raw):
    X = build_features(raw)
    assert list(X.columns) == FEATURES
    assert X["age"].between(18, 80).all()


def test_features_are_row_independent(raw):
    """Scoring one applicant alone must equal scoring them inside a batch."""
    X_batch = build_features(raw.head(50))
    X_one = build_features(raw.iloc[[17]])
    pd.testing.assert_frame_equal(X_batch.iloc[[17]], X_one)


@pytest.mark.parametrize("gamma", [0.0, 1.0, 2.0])
@pytest.mark.parametrize("y", [0, 1])
def test_focal_gradient_matches_finite_difference(gamma, y):
    def loss(z):
        s = 1.0 if y == 1 else -1.0
        q = _sigmoid(s * z)
        return -0.5 * (1 - q) ** gamma * np.log(q)
    z = np.linspace(-4, 4, 41)
    g, _ = focal_grad_hess(z, np.full_like(z, y), gamma)
    eps = 1e-5
    num = (loss(z + eps) - loss(z - eps)) / (2 * eps)
    assert np.allclose(g, num, atol=1e-6)


def test_score_is_monotonic_and_bounded():
    pds = np.linspace(0.001, 0.999, 500)
    s = scoring.pd_to_score(pds)
    assert (np.diff(s) <= 0).all()
    assert s.min() >= 300 and s.max() <= 900
    assert scoring.pd_to_score(0.2) == 650          # anchor: 4:1 odds -> 650
    assert abs(scoring.score_to_pd(650) - 0.2) < 1e-3


def test_tiers_and_limits():
    assert scoring.assign_tier(750).name == "A"
    assert scoring.assign_tier(599).decision == "REJECT"
    a = scoring.assign_tier(720)
    assert scoring.loan_limit(a, completed_loans=0) == a.base_limit_inr // 2
    assert scoring.loan_limit(a, completed_loans=10) == 2 * a.base_limit_inr
    assert scoring.loan_limit(a, defaults=1) == 0


def test_trust_score_rules():
    st = trust.TrustState.onboard(640)
    assert trust.apply_event(st, "ON_TIME") == (900 - 640) * 25 // 1000
    before = st.score
    trust.apply_event(st, "LATE", days_late=30)
    assert st.score == before - (8 + 10) and st.streak == 0
    trust.apply_event(st, "DEFAULT")
    trust.apply_event(st, "DEFAULT")
    assert st.blacklisted
    assert trust.apply_event(st, "ON_TIME") == 0     # frozen once blacklisted


def test_trust_score_is_integer_and_bounded():
    st = trust.simulate(895, [trust.Event.EARLY] * 50)
    assert isinstance(st.score, int) and st.score <= 900
    st = trust.simulate(320, [trust.Event.DEFAULT])
    assert st.score == 300
