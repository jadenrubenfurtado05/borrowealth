"""
BorroWealth Trust Score - the dynamic layer on top of the AI Credit Score.

  * A borrower's Trust Score STARTS at their AI Credit Score (same 300-900
    scale), so a first-time borrower is judged by the model, not by zero.
  * Every repayment event on the platform then moves it:
        on-time EMI    -> small gain that shrinks near the ceiling
        early EMI      -> slightly bigger gain
        late EMI       -> penalty that grows with days past due
        default        -> large penalty, streak reset, lending frozen
        loan completed -> bonus
  * Penalties are deliberately larger than rewards (one default wipes out
    roughly two years of on-time EMIs), which is how bureau scores behave too.

INTEGER ARITHMETIC ONLY - every rule below uses +, -, *, // on ints so the
same logic can be reproduced exactly in a Solidity smart contract and the
on-chain value always equals the off-chain value.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from enum import Enum

MIN_SCORE, MAX_SCORE = 300, 900


class Event(str, Enum):
    ON_TIME = "ON_TIME"
    EARLY = "EARLY"
    LATE = "LATE"                 # requires days_late
    DEFAULT = "DEFAULT"           # 90+ days past due / written off
    LOAN_COMPLETED = "LOAN_COMPLETED"


# ---- rule parameters (integers, mirrored in the smart contract) --------------
GAIN_RATE_PER_MILLE = 25      # on-time gain = (900 - score) * 25 / 1000  (min 1)
EARLY_BONUS = 1
STREAK_EVERY = 6              # +STREAK_BONUS for every 6 consecutive on-time EMIs
STREAK_BONUS = 3
LATE_BASE_PENALTY = 8         # late penalty = 8 + days_late // 3   (max 40)
LATE_MAX_PENALTY = 40
DEFAULT_PENALTY = 120
COMPLETION_BONUS = 15
BLACKLIST_AFTER_DEFAULTS = 2


@dataclass
class TrustState:
    score: int
    ai_score_at_onboarding: int
    on_time: int = 0
    early: int = 0
    late: int = 0
    defaults: int = 0
    completed_loans: int = 0
    streak: int = 0
    blacklisted: bool = False
    history: list = field(default_factory=list)

    @classmethod
    def onboard(cls, ai_credit_score: int) -> "TrustState":
        s = max(MIN_SCORE, min(MAX_SCORE, int(ai_credit_score)))
        return cls(score=s, ai_score_at_onboarding=s)

    def to_dict(self) -> dict:
        return asdict(self)


def _clamp(x: int) -> int:
    return max(MIN_SCORE, min(MAX_SCORE, x))


def apply_event(state: TrustState, event: Event | str, days_late: int = 0) -> int:
    """Mutates `state`, returns the signed change in score."""
    event = Event(event)
    if state.blacklisted:
        state.history.append((event.value, 0, state.score))
        return 0

    before = state.score
    if event in (Event.ON_TIME, Event.EARLY):
        gain = max(1, (MAX_SCORE - state.score) * GAIN_RATE_PER_MILLE // 1000)
        if event is Event.EARLY:
            gain += EARLY_BONUS
            state.early += 1
        else:
            state.on_time += 1
        state.streak += 1
        if state.streak % STREAK_EVERY == 0:
            gain += STREAK_BONUS
        state.score = _clamp(state.score + gain)

    elif event is Event.LATE:
        penalty = min(LATE_MAX_PENALTY, LATE_BASE_PENALTY + max(0, int(days_late)) // 3)
        state.late += 1
        state.streak = 0
        state.score = _clamp(state.score - penalty)

    elif event is Event.DEFAULT:
        state.defaults += 1
        state.streak = 0
        state.score = _clamp(state.score - DEFAULT_PENALTY)
        if state.defaults >= BLACKLIST_AFTER_DEFAULTS:
            state.blacklisted = True

    elif event is Event.LOAN_COMPLETED:
        state.completed_loans += 1
        state.score = _clamp(state.score + COMPLETION_BONUS)

    delta = state.score - before
    state.history.append((event.value, delta, state.score))
    return delta


def reanchor(state: TrustState, new_ai_score: int) -> int:
    """A fresh AI assessment (e.g. at the next loan application) pulls the
    Trust Score 25% of the way toward the new AI score:
        trust = (3 * trust + ai) // 4
    so earned repayment behaviour still dominates (75%). Same rule on-chain."""
    before = state.score
    if not state.blacklisted:
        state.score = _clamp((3 * state.score + int(new_ai_score)) // 4)
    delta = state.score - before
    state.history.append(("REASSESS", delta, state.score))
    return delta


def simulate(ai_score: int, events: list) -> TrustState:
    """events: list of Event or (Event, days_late) tuples."""
    st = TrustState.onboard(ai_score)
    for e in events:
        if isinstance(e, tuple):
            apply_event(st, e[0], days_late=e[1])
        else:
            apply_event(st, e)
    return st
