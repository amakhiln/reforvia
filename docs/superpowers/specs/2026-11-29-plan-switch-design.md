# Switch back to an earlier plan

Status: approved by the owner on 2026-11-29, built, migration 0030 applied, merged the same day.

## Intent

After a huddle plan replaces the current one, the user can go back. Earlier plans are already kept; nothing turns one on.

## Behaviour

- The Plan screen lists "Your other plans" under the current week: name, where it came from, training days, date made.
  "Use this plan" asks to confirm, then switches. The current plan joins the list.
- Switching is one database step, so there is always exactly one active plan.
- Old plans return as they were left. The screen says they may not reflect sore areas or equipment changed since.
- Workouts logged this week under the plan switched to count again; others do not.
- A weekly review is judged against the plan last switched on by the end of that week.
- A Coach plan change still waiting is cancelled, because it was made for the other plan.
- "Restore default plan" keeps a huddle plan (it moves to the list). A current default plan is still replaced.
- Today's "Build your plan" card stays hidden once any huddle plan exists.

## Not included

Renaming or deleting old plans.

## Approaches

- A list of earlier plans (chosen): any of them stays reachable.
- A single "undo" button: smaller, but only reaches the previous plan.

## Known limit

Only each plan's latest switch-on time is kept. Switching away and back before last week's review is written can make
that review use an earlier plan. A history table would fix it if this happens.
