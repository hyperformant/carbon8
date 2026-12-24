# 2026-12-23: Security events go in an append-only audit table

The generated app records security events (OWASP ASVS 5.0 V16) in one
table, `security_events`, written only through
`carbon/src/server/lib/audit-log.ts`, and emails the account owner
about password, two-factor and new-device changes (ASVS V6). Before this,
the only trace was `failed_login_attempts`, pruned after 30 days, and the
Pino log.

**Why:** an owner, or an operator after an incident, has to answer "who
signed in, from where, and what changed" months later. A log line is gone
with the container's log rotation, and nobody is told when an attacker turns
two-factor off.

**Choices:**
- A table, not log shipping: works on every mode with no extra service, and
  super admins read it in the admin panel.
- Append-only by privilege: `app_user` reads (super admins only), the app's
  role `app_service` may only insert and read (`ensureAppServiceRole`
  revokes UPDATE, DELETE, TRUNCATE). A compromised app server can add noise
  but cannot erase its tracks. Retention is the owner's pg_cron job, 365
  days, fixed in SQL because pg_cron sees no app env; a project changes it
  with a new migration.
- No foreign keys on the user and org ids, so deleting an account keeps its
  history until retention removes it.
- Recording never fails or slows the request: errors are logged, and the
  auth hooks do not await the write, so existing and unknown emails answer
  in the same time (see 2026-12-22-org-members-join-by-invitation.md).
- `sign_in` is a finished sign-in. With two-factor on, the right password is
  its own event, `password_accepted`, and `sign_in` follows when the code is
  accepted; `user.last_sign_in_at` moves only then. A passkey, a sign-in link,
  a social sign-in, a trusted browser and an account without two-factor record
  one `sign_in`.
- With two-factor on, the new-device email goes out at the password step and
  says the code had not been entered: it is what tells an owner their password
  was stolen. The code step sends none if the password step did, and neither
  does another password from the same device within 10 minutes.
- New device = the IP and user agent pair matches none of the last 50
  finished sign-ins. A password alone never makes a device known. It errs toward an email when either changes; the first sign-in
  ever sends nothing.

**Left out:** email change, and ban and unban, have no code path in the
app today; their type names are reserved in the CHECK list. Cancelling an
invitation is recorded: its route arrived in #832. The alert emails are English, like every other server email
(`emails/templates.ts`); only the admin page uses the locale files.

**Do not undo:** do not move the new-device email to the code step, do not grant UPDATE or DELETE on `security_events` to any
app role, do not await an event write in an auth hook, and do not put a
credential in metadata (`scrubMetadata` drops credential-like keys).

**Guard:** `carbon/tests/db/security-events.test.ts`,
`carbon/tests/unit/server/audit-log.test.ts`,
`carbon/tests/db/fixtures/baseline-catalog.json` (the table's ACL).
