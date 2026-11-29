"""Via's two tools. Neither reads nor writes anything: each returns data that the chat service turns into an event.

The app checks a suggested value again with the same rules as its buttons, shows it to the user, and saves it only if
they tap Save. The health check is never suggested from typed text; Via can only ask the app to show it again."""
from __future__ import annotations

import json
import re
from datetime import date
from typing import Any, Literal

from langchain_core.tools import tool

from .intake import ALLERGIES, CUISINES, DAYS, DIETS, EQUIPMENT, EXPERIENCE, GOALS, INJURIES, LOOKS, NAME_MAX, NOTE_MAX

Field = Literal["name", "birth_year", "sex", "height_cm", "weight_kg", "goal", "look", "injuries", "injury_note", "experience", "days",
                "session_minutes", "equipment", "diet", "allergies", "allergy_note", "dislikes", "meals", "cuisine"]
ONE = {"goal": GOALS, "look": {**LOOKS, "none": "no particular look"}, "experience": EXPERIENCE, "diet": DIETS, "cuisine": CUISINES, "sex": {"female": "female", "male": "male"}}
MANY = {"injuries": {**INJURIES, "none": "none"}, "equipment": EQUIPMENT, "allergies": {**ALLERGIES, "none": "none"}}
TEXT = {"name": NAME_MAX, "injury_note": NOTE_MAX, "allergy_note": NOTE_MAX, "dislikes": NOTE_MAX}
RANGES = {"height_cm": (120, 230), "weight_kg": (30, 250)}


def _key(choices: dict[str, str], said: str) -> str | None:
    """The choice id for what was said: the id itself or its label."""
    said = said.strip().lower()
    return next((k for k, label in choices.items() if said in (k, label.lower(), label.lower().replace(" ", "_"))), None)


def _parse(field: str, value: str) -> Any:
    """The value in the form the app saves, or None if it is not acceptable."""
    text = " ".join(value.split())
    if not text:
        return None
    if field in TEXT:
        return text if len(text) <= TEXT[field] else None
    if field == "birth_year":
        return int(text) if re.fullmatch(r"\d{4}", text) and 1930 <= int(text) <= date.today().year else None
    if field in RANGES:
        m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(?:cm|kg)?", text.lower())
        lo, hi = RANGES[field]
        return float(m.group(1)) if m and lo <= float(m.group(1)) <= hi else None
    if field in ("session_minutes", "meals"):
        allowed = (30, 45, 60, 75) if field == "session_minutes" else (2, 3, 4, 5)
        m = re.match(r"\d+", text)
        return int(m.group(0)) if m and int(m.group(0)) in allowed else None
    if field in ONE:
        return _key(ONE[field], text)
    parts = [p for p in (s.strip() for s in re.split(r"[,;&/]|\band\b", text.lower())) if p]
    if field == "days":
        found = [next((n for n, name in DAYS.items() if len(p) >= 3 and name.lower().startswith(p)), None) for p in parts]
        return sorted(set(found)) if found and None not in found and 2 <= len(set(found)) <= 6 else None
    chosen = [_key(MANY[field], p) for p in parts]
    return list(dict.fromkeys(chosen)) if chosen and None not in chosen else None


@tool
def suggest_answer(field: Field, value: str) -> str:
    """Offer the user a setup answer they stated in their message, so the app can ask them to save it. One call per field. value is text: a year, a number, a choice, or choices separated by commas (days by name). Choices: sex female/male; goal muscle/fat_loss/strength/fitness; look vtaper/hourglass/athletic/strong/none; experience new/some/experienced; equipment gym/machines/barbell/dumbbells/bands/pullup/bodyweight; injuries shoulder/elbow/wrist/lower_back/hip/knee/ankle/none; diet any/vegetarian/eggetarian/vegan; allergies dairy/gluten/tree_nuts/peanuts/soy/egg/fish/shellfish/none; cuisine south/north/mixed/other. Nothing is saved by this tool."""
    parsed = _parse(field, value)
    if parsed is None:
        return json.dumps({"error": f"'{value[:60]}' is not an acceptable value for {field}. Ask the user to use the buttons on screen."})
    return json.dumps({
        "suggest": {"field": field, "value": parsed},
        "message": "The app is now showing this with a Save button. It is NOT saved. Say in one short line that you are checking it with them.",
    }, ensure_ascii=False)


@tool
def show_health_check() -> str:
    """Ask the app to show the health check again, when the user mentions a health condition, a medical worry, pregnancy or an eating disorder. This records nothing."""
    return json.dumps({"show_health": True, "message": "The app is showing the health check again. Tell them to see a doctor about it and to answer the check."})
