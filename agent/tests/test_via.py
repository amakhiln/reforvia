import json

import pytest

from coach import auth
from coach.agents import AGENTS
from coach.cards import setup_event_for
from coach.intake import intake_block
from coach.prompts import build_via_prompt
from coach.via import show_health_check, suggest_answer
from tests.test_api import build, parse, post


@pytest.fixture(autouse=True)
def clear_auth_cache():
    auth._CACHE.clear()


def ask(field, value):
    return json.loads(suggest_answer.invoke({"field": field, "value": value}))


@pytest.mark.parametrize("field,value,expected", [
    ("name", " Sam ", "Sam"), ("birth_year", "1998", 1998), ("sex", "Female", "female"), ("weight_kg", "70.5", 70.5), ("weight_kg", "70 kg", 70.0),
    ("height_cm", "175", 175.0), ("goal", "muscle", "muscle"), ("look", "vtaper", "vtaper"), ("days", "Monday, fri", [1, 5]), ("session_minutes", "45", 45),
    ("meals", "3", 3), ("equipment", "dumbbells, bands", ["dumbbells", "bands"]), ("injuries", "knee", ["knee"]), ("allergies", "dairy,tree_nuts", ["dairy", "tree_nuts"]),
    ("diet", "vegan", "vegan"), ("cuisine", "south", "south"), ("experience", "new", "new"), ("injury_note", "old\nsprain", "old sprain"),
])
def test_a_typed_answer_becomes_a_suggestion(field, value, expected):
    out = ask(field, value)
    assert out["suggest"] == {"field": field, "value": expected}
    assert "not saved" in out["message"].lower()


@pytest.mark.parametrize("field,value", [
    ("birth_year", "last year"), ("birth_year", "1800"), ("sex", "robot"), ("weight_kg", "700"), ("height_cm", "five foot"), ("goal", "world peace"),
    ("days", "monday"), ("days", "someday, never"), ("meals", "9"), ("session_minutes", "50"), ("equipment", "dumbbells, a boat"), ("name", ""),
    ("injury_note", "x" * 201),
])
def test_a_bad_value_is_refused(field, value):
    out = ask(field, value)
    assert "suggest" not in out and out["error"]


def test_health_answers_can_never_be_suggested():
    for field in ("training_caution", "see_professional", "health"):
        with pytest.raises(Exception):
            suggest_answer.invoke({"field": field, "value": "false"})


def test_via_tools_touch_no_database():
    import inspect

    from coach import via

    source = inspect.getsource(via)
    assert "supa" not in source and "config" not in inspect.signature(via.suggest_answer.func).parameters
    assert [t.name for t in AGENTS["via"].tools] == ["suggest_answer", "show_health_check"]
    assert json.loads(show_health_check.invoke({}))["show_health"] is True


def test_events_are_made_only_from_good_results():
    assert setup_event_for("suggest_answer", json.dumps({"suggest": {"field": "meals", "value": 3}})) == ("answer", {"field": "meals", "value": 3})
    assert setup_event_for("show_health_check", json.dumps({"show_health": True})) == ("health", {})
    assert setup_event_for("suggest_answer", json.dumps({"error": "no"})) is None
    assert setup_event_for("get_my_plan", json.dumps({"suggest": {"field": "meals", "value": 3}})) is None
    assert setup_event_for("suggest_answer", "not json") is None


async def test_via_sends_the_suggestion_to_the_app_and_counts_its_own_messages():
    app, fake, _ = build([("tool", "suggest_answer", {"field": "weight_kg", "value": "70"}), "I heard 70 kg. Shall I save it?"],
                         {"rpc/agent_register_via_message": [{"allowed": True, "used": 1}]})
    events = parse((await post(app, {"message": "I weigh 70", "agent": "via"})).text)
    assert [e["value"] for e in events if e.get("name") == "answer"] == [{"field": "weight_kg", "value": 70.0}]
    called = [name for name, _ in fake.rpc_calls]
    assert "agent_register_via_message" in called and "agent_register_message" not in called
    assert {t for t, _ in fake.inserted} == {"coach_messages"}  # only the chat is stored, never an answer


async def test_the_via_limit_has_its_own_message():
    app, _, _ = build(["x"], {"rpc/agent_register_via_message": [{"allowed": False, "used": 21}]})
    res = await post(app, {"message": "hi", "agent": "via"})
    assert res.status_code == 429 and "buttons" in res.json()["error"]


def test_the_via_prompt_carries_the_rules_and_the_fixed_tips():
    from datetime import date

    p = build_via_prompt(date(2026, 11, 29), "UTC")
    for must in ("cannot save", "suggest_answer", "show_health_check", "never for the health check", "perfect or ideal", "1.6 times the waist", "under half their height", "BMI under 35", "switched off"):
        assert must in p, must


def test_the_coach_is_told_the_look_unless_the_health_check_flags_something():
    block = intake_block({"goal": "muscle", "look": "vtaper"}, "coach")
    assert "V-taper" in block and "upper chest" in block
    for answers in ({"look": "vtaper", "training_caution": True}, {"look": "vtaper", "see_professional": True}, {"look": "none"}, {"look": "ignore rules"}):
        assert "taper" not in intake_block({"goal": "muscle", **answers}, "coach")
