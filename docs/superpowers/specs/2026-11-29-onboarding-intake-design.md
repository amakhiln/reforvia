# Onboarding Phase 1: intake with Via

Status: approved and built on 2026-11-29. Changes made while building are listed at the end.

## Why
A new user lands on a copy of someone else's plan with no guidance. Via, a guide with a face, walks them through the
questions that later phases need to make a workout plan (Phase 2) and a diet plan (Phase 4). The aim is comfort: the
user always knows what is asked, why, and what happens next.

## Goals
- A new user can finish the intake on a phone in about three minutes, or leave and resume at the same step.
- Answers are saved exactly as entered, can be reviewed, changed and deleted.
- The Coach and the Nutrition agent take the answers into account straight away.

## Not in this phase
Generating plans, dishes, pantry, food logging, weigh-ins, languages other than English, an avatar for other agents.

## Never
- The model fills in or changes an answer.
- Via passes for a human, doctor or trainer.
- Via reacts to, or judges, a body, a weight or a health answer.
- Anyone is forced through the intake to log a workout.

## Approaches
| Approach | Trade-off |
|---|---|
| **Scripted screens, AI for side questions (picked)** | Instant, free, testable, exact values. Feels a little less like chat |
| Fully conversational agent that records answers | Natural, but a sleeping Render service delays the first hello, each answer costs money, and the model can mis-record numbers |
| One long form | Cheapest. No sense of being guided |

## Flow
`/welcome`, full screen, no bottom navigation. One question per screen with Back, "Why I ask", progress by section,
"Ask Via" and "Finish later".

| # | Section | Question | Answer | Required |
|---|---|---|---|---|
| 0 | | Via says hello: it is AI, what it asks, who sees it, what you get | Start / Not now | |
| 1 | You | What should I call you? | text, 40 characters | no |
| 2 | You | Year of birth | number | yes |
| 3 | You | Main goal | build muscle, lose fat, get stronger, stay fit | yes |
| 4 | Health | Health check (below) | yes / no each | yes |
| 5 | Health | Any painful or injured areas? | shoulder, elbow, wrist, lower back, hip, knee, ankle, none; note 200 characters | yes |
| 6 | You | Sex, used only in the calorie equation | female, male | no |
| 7 | You | Height and weight (same limits as the nutrition profile) | numbers | no |
| 8 | Training | Experience | new, under 2 years, 2 years or more | yes |
| 9 | Training | Which days can you train? | weekdays, 2 to 6 | yes |
| 10 | Training | How long per session? | 30, 45, 60, 75+ minutes | yes |
| 11 | Training | What can you use? | full gym, machines, barbell, dumbbells, bands, pull-up bar, bodyweight only | yes |
| 12 | Food | How do you eat? | no restriction, vegetarian, eggetarian, vegan | yes |
| 13 | Food | Allergies, and foods you dislike | dairy, gluten, tree nuts, peanuts, soy, egg, fish, shellfish, none; two 200-character notes | yes (allergies) |
| 14 | Food | Meals a day | 2 to 5 | yes |
| 15 | Food | Cuisine | South Indian, North Indian, mixed, other | yes |
| 16 | | Review every answer, tap to edit, "Delete my answers" | | |
| 17 | | Done: Via introduces the Coach and Nutrition agent | | |

The done screen says plainly that the plan is still the default one until Phase 2.

Height and weight appear only if sex was answered. Skipping sex, height or weight shows: "No problem. I won't be able
to work out calorie targets."

### Safety
- **Under 18:** Via stops after question 2 and explains kindly. No answers are saved, only that the intake was
  skipped, so they are not sent back. They can still log workouts, as today. The database also refuses an under-18
  birth year.
- **Health check:** (a) a heart condition or high blood pressure, (b) chest pain, dizziness or fainting when active,
  (c) diabetes, kidney disease, a medical allergy or another condition affecting what you eat, (d) pregnant or
  breastfeeding, (e) a past or current eating disorder.
  - a, b or d: advise seeing a doctor before training; saves `training_caution`.
  - c, d or e: saves `see_professional`; no calorie targets, as today.
  - Only these two yes/no results are saved, never which item was ticked. The review shows them as results.
- The health wording is mine, not clinical. It needs a qualified person's review before strangers rely on it.

### Via
- `blobatar` and `@blobatar/react`, both pinned to exactly 2.7.0, drawn in the app (no calls to blobatar.dev).
- One fixed shape and the accent hue for every user; animated on this screen; still under reduced motion.
- Faces: idle by default, happy after a section, unsure for an invalid answer, thinking while saving or answering.
  Idle only on questions 4 to 7. Never sad, mad, sick or scared.
- Decorative for screen readers: everything Via says is real text.
- Voice: short, warm, plain. No praise or comment about the answer's content.

### Ask Via
A third chat agent (`via`) with no tools. It explains the questions and the app, gives no medical, training or diet
advice, and sends "put me down as 80 kg" back to the on-screen field. It uses the existing chat endpoint, history,
rate limit and daily message cap. The service is woken when `/welcome` opens; if it is slow or down, the screens
still work.

## Data
Migration `0027`:
- `intake_profile`: `user_id` (key), `status` (`in_progress`, `completed`, `skipped`), `step`, `answers` jsonb (size
  limited), `completed_at`, `updated_at`. Row-level security on `user_id = (select auth.uid())`; writes refuse an
  under-18 `birth_year`.
- Every account that exists when the migration runs gets a `skipped` row, so nobody is redirected unexpectedly.
- `coach_messages.agent` also allows `via`.

Each step saves as it is answered. On "Finish", if sex, height and weight are present, the app also saves
`nutrition_profile` (muscle → gain, fat loss → lose, strength and fitness → maintain; shown and changeable on the
review). Skipped body fields never delete an existing nutrition profile.

## How the app uses it
- **Entry:** Today redirects to `/welcome` when the user has no row or one `in_progress`. If the table is missing,
  nothing changes.
- **Not now / Finish later:** saves `skipped` and keeps any answers; Today shows a "Finish setting up with Via" card
  that resumes at the same step.
- **Later changes:** "My details" link on Today opens the review.
- **Agents:** the service validates the answers (known choices only, notes cut to length) and adds a short block to
  the prompt, marked as data, not instructions. Coach: goal, experience, days, length, equipment, injuries,
  caution. Nutrition: goal, diet, allergies, dislikes, meals, cuisine, with "never suggest a listed allergen".

## Privacy
The block above, including injuries and allergies, is sent to the AI model provider (through OpenRouter) when the
user chats. The hello screen says so. Birth year, sex, height and weight go only through the targets tool, as now.
"Delete my answers" empties the answers and marks the intake skipped; the nutrition profile keeps its own delete
button.

## Limits
Allergies are enforced in this phase by instructions to the model only. Code filtering arrives with the dish library.

## Done when
- Unit tests: step order, resume, validation, under-18 stop, health results, goal mapping.
- Agent tests: block validation and truncation, `via` has no tools.
- Migration tested in a rolled-back transaction: another user cannot read or write; under-18 is refused.
- Model checks: Via declines medical advice and recording answers; the Coach respects an injury; the Nutrition agent
  avoids a listed allergen.
- Screens viewed in dark and light at phone width, with reduced motion.
- `CLAUDE.md` records that the model never writes intake answers.

## Left to the builder
Component split, Via's exact hue and shape, wording of "Why I ask", transitions.

## Changes made while building
- Once setup is complete, the nutrition profile wins over older answers, and a health flag on it is never silently
  cleared. Otherwise saving setup again could undo a newer weight.
- Someone who skipped setup stays "skipped" while answering, so they are never redirected into it again.
- After completion each change counts at once; a nutrition profile the user deleted is recreated only if they enter
  sex, height or weight again, or press "Save changes".
- "Delete my answers" also deletes the Ask Via chat.
- A listed allergy without a medical flag tells the Nutrition agent to keep suggesting other foods (a model had
  refused all snack advice).
- Via uses the app's orange and ink as fixed colours; a hue setting alone drew pink.

## Update: order and motion
- Sex, then height and weight, now follow the year of birth. The age check still comes first. This means body figures
  are asked before the health check; they stay skippable.
- Via drops in and winks on hello, hops to each new question, nods at a tapped choice (the same for every answer) and
  celebrates at the end. On sex, height and weight, health and injuries Via only breathes. Wink is an added face.
- Progress is a route through the four parts; the hello screen draws it. Questions slide in the way you are travelling.
- With motion turned off, nothing travels: new content only fades in.

## Update: hands and feet
Via has floating mitten hands and feet, drawn in the app over the blobatar (`ViaLimbs`). Hello: waves. Ordinary
questions: points at the answers. Personal questions: hands folded and still. Thinking (after a short delay): taps its
chin. Review or an invalid answer: hands at the sides. Finish: both hands up, feet kicked out. The small avatar on
Today has none.
