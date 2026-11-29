import { test } from "node:test";
import assert from "node:assert/strict";
import { emailLink, passwordProblem } from "./auth.ts";

test("each email link goes to its own fixed place", () => {
  assert.deepEqual(emailLink("email"), { type: "email", ok: "/", failed: "/login?error=confirmation" });
  assert.deepEqual(emailLink("recovery"), { type: "recovery", ok: "/reset-password", failed: "/login?error=reset" });
  for (const other of [null, "", "magiclink", "invite", "RECOVERY", "https://elsewhere.example"]) assert.equal(emailLink(other), null);
});

test("a new password is long enough and typed the same twice", () => {
  assert.equal(passwordProblem("longenough", "longenough"), null);
  assert.equal(passwordProblem("short", "short"), "Use at least 8 characters.");
  assert.equal(passwordProblem("longenough", "longenougx"), "The two passwords don’t match.");
});
