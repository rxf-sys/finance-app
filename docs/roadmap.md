# Roadmap: Orynthia Finance

Status: 22.12.2026. Order, not dates, except where a deadline is given. Phases 0 to 3, Web Push, the
redesign and the release preparation are on `main`. Version 1.0.0 is not tagged yet.

## Before 1.0: work packages

The five packages from 22.12.2026 are implemented:

1. Reliable operation: an aborted dump no longer counts as a backup, finished jobs are removed, logs are limited.
2. Caddy without known findings, weekly image scan.
3. Bank sync and Web Push are configured through `.env` only.
4. Alerts through an external monitoring service, weekly automatic restore check.
5. Documentation matches the code, including a tunnel outside the stack and LXC.

Still open:

- `.env.example` does not list the variables from packages 3 and 4 yet.
- The web image builds Caddy itself (`frontend/caddy`), because no Caddy release has the fixed libraries yet. Go back
  to the official image once it passes the scan. Until then, new findings in Caddy are fixed there.
- Renovate is configured but has never opened a pull request; the app has to be enabled for the repository.

## Release 1.0

In this order. No real bank data before step 3 is complete.

1. Store `fa_encryption_key` and `restic_password` outside the server.
2. Update the installation to an image pinned by commit (CI tags every image with the full commit hash),
   then create a new backup and run `restore-check.sh`. Snapshots from before the update may be incomplete.
3. Confirm that the prerequisites for real data hold: Cloudflare Access and the token check in the API are
   active, backups go to a different disk than the database, the alerts arrive, the stack starts again after a
   reboot, memory and disk are sufficient.
4. Practical tests: sign-in through Access, one month of CSV with matching balances, sync with a real bank,
   push on a phone, `restore-check.sh`.
5. Fix what the tests reveal, before any new feature.
6. Tag `v1.0.0` and set `APP_VERSION=1.0.0`.

## Phase 4: parity with Orynthia v1

- Import the finance data of Orynthia v1 (export there, CSV import here). Moves before 1.0 if 1.0 is to
  replace v1 completely.
- Done: investment tracking (depot). Positions and their values are entered by hand, as in v1; no prices
  are fetched, and the depot does not count for the net worth on the dashboard yet.
- Alerts for unusually large bookings, loan accounts, savings potential.
- Done: loan accounts (remaining debt, interest rate and monthly payment, estimated end and remaining
  interest).
- Alerts for unusually large bookings, investment tracking (depot), savings potential.
- Done: savings potential (subscriptions per year, price increases, categories above their usual month).
  Without the comparison with market averages from v1, because they were hard-coded and go stale.
- Alerts for unusually large bookings, loan accounts, investment tracking (depot).
- Done: notice for unusually large expenses (at least 200 € and five times the usual amount on that account,
  without transfers and contract payments).
- Loan accounts, investment tracking (depot), savings potential.
- Done: import of the bookings and categories of Orynthia v1 from its CSV export, under Import. That export
  holds nothing else: contracts, budgets, savings goals, notes, tags and depot positions are entered again
  by hand (contracts are detected from the bookings).
- Alerts for unusually large bookings, loan accounts, investment tracking (depot), savings potential.
- Done: coverage gate in CI (backend as a whole, frontend logic in `src/lib`).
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
