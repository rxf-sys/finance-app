#!/bin/sh
# Restores a snapshot into a scratch database next to the live one and checks that it is usable.
# The live database is not touched. Usage: restore-check.sh [snapshot-id|latest]
set -eu

SNAPSHOT="${1:-latest}"
CHECK_DB="finance_restore_check"
PGPASSWORD="$(cat "${PGPASSWORD_FILE:?PGPASSWORD_FILE is required}")"
export PGPASSWORD
# Backup and restore check may overlap: wait for the other one instead of failing.
restic() { command restic --retry-lock 10m "$@"; }

cleanup() { dropdb --if-exists "$CHECK_DB"; }
trap cleanup EXIT

echo "$(date -Iseconds) restore check of snapshot ${SNAPSHOT} started"
restic check
dropdb --if-exists "$CHECK_DB"
createdb "$CHECK_DB"
restic dump --tag finance-db "$SNAPSHOT" finance.dump \
  | pg_restore --no-owner --exit-on-error --dbname="$CHECK_DB"

revision="$(psql --dbname="$CHECK_DB" -tAc 'SELECT version_num FROM alembic_version')"
users="$(psql --dbname="$CHECK_DB" -tAc 'SELECT count(*) FROM users')"
transactions="$(psql --dbname="$CHECK_DB" -tAc 'SELECT count(*) FROM transactions')"
if [ -z "$revision" ] || [ "$users" -eq 0 ]; then
  echo "Restore check FAILED: revision='${revision}', users=${users}" >&2
  exit 1
fi
echo "Restore check OK: migration ${revision}, ${users} users, ${transactions} transactions"
ping.sh "${RESTORE_CHECK_PING_URL:-}"
