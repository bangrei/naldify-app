# Naldify

TypeScript MVP scaffold for a Netlify-like platform: GitHub → Docker builds → static publish + Node functions.

**Stack:** pnpm workspaces · Hono API · Node workers · Next.js dashboard · Postgres 16 · Redis Streams

This repo is an early control-plane scaffold. There is **no** real GitHub App, Cloudflare, R2, or production Terraform yet.

## Monorepo layout

| Path | Role |
|---|---|
| `apps/api` | Hono control-plane: health, sites/deploys stubs, Redis Streams enqueue |
| `apps/worker` | Claims `build.jobs` stream messages; placeholder clone/build/upload |
| `apps/dashboard` | Next.js App Router: login placeholder, sites list stub |
| `packages/shared` | `Site` / `Deploy` / `BuildJob` types + `naldify.toml` schema helpers |
| `db/migrations` | SQL migrations (accounts, sites, deploys, domains, build_jobs, deploy_aliases) |
| `docker-compose.yml` | Postgres 16 + Redis for local deps |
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

### Smoke checks

```bash
# Liveness + dependency status (postgres/redis)
curl -s http://localhost:8787/health | jq

# Readiness (503 if DB/Redis down)
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8787/ready

# Stub sites list
curl -s http://localhost:8787/v1/sites | jq

# Create a deploy + enqueue a build job (needs Redis)
curl -s -X POST http://localhost:8787/v1/sites/11111111-1111-4111-8111-111111111111/deploys \
  -H 'content-type: application/json' \
  -d '{"commitSha":"abc1234","branch":"main"}' | jq
```

## What’s stubbed

| Area | Status |
|---|---|
| API health / ready | **Works** against compose Postgres + Redis |
| Sites / deploys CRUD | **In-memory stubs** (not persisted to Postgres yet) |
| Deploy enqueue | Writes to Redis Streams `build.jobs` when Redis is up |
| Worker pipeline | Claims + ACKs jobs; clone/build/upload are **console placeholders** |
| Dashboard login | Placeholder button (no GitHub OAuth) |
| Dashboard sites | Fetches stub list from API |
| GitHub App / webhooks | Not implemented |
| Cloudflare / TLS / CDN | Not implemented |
| R2/S3 artifact store | Not implemented |
| Production Terraform/OpenTofu | Not implemented |

## Environment

See [`.env.example`](.env.example). Defaults assume compose on localhost:

- `DATABASE_URL=postgres://naldify:naldify@localhost:5432/naldify`
- `REDIS_URL=redis://localhost:6379`
- `API_PORT=8787`
- `NEXT_PUBLIC_API_URL=http://localhost:8787`

## Migrations

SQL files in `db/migrations/` are applied in lexical order by `pnpm migrate` (`scripts/migrate.ts`). Applied IDs are recorded in `schema_migrations`.
