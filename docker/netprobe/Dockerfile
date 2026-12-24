# The `carbon8 diagnose <env> egress` probe pod: Alpine plus exactly the tools
# its battery runs (dig, curl, ip, ping -M do), in place of the netshoot
# toolbox, whose hundreds of packages the battery never touched. Baked, not
# installed at pod start: the battery runs when egress is broken.
# Built by .github/workflows/publish-images.yml at DIAG_NETPROBE_IMAGE's tag
# (src/lib/images.js), which moves with any change here.
FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
RUN apk upgrade --no-cache && apk add --no-cache bind-tools curl iproute2 iputils-ping

# OCI metadata, see docker/postgres-walg/Dockerfile for the rationale.
# Guarded by tests/unit/deploy/oci-image-metadata.test.ts.
LABEL org.opencontainers.image.title="netprobe" \
      org.opencontainers.image.description="A small Alpine image with dig, curl, iproute2 and ping, the pod carbon8 diagnose runs to tell broken cluster DNS from broken pod egress or a path MTU problem. Started by hand against a cluster under diagnosis, never on a deploy path." \
      org.opencontainers.image.source="https://github.com/hyperformant/carbon8"
