# Naldify

TypeScript MVP for a Netlify-like platform: GitHub → Docker builds → static publish + Node functions.

**Stack:** pnpm workspaces · Hono API · Node workers · Next.js dashboard · Postgres 16 · Redis Streams · MinIO (S3)

## Local run

```bash
cp .env.example .env   # never commit real secrets
pnpm install
docker compose up -d --build  # Postgres, Redis, MinIO (built from GitHub binaries)
pnpm migrate
pnpm --filter @naldify/shared build && pnpm --filter @naldify/storage build
pnpm dev:api && pnpm dev:worker && pnpm dev:dashboard
```

MinIO images are built from `docker/minio` + `docker/mc` (Docker Hub `minio/*` images are no longer public). Without a Docker daemon for **builds**: `WORKER_BUILD_MODE=stub`. Without GitHub App / Cloudflare tokens: integrations run in **stub mode**; MinIO origin still works.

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
curl -s http://localhost:8787/github/app/status | jq
curl -s http://localhost:8787/cloudflare/status | jq
curl -s http://localhost:8787/cloudflare/probe | jq
```

## Secrets & stub modes

Copy [`.env.example`](.env.example). **Do not commit** PEM keys, webhook secrets, Cloudflare tokens, or OAuth client secrets.

| Area | Live when set | Stub when empty / forced |
|---|---|---|
| GitHub App | `GITHUB_APP_ID` + `GITHUB_APP_PRIVATE_KEY` (+ webhook secret, slug) | Checks/comments logged; unsigned webhooks allowed |
| Cloudflare | `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ZONE_ID` | Custom hostnames + purge logged only |
| Dashboard OAuth | `GITHUB_CLIENT_ID` + `GITHUB_CLIENT_SECRET` | Dev stub login |
| Worker clone | App installation token (via API) or `GITHUB_TOKEN` | Public clone / stub build |

Force stub with `GITHUB_STUB_MODE=true` or `CLOUDFLARE_STUB_MODE=true` even if credentials exist.

Setup guides: [`docs/github-app-setup.md`](docs/github-app-setup.md) · [`docs/cloudflare-setup.md`](docs/cloudflare-setup.md)

## GitHub App

| Route | Purpose |
|---|---|
| `GET /github/app/status` | Live vs stub + required env |
| `GET /github/app/install` | Redirect to GitHub install (needs `GITHUB_APP_SLUG`) |
| `GET\|POST /github/app/callback` | Store `installation_id` |
| `POST /webhooks/github` | `push` / `pull_request` / `installation` (HMAC when secret set) |
| `POST /v1/internal/github/installation-token` | Worker mint short-lived clone token |

On push/PR: enqueue deploy + Checks `queued`. On build terminal: Checks `completed` + conclusion. PR preview comments are **idempotent** (one comment updated on `synchronize` via `<!-- naldify-preview -->` marker).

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

Custom domains: `POST /v1/sites/:id/domains` → Cloudflare custom hostname when live → CNAME to `CDN_CNAME_TARGET` → `POST /v1/domains/:id/refresh` until active. Live Host routing requires `active`; stub allows `pending`.

```bash
pnpm cloudflare:dry-run
```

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
| Control plane + GitHub App (live or stub) | Yes |
| Worker + MinIO publish + GC | Yes |
| Cloudflare custom hostnames / purge (live or stub) | Yes |
| Default `*.naldify.app` URLs | Yes |
| Node functions route | Yes (local child or Docker) |
| Dashboard (login, sites, deploy, logs, domains) | Yes (OAuth or stub) |
| Observability baseline + dogfood script | Yes |
| Production Terraform | Not yet |
