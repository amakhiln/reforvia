import assert from "node:assert/strict";
import test from "node:test";
import { firstDayOf, reviewDue, reviewWeekStart, weekCells, wins } from "./weekReview.ts";

test("week cells tell trained, extra, missed and rest days apart", () => {
  const states = weekCells([1, 2, 6], [1, 2, 4]).map((c) => c.state);
  assert.deepEqual(states, ["trained", "trained", "rest", "missed", "rest", "extra", "rest"]);
});

test("a session moved to another day does not mark its usual day as skipped", () => {
  // planned Mon, Tue, Thu; Tuesday's session was done on Monday, Thursday was really skipped
  const states = weekCells([1, 3], [1, 2, 4], [4]).map((c) => c.state);
  assert.deepEqual(states, ["trained", "rest", "extra", "missed", "rest", "rest", "rest"]);
  assert.equal(weekCells([1], [1, 2], [])[1].state, "rest"); // nothing missed at all
});

test("a day marked skipped shows as skipped, unless something was trained that day", () => {
  const states = weekCells([1, 3], [1, 2, 3, 4], [4], [2, 3]).map((c) => c.state);
  assert.deepEqual(states.slice(0, 4), ["trained", "skipped", "trained", "missed"]);
});

test("wins list new bests first, then heavier loads, without repeating a lift", () => {
  const lift = (exercise: string, o: object) => ({ exercise, top_load_kg: 50, best_e1rm_kg: null, prior_best_e1rm_kg: null, last_week_top_load_kg: null, new_best: false, ...o });
  const out = wins([
    lift("Row", { top_load_kg: 60, last_week_top_load_kg: 55 }),
    lift("Lat pulldown", { new_best: true, best_e1rm_kg: 84, prior_best_e1rm_kg: 80, top_load_kg: 62, last_week_top_load_kg: 60 }),
    lift("Curl", { top_load_kg: 10, last_week_top_load_kg: 10 }),
  ]);
  assert.deepEqual(out.map((w) => [w.exercise, w.from, w.to]), [["Lat pulldown", 80, 84], ["Row", 55, 60]]);
});

test("old reviews with no lifts have no wins", () => {
  assert.deepEqual(wins(undefined), []);
});

const at = (iso: string, hour = 12) => new Date(`${iso}T${String(hour).padStart(2, "0")}:00:00`); // local time, as the browser reads it

test("the review due is the Sunday-to-Saturday week that just finished", () => {
  assert.equal(reviewWeekStart(at("2026-12-06", 0)), "2026-11-29"); // Sunday, just after midnight
  assert.equal(reviewWeekStart(at("2026-12-05", 23)), "2026-11-22"); // Saturday evening: that week is not over
  for (const day of ["2026-12-07", "2026-12-09", "2026-12-12"]) assert.equal(reviewWeekStart(at(day)), "2026-11-29");
  assert.equal(reviewWeekStart(at("2026-12-13", 1)), "2026-12-06");
  assert.equal(reviewWeekStart(at("2027-01-03", 8)), "2026-12-27"); // across the new year
});

test("a review is due until that week has one", () => {
  assert.equal(reviewDue(["2026-11-16"], at("2026-12-06")), "2026-11-29"); // an older review does not count
  assert.equal(reviewDue([], at("2026-12-06")), "2026-11-29");
  assert.equal(reviewDue(["2026-11-29", "2026-11-16"], at("2026-12-06")), null);
  assert.equal(reviewDue(["2026-11-29"], at("2026-12-13", 1)), "2026-12-06");
});

test("the day strip starts on the day the review's week starts", () => {
  assert.deepEqual(firstDayOf("2026-11-29"), 7); // a Sunday
  assert.deepEqual(firstDayOf("2026-11-16"), 1); // an older review: Monday
  assert.deepEqual(firstDayOf(undefined), 1);
  const cells = weekCells([7, 1], [1, 2], [2], [], 7);
  assert.deepEqual(cells.map((c) => c.day), [7, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(cells.slice(0, 3).map((c) => c.state), ["extra", "trained", "missed"]);
});
