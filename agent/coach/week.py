"""Builds a training week from the setup answers, and applies the few choices an agent or the user may make.

Code decides the sessions, the slots, the sets, the reps and which exercises are allowed. A model only picks among them,
and every pick, set count or trim goes through here, so no choice can produce a plan the rules would not.

NOT REVIEWED BY A TRAINER (see pool.py)."""
from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Any, Literal

from .planchange import DAY_NAMES, rep_target
from .pool import POOL, SLOTS, PoolExercise

COMPOUND = {"squat", "hinge", "lunge", "h_push", "incline_push", "v_push", "h_pull", "v_pull"}
LOWER_BODY = {"squat", "hinge", "lunge", "knee_flexion", "glute", "calf"}
COUNTS = {30: 4, 45: 5, 60: 6, 75: 7}
MIN_EXERCISES = 3
SETS_MIN, SETS_MAX = 2, 5
CARDIO_MINUTES = 20

TYPES = {
    "full_a": ("squat", "h_push", "h_pull", "hinge", "v_push", "core", "side_delt"),
    "full_b": ("hinge", "v_pull", "incline_push", "lunge", "side_delt", "core", "biceps"),
    "full_c": ("lunge", "h_push", "h_pull", "glute", "v_pull", "core", "triceps"),
    "upper_a": ("h_push", "h_pull", "v_push", "v_pull", "side_delt", "biceps", "triceps"),
    "upper_b": ("incline_push", "v_pull", "h_pull", "v_push", "rear_delt", "triceps", "biceps"),
    "lower_a": ("squat", "hinge", "lunge", "knee_flexion", "calf", "core", "glute"),
    "lower_b": ("hinge", "squat", "glute", "lunge", "knee_flexion", "calf", "core"),
    "push": ("h_push", "v_push", "incline_push", "side_delt", "triceps", "core", "triceps"),
    "pull": ("v_pull", "h_pull", "rear_delt", "biceps", "h_pull", "core", "biceps"),
}
WEEKS = {
    2: (("Full body A", "full_a"), ("Full body B", "full_b")),
    3: (("Full body A", "full_a"), ("Full body B", "full_b"), ("Full body C", "full_c")),
    4: (("Upper A", "upper_a"), ("Lower A", "lower_a"), ("Upper B", "upper_b"), ("Lower B", "lower_b")),
    5: (("Upper", "upper_a"), ("Lower", "lower_a"), ("Push", "push"), ("Pull", "pull"), ("Legs", "lower_b")),
    6: (("Push A", "push"), ("Pull A", "pull"), ("Legs A", "lower_a"), ("Push B", "push"), ("Pull B", "pull"), ("Legs B", "lower_b")),
}
# the slots a chosen look gets extra work on; "strong" means the first two lifts instead
LOOK_SLOTS = {"vtaper": {"side_delt", "v_pull", "incline_push"}, "hourglass": {"glute", "side_delt", "h_pull"}, "athletic": {"core"}}
BY_NAME = {p.name: p for p in POOL}


@dataclass(frozen=True)
class Slot:
    id: str  # "<weekday>.<position in the session type>"
    slot: str
    sets: int
    rep_min: int
    rep_max: int
    rep_target: str
    candidates: tuple[PoolExercise, ...]
    pick: str
    heavy: bool = False  # a main lift trained in the 5 to 8 range


@dataclass(frozen=True)
class Day:
    day: int  # 1 = Monday
    name: str
    slots: tuple[Slot, ...]


@dataclass(frozen=True)
class Week:
    days: tuple[Day, ...]
    dropped: tuple[str, ...]  # "Mon: vertical pull" for each slot nothing fitted


class NoPlan(Exception):
    """The message says what is limiting the week, in plain words."""


def _reps(slot: str, name: str, heavy: bool) -> tuple[int, int, str]:
    ex = BY_NAME[name]
    if slot == "cardio":
        return CARDIO_MINUTES, CARDIO_MINUTES, f"{CARDIO_MINUTES} min"
    if ex.timed:
        return 30, 45, "30–45 sec / side" if ex.per_side else "30–45 sec"
    lo, hi = (5, 8) if heavy else (8, 12) if slot in COMPOUND else (10, 15)
    return lo, hi, rep_target(lo, hi, ex.per_side)


def _picked(s: Slot, name: str) -> Slot:
    lo, hi, target = _reps(s.slot, name, s.heavy)
    return replace(s, pick=name, rep_min=lo, rep_max=hi, rep_target=target)


def _allowed(answers: dict[str, Any], available: set[str]) -> dict[str, tuple[PoolExercise, ...]]:
    have = set(answers.get("equipment") or [])
    sore = set(answers.get("injuries") or [])
    seasoned = answers.get("experience") == "experienced"
    ok = [
        p for p in POOL
        if p.name in available and ("gym" in have or set(p.needs) <= have) and not set(p.loads) & sore and (p.level == "any" or seasoned)
    ]
    return {slot: tuple(p for p in ok if p.slot == slot) for slot in SLOTS}


def _free(candidates: tuple[PoolExercise, ...], used: set[str]) -> str | None:
    return next((c.name for c in candidates if c.name not in used), None)


def _day(day: int, name: str, kinds: tuple[str, ...], answers: dict[str, Any], allowed: dict, count: int) -> tuple[Day, list[str]]:
    look = answers.get("look")
    wanted = LOOK_SLOTS.get(look, set())
    chosen: list[tuple[int, str, str]] = []  # (position in the type, slot, exercise)
    used: set[str] = set()
    dropped: list[str] = []
    rest = list(enumerate(kinds))
    while rest and len(chosen) < count:
        i, kind = rest.pop(0)
        pick = _free(allowed[kind], used)
        if pick is None:
            dropped.append(f"{DAY_NAMES[day - 1][:3]}: {SLOTS[kind]}")
            continue
        used.add(pick)
        chosen.append((i, kind, pick))
    # a look slot that fell past the length cut takes the place of a later slot that is not one
    for i, kind in rest:
        if kind not in wanted:
            continue
        spare = next((n for n in range(len(chosen) - 1, 1, -1) if chosen[n][1] not in wanted), None)
        if spare is None:
            break
        pick = _free(allowed[kind], used - {chosen[spare][2]})
        if pick is None:
            continue
        used = used - {chosen[spare][2]} | {pick}
        chosen[spare] = (i, kind, pick)
    # athletic: cardio finishes every session, in place of the last slot that is not core work
    if look == "athletic" and chosen and (cardio := _free(allowed["cardio"], used)):
        last = next((n for n in range(len(chosen) - 1, -1, -1) if chosen[n][1] != "core"), len(chosen) - 1)
        del chosen[last]
        chosen.append((len(kinds), "cardio", cardio))

    experience = answers.get("experience")
    lifting_heavy = (answers.get("goal") == "strength" or look == "strong") and experience != "new"
    slots = []
    for n, (i, kind, pick) in enumerate(chosen):
        main = n < 2
        sets = {"new": 3 if main else 2, "experienced": 4 if main else 3}.get(experience, 3)
        if kind in wanted or (look == "strong" and main):
            sets = min(sets + 1, SETS_MAX)
        if kind == "cardio":
            sets = 1
        blank = Slot(f"{day}.{i}", kind, sets, 0, 0, "", allowed[kind], pick, heavy=lifting_heavy and main and kind in COMPOUND)
        slots.append(_picked(blank, pick))
    return Day(day, name, tuple(slots)), dropped


def build_week(answers: dict[str, Any], available: set[str]) -> Week:
    """answers: the saved setup answers; available: pool names that exist in the library. Raises NoPlan."""
    days = sorted(set(answers.get("days") or []))
    count = COUNTS.get(answers.get("session_minutes"))
    if len(days) not in WEEKS or count is None or any(d not in range(1, 8) for d in days):
        raise NoPlan("I need two to six training days and a session length.")
    allowed = _allowed(answers, available)
    built, dropped = [], []
    for day, (name, kind) in zip(days, WEEKS[len(days)]):
        session, missing = _day(day, name, TYPES[kind], answers, allowed, count)
        if len(session.slots) < MIN_EXERCISES:
            have = len(session.slots)
            raise NoPlan(f"{name} would have only {have} exercise{'' if have == 1 else 's'} with your equipment and sore areas.")
        built.append(session)
        dropped += missing
    return Week(tuple(built), tuple(dropped))


def _map(week: Week, change) -> Week:
    return replace(week, days=tuple(replace(d, slots=tuple(change(s) for s in d.slots)) for d in week.days))


def apply_picks(week: Week, picks: dict[str, str]) -> Week:
    """Takes each pick that is allowed for its slot, in order. A session never ends up with one exercise twice."""

    def pick_day(d: Day) -> Day:
        used: set[str] = set()
        slots = []
        for s in d.slots:
            names = {c.name for c in s.candidates}
            asked = picks.get(s.id)
            order = [asked if asked in names else None, s.pick, _free(s.candidates, used)]
            name = next((n for n in order if n and n not in used), None)
            if name is None:  # nothing left for this slot: keep the whole session as it was
                return d
            used.add(name)
            slots.append(_picked(s, name))
        return replace(d, slots=tuple(slots))

    return replace(week, days=tuple(pick_day(d) for d in week.days))


def apply_sets(week: Week, sets: dict[str, int]) -> Week:
    def change(s: Slot) -> Slot:
        n = sets.get(s.id)
        return replace(s, sets=n) if s.slot != "cardio" and type(n) is int and SETS_MIN <= n <= SETS_MAX else s

    return _map(week, change)


def trim(week: Week, request: Literal["none", "trim_lower", "trim_all"]) -> Week:
    """One set fewer, on lower-body work or everywhere, never going below two."""

    def change(s: Slot) -> Slot:
        hit = request == "trim_all" or (request == "trim_lower" and s.slot in LOWER_BODY)
        return replace(s, sets=s.sets - 1) if hit and s.sets > SETS_MIN else s

    return _map(week, change)
