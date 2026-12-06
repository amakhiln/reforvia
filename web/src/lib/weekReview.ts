import { localISO } from "./dates.ts";
import type { WeeklySummary } from "@/lib/types";

type Stats = WeeklySummary["stats"];

export type DayState = "trained" | "extra" | "missed" | "skipped" | "rest";

/** The seven days from `first` (1 = Monday, 7 = Sunday): trained on a planned day, trained on an unplanned day, planned but
 *  skipped, or rest. `missed` is the planned days really skipped (a session moved to another day is not a miss); older
 *  reviews lack it. */
export function weekCells(
  trained: number[] = [],
  planned: number[] = [],
  missed: number[] = planned,
  skipped: number[] = [],
  first = 1,
): { day: number; state: DayState }[] {
  return Array.from({ length: 7 }, (_, i) => ((first - 1 + i) % 7) + 1).map((day) => ({
    day,
    state: trained.includes(day)
      ? planned.includes(day)
        ? "trained"
        : "extra"
      : skipped.includes(day)
        ? "skipped"
        : missed.includes(day)
          ? "missed"
          : "rest",
  }));
}

/** Reviews written from December 2026 start on a Sunday; older ones on a Monday. */
export function firstDayOf(weekStart: string | undefined): number {
  if (!weekStart) return 1;
  const [y, m, d] = weekStart.split("-").map(Number);
  return new Date(y, m - 1, d).getDay() === 0 ? 7 : 1;
}

/** The Sunday that starts the Sunday-to-Saturday week that has just finished, in the device's time (as the service does
 *  in its own: the two agree where the device is in the same zone, which is the case for the one user today). */
export function reviewWeekStart(now: Date): string {
  const start = new Date(now);
  start.setDate(now.getDate() - (now.getDay() + 7));
  return localISO(start);
}

/** The week whose review should exist by now but does not, or null. */
export function reviewDue(starts: string[], now: Date): string | null {
  const due = reviewWeekStart(now);
  return starts.includes(due) ? null : due;
}

export type Win = { exercise: string; label: string; from: number; to: number; unit: string };

/** Lifts that beat their old estimated 1RM, then lifts that went heavier than last week. */
export function wins(lifts: Stats["lifts"] = [], max = 4): Win[] {
  const out: Win[] = [];
  for (const l of lifts) {
    if (l.new_best && l.best_e1rm_kg != null && l.prior_best_e1rm_kg != null) {
      out.push({ exercise: l.exercise, label: "Estimated 1RM", from: l.prior_best_e1rm_kg, to: l.best_e1rm_kg, unit: "kg" });
    }
  }
  for (const l of lifts) {
    const already = out.some((w) => w.exercise === l.exercise);
    if (!already && l.top_load_kg != null && l.last_week_top_load_kg != null && l.top_load_kg > l.last_week_top_load_kg) {
      out.push({ exercise: l.exercise, label: "Top load", from: l.last_week_top_load_kg, to: l.top_load_kg, unit: "kg" });
    }
  }
  return out.slice(0, max);
}
