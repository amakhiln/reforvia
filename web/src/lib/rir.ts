/** Reps in reserve: how many more reps a set had left in it. No imports, so it is unit-testable. */

/** 4 stands for "4 or more". */
export const RIR_CHOICES = [0, 1, 2, 3, 4];
const TOP = RIR_CHOICES[RIR_CHOICES.length - 1];

export const rirLabel = (r: number) => (r >= TOP ? `${TOP}+` : String(r));

/** Tapping the chosen number again clears it. Zero is an answer, not "empty". */
export const toggleRir = (current: number | null, picked: number): number | null => (current === picked ? null : picked);

export const withRir = (text: string, rir: number | null | undefined) => (rir == null ? text : `${text} (RIR ${rirLabel(rir)})`);

/** True when this set is the one that finishes the exercise: every planned set is logged and it is the last of them. The
 * RIR for that set is the last thing to enter, so the screen moves on only after it. */
export const finishesExercise = (plannedSets: number, logs: { set_number: number }[], setNumber: number) =>
  logs.length >= plannedSets && setNumber === Math.max(...logs.map((l) => l.set_number));
