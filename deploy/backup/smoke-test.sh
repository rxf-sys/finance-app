#!/bin/sh
# Checks a built backup image against a throwaway Postgres: a good dump can be restored, and an
# aborted dump fails without leaving a snapshot. Monitoring is only called after a success.
# Needs Docker. Usage: smoke-test.sh <image>
set -eu

IMAGE="${1:?usage: smoke-test.sh <image>}"
PREFIX="fa-backup-smoke-$$"
CLI="${PREFIX}-cli"

cleanup() {
  docker rm --force --volumes "${PREFIX}-db" "$CLI" >/dev/null 2>&1 || true
  docker network rm "$PREFIX" >/dev/null 2>&1 || true
}
trap cleanup EXIT

fail() { echo "FAILED: $*" >&2; exit 1; }
in_db() { docker exec "${PREFIX}-db" psql --host=127.0.0.1 --username=finance --quiet "$@"; }
pings() { docker exec "$CLI" sh -c 'cat /tmp/pings 2>/dev/null || true' | cut -d' ' -f2 | tr '\n' ' '; }
snapshots() { docker exec "$CLI" sh -c 'restic snapshots --json | grep -o "\"short_id\"" | wc -l'; }

docker network create "$PREFIX" >/dev/null
docker run --detach --name "${PREFIX}-db" --network "$PREFIX" \
  --env POSTGRES_USER=finance --env POSTGRES_PASSWORD=smoke --env POSTGRES_DB=finance \
  postgres:18-alpine >/dev/null
# The image's own entrypoint is replaced: it would only wait for the nightly schedule.
docker run --detach --name "$CLI" --network "$PREFIX" --entrypoint sleep \
  --env PGHOST="${PREFIX}-db" --env PGUSER=finance --env PGDATABASE=finance \
  --env PGPASSWORD_FILE=/tmp/password --env RESTIC_PASSWORD_FILE=/tmp/password \
  --env BACKUP_PING_URL=http://127.0.0.1:8000/backup \
  --env RESTORE_CHECK_PING_URL=http://127.0.0.1:8000/restore-check \
  --env RESTIC_REPOSITORY=/tmp/restic "$IMAGE" infinity >/dev/null
docker exec "$CLI" sh -c 'echo smoke > /tmp/password && restic init --quiet'
# Stands in for the monitoring service: notes the request line and answers 200.
docker exec --interactive "$CLI" sh -c 'cat > /tmp/receive && chmod +x /tmp/receive' <<'EOF'
#!/bin/sh
read -r request
echo "$request" >> /tmp/pings
printf 'HTTP/1.0 200 OK\r\nContent-Length: 0\r\n\r\n'
EOF
docker exec --detach "$CLI" nc -lk -p 8000 -e /tmp/receive

# 127.0.0.1 instead of the socket: the server only listens there once its setup is complete.
tries=0
until docker exec "${PREFIX}-db" pg_isready --host=127.0.0.1 --username=finance --quiet; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || fail "database did not start"
  sleep 1
done
# The tables restore-check.sh looks at.
in_db --command="
  CREATE TABLE alembic_version (version_num text); INSERT INTO alembic_version VALUES ('smoke');
  CREATE TABLE users (id int); INSERT INTO users VALUES (1);
  CREATE TABLE transactions (id int, filler text);
  INSERT INTO transactions SELECT g, md5(g::text) FROM generate_series(1, 20000) g;"

echo "--- backup and restore check"
docker exec "$CLI" backup.sh || fail "backup of a healthy database"
[ "$(snapshots)" -eq 1 ] || fail "expected 1 snapshot after a good backup"
[ "$(pings)" = "/backup " ] || fail "expected a ping after the backup, got: $(pings)"
docker exec "$CLI" restore-check.sh || fail "restore check of a good backup"
[ "$(pings)" = "/backup /restore-check " ] || fail "expected a ping after the restore check, got: $(pings)"

echo "--- pg_dump breaks off half way"
docker exec "$CLI" sh -c '
  mkdir /tmp/fake
  printf "#!/bin/sh\n%s \"\$@\" | head -c 100000\nexit 1\n" "$(command -v pg_dump)" > /tmp/fake/pg_dump
  chmod +x /tmp/fake/pg_dump'
if docker exec "$CLI" sh -c 'PATH=/tmp/fake:$PATH backup.sh'; then
  fail "backup.sh reported success although pg_dump failed"
fi
[ "$(snapshots)" -eq 1 ] || fail "the aborted dump was stored as a snapshot"
[ "$(pings)" = "/backup /restore-check " ] || fail "the failed backup reported success to the monitoring"

echo "--- monitoring unreachable, backup still counts"
docker exec --env BACKUP_PING_URL=http://127.0.0.1:9/secret "$CLI" sh -c 'backup.sh > /tmp/log 2>&1' \
  || fail "backup failed because the monitoring is unreachable"
docker exec "$CLI" grep -q "monitoring ping failed" /tmp/log || fail "failed ping is not logged"
if docker exec "$CLI" grep -q secret /tmp/log; then fail "the ping URL is in the log"; fi
[ "$(snapshots)" -ge 1 ] || fail "no snapshot after the last backup"

echo "Backup smoke test OK"
