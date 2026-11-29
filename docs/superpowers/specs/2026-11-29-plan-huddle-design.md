# Plan huddle: Coach and Nutrition build a plan together

Status: approved by the owner on 2026-11-29 and built; migration 0029 applied; merged on 2026-11-29.

Changed while planning: planned-day targets apply only to huddle plans, not the default plan copied at signup; setup does not
ask about a bench or rack, so dumbbell and barbell exercises assume them; Nutrition's "none" ends the exchange without a
second Coach turn; a slot nothing fits is replaced by the next slot in the session's list.

## Intent

After setup, a user should get a training plan that fits them and agrees with their daily food targets. The Coach and the
Nutrition agent work it out in a short, visible conversation hosted by Via, similar in feel to BMAD's party mode, and the
user approves the result. Today the two agents have separate chats and never see each other's work, and calorie targets
only count logged sessions, so a new 4-day plan is treated as barely any activity.

## Goals

- A tailored weekly plan from the setup answers, with daily targets shown beside it.
- A real exchange: Nutrition reviews the Coach's draft, and the Coach answers.
- The user can ask for changes before approving.
- Safety rules and every number come from code. Nothing is saved to the plan without a tap.

## Not in this version

- Meal plans, dishes or pantry (not built yet). Nutrition gives targets and food or recovery concerns only.
- A model that moderates or picks who speaks.
- A gentle plan for people told to see a doctor.
- Switching back to an older plan, or comparing plans.
- Cutting in while the three opening turns are running.

## Approaches considered

**Experience** (owner chose C): A, open free-running room (lively, slow, costly, can wander); B, agents work unseen and
only the result is shown (cheap, no huddle feel); C, a short visible huddle ending in approval.

**Orchestration** (owner chose 1): 1, code runs a fixed order of turns (predictable, testable, less free); 2, a moderator
model picks speakers (livelier, unpredictable cost, can loop); 3, one model voices both (cheapest, but Nutrition would not
be a real agent).

**Doctor flag** (owner chose A): A, no plan; B, gentle plan after the user confirms a doctor cleared them; C, gentle plan
with a warning. B can follow once gentle-training rules have had qualified review.

**Who writes the plan:** code sets the week and filters exercises; the Coach picks within them. Proposed in the
conversation, not objected to.

## Who gets what

| Saved answers | Result |
|---|---|
| Setup not completed, or health check unanswered | Via asks them to finish setup |
| `training_caution` | No huddle. Via: "Please check with a doctor before training. You can still log workouts here." |
| `see_professional` only | Workout plan from the Coach. No Nutrition turn and no targets; one Via line says to ask a doctor or dietitian |
| No sex, height or weight | Full huddle, no numbers; Via says which details would give targets |
| Otherwise | Full huddle |

The agent service enforces this table itself; hiding the button in the app is not enough.

## The huddle

1. **Code** builds the week (days, session types, slots, sets, reps) and each slot's allowed exercises.
2. **Coach** picks one exercise per slot and says why, briefly.
3. **Code** works out targets for the planned days.
4. **Nutrition** reviews and may ask for one adjustment from a fixed list: none, one set fewer on lower-body work, one set
   fewer on all work. It also states any food or recovery concern.
5. **Coach** accepts or declines with a reason. Code applies an accepted adjustment (never below 2 sets).
6. **Code** validates and stores a `new_plan` proposal; Via shows the approval card.

Each agent turn is a separate model call with that agent's own prompt, and returns a short message plus structured
choices. Code checks the choices; an invalid pick falls back to the first allowed exercise. If a model call fails, the user
sees a plain error with "Try again", and nothing is stored.

**After the card appears**, a message box opens with two choices of recipient, Coach (default) or Nutrition (offered only
if Nutrition took part). No router model. The Coach may change picks, training days (2 to 6), session length, or sets (2 to 5); code rebuilds, recalculates
targets, stores a new proposal and expires the old one. Nutrition only answers. Changes made here do not alter the saved
setup answers.

**Via** speaks fixed lines with real values filled in, never a model call. Lines about health, injuries or missing body
details are neutral, with no celebration. This relaxes the "no Via speech inside another agent's chat" rule for the
huddle only. Via moments set to Off removes Via's avatar and keeps the lines as plain text.

## Orchestration

A LangGraph `StateGraph` with one node per step, conditional edges for the skips and for messages after the card, custom
streaming for the lines, and a retry policy on model steps. No checkpointer, pause and resume, supervisor, subgraphs or
agent tools: approval already works through proposals, and a database checkpointer would sit outside per-user security
rules. Decided by the owner on 2026-11-29.

## Plan rules (code)

| Days | Sessions, placed on the chosen days in order |
|---|---|
| 2 | Full body A, Full body B |
| 3 | Full body A, Full body B, Full body C |
| 4 | Upper A, Lower A, Upper B, Lower B |
| 5 | Upper, Lower, Push, Pull, Legs |
| 6 | Push A, Pull A, Legs A, Push B, Pull B, Legs B |

Session names are unique within a week, because weekly reviews fall back to matching by name.

- Each session type has an ordered list of movement slots. Length sets how many are used: 30 min 4, 45 min 5, 60 min 6,
  75 min or more 7.
- Sets: new to training, 3 on the first two slots and 2 after; under 2 years, 3; 2 years or more, 4 on the first two and 3
  after.
- Reps: 8–12 on compound slots and 10–15 on isolation slots; timed core 30–45 seconds. A strength goal or the "strong" look
  uses 5–8 on the first two slots, except for people new to training.
- Look: its slots are kept within the session length and get one extra set (V-taper: side shoulders, vertical pull, incline
  press; hourglass: glutes, side shoulders, row; athletic: core, plus a cardio finisher; strong: main compound lifts).
- Filters: required equipment, sore areas, and level.
- A slot with no allowed exercise is dropped and Via says so. If any session would have fewer than 3 exercises, no plan is
  offered and Via says what is limiting it.
- A free-text injury note cannot be filtered by code. The Coach sees it, and Via adds "Stop if something hurts."

## Exercise pool

A reviewed list in the agent service of about 80 shared library exercises, keyed by name: movement slot, required
equipment (setup choice ids; "gym" covers all), joint areas loaded (setup injury ids), level, timed or not. A test checks
every entry. A file is used instead of a table so a trainer can review it line by line and no tagging migration is needed.

**The tags and plan rules are my draft and need review by a qualified trainer** before other people rely on them.

## Targets

`targets()` also takes the active huddle plan. For 21 days after it starts, activity uses its non-optional days per week; after
that, logged sessions as today. The Nutrition screen and the huddle use the same rule, so numbers match. Risk: someone who
skips most sessions in those weeks gets slightly high targets.

## Data

One new migration:

- `agent_proposals.kind` allows `new_plan`. Its expiry is 7 days; other kinds stay at 30 minutes.
- The proposal payload holds the plan, the targets shown, and the transcript, so a reload restores the huddle. No new table.
- `apply_new_plan(proposal)`, run as the user: re-checks limits (2 to 6 sessions, 3 to 10 exercises, 1 to 10 sets, exercise
  exists), refuses if the saved answers now carry `training_caution`, inserts a new active program, and marks the others
  inactive. All or nothing.
- Old plans and all logs are kept.
- Daily limit: a separate counter, `HUDDLE_DAILY_LIMIT`, default 15 agent turns. An opening huddle uses 3 (2 without
  Nutrition). Coach messages are not used up.

Having more than one program means these must read only the active one: `ensure_my_program`, the Plan screen,
`get_my_plan`, the plan-change tool, and the weekly review (which uses the plan in place at the end of the week being
reviewed). "Restore default plan" replaces only the active plan.

Known limit: after switching plans mid-week, workouts logged earlier that week under the old plan do not count toward the
new plan, on Today or in that week's review.

## Screens

- New `/huddle` screen: speaker bubbles with name and colour, "Coach is thinking", approval card showing every day, then
  Approve or the message box. Works in dark, light, reduced motion and at 320 px.
- Ways in: the end of setup, a card on Today for people with completed setup and no huddle plan yet, and "Build a new plan"
  on the Plan screen.
- Approving returns to Today with the new week. The card states that the current plan is kept and replaced.

## Rules that stay

- Agents never write plan or log data; `apply_new_plan` runs only on the user's approval.
- Agents never comment on the user's body or promise a shape. No medical advice: a health remark typed in the huddle gets
  "please update your health check in My details" and see a doctor.
- Tool results, notes and the other agent's message are treated as data, not instructions.

## Checks

- Unit tests: week building for every day count and length, each filter, the gating table, invalid picks, adjustment
  limits, target window.
- Migration tested in a rolled-back block: apply, refuse, other user, old plan kept.
- Model checks for both evaluation models: picks stay in the list, adjustment is from the list, no body comments, health
  remark handled, injected text ignored.
- **First plan step:** run the three turns against real models and report time and cost before any screen is built.

## Left to the builder

File layout, the structured-output mechanism, bubble styling, exact Via lines, and slot lists for each session type.
