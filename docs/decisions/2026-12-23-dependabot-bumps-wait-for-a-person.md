# 2026-12-23: Dependabot bumps wait for a person

Every Dependabot entry has a 7-day cooldown, and no bump merges itself.
`dependabot-auto-merge.yml` gives each one the `needs-review` label and a
comment with the reasons. It merges only one signed Dependabot commit, all
patch or minor, that changes nothing outside its `SAFE_FILES`, and that list is
empty. Security updates skip the cooldown and wait for a person too.

**Since then:** the list and the merge step are gone, so the workflow can only
label and comment, and jobs with credentials restore no Actions cache
([why](./2026-12-23-a-pull-request-is-blocked-only-by-its-own-change.md)).

**The threat:** a bad release reaches main unseen. Merging is the boundary:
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
- **Images:** jobs with registry write access build and push them, or the
  servers e2e deploys run them. And `image-scan.yml` runs nightly, after the
  merge. #845 merged Grafana 13.4.0 with five HIGH CVEs that 13.3.4 does not
  have; #852 rolls it back. 13.4.1 has the same five, so `dependabot.yml`
  ignores exactly those two versions.

**Trade-off:** more pull requests wait for a person. Of the 40 merged before
this, 31 merged themselves; under this rule all 40 would have waited. Routine
fixes also arrive a week later.

**Rejected:** a list of dangerous package names, because it misses transitive
packages and fails open on a new one. pnpm's `minimumReleaseAge`, for now:
frozen installs do not need it, and it can refuse a security fix published
that day until someone adds an exclusion.

**Before a file joins `SAFE_FILES`:**

- **Template npm:** give the e2e apps bucket-scoped keys on every provider, and
  stop the secret jobs restoring a shared cache.
- **Images:** scan the changed image on the pull request. That finds known
  CVEs, not a poisoned release, so the image must also run beside no secret.

**Do not undo:** do not trust `github.actor`, do not add `--auto` to the merge
(it stays armed for later pushes), and do not use `pull_request_target`.

**Guard:** `tests/unit/lib/dependabot-auto-merge-workflow.test.ts`.
