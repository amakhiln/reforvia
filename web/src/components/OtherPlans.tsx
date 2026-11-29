"use client";

import { useRef, useState } from "react";
import { toast } from "@yusufceng1z/ding-react";
import { InlineSpinner } from "@/components/AppShell";
import { formatShortDate, localISO } from "@/lib/dates";
import type { EarlierPlan } from "@/lib/plans";
import { getSupabase } from "@/lib/supabase/client";

/** Earlier plans, each of which can be switched back on. The one in use then joins this list. */
export function OtherPlans({ plans, onSwitched }: { plans: EarlierPlan[]; onSwitched: () => Promise<void> }) {
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false); // set at once, so a second tap in the same moment is ignored

  async function switchTo(id: string) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      // one database step, so there is never a moment with no plan in use
      const { error } = await getSupabase().rpc("activate_program", { p_id: id });
      if (error) throw error;
      await onSwitched();
      setAsking(null);
      toast.success("Plan switched");
    } catch (e) {
      toast.error((e as { message?: string })?.message ?? "Couldn’t switch plans");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  if (!plans.length) return null;
  return (
    <section aria-label="Your other plans" className="space-y-3 pt-4">
      <h2 className="tag text-muted">Your other plans</h2>
      <p className="text-sm text-muted">An older plan may not reflect sore areas or equipment you’ve changed since it was made.</p>
      <ul className="space-y-2">
        {plans.map((p) => (
          <li key={p.id} className="rounded-2xl bg-surface p-4">
            <p className="break-words font-semibold">{p.name}</p>
            <p className="mt-1 text-sm text-muted">{p.days}</p>
            <p className="tag mt-1 text-muted">
              {p.from} · {formatShortDate(localISO(new Date(p.created_at)))}
            </p>
            {asking === p.id ? (
              <div role="alertdialog" aria-label={`Switch to ${p.name}`} className="mt-3">
                <p className="text-sm">Switch to this plan? Your current one moves to this list.</p>
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => void switchTo(p.id)}
                    disabled={busy}
                    className="tag flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-accent-ink disabled:opacity-50"
                  >
                    {busy && <InlineSpinner />} Switch
                  </button>
                  <button onClick={() => setAsking(null)} disabled={busy} className="tag h-11 rounded-xl border-2 border-line px-4">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setAsking(p.id)}
                disabled={busy}
                className="tag mt-3 flex h-11 w-full items-center justify-center rounded-xl border border-line text-accent disabled:opacity-50"
              >
                Use this plan
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
