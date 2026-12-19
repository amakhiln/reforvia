/** The plan huddle screen's rules: who may start one, how the stream builds the thread, and how a waiting card comes
 * back after a reload. Type imports only, so it is unit-testable. */
import type { CoachEvent, CoachProposal, DayPreview, PlanTargets } from "./coach";
import type { Answers, IntakeRow } from "./intake";

export type Speaker = "via" | "coach" | "nutrition";
export type HuddleLine = { who: Speaker | "you"; text: string };
export type Huddle = {
  lines: HuddleLine[];
  card: CoachProposal | null;
  cardAt: number; // the card is drawn after this many lines
  thinking: Speaker | null;
};

export const EMPTY: Huddle = { lines: [], card: null, cardAt: 0, thinking: null };

/** Mirrors the gate in agent/coach/huddle.py, which is the one that counts. The doctor rule comes first. */
export function canHuddle(row: IntakeRow | null): "ok" | "finish_setup" | "see_doctor" {
  const a = row?.answers;
  if (a?.training_caution === true) return "see_doctor";
  return row?.status === "completed" && a?.training_caution === false && typeof a.see_professional === "boolean" ? "ok" : "finish_setup";
}

/** The answers a plan is built from, or that decide whether there may be one. */
const PLAN_ANSWERS = ["goal", "look", "experience", "days", "session_minutes", "equipment", "injuries", "injury_note", "training_caution", "see_professional"] as const;

/** True when a card still waiting was drawn up from answers that no longer hold. */
export function planAnswersChanged(before: Answers, after: Answers): boolean {
  const key = (a: Answers) => JSON.stringify(PLAN_ANSWERS.map((k) => (Array.isArray(a[k]) ? [...(a[k] as unknown[])].sort() : (a[k] ?? ""))));
  return key(before) !== key(after);
}

export function step(h: Huddle, e: CoachEvent): Huddle {
  switch (e.type) {
    case "thinking":
      return { ...h, thinking: e.who };
    case "line":
      return { ...h, thinking: null, lines: [...h.lines, { who: e.who, text: e.text }] };
    case "proposal":
      return { ...h, thinking: null, card: e.proposal, cardAt: h.lines.length };
    case "done":
    case "error":
      return { ...h, thinking: null };
    default:
      return h;
  }
}

/** The recent thread (not Via's fixed lines) that the service reads as what has been said, so a Coach question or answer
 * that never reached a card is still remembered. */
export const historyOf = (h: Huddle) => h.lines.filter((l) => l.who !== "via").slice(-10);

/** What the user typed, shown at once. */
export const said = (h: Huddle, text: string): Huddle => ({ ...h, lines: [...h.lines, { who: "you", text }] });

/** Nutrition can be asked only if it took part; it sits out when the health check says so. */
export const nutritionSpoke = (h: Huddle) => h.lines.some((l) => l.who === "nutrition");

export type StoredCard = {
  id: string;
  kind: string;
  status: string;
  summary: string;
  preview: string[];
  expires_at: string;
  payload: { view?: DayPreview[]; targets?: PlanTargets | null; transcript?: unknown[] } | null;
};

const WHO = ["via", "coach", "nutrition", "you"];
const isLine = (x: unknown): x is HuddleLine => {
  const l = x as Partial<HuddleLine> | null;
  return Boolean(l) && WHO.includes(l!.who as string) && typeof l!.text === "string";
};

/** The huddle behind a card that still waits for an answer, or null if there is none to show. */
export function restore(row: StoredCard | null, now = Date.now()): Huddle | null {
  if (!row || row.kind !== "new_plan" || row.status !== "pending" || !(Date.parse(row.expires_at) > now)) return null;
  const lines = (row.payload?.transcript ?? []).filter(isLine);
  const { id, summary, preview, expires_at } = row;
  const card: CoachProposal = { id, kind: "new_plan", summary, preview, expires_at, status: "pending", view: row.payload?.view, targets: row.payload?.targets };
  return { lines, card, cardAt: lines.length, thinking: null };
}
