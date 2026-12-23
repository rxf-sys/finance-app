#!/bin/sh
# Tells the monitoring service that a run succeeded. It raises the alarm when these calls stop, so it also
# notices a dead container or server. Usage: ping.sh <url>; an empty url means "no monitoring".
set -eu

[ -n "${1:-}" ] || exit 0
for delay in 5 30 0; do
  if wget -q -T 20 -O /dev/null "$1" 2>/dev/null; then exit 0; fi
  sleep "$delay"
done
# The URL contains a token, so it does not belong in the log. The run itself was fine: no error exit.
echo "monitoring ping failed" >&2
