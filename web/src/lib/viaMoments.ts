/** Via's moments around the app: fixed lines, the on-device setting and the workout summary. No imports, so it is unit-testable. */

export type ViaMode = "full" | "quiet" | "off";
export const VIA_MODES: { id: ViaMode; label: string; means: string }[] = [
  { id: "full", label: "Full", means: "Via appears, with a short line." },
  { id: "quiet", label: "Quiet", means: "Via appears without talking." },
  { id: "off", label: "Off", means: "Via stays away, except in setup." },
];
export const parseMode = (raw: string | null): ViaMode => (raw === "quiet" || raw === "off" ? raw : "full");

export const LINES = {
  awake: ["Ready when you are.", "I’m up. Ask away."],
  emptyHistory: ["Finish your first session and it shows up here.", "Start a workout from Today and it will be listed here."],
  emptyProgress: ["Log a workout and your progress shows here.", "One logged session starts your charts and personal bests."],
  emptyReviews: [
    "Your first review appears after a full week of logging. Once you’ve trained, you can also create last week’s now.",
    "After a full week of logging, your review lands here. Already trained? You can create last week’s now.",
  ],
  error: ["That didn’t work.", "Something got in the way."],
  review: ["Your week is ready.", "Here’s your week."],
} as const;
export type Moment = keyof typeof LINES;

/** The line for the nth time a moment happens; consecutive times never repeat. */
export const lineFor = (moment: Moment, turn: number): string => LINES[moment][turn % LINES[moment].length];

/** Whether this workout's estimated best beats every earlier one for the exercise. Ties and first times do not count. */
export function newBest(history: { workout_id: string; best_e1rm: number | null }[], workoutId: string): boolean {
  const mine = history.find((r) => r.workout_id === workoutId)?.best_e1rm;
  const before = history.filter((r) => r.workout_id !== workoutId && r.best_e1rm != null).map((r) => Number(r.best_e1rm));
  return mine != null && before.length > 0 && Number(mine) > Math.max(...before);
}

export type Finish = { sets: number; bests: string[] };

export function finishLine({ sets, bests }: Finish): string {
  if (sets === 0) return "Workout saved.";
  const done = `${sets} ${sets === 1 ? "set" : "sets"} done.`;
  if (bests.length === 0) return done;
  return `${done} ${bests.length === 1 ? `New best on ${bests[0]}.` : `${bests.length} new bests.`}`;
}

/** What the workout screen left for Today, if it is from today and well formed. */
export function parseFinish(raw: string | null, today: string): Finish | null {
  try {
    const f = JSON.parse(raw ?? "null") as { on?: unknown; sets?: unknown; bests?: unknown } | null;
    if (!f || f.on !== today || typeof f.sets !== "number" || !Array.isArray(f.bests) || !f.bests.every((b) => typeof b === "string")) return null;
    return { sets: f.sets, bests: f.bests as string[] };
  } catch {
    return null;
  }
}
