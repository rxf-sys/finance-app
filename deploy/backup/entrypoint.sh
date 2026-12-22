#!/bin/sh
# Runs backup.sh on the cron schedule in BACKUP_SCHEDULE (default 02:30 daily) and restore-check.sh on
# RESTORE_CHECK_SCHEDULE (default Sundays 04:00). Times are UTC.
set -eu

: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY is required}"
: "${RESTIC_PASSWORD_FILE:?RESTIC_PASSWORD_FILE is required}"

if ! restic cat config >/dev/null 2>&1; then
  echo "Initialising restic repository at ${RESTIC_REPOSITORY}"
  restic init
fi

BACKUP_SCHEDULE="${BACKUP_SCHEDULE:-30 2 * * *}"
RESTORE_CHECK_SCHEDULE="${RESTORE_CHECK_SCHEDULE:-0 4 * * 0}"
cat > /etc/crontabs/root <<EOF
${BACKUP_SCHEDULE} /usr/local/bin/backup.sh > /proc/1/fd/1 2>&1
${RESTORE_CHECK_SCHEDULE} /usr/local/bin/restore-check.sh > /proc/1/fd/1 2>&1
EOF
echo "Backup schedule: ${BACKUP_SCHEDULE}; restore check: ${RESTORE_CHECK_SCHEDULE} (UTC)"
exec crond -f -l 8
