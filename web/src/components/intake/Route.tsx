import { STEPS, routeStops, type Answers, type StepId } from "@/lib/intake";

/** Progress as a route through the four parts of setup, with a dot (the "via" waypoint of the logo) where you are. */
export function RouteProgress({ step, answers, position, total }: { step: StepId; answers: Answers; position: number; total: number }) {
  const stops = routeStops(step, answers);
  const now = STEPS[step].section;
  return (
    <div role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={position} aria-valuetext={`Question ${position} of ${total}`}>
      <div className="flex gap-1.5" aria-hidden>
        {stops.map((s) => {
          const current = s.section === now;
          const share = s.done / s.total;
          return (
            <div key={s.section} style={{ flexGrow: s.total }} className="min-w-0 basis-0">
              <div className="relative h-1.5 rounded-full bg-surface-2">
                <div className="absolute inset-0 overflow-hidden rounded-full">
                  <div className="route-fill h-full origin-left bg-accent" style={{ transform: `scaleX(${share})` }} />
                </div>
                {/* a full-width layer, so the dot can travel with a transform */}
                <div className="route-fill absolute inset-0" style={{ transform: `translateX(${share * 100}%)` }}>
                  <span className={`absolute -left-1.5 -top-[3px] size-3 rounded-full border-2 border-bg bg-accent transition-opacity ${current ? "opacity-100" : "opacity-0"}`} />
                </div>
              </div>
              <p className={`mt-2 truncate text-[0.6875rem] font-semibold ${current ? "text-ink" : "text-muted"}`}>{s.section}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const STOPS = [
  { label: "You", x: 28, y: 44 },
  { label: "Health", x: 116, y: 18 },
  { label: "Training", x: 204, y: 46 },
  { label: "Food", x: 292, y: 20 },
];

/** On the hello screen: the way ahead, drawn once. */
export function RouteAhead() {
  return (
    <svg viewBox="0 0 320 78" className="mx-auto w-full max-w-sm" role="img" aria-label="Four parts: you, health, training and food">
      <path pathLength={1} d="M28 44 C58 44 80 18 116 18 S168 46 204 46 S258 20 292 20" fill="none" strokeWidth="3" strokeLinecap="round" className="route-draw stroke-accent" />
      {STOPS.map((s, i) => (
        <g key={s.label} className="route-stop" style={{ animationDelay: `${700 + i * 260}ms`, transformOrigin: `${s.x}px ${s.y}px` }}>
          <circle cx={s.x} cy={s.y} r="8" strokeWidth="3" className="fill-bg stroke-accent" />
          <circle cx={s.x} cy={s.y} r="2.5" className="fill-accent" />
          <text x={s.x} y={s.y + 26} textAnchor="middle" className="fill-muted text-[11px] font-semibold">
            {s.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
