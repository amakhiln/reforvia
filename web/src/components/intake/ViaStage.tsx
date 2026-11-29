"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ViaLimbs } from "./ViaLimbs";
import { ViaAvatar } from "@/components/ViaAvatar";
import { isSensitive, viaPose, type Mood, type StepId } from "@/lib/intake";

const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
const at = (y: number, sx = 1, sy = 1, tilt = 0) => ({ transform: `translateY(${y}px) rotate(${tilt}deg) scale(${sx}, ${sy})` });

// How Via moves. Squash on landing, stretch in the air.
const ARRIVE = [
  { ...at(-140, 0.85, 1.2), opacity: 0 },
  { ...at(0, 1.22, 0.8), opacity: 1, offset: 0.48 },
  { ...at(-26, 0.94, 1.08), offset: 0.68 },
  { ...at(0, 1.07, 0.94), offset: 0.84 },
  at(0),
];
const HOP = [at(0), { ...at(2, 1.1, 0.9), offset: 0.2 }, { ...at(-14, 0.95, 1.07), offset: 0.55 }, { ...at(0, 1.05, 0.96), offset: 0.82 }, at(0)];
const NOD = [at(0), { ...at(4, 1.06, 0.93), offset: 0.45 }, at(0)];
const CELEBRATE = [
  at(0),
  { ...at(4, 1.16, 0.84), offset: 0.14 },
  { ...at(-46, 0.92, 1.12, -9), offset: 0.38 },
  { ...at(0, 1.14, 0.86), offset: 0.55 },
  { ...at(-22, 0.96, 1.06, 7), offset: 0.74 },
  { ...at(0, 1.05, 0.95), offset: 0.9 },
  at(0),
];

const DOTS = 14;

/**
 * Via on the setup screens, with floating hands and feet: drops in, winks and waves on hello, hops to each new question
 * and points at the answers, nods at a choice, taps its chin while thinking and celebrates at the end. On personal
 * questions Via folds its hands and only breathes, so no movement can read as a reaction. Nothing moves for people who
 * turn motion off.
 */
export function ViaStage({ step, mood, nod, size }: { step: StepId; mood: Mood; nod: number; size: number }) {
  const body = useRef<HTMLDivElement>(null);
  const [winking, setWinking] = useState(false);
  const calm = isSensitive(step);

  /** Starts one movement and returns how to stop it, so a quick next step never stacks movements. */
  const play = useCallback((frames: Keyframe[], duration: number) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const run = body.current?.animate(frames, { duration, easing: EASE });
    return () => run?.cancel();
  }, []);

  useEffect(() => {
    if (calm) return;
    if (step === "hello") return play(ARRIVE, 1000);
    return step === "done" ? play(CELEBRATE, 1300) : play(HOP, 520);
  }, [step, calm, play]);

  useEffect(() => {
    return nod > 0 ? play(NOD, 280) : undefined;
  }, [nod, play]);

  useEffect(() => {
    if (step !== "hello") return;
    const on = setTimeout(() => setWinking(true), 1150);
    const off = setTimeout(() => setWinking(false), 1900);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [step]);

  return (
    // taller than the avatar, to leave room for the feet
    <div className="relative" style={{ width: size, height: size * 1.16 }}>
      <div aria-hidden className="via-shadow" />
      {step === "done" && (
        <div aria-hidden className="burst">
          {Array.from({ length: DOTS }, (_, i) => (
            <i key={i} style={{ "--turn": `${(i / DOTS) * 360}deg`, "--far": `${size * (i % 2 ? 0.85 : 1.1)}px` } as React.CSSProperties} />
          ))}
        </div>
      )}
      <div ref={body} className="relative origin-bottom leading-none" style={{ height: size }}>
        <ViaAvatar mood={step === "hello" && winking ? "wink" : mood} size={size} />
        <ViaLimbs pose={viaPose(step, mood)} size={size} />
      </div>
    </div>
  );
}
