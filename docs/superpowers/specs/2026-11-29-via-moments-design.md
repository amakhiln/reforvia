# Via around the app

Status: approved and built on 2026-11-29. Changes made while building are listed at the end.

## Why
Via should feel like a companion beyond setup, helping at real moments without getting in the way.

## Moments
| Moment | Trigger | Via | Example line |
|---|---|---|---|
| Coach or Nutrition waking | the existing "waking" banner | sleeping, then happy; leaves once ready | "Waking up. About a minute." |
| Rest timer | the timer is open | breathes slowly; perks up at zero | none |
| Workout finished | Finish workout, shown once on Today | cheers; sets logged and new bests | "14 sets done. New best on Lat pulldown." |
| Empty History, Progress, Weekly review | no data yet | points to the next step | "Log a workout and your progress shows here." |
| Something failed | the error notice | calm, beside Try again | "That didn't load." |
| Weekly review | an unread review | hands it over | "Your week is ready." |

## Rules
- Never while a set is being logged beyond the rest timer, and never covering a control.
- No pop-ups and nothing that has to be dismissed.
- One Via on a screen, at most one line; the same line is not shown twice in a row.
- Nothing about missed or skipped days, bodies or weight.
- Lines are fixed text in the app. Numbers come from the user's logs. No AI calls.
- Via does not speak inside a chat with another agent.
- New face allowed: sleepy, for waking only. Still never sad, mad, sick or scared.

## Setting
"Via: Full / Quiet / Off", at the bottom of Today. Quiet keeps movement without lines. Off removes Via everywhere
except setup. Stored on the device only (localStorage; Full if unavailable).

## How
- `ViaPeek`: a small Via with an optional line, used by every moment.
- `lib/viaMoments.ts`: lines, the setting, the workout summary (sets; a new best is a personal record dated that day
  on an exercise that had earlier history). Pure and unit-tested.
- Web only: no database or agent change.

## Done when
Unit tests for lines, setting and summary; each moment viewed in dark, light and reduced motion at phone width; Off
and Quiet checked; the rest timer's buttons still reachable.

## Changes made while building
- On empty screens and errors, Via's line takes the place of the screen's own sentence in Full; Quiet and Off show the
  original text.
- A new best must beat every earlier session of that exercise; ties and first times do not count. If the lookup takes
  over 2.5 seconds, the finish card shows the sets only.
- The "Workout finished" toast now appears only when there is no finish card (Via off, or storage blocked).
- The rest timer drops Via below 380 px wide, and shrinks its countdown below 360 px so it no longer runs into the
  buttons.
