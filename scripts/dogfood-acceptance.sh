#!/usr/bin/env bash
# Phase 5 local dogfood acceptance (API + worker + compose/MinIO).
# Prerequisites: docker compose up -d, migrate, shared/storage built,
#   WORKER_BUILD_MODE=stub pnpm dev:api & pnpm dev:worker
set -euo pipefail

API="${API_BASE_URL:-http://127.0.0.1:8787}"
SITE="${DOGFOOD_SITE_ID:-11111111-1111-4111-8111-111111111111}"
PASS=0
FAIL=0

ok() { echo "PASS  $*"; PASS=$((PASS + 1)); }
bad() { echo "FAIL  $*"; FAIL=$((FAIL + 1)); }
need() {
  local name="$1" cond="$2"
  if eval "$cond"; then ok "$name"; else bad "$name"; fi
}

echo "== health =="
HEALTH=$(curl -sf "$API/health")
need "health postgres+redis" "echo '$HEALTH' | grep -q '\"postgres\":\"ok\"'"

echo "== create deploy (API enqueue → worker stub → activate) =="
D1_JSON=$(curl -sf -X POST "$API/v1/sites/$SITE/deploys" \
  -H 'content-type: application/json' \
  -d '{"commitSha":"dogfood-a","branch":"main"}')
D1=$(echo "$D1_JSON" | python3 -c 'import sys,json; print(json.load(sys.stdin)["deploy"]["id"])')
for _ in $(seq 1 40); do
  ST=$(curl -sf "$API/v1/deploys/$D1" | python3 -c 'import sys,json; print(json.load(sys.stdin)["deploy"]["status"])')
  [[ "$ST" == "ready" || "$ST" == "failed" ]] && break
  sleep 0.5
done
need "deploy ready" "[[ '$ST' == 'ready' ]]"

ORIGIN=$(curl -si "$API/origin/by-slug/demo")
need "origin static 200" "echo '$ORIGIN' | head -1 | grep -q '200'"
need "origin deploy pointer" "echo '$ORIGIN' | grep -qi 'x-naldify-deploy-id: $D1'"

FN=$(curl -si "$API/origin/by-slug/demo/.naldify/functions/hello")
need "function hello 200" "echo '$FN' | head -1 | grep -q '200'"
need "function hello body" "echo '$FN' | grep -q 'hello from naldify'"
need "function no-store" "echo '$FN' | grep -qi 'cache-control: private, no-store'"

echo "== concurrent function invokes (race guard) =="
CONC_FAIL=0
for i in 1 2 3 4 5 6 7 8; do
  curl -sf "$API/origin/by-slug/demo/.naldify/functions/hello" -o "/tmp/naldify-fn-$i.json" &
done
wait
for i in 1 2 3 4 5 6 7 8; do
  if ! grep -q 'hello from naldify' "/tmp/naldify-fn-$i.json"; then
    CONC_FAIL=1
    cat "/tmp/naldify-fn-$i.json" || true
  fi
done
need "function concurrent stable" "[[ $CONC_FAIL -eq 0 ]]"

echo "== second deploy + rollback =="
sleep 1
D2_JSON=$(curl -sf -X POST "$API/v1/sites/$SITE/deploys" \
  -H 'content-type: application/json' \
  -d '{"commitSha":"dogfood-b","branch":"main"}')
D2=$(echo "$D2_JSON" | python3 -c 'import sys,json; print(json.load(sys.stdin)["deploy"]["id"])')
for _ in $(seq 1 40); do
  ST2=$(curl -sf "$API/v1/deploys/$D2" | python3 -c 'import sys,json; print(json.load(sys.stdin)["deploy"]["status"])')
  [[ "$ST2" == "ready" || "$ST2" == "failed" ]] && break
  sleep 0.5
done
need "second deploy ready" "[[ '$ST2' == 'ready' ]]"
CUR=$(curl -si "$API/origin/by-slug/demo" | tr -d '\r' | awk 'tolower($1)=="x-naldify-deploy-id:"{print $2}')
need "origin switched to D2" "[[ '$CUR' == '$D2' ]]"

ACT=$(curl -sf -X POST "$API/v1/deploys/$D1/activate")
need "activate previous" "echo '$ACT' | grep -q '\"activated\":true'"
CUR2=$(curl -si "$API/origin/by-slug/demo" | tr -d '\r' | awk 'tolower($1)=="x-naldify-deploy-id:"{print $2}')
need "rollback restores D1" "[[ '$CUR2' == '$D1' ]]"
FN_RB=$(curl -sf "$API/origin/by-slug/demo/.naldify/functions/hello")
need "rollback function bundle" "echo '$FN_RB' | grep -q 'hello from naldify'"

echo "== GitHub / Cloudflare status (stub without secrets) =="
GH_STATUS=$(curl -sf "$API/github/app/status")
need "github app status stub" "echo '$GH_STATUS' | grep -q '\"stubMode\":true'"
CF_PROBE=$(curl -sf "$API/cloudflare/probe")
need "cloudflare probe stub" "echo '$CF_PROBE' | grep -q '\"stub\":true'"

echo "== PR preview webhook (stub Checks + comment) =="
PR=$(curl -sf -X POST "$API/webhooks/github" \
  -H 'content-type: application/json' \
  -H 'x-github-event: pull_request' \
  -H 'x-github-delivery: dogfood-script-pr' \
  -d '{"action":"opened","number":77,"pull_request":{"number":77,"head":{"sha":"pr77","ref":"feat"}},"repository":{"full_name":"bangrei/naldify-demo"},"installation":{"id":999}}')
need "PR webhook handled" "echo '$PR' | grep -q '\"handled\":true'"
PR_ID=$(echo "$PR" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("deployId",""))')
need "PR deploy id" "[[ -n '$PR_ID' ]]"

PR2=$(curl -sf -X POST "$API/webhooks/github" \
  -H 'content-type: application/json' \
  -H 'x-github-event: pull_request' \
  -H 'x-github-delivery: dogfood-script-pr-sync' \
  -d '{"action":"synchronize","number":77,"pull_request":{"number":77,"head":{"sha":"pr77b","ref":"feat"}},"repository":{"full_name":"bangrei/naldify-demo"},"installation":{"id":999}}')
PR2_ID=$(echo "$PR2" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("deployId",""))')
need "PR synchronize new deploy" "[[ -n '$PR2_ID' && '$PR2_ID' != '$PR_ID' ]]"

echo "== push webhook =="
PUSH=$(curl -sf -X POST "$API/webhooks/github" \
  -H 'content-type: application/json' \
  -H 'x-github-event: push' \
  -H 'x-github-delivery: dogfood-script-push' \
  -d '{"ref":"refs/heads/main","after":"push99","deleted":false,"repository":{"full_name":"bangrei/naldify-demo"},"installation":{"id":999}}')
need "push webhook handled" "echo '$PUSH' | grep -q '\"handled\":true'"

echo "== custom domain HTTPS stub =="
DOM=$(curl -sf -X POST "$API/v1/sites/$SITE/domains" \
  -H 'content-type: application/json' \
  -d "{\"hostname\":\"dogfood-$(date +%s).example.test\"}")
need "domain attach stub" "echo '$DOM' | grep -q '\"stub\":true'"
HOST=$(echo "$DOM" | python3 -c 'import sys,json; print(json.load(sys.stdin)["domain"]["hostname"])')
DOM_ID=$(echo "$DOM" | python3 -c 'import sys,json; print(json.load(sys.stdin)["domain"]["id"])')
HOST_BODY=$(curl -sf "$API/origin/host/" -H "Host: $HOST")
need "custom host origin route" "echo '$HOST_BODY' | grep -q 'Naldify'"
REFRESH=$(curl -sf -X POST "$API/v1/domains/$DOM_ID/refresh")
need "domain refresh stub" "echo '$REFRESH' | grep -q '\"stub\":true'"

echo "== rate limit =="
RL_HIT=0
for i in $(seq 1 20); do
  CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/v1/sites/$SITE/deploys" \
    -H 'content-type: application/json' \
    -d "{\"commitSha\":\"rl-$i\",\"branch\":\"main\"}")
  if [[ "$CODE" == "429" ]]; then RL_HIT=1; break; fi
done
need "builds/min returns 429" "[[ $RL_HIT -eq 1 ]]"

echo "== observability baseline =="
METRICS=$(curl -sf "$API/v1/metrics")
need "metrics JSON" "echo '$METRICS' | grep -q 'buildSuccessRate'"
need "metrics queue depth" "echo '$METRICS' | grep -q '\"depth\"'"
need "metrics function counters" "echo '$METRICS' | grep -q 'function'"
PROM=$(curl -sf "$API/metrics")
need "prometheus /metrics" "echo '$PROM' | grep -q 'naldify_queue_depth'"

echo
echo "Summary: $PASS passed, $FAIL failed"
[[ "$FAIL" -eq 0 ]]
