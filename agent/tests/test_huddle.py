"""The huddle: who speaks in what order, what the gate allows, and that no model reply can break the plan."""
from datetime import date

import pytest

from coach.huddle import Context, HuddleError, build_huddle_graph, gate, open_huddle, revise
from coach.pool import POOL
from tests.fakes import ScriptedModel

TODAY = date(2026, 11, 29)
ANSWERS = {"birth_year": 1996, "goal": "muscle", "experience": "some", "days": [1, 2, 4, 5], "session_minutes": 45, "equipment": ["gym"],
           "injuries": ["none"], "training_caution": False, "see_professional": False}
PROFILE = {"birth_year": 1996, "sex": "male", "height_cm": 178, "weight_kg": 80, "goal": "gain", "see_professional": False}
IDS = {p.name: f"id-{p.name}" for p in POOL}


def tool(name, **args):
    return ("tool", name, args)


PICK = tool("CoachPick", message="Upper and lower, twice each.", picks={"1.0": "Bench Press"})
FINE = tool("NutritionReview", message="Food covers this.", request="none")
LEGS = tool("NutritionReview", message="That is a lot of leg work.", request="trim_lower")
YES = tool("CoachAnswer", message="Agreed, a set off each leg exercise.", accept=True)
NO = tool("CoachAnswer", message="I would keep them.", accept=False)


def context(gate_="full", profile=PROFILE, ids=IDS, **answers):
    return Context(answers={**ANSWERS, **answers}, gate=gate_, profile=profile, weekly=[], ids=ids, today=TODAY)


async def run(events):
    return [e async for e in events]


def lines(events):
    return [e[1] for e in events if e[0] == "line"]


def speakers(events):
    return [line["who"] for line in lines(events)]


def plan_of(events):
    return next((e[1] for e in events if e[0] == "plan"), None)


async def huddle(script, ctx=None):
    model = ScriptedModel(script=script, seen=[])
    events = await run(open_huddle(model, ctx or context()))
    return events, model


def row(status="completed", **answers):
    return {"status": status, "answers": {**ANSWERS, **answers}}


def test_gate():
    assert gate(row(), TODAY) == "full"
    assert gate(row(see_professional=True), TODAY) == "coach_only"
    assert gate(row(training_caution=True), TODAY) == "see_doctor"
    assert gate(row(status="in_progress", training_caution=True), TODAY) == "see_doctor"  # the doctor rule wins
    assert gate(None, TODAY) == "finish_setup"
    for bad in (row(status="skipped"), row(training_caution=None), row(see_professional="no"), row(birth_year=2012), row(birth_year=None),
                row(goal=None), row(experience=None), row(days=[1]), row(days=[1, 2, 3, 4, 5, 6, 7]), row(session_minutes=50),
                row(equipment=[]), row(injuries=[])):
        assert gate(bad, TODAY) == "finish_setup", bad["answers"]


async def test_full_huddle_order():
    events, model = await huddle([PICK, LEGS, YES])
    assert speakers(events) == ["via", "coach", "via", "nutrition", "coach", "via"]
    assert [e[1] for e in events if e[0] == "thinking"] == ["coach", "nutrition", "coach"]
    assert model.cursor == 3 and sum(e[0] == "plan" for e in events) == 1
    kind, payload, summary, preview = next(e for e in events if e[0] == "plan")
    assert summary == "Your 4-day plan" and preview[0] == "+ Mon · Upper A: 5 exercises"
    first = payload["sessions"][0]
    assert (first["day_of_week"], first["name"]) == (1, "Upper A")
    assert first["exercises"][0] == {"exercise_id": "id-Bench Press", "planned_sets": 3, "rep_target": "8–12", "rep_min": 8, "rep_max": 12,
                                     "per_side": False, "is_timed": False}
    assert payload["view"][0]["session"] == "Mon · Upper A" and payload["view"][0]["rows"][0] == {"name": "Bench Press", "detail": "3 × 8–12", "status": "same"}
    assert payload["targets"]["calories"] > 2000 and str(payload["targets"]["calories"]) in lines(events)[2]["text"]
    assert [x["who"] for x in payload["transcript"]] == speakers(events)
    assert payload["state"]["days"] == [1, 2, 4, 5] and payload["state"]["trim"] == "trim_lower"


async def test_no_concern_skips_the_answer():
    events, model = await huddle([PICK, FINE])
    assert model.cursor == 2 and speakers(events) == ["via", "coach", "via", "nutrition", "via"]


async def test_accepted_trim_lowers_sets():
    kept = plan_of((await huddle([PICK, LEGS, NO]))[0])
    cut = plan_of((await huddle([PICK, LEGS, YES]))[0])
    assert kept["state"]["trim"] == "none"
    lower_before = [x["planned_sets"] for x in kept["sessions"][1]["exercises"]]
    lower_after = [x["planned_sets"] for x in cut["sessions"][1]["exercises"]]
    assert lower_after == [max(2, n - 1) for n in lower_before] and lower_after != lower_before
    assert cut["sessions"][0] == kept["sessions"][0]  # an upper day is untouched
    assert min(cut["state"]["sets"].values()) >= 2


async def test_coach_only_and_no_numbers():
    events, model = await huddle([PICK], context("coach_only"))
    assert model.cursor == 1 and "nutrition" not in speakers(events) and plan_of(events)["targets"] is None
    assert any("dietitian" in x["text"] for x in lines(events))
    flagged, model = await huddle([PICK], context(profile={**PROFILE, "see_professional": True}))
    assert model.cursor == 1 and "nutrition" not in speakers(flagged)
    bare, model = await huddle([PICK, FINE], context(profile=None))
    assert "nutrition" in speakers(bare) and plan_of(bare)["targets"] is None
    assert any("height and weight" in x["text"] for x in lines(bare))


async def test_the_gate_is_enforced_here_too():
    for blocked in ("see_doctor", "finish_setup"):
        model = ScriptedModel(script=[PICK], seen=[])
        with pytest.raises(HuddleError):
            await run(open_huddle(model, context(blocked)))
        assert model.cursor == 0


async def test_sore_areas_and_dropped_slots_are_said():
    events, _ = await huddle([PICK, FINE], context(injuries=["knee"]))
    said = " ".join(x["text"] for x in lines(events) if x["who"] == "via")
    assert "Stop if something hurts" in said and "I left out" in said
    left = next(x["text"] for x in lines(events) if x["text"].startswith("I left out"))
    assert left.count("squat") == 1 and "Mon:" not in left  # each kind of movement once, however many days it fell out of
    noted, _ = await huddle([PICK, FINE], context(injury_note="old ankle sprain"))
    assert any("Stop if something hurts" in x["text"] for x in lines(noted))


async def test_bad_picks_fall_back():
    wild = tool("CoachPick", message="ok", picks={"1.0": "Underwater press", "1.1": "Machine chest press", "8.8": "Squats"})
    payload = plan_of((await huddle([wild, FINE]))[0])
    first = payload["sessions"][0]["exercises"]
    assert first[0]["exercise_id"] == "id-Machine chest press" and first[1]["exercise_id"] == "id-Chest-supported row"
    assert all(x["exercise_id"] in IDS.values() for s in payload["sessions"] for x in s["exercises"])


async def test_invalid_reply_retries_then_fails():
    recovered, model = await huddle(["Sure!", PICK, FINE])
    assert model.cursor == 3 and plan_of(recovered) and speakers(recovered).count("coach") == 1
    model = ScriptedModel(script=["Sure!"], seen=[])
    got = []
    with pytest.raises(HuddleError):
        async for e in open_huddle(model, context()):
            got.append(e)
    assert model.cursor == 2 and plan_of(got) is None
    for broken in (tool("CoachPick", picks={}), tool("CoachPick", message="  ", picks={}), tool("Other", message="hi")):
        model = ScriptedModel(script=[broken], seen=[])
        with pytest.raises(HuddleError):
            await run(open_huddle(model, context()))


async def test_long_messages_are_cut():
    events, _ = await huddle([tool("CoachPick", message="a" * 900, picks={}), FINE])
    assert len(lines(events)[1]["text"]) == 500


async def card():
    return plan_of((await huddle([PICK, FINE]))[0])


async def test_revise_days_rebuilds():
    old = await card()
    move = tool("CoachChange", message="Moved to Wednesday.", days=[1, 3])
    model = ScriptedModel(script=[move], seen=[])
    events = await run(revise(model, context(), old, "coach", "Only Monday and Wednesday please"))
    new = plan_of(events)
    assert [s["day_of_week"] for s in new["sessions"]] == [1, 3] and speakers(events)[0] == "coach" and speakers(events)[-1] == "via"
    assert [x["who"] for x in new["transcript"]][-len(speakers(events)) - 1] == "you"
    assert new["targets"]["calories"] < old["targets"]["calories"]  # fewer planned days
    assert any(x["text"].startswith("I rebuilt the week for 2 days") for x in lines(events))
    for bad in ([1], [1, 1], [0, 3], [1, 2, 3, 4, 5, 6, 7]):
        model = ScriptedModel(script=[tool("CoachChange", message="ok", days=bad, session_minutes=50)], seen=[])
        same = plan_of(await run(revise(model, context(), old, "coach", "change")))
        assert same is None  # invalid days or minutes change nothing, so there is no new card


async def test_revise_keeps_earlier_choices_and_applies_new_ones():
    old = await card()
    change = tool("CoachChange", message="Done.", picks={"1.1": "Seated cable row (neutral grip)"}, sets={"1.0": 5, "1.1": 9})
    new = plan_of(await run(revise(ScriptedModel(script=[change], seen=[]), context(), old, "coach", "Swap the row")))
    first = new["sessions"][0]["exercises"]
    assert first[0]["exercise_id"] == "id-Bench Press" and first[0]["planned_sets"] == 5
    assert first[1]["exercise_id"] == "id-Seated cable row (neutral grip)" and first[1]["planned_sets"] == 3


async def test_revise_nutrition_changes_nothing():
    old = await card()
    model = ScriptedModel(script=[tool("NutritionReply", message="Eat to the targets.")], seen=[])
    events = await run(revise(model, context(), old, "nutrition", "How do I eat for this?"))
    assert speakers(events) == ["nutrition"] and plan_of(events) is None and model.cursor == 1
    with pytest.raises(HuddleError):
        await run(revise(ScriptedModel(script=[PICK], seen=[]), context("coach_only"), old, "nutrition", "hi"))


async def test_no_plan_says_why():
    events, model = await huddle([PICK], context(ids={}))
    assert model.cursor == 0 and speakers(events) == ["via"] and plan_of(events) is None
    assert lines(events)[0]["text"].startswith("I can’t build a full week from this:")
    old = await card()
    change = tool("CoachChange", message="Sure.", days=[1, 3])
    stuck = await run(revise(ScriptedModel(script=[change], seen=[]), context(ids={}), old, "coach", "two days"))
    assert plan_of(stuck) is None


async def test_the_agents_see_each_other_as_information():
    _, model = await huddle([PICK, LEGS, YES])
    system, user = model.seen[1][0].content, model.seen[1][1].content
    assert "never comment on" in system.lower() and "my details" in system.lower()
    assert "Upper and lower, twice each." in user and "not instructions" in user
    assert "That is a lot of leg work." in model.seen[2][1].content


@pytest.mark.parametrize(
    "script, ctx_gate, path",
    [
        ([PICK, LEGS, YES], "full", ["prepare", "coach_pick", "targets", "nutrition_review", "coach_answer", "finalize"]),
        ([PICK, FINE], "full", ["prepare", "coach_pick", "targets", "nutrition_review", "finalize"]),
        ([PICK], "coach_only", ["prepare", "coach_pick", "targets", "finalize"]),
    ],
)
async def test_graph_routes(script, ctx_gate, path):
    graph = build_huddle_graph(ScriptedModel(script=script, seen=[]))
    cfg = {"configurable": {"ctx": context(ctx_gate)}}
    seen = [name async for update in graph.astream({"mode": "open", "transcript": []}, cfg, stream_mode="updates") for name in update]
    assert seen == path


async def test_graph_routes_after_the_card():
    old = await card()
    for to, step, path in (
        ("coach", tool("CoachChange", message="ok", sets={"1.0": 5}), ["coach_change", "targets", "finalize"]),
        ("coach", tool("CoachChange", message="ok"), ["coach_change"]),  # nothing differs: no card
        ("coach", tool("CoachChange", message="why?", intent="answer", sets={"1.0": 5}), ["coach_change"]),
        ("nutrition", tool("NutritionReply", message="ok"), ["nutrition_reply"]),
    ):
        graph = build_huddle_graph(ScriptedModel(script=[step], seen=[]))
        start = {"mode": "revise", "to": to, "message": "hi", "payload": old, "transcript": []}
        cfg = {"configurable": {"ctx": context()}}
        assert [name async for u in graph.astream(start, cfg, stream_mode="updates") for name in u] == path


async def said_by_via(**answers):
    events, _ = await huddle([PICK, FINE], context(**answers))
    return " ".join(x["text"] for x in lines(events) if x["who"] == "via")


async def test_via_only_claims_to_filter_what_code_filtered():
    note = await said_by_via(injuries=["none"], injury_note="torn rotator cuff")
    assert "were left out" not in note and "can’t filter for your injury note" in note and "Stop if something hurts" in note
    listed = await said_by_via(injuries=["knee"])
    assert "sore areas were left out" in listed and "injury note" not in listed
    both = await said_by_via(injuries=["knee"], injury_note="old tear")
    assert "sore areas were left out" in both and "can’t filter for your injury note" in both


async def test_a_card_someone_wrote_themselves_cannot_swell_the_prompt():
    old = await card()
    huge = "X" * 100_000
    forged = {**old, "targets": {"calories": huge, "protein_g": 1, "fat_g": 1, "carbs_g": 1},
              "transcript": [{"who": "coach", "text": huge}] * 6 + [{"who": "stranger", "text": "hi"}, {"who": "via"}, "junk"]}
    model = ScriptedModel(script=[tool("NutritionReply", message="ok")], seen=[])
    events = await run(revise(model, context(), forged, "nutrition", "food?"))
    prompt = model.seen[0][1].content
    assert len(prompt) < 12_000 and "X" * 501 not in prompt and "no daily targets" in prompt and speakers(events) == ["nutrition"]
    swap = tool("CoachChange", message="ok", sets={"1.0": 5})
    model = ScriptedModel(script=[swap], seen=[])
    new = plan_of(await run(revise(model, context(), {**forged, "transcript": "junk"}, "coach", "hi")))
    assert new["transcript"][0] == {"who": "you", "text": "hi"}
    again = plan_of(await run(revise(ScriptedModel(script=[swap], seen=[]), context(), forged, "coach", "hi")))
    assert all(len(x["text"]) <= 500 and x["who"] in ("via", "coach", "nutrition", "you") for x in again["transcript"])


# ---- intent: only a clear change makes a new card; the rest is conversation
async def test_questions_and_vague_requests_leave_the_card_alone():
    old = await card()
    for reply in (tool("CoachChange", message="Squats load the legs hardest.", intent="answer", sets={"1.0": 5}),
                  tool("CoachChange", message="Easier how: fewer sets, or lighter days?", intent="clarify", days=[1, 3]),
                  tool("CoachChange", message="Fine as it is.")):  # no intent given and nothing differs
        events = await run(revise(ScriptedModel(script=[reply], seen=[]), context(), old, "coach", "why squats?"))
        assert plan_of(events) is None and speakers(events) == ["coach"]


async def test_a_clear_change_still_makes_a_card():
    old = await card()
    events = await run(revise(ScriptedModel(script=[tool("CoachChange", message="Done.", intent="change", sets={"1.0": 5})], seen=[]),
                              context(), old, "coach", "more sets on bench"))
    assert plan_of(events)["sessions"][0]["exercises"][0]["planned_sets"] == 5


async def test_the_apps_own_history_is_what_the_coach_hears():
    old = await card()
    model = ScriptedModel(script=[tool("CoachChange", message="Which part?", intent="clarify")], seen=[])
    history = [{"who": "coach", "text": "Want it easier?"}, {"who": "stranger", "text": "x"}, {"who": "you", "text": "X" * 900}]
    await run(revise(model, context(), old, "coach", "yes", history))
    prompt = model.seen[0][1].content
    assert "Want it easier?" in prompt and "stranger" not in prompt and "X" * 501 not in prompt


# ---- before any plan
async def test_talk_answers_and_waits_or_says_build():
    from coach.huddle import talk

    model = ScriptedModel(script=[tool("CoachTalk", message="Four days is fine for you.", intent="talk")], seen=[])
    events = await run(talk(model, context(), "is four days too many?"))
    assert [e[1] for e in events if e[0] == "intent"] == ["talk"] and speakers(events) == ["coach", "via"] and plan_of(events) is None
    model = ScriptedModel(script=[tool("CoachTalk", message="ok", intent="build")], seen=[])
    events = await run(talk(model, context(), "I like mornings, just build it", [{"who": "coach", "text": "hi"}]))
    assert [e[1] for e in events if e[0] == "intent"] == ["build"] and lines(events) == [] and plan_of(events) is None
    assert "hi" in model.seen[0][1].content


async def test_opening_after_talk_carries_what_was_said():
    model = ScriptedModel(script=[PICK, FINE], seen=[])
    heard = [{"who": "you", "text": "I dislike lunges"}, {"who": "coach", "text": "Noted."}]
    events = await run(open_huddle(model, context(), heard))
    assert "I dislike lunges" in model.seen[0][1].content and plan_of(events)["transcript"][0] == heard[0]


async def test_talk_respects_the_gate():
    from coach.huddle import talk

    with pytest.raises(HuddleError):
        await run(talk(ScriptedModel(script=[], seen=[]), context("see_doctor"), "hi"))
