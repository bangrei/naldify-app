# GitHub App setup (Naldify)

Live GitHub integration needs a GitHub App. Without secrets, the API stays in **stub mode**: webhooks still enqueue deploys, Checks/PR comments are logged locally.

## Create the App

1. GitHub → **Settings → Developer settings → GitHub Apps → New GitHub App**
2. **Webhook URL:** `{PUBLIC_BASE_URL}/webhooks/github` (must be HTTPS publicly reachable)
3. **Webhook secret:** generate a random string → `GITHUB_WEBHOOK_SECRET`
4. **Permissions:**
   - Repository → **Contents:** Read-only (clone)
   - Repository → **Metadata:** Read-only
   - Repository → **Pull requests:** Read & write (preview comments)
   - Repository → **Checks:** Read & write
5. **Subscribe to events:** `Push`, `Pull request`, `Installation`, `Installation repositories`
6. After create: note **App ID** → `GITHUB_APP_ID`, **App slug** → `GITHUB_APP_SLUG`
7. Generate a **private key** (PEM) → `GITHUB_APP_PRIVATE_KEY` (escape newlines as `\n` in `.env`)
8. **Setup URL / callback:** `{PUBLIC_BASE_URL}/github/app/callback` (optional but recommended)
9. For dashboard login, enable **Request user authorization (OAuth) during installation** or create a separate OAuth App → `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`

## Env checklist

| Variable | Required for live | Purpose |
|---|---|---|
| `GITHUB_APP_ID` | yes | App JWT issuer |
| `GITHUB_APP_PRIVATE_KEY` | yes | Sign installation tokens |
| `GITHUB_WEBHOOK_SECRET` | yes | HMAC verify `X-Hub-Signature-256` |
| `GITHUB_APP_SLUG` | for install redirect | `GET /github/app/install` → GitHub |
| `GITHUB_CLIENT_ID` / `SECRET` | dashboard OAuth | Ops login |
| `GITHUB_STUB_MODE` | optional | Force stub when credentials exist |

Never commit real PEM keys or webhook secrets. Use `.env` / a secret store only.

## Runtime flows

| Flow | Endpoint / trigger | Live behavior | Stub behavior |
|---|---|---|---|
| Install | `GET /github/app/install` → callback | Stores `installation_id` | `POST /github/app/callback` with fake id |
| Push (default branch) | `POST /webhooks/github` | Deploy + Checks queued→completed | Same enqueue; Checks logged |
| PR opened/synchronize | webhook | Preview deploy + **one** idempotent PR comment | Comment logged once per call |
| Worker clone | installation token API | Short-lived token from App | Unauthenticated / `GITHUB_TOKEN` |
| Status | `GET /github/app/status` | Shows liveCredentials | `stubMode: true` |

Invalid webhook signatures → **401** and no job when a secret is configured.

## Local without an App

Leave App env vars empty. Run dogfood / curl webhooks as in the README; stub mode accepts unsigned webhooks.
