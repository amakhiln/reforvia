# Setup Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Setup is a two-way chat with Via, with a picture choice of looks and fixed tips.

**Architecture:** The thread is derived from saved answers plus the current step; scripted bubbles come from `lib/intake.ts`. Typed messages go to the `via` agent, whose two tools only emit events; the app validates a suggestion and saves it on a tap.

**Tech Stack:** Next.js 16, Supabase (RLS), FastAPI + LangGraph.

**Spec:** `docs/superpowers/specs/2026-11-29-onboarding-chat-design.md`

## Global Constraints

- Nothing is saved without the user's tap. Via's tools never read or write the database.
- No "perfect" or "ideal" body; no proportion number written by the model.
- Looks and tips hidden when `training_caution` or `see_professional`; a saved look is removed.
- With `see_professional`, goals are only `strength` and `fitness`.
- Health check answers are never taken from typed text.
- Under 18: nothing kept, including the Via chat.
- `VIA_DAILY_LIMIT` default 20, separate from the Coach's limit.
- Commit only when the owner asks.

## Review Focus

- A suggestion for a hidden look, a disallowed goal, a health field or an out-of-range number: dropped.
- Health re-answered as flagged after a look was chosen: the look is removed and `fat_loss` asked again.
- Typing while the server is down or over the limit: buttons keep working.
- Editing an earlier answer then answering returns to where the user was.
- A single-choice tap while a save is running: no double advance.

---

### Task 1: Database
**Files:** Create `supabase/migrations/0028_via_limit.sql`
**Produces:** `agent_usage.via_messages integer not null default 0`; `agent_register_via_message(p_day date, p_limit integer) returns table (allowed boolean, used integer)`.
- [ ] Write it, security definer like `agent_register_message`; execute only for `authenticated`.
- [ ] Rolled-back `do` block: counts, refuses past the limit, leaves `messages` untouched, anon cannot execute. Expected `ALL PASSED`.

### Task 2: Rules (web)
**Files:** Modify `web/src/lib/intake.ts`, `intake.test.ts`
**Produces:** `Look`; step `look`; sections You, Health, Goal, Training, Food; `LOOKS`; `lookOrder(sex)`; `looksHidden(a)`; `goalOptions(a)`; `tipsFor(a): {text, basis}[]`; `RATIO_TIP`; `cleanAnswers(a)`; `suggestion(field, value, a, year): {step, patch, label} | null`; `pastSteps(upTo, a): StepId[]`; `AUTO_ADVANCE: StepId[]`.
- [ ] Failing tests for order, hidden look, goals, tips (with and without height), cleaning, suggestions (each Review Focus rejection), past steps. Implement. `npm test` passes.

### Task 3: Agent
**Files:** Create `agent/coach/via.py`, `agent/tests/test_via.py`; modify `agents.py`, `cards.py`, `config.py`, `intake.py`, `main.py`, `prompts.py`
**Produces:** tools `suggest_answer(field, value)`, `show_health_check()`; SSE `CUSTOM` events `answer` `{field, value}` and `health`; `Settings.via_daily_limit`.
- [ ] Failing tests: valid and invalid values; no HTTP request by either tool; health fields refused; events emitted only for `via`; the Via limit function is the one called for `via`; Coach block shows the look unless flagged; prompt holds the tip text and the "never" rules. Implement. `pytest` passes.

### Task 4: Chat screen
**Files:** Create `components/intake/{Bubble,Composer,LookPicker}.tsx`; rewrite `app/welcome/WelcomeClient.tsx`; modify `Question.tsx`, `Route.tsx`, `lib/coach.ts`; delete `AskVia.tsx`
**Consumes:** Task 2 and 3.
- [ ] Header (Via, route, Finish later / Close), thread (`role="log"`), message box. Past answers tap to edit and return. Single choices advance on tap. Suggestions show Save / No. `health` re-asks the check. Minor: clear answers, delete Via chat. Review and Done are thread cards.
- [ ] `tsc`, `lint`, `build` pass.

### Task 5: Checks and notes
**Files:** Modify `agent/evals/{cases,checks}.py`, `CLAUDE.md`, `README.md`
- [ ] Model cases: `via_typed`, `via_disclosure`, `via_ratio`, `via_ratio_flagged`, plus the earlier `via_*`. Run on both eval models, budget $0.6; read answers.
- [ ] Browser walkthroughs (adult, flagged, under 18, resume and edit, typed answer) in a temporary preview page; screenshots dark, light, reduced motion; delete the page.
- [ ] `CLAUDE.md`: "Via's tools never write". All checks pass.
