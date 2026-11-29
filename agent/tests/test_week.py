"""The huddle's week rules: which sessions, which exercises are allowed, sets, reps, and that no choice can break them."""
import re
from pathlib import Path

import pytest

from coach.intake import EQUIPMENT, INJURIES
from coach.pool import POOL, SLOTS
from coach.week import LOWER_BODY, NoPlan, apply_picks, apply_sets, build_week, trim

MIGRATIONS = Path(__file__).resolve().parents[2] / "supabase" / "migrations"
BASE = {"days": [1, 2, 4, 5], "session_minutes": 45, "experience": "some", "goal": "muscle", "equipment": ["gym"], "injuries": ["none"]}
ALL = {p.name for p in POOL}
BY_NAME = {p.name: p for p in POOL}


def library_names() -> set[str]:
    curated = (MIGRATIONS / "0002_seed_default_program.sql").read_text()
    names = set(re.findall(r"\(null, '((?:[^']|'')+)',", curated[: curated.index("on conflict")]))
    for f in MIGRATIONS.glob("00*_wger_exercises_*.sql"):
        names |= set(re.findall(r"\('[0-9a-f-]{36}', '((?:[^']|'')+)',", f.read_text()))
    return {n.replace("''", "'") for n in names}


def week(**changes):
    return build_week({**BASE, **changes}, ALL)


def sets_of(day):
    return [s.sets for s in day.slots]


def test_every_pool_entry_is_valid_and_in_the_library():
    names = library_names()
    assert [p.name for p in POOL if p.name not in names] == []
    assert [p.name for p in POOL if p.slot not in SLOTS or set(p.needs) - set(EQUIPMENT) or set(p.loads) - set(INJURIES) or p.level not in ("any", "experienced")] == []
    assert len(POOL) >= 60 and len(ALL) == len(POOL)


def test_four_days():
    w = week()
    assert [(d.day, d.name) for d in w.days] == [(1, "Upper A"), (2, "Lower A"), (4, "Upper B"), (5, "Lower B")]
    assert all(len(d.slots) == 5 for d in w.days)
    assert [s.id for s in w.days[0].slots] == ["1.0", "1.1", "1.2", "1.3", "1.4"]
    assert [s.slot for s in w.days[0].slots] == ["h_push", "h_pull", "v_push", "v_pull", "side_delt"]


def check_shape(w, count):
    names = [d.name for d in w.days]
    assert len(set(names)) == len(names)
    for d in w.days:
        assert 3 <= len(d.slots) <= count
        picks = [s.pick for s in d.slots]
        assert len(set(picks)) == len(picks)
        assert all(s.pick in {c.name for c in s.candidates} for s in d.slots)


@pytest.mark.parametrize("days", [[1, 4], [1, 3, 5], [1, 2, 4, 5], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6]])
@pytest.mark.parametrize("minutes,count", [(30, 4), (45, 5), (60, 6), (75, 7)])
@pytest.mark.parametrize("equipment", [["gym"], ["dumbbells"], ["bodyweight"]])
def test_every_combination_builds(days, minutes, count, equipment):
    try:
        w = week(days=days, session_minutes=minutes, equipment=equipment, experience="new")
    except NoPlan:
        assert equipment == ["bodyweight"] and len(days) >= 4  # not enough pulling work without equipment
        return
    assert len(w.days) == len(days)
    check_shape(w, count)


def test_filters():
    sore = week(injuries=["knee"])
    assert all("knee" not in c.loads for d in sore.days for s in d.slots for c in s.candidates)
    fresh = week(experience="new")
    assert all(c.level == "any" for d in fresh.days for s in d.slots for c in s.candidates)
    bare = week(days=[1, 4], equipment=["bodyweight"])
    assert all(c.needs == () for d in bare.days for s in d.slots for c in s.candidates)
    assert any("vertical pull" in item for item in bare.dropped)  # and the next slot took its place
    # full body A fills its five slots from further down the list; B has little without pulling gear
    assert [len(d.slots) for d in bare.days] == [5, 3]


def test_sets_and_reps():
    assert sets_of(week(experience="new").days[0]) == [3, 3, 2, 2, 2]
    assert sets_of(week(experience="some").days[0]) == [3, 3, 3, 3, 3]
    assert sets_of(week(experience="experienced").days[0]) == [4, 4, 3, 3, 3]
    heavy = week(experience="experienced", goal="strength").days[0].slots
    assert [s.rep_target for s in heavy[:2]] == ["5–8", "5–8"] and heavy[2].rep_target.startswith("8–12")
    assert week(experience="new", goal="strength").days[0].slots[0].rep_target.startswith("8–12")
    assert week().days[0].slots[4].rep_target.startswith("10–15")  # side delts are isolation work


def test_look():
    short = week(look="vtaper", session_minutes=30)
    plain = week(session_minutes=30)
    for day, before in zip(short.days, plain.days):
        if day.name.startswith("Upper"):
            chosen = [s for s in day.slots if s.slot in ("side_delt", "v_pull", "incline_push")]
            assert chosen and all(s.sets == 4 for s in chosen)
            assert [s.slot for s in day.slots[:2]] == [s.slot for s in before.slots[:2]]
    athletic = week(look="athletic")
    for day in athletic.days:
        last = day.slots[-1]
        assert (last.slot, last.sets, last.rep_target) == ("cardio", 1, "20 min")


def test_picks_are_checked():
    w = week()
    first, second = w.days[0].slots[0], w.days[0].slots[1]
    other = first.candidates[1].name
    assert apply_picks(w, {first.id: other}).days[0].slots[0].pick == other
    assert apply_picks(w, {first.id: "Underwater press", "9.9": other}) == w
    # asking for the same exercise twice in a session leaves the second slot on a different one
    twice = week(session_minutes=75).days[0]
    biceps = [s for s in week(session_minutes=75, days=[1, 2, 3, 4, 5, 6]).days[1].slots if s.slot == "biceps"]
    pull = week(session_minutes=75, days=[1, 2, 3, 4, 5, 6])
    name = biceps[0].pick
    again = apply_picks(pull, {biceps[0].id: name, biceps[1].id: name})
    picks = [s.pick for s in again.days[1].slots]
    assert len(set(picks)) == len(picks) and twice.slots and second.pick


def test_reps_follow_the_picked_exercise():
    w = week(session_minutes=60)
    core = next(s for d in w.days for s in d.slots if s.slot == "core")
    timed = next(c for c in core.candidates if c.timed)
    counted = next(c for c in core.candidates if not c.timed)
    pick = lambda c: next(s for d in apply_picks(w, {core.id: c.name}).days for s in d.slots if s.id == core.id)
    assert pick(timed).rep_target.startswith("30–45 sec") and pick(counted).rep_target.startswith("10–15")
    assert (pick(timed).rep_min, pick(timed).rep_max) == (30, 45)


def test_trim_and_sets():
    w = week(experience="new")
    lower = trim(week(experience="some"), "trim_lower")
    for d in lower.days:
        for s in d.slots:
            assert s.sets == (2 if s.slot in LOWER_BODY else 3)
    assert all(s.sets == 2 for d in trim(w, "trim_all").days for s in d.slots)  # never below 2
    assert trim(w, "none") == w
    slot = w.days[0].slots[0]
    assert apply_sets(w, {slot.id: 5}).days[0].slots[0].sets == 5
    assert apply_sets(w, {slot.id: 1, w.days[0].slots[1].id: 6}) == w


def test_no_plan():
    with pytest.raises(NoPlan):
        build_week(BASE, set())


@pytest.mark.parametrize("name, areas", [
    ("Front Plank", {"elbow", "shoulder"}), ("Side plank", {"elbow", "shoulder"}), ("Squats", {"shoulder", "wrist"}),
    ("Bird Dog", {"shoulder", "wrist", "knee"}), ("Moderate cardio", {"knee", "ankle", "hip"}),
])
def test_exercises_are_tagged_for_every_joint_they_lean_on(name, areas):
    assert areas <= set(BY_NAME[name].loads)


def test_sore_knees_get_no_cardio_finisher_but_keep_a_full_session():
    w = week(look="athletic", injuries=["knee"])
    assert all(s.slot != "cardio" for d in w.days for s in d.slots) and all(len(d.slots) >= 3 for d in w.days)
