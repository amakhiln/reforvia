"use client";

import { setViaMode, useViaMode } from "./useViaMode";
import { VIA_MODES } from "@/lib/viaMoments";

export function ViaSetting() {
  const mode = useViaMode();
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div role="group" aria-label="Via around the app" className="flex items-center gap-1 rounded-xl bg-surface-2 p-1">
        <span aria-hidden className="tag px-2 text-muted">
          Via
        </span>
        {VIA_MODES.map((m) => (
          <button key={m.id} type="button" onClick={() => setViaMode(m.id)} aria-pressed={mode === m.id} className={`tag h-9 rounded-lg px-3 ${mode === m.id ? "bg-surface text-ink shadow-sm" : "text-muted"}`}>
            {m.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">{VIA_MODES.find((m) => m.id === mode)?.means}</p>
    </div>
  );
}
