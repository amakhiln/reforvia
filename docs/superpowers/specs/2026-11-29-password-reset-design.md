# Honest sign-up message and "Forgot password"

Status: approved by the owner on 2026-11-29, built and merged the same day.

## Why

Signing up with an address that already has an account sends no email, yet the app said a link had been sent. There was
also no way to reset a forgotten password.

## Sign-up message

Neutral, so it never reveals who has an account: "If this address is new, we've sent a confirmation link…", with a
pointer to sign in or reset the password. The resend confirmation message is worded the same way.

## Forgot password

1. Sign-in screen: "Forgot password?" asks for the email and always answers "If an account exists for …, we've sent a
   link to set a new password."
2. The email (`supabase/templates/reset-password.html`) links to `/auth/confirm?token_hash=…&type=recovery`, which works
   on any device, like the confirmation link. It signs the user in and opens `/reset-password`.
3. `/reset-password` shows the account's email, asks for the new password twice (8 characters or more), saves it, signs
   out the user's other devices and opens Today.
4. A used or expired link returns to sign-in and says to ask for a new one.

Redirect targets are fixed; nothing in the link chooses where the user goes.

## Limits

- Any signed-in person can open `/reset-password`, as Supabase allows a signed-in session to set a password.
- A mail scanner that opens links could use up the link first, as with the confirmation link.

## The owner's step

Paste the template into Supabase (Authentication → Emails → Templates → Reset password) after the app is deployed.
