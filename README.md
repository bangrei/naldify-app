# Naldify

TypeScript MVP for a Netlify-like platform: GitHub → Docker builds → static publish + Node functions.

**Stack:** pnpm workspaces · Hono API · Node workers · Next.js dashboard · Postgres 16 · Redis Streams

## Monorepo layout

| Path | Role |
|---|---|
| `apps/api` | Hono control plane (Phase 1): Postgres sites/deploys, webhooks, SSE log stub |
| `apps/worker` | Claims `build.jobs` stream messages; placeholder clone/build/upload |
| `apps/dashboard` | Next.js App Router: login placeholder, sites list |
| `packages/shared` | Shared types + `naldify.toml` schema helpers |
| `db/migrations` | SQL migrations |
| `docker-compose.yml` | Postgres 16 + Redis |
| `examples/naldify.toml` | Sample site config |

## Prerequisites

- Node.js 20+
- [pnpm](https://pnpm.io/) 10+
- Docker + Docker Compose (for Postgres/Redis)

## Local run

```bash
# 1) Install
pnpm install

# 2) Start Postgres + Redis
docker compose up -d

# 3) Apply migrations
cp .env.example .env   # optional; defaults match compose
pnpm migrate

# 4) Build shared types, then run services (separate terminals)
pnpm --filter @naldify/shared build
pnpm dev:api         # http://localhost:8787
pnpm dev:worker      # claims jobs from Redis Streams
pnpm dev:dashboard   # http://localhost:3000
```

Without GitHub App credentials the API runs in **stub mode**: webhook HMAC is skipped, Checks API / PR comments are logged instead of calling GitHub.

### Smoke checks

```bash
curl -s http://localhost:8787/health | jq
curl -s http://localhost:8787/v1/sites | jq

# Manual deploy (persisted + enqueued)
curl -s -X POST http://localhost:8787/v1/sites/11111111-1111-4111-8111-111111111111/deploys \
  -H 'content-type: application/json' \
  -d '{"commitSha":"abc1234","branch":"main"}' | jq

# Activate (atomic pointer switch)
# curl -s -X POST http://localhost:8787/v1/deploys/<deploy-id>/activate | jq

# SSE log stub
# curl -N http://localhost:8787/v1/deploys/<deploy-id>/logs

# Stub GitHub install callback
curl -s -X POST http://localhost:8787/github/app/callback \
  -H 'content-type: application/json' \
  -d '{"installation_id":12345678}' | jq

# Stub push webhook (no signature required in stub mode)
curl -s -X POST http://localhost:8787/webhooks/github \
  -H 'content-type: application/json' \
  -H 'x-github-event: push' \
  -d '{"ref":"refs/heads/main","after":"deadbeef","repository":{"full_name":"bangrei/naldify-demo"},"installation":{"id":12345678}}' | jq
```

## API surface (Phase 1)

```
GET    /health
GET    /ready
POST   /v1/sites
GET    /v1/sites
GET    /v1/sites/{id}
GET    /v1/sites/{id}/deploys
POST   /v1/sites/{id}/deploys          → persist + Redis Streams enqueue
GET    /v1/deploys/{id}
POST   /v1/deploys/{id}/activate       → atomic current pointer
GET    /v1/deploys/{id}/logs           → SSE log tail stub
POST   /webhooks/github                → push / pull_request / installation
GET    /github/app/install
GET|POST /github/app/callback
GET    /github/app/status
GET    /v1/github/installations
```

## GitHub App secrets

Documented in [`.env.example`](.env.example):

| Variable | Purpose |
|---|---|
| `GITHUB_APP_ID` | GitHub App ID |
| `GITHUB_APP_PRIVATE_KEY` | App PEM (use `\n` for newlines) |
| `GITHUB_WEBHOOK_SECRET` | HMAC for `X-Hub-Signature-256` |
| `GITHUB_APP_SLUG` | Used for install redirect URL |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | OAuth (dashboard login; reserved) |
| `GITHUB_STUB_MODE` | Force stub/live (`true`/`false`); defaults to stub when App ID+key missing |

**App permissions (live):** Contents read, Metadata, Pull requests write (comments), Checks write, Webhooks.

Webhook events: `push`, `pull_request`, `installation`, `installation_repositories`, `ping`.

## What’s stubbed / deferred

| Area | Status |
|---|---|
| Sites / deploys / build_jobs | **Persisted in Postgres** |
| Deploy enqueue | Redis Streams `build.jobs` |
| Deploy activate | Transactional pointer + `deploy_aliases` |
| SSE logs | In-memory buffer (not object storage) |
| GitHub Checks / PR comments | Live when credentials set; otherwise console stubs |
| Worker pipeline | Clone/build/upload still placeholders |
| Dashboard login | Placeholder (no OAuth session yet) |
| Cloudflare / R2 / Terraform | Not implemented |

## Migrations

SQL files in `db/migrations/` are applied in lexical order by `pnpm migrate`. Applied IDs are recorded in `schema_migrations`.
