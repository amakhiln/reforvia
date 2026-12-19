"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "@yusufceng1z/ding-react";
import { AppShell, ErrorNotice, InlineSpinner, SetupNotice, Spinner } from "@/components/AppShell";
import { HuddleLine, NAMES } from "@/components/huddle/HuddleLine";
import { Typing } from "@/components/intake/Bubble";
import { Composer } from "@/components/intake/Composer";
import { ProposalCard } from "@/components/ProposalCard";
import { ViaPeek } from "@/components/via/ViaPeek";
import { COACH_URL, CoachHttpError, decideProposal, pingCoach, streamService } from "@/lib/coach";
import { EMPTY, canHuddle, historyOf, nutritionSpoke, restore, said, step, type Huddle, type StoredCard } from "@/lib/huddle";
import type { IntakeRow } from "@/lib/intake";
import { getSupabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const msg = (e: unknown) => (e instanceof Error ? e.message : ((e as { message?: string })?.message ?? "Something went wrong"));
const RECIPIENTS = ["coach", "nutrition"] as const;
type To = (typeof RECIPIENTS)[number];
type Ask = { to: To; message: string };
/** One thing the user started, and the thread as it stood before. With no card yet it is the opening (`go`: build the plan now),
 * or a typed message the Coach reads for intent (`talk`); after the card it is a message to an agent (`ask`). */
type Attempt = { before: Huddle; ask?: Ask; talk?: string; go?: boolean };

export function HuddleClient() {
  const router = useRouter();
  const pathname = usePathname();
  const [gate, setGate] = useState<ReturnType<typeof canHuddle> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [huddle, setHuddle] = useState<Huddle>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ message: string; attempt: Attempt } | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [to, setTo] = useState<To>("coach");
  const running = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const cardBox = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const sb = getSupabase();
      const [intake, waiting] = await Promise.all([
        sb.from("intake_profile").select("status,step,answers").maybeSingle(),
        sb
          .from("agent_proposals")
          .select("id,kind,status,summary,preview,expires_at,payload")
          .eq("kind", "new_plan")
          .eq("status", "pending")
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
          .limit(1),
      ]);
      if (intake.error) throw intake.error;
      if (waiting.error) throw waiting.error;
      const may = canHuddle(intake.data as IntakeRow | null);
      setGate(may);
      setHuddle((may === "ok" && restore((waiting.data?.[0] ?? null) as StoredCard | null)) || EMPTY);
      setFailed(null);
      setLoadError(null);
    } catch (e) {
      setLoadError(msg(e));
    }
  }, []);

  useEffect(() => {
    // Loaded on arrival, and again on coming back: this screen is kept alive, so it can be stale. Nothing is started here.
    if (!isSupabaseConfigured || pathname !== "/huddle") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const wake = new AbortController();
    if (COACH_URL) void pingCoach(wake.signal); // the free service sleeps; wake it before the button is pressed
    return () => {
      wake.abort();
      running.current?.abort();
      running.current = null;
      setBusy(false);
    };
  }, [load, pathname]);

  async function run(attempt: Attempt) {
    if (running.current) return;
    const control = new AbortController();
    running.current = control;
    setBusy(true);
    setFailed(null);
    const { before, ask, talk, go } = attempt;
    setHuddle(ask ? said(before, ask.message) : talk ? said(before, talk) : before);
    const fail = (message: string) => setFailed({ message, attempt });
    try {
      const path = ask ? `/huddle/${before.card!.id}/message` : "/huddle";
      const body = ask ? { ...ask, history: historyOf(before) } : { go, message: talk, history: historyOf(before) };
      let ended = false;
      for await (const e of streamService(path, body, control.signal)) {
        if (control.signal.aborted) return;
        setHuddle((h) => step(h, e));
        if (e.type === "error") fail(e.message);
        if (e.type === "error" || e.type === "done") ended = true;
      }
      if (!ended && !control.signal.aborted) fail("The connection dropped before the huddle finished.");
    } catch (e) {
      if (control.signal.aborted) return;
      // the card was replaced or has gone (for instance a dropped connection after it was stored): show what is waiting now
      if (e instanceof CoachHttpError && e.status === 404) await load();
      else fail(e instanceof CoachHttpError ? e.message : "The huddle couldn’t be reached. Check your connection.");
    } finally {
      if (running.current === control) {
        running.current = null;
        setHuddle((h) => ({ ...h, thinking: null }));
        setBusy(false);
      }
    }
  }

  async function decide(approve: boolean) {
    const card = huddle.card;
    if (!card || deciding || busy) return;
    setDeciding(true);
    try {
      const status = await decideProposal(card.id, approve);
      setHuddle((h) => (h.card?.id === card.id ? { ...h, card: { ...h.card, status } } : h));
      if (status === "applied") {
        toast.success("Your new plan is ready");
        router.push("/");
      }
    } catch (e) {
      toast.error(msg(e));
    } finally {
      setDeciding(false);
    }
  }

  // The newest thing comes into view: a card from its top, anything else at the bottom.
  const newestIsCard = huddle.card !== null && huddle.cardAt === huddle.lines.length;
  useEffect(() => {
    if (!huddle.lines.length) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = newestIsCard ? cardBox.current : end.current;
    target?.scrollIntoView({ block: newestIsCard ? "start" : "end", behavior: smooth ? "smooth" : "auto" });
  }, [huddle.lines.length, huddle.thinking, huddle.card?.id, newestIsCard]);

  const main = "tag flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3.5 text-accent-ink disabled:opacity-50";
  const { card } = huddle;
  const open = card?.status === "pending";
  const empty = huddle.lines.length === 0 && !card;
  const recipient: To = nutritionSpoke(huddle) ? to : "coach";
  const lines = (from: number, upTo?: number) => huddle.lines.slice(from, upTo).map((l, i) => <HuddleLine key={from + i} line={l} />);

  return (
    <AppShell title="Plan huddle" subtitle="Hosted by Via" backHref="/" hideNav>
      {!isSupabaseConfigured && <SetupNotice />}
      {loadError && <ErrorNotice message={`The huddle isn’t available right now: ${loadError}`} onRetry={() => void load()} via={false} />}
      {isSupabaseConfigured && !loadError && gate === null && <Spinner />}

      {!loadError && gate === "see_doctor" && (
        <div className="space-y-4">
          <p className="rounded-2xl bg-surface p-5">Please check with a doctor before training. You can still log workouts here.</p>
          <Link href="/welcome" className="tag block py-2 text-center text-accent">
            My details
          </Link>
        </div>
      )}
      {!loadError && gate === "finish_setup" && (
        <div className="space-y-4">
          <p className="rounded-2xl bg-surface p-5">Finish your setup first, so the plan can fit you.</p>
          <Link href="/welcome" className={main}>
            Finish setup
          </Link>
        </div>
      )}

      {!loadError && gate === "ok" && (
        <div className="flex flex-col gap-3">
          {/* one Via on the screen; her words are in the thread whether or not she is drawn */}
          <ViaPeek face={huddle.thinking ? "thinking" : "idle"} size={64} className="justify-center" />
          {empty && !busy && !failed && (
            <p className="text-center text-sm text-muted">
              The Coach and the Nutrition guide will build a week from your setup answers. Nothing changes until you approve it.
            </p>
          )}

          <div role="log" aria-label="Huddle" className="flex flex-col gap-3">
            {lines(0, card ? huddle.cardAt : undefined)}
          </div>
          {card && (
            <div ref={cardBox} className="scroll-mt-32">
              <ProposalCard proposal={card} deciding={deciding || busy} onDecide={(approve) => void decide(approve)} />
            </div>
          )}
          {card && (
            <div role="log" aria-label="Since the plan" className="flex flex-col gap-3">
              {lines(huddle.cardAt)}
            </div>
          )}
          {busy && (huddle.thinking ? <Typing label={`${NAMES[huddle.thinking]} is thinking`} /> : <Typing label="Getting everyone together" />)}

          {failed && !busy && (
            <ErrorNotice message={failed.message} onRetry={() => void run(failed.attempt)} via={false} />
          )}

          {!card && !busy && !failed && (
            <div className="space-y-3 pt-1">
              {COACH_URL ? (
                <>
                  <button type="button" onClick={() => void run({ before: huddle, go: true })} className={main}>
                    {empty ? "Build my plan now" : "Go ahead, build my plan"}
                  </button>
                  <Composer
                    busy={false}
                    to="the Coach"
                    placeholder={empty ? "Or ask the Coach something first…" : "Ask the Coach…"}
                    onSend={(message) => void run({ before: huddle, talk: message })}
                  />
                </>
              ) : (
                <p className="rounded-2xl bg-surface p-4 text-center text-sm">The coach service isn’t set up for this app yet.</p>
              )}
            </div>
          )}

          {card && !open && !busy && card.status !== "applied" && (
            <button type="button" onClick={() => void run({ before: EMPTY })} className={main}>
              Start a new huddle
            </button>
          )}

          {open && (
            <div>
              <div role="group" aria-label="Who to ask" className="flex items-center gap-2 pb-1">
                <span className="tag text-muted">Ask</span>
                {RECIPIENTS.filter((r) => r === "coach" || nutritionSpoke(huddle)).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setTo(r)}
                    aria-pressed={recipient === r}
                    className="tag h-10 rounded-full border border-line px-4 text-muted aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-ink"
                  >
                    {NAMES[r]}
                  </button>
                ))}
                {deciding && <InlineSpinner className="ml-auto text-muted" />}
              </div>
              <Composer
                busy={busy || deciding}
                to={NAMES[recipient]}
                placeholder={recipient === "coach" ? "Ask for a change…" : "Ask about food and recovery…"}
                onSend={(message) => void run({ before: huddle, ask: { to: recipient, message } })}
              />
            </div>
          )}
          <div ref={end} className="scroll-mb-4" />
        </div>
      )}
    </AppShell>
  );
}
