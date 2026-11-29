"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@yusufceng1z/ding-react";
import { ErrorNotice, InlineSpinner, SetupNotice, Spinner } from "@/components/AppShell";
import { ChevronIcon } from "@/components/icons";
import { AskVia } from "@/components/intake/AskVia";
import { Question } from "@/components/intake/Question";
import { Review } from "@/components/intake/Review";
import { RouteAhead, RouteProgress } from "@/components/intake/Route";
import { ViaStage } from "@/components/intake/ViaStage";
import { COACH_URL, pingCoach } from "@/lib/coach";
import {
  STEPS, firstUnanswered, isMinor, isSensitive, mergeProfile, nextStep, nutritionRow, prevStep, resumeStep, savedStatus, stepError, viaMood, visibleSteps,
  type Answers, type IntakeRow, type IntakeStatus, type SavedProfile, type StepId,
} from "@/lib/intake";
import { getSupabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const msg = (e: unknown) => (e instanceof Error ? e.message : ((e as { message?: string })?.message ?? "Something went wrong"));
const TYPED: (keyof Answers)[] = ["name", "birth_year", "height_cm", "weight_kg", "injury_note", "allergy_note", "dislikes"];
const OPTIONAL: Partial<Record<StepId, (keyof Answers)[]>> = { name: ["name"], sex: ["sex", "height_cm", "weight_kg"], body: ["height_cm", "weight_kg"] };

/** What is saved: no empty strings, and no height or weight once sex is skipped. */
function clean(a: Answers): Answers {
  const out = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined && !(typeof v === "string" && !v.trim()))) as Answers;
  if (!out.sex) {
    delete out.height_cm;
    delete out.weight_kg;
  }
  return out;
}

export function WelcomeClient() {
  const router = useRouter();
  const year = new Date().getFullYear();
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<IntakeStatus | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [step, setStep] = useState<StepId>("hello");
  const [fromReview, setFromReview] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [minor, setMinor] = useState(false);
  const [awake, setAwake] = useState(false);
  const [backwards, setBackwards] = useState(false); // which way the next question slides in
  const [nod, setNod] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const userId = useRef<string | null>(null);
  const hasProfile = useRef(false);
  const saved = useRef<Answers>({}); // what Back returns to, and what is kept if this screen is left half filled

  const load = useCallback(async () => {
    // This screen is kept alive between visits, so each visit starts clean.
    setLoadError(null);
    setProblem(null);
    setMinor(false);
    setFromReview(false);
    setBackwards(false);
    setNod(0);
    try {
      const sb = getSupabase();
      const { data: auth } = await sb.auth.getSession();
      userId.current = auth.session?.user.id ?? null;
      const [intake, profile] = await Promise.all([
        sb.from("intake_profile").select("status,step,answers").maybeSingle(),
        sb.from("nutrition_profile").select("birth_year,sex,height_cm,weight_kg,goal,diet,see_professional").maybeSingle(),
      ]);
      if (intake.error) throw intake.error;
      if (profile.error) throw profile.error;
      const row = intake.data as IntakeRow | null;
      const merged = mergeProfile(row?.answers ?? {}, profile.data as SavedProfile | null, row?.status === "completed");
      hasProfile.current = profile.data !== null;
      setStatus(row?.status ?? null);
      setAnswers(merged);
      saved.current = merged;
      // Someone who has not started sees the hello screen, even if their nutrition profile already fills some answers.
      setStep(row && (row.status === "completed" || row.step !== "hello") ? resumeStep({ ...row, answers: merged }, year) : "hello");
      setLoaded(true);
    } catch (e) {
      setLoadError(msg(e));
    }
  }, [year]);

  useEffect(() => {
    // Fetch on mount; state is only set after the awaited requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isSupabaseConfigured) void load();
  }, [load]);

  // Wake the free service now, so a side question later is answered quickly.
  useEffect(() => {
    if (!COACH_URL) return;
    const ctrl = new AbortController();
    void pingCoach(ctrl.signal).then((ok) => !ctrl.signal.aborted && setAwake(ok));
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    heading.current?.focus();
    window.scrollTo(0, 0);
  }, [step, minor]);

  async function save(next: { status: IntakeStatus; step: StepId; answers: Answers }) {
    if (!userId.current) throw new Error("You’re signed out. Please sign in again.");
    const now = new Date().toISOString();
    const { error } = await getSupabase()
      .from("intake_profile")
      .upsert({ user_id: userId.current, ...next, updated_at: now, ...(next.status === "completed" ? { completed_at: now } : {}) }, { onConflict: "user_id" });
    if (error) throw error;
    setStatus(next.status);
    saved.current = next.answers;
  }

  /** The nutrition screen's safety switch is turned on as soon as the health check says so, whatever happens next. */
  async function flagProfile() {
    const { error } = await getSupabase().from("nutrition_profile").update({ see_professional: true }).eq("user_id", userId.current);
    if (error) throw error;
  }

  /** Passes the answers on to the nutrition profile; skipped body fields leave an existing profile alone. */
  async function syncProfile(a: Answers) {
    const row = nutritionRow(a);
    if (!row) return a.see_professional ? flagProfile() : undefined;
    const { error } = await getSupabase()
      .from("nutrition_profile")
      .upsert({ user_id: userId.current, ...row, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw error;
    hasProfile.current = true;
  }

  async function run(what: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await what();
    } catch (e) {
      toast.error(`Couldn’t save: ${msg(e)}`);
    } finally {
      setBusy(false);
    }
  }

  function back() {
    setAnswers(saved.current); // what was not continued from is not kept
    go(fromReview ? "review" : prevStep(step, saved.current));
    setBackwards(true);
  }

  function go(to: StepId) {
    setProblem(null);
    setBackwards(false);
    setNod(0);
    setStep(to);
    if (to === "review") setFromReview(false);
  }

  function change(patch: Answers) {
    setProblem(null);
    // Via nods at a tapped choice, the same for every answer, and never on a personal question.
    if (!isSensitive(step) && Object.keys(patch).some((k) => !TYPED.includes(k as keyof Answers))) setNod((n) => n + 1);
    // A new training goal brings its own eating goal again.
    setAnswers((a) => ({ ...a, ...patch, ...(patch.goal && patch.goal !== a.goal ? { eating_goal: undefined } : {}) }));
  }

  const advance = (from: Answers) =>
    run(async () => {
      const a = clean(from);
      if (step === "birth_year" && a.birth_year && a.birth_year >= 1930 && a.birth_year <= year && isMinor(a.birth_year, year)) {
        await save({ status: "skipped", step: "hello", answers: {} }); // nothing about a minor is kept
        setAnswers({});
        setMinor(true);
        return;
      }
      const error = stepError(step, a, year);
      if (error) return setProblem(error);
      // Editing sex from the review still asks for height and weight if they are missing.
      const next: StepId = !fromReview ? nextStep(step, a) : step === "sex" && a.sex && !a.weight_kg ? "body" : "review";
      // After setup every change counts at once, but a nutrition profile the user deleted only comes back if they
      // enter body details again.
      if (status === "completed" && (hasProfile.current || step === "sex" || step === "body")) await syncProfile(a);
      else if (step === "health" && a.see_professional) await flagProfile();
      await save({ status: savedStatus(status, "continue"), step: next, answers: a });
      setAnswers(a);
      go(next);
    });

  const skip = () => {
    const cleared = { ...answers };
    for (const key of OPTIONAL[step] ?? []) delete cleared[key];
    void advance(cleared);
  };

  const finish = () =>
    run(async () => {
      const a = clean(answers);
      const gap = firstUnanswered(a, year);
      if (gap) {
        setFromReview(true);
        return go(gap);
      }
      await syncProfile(a);
      await save({ status: savedStatus(status, "finish"), step: "done", answers: a });
      go("done");
    });

  const later = () =>
    run(async () => {
      // After setup, each Continue has already saved; leaving changes nothing.
      if (status !== "completed") {
        const a = clean(answers);
        const minorYear = a.birth_year !== undefined && a.birth_year >= 1930 && a.birth_year <= year && isMinor(a.birth_year, year);
        // A half-filled or invalid screen is not kept, and nothing about a minor is.
        const keep = minorYear ? {} : stepError(step, a, year) ? saved.current : a;
        await save({ status: savedStatus(status, "later"), step: minorYear ? "hello" : step, answers: keep });
      }
      router.replace("/");
    });

  const remove = () =>
    run(async () => {
      const chat = await getSupabase().from("coach_messages").delete().eq("agent", "via"); // what was typed to Via goes too
      if (chat.error) throw chat.error;
      await save({ status: "skipped", step: "hello", answers: {} }); // even a completed setup starts over
      setAnswers({});
      toast.info("Answers deleted");
      router.replace("/");
    });

  const steps = visibleSteps(answers).filter((s) => !["hello", "review", "done"].includes(s));
  const position = steps.indexOf(step) + 1;
  const previous = prevStep(step, answers);
  const newSection = previous !== "hello" && STEPS[previous].section !== STEPS[step].section;
  const mood = viaMood(step, { busy: busy || asking, invalid: problem !== null, newSection });
  const isQuestion = position > 0;
  const main = "tag flex h-13 w-full items-center justify-center gap-2 rounded-xl bg-accent py-3.5 text-accent-ink disabled:opacity-50";

  const title = minor ? "I’m sorry" : step === "done" && answers.name ? `You’re all set, ${answers.name}` : STEPS[step].title;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col overflow-x-clip px-5 pb-10 pt-[max(env(safe-area-inset-top),1rem)]">
      {!isSupabaseConfigured && <SetupNotice />}
      {loadError && (
        <div className="space-y-4 pt-8">
          <ErrorNotice message={`Setup isn’t available right now: ${loadError}`} />
          <Link href="/" className="tag block text-center text-accent">
            Go to Today
          </Link>
        </div>
      )}
      {isSupabaseConfigured && !loaded && !loadError && <Spinner />}

      {loaded && (
        <>
          <div className="flex h-11 items-center justify-between">
            {isQuestion && !minor ? (
              <button type="button" onClick={back} disabled={busy} className="inline-flex items-center gap-1 text-sm font-medium text-accent">
                <ChevronIcon className="rotate-90" /> Back
              </button>
            ) : (
              <span />
            )}
            {(isQuestion || step === "review") && !minor && (
              <button type="button" onClick={() => void later()} disabled={busy} className="text-sm text-muted">
                {status === "completed" ? "Close" : "Finish later"}
              </button>
            )}
          </div>

          {isQuestion && !minor && (
            <div className="mt-2">
              <RouteProgress step={step} answers={answers} position={position} total={steps.length} />
            </div>
          )}

          <div className="mt-6 flex flex-col items-center text-center">
            {minor ? <ViaStage step="body" mood="idle" nod={0} size={96} /> : <ViaStage step={step} mood={mood} nod={nod} size={isQuestion ? 96 : 144} />}
            {/* focused on each step so screen readers announce it; it is not a control, so no focus ring */}
            <h1 key={title} ref={heading} tabIndex={-1} style={{ outline: "none" }} className="rise mt-5 text-balance text-2xl font-semibold">
              {title}
            </h1>
          </div>

          {minor ? (
            <div className="mt-4 space-y-6 text-center">
              <p className="text-muted">Setup is for adults (18 and over), so I haven’t saved any of your answers. You can still log your workouts.</p>
              <Link href="/" className={main}>
                Go to Today
              </Link>
            </div>
          ) : step === "hello" ? (
            <div className="mt-4 space-y-4">
              <p className="rise text-center text-muted" style={{ animationDelay: "250ms" }}>I’m an AI guide, not a person or a doctor. I’ll ask about you, your training and your food, one question at a time. It takes a few minutes, and you can stop whenever you like.</p>
              <RouteAhead />
              <p className="rise rounded-xl bg-surface-2 p-3.5 text-xs text-muted" style={{ animationDelay: "500ms" }}>
                Your answers are saved to your account. When you chat with the Coach or Nutrition guide, your goal, sore areas and food answers go to the AI provider (age, sex, height and weight too if you ask about targets), and so does anything you type to me. You can delete your answers at any time.
              </p>
              <button type="button" onClick={() => void advance(answers)} disabled={busy} className={main}>
                {busy ? <InlineSpinner /> : "Start"}
              </button>
              <button type="button" onClick={() => void later()} disabled={busy} className="tag h-11 w-full text-muted">
                Not now
              </button>
            </div>
          ) : step === "review" ? (
            <div className="mt-5 space-y-4">
              <Review
                answers={answers}
                busy={busy}
                onChange={change}
                onDelete={() => void remove()}
                onEdit={(s) => {
                  setFromReview(true);
                  setProblem(null);
                  setStep(s);
                }}
              />
              <button type="button" onClick={() => void finish()} disabled={busy} className={main}>
                {busy ? <InlineSpinner /> : status === "completed" ? "Save changes" : "Finish setup"}
              </button>
            </div>
          ) : step === "done" ? (
            <div className="mt-4 space-y-4">
              <p className="text-center text-muted">Your answers are saved. Your workout plan is still the default one for now; a tailored plan is a later update.</p>
              <Link href="/coach" className="rise block rounded-2xl bg-surface p-4" style={{ animationDelay: "600ms" }}>
                <span className="tag block text-accent">Meet the Coach</span>
                <span className="mt-1 block text-sm">Ask about your plan, your progress and how to do an exercise.</span>
              </Link>
              <Link href="/nutrition" className="rise block rounded-2xl bg-surface p-4" style={{ animationDelay: "750ms" }}>
                <span className="tag block text-accent">Meet the Nutrition guide</span>
                <span className="mt-1 block text-sm">Ask about food values and your daily targets.</span>
              </Link>
              <Link href="/" className={main}>
                Go to Today
              </Link>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void advance(answers);
              }}
              className="mt-5 flex flex-1 flex-col gap-4"
            >
              <div key={step} className={`space-y-4 ${backwards ? "step-back" : "step-fwd"}`}>
                <Question step={step} answers={answers} onChange={change} />
                {problem && (
                  <p role="alert" className="text-sm text-danger">
                    {problem}
                  </p>
                )}
                <details className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm">
                  <summary className="cursor-pointer font-medium">Why I ask</summary>
                  <p className="mt-1.5 text-muted">{STEPS[step].why}</p>
                </details>
              </div>
              <div className="mt-auto space-y-2 pt-2">
                <button type="submit" disabled={busy} className={main}>
                  {busy ? <InlineSpinner /> : "Continue"}
                </button>
                {OPTIONAL[step] && (
                  <button type="button" onClick={skip} disabled={busy} className="tag h-11 w-full text-muted">
                    Skip
                  </button>
                )}
              </div>
              <div className="flex justify-center">
                <AskVia key={step} question={STEPS[step].title} waking={!awake} onBusy={setAsking} />
              </div>
            </form>
          )}
        </>
      )}
    </main>
  );
}
