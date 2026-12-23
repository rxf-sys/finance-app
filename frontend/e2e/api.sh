#!/bin/sh
# API for the browser tests: throwaway database, demo data, no contact with a development database.
set -eu
cd "$(dirname "$0")/../../backend"

NAME=finance-app-e2e-db
export FA_ENV=test FA_DB_HOST=127.0.0.1 FA_DB_PORT="$E2E_DB_PORT" FA_DB_PASSWORD=e2e \
  FA_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= \
  FA_COOKIE_SECURE=false FA_PUBLIC_ORIGIN="$E2E_ORIGIN"

# A container left over from an aborted run has old data.
docker rm --force "$NAME" >/dev/null 2>&1 || true
trap 'docker rm --force "$NAME" >/dev/null 2>&1' EXIT
trap 'exit 0' INT TERM
docker run --detach --name "$NAME" --publish "127.0.0.1:$E2E_DB_PORT:5432" \
  --env POSTGRES_DB=finance --env POSTGRES_USER=finance --env POSTGRES_PASSWORD=e2e \
  --tmpfs /var/lib/postgresql postgres:18-alpine >/dev/null

tries=0
# Over TCP: during its first start Postgres already answers on the socket and then restarts.
until docker exec "$NAME" pg_isready --quiet --host 127.0.0.1 --username finance; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || { echo "Postgres did not start"; exit 1; }
  sleep 1
done

uv run alembic upgrade head
echo "$E2E_PASSWORD" | uv run python -m app.cli seed-demo --password-stdin
# In the background with wait, so that the trap runs when Playwright stops this script.
uv run uvicorn app.main:app --port "$E2E_API_PORT" &
wait $!
