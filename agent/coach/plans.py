"""What other parts of the service need to know about the user's plan."""
from __future__ import annotations

import logging
from datetime import datetime
from typing import Any

from .supa import SupabaseError, UserSupabase

log = logging.getLogger("coach.plans")


async def active_huddle_plan(sb: UserSupabase) -> dict[str, Any] | None:
    """{"started": date, "days": n} for the active plan if a huddle made it, else None. The default plan every new account
    gets is not a commitment, so it never counts. A database problem (or a database without 0029) also means None."""
    try:
        rows = await sb.select(
            "programs",
            {"select": "created_at,program_sessions(is_optional,kind)", "source": "eq.huddle", "is_active": "eq.true", "user_id": "not.is.null", "limit": "1"},
        )
        if not rows:
            return None
        days = sum(1 for s in rows[0].get("program_sessions") or [] if not s["is_optional"] and s["kind"] == "strength")
        started = datetime.fromisoformat(rows[0]["created_at"].replace("Z", "+00:00")).date()
    except (SupabaseError, KeyError, TypeError, ValueError) as exc:
        log.warning("could not load the huddle plan: %s", exc)
        return None
    return {"started": started, "days": days} if days else None
