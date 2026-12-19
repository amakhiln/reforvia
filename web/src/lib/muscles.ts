/** Which part of each muscle an exercise trains, in plain words. The library only says "Lats", "Triceps" or "Quads", so the
 * name of the exercise decides the part (a row hits the mid back, an overhead extension the long head of the triceps). The
 * rules are common coaching knowledge, not reviewed by a trainer. */
export type Focus = { group: string; part: string };

/** How a library muscle name becomes a group and a default part. Several muscles can share a group (the back). */
const MUSCLES: [RegExp, string, string][] = [
  [/lat(issimus|s)?\b|teres/i, "Back", "Lats"],
  [/trapez|\btraps?\b/i, "Back", "Upper back"],
  [/rhomboid/i, "Back", "Mid back"],
  [/erector|lower back|quadratus/i, "Back", "Lower back"],
  [/pector|chest/i, "Chest", "Whole chest"],
  [/serratus/i, "Ribs", "Side ribs (serratus)"],
  [/delt|shoulder|supraspinatus/i, "Shoulders", "Shoulders"],
  [/bicep|brachialis/i, "Biceps", "Both heads"],
  [/tricep/i, "Triceps", "All three heads"],
  [/quad/i, "Quads", "Front of thigh"],
  [/hamstring/i, "Hamstrings", "Back of thigh"],
  [/glute/i, "Glutes", "Glutes"],
  [/calves|calf|soleus/i, "Calves", "Calves"],
  [/obliq|oblique/i, "Core", "Obliques"],
  [/\babs\b|abdominis|core/i, "Core", "Abs"],
];

/** Refinements by exercise name. The first rule that matches a group wins, so list the specific ones first. */
const BY_NAME: [RegExp, string, string, RegExp?][] = [
  // back
  [/pull[- ]?down|pull[- ]?up|chin[- ]?up|pullover/i, "Back", "Lats and upper back"],
  [/face pull|reverse (fly|flye|pec)|rear (delt|fly|flye)/i, "Back", "Upper back and rear shoulders"],
  [/shrug/i, "Back", "Upper back (traps)"],
  [/back extension|hyperextension|good ?morning|superman/i, "Back", "Lower back"],
  [/\brow/i, "Back", "Mid back and lats"],
  // chest
  [/lower chest/i, "Chest", "Lower chest"],
  [/upper chest/i, "Chest", "Upper chest"],
  [/incline|low[- ]?(to[- ]?high )?cable|low.*(fly|flye|cross)/i, "Chest", "Upper chest"],
  [/decline|dip|high[- ]?(to[- ]?low )?cable|high.*(fly|flye|cross)/i, "Chest", "Lower chest"],
  [/fly|flye|cross[- ]?over|pec deck|press|push[- ]?up/i, "Chest", "Mid chest"],
  // shoulders
  [/rear (delt|fly|flye)|reverse (fly|flye)|face pull/i, "Shoulders", "Rear shoulders"],
  [/lateral raise|side raise|upright row/i, "Shoulders", "Side shoulders"],
  [/front raise/i, "Shoulders", "Front shoulders"],
  [/overhead|shoulder press|military|arnold/i, "Shoulders", "Front and side shoulders"],
  // arms
  [/hammer|reverse|cross[- ]?body|zottman/i, "Biceps", "Brachialis and forearm"],
  [/incline|bayesian|drag|behind/i, "Biceps", "Long head (outer biceps)"],
  [/preacher|concentration|spider|scott/i, "Biceps", "Short head (inner biceps)"],
  [/overhead|french|skull|lying|pullover/i, "Triceps", "Long head (back of the upper arm)"],
  [/push[- ]?down|press[- ]?down|kickback/i, "Triceps", "Outer and inner heads"],
  // legs
  [/leg extension/i, "Quads", "Front of thigh"],
  [/squat|leg press|lunge|split|step[- ]?up|hack/i, "Quads", "Front of thigh, with glutes"],
  [/romanian|rdl|stiff|dead ?lift|good ?morning|hip hinge/i, "Hamstrings", "Back of thigh (hip hinge)"],
  [/leg curl|hamstring curl|nordic/i, "Hamstrings", "Back of thigh (knee bend)"],
  [/thrust|bridge|kickback/i, "Glutes", "Main glute muscle"],
  [/abduct|clamshell|lateral|side/i, "Glutes", "Side glutes"],
  [/squat|lunge|split|step[- ]?up|leg press/i, "Glutes", "Glutes, with quads"],
  [/seated calf|soleus/i, "Calves", "Lower calf (soleus)"],
  [/calf|donkey|standing/i, "Calves", "Upper calf (gastrocnemius)"],
  // core
  [/twist|oblique|side (bend|plank|crunch)|wood ?chop|russian/i, "Core", "Obliques (sides)"],
  [/leg raise|reverse crunch|knee raise|toes? to bar|hanging/i, "Core", "Lower abs", /Abs/],
  [/crunch|sit[- ]?up/i, "Core", "Upper abs", /Abs/],
  [/plank|dead bug|bird dog|hollow|rollout|wheel/i, "Core", "Deep core, whole trunk", /Abs/],
];

/** One entry per muscle group, in the order the library lists them. Empty when the library has no muscles for the exercise. */
export function focusOf(name: string, mainMuscles: string | null | undefined): Focus[] {
  const found = new Map<string, string[]>();
  for (const token of (mainMuscles ?? "").split(/[,;]/).map((t) => t.trim()).filter(Boolean)) {
    const hit = MUSCLES.find(([rx]) => rx.test(token));
    if (!hit) continue;
    const parts = found.get(hit[1]) ?? [];
    if (!parts.includes(hit[2])) found.set(hit[1], [...parts, hit[2]]);
  }
  const refined = new Set<string>();
  for (const [rx, group, part, onlyIf] of BY_NAME) {
    if (found.has(group) && !refined.has(group) && rx.test(name) && (!onlyIf || onlyIf.test(found.get(group)!.join(", ")))) {
      found.set(group, [part]);
      refined.add(group);
    }
  }
  return [...found].map(([group, parts]) => ({ group, part: parts.join(", ") }));
}
