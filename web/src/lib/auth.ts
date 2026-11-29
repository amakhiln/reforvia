/** The rules behind sign-in emails and new passwords. No imports, so it is unit-testable. */

export const PASSWORD_MIN = 8;

/** Where the link in a sign-in email leads. The places are fixed here: nothing in the link chooses them. */
export function emailLink(type: string | null) {
  if (type === "email") return { type: "email", ok: "/", failed: "/login?error=confirmation" } as const;
  if (type === "recovery") return { type: "recovery", ok: "/reset-password", failed: "/login?error=reset" } as const;
  return null;
}

export function passwordProblem(password: string, again: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  return password === again ? null : "The two passwords don’t match.";
}
