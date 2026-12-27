# 2026-12-26: A server updates itself from a signed list

A Docker Compose server moves its own Traefik to the newest patch the version
channel lists, with no deploy. A timer runs
`/usr/local/lib/carbon8/self-update.sh` every six hours. It reads `servers.txt`
from the channel branch, checks its signature, takes the patch, asks the app
for `/api/health` through Traefik, and goes back to the image it ran when the
app does not answer. Until the CLI ships a public key in
`src/lib/channel-keys.pem`, no deploy installs it and the job signs nothing.

**Why:** Brandon ruled that a security fix should reach servers with nobody in
the loop. The channel already got a patch to the next deploy within hours, but
a server nobody deploys to kept its old Traefik for as long as that lasted.

**What a server takes.** Only a line that is `ghcr.io/hyperformant/<name>` with
a numeric version and a full digest, in the same repository as the image it
runs, on the same major.minor, at a higher version. A new minor, a lower
version and an image the project set itself are never taken. The check lives
in the updater, on the server, so no list can make it take a minor or another
repository.

**The test for unattended automation** (threat model): the updater is root on
a server with nobody watching, so the input must not be an outsider's.

- `servers.txt` is signed with an Ed25519 key. The server checks with
  `openssl`, which every Ubuntu server has (ca-certificates depends on it), so
  nothing is installed to verify.
- The private keys are secrets of the `channel` environment, which only runs
  on main can read. The one job that reads them (`sign`) installs no package
  and runs no action but checkout: `scripts/server-list.mjs` uses Node's own
  modules. The jobs that run `pnpm install` never see a key.
- The lists on the channel branch are what the job signs from, so a line
  written there by hand would be signed. So it signs only a line the registry
  serves now: the tag must give that digest. Any other line is left out and
  named in the job log. Writing the registry takes a different credential
  than writing the branch. This also drops the older digest of a tag its maker
  built again (socat 1.8.1.3 had two on the day this was built), so a server
  takes the build the tag gives.
- A replayed old list cannot lower a version, since the updater only goes up.

**Health and going back.** The updater changes nothing unless the app answers
200 first. It starts the new image with the old one still named in `.env`,
waits for the container to stay up and the app to answer, twice, and only then
writes `.env`. Otherwise it starts the old image again and remembers the
version, so it does not try it every six hours. A deploy clears that memory.

**Beside a deploy.** The updater holds a lock for its whole run. A deploy
waits for it, up to five minutes, before it writes the project directory and
before it starts the stack (`SELF_UPDATE_WAIT`), and the updater does not
start while `reconcile.sh` runs. Before it writes `.env` it reads the value
again: if a deploy changed it meanwhile, the deploy's choice stands.

**Before it is listed.** The channel's smoke job runs the same updater against
the Traefik about to be published (`tests/integration/docker/self-update.test.ts`),
so a patch is listed only after a server has started it and answered.

**Replacing a key.** The list carries one `sig` line a key, and a server takes
a list any of its keys signed. `scripts/channel-signing-key.sh` puts a second
key in the free secret, the job signs with both once the new public half is on
main, and the old one is deleted when every environment has been deployed by a
release that ships the new one (`gh secret delete <name> --env channel`, and
remove its block from `channel-keys.pem`). A server deployed before the new
key shipped stops updating itself at that point, until its next deploy.

**Off switch:** `CARBON8_SELF_UPDATE=off` in the project's `.env`.

**Known limits.**

- Whoever holds a private key can sign a list that names any image already in
  the same repository under a higher patch number, an old build included, and
  a server that took it would see every real patch as lower. A server trusts
  the keys it was deployed with until its next deploy; there is no way to
  withdraw one from afar.
- The list has no expiry. Someone who can write the channel branch can hold
  servers on an old signed list. They cannot make a server run anything new.
  A later updater can read an `expires` line; today's ignores lines it does
  not know.
- docker-socket-proxy is not updated. Only the app's Infrastructure page reads
  it, so `/api/health` answers whatever it does, and a patch that broke it or
  ignored its rules file would never be rolled back.

**Rejected:** Sigstore keyless signing (no key to keep, but every server would
need cosign and a network call to verify); an unsigned list (anyone who can
write the channel branch could relabel an old digest as a new patch); signing
whatever the branch holds without asking the registry (the same hole,
signed); signing in the publish job (it runs `pnpm install`, so a bad package
could read the key); a limit on how far a patch number may jump (Traefik has
gone from .1 to .23 on one minor, and a relabel fits under any limit); a
fixed weekly window (a security fix would wait for it).

**Not built yet:** Kubernetes (the cluster's Traefik moves only on a deploy),
the compose-ha replication gateway, a line in `carbon8 status`, and the
database and Node images, which are not on the channel.

**Do not undo:** do not let the updater take a minor, an image outside the
repository it runs, or a list no shipped key signed. Do not write `.env`
before the health check passes. Do not give the `sign` job an install step, an
action other than checkout, or a run off main. Do not add an image to the
updater without a check that fails when that image is broken.

**Guard:** `tests/unit/self-update/`, `tests/unit/scripts/server-list.test.ts`,
`tests/unit/lib/version-channel-workflow.test.ts`,
`tests/integration/docker/self-update.test.ts`.
