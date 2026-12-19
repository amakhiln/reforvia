"use client";

import Link from "next/link";
import { BarChart, ChartCard, LineChart } from "@/components/charts";
import { formatCompact } from "@/lib/chartMath";
import type { CoachCard } from "@/lib/coach";
import { formatShortDate } from "@/lib/dates";

const toMs = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
};

const kg = (n: number) => formatCompact(Math.round(n * 10) / 10);

/** Charts and tiles under a Coach reply. They draw the tool's own numbers, with the same look as the Progress tab. */
export function CoachCardView({ card }: { card: CoachCard }) {
  if (card.kind === "volume") {
    const bars = card.weeks.map((w) => ({
      key: w.week_of,
      axisLabel: formatShortDate(w.week_of),
      value: w.volume_kg,
      title: `Week of ${formatShortDate(w.week_of)}`,
      detail: `${w.sessions} ${w.sessions === 1 ? "session" : "sessions"} · ${w.sets} sets`,
    }));
    const last = card.weeks[card.weeks.length - 1];
    return (
      <ChartCard
        title="Weekly volume"
        subtitle="Total kg lifted each week (weight × reps)"
        columns={["Week of", "Sessions", "Sets", "Volume (kg)"]}
        rows={[...card.weeks].reverse().map((w) => [formatShortDate(w.week_of), String(w.sessions), String(w.sets), formatCompact(Math.round(w.volume_kg))])}
      >
        <BarChart bars={bars} unit="kg" ariaLabel={`Weekly training volume for ${bars.length} weeks. Latest week: ${formatCompact(Math.round(last.volume_kg))} kilograms.`} />
      </ChartCard>
    );
  }

  if (card.kind === "progress") {
    const points = card.points.map((p) => ({ x: toMs(p.date), date: p.date, y: p.est_1rm_kg, detail: `Top set ${p.top_set}` }));
    return (
      <ChartCard
        title={card.exercise}
        subtitle={card.next_load_kg != null ? `Estimated 1RM · next session ${kg(card.next_load_kg)} kg` : "Estimated 1RM"}
        columns={["Date", "Est. 1RM (kg)", "Top set"]}
        rows={[...card.points].reverse().map((p) => [formatShortDate(p.date), kg(p.est_1rm_kg), p.top_set])}
      >
        <LineChart
          points={points}
          format={kg}
          unit="kg"
          ariaLabel={`Estimated one-rep max for ${card.exercise} across ${points.length} sessions. Latest: ${kg(points[points.length - 1].y)} kilograms.`}
        />
      </ChartCard>
    );
  }

  if (card.kind === "targets") {
    const goal = { lose: "Fat loss", maintain: "Maintenance", gain: "Muscle gain" }[card.goal];
    const change = card.expected_change_kg_per_week;
    return (
      <section className="rounded-2xl border border-line bg-surface p-4" aria-label="Daily targets">
        <h2 className="tag text-ink">Daily targets · {goal}</h2>
        <p className="mt-3 font-mono text-4xl font-semibold tabular-nums leading-none">
          {card.calories.toLocaleString()} <span className="text-base font-normal text-muted">kcal</span>
        </p>
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          {[
            ["Protein", card.protein_g],
            ["Carbs", card.carbs_g],
            ["Fat", card.fat_g],
          ].map(([label, g]) => (
            <div key={label} className="rounded-xl bg-surface-2 px-2 py-2.5">
              <dd className="font-mono text-xl font-semibold tabular-nums">{g}<span className="text-sm font-normal text-muted"> g</span></dd>
              <dt className="tag mt-1 text-muted">{label}</dt>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-muted">
          An estimate. Your maintenance is about {card.maintenance_kcal.toLocaleString()} kcal
          {change !== 0 ? `, so this changes weight by about ${Math.abs(change)} kg a week` : ""}.
          {card.floor_applied ? " A safe minimum applied, so the change is slower." : ""}
        </p>
      </section>
    );
  }

  if (card.kind === "huddle") {
    return (
      <Link href="/huddle" className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4" aria-label="Start a plan huddle">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Start a plan huddle</span>
          <span className="mt-0.5 block text-sm text-muted">
            {card.gate === "coach_only"
              ? "The Coach builds your week. You approve it before anything changes."
              : "The Coach and the Nutrition guide plan your week. You approve it before anything changes."}
          </span>
        </span>
        <span className="tag text-accent">Start</span>
      </Link>
    );
  }

  if (card.kind === "food") {
    return (
      <section className="rounded-2xl border border-line bg-surface p-4" aria-label="Food values">
        <h2 className="tag text-ink">{card.food} · {card.grams} g</h2>
        <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
          {[
            ["kcal", card.energy_kcal],
            ["Protein", card.protein_g],
            ["Carbs", card.carbs_g],
            ["Fat", card.fat_g],
          ].map(([label, v]) => (
            <div key={label} className="rounded-xl bg-surface-2 px-1 py-2.5">
              <dd className="font-mono text-lg font-semibold tabular-nums">{v}</dd>
              <dt className="tag mt-1 text-muted">{label}</dt>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-muted">
          Raw, as listed in the Indian Food Composition Tables 2017.{card.energy_derived ? " Energy worked out from the macros." : ""}
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-line bg-surface p-4" aria-label="Personal bests">
      <h2 className="tag text-ink">Personal bests</h2>
      <ul className="mt-3 divide-y divide-line">
        {card.rows.map((r) => (
          <li key={r.exercise} className="flex items-baseline justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 truncate font-medium">{r.exercise}</span>
            <span className="shrink-0 font-mono tabular-nums text-muted">
              {r.set}
              {r.est_1rm_kg != null && <span className="ml-2 text-ink">{kg(r.est_1rm_kg)} 1RM</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
