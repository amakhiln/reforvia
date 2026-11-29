import test from "node:test";
import assert from "node:assert/strict";
import {
  eatingGoal, firstUnanswered, gate, healthFlags, isMinor, nextStep, nutritionRow, prevStep, resumeStep, reviewRows,
  isSensitive, mergeProfile, routeStops, savedStatus, viaPose, stepError, toggleChoice, viaMood, visibleSteps, type Answers,
} from "./intake.ts";

const YEAR = 2026;
const full: Answers = {
  name: "Sam", birth_year: 1995, goal: "muscle", training_caution: false, see_professional: false, injuries: ["none"],
  sex: "female", height_cm: 165, weight_kg: 60, experience: "new", days: [1, 3], session_minutes: 45, equipment: ["gym"],
  diet: "vegetarian", allergies: ["none"], meals: 3, cuisine: "mixed",
};

test("questions come in order, body details right after age, and height and weight only after sex is answered", () => {
  assert.deepEqual(visibleSteps({}), ["hello", "name", "birth_year", "sex", "goal", "health", "injuries", "experience", "days", "minutes", "equipment", "diet", "allergies", "meals", "cuisine", "review", "done"]);
  assert.equal(nextStep("birth_year", {}), "sex"); // age comes first: nothing about a minor is asked
  assert.equal(nextStep("sex", {}), "goal");
  assert.equal(nextStep("sex", { sex: "male" }), "body");
  assert.equal(prevStep("goal", { sex: "male" }), "body");
  assert.equal(prevStep("hello", {}), "hello");
  assert.equal(nextStep("done", {}), "done");
});

test("each required question blocks until it is answered", () => {
  for (const step of ["birth_year", "goal", "health", "injuries", "experience", "days", "minutes", "equipment", "diet", "allergies", "meals", "cuisine"] as const) {
    assert.ok(stepError(step, {}, YEAR), step);
    assert.equal(stepError(step, full, YEAR), null, step);
  }
});

test("name, sex, and height and weight can be skipped, but not left half filled or out of range", () => {
  for (const step of ["name", "sex", "body"] as const) assert.equal(stepError(step, {}, YEAR), null, step);
  assert.ok(stepError("name", { name: "x".repeat(41) }, YEAR));
  assert.ok(stepError("body", { height_cm: 170 }, YEAR));
  assert.ok(stepError("body", { height_cm: 500, weight_kg: 60 }, YEAR));
  assert.ok(stepError("body", { height_cm: 170, weight_kg: 20 }, YEAR));
});

test("training days must be two to six different weekdays, and notes stay short", () => {
  assert.ok(stepError("days", { days: [1] }, YEAR));
  assert.ok(stepError("days", { days: [1, 2, 3, 4, 5, 6, 7] }, YEAR));
  assert.equal(stepError("days", { days: [2, 5] }, YEAR), null);
  assert.ok(stepError("injuries", { injuries: ["knee"], injury_note: "x".repeat(201) }, YEAR));
  assert.ok(stepError("allergies", { allergies: ["dairy"], dislikes: "x".repeat(201) }, YEAR));
});

test("only adults continue", () => {
  assert.equal(isMinor(YEAR - 17, YEAR), true);
  assert.equal(isMinor(YEAR - 18, YEAR), false);
  assert.ok(stepError("birth_year", { birth_year: YEAR - 17 }, YEAR));
  assert.ok(stepError("birth_year", { birth_year: 1900 }, YEAR));
});

test("health answers are reduced to two results", () => {
  assert.deepEqual(healthFlags([]), { training_caution: false, see_professional: false });
  for (const id of ["a", "b"]) assert.deepEqual(healthFlags([id]), { training_caution: true, see_professional: false }, id);
  for (const id of ["c", "e"]) assert.deepEqual(healthFlags([id]), { training_caution: false, see_professional: true }, id);
  assert.deepEqual(healthFlags(["d"]), { training_caution: true, see_professional: true });
});

test("'none' cannot be chosen together with anything else", () => {
  assert.deepEqual(toggleChoice([], "knee"), ["knee"]);
  assert.deepEqual(toggleChoice(["knee"], "knee"), []);
  assert.deepEqual(toggleChoice(["knee", "hip"], "none"), ["none"]);
  assert.deepEqual(toggleChoice(["none"], "hip"), ["hip"]);
});

test("the eating goal follows the training goal unless changed on the review", () => {
  assert.equal(eatingGoal({ goal: "muscle" }), "gain");
  assert.equal(eatingGoal({ goal: "fat_loss" }), "lose");
  assert.equal(eatingGoal({ goal: "strength" }), "maintain");
  assert.equal(eatingGoal({ goal: "fitness" }), "maintain");
  assert.equal(eatingGoal({ goal: "muscle", eating_goal: "maintain" }), "maintain");
});

test("a nutrition profile is written only with sex, height and weight", () => {
  assert.deepEqual(nutritionRow(full), { birth_year: 1995, sex: "female", height_cm: 165, weight_kg: 60, goal: "gain", diet: "vegetarian", see_professional: false });
  for (const key of ["sex", "height_cm", "weight_kg"] as const) assert.equal(nutritionRow({ ...full, [key]: undefined }), null, key);
});

test("setup resumes where the user left, at the first gap, or at the review", () => {
  assert.equal(resumeStep(null, YEAR), "hello");
  assert.equal(resumeStep({ status: "skipped", step: "days", answers: full }, YEAR), "days");
  assert.equal(resumeStep({ status: "in_progress", step: "nonsense", answers: { ...full, goal: undefined } }, YEAR), "goal");
  assert.equal(resumeStep({ status: "completed", step: "done", answers: full }, YEAR), "review");
  assert.equal(resumeStep({ status: "skipped", step: "hello", answers: {} }, YEAR), "hello");
  assert.equal(firstUnanswered(full, YEAR), null);
  assert.equal(firstUnanswered({ ...full, meals: undefined }, YEAR), "meals");
});

test("a saved step that lies beyond a gap goes back to the gap", () => {
  assert.equal(resumeStep({ status: "in_progress", step: "meals", answers: { ...full, goal: undefined } }, YEAR), "goal");
});

test("only people who never decided are sent into setup", () => {
  assert.equal(gate(null, false), "welcome");
  assert.equal(gate({ status: "in_progress" }, false), "welcome");
  assert.equal(gate({ status: "skipped" }, false), "card");
  assert.equal(gate({ status: "completed" }, false), "none");
  assert.equal(gate(null, true), "none"); // a missing table or a failed request never traps anyone
});

test("the review shows every answer in plain words, and health only as results", () => {
  const rows = reviewRows({ ...full, injuries: ["knee"], injury_note: "old sprain", training_caution: true });
  const value = (step: string) => rows.filter((r) => r.step === step).map((r) => r.value).join(" ");
  assert.equal(value("goal"), "Build muscle");
  assert.equal(value("days"), "Mon, Wed");
  assert.match(value("injuries"), /Knee.*old sprain/);
  assert.match(value("health"), /doctor/i);
  assert.equal(reviewRows({}).find((r) => r.step === "sex")?.value, "Skipped");
});

test("Via stays calm on personal questions and never reacts to them", () => {
  const busy = { busy: true, invalid: true, newSection: true };
  for (const step of ["health", "injuries", "sex", "body"] as const) assert.equal(viaMood(step, busy), "idle", step);
  assert.equal(viaMood("days", { busy: true, invalid: false, newSection: false }), "thinking");
  assert.equal(viaMood("days", { busy: false, invalid: true, newSection: false }), "unsure");
  assert.equal(viaMood("experience", { busy: false, invalid: false, newSection: true }), "happy");
  assert.equal(viaMood("days", { busy: false, invalid: false, newSection: false }), "idle");
});

const profile = { birth_year: 1990, sex: "male" as const, height_cm: "180.0", weight_kg: "82.5", goal: "lose" as const, diet: "vegan" as const, see_professional: false };

test("after setup, the nutrition profile wins, so an older answer never overwrites a newer weight", () => {
  const out = mergeProfile(full, profile, true);
  assert.equal(out.weight_kg, 82.5);
  assert.equal(out.height_cm, 180);
  assert.equal(out.diet, "vegan");
  assert.equal(eatingGoal(out), "lose");
  assert.deepEqual(out.days, full.days);
  assert.equal(mergeProfile(full, null, true), full);
});

test("during setup, the profile only fills what is not answered yet", () => {
  const out = mergeProfile({ weight_kg: 60 }, profile, false);
  assert.equal(out.weight_kg, 60);
  assert.equal(out.height_cm, 180);
});

test("a health flag already on the profile is never silently cleared", () => {
  const flagged = { ...profile, see_professional: true };
  assert.equal(mergeProfile(full, flagged, true).see_professional, true);
  assert.equal(mergeProfile({}, flagged, false).see_professional, undefined); // the health check is still asked
});

test("only a first-time user is ever 'in progress'; skipping or finishing sticks", () => {
  assert.equal(savedStatus(null, "continue"), "in_progress");
  assert.equal(savedStatus("in_progress", "continue"), "in_progress");
  assert.equal(savedStatus("skipped", "continue"), "skipped");
  assert.equal(savedStatus("completed", "continue"), "completed");
  assert.equal(savedStatus(null, "later"), "skipped");
  assert.equal(savedStatus("completed", "later"), "completed");
  assert.equal(savedStatus("skipped", "finish"), "completed");
});

test("the route shows the four parts in order, with how far each has been walked", () => {
  const at = (step: Parameters<typeof routeStops>[0]) => routeStops(step, { sex: "male" }).map((s) => `${s.section}:${s.done}/${s.total}`);
  assert.deepEqual(at("name"), ["You:1/5", "Health:0/2", "Training:0/4", "Food:0/4"]);
  assert.deepEqual(at("injuries"), ["You:5/5", "Health:2/2", "Training:0/4", "Food:0/4"]);
  assert.deepEqual(at("review"), ["You:5/5", "Health:2/2", "Training:4/4", "Food:4/4"]);
  assert.equal(routeStops("hello", {})[0].done, 0);
});

test("personal questions are marked, so Via holds still on them", () => {
  for (const step of ["sex", "body", "health", "injuries"] as const) assert.equal(isSensitive(step), true, step);
  for (const step of ["name", "goal", "days", "cuisine"] as const) assert.equal(isSensitive(step), false, step);
});

test("Via's hands follow the moment", () => {
  assert.equal(viaPose("hello", "idle"), "wave");
  assert.equal(viaPose("goal", "idle"), "point");
  assert.equal(viaPose("days", "happy"), "point");
  assert.equal(viaPose("days", "thinking"), "think");
  assert.equal(viaPose("days", "unsure"), "open");
  assert.equal(viaPose("review", "happy"), "open");
  assert.equal(viaPose("done", "happy"), "cheer");
});

test("on personal questions Via's hands stay folded, whatever is happening", () => {
  for (const step of ["sex", "body", "health", "injuries"] as const)
    for (const mood of ["idle", "happy", "unsure", "thinking"] as const) assert.equal(viaPose(step, mood), "rest", `${step} ${mood}`);
});
