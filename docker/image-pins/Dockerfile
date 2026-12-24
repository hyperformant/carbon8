# syntax=docker/dockerfile:1
# NEVER BUILT. This file exists so Dependabot can see the image pins that live
# in JavaScript constants, which no Dependabot ecosystem parses. Each FROM line
# is byte-identical to one constant; tests/unit/deploy/image-digest-census.test.ts
# fails when they differ, in either direction.
#
# When Dependabot bumps a line here, its PR goes red until the matching
# constant carries the same ref. Copy it across in that PR:
#
#   busybox    DIAG_BUSYBOX_IMAGE       src/lib/images.js
#   binfmt     BINFMT_IMAGE             src/lib/deploy/platform.js (operator hint)
#
# Not here, by design: every image we MIRROR into ghcr (MirroredImage entries
# in src/lib/images.js: the registry.k8s.io set, and since the cold-deploy-speed
# plan's Task 7 the core-path Docker Hub set, socat, registry and the DO CSI
# alpine included). Their refs point at our mirror and pin upstream's amd64
# child digest, which no Dependabot ecosystem can propose; they are re-pinned
# by hand, publish-images.yml fails a mirror leg whose upstream tag no longer
# resolves to the pin, and its weekly mirror-upstream-drift job lists newer
# upstream tags. Our own images (db, carbon-autoscaler, node-runtime) are
# tag-pinned by revision; see the census allowlist for why.
FROM busybox:1.38.0@sha256:850f8d5ddea5167d5818f023fbbf809d9dcffc9d3c844e597e26b27b401ab7d5 AS busybox
FROM tonistiigi/binfmt:qemu-v10.2.3@sha256:400a4873b838d1b89194d982c45e5fb3cda4593fbfd7e08a02e76b03b21166f0 AS binfmt
