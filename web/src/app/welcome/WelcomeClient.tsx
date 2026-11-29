"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@yusufceng1z/ding-react";
import { ErrorNotice, InlineSpinner, SetupNotice, Spinner } from "@/components/AppShell";
import { MyBubble, Typing, ViaBubble } from "@/components/intake/Bubble";
import { Composer } from "@/components/intake/Composer";
import { Question } from "@/components/intake/Question";
import { Review } from "@/components/intake/Review";
import { RouteAhead, RouteProgress } from "@/components/intake/Route";
import { useViaTalk, type Line } from "@/components/intake/useViaTalk";
import { ViaStage } from "@/components/intake/ViaStage";
import { COACH_URL, pingCoach } from "@/lib/coach";
import { canHuddle, planAnswersChanged } from "@/lib/huddle";
import {
  AUTO_ADVANCE, STEPS, afterEdit, cleanAnswers, firstUnanswered, isMinor, isSensitive, looksHidden, mergeProfile, nextStep, nutritionRow, pastSteps, resumeStep,
  savedStatus, stepError, suggestion, valueOf, viaMood, visibleSteps,
  type Answers, type IntakeRow, type IntakeStatus, type SavedProfile, type StepId,
} from "@/lib/intake";
import { getSupabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const msg = (e: unknown) => (e instanceof Error ? e.message : ((e as { message?: string })?.message ?? "Something went wrong"));
const TYPED: (keyof Answers)[] = ["name", "birth_year", "height_cm", "weight_kg", "injury_note", "allergy_note", "dislikes"];
const OPTIONAL: Partial<Record<StepId, (keyof Answers)[]>> = { name: ["name"], sex: ["sex", "height_cm", "weight_kg"], body: ["height_cm", "weight_kg"], look: ["look"] };
const KEY: Partial<Record<StepId, keyof Answers>> = { sex: "sex", goal: "goal", experience: "experience", minutes: "session_minutes", diet: "diet", meals: "meals", cuisine: "cuisine" };

type Offer = { id: string; at: StepId; step: StepId; patch: Answers; label: string };

export function WelcomeClient() {
  const router = useRouter();
  const year = new Date().getFullYear();
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<IntakeStatus | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [step, setStep] = useState<StepId>("hello");
  const [returnTo, setReturnTo] = useState<StepId | null>(null); // set while an earlier answer is being changed
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [minor, setMinor] = useState(false);
  const [awake, setAwake] = useState(false);
  const [nod, setNod] = useState(0);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [accepted, setAccepted] = useState(0); // typed fields restart from the answer after a suggestion is saved
  const thread = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLDivElement>(null);
  const userId = useRef<string | null>(null);
  const hasProfile = useRef(false);
  const saved = useRef<Answers>({}); // what is kept if a question is left half filled
  const saving = useRef(false);
  // Via's replies arrive while the user keeps tapping, so handlers read the newest state from here.
  const now = useRef({ answers, step, returnTo });
  useEffect(() => {
    now.current = { answers, step, returnTo };
  });

  const onAnswer = useCallback(
    (field: string, value: unknown) => {
      const s = suggestion(field, value, now.current.answers, year);
      const at = now.current.step;
      if (!s) return void toast.info("I couldn’t use that one. The buttons still work.");
      setOffers((o) => [...o.filter((x) => x.step !== s.step || x.label.split(":")[0] !== s.label.split(":")[0]), { id: crypto.randomUUID(), at, ...s }]);
    },
    [year],
  );

  const onHealth = useCallback(() => {
    const { answers: a, step: at, returnTo: back } = now.current;
    // Not answered yet: the user will reach it anyway.
    if (a.training_caution === undefined || at === "health") return;
    setReturnTo(back ?? at);
    setStep("health");
  }, []);

  const { talk, asking, ask, add, clear: clearTalk } = useViaTalk(onAnswer, onHealth);

  const load = useCallback(async () => {
    // This screen is kept alive between visits, so each visit starts clean.
    setLoadError(null);
    setProblem(null);
    setMinor(false);
    setReturnTo(null);
    setOffers([]);
    setNod(0);
    clearTalk();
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
  }, [year, clearTalk]);

  useEffect(() => {
    // Fetch on mount; state is only set after the awaited requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isSupabaseConfigured) void load();
  }, [load]);

  // Wake the free service now, so a typed question is answered quickly.
  useEffect(() => {
    if (!COACH_URL) return;
    const ctrl = new AbortController();
    void pingCoach(ctrl.signal).then((ok) => !ctrl.signal.aborted && setAwake(ok));
    return () => ctrl.abort();
  }, []);

  // A new question comes into view: at the bottom, or from its top if it is taller than the screen.
  useEffect(() => {
    const box = thread.current;
    const q = current.current;
    if (!box || !q) return;
    // A tapped control that has just gone away would drop keyboard focus; the message box keeps its own.
    if (document.activeElement === document.body) q.focus({ preventScroll: true });
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const top = q.offsetHeight > box.clientHeight ? q.offsetTop : box.scrollHeight;
    box.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
  }, [step, minor, loaded]);

  // Anything said or offered scrolls to the newest line.
  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight });
  }, [talk, offers, asking]);

  async function save(next: { status: IntakeStatus; step: StepId; answers: Answers }) {
    if (!userId.current) throw new Error("You’re signed out. Please sign in again.");
    const at = new Date().toISOString();
    // A plan waiting for approval was built from the old answers, so it goes first: if this fails, nothing is saved.
    if (planAnswersChanged(saved.current, next.answers)) {
      const retired = await getSupabase().from("agent_proposals").update({ status: "rejected", decided_at: at }).eq("kind", "new_plan").eq("status", "pending");
      if (retired.error) throw retired.error;
    }
    const { error } = await getSupabase()
      .from("intake_profile")
      .upsert({ user_id: userId.current, ...next, updated_at: at, ...(next.status === "completed" ? { completed_at: at } : {}) }, { onConflict: "user_id" });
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
    if (saving.current) return; // a second tap while saving does nothing
    saving.current = true;
    setBusy(true);
    try {
      await what();
    } catch (e) {
      toast.error(`Couldn’t save: ${msg(e)}`);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function go(to: StepId, back: StepId | null = null) {
    setProblem(null);
    setNod(0);
    setStep(to);
    setReturnTo(back);
  }

  /** Asks an earlier question again, remembering where the user was. */
  function edit(s: StepId) {
    if (saving.current) return;
    setAnswers(saved.current);
    go(s, returnTo ?? step);
  }

  const aMinor = (a: Answers) => a.birth_year !== undefined && a.birth_year >= 1930 && a.birth_year <= year && isMinor(a.birth_year, year);

  /** Under 18: no answer is kept, and neither is anything typed to Via. */
  async function endForMinor() {
    const chat = await getSupabase().from("coach_messages").delete().eq("agent", "via");
    if (chat.error) throw chat.error;
    await save({ status: "skipped", step: "hello", answers: {} });
    clearTalk();
    setOffers([]);
    setAnswers({});
    setMinor(true);
  }

  /** After setup every change counts at once, but a nutrition profile the user deleted only comes back with body details. */
  async function passOn(a: Answers, at: StepId) {
    if (status === "completed" && (hasProfile.current || at === "sex" || at === "body")) await syncProfile(a);
    else if (at === "health" && a.see_professional) await flagProfile();
  }

  const advance = (from: Answers) =>
    run(async () => {
      const a = cleanAnswers(from);
      if (aMinor(a)) return endForMinor();
      const error = stepError(step, a, year);
      if (error) return setProblem(error);
      const next = returnTo ? afterEdit(step, returnTo, a, year) : { step: nextStep(step, a), returnTo: null };
      await passOn(a, step);
      await save({ status: savedStatus(status, "continue"), step: next.returnTo ?? next.step, answers: a });
      setAnswers(a);
      setOffers((o) => o.filter((x) => x.step !== step));
      go(next.step, next.returnTo);
    });

  function change(patch: Answers) {
    setProblem(null);
    // Via nods at a tapped choice, the same for every answer, and never on a personal question.
    if (!isSensitive(step) && Object.keys(patch).some((k) => !TYPED.includes(k as keyof Answers))) setNod((n) => n + 1);
    // A new training goal brings its own eating goal again.
    const merged = { ...answers, ...patch, ...(patch.goal && patch.goal !== answers.goal ? { eating_goal: undefined } : {}) };
    setAnswers(merged);
    if (AUTO_ADVANCE.includes(step) && KEY[step]! in patch) void advance(merged);
  }

  const skip = () => {
    const cleared = { ...answers };
    for (const key of OPTIONAL[step] ?? []) delete cleared[key];
    void advance(cleared);
  };

  /** The user tapped Save on something Via heard. */
  const accept = (offer: Offer) =>
    run(async () => {
      const a = cleanAnswers({ ...answers, ...offer.patch, ...(offer.patch.goal ? { eating_goal: undefined } : {}) });
      setOffers((o) => o.filter((x) => x.id !== offer.id));
      if (aMinor(a)) return endForMinor();
      setAccepted((n) => n + 1);
      await passOn(a, offer.step);
      await save({ status: savedStatus(status, "continue"), step: returnTo ?? step, answers: a });
      setAnswers(a);
      add(offer.at, { from: "note", text: `Saved. ${offer.label}` });
      // If that answered the question on screen, move on as if it had been tapped. A look stays, so its tips are seen.
      if (offer.step === step && step !== "health" && step !== "look" && stepError(step, a, year) === null) {
        const next = returnTo ? afterEdit(step, returnTo, a, year) : { step: nextStep(step, a), returnTo: null };
        await save({ status: savedStatus(status, "continue"), step: next.returnTo ?? next.step, answers: a });
        go(next.step, next.returnTo);
      }
    });

  const finish = () =>
    run(async () => {
      const a = cleanAnswers(answers);
      const gap = firstUnanswered(a, year);
      if (gap) return go(gap, "review");
      await syncProfile(a);
      await save({ status: savedStatus(status, "finish"), step: "done", answers: a });
      go("done");
    });

  const later = () =>
    run(async () => {
      // After setup, each answer has already been saved; leaving changes nothing.
      if (status !== "completed") {
        const a = cleanAnswers(answers);
        // A half-filled or invalid question is not kept, and nothing about a minor is.
        const keep = aMinor(a) ? {} : stepError(step, a, year) ? saved.current : a;
        await save({ status: savedStatus(status, "later"), step: aMinor(a) ? "hello" : (returnTo ?? step), answers: keep });
      }
      router.replace("/");
    });

  const remove = () =>
    run(async () => {
      const chat = await getSupabase().from("coach_messages").delete().eq("agent", "via"); // what was typed to Via goes too
      if (chat.error) throw chat.error;
      await save({ status: "skipped", step: "hello", answers: {} }); // even a completed setup starts over
      setAnswers({});
      clearTalk();
      toast.info("Answers deleted");
      router.replace("/");
    });

  function send(text: string) {
    setOffers([]);
    const off = looksHidden(answers) ? " Body looks are switched off for this user." : "";
    void ask(step, `(Setup question on screen: "${STEPS[step].title}".${off})`, text);
  }

  const steps = visibleSteps(answers).filter((s) => !["hello", "review", "done"].includes(s));
  const position = steps.indexOf(step) + 1;
  const isQuestion = position > 0;
  const history = pastSteps(returnTo ?? step, answers);
  const previous = history.at(-1);
  const mood = viaMood(step, { busy: busy || asking, invalid: problem !== null, newSection: Boolean(previous && previous !== "hello" && STEPS[previous].section !== STEPS[step].section) });
  const main = "tag flex h-13 w-full items-center justify-center gap-2 rounded-xl bg-accent py-3.5 text-accent-ink disabled:opacity-50";
  const title = step === "done" && answers.name ? `You’re all set, ${answers.name}` : STEPS[step].title;
  const big = step === "hello" || step === "done";

  const said = (lines: Line[] | undefined) =>
    lines?.map((l) =>
      l.from === "me" ? <MyBubble key={l.id}>{l.text}</MyBubble> : <ViaBubble key={l.id} tone={l.from === "note" ? "note" : "plain"}>{l.text}</ViaBubble>,
    );

  return (
    <main className="mx-auto flex h-dvh w-full max-w-xl flex-col px-5 pb-[env(safe-area-inset-bottom)] pt-[max(env(safe-area-inset-top),0.5rem)]">
      <h1 className="sr-only">Setup with Via</h1>
      {!isSupabaseConfigured && <SetupNotice />}
      {loadError && (
        <div className="space-y-4 pt-8">
          <ErrorNotice message={`Setup isn’t available right now: ${loadError}`} via={false} />
          <Link href="/" className="tag block text-center text-accent">
            Go to Today
          </Link>
        </div>
      )}
      {isSupabaseConfigured && !loaded && !loadError && <Spinner />}

      {loaded && (
        <>
          <header className="shrink-0 border-b border-line pb-3">
            <div className="flex h-9 items-center justify-end">
              {!minor && step !== "hello" && step !== "done" && (
                <button type="button" onClick={() => void later()} disabled={busy} className="text-sm text-muted">
                  {status === "completed" ? "Close" : "Finish later"}
                </button>
              )}
            </div>
            <div className="flex justify-center">
              <ViaStage step={minor ? "body" : step} mood={minor ? "idle" : mood} nod={nod} size={big && !minor ? 104 : 64} />
            </div>
            {isQuestion && !minor && (
              <div className="mt-2">
                <RouteProgress step={step} answers={answers} position={position} total={steps.length} />
              </div>
            )}
          </header>

          <div ref={thread} role="log" aria-live="polite" aria-label="Conversation with Via" className="relative flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-clip px-1.5 py-4">
            {minor ? (
              <div ref={current} tabIndex={-1} className="space-y-3 outline-none">
                <ViaBubble>I’m sorry. Setup is for adults (18 and over), so I haven’t kept any of your answers. You can still log your workouts.</ViaBubble>
                <Link href="/" className={main}>
                  Go to Today
                </Link>
              </div>
            ) : (
              <>
                {step !== "hello" && said(talk.hello)}
                {history.map((s) => (
                  <div key={s} className="flex flex-col gap-2">
                    <ViaBubble>{STEPS[s].title}</ViaBubble>
                    {said(talk[s])}
                    <MyBubble onEdit={() => edit(s)} editLabel={`Change your answer to: ${STEPS[s].title}`}>
                      {valueOf(s, answers) || "Skipped"}
                    </MyBubble>
                  </div>
                ))}

                <div ref={current} key={step} tabIndex={-1} className="flex flex-col gap-2 outline-none">
                  {step === "hello" ? (
                    <>
                      <ViaBubble>Hi, I’m Via. I’m an AI guide, not a person or a doctor. I’ll ask about you, your goal, your training and your food. Ask me anything as we go.</ViaBubble>
                      <RouteAhead />
                      <ViaBubble tone="note">
                        Your answers are saved to your account. When you chat with the Coach or Nutrition guide, your goal, sore areas and food answers go to the AI provider (age, sex, height and weight too if you ask about targets), and so does anything you type to me. You can delete your answers at any time.
                      </ViaBubble>
                    </>
                  ) : (
                    <ViaBubble>{title}</ViaBubble>
                  )}
                  {STEPS[step].why && step !== "review" && (
                    <details className="w-fit max-w-[88%] text-xs text-muted">
                      <summary className="cursor-pointer py-1 underline">Why I ask</summary>
                      <p>{STEPS[step].why}</p>
                    </details>
                  )}
                  {said(talk[step])}
                  {asking && <Typing label={awake ? "Via is typing" : "Waking up, this can take a minute"} />}
                  {offers.map((o) => (
                    <div key={o.id} className="rise flex flex-wrap items-center gap-2 rounded-2xl border border-accent bg-surface p-3">
                      <p className="w-full text-sm">
                        I heard <strong>{o.label}</strong>. Save it?
                      </p>
                      <button type="button" onClick={() => void accept(o)} disabled={busy || asking} className="tag h-11 rounded-xl bg-accent px-4 text-accent-ink disabled:opacity-50">
                        Save
                      </button>
                      <button type="button" onClick={() => setOffers((all) => all.filter((x) => x.id !== o.id))} className="tag h-11 rounded-xl bg-surface-2 px-4">
                        No
                      </button>
                    </div>
                  ))}
                  {/* after a side conversation the question is put again, next to its buttons */}
                  {isQuestion && Boolean(talk[step]?.length) && !asking && <ViaBubble>Back to it: {title}</ViaBubble>}

                  {step === "hello" ? (
                    <div className="space-y-2 pt-1">
                      <button type="button" onClick={() => void advance(answers)} disabled={busy} className={main}>
                        {busy ? <InlineSpinner /> : "Start"}
                      </button>
                      <button type="button" onClick={() => void later()} disabled={busy} className="tag h-11 w-full text-muted">
                        Not now
                      </button>
                    </div>
                  ) : step === "review" ? (
                    <div className="space-y-4 pt-1">
                      <Review answers={answers} busy={busy} onChange={change} onDelete={() => void remove()} onEdit={edit} />
                      <button type="button" onClick={() => void finish()} disabled={busy} className={main}>
                        {busy ? <InlineSpinner /> : status === "completed" ? "Save changes" : "Finish setup"}
                      </button>
                    </div>
                  ) : step === "done" ? (
                    <div className="space-y-3 pt-1">
                      {canHuddle({ status: "completed", step: "done", answers }) === "ok" ? (
                        <>
                          <ViaBubble>Your answers are saved. Next, the Coach and the Nutrition guide can build your plan with you.</ViaBubble>
                          <Link href="/huddle" className={main}>
                            Build my plan
                          </Link>
                        </>
                      ) : (
                        <ViaBubble>Your answers are saved. Please check with a doctor before training. You can still log workouts here.</ViaBubble>
                      )}
                      <Link href="/coach" className="rise block rounded-2xl bg-surface p-4" style={{ animationDelay: "600ms" }}>
                        <span className="tag block text-accent">Meet the Coach</span>
                        <span className="mt-1 block text-sm">Ask about your plan, your progress and how to do an exercise.</span>
                      </Link>
                      <Link href="/nutrition" className="rise block rounded-2xl bg-surface p-4" style={{ animationDelay: "750ms" }}>
                        <span className="tag block text-accent">Meet the Nutrition guide</span>
                        <span className="mt-1 block text-sm">Ask about food values and your daily targets.</span>
                      </Link>
                      <Link href="/" className="tag block py-3 text-center text-accent">
                        Go to Today
                      </Link>
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void advance(answers);
                      }}
                      className="space-y-3 pt-1"
                    >
                      <Question key={accepted} step={step} answers={answers} onChange={change} />
                      {problem && (
                        <p role="alert" className="text-sm text-danger">
                          {problem}
                        </p>
                      )}
                      {!AUTO_ADVANCE.includes(step) || valueOf(step, answers) ? (
                        <button type="submit" disabled={busy} className={main}>
                          {busy ? <InlineSpinner /> : "Continue"}
                        </button>
                      ) : null}
                      {OPTIONAL[step] && (
                        <button type="button" onClick={skip} disabled={busy} className="tag h-11 w-full text-muted">
                          Skip
                        </button>
                      )}
                    </form>
                  )}
                </div>
              </>
            )}
          </div>

          {COACH_URL && !minor && step !== "done" && <Composer busy={asking} onSend={send} />}
        </>
      )}
    </main>
  );
}
