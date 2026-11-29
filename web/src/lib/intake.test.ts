import test from "node:test";
import assert from "node:assert/strict";
import {
  eatingGoal, firstUnanswered, gate, healthFlags, isMinor, nextStep, nutritionRow, prevStep, resumeStep, reviewRows,
  AUTO_ADVANCE, afterEdit, cleanAnswers, goalOptions, lookOrder, looksHidden, pastSteps, suggestion, tipsFor,
  isSensitive, mergeProfile, routeStops, savedStatus, viaPose, stepError, toggleChoice, viaMood, visibleSteps, type Answers,
} from "./intake.ts";

const YEAR = 2026;
const full: Answers = {
  name: "Sam", birth_year: 1995, goal: "muscle", training_caution: false, see_professional: false, injuries: ["none"],
  sex: "female", height_cm: 165, weight_kg: 60, experience: "new", days: [1, 3], session_minutes: 45, equipment: ["gym"],
  diet: "vegetarian", allergies: ["none"], meals: 3, cuisine: "mixed",
};

test("questions come in order, the health check before any look, and height and weight only after sex", () => {
  assert.deepEqual(visibleSteps({}), ["hello", "name", "birth_year", "sex", "health", "goal", "look", "injuries", "experience", "days", "minutes", "equipment", "diet", "allergies", "meals", "cuisine", "review", "done"]);
  assert.equal(nextStep("birth_year", {}), "sex"); // age comes first: nothing about a minor is asked
  assert.equal(nextStep("sex", {}), "health");
  assert.equal(nextStep("sex", { sex: "male" }), "body");
  assert.equal(prevStep("health", { sex: "male" }), "body");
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
  assert.deepEqual(at("name"), ["You:1/4", "Health:0/1", "Goal:0/2", "Training:0/5", "Food:0/4"]);
  assert.deepEqual(at("look"), ["You:4/4", "Health:1/1", "Goal:2/2", "Training:0/5", "Food:0/4"]);
  assert.deepEqual(at("review"), ["You:4/4", "Health:1/1", "Goal:2/2", "Training:5/5", "Food:4/4"]);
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

test("looks are offered only when the health check flags nothing", () => {
  assert.equal(looksHidden({}), false);
  assert.equal(looksHidden({ training_caution: true }), true);
  assert.equal(looksHidden({ see_professional: true }), true);
  assert.ok(!visibleSteps({ training_caution: true }).includes("look"));
  assert.ok(visibleSteps({ training_caution: false, see_professional: false }).includes("look"));
});

test("with no calorie targets, only strength and fitness goals are offered", () => {
  assert.deepEqual(goalOptions({ see_professional: true }).map((g) => g.id), ["strength", "fitness"]);
  assert.equal(goalOptions({}).length, 4);
  assert.ok(stepError("goal", { goal: "fat_loss", see_professional: true }, YEAR));
  assert.equal(firstUnanswered({ ...full, goal: "fat_loss", see_professional: true }, YEAR), "goal");
});

test("a look is optional, and removed once it is hidden", () => {
  assert.equal(stepError("look", {}, YEAR), null);
  assert.ok(stepError("look", { look: "giant" as never }, YEAR));
  assert.equal(cleanAnswers({ ...full, look: "vtaper" }).look, "vtaper");
  assert.equal(cleanAnswers({ ...full, look: "vtaper", training_caution: true }).look, undefined);
});

test("cleaning drops empty text, and height and weight without sex", () => {
  const out = cleanAnswers({ name: "  ", sex: undefined, height_cm: 170, weight_kg: 70, dislikes: "" });
  assert.deepEqual(out, {});
});

test("sex only changes the order of the looks", () => {
  assert.equal(lookOrder("female")[0].id, "hourglass");
  assert.equal(lookOrder("male")[0].id, "vtaper");
  assert.deepEqual(lookOrder("female").map((l) => l.id).sort(), lookOrder(undefined).map((l) => l.id).sort());
});

test("tips are fixed text, with the waist figure worked out from the height", () => {
  const tips = tipsFor({ look: "vtaper", height_cm: 175, weight_kg: 75 });
  assert.equal(tips.length, 2);
  assert.match(tips[0].text, /shoulders/i);
  assert.match(tips[1].text, /under 87\.5 cm/);
  assert.match(tips[1].basis, /NICE/);
  assert.doesNotMatch(tipsFor({ look: "vtaper" })[1].text, /\d cm/); // no height, no figure
  assert.doesNotMatch(tips.map((t) => t.text).join(" "), /perfect|ideal/i);
});

test("the waist guidance is left out where it does not apply, and there are no tips without a look", () => {
  assert.equal(tipsFor({ look: "strong", height_cm: 170, weight_kg: 110 }).length, 1); // BMI 38: the guidance covers under 35
  assert.deepEqual(tipsFor({ look: "none" }), []);
  assert.deepEqual(tipsFor({}), []);
  assert.deepEqual(tipsFor({ look: "vtaper", see_professional: true }), []);
});

test("a typed answer becomes a checked suggestion on its own question", () => {
  assert.deepEqual(suggestion("weight_kg", 70, {}, YEAR), { step: "body", patch: { weight_kg: 70 }, label: "Weight: 70 kg" });
  assert.deepEqual(suggestion("days", [1, 5], {}, YEAR), { step: "days", patch: { days: [1, 5] }, label: "Training days: Mon, Fri" });
  assert.equal(suggestion("goal", "muscle", {}, YEAR)?.label, "Goal: Build muscle");
  assert.equal(suggestion("injury_note", "old sprain", {}, YEAR)?.step, "injuries");
  assert.equal(suggestion("birth_year", YEAR - 12, {}, YEAR)?.step, "birth_year"); // kept so the under-18 rule can apply
});

test("a suggestion that is unsafe, unknown or out of range is dropped", () => {
  const no = (field: string, value: unknown, a: Answers = {}) => assert.equal(suggestion(field, value, a, YEAR), null, `${field}=${String(value)}`);
  no("training_caution", false);
  no("see_professional", false);
  no("look", "vtaper", { training_caution: true });
  no("goal", "fat_loss", { see_professional: true });
  no("weight_kg", 700);
  no("height_cm", "tall");
  no("birth_year", 1800);
  no("days", [1]);
  no("meals", 9);
  no("anything", "x");
  no("name", { nested: true });
});

test("the thread shows the questions already passed, and single choices advance by themselves", () => {
  assert.deepEqual(pastSteps("sex", {}), ["name", "birth_year"]);
  assert.deepEqual(pastSteps("hello", {}), []);
  assert.ok(pastSteps("review", full).includes("cuisine"));
  assert.deepEqual(AUTO_ADVANCE, ["sex", "goal", "experience", "minutes", "diet", "meals", "cuisine"]);
});

test("after changing an earlier answer, the chat returns to where the user was", () => {
  assert.deepEqual(afterEdit("goal", "meals", full, YEAR), { step: "meals", returnTo: null });
  assert.deepEqual(afterEdit("days", "review", full, YEAR), { step: "review", returnTo: null });
});

test("a changed answer that opens a gap is asked about first, then the user returns", () => {
  // newly flagged: the old goal is no longer offered
  const flagged = cleanAnswers({ ...full, goal: "fat_loss", see_professional: true });
  assert.deepEqual(afterEdit("health", "meals", flagged, YEAR), { step: "goal", returnTo: "meals" });
  // sex answered for the first time: height and weight come next
  assert.deepEqual(afterEdit("sex", "meals", { ...full, weight_kg: undefined }, YEAR), { step: "body", returnTo: "meals" });
});

test("if the question the user was on has gone, they move to the one after it", () => {
  assert.deepEqual(afterEdit("health", "look", { ...full, training_caution: true }, YEAR), { step: "injuries", returnTo: null });
});
