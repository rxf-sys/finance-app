#!/bin/sh
# Dumps the database and stores it encrypted with restic, then applies retention.
set -eu

PGPASSWORD="$(cat "${PGPASSWORD_FILE:?PGPASSWORD_FILE is required}")"
export PGPASSWORD
# Backup and restore check may overlap: wait for the other one instead of failing.
restic() { command restic --retry-lock 10m "$@"; }

echo "$(date -Iseconds) backup started"
# restic starts pg_dump itself: if the dump fails, it stores no snapshot and exits with an error.
# With a pipe, an aborted dump would become the newest "good" backup.
restic backup --stdin-from-command --stdin-filename finance.dump --tag finance-db \
  -- pg_dump --format=custom --no-owner
restic forget --tag finance-db --keep-daily 7 --keep-weekly 4 --keep-monthly 12 --prune
# Verifies the repository structure; restore-check.sh also reads the data back.
restic check
echo "$(date -Iseconds) backup finished"
ping.sh "${BACKUP_PING_URL:-}"
