# Roadmap: Orynthia Finance

Status: 22.12.2026. Order, not dates, except where a deadline is given. Phases 0 to 3, Web Push, the
redesign and the release preparation are on `main`. Version 1.0.0 is not tagged yet.

## Before 1.0: work packages

One branch per package, in this order. A package is done when its criterion is met and CI is green.

| No. | Package | Done when |
|---|---|---|
| 1 | **Reliable operation:** a failed dump must not count as a backup; remove old finished jobs; rotate container logs | A smoke test in CI shows that an aborted dump fails and leaves no snapshot; a test shows that old finished jobs are deleted while recent and open ones stay; every service has a log limit in `docker compose config` |
| 2 | **Caddy findings and weekly scan, deadline 31.01.2027:** resolve the entries in `.trivyignore.yaml`; run CI on a schedule so that images are scanned and rebuilt without a push | The entries are gone or their extension is approved; a scheduled run has scanned all three images |
| 3 | **Optional features without editing `compose.yaml`:** Enable Banking and Web Push | The stack starts with and without these keys, and nothing in `compose.yaml` has to be edited |
| 4 | **Alerts:** missed or failed backup, dead worker, regular automatic restore check | Stopping the worker and letting a backup fail each trigger a message; the alert does not depend on the worker |
| 5 | **Documentation matches reality:** README, ADR 0003, architecture, `.env.example`, deployment with a tunnel outside the stack and in a container instead of a VM; ignore `compose.override.yaml` in Git | A fresh installation following only the guide reaches a working login |

Notes:

- **Package 2:** a new finding in Caddy's Go version turned CI red before the deadline, and there is still no
  Caddy release with the fixes. The web image therefore builds Caddy itself with updated modules
  (`frontend/caddy`). Go back to the official image once it passes the scan. Until then, new findings in
  Caddy are fixed there.
- **Package 3 before 5:** the guide would otherwise describe manual steps that disappear right after.
- **Package 4:** the current worker health check only tests the database connection, so a worker that no
  longer processes jobs still counts as healthy. The alert channel needs a decision first.

## Release 1.0

In this order. No real bank data before step 3 is complete.

1. Store `fa_encryption_key` and `restic_password` outside the server.
2. Update the installation to an image pinned by commit (CI tags every image with the full commit hash),
   then run `restore-check.sh`: snapshots taken before package 1 may be incomplete.
3. Confirm that the prerequisites for real data hold: Cloudflare Access and the token check in the API are
   active, backups go to a different disk than the database, the stack starts again after a reboot, memory and
   disk are sufficient.
4. Practical tests: sign-in through Access, one month of CSV with matching balances, sync with a real bank,
   push on a phone, `restore-check.sh`.
5. Fix what the tests reveal, before any new feature.
6. Tag `v1.0.0` and set `APP_VERSION=1.0.0`.

## Phase 4: parity with Orynthia v1

- Import the finance data of Orynthia v1 (export there, CSV import here). Moves before 1.0 if 1.0 is to
  replace v1 completely.
- Alerts for unusually large bookings, loan accounts, investment tracking (depot), savings potential.
- Coverage gate in CI.
- Browser tests for the main flows (new dev dependency, needs approval).

## Phase 5: Orynthia family

- ICS feed of cancellation deadlines for the calendar of Orynthia Everyday.
- Read-only token for "available to spend" on the Everyday home screen.
- Draft expenses from completed shopping lists in Everyday.
- Shared design tokens and sign-in pattern with Everyday (see the Orynthia concept in the portfolio).

## Later

- From the original plan, not built, need still open: year-over-year comparison in reports, complete JSON
  export. (Balance history is available: it is calculated from the bookings and needs no stored snapshots.)
- Receipts attached to bookings, FinTS as a second bank connection, categorisation with ML, insurance.
- English UI (would need an i18n library; new dependency, needs approval).
- Several households per user.
