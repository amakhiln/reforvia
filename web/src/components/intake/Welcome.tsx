"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InlineSpinner } from "@/components/AppShell";
import { RouteAhead } from "./Route";
import { ViaStage } from "./ViaStage";
import { morph } from "@/lib/morph";

const HOLD_MS = 3200; // long enough for Via to land, wink and wave
const later = (ms: number) => ({ animationDelay: `${ms}ms` });

/**
 * The opening of setup: a Hi screen with only Via, then an introduction that fits one screen. Via is the same element in
 * both, and again in the chat's header, so it glides from one to the next.
 */
export function Welcome({ busy, onStart, onLater }: { busy: boolean; onStart: () => void; onLater: () => void }) {
  const [scene, setScene] = useState<"hi" | "about">("hi");
  const heading = useRef<HTMLHeadingElement>(null);
  const details = useRef<HTMLDialogElement>(null);
  const hi = scene === "hi";
  const next = useCallback(() => morph(() => setScene("about")), []);

  useEffect(() => {
    // With motion turned off nothing moves on by itself: the screen waits for a tap.
    if (!hi || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(next, HOLD_MS);
    return () => clearTimeout(timer);
  }, [hi, next]);

  useEffect(() => {
    if (!hi) heading.current?.focus({ preventScroll: true });
  }, [hi]);

  return (
    // scrolls only if a very short screen (a phone on its side) leaves no other way to reach the buttons
    <div className={`relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto text-center ${hi ? "justify-center" : "py-3"}`}>
      {/* with the one inside the introduction, shares any spare height above and below it */}
      {!hi && <div aria-hidden className="grow" />}
      <div className="shrink-0 [view-transition-name:via]">
        <ViaStage step="hello" mood="happy" nod={0} size={hi ? 160 : 88} />
      </div>

      {hi ? (
        <>
          <h2 className="rise mt-8 text-4xl font-semibold tracking-tight" style={later(900)}>
            Hi, I’m Via
          </h2>
          <p className="rise mt-2 text-muted" style={later(1150)}>
            Your setup guide
          </p>
          <p aria-hidden className="rise absolute inset-x-0 bottom-8 text-sm text-muted" style={later(1900)}>
            Tap to continue
          </p>
          <button type="button" onClick={next} aria-label="Continue to the introduction" className="absolute inset-0" />
        </>
      ) : (
        <div className="flex w-full grow flex-col items-center">
          <h2 ref={heading} tabIndex={-1} className="rise mt-3 text-2xl font-semibold tracking-tight outline-none" style={later(150)}>
            Let’s get to know you
          </h2>
          <p className="rise mt-2 max-w-xs text-balance text-[0.9375rem] leading-relaxed" style={later(260)}>
            I’m your AI assistant. So your plan fits your life, I’ll ask about your goal, training and food. Ask me anything.
          </p>
          <div className="rise mt-3 w-full max-w-[19rem]" style={later(370)}>
            <RouteAhead />
          </div>
          <div className="mt-auto w-full pt-3">
            <p className="rise text-balance text-xs leading-relaxed text-muted" style={later(480)}>
              Your answers are saved to your account. Some go to an AI provider when you chat. You can delete them any time.{" "}
              <button type="button" onClick={() => details.current?.showModal()} className="py-1 font-semibold text-accent underline underline-offset-2">
                Details
              </button>
            </p>
            <div className="rise mt-2 space-y-1" style={later(590)}>
              <button type="button" onClick={onStart} disabled={busy} className="tag flex h-13 w-full items-center justify-center gap-2 rounded-xl bg-accent text-accent-ink disabled:opacity-50">
                {busy ? <InlineSpinner /> : "Let’s start"}
              </button>
              <button type="button" onClick={onLater} disabled={busy} className="tag h-11 w-full text-muted">
                Not now
              </button>
            </div>
          </div>
          <dialog ref={details} aria-labelledby="your-data" className="m-auto w-[calc(100%-2.5rem)] max-w-sm rounded-2xl bg-surface p-5 text-left text-ink backdrop:bg-black/60">
            <h3 id="your-data" className="font-semibold">
              Your answers
            </h3>
            <p className="mt-2 text-sm leading-relaxed">
              They are saved to your account. When you chat with the Coach or Nutrition guide, or build a plan with them, your goal, sore areas,
              training and food answers go to the AI provider (your daily targets too when you build a plan, and your age, sex, height and weight if
              you ask about targets). So does anything you type to me. You can delete your answers at any time.
            </p>
            <form method="dialog" className="mt-4">
              <button className="tag h-11 w-full rounded-xl bg-surface-2">Close</button>
            </form>
          </dialog>
        </div>
      )}
    </div>
  );
}
