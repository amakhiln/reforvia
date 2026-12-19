/** Which part of the body an exercise trains, in plain words: the library only says "Lats" or "Chest", so the name of the
 * exercise decides the part within an area (a row hits the mid back, a pulldown the lats and upper back). */
export type Focus = { area: string; part: string };

const MUSCLES: [RegExp, Focus][] = [
  [/lat(issimus|s)?\b|teres/i, { area: "Back", part: "Lats" }],
  [/trapez|\btraps?\b/i, { area: "Back", part: "Upper back" }],
  [/rhomboid/i, { area: "Back", part: "Mid back" }],
  [/erector|lower back|quadratus/i, { area: "Back", part: "Lower back" }],
  [/pector|chest/i, { area: "Chest", part: "Chest" }],
  [/serratus/i, { area: "Chest", part: "Side ribs" }],
  [/delt|shoulder|supraspinatus/i, { area: "Shoulders", part: "Shoulders" }],
  [/bicep|brachialis/i, { area: "Arms", part: "Biceps" }],
  [/tricep/i, { area: "Arms", part: "Triceps" }],
  [/quad/i, { area: "Legs", part: "Quads" }],
  [/hamstring/i, { area: "Legs", part: "Hamstrings" }],
  [/glute/i, { area: "Legs", part: "Glutes" }],
  [/calves|calf|soleus/i, { area: "Legs", part: "Calves" }],
  [/\babs\b|abdominis|obliq|core/i, { area: "Core", part: "Abs" }],
];

/** Refinements by exercise name, first match wins per area. */
const BY_NAME: [RegExp, string, string][] = [
  [/pull[- ]?down|pull[- ]?up|chin[- ]?up|pullover/i, "Back", "Lats and upper back"],
  [/face pull|reverse (fly|flye|pec)|rear (delt|fly|flye)/i, "Back", "Upper back and rear shoulders"],
  [/shrug/i, "Back", "Upper back (traps)"],
  [/back extension|hyperextension|good ?morning|superman/i, "Back", "Lower back"],
  [/\brow/i, "Back", "Mid back and lats"],
  [/incline/i, "Chest", "Upper chest"],
  [/decline|dip/i, "Chest", "Lower chest"],
  [/fly|flye|cross[- ]?over|pec deck|press|push[- ]?up/i, "Chest", "Mid chest"],
  [/lateral raise|side raise/i, "Shoulders", "Side shoulders"],
  [/overhead|shoulder press|military|arnold/i, "Shoulders", "Front and side shoulders"],
  [/front raise/i, "Shoulders", "Front shoulders"],
];

/** One entry per body area, in the order the library lists them. Empty when the library has no muscles for the exercise. */
export function focusOf(name: string, mainMuscles: string | null | undefined): Focus[] {
  const found = new Map<string, string[]>();
  for (const token of (mainMuscles ?? "").split(/[,;]/).map((t) => t.trim()).filter(Boolean)) {
    const hit = MUSCLES.find(([rx]) => rx.test(token));
    if (!hit) continue;
    const parts = found.get(hit[1].area) ?? [];
    if (!parts.includes(hit[1].part)) found.set(hit[1].area, [...parts, hit[1].part]);
  }
  const refined = new Set<string>();
  for (const [rx, area, part] of BY_NAME) {
    if (found.has(area) && !refined.has(area) && rx.test(name)) {
      found.set(area, [part]);
      refined.add(area);
    }
  }
  return [...found].map(([area, parts]) => ({ area, part: parts.join(", ") }));
}
