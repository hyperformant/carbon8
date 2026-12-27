# 2026-12-26: A new version waits before the lists take it, and a security fix does not

The version channel takes a patch only once it has been public for a while:
two days for a core component (Traefik, Alpine, the registry,
cluster-autoscaler, k3s), seven for an image with one small publisher
(docker-socket-proxy, socat, kubectl). The date is the registry's or GitHub's
own, never one from inside the image. A Traefik, registry or k3s patch that a
security advisory names as a fix does not wait. The smoke tests always run.
The job runs every six hours, so a fix is not held for a day.

**Why:** tests catch a broken release, not a malicious one. A wait gives a
hijacked release time to be noticed, and one that is noticed at all is mostly
noticed within two days; a stealthy one outlasts any wait (the xz backdoor
took five weeks). Seven days fits the case where one stolen login publishes
to everyone and few people watch. It does not fit the core group: Docker
builds the official images, Kubernetes promotes its own by review, and each
has billions of pulls. A known flaw in the proxy that faces the internet is
the bigger risk there. Traefik shipped security fixes in 8 releases over 11
weeks.

**Whose word counts:** Traefik's own advisories, because Docker builds that
image and the reviewed GitHub database published one Traefik advisory 40 days
after Traefik did. The registry and k3s count through the reviewed database.
Alpine has no list that names an image version, so it only waits less.

**First version (#873, the same day):** seven days for everything, and only a
critical flaw, or a high one usable by anyone, skipped it. That kept the proxy
a fix behind most weeks.

**Rejected:** an image scan as the trigger (a hijacked image can hide what it
holds), and a person approving each fix.

**Do not undo:** do not add an image to `CORE` because it is popular. It
belongs there when a second party stands between its maker and the image.

**Guard:** `tests/unit/lib/version-channel-plan.test.ts`.
