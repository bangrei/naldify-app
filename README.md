# Naldify

TypeScript MVP for a Netlify-like platform: GitHub → Docker builds → static publish + Node functions.

**Stack:** pnpm workspaces · Hono API · Node workers · Next.js dashboard · Postgres 16 · Redis Streams · MinIO (S3)

## Monorepo layout

| Path | Role |
|---|---|
| `apps/api` | Control plane + worker callbacks + MinIO origin serve |
| `apps/worker` | Claim jobs, clone/build (Docker or local stub), upload artifacts |
| `apps/dashboard` | Next.js App Router stubs |
| `packages/shared` | Shared types + `naldify.toml` schema |
| `packages/storage` | S3/MinIO artifact client + key layout |
| `db/migrations` | SQL migrations |
| `docker-compose.yml` | Postgres 16 + Redis + MinIO |

## Local run

```bash
pnpm install
docker compose up -d          # Postgres, Redis, MinIO (+ bucket init)
pnpm migrate
pnpm --filter @naldify/shared build
pnpm --filter @naldify/storage build
pnpm dev:api                  # :8787
pnpm dev:worker               # claims build.jobs
pnpm dev:dashboard            # :3000
```

### Build modes (`WORKER_BUILD_MODE`)

| Mode | Behavior |
|---|---|
| `auto` (default) | Docker when available; otherwise **local stub** |
| `docker` | Require Docker (`node:20-bookworm` with CPU/mem limits) |
| `stub` | Skip clone/Docker; generate a fixture `dist/` and upload |

When Docker is not available on the host, use `WORKER_BUILD_MODE=stub` (or leave `auto`). This is the supported local path without a Docker daemon.

### Smoke

```bash
# Create deploy → worker builds (stub) → activates production → origin serves HTML
curl -s -X POST http://localhost:8787/v1/sites/11111111-1111-4111-8111-111111111111/deploys \
  -H 'content-type: application/json' \
  -d '{"commitSha":"abc","branch":"main"}' | jq

# After worker finishes:
curl -s http://localhost:8787/origin/by-slug/demo | head
# Rollback / pointer switch:
# curl -s -X POST http://localhost:8787/v1/deploys/<prev-id>/activate | jq
```

## Artifact layout

```
s3://naldify-artifacts/sites/{siteId}/deploys/{deployId}/
  files/...          # immutable publish tree
  manifest.json
  logs.txt
```

Activate / rollback only updates DB pointers (`sites.current_deploy_id`, `deploy_aliases`, `deploys.is_current`) — blobs are never mutated. Last **N=10** ready production deploys are retained; older ones are GC'd (objects deleted, status `purged`).

## Worker → API

`POST /v1/internal/jobs/:id/status` with header `x-naldify-worker-secret` updates `build_jobs` + `deploys`, optionally activates production, and runs GC.

## GitHub App secrets

See `.env.example` (`GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_APP_SLUG`, OAuth client vars). Stub mode when credentials are missing.

## Phase status

| Area | Status |
|---|---|
| Sites/deploys/build_jobs | Postgres |
| Redis Streams queue | Yes |
| Worker build + MinIO upload | Yes (Docker or stub) |
| Atomic publish + GC + rollback | Yes |
| Origin serve from artifacts | Yes (`/origin/by-slug`, `/origin/by-deploy`) |
| Cloudflare / R2 prod / Terraform | Not yet |
