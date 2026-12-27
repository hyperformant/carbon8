# 2026-12-26: An agent says whether a waiting core patch is a security fix

When a core component's new patch still waits its two days and no advisory
list names it, the version channel asks Claude one question: does this version
fix a security flaw the current one has? A yes lets the patch skip the wait.
The smoke tests always run. The plan signs in to Claude as the job, with no
stored key
([2026-12-27](2026-12-27-the-agent-signs-in-as-the-job.md)). Until the
repository variables name the sign-in rule the question is not asked.

**Why:** Brandon ruled that a security fix should not wait and that nobody
should have to approve one. Lists cover Traefik, the registry and k3s, but
Alpine has no list that names an image version, and a maker's advisory can
trail its release by days. Reading release notes is the part a rule cannot do.

**The test for unattended automation** (threat model): the agent has input an
outsider controls and nobody watching, so it has no credentials. It runs on
Anthropic's servers, with web search and fetch held to the maker's sites and
three vulnerability databases. The job's token, files and environment are out
of its reach. Its answer is one boolean about a patch the plan already
validated as a genuine upstream patch on the bundled minor. Fooled, it ships
that patch two days early, after the tests.

**Core components only.** For an image with one small publisher, no reader of
text can tell a hijacked release from a fix: whoever stole the login also
writes the release notes. Those keep their seven days. The root fix there is
to build those images ourselves from core parts.

**Rejected:** a coding agent in the job (it would sit beside the token and
could read the key), letting the agent choose the version, and trusting a yes
with no source on a site that counts.

**Do not undo:** do not give the agent a tool that runs in the job, a write
token, or a say in which version is taken. Do not add a component to
`SOURCES` that is not in `CORE`.

**Guard:** `tests/unit/scripts/security-fix-agent.test.ts`,
`tests/unit/lib/version-channel-plan.test.ts`.
