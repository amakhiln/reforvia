# Via Moments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Via appears at six real moments around the app, with a Full / Quiet / Off setting.

**Architecture:** Pure rules in `lib/viaMoments.ts`; one `ViaPeek` component reads the device setting and draws Via; existing screens place it. Web only.

**Tech Stack:** Next.js 16, blobatar 2.7.0.

**Spec:** `docs/superpowers/specs/2026-11-29-via-moments-design.md`

## Global Constraints

- Never covering a control; no pop-ups; one Via per screen; at most one line.
- Nothing about missed or skipped days, bodies or weight.
- Lines are fixed text; numbers come from logs; no AI calls.
- No Via speech inside another agent's chat.
- Faces: idle, happy, unsure, thinking, wink, sleepy (waking only).
- Off removes Via everywhere except setup; Quiet keeps Via without lines; useful text never disappears.
- Stored on the device only; Full if unavailable.
- Commit only when the owner asks.

## Review Focus

- A tie with an old best, or a first-ever session of an exercise: not a new best.
- Looking up bests fails or is slow: finishing still works.
- The finish card appears once, and only the same day.
- Storage blocked: the app works, Via is Full.
- A narrow phone: the rest timer's buttons stay on screen.

---

### Task 1: Rules
**Files:** Create `web/src/lib/viaMoments.ts`, `viaMoments.test.ts`
**Produces:** `ViaMode`; `VIA_MODES`; `parseMode(raw)`; `lineFor(moment, turn)`; `newBest(history, workoutId)`; `finishLine(f: {sets, bests})`; `parseFinish(raw, today)`.
- [ ] Failing tests for each Review Focus item they own; implement; `npm test` passes.

### Task 2: Via component and setting
**Files:** Create `web/src/components/via/{useViaMode.ts,ViaPeek.tsx,ViaSetting.tsx}`; modify `ViaAvatar.tsx` (sleepy)
**Produces:** `useViaMode(): [ViaMode, set]` (server snapshot `off`); `ViaPeek({moment?, line?, face, pose?, size?, children?})`.
- [ ] Type check and lint pass.

### Task 3: Place the moments
**Files:** Modify `ChatScreen.tsx`, `RestTimer.tsx`, `WorkoutClient.tsx`, `TodayClient.tsx`, `AppShell.tsx` (ErrorNotice), `history`, `progress`, `summaries` pages
- [ ] Waking banner (sleepy, then ready once); rest timer; finish card and its summary; empty states; error notice (not in chats); unread review; setting at the bottom of Today.
- [ ] `tsc`, `lint`, `build` pass.

### Task 4: Look and verify
- [ ] Temporary preview page with a fake database: each moment in dark, light, reduced motion, Quiet, Off, and 320 px rest timer; check buttons are not covered; delete the page.
- [ ] All checks pass; update the spec status.
