#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env.production}"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.production.yml}"
BACKUP_FILE="${1:-}"
RESTORE_TEMP=""

cleanup() {
  if [[ -n "$RESTORE_TEMP" ]]; then rm -f "$RESTORE_TEMP"; fi
}
trap cleanup EXIT

if [[ "${CONFIRM_RESTORE:-}" != "I_UNDERSTAND_THIS_OVERWRITES_DATABASE" ]]; then
  echo "Restore is destructive. Set CONFIRM_RESTORE=I_UNDERSTAND_THIS_OVERWRITES_DATABASE." >&2
  exit 2
fi
if [[ -z "$BACKUP_FILE" || ! -f "$BACKUP_FILE" ]]; then
  echo "Usage: CONFIRM_RESTORE=I_UNDERSTAND_THIS_OVERWRITES_DATABASE $0 /path/to/backup.dump[.age]" >&2
  exit 2
fi
if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing environment file: $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${POSTGRES_DB:?POSTGRES_DB is required}"

if [[ -f "$BACKUP_FILE.sha256" ]]; then
  (cd "$(dirname "$BACKUP_FILE")" && sha256sum --check "$(basename "$BACKUP_FILE").sha256")
else
  echo "No checksum file found; refusing restore." >&2
  exit 1
fi

RESTORE_SOURCE="$BACKUP_FILE"
if [[ "$BACKUP_FILE" == *.age ]]; then
  : "${BACKUP_AGE_IDENTITY_FILE:?BACKUP_AGE_IDENTITY_FILE is required to decrypt this backup}"
  command -v age >/dev/null 2>&1 || {
    echo "age is required to decrypt this backup." >&2
    exit 1
  }
  if [[ ! -r "$BACKUP_AGE_IDENTITY_FILE" ]]; then
    echo "Cannot read BACKUP_AGE_IDENTITY_FILE." >&2
    exit 1
  fi
  RESTORE_TEMP="$(mktemp)"
  age -d -i "$BACKUP_AGE_IDENTITY_FILE" -o "$RESTORE_TEMP" "$BACKUP_FILE"
  RESTORE_SOURCE="$RESTORE_TEMP"
fi

if [[ ! -s "$RESTORE_SOURCE" ]]; then
  echo "Decrypted backup is empty." >&2
  exit 1
fi

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T postgres \
  pg_restore --list < "$RESTORE_SOURCE" > /dev/null

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" stop app

if ! docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T postgres \
  pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --single-transaction \
  -U "$POSTGRES_USER" -d "$POSTGRES_DB" < "$RESTORE_SOURCE"; then
  echo "Restore failed. Keep the app stopped and inspect PostgreSQL before restarting." >&2
  exit 1
fi

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" start app
echo "Restore completed. Run application smoke tests before reopening traffic."
