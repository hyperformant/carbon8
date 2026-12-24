# 2026-12-23: A pull request is blocked only by its own change

A pull request is blocked only by what it changes. Anything the outside world
can break (a new advisory, a new release, a date) is checked at night or before
a release. [docs/tests.md](../tests.md#what-runs-when) has the table.

**The shipped lockfile audit** runs on a pull request only when it changes
`carbon/package.json`, `carbon/package-lock.json`, `carbon/.npmrc` or the audit
script, and always when the change cannot be read. It no longer runs on a push
to main. `dependency-audit.yml` runs it every night, where a failure opens an
issue, and `release.yml` runs it and the audit of the CLI's own lockfile before
it installs or publishes anything. A registry that cannot answer fails the
release.

**Why:** in one week a high es-toolkit advisory (GHSA-mc5p-3gj7-h877) failed
every open pull request at once, as picomatch had in November. None of them had
caused it. What must not happen is shipping the lockfile, and that is the
release.

**Trade-off:** main can hold a lockfile with a known hole until somebody acts
on the nightly issue. No release can.

**Settled with it:**

- **No Actions cache beside credentials.** Any run on main can write that cache,
  so a job with secrets or write access restores none, and says so with
  `package-manager-cache: false`. The same goes for every job such a job waits
  for, whose result decides what is published (the version channel's plan and
  smoke tests). Each of these downloads its packages again.
- **The live check of the pnpm pins** (`pnpm-overrides.test.ts`) resolves from
  the registry, so it runs only at night (`REGISTRY_TESTS=true` in `test.yml`).
- **Dependabot's workflow cannot merge.** Its safe list was empty, so the merge
  step and `contents: write` are gone. The file keeps its name.
- **The never-built Dockerfiles moved** to `docker/lint-tools` and
  `docker/image-pins`. Dependabot refuses to change files under `.github/`, so
  every update it tried there failed.
- `Template DB Tests (carbon, real Postgres + RLS)` is a required check.

**Do not undo:** do not make a required check read a registry, an API or
today's date. Do not move the release audits to their own job: a re-run of the
release alone would then trust an old answer.

**Guard:** `tests/unit/scripts/audit-shipped-lockfile.test.ts`,
`tests/unit/lib/workflow-hardening-census.test.ts`,
`tests/unit/lib/test-workflow-shards.test.ts`,
`tests/unit/lib/dependabot-auto-merge-workflow.test.ts`.
