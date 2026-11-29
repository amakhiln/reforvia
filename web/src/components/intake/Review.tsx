"use client";

import { useState } from "react";
import { Choices } from "./Question";
import { EATING_GOALS, eatingGoal, nutritionRow, reviewRows, type Answers, type StepId } from "@/lib/intake";

export function Review({ answers, onEdit, onChange, onDelete, busy }: {
  answers: Answers;
  onEdit: (step: StepId) => void;
  onChange: (patch: Answers) => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface">
        {reviewRows(answers).map((r, i) => (
          <li key={r.step} className="rise" style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }}>
            <button type="button" onClick={() => onEdit(r.step)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
              <span className="min-w-0">
                <span className="tag block text-muted">{r.label}</span>
                <span className="mt-0.5 block break-words text-sm">{r.value}</span>
              </span>
              <span className="tag shrink-0 text-accent">Edit</span>
            </button>
          </li>
        ))}
      </ul>

      {nutritionRow(answers) && !answers.see_professional && (
        <div>
          <p className="tag mb-2 text-muted">Eating goal for your calorie targets</p>
          <Choices label="Eating goal" columns="grid-cols-3" options={EATING_GOALS} selected={[eatingGoal(answers)]} onPick={(eating_goal) => onChange({ eating_goal })} />
        </div>
      )}

      {confirm ? (
        <div role="alertdialog" aria-label="Delete my answers" className="rounded-2xl bg-surface p-4">
          <p className="text-sm">This deletes every setup answer and your questions to Via. Your nutrition profile, if you have one, is deleted separately on the Nutrition screen.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={onDelete} disabled={busy} className="tag h-11 flex-1 rounded-xl bg-danger text-bg disabled:opacity-50">
              Delete answers
            </button>
            <button type="button" onClick={() => setConfirm(false)} className="tag h-11 rounded-xl border-2 border-line px-4">
              Keep
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="tag h-11 w-full text-muted">
          Delete my answers
        </button>
      )}
    </div>
  );
}
