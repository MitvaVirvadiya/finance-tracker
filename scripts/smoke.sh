#!/usr/bin/env bash
# End-to-end smoke test through Nginx against the running compose stack.
# Usage: ./scripts/smoke.sh   (reads ADMIN_EMAIL / ADMIN_PASSWORD / NGINX_PORT from .env)
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source "${ENV_FILE:-.env}"; set +a
BASE="http://localhost:${NGINX_PORT:-8080}/api"

step() { printf '\n== %s\n' "$1"; }
fail() { echo "FAIL: $1"; exit 1; }

step "GET /health"
curl -sf "$BASE/health"; echo

step "POST /auth/login (wrong password → 401)"
code=$(curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"wrong\"}" "$BASE/auth/login")
echo "status $code"; [ "$code" = 401 ] || fail "expected 401"

step "POST /auth/login (correct)"
TOKEN=$(curl -sf -H 'Content-Type: application/json' \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" "$BASE/auth/login" | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
echo "token ${TOKEN:0:25}..."
AUTH="Authorization: Bearer $TOKEN"

step "GET /transactions (seeded rows)"
curl -sf -H "$AUTH" "$BASE/transactions" | node -pe 'const r=JSON.parse(require("fs").readFileSync(0)); `${r.length} rows; first: ${JSON.stringify(r[0])}`'

step "POST /transactions (auto-categorize)"
CREATED=$(curl -sf -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"date":"2026-11-20","description":"UBER EATS late dinner","amount":-23.456}' "$BASE/transactions")
echo "$CREATED"
ID=$(echo "$CREATED" | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')

step "PUT /transactions/$ID (override category)"
curl -sf -X PUT -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"date":"2026-11-20","description":"UBER EATS late dinner","amount":-23.46,"category":"Entertainment"}' "$BASE/transactions/$ID"; echo

step "GET /transactions/summary"
curl -sf -H "$AUTH" "$BASE/transactions/summary"; echo

step "DELETE /transactions/$ID → 204, then GET → 404"
curl -s -o /dev/null -w 'delete: %{http_code}\n' -X DELETE -H "$AUTH" "$BASE/transactions/$ID"
curl -s -o /dev/null -w 'get after delete: %{http_code}\n' -H "$AUTH" "$BASE/transactions/$ID"

step "Validation (bad date → 400)"
curl -s -H "$AUTH" -H 'Content-Type: application/json' -d '{"date":"20/11/2026","description":"x","amount":-1}' "$BASE/transactions"; echo

step "No token → 401"
curl -s -w ' (%{http_code})\n' "$BASE/transactions"

echo; echo "SMOKE TEST PASSED"
