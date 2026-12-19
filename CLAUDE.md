# Reforvia

Personal workout tracker (built from the owner's Excel plan), designed to become multi-user. Mobile-first PWA, kilograms everywhere.

## Layout
- `web/` Next.js 16 PWA (App Router, Tailwind v4 with CSS-variable tokens for dark/light, `@supabase/ssr`). Next 16 differs from older versions: read `web/node_modules/next/dist/docs/` before using unfamiliar APIs. Auth gating lives in `src/proxy.ts` (not middleware). Client components that call `new Date()` or `useParams` during render must sit under `<Suspense>` in a server `page.tsx`.
- `agent/` Python service (FastAPI + LangGraph) on Render. `coach/graph.py` is the chat Coach (read-only tools, streams SSE), `coach/analyst.py` is the weekly Analyst (no tools, numbers come from SQL), and `coach/huddle.py` is the plan huddle (endpoints in `coach/huddle_api.py`). The Nutrition agent shares the chat service (`coach/agents.py` lists the agents; the request's `agent` field picks one). Its targets come from `coach/nutrition.py`, not the model; food values come from the read-only `foods` table (IFCT 2017, loaded by `scripts/import_ifct.py`). Agents call Supabase over REST with the user's own JWT so RLS applies. Only the weekly job uses the server-side secret key.
- `supabase/migrations/` numbered SQL, applied in order in the Supabase SQL editor.
- `scripts/generate_seed.py` rebuilds `0002_seed_default_program.sql` from the Excel plan.
- `scripts/import_asap.py` builds migration 0034 (trainer course notes) for the Coach's read-only `search_knowledge` tool. The `knowledge` table has no select grant; only the capped `search_knowledge()` rpc reads it. The notes are general and lose to the user's log and the plan's progression rule. Not reviewed by a trainer; check you may serve the source document.
- `scripts/import_wger.py` builds migrations 0009+ (wger exercises) and uploads their media to Supabase Storage. Run locally only; it needs the secret key for the upload step.
- `render.yaml` Render blueprint for the agent service.

## Commands
- Web (in `web/`): `npm run dev`, `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`
- Agent (in `agent/`, with a venv): `pip install -r requirements-dev.txt`, `pytest` (no network or API key needed)
- Run all four checks (test, tsc, lint, pytest) before calling work done. Look at UI changes in a browser in both dark and light themes.

## Rules
- Never edit an applied migration. Add the next numbered file. Every table gets RLS with `user_id = (select auth.uid())`.
- The Coach never changes plan or log data. It may only create proposals (`agent_proposals`); the user approves on a card and SQL applies them as that user. Do not add write tools without asking.
- Setup answers (`intake_profile`) are written only by the app, from what the user chose or typed. No agent writes them. Via's tools (`coach/via.py`) never read or write: they offer a typed answer the user must tap to save, or re-ask the health check, which is never filled from text. Looks, tips and proportion figures are fixed text, hidden when the health check flags anything. Keep `web/src/lib/intake.ts` and `agent/coach/intake.py` / `via.py` choices in step. `blobatar` is pinned: upgrading it redraws Via.
- The plan huddle (`coach/huddle.py`, a LangGraph with a fixed turn order) never writes plan data: it stores a `new_plan` proposal, and only `apply_new_plan` writes it when the user approves. Code builds the week, sets every number and checks every pick; Via's lines are fixed text. The health gate lives in `huddle.gate` (mirrored by `web/src/lib/huddle.ts`): see-a-doctor means no huddle; the food flag means no Nutrition turn and no targets. Via hosting the huddle is the one place Via speaks beside other agents. Both chats (Coach, Nutrition) can offer a huddle with `offer_huddle`: it runs `huddle.gate` and only shows a Start card that links to `/huddle`. It never starts one. In the huddle, only a Coach reply with `intent: change` that really differs from the card makes a new card; answers and clarifying questions leave it alone. Before a plan, a typed message is read for intent (`talk`: answer first; `build`: go on), and the Build button (`go`) skips that read.
- A user can have several plans. Anything that reads "the plan" must read the active one (`programs.is_active`). Only `apply_new_plan`, `activate_program` and `reset_my_program` change which one that is.
- `coach/pool.py` and `coach/week.py` (exercise tags and plan rules) are not yet reviewed by a trainer. Pool names must match library rows, and their equipment and injury ids must match `web/src/lib/intake.ts`. After changing a huddle prompt, rerun `python3 -m evals.huddle` (costs money).
- `SUPABASE_SECRET_KEY` is server-only: never in `web/`, never in `NEXT_PUBLIC_*`, never logged.
- Progression: double progression (hold load until all sets hit the top of the rep range, then +1 kg under 10 kg, +2.5 kg under 50, else +5). Estimated 1RM is Epley, reps 1 to 12 only.
- Charts follow one accent colour, thin marks, tooltips, a table view, and keyboard support.
- Keep UI polished: this is a product the owner presents as his own.

## Status
Phases 1 to 4 done: logging, progress and PRs, Coach chat, weekly reviews with push. Not yet verified against real services: live model calls through OpenRouter, real Supabase PostgREST queries, Docker build on Render, push delivery to phones.

## Next (Phase 5)
Offline logging (queue sets locally and sync). Done: plan editor, wger exercise library import (provenance columns kept: source, license, author, source_url; media in `exercise_media` and the `exercise-media` bucket).
