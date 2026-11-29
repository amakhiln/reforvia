/** The rules of the setup questions Via asks: order, validation, safety results and what gets saved. No imports, so it is
 * unit-testable. agent/coach/intake.py repeats the answer choices, to turn a saved row into prompt text. */

export type StepId =
  | "hello" | "name" | "birth_year" | "sex" | "body" | "health" | "goal" | "look" | "injuries"
  | "experience" | "days" | "minutes" | "equipment" | "diet" | "allergies" | "meals" | "cuisine"
  | "review" | "done";

export type Sex = "female" | "male";
export type Goal = "muscle" | "fat_loss" | "strength" | "fitness";
export type EatingGoal = "lose" | "maintain" | "gain";
export type Diet = "any" | "vegetarian" | "eggetarian" | "vegan";
export type Experience = "new" | "some" | "experienced";
export type Cuisine = "south" | "north" | "mixed" | "other";
export type Look = "vtaper" | "hourglass" | "athletic" | "strong" | "none";

export type Answers = {
  name?: string;
  birth_year?: number;
  goal?: Goal;
  look?: Look; // never kept when the health check flags anything
  training_caution?: boolean;
  see_professional?: boolean;
  injuries?: string[];
  injury_note?: string;
  sex?: Sex;
  height_cm?: number;
  weight_kg?: number;
  eating_goal?: EatingGoal; // only when changed on the review
  experience?: Experience;
  days?: number[]; // ISO weekdays, 1 = Monday
  session_minutes?: number;
  equipment?: string[];
  diet?: Diet;
  allergies?: string[];
  allergy_note?: string;
  dislikes?: string;
  meals?: number;
  cuisine?: Cuisine;
};

export type IntakeStatus = "in_progress" | "completed" | "skipped";
export type IntakeRow = { status: IntakeStatus; step: string; answers: Answers };

export type Option<T> = { id: T; label: string };
const options = <T extends string | number>(...pairs: [T, string][]): Option<T>[] => pairs.map(([id, label]) => ({ id, label }));

export const GOALS = options<Goal>(["muscle", "Build muscle"], ["fat_loss", "Lose fat"], ["strength", "Get stronger"], ["fitness", "Stay fit"]);
export const EATING_GOALS = options<EatingGoal>(["lose", "Lose"], ["maintain", "Maintain"], ["gain", "Gain"]);
export const SEXES = options<Sex>(["female", "Female"], ["male", "Male"]);
export const INJURIES = options<string>(
  ["shoulder", "Shoulder"], ["elbow", "Elbow"], ["wrist", "Wrist"], ["lower_back", "Lower back"], ["hip", "Hip"], ["knee", "Knee"], ["ankle", "Ankle"], ["none", "None"],
);
export const EXPERIENCE = options<Experience>(["new", "New to training"], ["some", "Under 2 years"], ["experienced", "2 years or more"]);
export const WEEKDAYS = options<number>([1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [7, "Sun"]);
export const MINUTES = options<number>([30, "30 min"], [45, "45 min"], [60, "60 min"], [75, "75+ min"]);
export const EQUIPMENT = options<string>(
  ["gym", "Full gym"], ["machines", "Machines"], ["barbell", "Barbell"], ["dumbbells", "Dumbbells"], ["bands", "Resistance bands"], ["pullup", "Pull-up bar"], ["bodyweight", "Bodyweight only"],
);
export const DIETS = options<Diet>(["any", "No restriction"], ["vegetarian", "Vegetarian"], ["eggetarian", "Eggetarian"], ["vegan", "Vegan"]);
export const ALLERGIES = options<string>(
  ["dairy", "Dairy"], ["gluten", "Gluten"], ["tree_nuts", "Tree nuts"], ["peanuts", "Peanuts"], ["soy", "Soy"], ["egg", "Egg"], ["fish", "Fish"], ["shellfish", "Shellfish"], ["none", "None"],
);
export const MEALS = options<number>([2, "2"], [3, "3"], [4, "4"], [5, "5"]);
export const CUISINES = options<Cuisine>(["south", "South Indian"], ["north", "North Indian"], ["mixed", "Mixed"], ["other", "Other"]);

/** Health check. Only the two results of these are ever saved, never which one was ticked. */
export const HEALTH = [
  { id: "a", text: "A heart condition or high blood pressure" },
  { id: "b", text: "Chest pain, dizziness or fainting when you are active" },
  { id: "c", text: "Diabetes, kidney disease, a medical food allergy or another condition that affects what you eat" },
  { id: "d", text: "Pregnant or breastfeeding" },
  { id: "e", text: "An eating disorder, now or in the past" },
] as const;

/** Looks to train toward. `attention` is the extra work each one asks for; `how` is its fixed tip. */
export const LOOKS: (Option<Look> & { attention: string; how: string })[] = [
  { id: "vtaper", label: "V-taper", attention: "Shoulders, back, upper chest", how: "A V shape comes from building your shoulders and upper back. Many people also need to lose some fat for it to show." },
  { id: "hourglass", label: "Hourglass", attention: "Glutes, shoulders, upper back", how: "This look comes from building your glutes, shoulders and upper back. Your hips and ribcage set the base shape." },
  { id: "athletic", label: "Athletic", attention: "All round, core, some cardio", how: "An athletic look comes from balanced full-body strength, with regular cardio." },
  { id: "strong", label: "Strong", attention: "Heavy compound lifts", how: "Building size and strength takes heavy compound lifts, enough food and patience." },
  { id: "none", label: "No particular look, just fitter", attention: "", how: "" },
];

/** Shown only when asked for, and only for the V-taper. A style target, never advice. */
export const RATIO_TIP = {
  text: "Some lifters aim for shoulders about 1.6 times the waist, measured around.",
  basis: "A popular style target, not a health standard. Bone structure sets limits, and you never need to reach it.",
};

/** Choosing one of these is the whole answer, so the chat moves on by itself. */
export const AUTO_ADVANCE: StepId[] = ["sex", "goal", "experience", "minutes", "diet", "meals", "cuisine"];

export const NAME_MAX = 40;
export const NOTE_MAX = 200;

export const STEPS: Record<StepId, { section: string; title: string; why: string }> = {
  hello: { section: "", title: "Hi, I’m Via", why: "" },
  name: { section: "You", title: "What should I call you?", why: "Only so we can greet you by name. Leave it empty if you like." },
  birth_year: { section: "You", title: "What year were you born?", why: "Setup is for adults, and age is part of the calorie estimate." },
  sex: { section: "You", title: "Your sex", why: "Used only in the equation that estimates calories. You can skip it, and you won’t get calorie targets." },
  body: { section: "You", title: "Height and weight", why: "Used to estimate your daily calories and protein. You can skip this, and you won’t get calorie targets." },
  health: { section: "Health", title: "A quick health check", why: "So the app knows when to point you to a doctor first. Only the result is saved, not which line you answered yes to." },
  goal: { section: "Goal", title: "What’s your main goal?", why: "It shapes your training and your eating targets." },
  look: { section: "Goal", title: "Which look are you training toward?", why: "It decides which muscles get extra work. There’s no correct answer, and you can skip it." },
  injuries: { section: "Training", title: "Any painful or injured areas?", why: "So exercises that load a sore area can be avoided." },
  experience: { section: "Training", title: "How long have you been training?", why: "Newer lifters do better with simpler sessions." },
  days: { section: "Training", title: "Which days can you train?", why: "A plan only works if it fits your week. Pick two to six." },
  minutes: { section: "Training", title: "How long is a session?", why: "It decides how many exercises fit." },
  equipment: { section: "Training", title: "What can you use?", why: "So you’re only given exercises you can actually do." },
  diet: { section: "Food", title: "How do you eat?", why: "So food ideas match what you eat." },
  allergies: { section: "Food", title: "Allergies and dislikes", why: "So food you can’t or won’t eat is left out." },
  meals: { section: "Food", title: "How many meals a day?", why: "To spread your food across the day." },
  cuisine: { section: "Food", title: "Which food feels like home?", why: "So suggestions are dishes you know." },
  review: { section: "Review", title: "Check your answers", why: "" },
  done: { section: "", title: "You’re all set", why: "" },
};

const ORDER = Object.keys(STEPS) as StepId[];
const SENSITIVE: StepId[] = ["health", "injuries", "sex", "body"];

export const isSensitive = (step: StepId) => SENSITIVE.includes(step);

/** The health check hides looks and body tips if either of its results is set. */
export const looksHidden = (a: Answers) => a.training_caution === true || a.see_professional === true;

/** With no calorie targets (which covers eating disorders), weight goals are not offered. */
export const goalOptions = (a: Answers) => (a.see_professional ? GOALS.filter((g) => g.id === "strength" || g.id === "fitness") : GOALS);

export const visibleSteps = (a: Answers): StepId[] => ORDER.filter((s) => (s !== "body" || Boolean(a.sex)) && (s !== "look" || !looksHidden(a)));

export function nextStep(id: StepId, a: Answers): StepId {
  const steps = visibleSteps(a);
  return steps[Math.min(steps.indexOf(id) + 1, steps.length - 1)];
}

export function prevStep(id: StepId, a: Answers): StepId {
  const steps = visibleSteps(a);
  return steps[Math.max(steps.indexOf(id) - 1, 0)];
}

export const isMinor = (birthYear: number, year: number) => birthYear > year - 18;

const within = (n: number | undefined, lo: number, hi: number) => n != null && n >= lo && n <= hi;
const oneOf = <T>(list: Option<T>[], v: unknown) => list.some((o) => o.id === v);
const someOf = (list: Option<string>[], v: string[] | undefined) => Boolean(v?.length) && v!.every((x) => oneOf(list, x));
const tooLong = (text: string | undefined, max = NOTE_MAX) => (text ?? "").length > max;

/** Why the user cannot continue from this step yet, or null if they can. Optional steps pass when left empty. */
export function stepError(step: StepId, a: Answers, year: number): string | null {
  const pick = "Pick one to continue.";
  switch (step) {
    case "name":
      return tooLong(a.name, NAME_MAX) ? `Keep it to ${NAME_MAX} characters.` : null;
    case "birth_year":
      if (!within(a.birth_year, 1930, year) || !Number.isInteger(a.birth_year)) return "Enter a year, like 1995.";
      return isMinor(a.birth_year!, year) ? "Setup is for adults (18 and over)." : null;
    case "goal":
      return oneOf(goalOptions(a), a.goal) ? null : pick;
    case "look":
      return a.look === undefined || oneOf(LOOKS, a.look) ? null : pick;
    case "health":
      return a.training_caution === undefined || a.see_professional === undefined ? "Answer each line to continue." : null;
    case "injuries":
      if (!someOf(INJURIES, a.injuries)) return "Pick any that apply, or None.";
      return tooLong(a.injury_note) ? `Keep the note to ${NOTE_MAX} characters.` : null;
    case "sex":
      return a.sex === undefined || oneOf(SEXES, a.sex) ? null : pick;
    case "body":
      if (a.height_cm === undefined && a.weight_kg === undefined) return null;
      if (!within(a.height_cm, 120, 230)) return "Height should be 120 to 230 cm.";
      return within(a.weight_kg, 30, 250) ? null : "Weight should be 30 to 250 kg.";
    case "experience":
      return oneOf(EXPERIENCE, a.experience) ? null : pick;
    case "days": {
      const n = new Set(a.days?.filter((d) => oneOf(WEEKDAYS, d))).size;
      return n >= 2 && n <= 6 ? null : "Pick two to six days.";
    }
    case "minutes":
      return oneOf(MINUTES, a.session_minutes) ? null : pick;
    case "equipment":
      return someOf(EQUIPMENT, a.equipment) ? null : "Pick at least one.";
    case "diet":
      return oneOf(DIETS, a.diet) ? null : pick;
    case "allergies":
      if (!someOf(ALLERGIES, a.allergies)) return "Pick any that apply, or None.";
      return tooLong(a.allergy_note) || tooLong(a.dislikes) ? `Keep each note to ${NOTE_MAX} characters.` : null;
    case "meals":
      return oneOf(MEALS, a.meals) ? null : pick;
    case "cuisine":
      return oneOf(CUISINES, a.cuisine) ? null : pick;
    default:
      return null;
  }
}

export const firstUnanswered = (a: Answers, year: number): StepId | null => visibleSteps(a).find((s) => stepError(s, a, year) !== null) ?? null;

export function resumeStep(row: IntakeRow | null, year: number): StepId {
  if (!row) return "hello";
  if (row.status === "completed") return "review";
  const steps = visibleSteps(row.answers);
  const saved = steps.find((s) => s === row.step);
  const gap = firstUnanswered(row.answers, year);
  if (saved && (!gap || steps.indexOf(saved) <= steps.indexOf(gap))) return saved;
  return gap ?? "review";
}

/** Health answers reduced to what is saved: see a doctor before training (a, b, d); no calorie targets (c, d, e). */
export function healthFlags(ticked: string[]) {
  const any = (ids: string[]) => ticked.some((t) => ids.includes(t));
  return { training_caution: any(["a", "b", "d"]), see_professional: any(["c", "d", "e"]) };
}

const EXCLUSIVE = ["none", "bodyweight"];

export function toggleChoice(list: string[], id: string): string[] {
  if (list.includes(id)) return list.filter((x) => x !== id);
  return EXCLUSIVE.includes(id) ? [id] : [...list.filter((x) => !EXCLUSIVE.includes(x)), id];
}

export function eatingGoal(a: Answers): EatingGoal {
  return a.eating_goal ?? (a.goal === "muscle" ? "gain" : a.goal === "fat_loss" ? "lose" : "maintain");
}

/** The nutrition_profile row these answers give, or null if sex, height or weight was skipped. */
export function nutritionRow(a: Answers) {
  if (!a.birth_year || !a.sex || !a.height_cm || !a.weight_kg) return null;
  return {
    birth_year: a.birth_year,
    sex: a.sex,
    height_cm: a.height_cm,
    weight_kg: a.weight_kg,
    goal: eatingGoal(a),
    diet: a.diet ?? ("any" as Diet),
    see_professional: Boolean(a.see_professional),
  };
}

const labels = <T>(list: Option<T>[], values: T[] | undefined) => list.filter((o) => values?.includes(o.id)).map((o) => o.label).join(", ");
const label = <T>(list: Option<T>[], v: T | undefined) => labels(list, v === undefined ? [] : [v]);

const SHORT: Partial<Record<StepId, string>> = {
  name: "Name", birth_year: "Born", look: "Look", goal: "Goal", health: "Health check", injuries: "Sore areas", sex: "Sex", body: "Height and weight",
  experience: "Experience", days: "Training days", minutes: "Session length", equipment: "Equipment", diet: "Eating", allergies: "Allergies and dislikes", meals: "Meals a day", cuisine: "Cuisine",
};

export function valueOf(step: StepId, a: Answers): string {
  const join = (...parts: (string | undefined | false)[]) => parts.filter(Boolean).join(" · ");
  switch (step) {
    case "name": return a.name ?? "";
    case "birth_year": return a.birth_year ? String(a.birth_year) : "";
    case "goal": return label(GOALS, a.goal);
    case "look": return label(LOOKS, a.look);
    case "health":
      if (a.training_caution === undefined) return "";
      return join(a.training_caution && "See a doctor before training", a.see_professional && "No calorie targets") || "Nothing flagged";
    case "injuries": return join(labels(INJURIES, a.injuries), a.injury_note);
    case "sex": return label(SEXES, a.sex);
    case "body": return a.height_cm && a.weight_kg ? `${a.height_cm} cm, ${a.weight_kg} kg` : "";
    case "experience": return label(EXPERIENCE, a.experience);
    case "days": return labels(WEEKDAYS, a.days);
    case "minutes": return label(MINUTES, a.session_minutes);
    case "equipment": return labels(EQUIPMENT, a.equipment);
    case "diet": return label(DIETS, a.diet);
    case "allergies": return join(labels(ALLERGIES, a.allergies), a.allergy_note, a.dislikes && `Dislikes: ${a.dislikes}`);
    case "meals": return label(MEALS, a.meals);
    case "cuisine": return label(CUISINES, a.cuisine);
    default: return "";
  }
}

export function reviewRows(a: Answers): { step: StepId; label: string; value: string }[] {
  const optional: StepId[] = ["name", "sex", "body", "look"];
  return visibleSteps(a)
    .filter((s) => SHORT[s])
    .map((s) => ({ step: s, label: SHORT[s]!, value: valueOf(s, a) || (optional.includes(s) ? "Skipped" : "Not answered") }));
}

/** What Today does about setup. A failed read (such as before the migration) never redirects anyone. */
export function gate(row: { status: IntakeStatus } | null, failed: boolean): "welcome" | "card" | "none" {
  if (failed) return "none";
  if (!row || row.status === "in_progress") return "welcome";
  return row.status === "skipped" ? "card" : "none";
}

export type Mood = "idle" | "happy" | "unsure" | "thinking";

/** Via's face. It never changes on personal questions, so it cannot seem to judge an answer. */
export function viaMood(step: StepId, s: { busy: boolean; invalid: boolean; newSection: boolean }): Mood {
  if (isSensitive(step)) return "idle";
  if (s.busy) return "thinking";
  if (s.invalid) return "unsure";
  return s.newSection ? "happy" : "idle";
}

/** The nutrition_profile row as the database returns it (numerics may arrive as text). */
export type SavedProfile = { birth_year: number; sex: Sex; height_cm: number | string; weight_kg: number | string; goal: EatingGoal; diet: Diet; see_professional: boolean };

/**
 * The nutrition profile can be edited on its own screen. Once setup is complete it wins over the older answers, so
 * saving setup again cannot undo a newer weight; before that it only fills gaps. Its health flag is never dropped.
 */
export function mergeProfile(a: Answers, profile: SavedProfile | null, completed: boolean): Answers {
  if (!profile) return a;
  const from: Answers = {
    birth_year: profile.birth_year,
    sex: profile.sex,
    height_cm: Number(profile.height_cm),
    weight_kg: Number(profile.weight_kg),
    eating_goal: profile.goal,
    diet: profile.diet,
  };
  const out: Answers = completed ? { ...a, ...from } : { ...from, ...a };
  if (a.see_professional !== undefined) out.see_professional = a.see_professional || profile.see_professional;
  return out;
}

/** The status a save leaves behind. Only someone who has never decided stays "in progress", which is what redirects. */
export function savedStatus(current: IntakeStatus | null, action: "continue" | "later" | "finish"): IntakeStatus {
  if (action === "finish" || current === "completed") return "completed";
  return action === "later" ? "skipped" : (current ?? "in_progress");
}

/** The four parts of setup as stops on a route: how many questions each has, and how many have been reached. */
export function routeStops(step: StepId, a: Answers): { section: string; done: number; total: number }[] {
  const steps = visibleSteps(a);
  const at = steps.indexOf(step);
  return ["You", "Health", "Goal", "Training", "Food"].map((section) => {
    const own = steps.filter((s) => STEPS[s].section === section);
    return { section, done: own.filter((s) => steps.indexOf(s) <= at).length, total: own.length };
  });
}

export type Pose = "wave" | "point" | "rest" | "think" | "cheer" | "open";

/** What Via's hands and feet are doing. Folded and still on personal questions, whatever else is happening. */
export function viaPose(step: StepId, mood: Mood): Pose {
  if (isSensitive(step)) return "rest";
  if (step === "hello") return "wave";
  if (mood === "thinking") return "think";
  if (step === "done") return "cheer";
  return step === "review" || mood === "unsure" ? "open" : "point";
}

/** What is saved: no empty text, no height or weight without sex, and no look once the health check hides it. */
export function cleanAnswers(a: Answers): Answers {
  const out = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined && !(typeof v === "string" && !v.trim()))) as Answers;
  if (!out.sex) {
    delete out.height_cm;
    delete out.weight_kg;
  }
  if (looksHidden(out)) delete out.look;
  return out;
}

/** Every look is offered to everyone; sex only decides which comes first. */
export function lookOrder(sex: Sex | undefined) {
  const order: Look[] = sex === "female" ? ["hourglass", "athletic", "strong", "vtaper", "none"] : ["vtaper", "athletic", "strong", "hourglass", "none"];
  return order.map((id) => LOOKS.find((l) => l.id === id)!);
}

/** The fixed tips shown once a look is chosen. The only computed figure is half the height. */
export function tipsFor(a: Answers): { text: string; basis: string }[] {
  const look = LOOKS.find((l) => l.id === a.look);
  if (!look?.how || looksHidden(a)) return [];
  const tips = [{ text: look.how, basis: "Training principle" }];
  const bmi = a.height_cm && a.weight_kg ? a.weight_kg / (a.height_cm / 100) ** 2 : null;
  if (bmi === null || bmi < 35) {
    // NICE's waist-to-height advice is for adults with a BMI under 35.
    const mine = a.height_cm ? `: under ${Number((a.height_cm / 2).toFixed(1))} cm for you` : "";
    tips.push({
      text: `For health, NICE advises adults with a BMI under 35 to keep their waist under half their height${mine}. Fat can’t be lost from the waist alone.`,
      basis: "NICE health guidance and exercise science",
    });
  }
  return tips;
}

const FIELD_STEP = {
  name: "name", birth_year: "birth_year", sex: "sex", height_cm: "body", weight_kg: "body", goal: "goal", look: "look", injuries: "injuries", injury_note: "injuries",
  experience: "experience", days: "days", session_minutes: "minutes", equipment: "equipment", diet: "diet", allergies: "allergies", allergy_note: "allergies",
  dislikes: "allergies", meals: "meals", cuisine: "cuisine",
} as const satisfies Partial<Record<keyof Answers, StepId>>; // the health results are deliberately not here
const LISTS = ["injuries", "equipment", "allergies", "days"];

/** Checks a value Via heard in a typed message, by the same rules as the buttons. Null means it is not offered. */
export function suggestion(field: string, value: unknown, a: Answers, year: number): { step: StepId; patch: Answers; label: string } | null {
  if (!Object.hasOwn(FIELD_STEP, field)) return null;
  const key = field as keyof typeof FIELD_STEP;
  const step: StepId = FIELD_STEP[key];
  const patch = { [key]: value } as Answers;
  const done = (label: string) => ({ step, patch, label });
  const number = typeof value === "number" && Number.isFinite(value) ? value : undefined;
  if (key === "name" || key === "injury_note" || key === "allergy_note" || key === "dislikes") {
    if (typeof value !== "string" || !value.trim() || value.length > (key === "name" ? NAME_MAX : NOTE_MAX)) return null;
    return done(`${{ name: "Name", injury_note: "Note on sore areas", allergy_note: "Other allergies", dislikes: "Dislikes" }[key]}: ${value}`);
  }
  // A year under 18 is passed on, so that the under-18 rule can act on it.
  if (key === "birth_year") return number && Number.isInteger(number) && within(number, 1930, year) ? done(`Born: ${number}`) : null;
  if (key === "height_cm") return within(number, 120, 230) ? done(`Height: ${number} cm`) : null;
  if (key === "weight_kg") return within(number, 30, 250) ? done(`Weight: ${number} kg`) : null;
  if (LISTS.includes(key) !== Array.isArray(value) || value === undefined) return null;
  if (key === "look" && (looksHidden(a) || !oneOf(LOOKS, value))) return null;
  if (key === "sex" && !oneOf(SEXES, value)) return null;
  const after = { ...a, ...patch };
  if (stepError(step, after, year) !== null) return null;
  return done(`${SHORT[step]}: ${valueOf(step, after)}`);
}

/** The questions already passed on the way to `upTo`, which the chat shows above it. */
export function pastSteps(upTo: StepId, a: Answers): StepId[] {
  const steps = visibleSteps(a);
  return steps.slice(0, Math.max(steps.indexOf(upTo), 0)).filter((s) => s !== "hello");
}

/** Where the chat goes after an earlier answer was changed: back to where the user was, unless the change left a gap. */
export function afterEdit(edited: StepId, returnTo: StepId, a: Answers, year: number): { step: StepId; returnTo: StepId | null } {
  if (edited === "sex" && a.sex && !a.weight_kg) return { step: "body", returnTo };
  const steps = visibleSteps(a);
  const at = (s: StepId) => ORDER.indexOf(s);
  const target = steps.find((s) => at(s) >= at(returnTo)) ?? "review"; // the next one if that question is now hidden
  const gap = firstUnanswered(a, year);
  return gap && at(gap) < at(target) ? { step: gap, returnTo: target } : { step: target, returnTo: null };
}
