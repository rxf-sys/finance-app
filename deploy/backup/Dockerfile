# syntax=docker/dockerfile:1
# Only the client tools are needed: pg_dump must match the server's major version (18).
# apk upgrade pulls security fixes that are newer than the alpine:3.24 base layer.
FROM alpine:3.24
# CI passes the date, so that this layer never comes from a cache that is older than a day.
ARG SECURITY_UPDATES
RUN apk upgrade --no-cache \
    && apk add --no-cache postgresql18-client restic tini \
    && pg_dump --version | grep -q "(PostgreSQL) 18\."
COPY backup.sh /usr/local/bin/backup.sh
COPY entrypoint.sh ping.sh restore.sh restore-check.sh /usr/local/bin/
RUN chmod 755 /usr/local/bin/backup.sh /usr/local/bin/entrypoint.sh \
    /usr/local/bin/ping.sh \
    /usr/local/bin/restore.sh /usr/local/bin/restore-check.sh
ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/entrypoint.sh"]
