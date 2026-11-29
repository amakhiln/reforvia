"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { toast } from "@yusufceng1z/ding-react";
import { InlineSpinner, SetupNotice } from "@/components/AppShell";
import { LogoMark } from "@/components/Logo";

const LINK_ERRORS: Record<string, string> = {
  confirmation: "That confirmation link didn’t work. Try signing in, or request a new one.",
  reset: "That reset link didn’t work or has expired. Use “Forgot password?” to get a new one.",
};

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(LINK_ERRORS[params.get("error") ?? ""] ?? null);
  const [info, setInfo] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null); // address still waiting for its confirmation
  const emailRedirectTo = () => `${window.location.origin}/auth/callback`;

  async function resend() {
    if (!unconfirmed || busy) return;
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.resend({ type: "signup", email: unconfirmed, options: { emailRedirectTo: emailRedirectTo() } });
    setBusy(false);
    if (error) return setError(error.message);
    // worded so it stays true, and gives nothing away, for an address that is already confirmed
    toast.success("If that address still needs confirming, a new link is on its way");
  }

  function show(next: "signin" | "signup" | "forgot") {
    setMode(next);
    setError(null);
    setInfo(null);
    setUnconfirmed(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const sb = getSupabase();
      if (mode === "forgot") {
        const { error } = await sb.auth.resetPasswordForEmail(email);
        if (error) throw error;
        // the same answer whether or not the address has an account
        setInfo(`If an account exists for ${email}, we’ve sent a link to set a new password. Check spam too.`);
      } else if (mode === "signin") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error?.code === "email_not_confirmed") setUnconfirmed(email);
        if (error) throw error;
        router.replace("/");
        router.refresh();
      } else {
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: emailRedirectTo() },
        });
        if (error) throw error;
        if (data.session) {
          router.replace("/");
          router.refresh();
        } else {
          // Supabase reports success, and sends nothing, for an address that already has an account
          setInfo(
            `If ${email} is new here, we’ve sent a confirmation link: open it to finish creating your account, and check spam too. Already have an account? Sign in, or use “Forgot password?”.`,
          );
          setUnconfirmed(email);
          toast.info("Check your email");
          setMode("signin");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <div className="mb-8">
        <LogoMark size={56} className="mb-5" />
        <h1 className="text-3xl font-semibold uppercase tracking-wide">Reforvia</h1>
        <p className="mt-2 text-muted">
          {mode === "signin" ? "Sign in to continue your training." : mode === "signup" ? "Create your account." : "We’ll email you a link to set a new password."}
        </p>
      </div>

      {!isSupabaseConfigured && <SetupNotice />}

      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Email</span>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12 w-full rounded-xl border border-line bg-surface px-4 text-base"
          />
        </label>
        {mode !== "forgot" && (
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Password</span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-12 w-full rounded-xl border border-line bg-surface px-4 text-base"
            />
          </label>
        )}
        {mode === "signin" && (
          <button type="button" onClick={() => show("forgot")} className="-mt-2 block py-1 text-sm font-medium text-accent">
            Forgot password?
          </button>
        )}

        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {info && <p role="status" className="text-sm text-accent">{info}</p>}
        {unconfirmed && (
          <button type="button" onClick={() => void resend()} disabled={busy} className="text-sm font-medium text-accent underline disabled:opacity-50">
            Resend confirmation email
          </button>
        )}

        <button
          type="submit"
          disabled={busy || !isSupabaseConfigured}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent text-base font-semibold text-accent-ink disabled:opacity-50"
        >
          {busy ? (
            <>
              <InlineSpinner /> Please wait…
            </>
          ) : mode === "signin" ? (
            "Sign in"
          ) : mode === "signup" ? (
            "Create account"
          ) : (
            "Send reset link"
          )}
        </button>
      </form>

      <button type="button" onClick={() => show(mode === "signin" ? "signup" : "signin")} className="mt-6 text-center text-sm text-muted">
        {mode === "signin" ? "New here? Create an account" : mode === "signup" ? "Already have an account? Sign in" : "Back to sign in"}
      </button>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
