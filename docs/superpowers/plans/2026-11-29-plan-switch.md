# Plan switch Implementation Plan

**Goal:** Switch back to an earlier plan from the Plan screen.

**Spec:** `docs/superpowers/specs/2026-11-29-plan-switch-design.md`

## Global Constraints

- Never edit an applied migration; the owner applies `0030`. Agents get no new write path. Commit only when the owner asks.
- Built inline; reviewed by the implementer (no reviewer agent was asked for).

## Review Focus

- Another user's plan or the shared template cannot be switched on.
- Switching never leaves zero or two active plans.
- Restore default while a huddle plan is active keeps it.
- Web deployed before `0030`: the Plan screen still works.
- A double tap on Switch.

### Task 1: Database (`supabase/migrations/0030_plan_switch.sql`)
- [x] `programs.activated_at` (existing rows = `created_at`); `activate_program(p_id uuid) returns uuid` (security invoker,
      authenticated only, rejects pending `plan_change`); `program_for_week` orders by `activated_at`; `reset_my_program`
      deletes the active plan only if `source = 'default'`, else deactivates it.
- [x] Rolled-back test of each, then the owner applies it and it is verified read-only.

### Task 2: Screen
- [x] `web/src/lib/plans.ts` + test: `earlierPlans(rows)` → inactive plans, newest first, with a line of days.
- [x] `web/src/components/OtherPlans.tsx` on the Plan screen; Today card query; Restore default and card wording.
- [x] `CLAUDE.md`; all four checks; browser run in dark, light and 320 px.
