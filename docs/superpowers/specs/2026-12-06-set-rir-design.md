# Reps in reserve (RIR) for every set

Status: approved by the owner on 2026-12-06, built and merged the same day.

## Why

RIR was recorded once per exercise, for the last set only. It should be recorded against each set.

## Behaviour

- Under each logged set of an exercise with reps and weight, a "Reps left" row offers 0, 1, 2, 3 and 4+. Tapping the
  chosen number again clears it. Timed exercises (planks, cardio) have none.
- Changing a set's kg or reps keeps its RIR; undoing the set removes it.
- The old per-exercise "last set" value moves onto that exercise's last set, so no history is lost.
- "Last time" shows each set's RIR; the Coach's recent-workouts view includes it.
- Not included: load suggestions do not use RIR yet.

## Data

Migration 0031: `set_logs.rir` (0 to 10, empty by default), the backfill, and `previous_sets` returning it per set.
`workout_exercises.rir_last_set` stays for old readers and is no longer written.
