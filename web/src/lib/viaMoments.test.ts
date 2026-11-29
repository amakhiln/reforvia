import test from "node:test";
import assert from "node:assert/strict";
import { LINES, finishLine, lineFor, newBest, parseFinish, parseMode, type Moment } from "./viaMoments.ts";

test("the setting is Full unless the user chose otherwise", () => {
  assert.equal(parseMode(null), "full");
  assert.equal(parseMode("quiet"), "quiet");
  assert.equal(parseMode("off"), "off");
  assert.equal(parseMode("loud"), "full");
});

test("a line is never shown twice in a row", () => {
  for (const moment of Object.keys(LINES) as Moment[]) {
    assert.ok(LINES[moment].length >= 2, moment);
    for (let turn = 0; turn < 6; turn++) assert.notEqual(lineFor(moment, turn), lineFor(moment, turn + 1), moment);
  }
});

test("no line mentions missing a day, bodies or weight", () => {
  assert.doesNotMatch(Object.values(LINES).flat().join(" "), /miss|skip|weight|body|fat|lazy|should have/i);
});

const run = (workout_id: string, best_e1rm: number | null) => ({ workout_id, best_e1rm });

test("a new best beats every earlier time the exercise was done", () => {
  assert.equal(newBest([run("a", 50), run("b", 55), run("now", 56)], "now"), true);
  assert.equal(newBest([run("a", 60), run("b", 55), run("now", 56)], "now"), false);
});

test("a tie, a first time, or a set with no estimate is not a new best", () => {
  assert.equal(newBest([run("a", 56), run("now", 56)], "now"), false);
  assert.equal(newBest([run("now", 56)], "now"), false);
  assert.equal(newBest([run("a", null), run("now", 56)], "now"), false);
  assert.equal(newBest([run("a", 50), run("now", null)], "now"), false);
  assert.equal(newBest([run("a", 50)], "now"), false);
});

test("the finish line states what was logged", () => {
  assert.equal(finishLine({ sets: 14, bests: ["Lat pulldown"] }), "14 sets done. New best on Lat pulldown.");
  assert.equal(finishLine({ sets: 1, bests: [] }), "1 set done.");
  assert.equal(finishLine({ sets: 9, bests: ["A", "B", "C"] }), "9 sets done. 3 new bests.");
  assert.equal(finishLine({ sets: 0, bests: [] }), "Workout saved.");
});

test("the finish card is shown only for today, and only if it makes sense", () => {
  const saved = JSON.stringify({ on: "2026-11-29", sets: 3, bests: ["Row"] });
  assert.deepEqual(parseFinish(saved, "2026-11-29"), { sets: 3, bests: ["Row"] });
  assert.equal(parseFinish(saved, "2026-11-30"), null);
  assert.equal(parseFinish(null, "2026-11-29"), null);
  assert.equal(parseFinish("not json", "2026-11-29"), null);
  assert.equal(parseFinish(JSON.stringify({ on: "2026-11-29", sets: "many", bests: [] }), "2026-11-29"), null);
  assert.equal(parseFinish(JSON.stringify({ on: "2026-11-29", sets: 2, bests: [5] }), "2026-11-29"), null);
});
