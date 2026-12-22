#!/usr/bin/env bash
set -Eeuo pipefail

: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGUSER:?PGUSER is required}"
: "${PGDATABASE:?PGDATABASE is required}"

target_db="${BACKUP_VERIFY_TARGET_DB:-istag_restore_${GITHUB_RUN_ID:-local}_${RANDOM}}"
if [[ "$target_db" == "$PGDATABASE" || ! "$target_db" =~ ^istag_restore_[A-Za-z0-9_]+$ ]]; then
  echo "BACKUP_VERIFY_TARGET_DB must be a separate database named istag_restore_*." >&2
  exit 2
fi

for command_name in pg_dump pg_restore createdb dropdb psql age age-keygen sha256sum; do
  command -v "$command_name" >/dev/null 2>&1 || {
    echo "Required command not found: $command_name" >&2
    exit 1
  }
done

if [[ -n "${PG_CLIENT_DOCKER_CONTAINER:-}" ]]; then
  pg_dump() {
    docker exec -i -e PGHOST=localhost -e PGPORT="$PGPORT" -e PGUSER="$PGUSER" -e PGPASSWORD="${PGPASSWORD:-}" "$PG_CLIENT_DOCKER_CONTAINER" pg_dump "$@"
  }
  pg_restore() {
    docker exec -i -e PGHOST=localhost -e PGPORT="$PGPORT" -e PGUSER="$PGUSER" -e PGPASSWORD="${PGPASSWORD:-}" "$PG_CLIENT_DOCKER_CONTAINER" pg_restore "$@"
  }
  createdb() {
    docker exec -i -e PGHOST=localhost -e PGPORT="$PGPORT" -e PGUSER="$PGUSER" -e PGPASSWORD="${PGPASSWORD:-}" "$PG_CLIENT_DOCKER_CONTAINER" createdb "$@"
  }
  dropdb() {
    docker exec -i -e PGHOST=localhost -e PGPORT="$PGPORT" -e PGUSER="$PGUSER" -e PGPASSWORD="${PGPASSWORD:-}" "$PG_CLIENT_DOCKER_CONTAINER" dropdb "$@"
  }
  psql() {
    docker exec -i -e PGHOST=localhost -e PGPORT="$PGPORT" -e PGUSER="$PGUSER" -e PGPASSWORD="${PGPASSWORD:-}" "$PG_CLIENT_DOCKER_CONTAINER" psql "$@"
  }
else
  pg_dump() { command pg_dump "$@"; }
  pg_restore() { command pg_restore "$@"; }
  createdb() { command createdb "$@"; }
  dropdb() { command dropdb "$@"; }
  psql() { command psql "$@"; }
fi

work_dir="$(mktemp -d)"
chmod 700 "$work_dir"
identity_file="$work_dir/age-identity.txt"
target_created=0

cleanup() {
  if [[ "$target_created" == "1" ]]; then
    dropdb --if-exists --force -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" "$target_db" >/dev/null 2>&1 || true
  fi
  rm -rf "$work_dir"
}
trap cleanup EXIT

age-keygen -o "$identity_file" >/dev/null
chmod 600 "$identity_file"
recipient="$(age-keygen -y "$identity_file")"

pg_dump -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" \
  --format=custom --no-owner --no-privileges > "$work_dir/source.dump"
[[ -s "$work_dir/source.dump" ]] || {
  echo "pg_dump produced an empty archive." >&2
  exit 1
}
pg_restore --list < "$work_dir/source.dump" >/dev/null

age -r "$recipient" -o "$work_dir/backup.dump.age" "$work_dir/source.dump"
(
  cd "$work_dir"
  sha256sum backup.dump.age > backup.dump.age.sha256
  sha256sum --check backup.dump.age.sha256
)
rm -f "$work_dir/source.dump"
age -d -i "$identity_file" -o "$work_dir/restored.dump" "$work_dir/backup.dump.age"
[[ -s "$work_dir/restored.dump" ]] || {
  echo "Decrypted archive is empty." >&2
  exit 1
}
pg_restore --list < "$work_dir/restored.dump" >/dev/null

createdb -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" "$target_db"
target_created=1
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --single-transaction \
  -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$target_db" < "$work_dir/restored.dump"

count_query="SELECT
  (SELECT COUNT(*) FROM users)::text || ':' ||
  (SELECT COUNT(*) FROM venues)::text || ':' ||
  (SELECT COUNT(*) FROM table_reservations)::text || ':' ||
  (SELECT COUNT(*) FROM payments)::text || ':' ||
  (SELECT COUNT(*) FROM refunds)::text || ':' ||
  (SELECT COUNT(*) FROM waitlist_entries)::text || ':' ||
  (SELECT COUNT(*) FROM \"_prisma_migrations\" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)::text;"

source_counts="$(psql -X -v ON_ERROR_STOP=1 -Atq -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" -c "$count_query")"
restored_counts="$(psql -X -v ON_ERROR_STOP=1 -Atq -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$target_db" -c "$count_query")"
if [[ "$source_counts" != "$restored_counts" ]]; then
  echo "Restored database counts do not match the source." >&2
  echo "Source:   $source_counts" >&2
  echo "Restored: $restored_counts" >&2
  exit 1
fi

echo "Encrypted PostgreSQL backup/restore smoke test passed."
echo "Verified users, venues, reservations, payments, refunds, waitlist entries and completed migration counts."
