"use client";

import { useState } from "react";
import { SendIcon } from "@/components/icons";

/** The message box that is always there: in setup, ask Via anything or just say an answer; in the huddle, ask an agent. */
export function Composer({
  busy,
  onSend,
  to = "Via",
  placeholder = "Ask or tell Via anything…",
}: {
  busy: boolean;
  onSend: (text: string) => void;
  to?: string;
  placeholder?: string;
}) {
  const [text, setText] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const said = text.trim();
        if (!said || busy) return;
        setText("");
        onSend(said);
      }}
      className="flex gap-2 border-t border-line py-3"
    >
      <input
        value={text}
        maxLength={300}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={`Message ${to}`}
        className="h-12 min-w-0 flex-1 rounded-xl bg-surface-2 px-3.5 text-base"
      />
      <button type="submit" disabled={busy || !text.trim()} aria-label="Send" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-ink disabled:opacity-40">
        <SendIcon />
      </button>
    </form>
  );
}
