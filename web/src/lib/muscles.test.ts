import { test } from "node:test";
import assert from "node:assert/strict";
import { focusOf } from "./muscles.ts";

const parts = (name: string, muscles: string | null) => focusOf(name, muscles).map((f) => `${f.area}: ${f.part}`);

test("a back exercise says which part of the back", () => {
  assert.deepEqual(parts("Lat Pulldown (wide grip)", "Lats"), ["Back: Lats and upper back"]);
  assert.deepEqual(parts("Seated cable row", "Lats"), ["Back: Mid back and lats"]);
  assert.deepEqual(parts("Back extension", "Lats, Trapezius"), ["Back: Lower back"]);
  assert.deepEqual(parts("Barbell Shrug", "Trapezius"), ["Back: Upper back (traps)"]);
});

test("chest and shoulder work is placed by the exercise name", () => {
  assert.deepEqual(parts("Incline dumbbell press", "Chest, Triceps"), ["Chest: Upper chest", "Arms: Triceps"]);
  assert.deepEqual(parts("Bench Press", "Chest"), ["Chest: Mid chest"]);
  assert.deepEqual(parts("Lateral raise", "Shoulders"), ["Shoulders: Side shoulders"]);
});

test("exercises with no name rule keep the muscle's own part, grouped by area, and nothing when unknown", () => {
  assert.deepEqual(parts("Goblet squat", "Glutes, Quads"), ["Legs: Glutes, Quads"]);
  assert.deepEqual(parts("Hammer curl", "Biceps, Brachialis"), ["Arms: Biceps"]);
  assert.deepEqual(parts("Plank", "Obliquus externus abdominis, Abs"), ["Core: Abs"]);
  assert.deepEqual(parts("Wrist curl", null), []);
  assert.deepEqual(parts("Mystery", "Flux capacitor"), []);
});

test("a name rule only changes an area the library already lists", () => {
  assert.deepEqual(parts("Pulldown", "Biceps"), ["Arms: Biceps"]);
});
