"use client";

import { useViaMode } from "./useViaMode";
import { ViaPeek, useViaLine } from "./ViaPeek";
import type { Moment } from "@/lib/viaMoments";

/** A screen with nothing on it yet. Via points to the next step, and in Full mode says it in its own words. */
export function EmptyState({ moment, title, text, children }: { moment: Moment; title: string; text: string; children?: React.ReactNode }) {
  const mode = useViaMode();
  const line = useViaLine(moment);
  return (
    <div className="rounded-2xl border border-line bg-surface p-6 text-center text-sm">
      <ViaPeek face="happy" pose="point" size={64} stack className="mb-2" />
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-muted">{mode === "full" ? line : text}</p>
      {children}
    </div>
  );
}
