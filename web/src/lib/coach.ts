import { getSupabase } from "@/lib/supabase/client";

export const COACH_URL = (process.env.NEXT_PUBLIC_COACH_URL ?? "").replace(/\/$/, "");

/** What a tool result looks like once the server has turned it into something drawable. Numbers come from the tool, not the model. */
export type CoachCard =
  | { kind: "volume"; weeks: { week_of: string; sessions: number; sets: number; volume_kg: number }[] }
  | { kind: "progress"; exercise: string; points: { date: string; est_1rm_kg: number; top_set: string }[]; next_load_kg: number | null }
  | { kind: "bests"; rows: { exercise: string; set: string; est_1rm_kg: number | null; date: string }[] }
  | { kind: "targets"; calories: number; protein_g: number; fat_g: number; carbs_g: number; goal: "lose" | "maintain" | "gain"; expected_change_kg_per_week: number; maintenance_kcal: number; floor_applied: boolean }
  | { kind: "huddle"; gate: "full" | "coach_only" }
  | { kind: "food"; food: string; grams: number; energy_kcal: number; protein_g: number; fat_g: number; carbs_g: number; fibre_g: number; energy_derived: boolean };

export type ProposalStatus = "pending" | "applied" | "rejected" | "expired" | "failed" | "replaced";

/** A training day as it will look if the change is approved. Built by the server from the real plan. */
export type DayPreview = {
  session: string;
  rows: { name: string; detail: string; status: "same" | "added" | "replaced" | "changed"; was?: string }[];
};

/** The daily targets shown with a huddle's plan, worked out by code. */
export type PlanTargets = { calories: number; protein_g: number; fat_g: number; carbs_g: number };

/** A change the Coach has asked to make. Nothing happens until the user approves it on the card. */
export type CoachProposal = {
  id: string;
  kind: "plan_change" | "memory" | "new_plan"; // new_plan comes from the plan huddle
  summary: string;
  preview: string[];
  expires_at: string;
  view?: DayPreview[] | null; // plan changes and new plans
  targets?: PlanTargets | null; // new plans only
  replaces?: string[]; // ids of older cards this one supersedes
  status: ProposalStatus;
};

export type CoachEvent =
  | { type: "tool"; id: string; label: string }
  | { type: "tool_done"; id: string }
  | { type: "card"; card: CoachCard }
  | { type: "suggestions"; items: string[] }
  | { type: "proposal"; proposal: CoachProposal }
  | { type: "answer"; field: string; value: unknown } // a setup answer Via heard, to be confirmed
  | { type: "health" } // Via asks for the health check again
  | { type: "line"; who: "via" | "coach" | "nutrition"; text: string } // one huddle speaker
  | { type: "thinking"; who: "via" | "coach" | "nutrition" }
  | { type: "token"; text: string }
  | { type: "error"; message: string }
  | { type: "done" };

const TOOL_LABELS: Record<string, string> = {
  get_my_plan: "Checking your plan",
  get_recent_workouts: "Reading your recent workouts",
  find_exercise: "Searching exercises",
  get_exercise_guide: "Looking up form cues",
  get_exercise_progress: "Analysing your progress",
  get_weekly_volume: "Checking your weekly volume",
  get_weekly_review: "Reading your weekly review",
  get_personal_bests: "Checking your personal bests",
  propose_memory: "Preparing a note to save",
  propose_plan_change: "Preparing a plan change",
  get_nutrition_targets: "Working out your targets",
  search_foods: "Searching foods",
  portion_nutrition: "Calculating the portion",
  suggest_answer: "Reading your answer",
  show_health_check: "Bringing up the health check",
};

/** The server speaks AG-UI (docs.ag-ui.com). This keeps the page on a small set of events it cares about. */
function fromAgUi(e: Record<string, unknown>): CoachEvent | null {
  switch (e.type) {
    case "TOOL_CALL_START":
      return { type: "tool", id: String(e.toolCallId), label: TOOL_LABELS[String(e.toolCallName)] ?? "Working" };
    case "TOOL_CALL_END":
      return { type: "tool_done", id: String(e.toolCallId) };
    case "CUSTOM":
      if (e.name === "card") return { type: "card", card: e.value as CoachCard };
      if (e.name === "answer" && e.value && typeof e.value === "object") return { type: "answer", ...(e.value as { field: string; value: unknown }) };
      if (e.name === "health") return { type: "health" };
      if ((e.name === "line" || e.name === "thinking") && e.value && typeof e.value === "object")
        return { type: e.name, ...(e.value as { who: "via" | "coach" | "nutrition"; text: string }) };
      if (e.name === "suggestions" && Array.isArray(e.value)) return { type: "suggestions", items: e.value.filter((x): x is string => typeof x === "string") };
      if (e.name === "proposal" && e.value && typeof e.value === "object") return { type: "proposal", proposal: { ...(e.value as Omit<CoachProposal, "status">), status: "pending" } };
      return null;
    case "TEXT_MESSAGE_CONTENT":
      return { type: "token", text: String(e.delta ?? "") };
    case "RUN_ERROR":
      return { type: "error", message: String(e.message ?? "The coach hit a problem.") };
    case "RUN_FINISHED":
      return { type: "done" };
    default:
      return null; // RUN_STARTED, TEXT_MESSAGE_START/END, and anything newer
  }
}

export class CoachHttpError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Wakes a sleeping free-tier service. Resolves true once /health answers. */
export async function pingCoach(signal?: AbortSignal): Promise<boolean> {
  if (!COACH_URL) return false;
  try {
    const res = await fetch(`${COACH_URL}/health`, { signal, cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

/** Posts to the service as the signed-in user and yields server-sent events as they arrive. */
export async function* streamService(path: string, payload: object, signal?: AbortSignal): AsyncGenerator<CoachEvent> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new CoachHttpError("You’re signed out. Please sign in again.", 401);

  const res = await fetch(`${COACH_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...payload, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    signal,
  });

  if (!res.ok || !res.body) {
    let text = "The coach is unavailable right now.";
    try {
      text = (await res.json()).error ?? text;
    } catch {
      /* keep default */
    }
    throw new CoachHttpError(text, res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const frame = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      if (!frame.startsWith("data: ")) continue;
      let parsed: CoachEvent | null = null;
      try {
        parsed = fromAgUi(JSON.parse(frame.slice(6)));
      } catch {
        /* ignore a malformed frame */
      }
      if (parsed) yield parsed;
    }
  }
}

export const streamCoach = (message: string, signal?: AbortSignal, agent: "coach" | "nutrition" | "via" = "coach") =>
  streamService("/chat", { message, agent }, signal);

export type GenerateStatus = "created" | "exists" | "idle";

/** Asks the service to write last week's review for the signed-in user. */
export async function generateSummary(): Promise<GenerateStatus> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new CoachHttpError("You’re signed out. Please sign in again.", 401);
  const res = await fetch(`${COACH_URL}/summaries/generate`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  const body = (await res.json().catch(() => ({}))) as { status?: GenerateStatus; error?: string };
  if (!res.ok || !body.status) throw new CoachHttpError(body.error ?? "Couldn’t create the summary.", res.status);
  return body.status;
}


/** Approves or rejects a proposal. The server answers with how it ended; a second tap just reports the first outcome. */
export async function decideProposal(id: string, approve: boolean): Promise<ProposalStatus> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new CoachHttpError("You’re signed out. Please sign in again.", 401);
  const res = await fetch(`${COACH_URL}/proposals/${id}/${approve ? "approve" : "reject"}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  const body = (await res.json().catch(() => ({}))) as { status?: ProposalStatus; error?: string };
  if (!res.ok || !body.status) throw new CoachHttpError(body.error ?? "Couldn’t record your decision.", res.status);
  return body.status;
}
