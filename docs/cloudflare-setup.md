# Cloudflare setup (Naldify)

Custom hostnames, managed TLS, and cache purge on publish. Without tokens, **stub mode** records domains locally and logs purges; MinIO/origin still serves content.

## Token

Create an API token (User API Tokens) with at least:

- **Zone → Zone → Read** (probe / zone lookup)
- **Zone → SSL and Certificates → Edit** (custom hostnames + DV TLS)
- **Zone → Cache Purge → Purge** (surrogate-key / tag purge)

Set:

| Variable | Required for live | Purpose |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | yes | API auth |
| `CLOUDFLARE_ZONE_ID` | yes | Zone for custom hostnames + purge |
| `CLOUDFLARE_ACCOUNT_ID` | reserved | Account-scoped APIs later |
| `CDN_CNAME_TARGET` | recommended | What customers CNAME to (e.g. `cdn.naldify.app`) |
| `CLOUDFLARE_STUB_MODE` | optional | Force stub when credentials exist |

## Customer DNS

1. `POST /v1/sites/:id/domains` with `{ "hostname": "www.example.com" }`
2. Create **CNAME** `www.example.com` → `CDN_CNAME_TARGET`
3. Poll `POST /v1/domains/:id/refresh` until `status=active` and `sslStatus=active`
4. Live origin routing (`/origin/host`) requires **active** domains; stub allows pending

## Purge on publish

On production activate / rollback, the API calls Cache Purge with tags:

- `site:{siteId}`
- `deploy:{deployId}`

Static origin responses set `Surrogate-Key: site:… deploy:…`. Function responses use `cache-control: private, no-store`.

## Probe

```bash
# Without tokens → stub ok
curl -s http://localhost:8787/cloudflare/probe | jq

# With tokens → zone read must succeed
pnpm exec tsx scripts/cloudflare-dry-run.ts
```
