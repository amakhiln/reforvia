"use client";

import { useEffect, useRef, useState } from "react";
import { InlineSpinner } from "@/components/AppShell";
import { SendIcon } from "@/components/icons";
import { RichText } from "@/components/RichText";
import { COACH_URL, CoachHttpError, streamCoach } from "@/lib/coach";

/** A side question to Via about the current screen. It explains; it cannot fill anything in, and setup never waits for it. */
export function AskVia({ question, waking, onBusy }: { question: string; waking: boolean; onBusy: (busy: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      abort.current?.abort();
      onBusy(false);
    },
    [onBusy],
  );

  if (!COACH_URL) return null;

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const asked = text.trim();
    if (!asked || busy) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    onBusy(true);
    setReply("");
    setError(null);
    try {
      for await (const ev of streamCoach(`(Setup question on screen: "${question}") ${asked}`, ctrl.signal, "via")) {
        if (ev.type === "token") setReply((r) => r + ev.text);
        else if (ev.type === "error") setError(ev.message);
      }
      setText("");
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setError(err instanceof CoachHttpError ? err.message : "I couldn’t be reached. You can carry on without me.");
    } finally {
      if (!ctrl.signal.aborted) {
        setBusy(false);
        onBusy(false);
      }
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="tag h-11 text-accent">
        Ask Via
      </button>
    );
  }

  return (
    <div className="w-full rounded-2xl bg-surface p-3">
      <div aria-live="polite" className="text-sm">
        {reply && <RichText text={reply} />}
        {busy && !reply && (
          <p className="flex items-center gap-2 text-muted">
            <InlineSpinner /> {waking ? "Waking up, this can take a minute…" : "Thinking…"}
          </p>
        )}
        {error && <p className="text-danger">{error}</p>}
      </div>
      <form onSubmit={ask} className="mt-2 flex gap-2">
        <input
          autoFocus
          value={text}
          maxLength={300}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ask about this question…"
          aria-label="Ask Via a question"
          className="h-11 min-w-0 flex-1 rounded-xl bg-surface-2 px-3 text-base"
        />
        <button type="submit" disabled={busy || !text.trim()} aria-label="Send" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-ink disabled:opacity-40">
          <SendIcon />
        </button>
      </form>
    </div>
  );
}
