"use client";

import { useState } from "react";
import { useViaMode } from "./useViaMode";
import { ViaLimbs } from "@/components/intake/ViaLimbs";
import { ViaAvatar } from "@/components/ViaAvatar";
import type { Mood, Pose } from "@/lib/intake";
import { lineFor, type Moment } from "@/lib/viaMoments";

const turns = new Map<Moment, number>(); // so the same line does not come twice in a row

/** The line for this appearance of a moment; it stays the same while on screen. */
export function useViaLine(moment: Moment | undefined): string | undefined {
  const [turn] = useState(() => {
    if (!moment) return 0;
    const next = turns.get(moment) ?? 0;
    turns.set(moment, next + 1);
    return next;
  });
  return moment && lineFor(moment, turn);
}

/**
 * Via at one moment in the app. Draws nothing when Via is off, and no line when Via is quiet, so whatever the user
 * needs to know has to be shown by the screen itself as well.
 */
export function ViaPeek({
  moment,
  line,
  face = "idle",
  pose,
  size = 56,
  jump = false,
  stack = false,
  className = "",
}: {
  moment?: Moment;
  line?: string;
  face?: Mood | "wink" | "sleepy";
  pose?: Pose; // gives Via hands and feet; leave out at small sizes
  size?: number;
  jump?: boolean;
  stack?: boolean; // the line goes under Via instead of beside it
  className?: string;
}) {
  const mode = useViaMode();
  const fixed = useViaLine(moment);
  if (mode === "off") return null;
  const said = mode === "full" ? (line ?? fixed) : undefined;
  return (
    <div className={`flex items-center gap-3 ${stack ? "flex-col text-center" : ""} ${className}`}>
      {/* room beside and below for the hands and feet */}
      <div className="shrink-0" style={pose ? { paddingInline: size * 0.18, height: size * 1.16 } : undefined}>
        <div className={`relative leading-none ${jump ? "via-jump" : ""}`} style={{ width: size, height: size }}>
          <ViaAvatar mood={face} size={size} />
          {pose && <ViaLimbs pose={pose} size={size} />}
        </div>
      </div>
      {said && <p className="rise rounded-2xl bg-surface-2 px-3.5 py-2 text-sm">{said}</p>}
    </div>
  );
}
