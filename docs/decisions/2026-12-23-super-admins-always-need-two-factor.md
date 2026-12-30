# 2026-12-23: Super admins always need two-factor

Every super-admin surface of the template needs an aal2 session (one that
passed a second factor), whatever `app_settings.mfa_enabled` says: the
`requireSuperAdmin` / `checkSuperAdmin` routes, the ForwardAuth cookie and
verify-role, and Better Auth's `/admin/*` endpoints (impersonation). A super
admin without two-factor gets `403 mfa_required` with `mfa_enrolled: false`,
and the admin pages show a notice that links to `/settings/security`. Signing
in, reading its own session and profile, and the two-factor endpoints stay
open, so the first-boot `ADMIN_EMAIL` account can enroll.

**Why:** the aal2 rule only applied while MFA was globally on, and it is
seeded off. On a fresh deploy a phished or reused admin password was a full
admin session: every user's data, impersonation, and the admin tools.
OWASP ASVS 5.0 (V6, V7) and NIST SP 800-63B-4 ask for AAL2 on privileged
accounts. The global toggle still decides for regular users.

**Trade-off:** the first admin must enroll an authenticator before the admin
pages open. The authentication docs list that as the first step after deploy.

**Do not undo:** do not make the super-admin aal2 check depend on the global
MFA setting again, and do not exempt the first-boot admin.

**Guard:** `carbon/tests/db/admin-surfaces.test.ts` ("super-admin routes need
two-factor, whatever the MFA setting"), `carbon/tests/db/auth-mfa.test.ts`,
`carbon/tests/unit/server/mfa-fail-closed.test.ts`,
`carbon/tests/structural/security-invariants.test.ts`.
