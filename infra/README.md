# Naldify infra (Phase 0) — OpenTofu / Terraform

Single-region MVP scaffold for `foundation-iac`. **Does not require a live apply** to develop the TypeScript app — use repo-root `docker compose` for local Postgres/Redis/MinIO.

## Provider choice

**Default: AWS + Cloudflare**

| Concern | Provider | Notes |
|---|---|---|
| VPC, public ALB, private subnets, NAT egress | **AWS** | Matches plan “one VPC” |
| Managed Postgres 16 | **AWS RDS** | Private subnets |
| Redis (Streams queue) | **AWS ElastiCache** | Private subnets |
| Deploy artifacts / build logs | **Cloudflare R2** (default) or **AWS S3** | R2 preferred because CDN is Cloudflare |
| CDN / TLS / custom hostnames / purge | **Cloudflare** | Zone ID + API token via env |
| Control plane (2×), workers (2–4×), functions (1–2×) | **AWS ECS Fargate** sketches | Placeholder images; workers need Docker strategy beyond Fargate |

Alternative considered: Cloudflare + Fly.io (simpler containers, weaker VPC story). Swap later if desired; modules are isolated under `modules/`.

## Layout

```
infra/
  main.tf / variables.tf / outputs.tf / providers.tf / versions.tf
  terraform.tfvars.example
  modules/
    networking/              # VPC, subnets, NAT, security groups
    postgres/                # RDS Postgres 16
    redis/                   # ElastiCache Redis 7
    object-storage/          # R2 or S3 bucket
    cloudflare/              # Zone lookup + token env docs
    compute-control-plane/   # ALB + ECS API tasks
    compute-workers/         # ECS build workers (+ Docker caveat)
    compute-functions/       # Internal NLB + ECS function runtime
```

## Secrets (never commit)

| Secret | How to supply |
|---|---|
| AWS credentials | `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / profile / OIDC |
| Cloudflare API token | `CLOUDFLARE_API_TOKEN` (Zone + SSL + Cache Purge) |
| Postgres password | `TF_VAR_postgres_password` or omit → random in state |
| R2 access keys | Create in CF dashboard; inject as app `S3_*` at runtime |
| GitHub App PEM, webhook secret, OAuth | App secret store / ECS secrets — **not** in HCL |

`terraform.tfvars`, `*.auto.tfvars`, `*.pem`, and state files are gitignored.

## Prerequisites

- [OpenTofu](https://opentofu.org/) ≥ 1.6 **or** Terraform ≥ 1.6 (`tofu` / `terraform`)
- AWS account + credentials with rights to create VPC/RDS/ElastiCache/ECS/IAM
- Cloudflare account with an existing zone for `naldify.app` (or your apex)
- For R2: account ID + permission to create buckets

## How to apply (optional)

```bash
cd infra

# 1) Local config (gitignored)
cp terraform.tfvars.example terraform.tfvars
# edit account/zone IDs; leave passwords out of the file when possible

export AWS_REGION=us-east-1
export CLOUDFLARE_API_TOKEN=...          # never commit
export CLOUDFLARE_ACCOUNT_ID=...         # optional if set in tfvars
# export TF_VAR_postgres_password=...    # or let random_password create one

# 2) Init providers (downloads AWS + Cloudflare + random)
tofu init     # or: terraform init

# 3) Review plan — safe, no cloud changes
tofu plan -out=mvp.tfplan

# 4) Apply only when you intentionally want live resources
tofu apply mvp.tfplan
```

Validate syntax without credentials (providers still download):

```bash
tofu init -backend=false
tofu validate
```

Destroy when done dogfooding:

```bash
tofu destroy
```

## After apply — wire the TypeScript app

Map outputs into the control plane / worker env (see root `.env.example`):

```bash
tofu output -json > /tmp/naldify-infra.json   # keep private
# DATABASE_URL from sensitive postgres output / Secrets Manager
# REDIS_URL, S3_*, CLOUDFLARE_ZONE_ID, CLOUDFLARE_ACCOUNT_ID from outputs
```

`tofu output app_env_mapping` lists the intended key mapping.

## Acceptance checklist (from plan)

- [ ] `tofu apply` brings up VPC, Postgres, Redis, empty R2/S3 bucket (and optional ECS sketches)
- [ ] Workers have egress via NAT for git/npm (when `enable_nat_gateway = true`)
- [ ] Cloudflare token can create custom hostname + purge by tag in a dry-run script (token + `zone_id` from outputs; app already stubs CDN when unset)

## Notes / caveats

1. **Fargate workers cannot run Docker-in-Docker.** The worker module is a shape placeholder; for real Docker builds use EC2/ASG or a remote builder, or `WORKER_BUILD_MODE=stub` locally.
2. **Placeholder container images** run `node --version` until CI publishes real API/worker/function images.
3. **ALB listener is HTTP-only** in the scaffold — add ACM certificates before production.
4. **Local development** continues to use `docker compose` at the repo root; this stack is for cloud MVP.
