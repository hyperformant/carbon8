# 2026-12-23: Pull requests merge themselves on sharded CI

`test.yml` runs the unit and integration tiers as two parallel shards each,
behind the same required check names. `engines-min` runs nightly, on
Dependabot's pull requests and on dispatch, not on pushes to main. A push to
main cancels the older main run. The push hook runs lint and the unit tests
related to the change, and pull requests are set to auto-merge when opened.

**Why:** the median pull request spent 5.1 minutes in CI, almost all of it in
two jobs: unit (205 to 250 s of vitest) and integration (200 to 280 s). The
push hook ran the whole unit tier first, and pull requests were then merged
one at a time by hand.

**Considered and rejected: a merge queue.** It runs CI a second time for every
pull request to catch two that break main only together. About 2% of merges to
main did that. Revisit it when that rate passes about 5%.

**Releases:** `release.yml` reads the newest push or dispatched run for the
commit and ignores cancelled ones. A nightly run is `engines-min` alone, so its
green never counts. A commit whose run was cancelled has no verdict: dispatch
`test.yml` on main, then release.

**Do not undo:** do not rename `Unit Tests` or `Integration Tests`, and keep
`always()` on them: a job skipped by a failed need passes a required check. Do
not let the release guard count scheduled runs. Do not drop the Dependabot
condition on `engines-min`: an auto-merged bump gets no run on main.

**Guard:** `tests/unit/lib/test-workflow-shards.test.ts`.
