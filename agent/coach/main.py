from __future__ import annotations

import asyncio
import json
import logging
import math
import time
import uuid
from contextlib import asynccontextmanager
from datetime import date, datetime
from typing import Any, AsyncIterator, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
import hmac

from fastapi import BackgroundTasks, FastAPI, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.errors import GraphRecursionError
from pydantic import BaseModel, Field

from .analyst import PushSend, build_analyst_graph, make_web_push, review_week_start, run_weekly, service_client, summarise_user
from .agents import AGENTS, AgentSpec
from .auth import AuthError, authenticate
from .cards import card_for, proposal_for, setup_event_for
from .pending import load_pending, pending_block
from .proposals import decide
from .config import Settings
from .graph import build_graph
from .grounding import ungrounded
from .huddle_api import huddle_router
from .intake import intake_block, load_intake
from .llm import build_model, build_suggest_model
from .memory import load_memories, memory_block
from .prompts import build_system_prompt
from .ratelimit import SlidingWindow
from .suggest import suggest
from .summary import load_summary, summary_block, update_summary
from .supa import SupabaseError, UserSupabase

log = logging.getLogger("coach")


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    agent: Literal["coach", "nutrition", "via"] = "coach"
    tz: str | None = Field(default=None, max_length=64)


def _text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
    return ""


def _sse(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


def _local_today(tz: str | None) -> tuple[date, str]:
    name = tz or "UTC"
    try:
        return datetime.now(ZoneInfo(name)).date(), name
    except Exception:
        return datetime.utcnow().date(), "UTC"


def create_app(
    settings: Settings | None = None,
    model: Any = None,
    http: httpx.AsyncClient | None = None,
    push: PushSend | None = None,
    suggest_model: Any = None,
) -> FastAPI:
    settings = settings or Settings()
    limiter = SlidingWindow(settings.rate_per_minute)
    state: dict[str, Any] = {"tasks": set(), "http": http, "graphs": {}, "analyst": None, "push": push, "push_built": push is not None}

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        if state["http"] is None:
            state["http"] = httpx.AsyncClient()
            owned = True
        else:
            owned = False
        if not settings.allowed_origins:
            log.warning("ALLOWED_ORIGINS is empty: browsers on other origins will be blocked by CORS.")
        yield
        if owned:
            await state["http"].aclose()

    app = FastAPI(title="Workout coach", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["authorization", "content-type"],
        max_age=600,
    )

    def get_llm(streaming: bool):
        if model is not None:
            return model
        return build_model(settings, streaming)

    def get_small_llm():
        """The small cheap model for chips and the chat summary. With an injected chat model (tests) it stays off unless
        a suggest model is injected too."""
        if suggest_model is not None:
            return suggest_model
        if model is not None:
            return None
        if "small" not in state:
            try:
                state["small"] = build_suggest_model(settings)
            except Exception:
                log.warning("could not build the small model", exc_info=True)
                state["small"] = None
        return state["small"]

    def get_graph(spec: AgentSpec):
        if spec.name not in state["graphs"]:
            state["graphs"][spec.name] = build_graph(get_llm(streaming=True), spec)
        return state["graphs"][spec.name]

    def get_analyst():
        if state["analyst"] is None:
            state["analyst"] = build_analyst_graph(get_llm(streaming=False))
        return state["analyst"]

    def get_push() -> PushSend | None:
        if not state["push_built"]:
            state["push"], state["push_built"] = make_web_push(settings), True
        return state["push"]

    app.include_router(huddle_router(settings, limiter, lambda: state["http"], lambda: get_llm(streaming=False)))

    @app.get("/health")
    async def health() -> dict[str, Any]:
        return {"ok": True, "configured": not settings.missing()}

    @app.post("/chat")
    async def chat(body: ChatIn, authorization: str | None = Header(default=None)):
        if settings.missing():
            return JSONResponse({"error": "The coach service is not configured."}, status_code=503)
        client: httpx.AsyncClient = state["http"]
        t0 = time.perf_counter()

        try:
            user_id, token = await authenticate(authorization, settings.supabase_url, settings.supabase_key, client)
        except AuthError as exc:
            return JSONResponse({"error": str(exc)}, status_code=401)

        wait = limiter.hit(user_id)  # before any database or model work, so a refused burst costs nothing
        if wait:
            secs = math.ceil(wait)
            return JSONResponse(
                {"error": f"You're sending messages too quickly. Wait {secs} second{'s' if secs != 1 else ''} and try again."},
                status_code=429,
                headers={"Retry-After": str(secs)},
            )

        # Do everything that can fail cheaply before the message is counted against the daily cap,
        # so a misconfigured model or a database hiccup never costs the user a message.
        try:
            spec = AGENTS[body.agent]
            graph = get_graph(spec)
        except Exception:
            log.exception("could not build the model")
            return JSONResponse({"error": "The coach model isn't configured (is OPENROUTER_API_KEY set?)."}, status_code=503)

        sb = UserSupabase(settings.supabase_url, settings.supabase_key, token, client)
        today, tz = _local_today(body.tz)

        try:
            rows = await sb.select(
                "coach_messages",
                {"select": "role,content", "agent": f"eq.{spec.name}", "order": "created_at.desc", "limit": str(settings.history_messages)},
            )
            via = spec.name == "via"  # counted apart, so setup never uses up the Coach's messages
            counter, limit = ("agent_register_via_message", settings.via_daily_limit) if via else ("agent_register_message", settings.daily_message_limit)
            reg = await sb.rpc(counter, {"p_day": today.isoformat(), "p_limit": limit})
            row = reg[0] if isinstance(reg, list) and reg else reg
            if not row or not row.get("allowed"):
                reached = "That's today's limit for questions to Via. The buttons still work." if via else f"You've reached today's limit of {limit} coach messages. It resets tomorrow."
                return JSONResponse({"error": reached}, status_code=429)
        except SupabaseError as exc:
            log.warning("database error before chat: %s", exc)
            return JSONResponse({"error": "The coach couldn't reach your data. Try again in a moment."}, status_code=502)

        # Saving the question runs alongside the model call instead of in front of it; it is awaited before the reply is saved.
        save_question = asyncio.create_task(
            sb.insert("coach_messages", {"user_id": user_id, "agent": spec.name, "role": "user", "content": body.message})
        )

        async def question_saved() -> None:
            try:
                await save_question
            except SupabaseError as exc:
                log.warning("could not save the question: %s", exc)

        history = [
            (HumanMessage if r["role"] == "user" else AIMessage)(content=r["content"]) for r in reversed(rows)
        ]
        while history and isinstance(history[0], AIMessage):  # providers expect the conversation to start with the user
            history.pop(0)
        messages = [*history, HumanMessage(content=body.message)]

        memories = await load_memories(sb) if spec.personal else []  # the user's notes; empty if the database hiccups, never a failed chat
        intake = intake_block(await load_intake(sb), spec.name) if spec.personal else ""  # what they told Via during setup
        earlier = await load_summary(sb) if spec.summary else ""  # what scrolled out of the window; empty if none or the database hiccups
        pending = await load_pending(sb) if spec.name == "coach" else None  # so the user can adjust it by chatting
        cfg = {"configurable": {"sb": sb, "tz": tz, "user_id": user_id, "memories": memories, "intake": intake, "summary": earlier, "pending": pending}, "recursion_limit": 14}

        async def stream() -> AsyncIterator[str]:
            buf: list[str] = []
            announced: set[str] = set()
            t_model = time.perf_counter()
            first_token: float | None = None
            finish: str | None = None
            final: dict[str, Any] | None = None  # the finished conversation, including what the tools returned
            last_step: int | None = None
            tokens_in = tokens_out = 0
            run_id, msg_id = str(uuid.uuid4()), str(uuid.uuid4())
            text_open = False
            seen_results: set[str] = set()
            # Events follow the AG-UI protocol (docs.ag-ui.com) so a standard client can read the stream later.
            yield _sse({"type": "RUN_STARTED", "threadId": "coach", "runId": run_id})
            try:
                async for mode, payload in graph.astream({"messages": messages}, config=cfg, stream_mode=["messages", "values"]):
                    if mode == "values":
                        final = payload
                        for msg in payload.get("messages", []):
                            if isinstance(msg, ToolMessage) and msg.tool_call_id not in seen_results:
                                seen_results.add(msg.tool_call_id)
                                yield _sse({"type": "TOOL_CALL_END", "toolCallId": msg.tool_call_id})
                                text = _text(msg.content) or str(msg.content)
                                card = card_for(msg.name or "", text)
                                if card:
                                    yield _sse({"type": "CUSTOM", "name": "card", "value": card})
                                proposal = proposal_for(text)
                                if proposal:
                                    yield _sse({"type": "CUSTOM", "name": "proposal", "value": proposal})
                                setup = setup_event_for(msg.name or "", text) if spec.name == "via" else None
                                if setup:
                                    yield _sse({"type": "CUSTOM", "name": setup[0], "value": setup[1]})
                        continue
                    chunk, meta = payload
                    if meta.get("langgraph_node") != "agent":
                        continue
                    for tc in getattr(chunk, "tool_call_chunks", None) or []:
                        name, tc_id = tc.get("name"), tc.get("id")
                        if name and tc_id and tc_id not in announced:
                            announced.add(tc_id)
                            yield _sse({"type": "TOOL_CALL_START", "toolCallId": tc_id, "toolCallName": name})
                    text = _text(chunk.content)
                    if text:
                        if not text_open:
                            text_open = True
                            yield _sse({"type": "TEXT_MESSAGE_START", "messageId": msg_id, "role": "assistant"})
                        step = meta.get("langgraph_step")
                        if buf and last_step is not None and step != last_step:
                            buf.append("\n\n")
                            yield _sse({"type": "TEXT_MESSAGE_CONTENT", "messageId": msg_id, "delta": "\n\n"})
                        last_step = step
                        if first_token is None:
                            first_token = time.perf_counter() - t_model
                        buf.append(text)
                        yield _sse({"type": "TEXT_MESSAGE_CONTENT", "messageId": msg_id, "delta": text})
                    reason = (getattr(chunk, "response_metadata", None) or {}).get("finish_reason")
                    if reason:
                        finish = reason
                    usage = getattr(chunk, "usage_metadata", None)
                    if usage:
                        tokens_in += int(usage.get("input_tokens", 0) or 0)
                        tokens_out += int(usage.get("output_tokens", 0) or 0)
            except GraphRecursionError:
                yield _sse({"type": "RUN_ERROR", "message": "That took too many steps. Try a more specific question."})
                return
            except Exception:
                log.exception("coach run failed")
                yield _sse({"type": "RUN_ERROR", "message": "The coach hit a problem. Please try again."})
                return

            answer = "".join(buf).strip()
            if not answer:
                # Say what happened instead of saving a vague reply into the history.
                log.warning(
                    "empty reply: model=%s finish_reason=%s tools=%d tokens in/out %d/%d reasoning=%s max_tokens=%d "
                    "(finish_reason=length means hidden reasoning used the whole output limit: lower COACH_REASONING or raise COACH_MAX_OUTPUT_TOKENS)",
                    settings.model, finish, len(announced), tokens_in, tokens_out, settings.reasoning, settings.max_output_tokens,
                )
                yield _sse({"type": "RUN_ERROR", "message": f"The coach didn't produce an answer (reason: {finish or 'unknown'}). Please try again."})
                return
            yield _sse({"type": "TEXT_MESSAGE_END", "messageId": msg_id})
            tools_used = [m.name or "" for m in (final or {}).get("messages", []) if isinstance(m, ToolMessage)]
            suggest_llm = get_small_llm() if settings.suggestions and spec.chip_scope else None
            # Chips are written while the reply is saved, so they add little waiting.
            chips_task = (
                asyncio.create_task(asyncio.wait_for(suggest(suggest_llm, body.message, answer, tools_used, spec.chip_scope), timeout=6))
                if suggest_llm is not None
                else None
            )
            # Live check: does the reply state figures that are in neither the data the tools returned, the conversation,
            # nor the Coach's own instructions? Only logged, never blocked. It runs while the reply is being saved.
            sources = [
                _text(msg.content) or str(msg.content) for msg in (final or {}).get("messages", []) if isinstance(msg, ToolMessage)
            ] + [r["content"] for r in rows] + [build_system_prompt(today, tz, memory_block(memories) + intake + summary_block(earlier) + pending_block(pending))]
            check = asyncio.create_task(asyncio.to_thread(ungrounded, answer, sources, body.message))
            await question_saved()  # the question is stored before the reply
            try:
                await sb.insert("coach_messages", {"user_id": user_id, "agent": spec.name, "role": "assistant", "content": answer})
                if tokens_in or tokens_out:
                    await sb.rpc("agent_add_tokens", {"p_day": today.isoformat(), "p_input": tokens_in, "p_output": tokens_out})
            except SupabaseError as exc:
                log.warning("could not save coach reply: %s", exc)
            if spec.summary and settings.chat_summary and (small := get_small_llm()) is not None:
                # Runs after the reply is saved and never delays it; the next chat reads whatever it wrote.
                task = asyncio.create_task(update_summary(sb, user_id, small, settings.history_messages))
                state["tasks"].add(task)
                task.add_done_callback(state["tasks"].discard)
            try:
                unsourced = await check
            except Exception:  # a failing check must never break a reply
                log.exception("number check failed")
                unsourced = []
            if unsourced:
                log.warning("reply has figures not found in the data: %s (model %s, %d tools)", unsourced[:6], settings.model, len(announced))
            log.info(
                "coach reply: before model %.2fs, model first token %.2fs, total %.2fs, tools %d, tokens in/out %d/%d, unsourced figures %d",
                t_model - t0, first_token or 0.0, time.perf_counter() - t0, len(announced), tokens_in, tokens_out, len(unsourced),
            )
            if chips_task is not None:
                try:
                    chips = await chips_task
                except Exception:  # a timeout or failure never affects the reply
                    chips = []
                if chips:
                    yield _sse({"type": "CUSTOM", "name": "suggestions", "value": chips})
            yield _sse({"type": "RUN_FINISHED", "threadId": "coach", "runId": run_id})

        async def events() -> AsyncIterator[str]:
            # An SSE comment with padding goes out first so any proxy in the path starts passing bytes through at once.
            yield ":" + " " * 2048 + "\n\n"
            try:
                async for frame in stream():
                    yield frame
            finally:
                await question_saved()

        return StreamingResponse(
            events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
        )

    async def _decide(proposal_id: UUID, approve: bool, authorization: str | None):
        if settings.missing():
            return JSONResponse({"error": "The coach service is not configured."}, status_code=503)
        client: httpx.AsyncClient = state["http"]
        try:
            _, token = await authenticate(authorization, settings.supabase_url, settings.supabase_key, client)
        except AuthError as exc:
            return JSONResponse({"error": str(exc)}, status_code=401)
        sb = UserSupabase(settings.supabase_url, settings.supabase_key, token, client)
        try:
            row = await decide(sb, str(proposal_id), approve)
        except SupabaseError as exc:
            log.warning("proposal decision failed: %s", exc)
            return JSONResponse({"error": "Couldn't record your decision. Try again in a moment."}, status_code=502)
        if row is None:
            return JSONResponse({"error": "That proposal wasn't found."}, status_code=404)
        # status says how it ended: applied, rejected, expired, failed, or what it already was if decided twice
        return {"id": row["id"], "status": row["status"], "decided_at": row.get("decided_at")}

    @app.post("/proposals/{proposal_id}/approve")
    async def approve_proposal(proposal_id: UUID, authorization: str | None = Header(default=None)):
        return await _decide(proposal_id, True, authorization)

    @app.post("/proposals/{proposal_id}/reject")
    async def reject_proposal(proposal_id: UUID, authorization: str | None = Header(default=None)):
        return await _decide(proposal_id, False, authorization)

    @app.post("/internal/weekly-run", status_code=202)
    async def weekly_run(
        background: BackgroundTasks,
        wait: bool = False,
        x_cron_secret: str | None = Header(default=None),
    ):
        """Called by the scheduler (pg_cron). Writes last week's summary for every user who trained and has none yet.
        Safe to call repeatedly: users who already have a summary for the week are skipped."""
        if not settings.cron_secret or not settings.analyst_ready():
            return JSONResponse({"error": "Scheduled summaries are not configured."}, status_code=503)
        if not x_cron_secret or not hmac.compare_digest(x_cron_secret.encode(), settings.cron_secret.encode()):
            return JSONResponse({"error": "Forbidden"}, status_code=403)
        try:
            analyst = get_analyst()
        except Exception:
            log.exception("could not build the analyst model")
            return JSONResponse({"error": "The model isn't configured (is OPENROUTER_API_KEY set?)."}, status_code=503)
        week = review_week_start(settings.analyst_tz)

        async def job() -> dict[str, int]:
            return await run_weekly(settings, state["http"], analyst, week, get_push())

        if wait:
            return {"week_start": week.isoformat(), **await job()}
        background.add_task(job)
        return {"started": True, "week_start": week.isoformat()}

    @app.post("/summaries/generate")
    async def generate_mine(authorization: str | None = Header(default=None)):
        """Lets a signed-in user create the summary of the last finished week now. One per week, so it cannot be spammed for cost."""
        if settings.missing() or not settings.analyst_ready():
            return JSONResponse({"error": "Weekly summaries are not configured."}, status_code=503)
        client: httpx.AsyncClient = state["http"]
        try:
            user_id, _ = await authenticate(authorization, settings.supabase_url, settings.supabase_key, client)
        except AuthError as exc:
            return JSONResponse({"error": str(exc)}, status_code=401)
        try:
            analyst = get_analyst()
        except Exception:
            log.exception("could not build the analyst model")
            return JSONResponse({"error": "The model isn't configured (is OPENROUTER_API_KEY set?)."}, status_code=503)
        week = review_week_start(settings.analyst_tz)
        try:
            status = await summarise_user(service_client(settings, client), analyst, user_id, week, get_push())
        except SupabaseError as exc:
            log.warning("on-demand summary failed: %s", exc)
            return JSONResponse({"error": "Couldn't create the summary. Try again in a moment."}, status_code=502)
        except Exception:
            log.exception("on-demand summary failed")
            return JSONResponse({"error": "Couldn't create the summary. Try again in a moment."}, status_code=500)
        return {"status": status, "week_start": week.isoformat()}

    return app


app = create_app()
