"use client";

import { useState } from "react";
import { toast } from "@yusufceng1z/ding-react";
import { InlineSpinner } from "@/components/AppShell";
import { startOfWeekISO } from "@/lib/dates";
import { getSupabase } from "@/lib/supabase/client";

type Kind = "logs" | "plan";

const COPY: Record<Kind, { button: string; warn: string; confirm: string }> = {
  logs: {
    button: "Clear this week’s logs",
    warn: "This permanently deletes every workout, set and skip mark since Monday. Your plan and older history stay.",
    confirm: "Delete this week’s logs",
  },
  plan: {
    button: "Restore default plan",
    warn: "Your plan becomes the default program. If you’re on a huddle plan, it stays under Your other plans on the Plan screen. If you’re on a default plan, it is replaced, with your edits. Logged workouts and history are kept.",
    confirm: "Restore default plan",
  },
};

/** Two resets, each behind a confirmation: wipe this week's logs, or put the default plan back. */
export function ResetWeek({ onDone }: { onDone: () => void }) {
  const [pending, setPending] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(kind: Kind) {
    setBusy(true);
    try {
      const sb = getSupabase();
      const { error } =
        kind === "logs"
          ? await sb.from("workouts").delete().gte("performed_on", startOfWeekISO())
          : await sb.rpc("reset_my_program");
      if (error) throw error;
      // no error check: a database without the skip table has no marks to clear
      if (kind === "logs") await sb.from("session_skips").delete().gte("skipped_on", startOfWeekISO());
      setPending(null);
      toast.success(kind === "logs" ? "This week’s logs cleared" : "Default plan restored");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : ((e as { message?: string })?.message ?? "Reset failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Reset" className="space-y-3">
      <h2 className="tag text-muted">Reset</h2>
      {pending ? (
        <div role="alertdialog" aria-label={COPY[pending].button} className="rounded-2xl bg-surface p-4">
          <p className="text-sm">{COPY[pending].warn}</p>
          <div className="mt-4 flex gap-2">
            <button
              onClick={() => void run(pending)}
              disabled={busy}
              className={`tag inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl disabled:opacity-50 ${pending === "logs" ? "bg-danger text-bg" : "bg-accent text-accent-ink"}`}
            >
              {busy ? (
                <>
                  <InlineSpinner /> Working…
                </>
              ) : (
                COPY[pending].confirm
              )}
            </button>
            <button onClick={() => setPending(null)} disabled={busy} className="tag h-11 rounded-xl border-2 border-line px-4">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(COPY) as Kind[]).map((k) => (
            <button key={k} onClick={() => setPending(k)} className="tag min-h-11 rounded-xl border-2 border-line px-3 py-2.5">
              {COPY[k].button}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
