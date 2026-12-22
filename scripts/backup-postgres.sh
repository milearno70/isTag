#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env.production}"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.production.yml}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
RETENTION_DAYS="14"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing environment file: $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-$RETENTION_DAYS}"
AGE_RECIPIENT="${BACKUP_AGE_RECIPIENT:-}"
RCLONE_REMOTE="${BACKUP_RCLONE_REMOTE:-}"

: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${POSTGRES_DB:?POSTGRES_DB is required}"

# Production backups must never silently fall back to plaintext or VPS-only storage.
if [[ -z "$AGE_RECIPIENT" || -z "$RCLONE_REMOTE" ]]; then
  echo "Refusing production backup: configure BACKUP_AGE_RECIPIENT and BACKUP_RCLONE_REMOTE." >&2
  exit 1
fi
command -v age >/dev/null 2>&1 || { echo "age is required for encrypted backups." >&2; exit 1; }
command -v rclone >/dev/null 2>&1 || { echo "rclone is required for off-host backups." >&2; exit 1; }

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
plain_file="$BACKUP_DIR/.istag-$timestamp.dump.tmp"
backup_file="$BACKUP_DIR/istag-$timestamp.dump"
if [[ -n "$AGE_RECIPIENT" ]]; then
  backup_file="$BACKUP_DIR/istag-$timestamp.dump.age"
  command -v age >/dev/null 2>&1 || {
    echo "age is required when BACKUP_AGE_RECIPIENT is configured." >&2
    exit 1
  }
fi
checksum_file="$backup_file.sha256"
trap 'rm -f "$plain_file"' EXIT

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner \
  > "$plain_file"

if [[ ! -s "$plain_file" ]]; then
  echo "Backup file is empty; refusing to mark it successful." >&2
  exit 1
fi

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T postgres \
  pg_restore --list < "$plain_file" > /dev/null

if [[ -n "$AGE_RECIPIENT" ]]; then
  age -r "$AGE_RECIPIENT" -o "$backup_file" "$plain_file"
  rm -f "$plain_file"
else
  mv "$plain_file" "$backup_file"
fi

if [[ ! -s "$backup_file" ]]; then
  echo "Final backup artifact is empty." >&2
  exit 1
fi

(
  cd "$BACKUP_DIR"
  sha256sum "$(basename "$backup_file")" > "$(basename "$checksum_file")"
)
chmod 600 "$backup_file" "$checksum_file"

if [[ -n "$RCLONE_REMOTE" ]]; then
  command -v rclone >/dev/null 2>&1 || {
    echo "rclone is required when BACKUP_RCLONE_REMOTE is configured." >&2
    exit 1
  }
  remote_dir="${RCLONE_REMOTE%/}"
  rclone copyto "$backup_file" "$remote_dir/$(basename "$backup_file")" --immutable
  rclone copyto "$checksum_file" "$remote_dir/$(basename "$checksum_file")" --immutable
  rclone check "$BACKUP_DIR" "$remote_dir" --one-way --include "$(basename "$backup_file")" --include "$(basename "$checksum_file")"
fi

find "$BACKUP_DIR" -type f \( -name 'istag-*.dump' -o -name 'istag-*.dump.age' \) -mtime +"$RETENTION_DAYS" -delete
find "$BACKUP_DIR" -type f -name 'istag-*.dump*.sha256' -mtime +"$RETENTION_DAYS" -delete

echo "Backup created and archive-validated: $backup_file"
if [[ -n "$AGE_RECIPIENT" ]]; then
  echo "Backup encrypted with age."
else
  echo "WARNING: BACKUP_AGE_RECIPIENT is unset; this backup is not encrypted." >&2
fi
if [[ -n "$RCLONE_REMOTE" ]]; then
  echo "Encrypted backup and checksum copied to: $RCLONE_REMOTE"
else
  echo "WARNING: BACKUP_RCLONE_REMOTE is unset; this backup remains on the VPS only." >&2
fi
