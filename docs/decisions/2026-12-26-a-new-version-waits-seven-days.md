# 2026-12-26: A new version waits seven days, unless waiting is the bigger risk

The version channel takes a patch only once it has been public for seven days.
The date is the registry's or GitHub's own, never one from inside the image. A
Traefik or k3s patch skips the wait when an advisory names that exact version as
the fix for a flaw that is critical, or high and usable by anyone with no login,
no click and no special setup. The smoke tests always run. The job runs every
six hours, so such a fix is not held for a day.

**Why:** tests catch a broken release, not a malicious one, and most hijacked
releases are found within days. A known flaw in the proxy that faces the
internet is the opposite case: there, waiting is the danger.

**Whose word counts:** Traefik's own advisories, because Docker reviews and
builds that image, so one stolen account is not enough. The reviewed GitHub
database published one Traefik advisory 40 days after Traefik did, and had none
of six from December 9 to 18 by December 26. k3s has no second builder, so only
the reviewed database counts for it. Every other image always waits.

**Rejected:** letting any high advisory skip the wait (Traefik published some
for 8 releases in 11 weeks, most needing a rare setup, so the wait would hardly
apply), an image scan as the trigger (a hijacked image can hide what it holds),
and a person approving each urgent fix.

**Guard:** `tests/unit/lib/version-channel-plan.test.ts`.
