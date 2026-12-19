import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY, canHuddle, historyOf, nutritionSpoke, planAnswersChanged, restore, said, step, type StoredCard } from "./huddle.ts";

const answers = { training_caution: false, see_professional: false };
const row = (status: "completed" | "in_progress" | "skipped", more: object = {}) => ({ status, step: "done", answers: { ...answers, ...more } });
const card = (id: string, replaces?: string[]) => ({
  id, kind: "new_plan" as const, summary: "Your 4-day plan", preview: [], expires_at: "2027-01-01T00:00:00Z", status: "pending" as const, ...(replaces ? { replaces } : {}),
});

test("who may start a huddle", () => {
  assert.equal(canHuddle(row("completed")), "ok");
  assert.equal(canHuddle(row("completed", { see_professional: true })), "ok");
  assert.equal(canHuddle(row("completed", { training_caution: true })), "see_doctor");
  assert.equal(canHuddle(row("skipped", { training_caution: true })), "see_doctor");
  assert.equal(canHuddle(null), "finish_setup");
  assert.equal(canHuddle(row("in_progress")), "finish_setup");
  assert.equal(canHuddle(row("completed", { training_caution: undefined })), "finish_setup");
  assert.equal(canHuddle(row("completed", { see_professional: undefined })), "finish_setup");
});

test("events build the thread, and the card sits where it arrived", () => {
  let h = step(EMPTY, { type: "thinking", who: "coach" });
  assert.equal(h.thinking, "coach");
  h = step(h, { type: "line", who: "coach", text: "Here." });
  assert.deepEqual([h.thinking, h.lines.length], [null, 1]);
  h = step(h, { type: "line", who: "via", text: "Your plan." });
  h = step(h, { type: "proposal", proposal: card("a") });
  assert.deepEqual([h.card?.id, h.cardAt], ["a", 2]);
  assert.equal(nutritionSpoke(h), false);

  h = said(h, "How do I eat?");
  h = step(h, { type: "line", who: "nutrition", text: "Like this." });
  assert.deepEqual([h.card?.id, h.cardAt, h.lines.map((l) => l.who)], ["a", 2, ["coach", "via", "you", "nutrition"]]);
  assert.equal(nutritionSpoke(h), true);

  h = step(h, { type: "proposal", proposal: card("b", ["a"]) });
  assert.deepEqual([h.card?.id, h.cardAt], ["b", 4]);
});

test("a finished or failed run stops the thinking dots", () => {
  const busy = step(EMPTY, { type: "thinking", who: "nutrition" });
  assert.equal(step(busy, { type: "done" }).thinking, null);
  assert.equal(step(busy, { type: "error", message: "x" }).thinking, null);
});

const stored: StoredCard = {
  id: "a",
  kind: "new_plan",
  status: "pending",
  summary: "Your 4-day plan",
  preview: ["+ Mon"],
  expires_at: "2026-12-06T00:00:00Z",
  payload: {
    view: [{ session: "Mon · Upper A", rows: [] }],
    targets: { calories: 2300, protein_g: 140, fat_g: 70, carbs_g: 250 },
    transcript: [{ who: "via", text: "Hi" }, { who: "you", text: "Swap?" }, { who: "stranger", text: "no" }, { who: "coach" }],
  },
};
const NOW = Date.parse("2026-11-30T00:00:00Z");

test("a waiting card comes back with its conversation", () => {
  const h = restore(stored, NOW)!;
  assert.deepEqual(h.lines, [{ who: "via", text: "Hi" }, { who: "you", text: "Swap?" }]);
  assert.deepEqual([h.card?.id, h.card?.status, h.cardAt], ["a", "pending", 2]);
  assert.equal(h.card?.view?.[0].session, "Mon · Upper A");
  assert.equal(h.card?.targets?.calories, 2300);
});

test("nothing is restored from an old, decided or different card", () => {
  assert.equal(restore(null, NOW), null);
  assert.equal(restore({ ...stored, expires_at: "2026-11-29T00:00:00Z" }, NOW), null);
  assert.equal(restore({ ...stored, status: "applied" }, NOW), null);
  assert.equal(restore({ ...stored, kind: "plan_change" }, NOW), null);
});

test("a waiting card is out of date once anything it was built from changes", () => {
  const base = { goal: "muscle" as const, days: [1, 3], injuries: ["none"], equipment: ["gym"], session_minutes: 45, training_caution: false, see_professional: false };
  assert.equal(planAnswersChanged(base, { ...base }), false);
  assert.equal(planAnswersChanged(base, { ...base, days: [3, 1], name: "Asha", diet: "vegan", meals: 4, injury_note: "" }), false);
  for (const change of [
    { injuries: ["knee"] }, { injury_note: "sore" }, { equipment: ["dumbbells"] }, { days: [1, 4] }, { session_minutes: 60 }, { goal: "strength" as const },
    { experience: "new" as const }, { look: "vtaper" as const }, { training_caution: true }, { see_professional: true },
  ])
    assert.equal(planAnswersChanged(base, { ...base, ...change }), true, JSON.stringify(change));
  assert.equal(planAnswersChanged(base, {}), true); // answers deleted
});

test("the service is told what was said, not Via's fixed lines, and only the recent part", () => {
  const lines = Array.from({ length: 14 }, (_, i) => ({ who: (i % 2 ? "coach" : "you") as "coach" | "you", text: `line ${i}` }));
  const h = { ...EMPTY, lines: [{ who: "via" as const, text: "Got your answers" }, ...lines] };
  const sent = historyOf(h);
  assert.equal(sent.length, 10);
  assert.ok(sent.every((l) => l.who !== "via"));
  assert.equal(sent[9].text, "line 13");
});
