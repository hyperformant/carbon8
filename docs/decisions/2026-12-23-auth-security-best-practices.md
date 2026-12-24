# 2026-12-23: Account and API protection follows NIST SP 800-63B-4 and OWASP ASVS 5.0

The generated app's sign-in, passwords, sessions and API surface were checked
against the current primary sources, read on 2026-12-22:

- NIST SP 800-63B-4 (final, August 2025), https://pages.nist.gov/800-63-4/sp800-63b.html
- OWASP ASVS 5.0.0 (May 2025), https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en
- OWASP Authentication and Credential Stuffing Prevention cheat sheets
- OWASP API Security Top 10 2023
- Better Auth 1.7.30 (`carbon/node_modules/better-auth/dist`, the pinned version)

One section per practice: what the source says, what the template did, what
it does now.

## Throttling failed sign-ins

**Source.** NIST 3.2.2: the verifier SHALL limit consecutive failed attempts
on one authenticator to no more than 100, and MAY use wait periods that grow
"30 seconds up to an hour", bot challenges, or risk-based checks. OWASP
Authentication cheat sheet, "Account Lockout": count failures per account,
not per IP; beware lockout as a denial of service and keep reset working.
Credential Stuffing cheat sheet: per-IP limits alone fail against proxy
networks. ASVS 6.3.1 (L1): controls against credential stuffing and brute
force. OWASP API2:2023: brute force on one account without lockout or
CAPTCHA is broken authentication.

**Before.** 5 failures per (email, IP) in 15 minutes locked the pair; 20 per
email from any IP in 15 minutes (PR #829) locked the email for everyone, so a
stranger could keep any user out for good with 20 requests every 15 minutes.
Nothing bounded consecutive failures across windows.

**Now** (`check_account_lockout` in `0002_baseline_post.sql`,
`carbon/src/server/auth/lockout.ts`):
- the (email, IP) lock stays;
- account-wide, rows are the consecutive failures since the last success. From
  the 10th, each attempt waits 30 s after the latest failure, doubling to 1
  hour. At 100, password sign-in stops until a reset (onPasswordReset), a
  sign-in link or a social sign-in (any new session clears the rows);
- rows are kept 30 days (was 24 hours), for unknown emails too, so throttled,
  stopped and unknown look alike.

The account-wide rule is a wait, not a lock: the owner can always reset or use
a sign-in link. 100 consecutive failures take about 3.5 days to reach at the fastest.

**Not done.** Bounding a pace slower than 100 failures in 30 days (about 3 a
day): a password of 15+ characters off the breach list makes that harmless,
and keeping rows longer grows the table from email spraying. IP allowlisting
of known devices: dropped from the -4 text, and our session IP is read
differently from the lockout's.

## Passwords

**Source.** NIST 3.1.1.2: at least 15 characters when the password is the
only factor, 8 when used only within MFA; SHOULD allow at least 64; SHALL NOT
impose composition rules or periodic rotation; SHALL check new passwords
against a blocklist of compromised passwords. ASVS 6.2.1, 6.2.5, 6.2.9,
6.2.10, 6.2.12.

**Before.** Minimum 8, maximum 128 (Better Auth default), no blocklist.

**Now** (`carbon/src/server/auth/password-policy.ts`): minimum 15, because
MFA is optional for users here and a password can be the only factor;
maximum 128; no composition rules. New passwords on sign-up, change and reset
are checked against Have I Been Pwned's Pwned Passwords range API: 5 hex
characters of the SHA-1 leave the server, with `Add-Padding`, no key needed.
On by default (`PASSWORD_BREACH_CHECK`), because NIST says SHALL and the
prefix reveals nothing usable. Fails open after 2 seconds with a warning, so
an outage never blocks sign-up. Our own check, not Better Auth's
`haveIBeenPwned` plugin: that one fails closed (500) and has no timeout.

**Not done.** The CLI's `ADMIN_PASSWORD` (`src/lib/validators.js`, minimum 8)
is created server-side, which skips the length rule. Raising it touches the
CLI prompt and many tests; left for a decision (below).

## Sessions

**Source.** NIST 2.1.3 (AAL1): reauthenticate at least every 30 days; an
inactivity timeout MAY apply. 2.2.3 (AAL2): 24 hours overall, 1 hour idle.
ASVS 7.3.1 and 7.3.2: an idle timeout and an absolute lifetime; 7.5.1:
reauthenticate before changing sensitive account details.

**Before.** Better Auth defaults: 7 days sliding, so a used session never
ended; freshAge 1 day; `DELETE /api/v1/me` took any session.

**Now** (`carbon/src/server/auth/session-policy.ts`): 7 days idle, refreshed
once a day of use; 30 days absolute from sign-in (`capSessionExpiry`, the
same hook that caps impersonation); `freshAge` 10 minutes (Better Auth's
unlink-account, list-sessions, delete-user); `DELETE /api/v1/me` needs a
session under 10 minutes old (403 `reauth_required`, which the client's
step-up handler already turns into a fresh sign-in). Password change already
asks for the current password; 2FA changes need the password or aal2.

**Not done.** AAL2 limits (24 h, 1 h idle) for aal2 sessions: the template's
aal2 is a per-session flag for admin actions; lapsing it after 24 hours is a
separate change.

## Sign-up abuse and bots

**Source.** OWASP API6:2023 (sensitive business flows, scripted
registration): CAPTCHA, non-human timing, device signals. NIST 3.2.2 lists a
bot challenge. Privacy: Cloudflare Turnstile reads IP, TLS fingerprint,
User-Agent and site key, no form data, and states no ad use; hCaptcha
collects mouse, scroll and key events; reCAPTCHA sets `_GRECAPTCHA` and runs
on google.com.

**Now.** Opt-in Turnstile through Better Auth's `captcha` plugin when both
`TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set: sign-up, password
sign-in, sign-in link and reset requests, hostname bound to SITE_URL. The CSP
allows `challenges.cloudflare.com` only then. `SIGNUP_ENABLED=false` sets
`disableSignUp` for email and password and sign-in links and
`disableImplicitSignUp` for social providers.

**Not done.** Challenge only after N failures (OWASP's preference): the
plugin checks a fixed list of paths, and Turnstile is mostly invisible, so
always-on for those paths is the smaller change. hCaptcha and reCAPTCHA are
not wired; the plugin supports them if a project wants to swap.

## API documentation

**Source.** OWASP API9:2023 (improper inventory): exposed docs map the attack
surface. ASVS V13 was not checked line by line.

**Before.** `/api/openapi.json` was seeded on and failed open on a read error.

**Now** (`carbon/src/server/lib/docs-settings.ts`): no seed row; until a super
admin sets it the docs are off in production and on in development; a read
failure answers off.

## Detection

**Source.** ASVS 2.4.1 (anti-automation on excessive calls); OWASP API4:2023
(unrestricted resource consumption). A throttle nobody watches hides the
attack it absorbs.

**Now.** Per-minute counts of wrong passwords, 429s, 401s and 403s
(`carbon/src/server/lib/security-events.ts`, in the rate limiter's Redis when
present, else in process, kept 2 hours), on the admin overview, and one email
an hour at most to verified super admins when wrong passwords plus 429s in a
minute reach `SECURITY_ALERT_PER_MINUTE` (100).

**Not done.** Passkeys: Better Auth 1.7 ships the passkey plugin as a separate
package (`@better-auth/passkey`); adding it is a feature, not a fix.

## For Brandon

- Raise the CLI's `ADMIN_PASSWORD` minimum to 15, or require 2FA for super
  admins.
- Whether the breach check should stay on by default (it sends a 5-character
  hash prefix to an outside service from every generated app).

**Do not undo:** do not lock an email for every IP on a failure count, and do
not let the API docs or the breach check fail in the other direction.

**Guard:** `carbon/tests/db/auth-email-limits.test.ts`,
`carbon/tests/db/auth.test.ts`, `carbon/tests/structural/security-invariants.test.ts`,
`carbon/tests/unit/server/docs-settings.test.ts`,
`carbon/tests/integration/server/lib/password-policy.test.ts`.
