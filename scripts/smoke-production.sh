#!/usr/bin/env bash
set -Eeuo pipefail
BASE_URL="${1:-${ISTAG_BASE_URL:-}}"
if [[ -z "$BASE_URL" ]]; then echo "Usage: $0 https://staging.example.com" >&2; exit 2; fi
node - "$BASE_URL" <<'NODE'
const url = new URL(process.argv[2]);
if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new Error("Base URL must be a clean HTTPS origin.");
NODE
check_endpoint() {
  local endpoint="$1" attempt=1 code=""
  while (( attempt <= 5 )); do
    code="$(curl --silent --show-error --output /tmp/istag-smoke-body --write-out '%{http_code}' --connect-timeout 5 --max-time 15 "${BASE_URL%/}$endpoint" || true)"
    if [[ "$code" == "200" ]]; then printf 'PASS %s returned HTTP 200\n' "$endpoint"; return 0; fi
    printf 'Attempt %s: %s returned HTTP %s\n' "$attempt" "$endpoint" "${code:-no response}" >&2
    sleep "$attempt"; ((attempt += 1))
  done
  cat /tmp/istag-smoke-body >&2 || true
  return 1
}
check_endpoint "/api/health"
check_endpoint "/api/ready"
echo "IS-TAG production smoke checks passed."
