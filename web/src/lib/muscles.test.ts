import { test } from "node:test";
import assert from "node:assert/strict";
import { focusOf } from "./muscles.ts";

const parts = (name: string, muscles: string | null) => focusOf(name, muscles).map((f) => `${f.group}: ${f.part}`);

test("a back exercise says which part of the back", () => {
  assert.deepEqual(parts("Lat Pulldown (wide grip)", "Lats"), ["Back: Lats and upper back"]);
  assert.deepEqual(parts("Seated cable row", "Lats"), ["Back: Mid back and lats"]);
  assert.deepEqual(parts("Back extension", "Lats, Trapezius"), ["Back: Lower back"]);
  assert.deepEqual(parts("Barbell Shrug", "Trapezius"), ["Back: Upper back (traps)"]);
  assert.deepEqual(parts("Chin-up", "Lats, Trapezius"), ["Back: Lats and upper back"]);
});

test("triceps and biceps name the head being worked", () => {
  assert.deepEqual(parts("Overhead triceps extension", "Triceps"), ["Triceps: Long head (back of the upper arm)"]);
  assert.deepEqual(parts("Rope pushdown", "Triceps"), ["Triceps: Outer and inner heads"]);
  assert.deepEqual(parts("Close-grip bench press", "Triceps"), ["Triceps: All three heads"]);
  assert.deepEqual(parts("Incline dumbbell curl", "Biceps"), ["Biceps: Long head (outer biceps)"]);
  assert.deepEqual(parts("Preacher curl", "Biceps"), ["Biceps: Short head (inner biceps)"]);
  assert.deepEqual(parts("Hammer curl", "Biceps, Brachialis"), ["Biceps: Brachialis and forearm"]);
  assert.deepEqual(parts("Barbell curl", "Biceps"), ["Biceps: Both heads"]);
});

test("each muscle in an exercise gets its own entry, so both arm muscles show", () => {
  assert.deepEqual(parts("Bench Dips On Floor", "Biceps, Brachialis, Triceps"), ["Biceps: Both heads", "Triceps: All three heads"]);
  assert.deepEqual(parts("Incline dumbbell press", "Chest, Triceps"), ["Chest: Upper chest", "Triceps: All three heads"]);
});

test("chest and shoulder work is placed by the exercise name", () => {
  assert.deepEqual(parts("Bench Press", "Chest"), ["Chest: Mid chest"]);
  assert.deepEqual(parts("Decline press", "Chest"), ["Chest: Lower chest"]);
  assert.deepEqual(parts("Lateral raise", "Shoulders"), ["Shoulders: Side shoulders"]);
  assert.deepEqual(parts("Reverse fly", "Shoulders"), ["Shoulders: Rear shoulders"]);
});

test("legs and core are specific too", () => {
  assert.deepEqual(parts("Goblet squat", "Glutes, Quads"), ["Glutes: Glutes, with quads", "Quads: Front of thigh, with glutes"]);
  assert.deepEqual(parts("Romanian deadlift", "Hamstrings, Glutes"), ["Hamstrings: Back of thigh (hip hinge)", "Glutes: Glutes"]);
  assert.deepEqual(parts("Seated calf raise", "Calves, Soleus"), ["Calves: Lower calf (soleus)"]);
  assert.deepEqual(parts("Standing calf raise", "Calves"), ["Calves: Upper calf (gastrocnemius)"]);
  assert.deepEqual(parts("Hip thrust", "Glutes"), ["Glutes: Main glute muscle"]);
  assert.deepEqual(parts("Hanging leg raise", "Abs"), ["Core: Lower abs"]);
  assert.deepEqual(parts("Cable crunch", "Abs"), ["Core: Upper abs"]);
  assert.deepEqual(parts("Russian twist", "Obliquus externus abdominis, Abs"), ["Core: Obliques (sides)"]);
  assert.deepEqual(parts("Plank", "Abs"), ["Core: Deep core, whole trunk"]);
});

test("nothing is invented when the library has no muscle, and a name rule never adds a muscle", () => {
  assert.deepEqual(parts("Wrist curl", null), []);
  assert.deepEqual(parts("Mystery", "Flux capacitor"), []);
  assert.deepEqual(parts("Pulldown", "Biceps"), ["Biceps: Both heads"]);
});

test("library tags and the name never contradict each other", () => {
  assert.deepEqual(parts("Reverse Preacher Curl (Close Grip)", "Biceps"), ["Biceps: Brachialis and forearm"]);
  assert.deepEqual(parts("Cable Fly Lower Chest", "Chest"), ["Chest: Lower chest"]);
  assert.deepEqual(parts("Standing Side Crunches", "Obliquus externus abdominis"), ["Core: Obliques (sides)"]);
  assert.deepEqual(parts("Weighted Crunch", "Obliquus externus abdominis"), ["Core: Obliques"]); // tagged obliques only: not called upper abs
  assert.deepEqual(parts("Seated Back Extension Machine", "Lats, Serratus anterior"), ["Back: Lower back", "Ribs: Side ribs (serratus)"]);
});
