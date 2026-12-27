# 2026-12-27: A k8s deploy ships the manifests it applies

**Why:** every k8s deploy, warm ones included, downloaded Traefik's CRDs and
cert-manager's manifest from GitHub while it ran. GitHub answered 503 twice in
five minutes and both deploys failed. A deploy now depends on GitHub for
neither: the CLI carries both files (`src/lib/deploy/manifests/`).

**The trade:** the CRDs are the bundled Traefik tag's. When the version
channel moves Traefik to a newer patch, the cluster keeps the CRDs its CLI
shipped. The manifests the CLI applies were written for those CRDs, so nothing
it applies is pruned; a field that only a newer patch defines needs a newer
CLI.

**Do not undo:** do not put a URL back into a kustomization a deploy applies,
and do not wrap a download in retries instead. Bump a version, then run
`pnpm manifests:refresh` and read the diff: the cluster applies these files as
its administrator. `tests/unit/deploy/shipped-manifests.test.ts` holds both.
