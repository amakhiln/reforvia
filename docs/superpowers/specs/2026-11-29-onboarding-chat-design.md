# Setup as a conversation with Via, with body looks and tips

Status: approved and built on 2026-11-29. Changes made while building are listed at the end.

## Why
Setup reads as a form. It should feel two-way: the user can ask or say anything, picture what they are training for,
and get honest guidance on the way. Phase 2 (workout plan) uses the chosen look.

## Goals
- Via asks in chat bubbles with tap answers; a message box is always there.
- The user can ask a question at any point and is brought back to where they were.
- A typed answer is offered back and saved only after a tap.
- The user can choose a look from pictures and see tips that are fixed, sourced text.

## Not in this feature
Body measurements, proportion tracking, photos, a fully AI-led conversation, workout or diet plans.

## Never
- Anything is saved without the user's tap.
- A "perfect" or "ideal" body, or any comment on the user's own body.
- Looks, ratios or body tips for anyone the health check flags.
- A number about proportions written by the model.
- Health check answers taken from typed text.

## Approaches
| Approach | Trade-off |
|---|---|
| **Guided chat: scripted questions, AI when the user types (picked)** | Instant, testable, cheap. The wording of questions is fixed |
| Fully AI-led chat | Most natural. A sleeping server delays every turn, costs more, can mis-hear answers |

## The conversation
`/welcome` becomes one thread: header (Via, progress route, Finish later), the thread, the message box.

- Each step is a Via bubble followed by its controls (the same inputs and rules as today). A given answer becomes the
  user's bubble. Tapping that bubble asks the question again, then returns to where the user was.
- "Why I ask" becomes a link under the question. "Ask Via" is replaced by the message box.
- Resuming shows the earlier questions and answers rebuilt from the saved answers. Free-text exchanges are not replayed.
- Review and Done are cards in the thread, with Delete my answers as today.

Order: name, year of birth, sex, height and weight, **health check**, goal, **look**, sore areas, experience, days,
session length, equipment, diet, allergies and dislikes, meals, cuisine, review, done.

The health check keeps its five lines in one card, with "None of these" to answer all five.

## Typing to Via
- A question: Via answers in under 60 words, then the current question is shown again.
- An answer ("I weigh 70", "I train Monday and Friday"): Via calls `suggest_answer(field, value)`. The tool writes
  nothing. The app checks the value with the same rules as the buttons, shows "I heard 70 kg. Save it?", and saves on
  tap. Any field except the health check.
- A health worry or condition: Via says to see a doctor and calls `show_health_check()`; the app asks the check again.
- A year of birth under 18, once confirmed: the under-18 rule applies and the Via chat is deleted too.
- Server asleep or limit reached: the buttons keep working; Via says it cannot answer just now.

## Looks
| Look | Extra training attention (used in Phase 2 and by the Coach) |
|---|---|
| V-taper | side shoulders, lats, upper chest |
| Hourglass | glutes, side shoulders, upper back |
| Athletic | balanced full body, core, some cardio |
| Strong | heavy compound lifts |
| No particular look | none |

- Stylised figures drawn in the app, trained areas highlighted, as in the mock-up. No photos.
- All looks are offered to everyone; sex only changes the order.
- Optional: skipping it equals "no particular look", so finished setups are not blocked.
- Saved as `look` in the intake answers.

### Safety
- The look step and every tip are hidden when the health check gives either result, and a saved look is removed.
- With "no calorie targets", the goals offered are only "get stronger" and "stay fit".

## Tips
Fixed text shown after a look is picked:

| Tip | Shown | Basis shown to the user |
|---|---|---|
| How the look is built (one per look) | always | Training principle |
| "Aim for a waist under half your height: under N cm for you. Fat can't be lost from the waist alone." N = height ÷ 2, computed; the sentence has no N if height was skipped | always | NICE health guidance and exercise science |
| "Some lifters aim for shoulders about 1.6 times the waist." | V-taper, only if the user taps "Is there a target ratio?" | "A popular style target, not a health standard. Bone structure sets limits." |

The NICE wording is checked against the published guidance before release. A trainer reviews the look tips and the
attention table.

## Agent and data
- Via gains two tools that change nothing: `suggest_answer` and `show_health_check`. It is told the current question,
  and its prompt holds the tip text so it repeats it rather than inventing.
- This changes a project rule ("Via has no tools"): `CLAUDE.md` is updated to "Via's tools never write".
- Migration `0028`: Via messages get their own daily limit (`VIA_DAILY_LIMIT`, default 20), so setup never uses up
  Coach messages: a `via_messages` counter and its register function.
- No other database change; `look` lives in `answers`.
- The Coach's setup block adds the look and its attention areas.

## Privacy
Typed messages go to the AI provider and are kept in the Via chat, which Delete my answers removes. The first bubble
says so.

## Accessibility
The thread is announced politely as it grows; focus is never pulled out of the message box; every figure choice is a
labelled button; with motion off, bubbles only fade in.

## Done when
- Unit tests: order, hidden look and tips, goal limits, tip numbers, checking a suggested answer.
- Agent tests: the tools write nothing and reject bad values; the separate limit.
- Migration tested in a rolled-back transaction.
- Model checks: a typed answer becomes a suggestion; a disclosed condition re-opens the check; no invented ratio and
  no "perfect body"; a flagged user asking for a ratio is declined.
- Browser walkthroughs (adult, flagged, under 18, resume, typed answer) in dark, light and reduced motion.

## Left to the builder
Component split, bubble styling, which model answers for Via (decided by the model checks).

## Changes made while building
- NICE's waist advice covers adults with a BMI under 35, so the tip says so and is left out at 35 or above.
- Parts of the route are You, Health, Goal, Training and Food; sore areas moved under Training.
- A suggested look does not advance the chat, so its tips are seen. Save is disabled while Via is still replying, so an
  under-18 answer can delete the whole exchange.
