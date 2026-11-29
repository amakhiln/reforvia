"use client";

import { useId, useRef, useState } from "react";
import { ViaBubble } from "./Bubble";
import { RATIO_TIP, lookOrder, tipsFor, type Answers, type Look } from "@/lib/intake";

// One simple figure drawn with different proportions: shoulder, chest, waist and hip widths, thigh and arm thickness.
type Shape = { sh: number; ch: number; wa: number; hi: number; th: number; arm: number; lit: ("shoulders" | "chest" | "back" | "core" | "glutes" | "thighs")[] };
const SHAPES: Record<Exclude<Look, "none">, Shape> = {
  vtaper: { sh: 62, ch: 45, wa: 22, hi: 28, th: 14, arm: 9, lit: ["shoulders", "back", "chest"] },
  hourglass: { sh: 43, ch: 33, wa: 19, hi: 50, th: 19, arm: 7, lit: ["shoulders", "back", "glutes"] },
  athletic: { sh: 48, ch: 36, wa: 26, hi: 34, th: 16, arm: 8, lit: ["shoulders", "core", "thighs"] },
  strong: { sh: 58, ch: 47, wa: 37, hi: 41, th: 21, arm: 12, lit: ["chest", "thighs", "glutes", "shoulders"] },
};

function Figure({ shape }: { shape: Shape }) {
  const clip = useId();
  const { sh, ch, wa, hi, th, arm, lit } = shape;
  const L = (w: number) => 50 - w / 2;
  const R = (w: number) => 50 + w / 2;
  const torso = `M${L(sh) + 5} 34Q50 29 ${R(sh) - 5} 34Q${R(sh)} 37 ${R(sh) - 2} 43L${R(ch)} 54C${R(ch) - 2} 66 ${R(wa)} 70 ${R(wa)} 79C${R(wa)} 87 ${R(hi)} 88 ${R(hi)} 99Q${R(hi) - 2} 108 50 108Q${L(hi) + 2} 108 ${L(hi)} 99C${L(hi)} 88 ${L(wa)} 87 ${L(wa)} 79C${L(wa)} 70 ${L(ch) + 2} 66 ${L(ch)} 54L${L(sh) + 2} 43Q${L(sh)} 37 ${L(sh) + 5} 34Z`;
  const leg = (s: number) => {
    const x = 50 + (s * hi) / 4;
    const foot = 50 + s * 12;
    return `M${x - th / 2} 98C${x - th / 2 - 1} 122 ${foot - 4} 138 ${foot - 3.5} 172L${foot + 3.5} 172C${foot + 4} 138 ${x + th / 2 + 1} 122 ${x + th / 2} 98Z`;
  };
  const sides = [-1, 1];
  const muscles: Record<Shape["lit"][number], React.ReactNode> = {
    shoulders: sides.map((s) => <ellipse key={s} cx={50 + (s * sh) / 2} cy={39} rx={arm / 2 + 5} ry={10} />),
    chest: <path d={`M${L(sh)} 40Q50 36 ${R(sh)} 40L${R(ch)} 52Q58 58 50 52Q42 58 ${L(ch)} 52Z`} />,
    back: sides.map((s) => <path key={s} d={`M${50 + (s * sh) / 2} 42L${50 + s * (ch / 2 + 3)} 56L${50 + s * (wa / 2 + 2)} 76L${50 + s * (wa / 2 - 3)} 74L${50 + s * (ch / 2 - 6)} 52Z`} />),
    core: <rect x={50 - wa / 4} y={58} width={wa / 2} height={34} rx={5} />,
    glutes: sides.map((s) => <ellipse key={s} cx={50 + (s * hi) / 2.6} cy={98} rx={hi / 4.2} ry={12} />),
    thighs: sides.map((s) => <rect key={s} x={50 + (s * hi) / 4 - th / 2 - 2} y={106} width={th + 4} height={30} rx={8} />),
  };
  return (
    <svg aria-hidden viewBox="0 0 100 176" className="h-32 w-auto">
      <clipPath id={clip}>
        <path d={torso} />
        <path d={leg(-1)} />
        <path d={leg(1)} />
      </clipPath>
      <g className="fill-line">
        {sides.map((s) => (
          <path key={s} d={`M${50 + s * (sh / 2 - 2)} 41Q${50 + s * (sh / 2 + 7)} 66 ${50 + s * (Math.max(sh, hi) / 2 + 7)} 100`} fill="none" strokeWidth={arm} strokeLinecap="round" className="stroke-line" />
        ))}
        <path d={leg(-1)} />
        <path d={leg(1)} />
        <rect x={45} y={24} width={10} height={12} rx={3} />
        <circle cx={50} cy={16} r={11} />
        <path d={torso} />
      </g>
      {/* the highlights are cut to the figure's outline, so they read as muscles rather than stickers */}
      <g clipPath={`url(#${clip})`} className="look-lit fill-accent">
        {lit.map((m) => (
          <g key={m}>{muscles[m]}</g>
        ))}
      </g>
    </svg>
  );
}

/** The looks as pictures, with the fixed tips for the one chosen. Sex only changes which comes first. */
export function LookPicker({ answers, onPick }: { answers: Answers; onPick: (look: Look) => void }) {
  const [ratio, setRatio] = useState(false);
  const tips = tipsFor(answers);
  const end = useRef<HTMLDivElement>(null);
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Look" className="grid grid-cols-2 gap-2">
        {lookOrder(answers.sex).map((look, i) => {
          const on = answers.look === look.id;
          return (
            <button
              key={look.id}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setRatio(false);
                onPick(look.id);
                // the tips appear under the pictures: bring them into view once they are drawn
                requestAnimationFrame(() => requestAnimationFrame(() => end.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })));
              }}
              style={{ animationDelay: `${i * 70}ms` }}
              className={`choice-in flex flex-col items-center gap-0.5 rounded-2xl border-2 px-2 py-2.5 transition-[background-color,border-color,scale] duration-150 active:scale-95 ${on ? "border-accent bg-accent-soft" : "border-transparent bg-surface"} ${look.id === "none" ? "col-span-2" : ""}`}
            >
              {look.id !== "none" && <Figure shape={SHAPES[look.id]} />}
              <span className="text-sm font-semibold">{look.label}</span>
              {look.attention && <span className="text-xs text-muted">{look.attention}</span>}
            </button>
          );
        })}
      </div>
      {tips.map((t) => (
        <ViaBubble key={t.text} tone="tip">
          {t.text}
          <span className="mt-1 block text-xs text-muted">{t.basis}</span>
        </ViaBubble>
      ))}
      {tips.length > 0 && answers.look === "vtaper" && (
        ratio ? (
          <ViaBubble tone="tip">
            {RATIO_TIP.text}
            <span className="mt-1 block text-xs text-muted">{RATIO_TIP.basis}</span>
          </ViaBubble>
        ) : (
          <button type="button" onClick={() => setRatio(true)} className="tag h-11 rounded-xl bg-surface-2 px-4">
            Is there a target ratio?
          </button>
        )
      )}
      <div ref={end} />
    </div>
  );
}
