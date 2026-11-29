"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CoachHttpError, streamCoach } from "@/lib/coach";
import type { StepId } from "@/lib/intake";

export type Line = { id: string; from: "me" | "via" | "note"; text: string };

/**
 * The side conversation with Via: what the user types and what Via says back, kept under the question it happened at.
 * Via can offer a typed answer (`onAnswer`) or ask for the health check again (`onHealth`); it saves nothing itself.
 */
export function useViaTalk(onAnswer: (field: string, value: unknown) => void, onHealth: () => void) {
  const [talk, setTalk] = useState<Partial<Record<StepId, Line[]>>>({});
  const [asking, setAsking] = useState(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const add = useCallback((step: StepId, line: Omit<Line, "id">) => {
    const id = crypto.randomUUID();
    setTalk((t) => ({ ...t, [step]: [...(t[step] ?? []), { ...line, id }] }));
    return id;
  }, []);

  const ask = useCallback(
    async (step: StepId, context: string, said: string) => {
      const ctrl = new AbortController();
      abort.current = ctrl;
      add(step, { from: "me", text: said });
      setAsking(true);
      let reply: string | null = null;
      let health = false;
      const append = (text: string) => {
        if (reply === null) reply = add(step, { from: "via", text });
        else {
          const id = reply;
          setTalk((t) => ({ ...t, [step]: t[step]?.map((l) => (l.id === id ? { ...l, text: l.text + text } : l)) }));
        }
      };
      try {
        for await (const ev of streamCoach(`${context} ${said}`, ctrl.signal, "via")) {
          if (ev.type === "token") append(ev.text);
          else if (ev.type === "answer") onAnswer(ev.field, ev.value);
          else if (ev.type === "health") health = true;
          else if (ev.type === "error") add(step, { from: "note", text: ev.message });
        }
        if (health) onHealth(); // after the reply, so it can be read first
      } catch (err) {
        if (ctrl.signal.aborted) return;
        add(step, { from: "note", text: err instanceof CoachHttpError ? err.message : "I couldn’t be reached. The buttons still work." });
      } finally {
        if (!ctrl.signal.aborted) setAsking(false);
      }
    },
    [add, onAnswer, onHealth],
  );

  const clear = useCallback(() => {
    abort.current?.abort();
    setTalk({});
    setAsking(false);
  }, []);

  return { talk, asking, ask, add, clear };
}
