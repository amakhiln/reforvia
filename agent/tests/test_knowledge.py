import importlib.util
import json
import zipfile
from datetime import date
from pathlib import Path

from coach.agents import AGENTS
from coach.prompts import build_system_prompt
from coach.tools import search_knowledge
from tests.test_nutrition_agent import cfg

SPEC = importlib.util.spec_from_file_location("import_asap", Path(__file__).resolve().parents[2] / "scripts" / "import_asap.py")
asap = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(asap)

NOTE = {"title": "Warm-up guide", "section": "3.5", "body": "General phase: 3-5 minutes of easy walking.", "source_note": "ASAP course notes"}


def p(text):
    return f"<w:p><w:r><w:t>{text}</w:t></w:r></w:p>"


def tbl(*rows):
    return "<w:tbl>" + "".join("<w:tr>" + "".join(f"<w:tc>{p(c)}</w:tc>" for c in r) + "</w:tr>" for r in rows) + "</w:tbl>"


def docx(tmp_path, *body):
    path = tmp_path / "x.docx"
    xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + "".join(body) + "</w:body></w:document>"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("word/document.xml", xml)
    return path


async def test_search_knowledge_returns_notes_with_source_and_handles_no_match():
    c, fake = cfg({"rpc/search_knowledge": [NOTE]})
    out = json.loads(await search_knowledge.ainvoke({"query": "warm up"}, config=c))
    assert out["notes"] == [{"title": "Warm-up guide", "section": "3.5", "text": NOTE["body"]}] and out["source"] == "ASAP course notes"
    assert fake.rpc_calls == [("search_knowledge", {"q": "warm up", "lim": 3})]
    c, _ = cfg({"rpc/search_knowledge": []})
    assert "Nothing in the course notes" in json.loads(await search_knowledge.ainvoke({"query": "zzz"}, config=c))["message"]


def test_only_the_coach_gets_the_tool_and_the_prompt_keeps_the_log_first():
    assert "search_knowledge" in {t.name for t in AGENTS["coach"].tools}
    assert all("search_knowledge" not in {t.name for t in AGENTS[a].tools} for a in ("nutrition", "via"))
    prompt = build_system_prompt(date(2026, 12, 18), "UTC")
    assert "logged data and the plan's progression rule always win" in prompt and "call 112" in prompt and "Do not coach first aid" in prompt


def test_import_keeps_wanted_sections_one_chunk_per_exercise_and_drops_the_rest(tmp_path):
    path = docx(
        tmp_path,
        p("1.4 Training principles"), tbl(["Principle", "Meaning"], ["Specificity", "Adapt to the activity"]),
        p("3.4 Exercise technique handbook"), p("Goblet squat"), p("Main muscles: Quads"), p("Technique: Hold close"), p("Plank"), p("Main muscles: Trunk"),
        p("4.1 Why hygiene matters"), p("Wipe benches."),
    )
    cs = asap.chunks(path)
    assert [(c["section"], c["title"]) for c in cs if c["section"] != "3.4"] == [("1.4", "Training principles")]
    assert "Specificity: Meaning: Adapt to the activity" in cs[0]["body"]
    assert [c["title"] for c in cs if c["section"] == "3.4"] == ["Goblet squat", "Plank"]
    assert not any(c["section"] == "4.1" for c in cs)


def test_long_sections_split_and_quotes_are_escaped():
    parts = asap.split("T", ["x" * 1000, "y" * 1000])
    assert [t for t, _ in parts] == ["T (part 1)", "T (part 2)"]
    out = asap.sql([{"module": 3, "section": "3.5", "title": "Don't", "body": "it's", "tags": ["a"]}])
    assert "'Don''t'" in out and "'it''s'" in out and "on conflict" in out


# ---- offer_huddle: the chat only ever shows a Start card; the gate decides whether there is one
from coach.agents import AGENTS as _AGENTS  # noqa: E402
from coach.cards import card_for  # noqa: E402
from coach.tools import offer_huddle  # noqa: E402

DONE = {"status": "completed", "answers": {"training_caution": False, "see_professional": False, "birth_year": 1990, "goal": "muscle", "experience": "some",
        "days": [1, 3, 5], "session_minutes": 45, "equipment": ["gym"], "injuries": ["none"]}}


async def _offer(row):
    c, _ = cfg({"intake_profile": [row] if row else []})
    return json.loads(await offer_huddle.ainvoke({}, config=c))


async def test_offer_huddle_follows_the_gate_and_gives_a_card_only_when_allowed():
    full = await _offer(DONE)
    assert full["gate"] == "full" and card_for("offer_huddle", json.dumps(full)) == {"kind": "huddle", "gate": "full"}
    coach_only = await _offer({**DONE, "answers": {**DONE["answers"], "see_professional": True}})
    assert coach_only["gate"] == "coach_only" and "no Nutrition turn" in coach_only["message"]
    assert card_for("offer_huddle", json.dumps(coach_only))["gate"] == "coach_only"
    for row, gate in ((None, "finish_setup"), ({**DONE, "answers": {**DONE["answers"], "training_caution": True}}, "see_doctor")):
        out = await _offer(row)
        assert out["gate"] == gate and card_for("offer_huddle", json.dumps(out)) is None


def test_both_chats_can_offer_the_huddle_but_via_cannot():
    assert all("offer_huddle" in {t.name for t in _AGENTS[a].tools} for a in ("coach", "nutrition"))
    assert "offer_huddle" not in {t.name for t in _AGENTS["via"].tools}
