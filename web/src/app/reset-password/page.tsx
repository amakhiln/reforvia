"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@yusufceng1z/ding-react";
import { InlineSpinner, SetupNotice } from "@/components/AppShell";
import { LogoMark } from "@/components/Logo";
import { PASSWORD_MIN, passwordProblem } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const field = "h-12 w-full rounded-xl border border-line bg-surface px-4 text-base";

/** Reached from the reset email (which signs the user in); signed-out visitors are sent to sign-in by the proxy. */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    void getSupabase()
      .auth.getSession()
      .then(({ data }: { data: { session: { user: { email?: string } } | null } }) => setEmail(data.session?.user.email ?? null));
    // This screen is kept alive between visits: what was typed does not stay behind.
    return () => {
      setPassword("");
      setAgain("");
      setError(null);
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const problem = passwordProblem(password, again);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const sb = getSupabase();
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw error;
      // anyone else signed in with the old password is signed out; if this fails the new password still stands
      const others = await sb.auth.signOut({ scope: "others" });
      toast.success(others.error ? "Password changed. Other devices may still be signed in." : "Password changed");
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t change the password. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <div className="mb-8">
        <LogoMark size={56} className="mb-5" />
        <h1 className="text-3xl font-semibold uppercase tracking-wide">New password</h1>
        <p className="mt-2 break-words text-muted">{email ? `For ${email}` : "Choose a new password for your account."}</p>
      </div>

      {!isSupabaseConfigured && <SetupNotice />}

      <form onSubmit={submit} noValidate className="space-y-4">
        {/* lets a password manager know which account the new password belongs to */}
        <input type="email" autoComplete="username" value={email ?? ""} readOnly hidden />
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">New password</span>
          <input type="password" autoComplete="new-password" minLength={PASSWORD_MIN} required value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Type it again</span>
          <input type="password" autoComplete="new-password" minLength={PASSWORD_MIN} required value={again} onChange={(e) => setAgain(e.target.value)} className={field} />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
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
          ) : (
            "Save new password"
          )}
        </button>
      </form>

      <Link href="/" className="mt-6 text-center text-sm text-muted">
        Keep my current password
      </Link>
    </div>
  );
}
