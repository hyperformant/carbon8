# 2026-12-22: Organization members join by accepting an invitation

Adding someone to an organization creates a row in `organization_invitations`
and answers `202 { invited: true }` whatever the email is. The invitee joins
only by accepting it (`POST /api/v1/invitations/:id/accept`), signed in as
that email, verified when SMTP is set up. The auth endpoints follow the same
rule: with SMTP set up, sign-up with a taken email gets a synthetic user with
a uuid id, and the reset and verification emails are sent without awaiting.

Owners and admins cancel a pending invitation with
`DELETE /api/v1/organizations/:orgId/invitations/:invitationId`, which answers
one 404 for a missing invitation, another org's, or a caller who is not an
admin.

**Why:** the old route answered "User not found" for an unknown email and
returned the account's name and id for a known one, and added the membership
with no consent. Any self-signup account could create an org and walk a list
of emails to learn who has an account and harvest their names, then email
them with an org name of its choosing. Automated API-walking tools do exactly
this. Better Auth's own synthetic user had a non-uuid id, which told a taken
email apart; an SMTP round trip awaited only for real accounts did the same
by timing.

**Trade-off:** without SMTP nobody can verify an email, so the email alone
claims an invitation, and sign-up must refuse a taken email (it signs the
user in). The rate limit is the control there; the docs say to set up SMTP
before opening sign-up.

**Do not undo:** do not return different statuses or bodies from the invite
route for known, unknown or member emails, and do not await auth emails in
the Better Auth callbacks.

**Guard:** `carbon/tests/db/org-invitations.test.ts`,
`carbon/tests/db/auth-enumeration.test.ts`.
