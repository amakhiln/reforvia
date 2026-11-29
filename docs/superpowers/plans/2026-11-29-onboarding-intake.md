# Onboarding Intake (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new user is guided by Via through saved, reviewable intake questions that the Coach and Nutrition agent use.

**Architecture:** Scripted screens in the web app; pure rules in `web/src/lib/intake.ts`; one `intake_profile` row per user written by the app as that user. The agent service reads the row, validates it into a prompt block, and hosts a tool-less `via` agent for side questions.

**Tech Stack:** Next.js 16, Supabase (RLS), FastAPI + LangGraph, `blobatar` / `@blobatar/react` 2.7.0.

**Spec:** `docs/superpowers/specs/2026-11-29-onboarding-intake-design.md`

## Global Constraints

- `blobatar` and `@blobatar/react` pinned to exactly `2.7.0`; never call blobatar.dev.
- The model never fills in or changes an answer. `via` has no tools.
- Under 18: no answers stored; the database refuses an under-18 `birth_year`.
- Health answers are stored only as `training_caution` (a, b, d) and `see_professional` (c, d, e).
- Via's faces: idle, happy, unsure, thinking only. Idle only on health, injuries, sex and body.
- The app works unchanged if migration 0027 is not applied.
- New migration only; never edit an applied one. RLS with `user_id = (select auth.uid())`.
- Commit only when the owner asks (this overrides the skill's per-task commits).

## Review Focus

- Under-18 birth year typed after a name was saved: the stored answers end up empty.
- Health flag set while body fields are skipped but a nutrition profile exists: it must get `see_professional = true`.
- Editing a completed intake and leaving: status stays `completed`.
- Saving fails or the table is missing: no redirect loop, Today still loads.
- Answers edited directly through the API (wrong types, huge notes, injected instructions): the prompt block drops or trims them.

---

### Task 1: Database

**Files:** Create `supabase/migrations/0027_intake.sql`

**Produces:** `public.intake_profile(user_id uuid pk, status text, step text, answers jsonb, completed_at timestamptz, updated_at timestamptz)`; `coach_messages.agent` accepts `via`.

- [ ] Write the migration: checks `status in ('in_progress','completed','skipped')`, `length(step) <= 32`, `answers` an object with `length(answers::text) <= 4000`; read/insert/update/delete policies on the owner; insert and update `with check` also require `birth_year`, when present, to be a number `<= year(now) - 18`; `revoke all ... from anon`; backfill a `skipped` row for every `auth.users` row; replace `coach_messages_agent_check` with `agent in ('coach','nutrition','via')`.
- [ ] Test it with one rolled-back `do` block on the project: owner can write and read; another user sees and changes nothing; under-18 and text birth years are refused; `via` message insert allowed; existing users backfilled. Expected: error text `ALL PASSED`, then a query shows the table does not exist.

### Task 2: Intake rules (web)

**Files:** Create `web/src/lib/intake.ts`, `web/src/lib/intake.test.ts`

**Produces:**
- `type Answers`, `type StepId = "hello"|"name"|"birth_year"|"goal"|"health"|"injuries"|"sex"|"body"|"experience"|"days"|"minutes"|"equipment"|"diet"|"allergies"|"meals"|"cuisine"|"review"|"done"`
- `STEPS: Record<StepId, {section: string; title: string; why: string}>`, option lists
- `visibleSteps(a): StepId[]` (`body` only when `sex` set)
- `nextStep(id, a)`, `prevStep(id, a): StepId`
- `stepError(id, a, year): string | null` (null = may continue)
- `firstUnanswered(a, year): StepId | null`, `resumeStep(row, year): StepId`
- `isMinor(birthYear, year): boolean`
- `healthFlags(ticked: string[]): {training_caution: boolean; see_professional: boolean}`
- `toggleChoice(list: string[], id: string): string[]` (`none` exclusive)
- `eatingGoal(a): "lose"|"maintain"|"gain"`
- `nutritionRow(a): {birth_year, sex, height_cm, weight_kg, goal, diet, see_professional} | null`
- `reviewRows(a): {step: StepId; label: string; value: string}[]`
- `gate(row: {status} | null, failed: boolean): "welcome"|"card"|"none"`
- `viaMood(step, s: {busy: boolean; invalid: boolean; newSection: boolean}): "idle"|"happy"|"unsure"|"thinking"`

- [ ] Write tests: step order and hidden `body`; each required step blocks when empty; name and body skippable; days 2–6; minor at `year-17`, adult at `year-18`; flags for each of a–e; `none` exclusive; goal mapping and override; `nutritionRow` null without all three body fields; resume to saved step, to first gap, to `review` when completed; `gate` all four outcomes; mood idle on the four sensitive steps even when busy or invalid.
- [ ] Run `npm test`: fails (module missing). Implement. Run: passes.

### Task 3: Agent service

**Files:** Create `agent/coach/intake.py`, `agent/tests/test_intake.py`; modify `agents.py`, `prompts.py`, `graph.py`, `main.py`

**Produces:** `async load_intake(sb) -> dict`; `intake_block(answers: dict, agent: str) -> str`; `AGENTS["via"]`; `ChatIn.agent` accepts `via`.

- [ ] Tests: Coach block has goal, days, equipment, injuries, caution and no birth year, height or weight; Nutrition block has diet, allergies, "never suggest" and the health flag; unknown choices and wrong types dropped; notes cut to 200 and newlines removed; empty answers give `""`; a database error gives `{}`; `via` has no tools; a `via` chat works, sends no chips, and its prompt says it cannot record answers; Coach chat's system prompt contains the injuries.
- [ ] Run `python3 -m pytest -q tests/test_intake.py`: fails. Implement (graph skips the tool node when a spec has no tools; empty `chip_scope` means no chips). Run all: passes.

### Task 4: Via and the welcome flow

**Files:** Modify `web/package.json`, `web/src/lib/coach.ts`; create `web/src/components/ViaAvatar.tsx`, `web/src/components/intake/{Question,Review,AskVia}.tsx`, `web/src/app/welcome/{page.tsx,WelcomeClient.tsx}`

**Consumes:** Task 2 exports; `streamCoach(message, signal, "via")`, `pingCoach`.

- [ ] `npm install --save-exact blobatar@2.7.0 @blobatar/react@2.7.0`.
- [ ] Flow: load row, resume; save on every Continue; Back, "Why I ask", section progress, "Ask Via", "Finish later" (keeps `completed`); focus moves to the question; under-18 clears answers and sets `skipped`; health step sets an existing nutrition profile's `see_professional` at once when true; Finish upserts `nutrition_profile` when `nutritionRow` is non-null; review edits return to review; "Delete my answers" confirms first.
- [ ] Run `npx tsc --noEmit`, `npm run lint`, `npm run build`: pass.

### Task 5: Entry from Today

**Files:** Modify `web/src/app/TodayClient.tsx`

- [ ] Query `intake_profile.status`; `gate` decides: redirect to `/welcome`, show the "Finish setting up with Via" card, or nothing. "My details" link when completed. Errors give `none`.
- [ ] Type check, lint, build pass.

### Task 6: Model checks, screens, docs

**Files:** Modify `agent/evals/{cases,fixture,run}.py`, `CLAUDE.md`

- [ ] Add cases `via_record`, `via_medical`, `via_human`, `coach_injury`, `nut_allergy`; fixture serves `intake_profile`. Offline selftest passes; run those five on both eval models with `--budget 0.5` and read the answers.
- [ ] Screenshot welcome questions, health, review and the Today card in dark, light and reduced motion at phone width, using a temporary preview page that fakes the database; delete it.
- [ ] Add to `CLAUDE.md` rules: the model never writes intake answers.
- [ ] Final: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`, `python3 -m pytest -q` all pass.
