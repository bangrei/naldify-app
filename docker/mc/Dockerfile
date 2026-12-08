# MinIO client (mc) from GitHub release — Docker Hub minio/mc is unavailable.
FROM debian:bookworm-slim

ARG MC_RELEASE=RELEASE.2025-08-13T08-35-41Z
ARG TARGETARCH=amd64

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl \
  && rm -rf /var/lib/apt/lists/* \
  && curl -fsSL -o /usr/bin/mc \
    "https://github.com/minio/mc/releases/download/${MC_RELEASE}/mc.linux-${TARGETARCH}.${MC_RELEASE}" \
  && chmod +x /usr/bin/mc

ENTRYPOINT ["/usr/bin/mc"]
