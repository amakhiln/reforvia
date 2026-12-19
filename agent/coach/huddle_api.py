"""The plan huddle's two endpoints. This is the only place the huddle touches the database: it loads what the engine
needs as the signed-in user, counts the turns, streams the engine's events, and stores the finished card as a proposal.
Approving it uses the ordinary proposal routes; nothing here writes plan data."""
from __future__ import annotations

import asyncio
import json
import logging
import math
import uuid
from datetime import date, datetime, timezone
from typing import Any, AsyncIterator, Callable, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Header
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from .auth import AuthError, authenticate
from .config import Settings
from .huddle import ASK_PRO, DOCTOR, MESSAGE_MAX, SETUP, Context, HuddleError, gate, open_huddle, revise, talk
from .pending import supersede
from .pool import POOL
from .proposals import create_proposal
from .ratelimit import SlidingWindow
from .supa import SupabaseError, UserSupabase
from .week import NoPlan, build_week

log = logging.getLogger("coach.huddle")

FAILED = "The huddle hit a problem. Please try again."
LIMIT = "That's today's limit for plan huddles. It resets tomorrow."
OPENING_TURNS = {"full": 3, "coach_only": 1}  # the most agent turns an opening can use


class Heard(BaseModel):
    who: str = Field(max_length=16)
    text: str = Field(max_length=MESSAGE_MAX)


class HuddleIn(BaseModel):
    tz: str | None = Field(default=None, max_length=64)
    # Before any plan: a typed message is read for intent (a question is answered first); go skips that and builds now.
    message: str | None = Field(default=None, max_length=MESSAGE_MAX)
    go: bool = False
    history: list[Heard] = Field(default_factory=list, max_length=12)  # what the app has on screen, so the Coach remembers it


class HuddleMessage(HuddleIn):
    to: Literal["coach", "nutrition"]
    message: str = Field(min_length=1, max_length=MESSAGE_MAX)  # type: ignore[assignment]


def _today(tz: str | None) -> date:
    try:
        return datetime.now(ZoneInfo(tz or "UTC")).date()
    except Exception:
        return datetime.now(timezone.utc).date()


def _sse(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


def _custom(name: str, value: Any) -> str:
    return _sse({"type": "CUSTOM", "name": name, "value": value})


def _error(status: int, message: str, **extra: Any) -> JSONResponse:
    return JSONResponse({"error": message, **extra}, status_code=status)


async def _load(sb: UserSupabase, today: date) -> Context:
    names = ",".join(f'"{p.name}"' for p in POOL)
    intake, profile, weekly, library = await asyncio.gather(
        sb.select("intake_profile", {"select": "status,answers", "limit": "1"}),
        sb.select("nutrition_profile", {"select": "birth_year,sex,height_cm,weight_kg,goal,see_professional", "limit": "1"}),
        sb.rpc("weekly_summary", {"p_weeks": 5, "p_today": today.isoformat()}),
        sb.select("exercises", {"select": "id,name", "owner_id": "is.null", "name": f"in.({names})"}),
    )
    row = intake[0] if intake else None
    answers = (row or {}).get("answers")
    return Context(
        answers=answers if isinstance(answers, dict) else {},
        gate=gate(row, today),
        profile=profile[0] if profile else None,
        weekly=[{"sessions": w["sessions"]} for w in weekly or []],
        ids={e["name"]: e["id"] for e in library},
        today=today,
    )


def _possible(ctx: Context) -> bool:
    try:
        build_week(ctx.answers, set(ctx.ids))
    except NoPlan:
        return False
    return True


def huddle_router(settings: Settings, limiter: SlidingWindow, http: Callable[[], Any], model: Callable[[], Any]) -> APIRouter:
    router = APIRouter()

    async def handle(body: HuddleIn, authorization: str | None, proposal_id: str | None):
        if settings.missing():
            return _error(503, "The coach service is not configured.")
        client = http()
        try:
            user_id, token = await authenticate(authorization, settings.supabase_url, settings.supabase_key, client)
        except AuthError as exc:
            return _error(401, str(exc))
        wait = limiter.hit(user_id)
        if wait:
            secs = math.ceil(wait)
            return JSONResponse(
                {"error": f"You're going too quickly. Wait {secs} second{'s' if secs != 1 else ''} and try again."},
                status_code=429, headers={"Retry-After": str(secs)},
            )
        try:
            llm = model()
        except Exception:
            log.exception("could not build the model")
            return _error(503, "The coach model isn't configured (is OPENROUTER_API_KEY set?).")

        sb = UserSupabase(settings.supabase_url, settings.supabase_key, token, client)
        today = _today(body.tz)
        card: dict[str, Any] | None = None
        try:
            if proposal_id:
                rows = await sb.select("agent_proposals", {
                    "select": "id,payload", "id": f"eq.{proposal_id}", "kind": "eq.new_plan", "status": "eq.pending",
                    "expires_at": f"gt.{datetime.now(timezone.utc).isoformat()}", "limit": "1",
                })
                if not rows:
                    return _error(404, "That plan is no longer waiting. Start a new huddle.")
                card = rows[0]
            ctx = await _load(sb, today)
            if ctx.gate in ("see_doctor", "finish_setup"):
                return _error(409, DOCTOR if ctx.gate == "see_doctor" else SETUP, gate=ctx.gate)
            if isinstance(body, HuddleMessage) and body.to == "nutrition" and ctx.gate == "coach_only":
                return _error(409, ASK_PRO, gate=ctx.gate)
            async def register(turns: int) -> bool:
                reg = await sb.rpc("agent_register_huddle_turns", {"p_day": today.isoformat(), "p_turns": turns, "p_limit": settings.huddle_daily_limit})
                row = reg[0] if isinstance(reg, list) and reg else reg
                return bool(row and row.get("allowed"))

            asking = bool(body.message and body.message.strip()) and not body.go and not card  # a typed message before any plan
            turns = 1 if card or asking else OPENING_TURNS[ctx.gate] if _possible(ctx) else 0  # a week that cannot be built calls no model
            if turns and not await register(turns):
                return _error(429, LIMIT)
        except SupabaseError as exc:
            log.warning("database error before the huddle: %s", exc)
            return _error(502, "The huddle couldn't reach your data. Try again in a moment.")

        heard = [h.model_dump() for h in body.history]
        said = (body.message or "").strip()

        async def talk_then_build() -> AsyncIterator[tuple]:
            wants_plan = False
            async for event in talk(llm, ctx, said, heard):
                if event[0] == "intent":
                    wants_plan = event[1] == "build"
                else:
                    yield event
            if wants_plan:  # the opening's own turns are counted now; the talk turn was counted already
                if _possible(ctx) and not await register(OPENING_TURNS[ctx.gate]):  # a week that cannot be built calls no model
                    raise HuddleError(LIMIT)
                async for event in open_huddle(llm, ctx, [*heard, {"who": "you", "text": said}]):
                    yield event

        if card and isinstance(body, HuddleMessage):
            events = revise(llm, ctx, card["payload"], body.to, body.message, heard)
        elif asking:
            events = talk_then_build()
        else:
            events = open_huddle(llm, ctx, [*heard, {"who": "you", "text": said}] if said else heard)

        async def stream() -> AsyncIterator[str]:
            yield ":" + " " * 2048 + "\n\n"  # padding so any proxy in the path starts passing bytes through at once
            run_id, tokens_in, tokens_out = str(uuid.uuid4()), 0, 0
            yield _sse({"type": "RUN_STARTED", "threadId": "huddle", "runId": run_id})
            failure = None
            try:
                async for event in events:
                    if event[0] == "thinking":
                        yield _custom("thinking", {"who": event[1]})
                    elif event[0] == "line":
                        yield _custom("line", event[1])
                    elif event[0] == "usage":
                        tokens_in, tokens_out = tokens_in + event[1], tokens_out + event[2]
                    elif event[0] == "plan":
                        _, payload, summary, preview = event
                        proposal = await create_proposal(sb, user_id, "new_plan", payload, summary, preview)
                        retired = await supersede(sb, proposal["id"], "new_plan")  # only after the new one is stored
                        extra = {"replaces": retired} if retired else {}
                        yield _custom("proposal", {**proposal, "targets": payload.get("targets"), **extra})
            except HuddleError as exc:
                failure = str(exc)
            except Exception:
                log.exception("huddle failed")
                failure = FAILED
            if tokens_in or tokens_out:
                try:
                    await sb.rpc("agent_add_tokens", {"p_day": today.isoformat(), "p_input": tokens_in, "p_output": tokens_out})
                except SupabaseError as exc:
                    log.warning("could not record huddle tokens: %s", exc)
            log.info("huddle %s: model %s, tokens in/out %d/%d, %s", "message" if card else "opening", settings.model, tokens_in, tokens_out, failure or "ok")
            if failure:
                yield _sse({"type": "RUN_ERROR", "message": failure})
            else:
                yield _sse({"type": "RUN_FINISHED", "threadId": "huddle", "runId": run_id})

        return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @router.post("/huddle")
    async def start(body: HuddleIn, authorization: str | None = Header(default=None)):
        return await handle(body, authorization, None)

    @router.post("/huddle/{proposal_id}/message")
    async def message(proposal_id: UUID, body: HuddleMessage, authorization: str | None = Header(default=None)):
        return await handle(body, authorization, str(proposal_id))

    return router
