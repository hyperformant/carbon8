# 2026-12-23: Dependabot bumps wait for a person

Every Dependabot entry has a 7-day cooldown, and a bump merges itself only
when it is one signed Dependabot commit, all patch or minor, that changes
nothing outside `SAFE_FILES` in `dependabot-auto-merge.yml`. Today that is
`.github/lint-tools/Dockerfile`. Everything else gets the `needs-review` label
and a comment with the reason. Security updates skip the cooldown and follow
the same merge rule.

**Why:** a poisoned release used to reach main unseen. Merging is the boundary:
before it, a bump runs with a read-only token and a cache only its own pull
request can read. After it, the code runs beside secrets:

- **Root npm:** `e2e-residue-audit.yml`, `e2e-us-perf.yml` and `release.yml`
  each run a full `pnpm install`, then load it with cloud keys or the npm
  publish token. That includes semantic-release and every transitive package.
- **Template npm (`carbon/`):** no job with secrets installs it, but two paths
  reach them. `e2e-us-perf.yml` deploys the template, and on Vultr, Scaleway
  and Hetzner (with no pasted app key) the app holds that workflow's own
  storage keys. And `test.yml` runs these packages on main, where a job can
  write the Actions cache that the release and the audit restore.
- **GitHub Actions:** they run inside the secret jobs themselves.
- **Images:** they are built and pushed by jobs with registry write access, or
  run on the servers e2e deploys.

The linter images run in containers that can at most read the repo, in jobs
without secrets (`test.yml`, `image-scan.yml`).

**Trade-off:** more pull requests wait for a person. Of the 40 merged before
this, 31 merged themselves; under this rule all 40 would have waited. Routine
fixes also arrive a week later.

**Rejected:** a list of dangerous package names, because it misses transitive
packages and fails open on a new one. pnpm's `minimumReleaseAge`, for now:
frozen installs do not need it, and it can refuse a security fix published
that day until someone adds an exclusion.

**To let template bumps merge themselves again:** give the e2e apps
bucket-scoped keys on every provider, stop the secret jobs restoring a shared
cache, then add `carbon/package.json` and `carbon/package-lock.json` to
`SAFE_FILES`.

**Do not undo:** do not trust `github.actor`, do not add `--auto` to the merge
(it stays armed for later pushes), and do not use `pull_request_target`.

**Guard:** `tests/unit/lib/dependabot-auto-merge-workflow.test.ts`.
