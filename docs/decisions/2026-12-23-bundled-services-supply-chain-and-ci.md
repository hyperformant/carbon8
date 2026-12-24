# 2026-12-23: What a bundled service must earn, and how CI watches the supply chain

n8n and Metabase are gone: both had a history of critical pre-auth RCEs,
both took major bumps nobody booted (CI never started n8n), and nobody
needed them. The same week a high es-toolkit advisory (GHSA-mc5p-3gj7-h877)
failed every PR at once, and a campaign (Dec 18-20) ran attacker code from
fork PRs through preview builds, secret-bearing `workflow_run` jobs and
install hooks. This record is the rule set that keeps those vectors shut.

## A bundled service is admitted only if

1. **It has a named need.** Someone can say which generated app needs it and
   why the app cannot do the job itself. "Nice to have" is not a need.
2. **CI boots it.** A smoke test that starts it runs in a workflow on a
   schedule, a push or a pull request, never only by hand.
   Guard: `tests/unit/template/service-boot-census.test.ts`.
3. **It is not public without auth.** Traefik routes it behind ForwardAuth
   (`super_admin`) or not at all; its ports are never published.
4. **Its image is pinned by digest** (`name:tag@sha256:...`), in
   `src/lib/images.js` for mirrored refs or the compose file and manifest
   Dependabot watches. Guard: `tests/unit/deploy/image-digest-census.test.ts`.
5. **It has an owner and a removal trigger**, written where it is added: it is
   removed when its need goes, when it stays unbooted, or when it carries a
   critical advisory with no fixed release.

**Today:** db, traefik and docker-socket-proxy boot in CI. app, observability
and redis do not (the census lists each with its reason); closing them is
open work, and a new add-on cannot join that list without a reason.

## How updates are verified

- npm updates come from Dependabot, grouped, after a 7-day cooldown. A person
  merges them ([why](./2026-12-23-dependabot-bumps-wait-for-a-person.md)), and only on green: the
  Template Tests job installs, typechecks, tests and builds the shipped
  lockfile and audits it at `high` (`scripts/audit-shipped-lockfile.mjs`).
- Image updates come from Dependabot's docker ecosystems or by hand for the
  ghcr mirrors (publish-images.yml refuses a mirror whose upstream tag moved).
- A package with a history of auth-path breakage (Better Auth) is bumped by
  a person reading its changelog.

## CI rules

Guard for all: `tests/unit/lib/workflow-hardening-census.test.ts`, over
`.github/workflows` and `carbon/.github/workflows`.

- No `pull_request_target`.
- A `workflow_run` job never checks out or installs the triggering run's
  code (`head_sha`, `head_branch`).
- Every workflow sets top-level `permissions`; jobs ask for more one by one.
- Every action is pinned by full commit SHA, with the tag as a comment.
- `actions/checkout` sets `persist-credentials: false`, except a checkout
  that pushes or fetches with the token (each listed with its reason).
- A workflow a pull request starts names no secret but `GITHUB_TOKEN`.
- Outside contributors' runs wait for a maintainer's approval (repo setting).

**The generated project's workflow is pinned by SHA too.** The principle that
security fixes arrive without a CLI release argued for tags. It loses here:
the build job can push packages and deploy-branch reads a deploy key, and a
moved tag (tj-actions, March 2025; trivy-action, March 2026) runs someone
else's code beside both. The pins are each action's current release in the
major the project already used (the same commit the tag named), Dependabot
proposes newer ones in this repo (`/carbon`, no majors), and projects get
them with `carbon8 upgrade`.

## Monitoring

A red scheduled run opens or updates one issue (`ci-failure-issue.yml`), so
failing is alerting.

- `dependency-audit.yml`, nightly: the PR gates' audits with no PR:
  `pnpm audit --audit-level high` on the CLI's lockfile and
  `audit-shipped-lockfile.mjs` on the template's. Nothing is installed.
- `image-scan.yml`, nightly: Trivy over every ref `scripts/image-refs.mjs`
  lists, failing on CRITICAL or HIGH with a fixed release. Trivy runs from its
  image, pinned in `.github/lint-tools/Dockerfile`. A finding no release fixes
  yet, or one we cannot take, is accepted in `.trivyignore.yaml` with its
  images, its reason and an expiry about 60 days out, so only a new or an
  expired finding fails; a Trivy error fails too, in its own summary section.
- Already running: OpenSSF Scorecard (`scorecard.yml`) and CodeQL.

**Worth turning on, not built here:** Dependabot alerts and security updates
in the repo settings (they arrive between weekly runs), secret scanning with
push protection, the GitHub Advisory Database feed for the images we mirror,
and a feed for agentic-attack tooling (ThreatDefence's
agentic-attack-detections) to turn into WAF rules where a project runs one.

**Do not undo:** do not loosen an audit threshold to make a monitor green;
fix the lockfile or the pin. Do not drop a NOT_BOOTED_YET reason to pass the
census; boot the service or remove it.
