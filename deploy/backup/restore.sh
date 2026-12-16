#!/bin/sh
# Replaces the live database with a snapshot. Stop api, worker and web first:
#   docker compose stop api worker web
#   docker compose exec backup restore.sh <snapshot-id|latest> --confirm
set -eu

SNAPSHOT="${1:?usage: restore.sh <snapshot-id|latest> --confirm}"
if [ "${2:-}" != "--confirm" ]; then
  echo "This overwrites database ${PGDATABASE:?PGDATABASE is required}. Repeat with --confirm." >&2
  exit 2
fi
PGPASSWORD="$(cat "${PGPASSWORD_FILE:?PGPASSWORD_FILE is required}")"
export PGPASSWORD

others="$(psql --dbname=postgres -tAc \
  "SELECT count(*) FROM pg_stat_activity WHERE datname = '${PGDATABASE}' AND pid <> pg_backend_pid()")"
if [ "$others" -ne 0 ]; then
  echo "${others} other connection(s) to ${PGDATABASE}; stop api and worker first." >&2
  exit 1
fi

echo "$(date -Iseconds) restoring snapshot ${SNAPSHOT} into ${PGDATABASE}"
# One transaction: if anything fails, the database stays as it was.
restic dump --tag finance-db "$SNAPSHOT" finance.dump \
  | pg_restore --clean --if-exists --no-owner --exit-on-error --single-transaction --dbname="$PGDATABASE"
echo "$(date -Iseconds) restore finished; start the stack again with: docker compose up -d"
