import { test } from "node:test";
import assert from "node:assert/strict";
import { earlierPlans, type PlanListRow } from "./plans.ts";

const plan = (id: string, more: Partial<PlanListRow> = {}): PlanListRow => ({
  id, name: "Your plan", source: "huddle", is_active: false, created_at: "2026-11-20T08:00:00Z",
  program_sessions: [{ day_of_week: 4 }, { day_of_week: 1 }, { day_of_week: 4 }], ...more,
});

test("earlier plans leave out the one in use, newest first", () => {
  const rows = [plan("old", { created_at: "2026-10-12T08:00:00Z", name: "V-Taper Split", source: "default" }), plan("now", { is_active: true }), plan("mid")];
  assert.deepEqual(earlierPlans(rows).map((p) => p.id), ["mid", "old"]);
});

test("each says where it came from and which days it trains", () => {
  const [p] = earlierPlans([plan("a")]);
  assert.deepEqual([p.name, p.from, p.days], ["Your plan", "Made in a huddle", "2 days · Mon, Thu"]);
  const [d] = earlierPlans([plan("b", { source: "default", program_sessions: [{ day_of_week: 7 }] })]);
  assert.deepEqual([d.from, d.days], ["Default program", "1 day · Sun"]);
  assert.equal(earlierPlans([plan("c", { program_sessions: [] })])[0].days, "No sessions");
});
