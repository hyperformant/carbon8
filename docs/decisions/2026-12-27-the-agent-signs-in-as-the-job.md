# 2026-12-27: The agent signs in as the job, with no stored key

**Why:** the security-fix question needs a Claude credential inside a workflow
of a public repository. A stored API key never expires, works from any
machine, and a person has to rotate it. Instead GitHub signs a statement of
which job is running, and Anthropic trades it for a token that lasts ten
minutes (workload identity federation). Nothing is stored that could leak.

**The rule lives at Anthropic,** in the Console under Workload identity, not
in this repository. It admits only a token GitHub signed for
`.github/workflows/version-channel.yml` on `main` of this repository, addressed
to `https://api.anthropic.com`. It matches the subject, the repository id, the
owner id, the ref and the workflow. The token it gives can call the model in
one workspace and do nothing else (`workspace:inference`). Four repository
variables name the rule, the organization, the service account and the
workspace. They are identifiers, not secrets: without GitHub's signature they
open nothing.

**The subject is the form with ids.** This repository's tokens carry
`repo:<owner>@<owner id>/<repo>@<repo id>:ref:refs/heads/main`, not the
`repo:<owner>/<repo>:...` form most guides show. Read the prefix with
`gh api repos/<owner>/<repo>/actions/oidc/customization/sub` before writing a
rule.

**The trade:** the plan job may now ask GitHub who it is (`id-token: write`),
and it runs our dependencies. A token it asks for is worth only what its
audience trusts this workflow for, so any new rule that trusts this
repository's tokens must name its own workflow. A renamed repository or
workflow file stops matching: the question then fails as a problem, an issue
opens, and patches wait their two days until the rule is updated.

**Rejected:** an `ANTHROPIC_API_KEY` secret (above). Writing GitHub's token to
a file in an earlier step, as the guides do: it lasts five minutes and works
once, and the plan can reach its question later than that, or ask twice. The
script asks GitHub for a new one at each sign-in.

**Do not undo:** do not put an Anthropic key in any workflow. Do not widen the
rule to the whole repository, to pull requests, or to a scope beyond
inference. Do not move the four values into the workflow file as secrets:
that hides them from review and protects nothing.

**Guard:** `tests/unit/scripts/security-fix-agent.test.ts`,
`tests/unit/lib/version-channel-workflow.test.ts`,
`tests/unit/lib/workflow-hardening-census.test.ts`.
