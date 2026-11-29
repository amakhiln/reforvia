/** The user's plans other than the one in use, as the Plan screen lists them. */
import { DAY_NAMES } from "./dates.ts";

export type PlanListRow = {
  id: string;
  name: string;
  source: string; // "default" or "huddle"
  is_active: boolean;
  created_at: string;
  program_sessions: { day_of_week: number }[];
};

export type EarlierPlan = { id: string; name: string; from: string; days: string; created_at: string };

function daysLine(sessions: PlanListRow["program_sessions"]): string {
  const days = [...new Set(sessions.map((s) => s.day_of_week))].sort((a, b) => a - b);
  if (!days.length) return "No sessions";
  return `${days.length} ${days.length === 1 ? "day" : "days"} · ${days.map((d) => DAY_NAMES[d - 1].slice(0, 3)).join(", ")}`;
}

export const earlierPlans = (rows: PlanListRow[]): EarlierPlan[] =>
  rows
    .filter((p) => !p.is_active)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((p) => ({
      id: p.id,
      name: p.name,
      from: p.source === "huddle" ? "Made in a huddle" : "Default program",
      days: daysLine(p.program_sessions),
      created_at: p.created_at,
    }));
