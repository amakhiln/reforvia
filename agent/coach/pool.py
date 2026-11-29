"""The exercises the plan huddle may pick from, tagged by hand.

NOT REVIEWED BY A TRAINER. The movement slot, equipment, loaded joints and level of every row are a draft, tagged on the
cautious side, and need a qualified review before other people rely on the plans.

Names must match shared library rows exactly (a test checks this). Order within a slot is preference order: the first
exercise a user can do is the default. `needs` are setup equipment ids, all required; empty means bodyweight; "gym" has
everything.

shortcut: setup does not ask about a bench or rack, so dumbbell and barbell exercises assume them. Add the question if
people report moves they cannot do.
shortcut: the library has no knee-curl exercise a dumbbells-only beginner can do, so that slot is replaced by the next."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

SLOTS = {
    "squat": "squat", "hinge": "hip hinge", "lunge": "single leg", "knee_flexion": "hamstring curl", "glute": "glutes",
    "calf": "calves", "h_push": "chest press", "incline_push": "incline press", "v_push": "overhead press",
    "h_pull": "row", "v_pull": "vertical pull", "rear_delt": "rear shoulders", "side_delt": "side shoulders",
    "biceps": "biceps", "triceps": "triceps", "core": "core", "cardio": "cardio",
}


@dataclass(frozen=True)
class PoolExercise:
    name: str
    slot: str
    needs: tuple[str, ...] = ()
    loads: tuple[str, ...] = ()  # setup injury ids
    level: Literal["any", "experienced"] = "any"
    timed: bool = False
    per_side: bool = False


M, B, D, BD, PU = ("machines",), ("barbell",), ("dumbbells",), ("bands",), ("pullup",)
EXP = "experienced"
LEGS = ("knee", "hip", "lower_back")
PRESS = ("shoulder", "elbow", "wrist")
PULL = ("shoulder", "elbow")


def _slot(slot: str, *rows: tuple) -> tuple[PoolExercise, ...]:
    """Each row is (name, needs, loads) with optional keyword extras as a dict."""
    return tuple(PoolExercise(r[0], slot, r[1], r[2], **(r[3] if len(r) > 3 else {})) for r in rows)


POOL: tuple[PoolExercise, ...] = (
    *_slot(
        "squat",
        ("Leg press (or squat)", M, LEGS),
        ("Squats", B, (*LEGS, "shoulder", "wrist")),  # the bar rests on the upper back
        ("Leg Press", M, LEGS),
        ("Dumbbell Goblet Squat", D, LEGS),
        ("Dumbbell Front Squat", D, (*LEGS, "shoulder", "wrist")),
        ("Leg Extension", M, ("knee",)),
        ("Front Squats", B, (*LEGS, "shoulder", "wrist"), {"level": EXP}),
        ("Bodyweight Squat HD", (), ("knee", "hip")),
        ("Sumo Squats", (), ("knee", "hip")),
    ),
    *_slot(
        "hinge",
        ("Romanian deadlift", B, ("lower_back", "hip")),
        ("Dumbbell Romanian Deadlift", D, ("lower_back", "hip")),
        ("Cable pull through", M, ("lower_back", "hip")),
        ("Dumbbell Deadlift", D, ("lower_back", "hip", "knee")),
        ("Dumbbell sumo deadlift", D, ("lower_back", "hip", "knee")),
        ("Sumo Deadlift", B, ("lower_back", "hip", "knee"), {"level": EXP}),
        ("Deadlifts", B, ("lower_back", "hip", "knee"), {"level": EXP}),
        ("Good Morning", (), ("lower_back", "hip")),
        ("Single Leg RDL", (), ("lower_back", "hip", "knee", "ankle"), {"per_side": True}),
    ),
    *_slot(
        "lunge",
        ("Dumbbell Split Squat", D, ("knee", "hip", "ankle"), {"per_side": True}),
        ("Dumbbell Rear Lunge", D, ("knee", "hip", "ankle"), {"per_side": True}),
        ("Single leg press", M, ("knee", "hip"), {"per_side": True}),
        ("Dumbbell Lunges Walking", D, ("knee", "hip", "ankle"), {"per_side": True}),
        ("Bulgarian Squat with Dumbbells", D, ("knee", "hip", "ankle"), {"per_side": True, "level": EXP}),
        ("Barbell Step Back Lunge", B, ("knee", "hip", "ankle", "lower_back"), {"per_side": True, "level": EXP}),
        ("Reverse lunges", (), ("knee", "hip", "ankle"), {"per_side": True}),
        ("Lunges", (), ("knee", "hip", "ankle"), {"per_side": True}),
    ),
    *_slot(
        "knee_flexion",
        ("Seated leg curl", M, ("knee",)),
        ("Leg Curls (laying)", M, ("knee",)),
        ("Leg Curls (standing)", M, ("knee",), {"per_side": True}),
        ("Leg curl with elastic", BD, ("knee",)),
        ("Nordic Curl", (), ("knee", "hip"), {"level": EXP}),
    ),
    *_slot(
        "glute",
        ("Hip Thrust", B, ("hip", "lower_back")),
        ("Cable glute extension", M, ("hip",), {"per_side": True}),
        ("Dumbbell Hip Thrust", D, ("hip", "lower_back")),
        ("Machine Hip Abduction", M, ("hip",)),
        ("Glute Bridge", (), ("hip", "lower_back")),
        ("Single Leg Glute Bridge", (), ("hip", "lower_back"), {"per_side": True}),
    ),
    *_slot(
        "calf",
        ("Standing calf raise", (), ("ankle",)),
        ("Leg Press Toe Press", M, ("ankle",)),
        ("Seated Dumbbell Calf Raise", D, ("ankle",)),
        ("Dumbbell Calf Raise", D, ("ankle",)),
        ("Calf raises, one legged", (), ("ankle",), {"per_side": True}),
    ),
    *_slot(
        "h_push",
        ("Machine chest press", M, PRESS),
        ("Bench Press", B, PRESS),
        ("Dumbbell Floor Press", D, PRESS),
        ("Dumbbell Hex Press", D, PRESS),
        ("Push-Up", (), PRESS),
    ),
    *_slot(
        "incline_push",
        ("Incline dumbbell press", D, PRESS),
        ("Incline machine chest press", M, PRESS),
        ("Cable Chest Press - Incline", M, PRESS),
        ("Incline Bench Press - Barbell", B, PRESS),
    ),
    *_slot(
        "v_push",
        ("Seated shoulder press", D, PRESS),
        ("Shoulder Press, on Machine", M, PRESS),
        ("Shoulder Press, Dumbbells", D, PRESS),
        ("Arnold Shoulder Press", D, PRESS),
        ("Overhead Barbell Press", B, (*PRESS, "lower_back"), {"level": EXP}),
        ("Pike Push Ups", (), PRESS),
    ),
    *_slot(
        "h_pull",
        ("Chest-supported row", M, PULL),
        ("Seated cable row (neutral grip)", M, (*PULL, "lower_back")),
        ("Incline Chest-Supported Dumbbell Row", D, PULL),
        ("Bent Over Dumbbell Rows (Single Arm)", D, (*PULL, "lower_back"), {"per_side": True}),
        ("Seated Band Row", BD, PULL),
        ("Inverted Rows", PU, PULL),
        ("Barbell Row (Overhand)", B, (*PULL, "lower_back"), {"level": EXP}),
    ),
    *_slot(
        "v_pull",
        ("Lat pulldown", M, PULL),
        ("Medium-wide overhand lat pulldown", M, PULL),
        ("Single-arm cable lat pulldown", M, PULL, {"per_side": True}),
        ("Straight-arm cable pulldown", M, ("shoulder",)),
        ("Pull Ups on Machine", M, PULL),
        ("Pull-ups", PU, PULL, {"level": EXP}),
        ("Chin Up", PU, PULL, {"level": EXP}),
    ),
    *_slot(
        "rear_delt",
        ("Reverse pec deck", M, ("shoulder",)),
        ("Cable Rear Delt Fly", M, PULL),
        ("Chest-Supported Rear Delt Raise", D, ("shoulder",)),
        ("Rear Delt Raises", D, ("shoulder", "lower_back")),
        ("Reverse Snow Angel", (), ("shoulder", "lower_back")),
    ),
    *_slot(
        "side_delt",
        ("Cable lateral raise", M, ("shoulder",), {"per_side": True}),
        ("Cable or machine lateral raise", M, ("shoulder",)),
        ("Lateral Raises", D, ("shoulder",)),
        ("Seated Dumbbell Side Lateral", D, ("shoulder",)),
        ("Machine Side Lateral Raises", M, ("shoulder",)),
    ),
    *_slot(
        "biceps",
        ("Incline dumbbell curl", D, ("elbow", "shoulder")),
        ("Hammer curl", D, ("elbow",)),
        ("EZ-bar curl", B, ("elbow", "wrist")),
        ("Cable Curls", M, ("elbow",)),
        ("Dumbbell Curl", D, ("elbow", "wrist")),
        ("Preacher Curl Machine", M, ("elbow",)),
    ),
    *_slot(
        "triceps",
        ("Rope triceps pushdown", M, ("elbow",)),
        ("Overhead cable triceps extension", M, ("elbow", "shoulder")),
        ("Triceps Overhead (Dumbbell)", D, ("elbow", "shoulder")),
        ("Skullcrusher Dumbbells", D, ("elbow",)),
        ("Tricep Dumbbell Kickback", D, ("elbow",)),
        ("Triceps push up", (), PRESS),
        ("Diamond push ups", (), PRESS),
        ("Bench Dips On Floor HD", (), PRESS),
    ),
    *_slot(
        "core",
        ("Cable crunch", M, ("lower_back",)),
        ("Side plank", (), ("shoulder", "elbow"), {"timed": True, "per_side": True}),
        ("Front Plank", (), ("shoulder", "elbow", "lower_back"), {"timed": True}),
        ("Deadbug", (), ()),
        ("Bird Dog", (), ("wrist", "knee", "shoulder"), {"per_side": True}),
        ("Crunches", (), ("lower_back",)),
        ("Reverse crunch", (), ("lower_back", "hip")),
        ("Leg Raises, Lying", (), ("lower_back", "hip")),
        ("Hanging Leg Raises", PU, ("shoulder", "lower_back", "hip"), {"level": EXP}),
    ),
    *_slot("cardio", ("Moderate cardio", (), ("knee", "ankle", "hip"), {"timed": True})),
)
