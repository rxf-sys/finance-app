# finance-app

> **Status:** Feature complete for 1.0, in practical testing, not released yet · product name **Orynthia Finance** · **As of:** 2026-12-22 · Part of my [portfolio](https://portfolio.rxf-sys.de/#projects)

Self-hosted household finance app: accounts, categories, contracts and budgets for one household with
several members. Runs as a Docker Compose stack, published through Cloudflare Tunnel behind Cloudflare Access.

- **Bookings:** CSV import with presets for DKB, ING, Sparkasse, N26 and Commerzbank and automatic column
  detection for others, import of an Orynthia v1 export; duplicates, categories with learning rules, splits,
  tags, transfer pairing
- **Bank sync** through Enable Banking (optional)
- **Contracts:** detection of recurring payments, cancellation deadlines and letters
- **Planning:** budgets, "frei verfügbar", forecast for 1 to 3 months, savings goals
- **Depot:** shares, ETFs, funds and coins with value and gain, entered by hand
- **Planning:** budgets, "frei verfügbar", forecast for 1 to 3 months, savings goals,
  savings potential
- **Reports** by year and category, export as CSV or Excel
- **Notifications** in the app and by Web Push (optional), with quiet hours at night
- **Household:** several members by invite, shared or private accounts
- **Sign-in:** passkeys, or password with optional TOTP; Cloudflare Access check
- **Operation:** encrypted daily backups with restore scripts; installable as a PWA

What comes next is in the [roadmap](docs/roadmap.md).

## Quick start (development)

```sh
docker compose -f compose.dev.yaml up -d          # Postgres on 127.0.0.1:5432

cd backend
uv sync
export FA_DB_PASSWORD=devpass FA_COOKIE_SECURE=false FA_ENCRYPTION_KEY="$(uv run python -m app.cli generate-key)"
uv run alembic upgrade head
uv run python -m app.cli create-owner --email you@example.com --name "Your Name" --household "Zuhause"
# or, on an empty database: a fictional demo household (demo@example.org) for trying it out
# uv run python -m app.cli seed-demo
uv run uvicorn app.main:app --reload               # API on :8000, docs on /api/docs

cd ../frontend
pnpm install
pnpm dev                                           # UI on http://localhost:5173
```

## Production

See [docs/deployment.md](docs/deployment.md) for the server, Cloudflare Tunnel and Access setup.

More documentation: [architecture](docs/architecture.md), [decisions (ADRs)](docs/adr/),
[roadmap](docs/roadmap.md), [design and contrast](docs/design.md).

## Security model

1. Cloudflare Access in front of the whole host (allow-list of household e-mails).
2. The API verifies the `Cf-Access-Jwt-Assertion` header on every request except `/api/health`.
3. App login: passkey, or Argon2id password plus optional TOTP; server-side sessions in an
   `HttpOnly`, `Secure`, `SameSite=Strict` cookie; lockout after repeated failures.
4. TOTP secrets are AES-256-GCM encrypted with a key that lives only in a Docker secret.
5. The database is on an internal Docker network without internet access.
