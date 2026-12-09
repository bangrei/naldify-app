# Naldify

TypeScript MVP for a Netlify-like platform: GitHub → Docker builds → static publish + Node functions.

**Stack:** pnpm workspaces · Hono API · Node workers · Next.js dashboard · Postgres 16 · Redis Streams · MinIO (S3)

## Local run

```bash
pnpm install
docker compose up -d --build  # Postgres, Redis, MinIO (built from GitHub binaries)
pnpm migrate
pnpm --filter @naldify/shared build && pnpm --filter @naldify/storage build
pnpm dev:api && pnpm dev:worker && pnpm dev:dashboard
```

## Cloud infra (Phase 0)

OpenTofu/Terraform scaffold lives in [`infra/`](./infra/). Default providers: **AWS** (VPC, RDS Postgres 16, ElastiCache Redis, ECS sketches) + **Cloudflare** (R2 artifacts, zone/API token vars). Live `apply` is optional; see [`infra/README.md`](./infra/README.md). No secrets are committed.

MinIO images are built from `docker/minio` + `docker/mc` (Docker Hub `minio/*` images are no longer public). Without a Docker daemon for **builds**: `WORKER_BUILD_MODE=stub`. Without Cloudflare tokens: CDN/TLS runs in **stub mode**; MinIO origin still works.

### Dashboard (Phase 4)

Open http://localhost:3000 → **Login**.

- **Stub/dev:** if `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` are unset, use **Continue as ops (dev stub)**.
- **Live OAuth:** set those env vars (+ `DASHBOARD_SESSION_SECRET`, `NEXT_PUBLIC_APP_URL`) and use **Continue with GitHub**.

Protected routes under `/sites` require a session cookie. Mutating calls go through `/api/proxy/*` (401 when logged out).

Screens: site list, create/connect site, trigger deploy, SSE live logs, rollback/activate, custom domain attach.

### Smoke

```bash
curl -s -X POST http://localhost:8787/v1/sites/11111111-1111-4111-8111-111111111111/deploys \
  -H 'content-type: application/json' -d '{"commitSha":"abc","branch":"main"}' | jq

# After worker finishes:
curl -s http://localhost:8787/origin/by-slug/demo | head
curl -s http://localhost:8787/origin/by-slug/demo/.naldify/functions/hello
curl -s http://localhost:8787/cloudflare/status | jq
```

## Default URLs

| Kind | Pattern |
|---|---|
| Production | `https://{slug}.naldify.app` |
| Deploy preview | `https://{deployId}--{slug}.naldify.app` |

Configurable via `NALDIFY_APEX_DOMAIN`, `DEPLOY_URL_TEMPLATE` (`{id}`, `{slug}`).

## CDN / Cloudflare

| Variable | Purpose |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Zone + SSL + Cache Purge |
| `CLOUDFLARE_ZONE_ID` | Zone for custom hostnames / purge |
| `CLOUDFLARE_ACCOUNT_ID` | Account (reserved) |
| `CLOUDFLARE_STUB_MODE` | Force stub when credentials present |

On activate: purge surrogate tags `site:{id}` and `deploy:{id}`. Static responses set `Surrogate-Key` + aggressive `Cache-Control`; function responses use `private, no-store`.

Custom domains: `POST /v1/sites/:id/domains` with `{ "hostname": "www.example.com" }` — creates Cloudflare custom hostname when live, otherwise records pending + CNAME instructions (`CDN_CNAME_TARGET`).

## Functions

- Packaged at build time under `sites/.../deploys/{id}/functions/{name}.js`
- Invoked at `/.naldify/functions/{name}` on origin routes
- Contract: `export default async function(req) { return { statusCode, headers, body } }` or a Fetch `Response`
- Default runtime: Node child process with wall-clock timeout + per-site concurrency cap
- Optional: `FUNCTIONS_USE_DOCKER=true` for cgroup-limited `node:20` containers

## Artifact layout

```
sites/{siteId}/deploys/{deployId}/
  files/...
  functions/...
  manifest.json
  logs.txt
```

## Observability (Phase 5)

- `GET /v1/metrics` — JSON baseline: deploy latency, queue depth, build success rate, function errors, custom-hostname / purge counters, abuse caps
- `GET /metrics` — Prometheus text exposition of the same gauges/counters
- CDN hit ratio is `null` locally (needs Cloudflare analytics)

## Dogfood acceptance

```bash
chmod +x scripts/dogfood-acceptance.sh
# with API + worker running:
./scripts/dogfood-acceptance.sh
```

## Phase status

| Area | Status |
|---|---|
| Control plane + GitHub stubs | Yes |
| Worker + MinIO publish + GC | Yes |
| Cloudflare custom hostnames / purge | Stub or live |
| Default `*.naldify.app` URLs | Yes |
| Node functions route | Yes (local child or Docker) |
| Dashboard (login, sites, deploy, logs, domains) | Yes (OAuth or stub) |
| Observability baseline + dogfood script | Yes |
| Production OpenTofu/Terraform (Phase 0) | Scaffold in [`infra/`](./infra/) (AWS + Cloudflare; apply optional) |
