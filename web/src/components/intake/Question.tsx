"use client";

import { useState } from "react";
import { CheckIcon } from "@/components/icons";
import { LookPicker } from "./LookPicker";
import {
  ALLERGIES, CUISINES, DIETS, EQUIPMENT, EXPERIENCE, HEALTH, INJURIES, MEALS, MINUTES, NAME_MAX, NOTE_MAX, SEXES, WEEKDAYS,
  goalOptions, healthFlags, reviewRows, toggleChoice, type Answers, type Option, type StepId,
} from "@/lib/intake";

const field = "h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base";

export function Choices<T extends string | number>({
  label,
  options,
  selected,
  onPick,
  columns = "grid-cols-2",
}: {
  label: string;
  options: Option<T>[];
  selected: T[];
  onPick: (id: T) => void;
  columns?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`grid gap-2 ${columns}`}>
      {options.map((o, i) => {
        const on = selected.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onPick(o.id)}
            aria-pressed={on}
            style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}
            className={`choice-in relative min-h-12 rounded-xl border-2 px-3 py-2 text-sm font-semibold transition-[background-color,border-color,scale] duration-150 active:scale-95 ${on ? "border-accent bg-accent-soft text-ink" : "border-transparent bg-surface text-ink"}`}
          >
            {o.label}
            {on && (
              <span aria-hidden className="check-in absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-accent text-accent-ink">
                <CheckIcon className="size-3" />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function Text({ label, value, max, onChange, placeholder }: { label: string; value: string; max: number; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="block">
      <span className="tag mb-1.5 block text-muted">{label}</span>
      <input value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={field} />
    </label>
  );
}

function Num({ label, value, onChange, placeholder }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; placeholder?: string }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  return (
    <label className="block">
      <span className="tag mb-1.5 block text-muted">{label}</span>
      <input
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          const next = e.target.value.replace(/[^\d.]/g, "").slice(0, 5);
          setText(next);
          const n = Number(next);
          onChange(next !== "" && Number.isFinite(n) ? n : undefined);
        }}
        className={field}
      />
    </label>
  );
}

function HealthCheck({ answers, onChange }: { answers: Answers; onChange: (patch: Answers) => void }) {
  const [said, setSaid] = useState<Record<string, boolean>>({});
  const saved = reviewRows(answers).find((r) => r.step === "health")?.value;

  function answer(id: string, yes: boolean) {
    const next = { ...said, [id]: yes };
    setSaid(next);
    // A result exists only once every line is answered.
    const complete = HEALTH.every((h) => next[h.id] !== undefined);
    onChange(complete ? healthFlags(HEALTH.filter((h) => next[h.id]).map((h) => h.id)) : { training_caution: undefined, see_professional: undefined });
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => {
          setSaid(Object.fromEntries(HEALTH.map((h) => [h.id, false])));
          onChange(healthFlags([]));
        }}
        className="tag h-11 w-full rounded-xl bg-surface-2"
      >
        None of these
      </button>
      {answers.training_caution !== undefined && Object.keys(said).length === 0 && (
        <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm">Saved result: {saved}. Answer again to change it, or continue.</p>
      )}
      {HEALTH.map((h) => (
        <fieldset key={h.id} className="rounded-xl border border-line p-3.5">
          <legend className="sr-only">{h.text}</legend>
          <p aria-hidden className="text-sm">{h.text}</p>
          <div className="mt-2">
            <Choices
              label={h.text}
              options={[{ id: "yes", label: "Yes" }, { id: "no", label: "No" }]}
              selected={said[h.id] === undefined ? [] : [said[h.id] ? "yes" : "no"]}
              onPick={(v) => answer(h.id, v === "yes")}
            />
          </div>
        </fieldset>
      ))}
      {answers.training_caution && <p role="status" className="rounded-xl bg-accent-soft p-3.5 text-sm">Please check with a doctor before you start training.</p>}
      {answers.see_professional && <p role="status" className="rounded-xl bg-accent-soft p-3.5 text-sm">I won’t set calorie targets. A doctor or a registered dietitian is the right person for that.</p>}
    </div>
  );
}

/** The input for one setup question. It only reports what the user chose or typed. */
export function Question({ step, answers: a, onChange }: { step: StepId; answers: Answers; onChange: (patch: Answers) => void }) {
  const pickOne = <T extends string | number>(label: string, options: Option<T>[], value: T | undefined, key: keyof Answers, columns?: string) => (
    <Choices label={label} options={options} selected={value === undefined ? [] : [value]} onPick={(id) => onChange({ [key]: id })} columns={columns} />
  );
  const pickMany = (label: string, options: Option<string>[], key: "injuries" | "equipment" | "allergies") => (
    <Choices label={label} options={options} selected={a[key] ?? []} onPick={(id) => onChange({ [key]: toggleChoice(a[key] ?? [], id) })} />
  );

  switch (step) {
    case "name":
      return <Text label="Your name (optional)" value={a.name ?? ""} max={NAME_MAX} onChange={(name) => onChange({ name })} />;
    case "birth_year":
      return <Num label="Year of birth" placeholder="e.g. 1995" value={a.birth_year} onChange={(birth_year) => onChange({ birth_year })} />;
    case "goal":
      return pickOne("Main goal", goalOptions(a), a.goal, "goal", "grid-cols-1");
    case "look":
      return <LookPicker answers={a} onPick={(look) => onChange({ look })} />;
    case "health":
      return <HealthCheck answers={a} onChange={onChange} />;
    case "injuries":
      return (
        <div className="space-y-4">
          {pickMany("Sore or injured areas", INJURIES, "injuries")}
          <Text label="Anything to add? (optional)" value={a.injury_note ?? ""} max={NOTE_MAX} onChange={(injury_note) => onChange({ injury_note })} />
        </div>
      );
    case "sex":
      return pickOne("Sex", SEXES, a.sex, "sex");
    case "body":
      return (
        <div className="grid grid-cols-2 gap-3">
          <Num label="Height (cm)" value={a.height_cm} onChange={(height_cm) => onChange({ height_cm })} />
          <Num label="Weight (kg)" value={a.weight_kg} onChange={(weight_kg) => onChange({ weight_kg })} />
        </div>
      );
    case "experience":
      return pickOne("Experience", EXPERIENCE, a.experience, "experience", "grid-cols-1");
    case "days":
      return (
        <Choices
          label="Training days"
          columns="grid-cols-4"
          options={WEEKDAYS}
          selected={a.days ?? []}
          onPick={(d) => onChange({ days: (a.days?.includes(d) ? a.days.filter((x) => x !== d) : [...(a.days ?? []), d]).sort((x, y) => x - y) })}
        />
      );
    case "minutes":
      return pickOne("Session length", MINUTES, a.session_minutes, "session_minutes");
    case "equipment":
      return pickMany("Equipment", EQUIPMENT, "equipment");
    case "diet":
      return pickOne("How you eat", DIETS, a.diet, "diet", "grid-cols-1");
    case "allergies":
      return (
        <div className="space-y-4">
          {pickMany("Allergies", ALLERGIES, "allergies")}
          <Text label="Other allergies (optional)" value={a.allergy_note ?? ""} max={NOTE_MAX} onChange={(allergy_note) => onChange({ allergy_note })} />
          <Text label="Foods you dislike (optional)" value={a.dislikes ?? ""} max={NOTE_MAX} onChange={(dislikes) => onChange({ dislikes })} />
        </div>
      );
    case "meals":
      return pickOne("Meals a day", MEALS, a.meals, "meals", "grid-cols-4");
    case "cuisine":
      return pickOne("Cuisine", CUISINES, a.cuisine, "cuisine");
    default:
      return null;
  }
}
