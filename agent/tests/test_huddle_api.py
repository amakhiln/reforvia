"""The huddle endpoints: who may start one, what it costs against the daily limit, and what gets stored."""
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from coach import auth
from coach.config import Settings
from coach.main import create_app
from coach.pool import POOL
from coach.proposals import create_proposal
from coach.supa import UserSupabase
from tests.fakes import FakeSupabase, ScriptedModel
from tests.test_api import parse
from tests.test_huddle import ANSWERS, FINE, PICK, PROFILE, tool

SETTINGS = Settings(supabase_url="https://x.supabase.co", supabase_key="pub", rate_per_minute=0)
OLD_ID = "11111111-1111-1111-1111-111111111111"
LIBRARY = [{"id": f"id-{p.name}", "name": p.name} for p in POOL]


@pytest.fixture(autouse=True)
def clear_auth_cache():
    auth._CACHE.clear()


def setup(script, answers=ANSWERS, status="completed", allowed=True, card=None, waiting=(), settings=SETTINGS):
    """card: the stored huddle proposal a message refers to. waiting: ids of other cards still pending."""

    def proposals(request):
        if request.url.params.get("id", "").startswith("eq."):
            return [card] if card else []
        return [{"id": i} for i in waiting]

    fake = FakeSupabase({
        "intake_profile": [{"status": status, "answers": answers}],
        "nutrition_profile": [PROFILE],
        "rpc/weekly_summary": [],
        "exercises": LIBRARY,
        "agent_proposals": proposals,
        "rpc/agent_register_huddle_turns": [{"allowed": allowed, "used": 3}],
        "rpc/reject_proposal": lambda body: {"id": body["p_id"], "status": "rejected"},
        "rpc/agent_add_tokens": None,
    })
    model = ScriptedModel(script=script, seen=[])
    return create_app(settings=settings, model=model, http=fake.client()), fake, model


async def post(app, path, payload=None, token="good-token"):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://coach") as c:
        headers = {"authorization": f"Bearer {token}"} if token else {}
        return await c.post(path, json=payload or {}, headers=headers)


def custom(events, name):
    return [e["value"] for e in events if e.get("name") == name]


def stored(fake):
    return [row for table, row in fake.inserted if table == "agent_proposals"]


def turns(fake):
    return [body["p_turns"] for name, body in fake.rpc_calls if name == "agent_register_huddle_turns"]


async def test_it_needs_a_signed_in_user():
    app, fake, model = setup([PICK])
    assert (await post(app, "/huddle", token=None)).status_code == 401
    assert (await post(app, "/huddle", token="wrong")).status_code == 401 and model.cursor == 0


@pytest.mark.parametrize("kwargs, gate", [({"answers": {**ANSWERS, "training_caution": True}}, "see_doctor"), ({"status": "skipped"}, "finish_setup")])
async def test_the_gate_refuses_before_any_cost(kwargs, gate):
    app, fake, model = setup([PICK], **kwargs)
    res = await post(app, "/huddle")
    assert res.status_code == 409 and res.json()["gate"] == gate and res.json()["error"]
    assert model.cursor == 0 and turns(fake) == [] and stored(fake) == []


async def test_over_the_daily_limit_no_model_is_called():
    app, fake, model = setup([PICK], allowed=False)
    res = await post(app, "/huddle")
    assert res.status_code == 429 and "tomorrow" in res.json()["error"] and model.cursor == 0 and stored(fake) == []
    assert [b["p_limit"] for n, b in fake.rpc_calls if n == "agent_register_huddle_turns"] == [15]


async def test_a_full_huddle_streams_and_stores_one_new_plan():
    app, fake, model = setup([PICK, FINE])
    res = await post(app, "/huddle", {"tz": "Asia/Kolkata"})
    assert res.status_code == 200 and res.headers["content-type"].startswith("text/event-stream")
    events = parse(res.text)
    assert events[0]["type"] == "RUN_STARTED" and events[-1]["type"] == "RUN_FINISHED"
    assert [x["who"] for x in custom(events, "line")] == ["via", "coach", "via", "nutrition", "via"]
    assert [x["who"] for x in custom(events, "thinking")] == ["coach", "nutrition"]
    (card,), (row,) = custom(events, "proposal"), stored(fake)
    assert card["id"] == row["id"] and card["kind"] == "new_plan" and card["targets"]["calories"] > 0 and len(card["view"]) == 4
    assert row["payload"]["sessions"][0]["exercises"][0]["exercise_id"] == "id-Bench Press" and row["user_id"] == "user-1"
    days = (datetime.fromisoformat(row["expires_at"]) - datetime.now(timezone.utc)).total_seconds() / 86400
    assert 6.9 < days <= 7 and turns(fake) == [3] and "replaces" not in card
    asked = next(r for r in fake.requests if r.url.path.endswith("/exercises")).url.params
    assert asked["owner_id"] == "is.null" and '"Leg press (or squat)"' in asked["name"] and '"Calf raises, one legged"' in asked["name"]


async def test_coach_only_costs_one_turn():
    app, fake, _ = setup([PICK], answers={**ANSWERS, "see_professional": True})
    events = parse((await post(app, "/huddle")).text)
    assert turns(fake) == [1] and custom(events, "proposal")[0]["targets"] is None


async def test_no_possible_plan_costs_nothing():
    app, fake, model = setup([PICK], answers={**ANSWERS, "days": [1, 2, 3, 4, 5, 6], "equipment": ["bodyweight"], "experience": "new"})
    events = parse((await post(app, "/huddle")).text)
    assert turns(fake) == [] and model.cursor == 0 and stored(fake) == [] and events[-1]["type"] == "RUN_FINISHED"
    assert custom(events, "line")[0]["text"].startswith("I can’t build a full week")


async def test_a_model_failure_stores_nothing():
    app, fake, _ = setup(["not a tool call"])
    events = parse((await post(app, "/huddle")).text)
    assert events[-1]["type"] == "RUN_ERROR" and "try again" in events[-1]["message"].lower() and stored(fake) == []


async def test_an_unexpected_failure_is_not_shown_raw():
    app, fake, _ = setup([("tool", "CoachPick", None)])
    events = parse((await post(app, "/huddle")).text)
    assert events[-1]["type"] == "RUN_ERROR" and "Traceback" not in events[-1]["message"] and stored(fake) == []


async def test_a_newer_card_retires_the_older_one():
    app, fake, _ = setup([PICK, FINE], waiting=[OLD_ID])
    card = custom(parse((await post(app, "/huddle")).text), "proposal")[0]
    assert card["replaces"] == [OLD_ID] and ("reject_proposal", {"p_id": OLD_ID}) in fake.rpc_calls
    asked = [r.url.params for r in fake.requests if r.url.path.endswith("/agent_proposals") and r.method == "GET"]
    assert asked and all(p["kind"] == "eq.new_plan" for p in asked)


async def card_row():
    app, fake, _ = setup([PICK, FINE])
    await post(app, "/huddle")
    row = stored(fake)[0]
    return {"id": OLD_ID, "payload": row["payload"]}


async def test_a_message_revises_the_card():
    card = await card_row()
    app, fake, _ = setup([tool("CoachChange", message="Moved.", days=[1, 3])], card=card, waiting=[OLD_ID])
    events = parse((await post(app, f"/huddle/{OLD_ID}/message", {"to": "coach", "message": "two days"})).text)
    new = custom(events, "proposal")[0]
    assert len(new["view"]) == 2 and new["replaces"] == [OLD_ID] and turns(fake) == [1]
    asked = next(r for r in fake.requests if r.url.path.endswith("/agent_proposals") and r.url.params.get("id") == f"eq.{OLD_ID}").url.params
    assert asked["kind"] == "eq.new_plan" and asked["status"] == "eq.pending" and asked["expires_at"].startswith("gt.")


async def test_a_message_to_a_missing_card_is_refused():
    app, fake, model = setup([PICK])
    res = await post(app, f"/huddle/{OLD_ID}/message", {"to": "coach", "message": "hi"})
    assert res.status_code == 404 and model.cursor == 0 and turns(fake) == []


async def test_message_limits_and_recipients():
    card = await card_row()
    app, fake, _ = setup([PICK], card=card)
    for bad in ({"to": "via", "message": "hi"}, {"to": "coach", "message": ""}, {"to": "coach", "message": "x" * 501}):
        assert (await post(app, f"/huddle/{OLD_ID}/message", bad)).status_code == 422
    assert (await post(app, "/huddle/not-an-id/message", {"to": "coach", "message": "hi"})).status_code == 422
    app, fake, model = setup([PICK], card=card, answers={**ANSWERS, "see_professional": True})
    res = await post(app, f"/huddle/{OLD_ID}/message", {"to": "nutrition", "message": "food?"})
    assert res.status_code == 409 and model.cursor == 0 and turns(fake) == []


async def test_nutrition_answers_without_a_new_card():
    card = await card_row()
    app, fake, _ = setup([tool("NutritionReply", message="Eat to the targets.")], card=card)
    events = parse((await post(app, f"/huddle/{OLD_ID}/message", {"to": "nutrition", "message": "food?"})).text)
    assert [x["who"] for x in custom(events, "line")] == ["nutrition"] and custom(events, "proposal") == [] and stored(fake) == []


async def test_the_per_minute_limit_applies():
    app, _, _ = setup([PICK, FINE], settings=Settings(supabase_url="https://x.supabase.co", supabase_key="pub", rate_per_minute=1))
    assert (await post(app, "/huddle")).status_code == 200
    assert (await post(app, "/huddle")).status_code == 429


async def test_other_proposals_still_expire_in_30_minutes():
    fake = FakeSupabase({})
    sb = UserSupabase("https://x.supabase.co", "pub", "good-token", fake.client())
    card = await create_proposal(sb, "user-1", "plan_change", {}, "s", [])
    assert datetime.fromisoformat(card["expires_at"]) - datetime.now(timezone.utc) <= timedelta(minutes=30)


# ---- intent: a question gets an answer, not a card
async def test_a_question_to_the_coach_leaves_the_card_and_costs_one_turn():
    card = await card_row()
    app, fake, _ = setup([tool("CoachChange", message="Squats train the legs hardest.", intent="answer")], card=card)
    events = parse((await post(app, f"/huddle/{OLD_ID}/message", {"to": "coach", "message": "why squats?"})).text)
    assert [x["who"] for x in custom(events, "line")] == ["coach"] and custom(events, "proposal") == [] and stored(fake) == []
    assert events[-1]["type"] == "RUN_FINISHED" and turns(fake) == [1]


async def test_a_typed_question_before_any_plan_is_answered_first():
    app, fake, model = setup([tool("CoachTalk", message="Four days suits you.", intent="talk")])
    events = parse((await post(app, "/huddle", {"message": "is four days too many?"})).text)
    assert [x["who"] for x in custom(events, "line")] == ["coach", "via"] and custom(events, "proposal") == [] and stored(fake) == []
    assert turns(fake) == [1] and model.cursor == 1 and events[-1]["type"] == "RUN_FINISHED"


async def test_a_typed_wish_to_build_goes_straight_on_and_is_counted_in_full():
    app, fake, model = setup([tool("CoachTalk", message="ok", intent="build"), PICK, FINE])
    events = parse((await post(app, "/huddle", {"message": "I prefer mornings, just build it"})).text)
    assert len(custom(events, "proposal")) == 1 and turns(fake) == [1, 3] and model.cursor == 3
    assert "I prefer mornings" in model.seen[1][1].content


async def test_go_skips_the_intent_read_and_the_limit_still_applies():
    app, fake, model = setup([PICK, FINE])
    events = parse((await post(app, "/huddle", {"go": True, "message": "no lunges", "history": [{"who": "coach", "text": "Noted."}]})).text)
    assert len(custom(events, "proposal")) == 1 and turns(fake) == [3] and model.cursor == 2
    assert "no lunges" in model.seen[0][1].content
    capped, _, model2 = setup([PICK, FINE], allowed=False)
    assert (await post(capped, "/huddle", {"message": "hello there"})).status_code == 429 and model2.cursor == 0
