# Finance Tracker — Dockerized Express API + Sheet UI

A personal finance "sheet": type transactions into an editable grid, and each one is **auto-categorized**
(Groceries, Dining, Transport, …). **Charts** show spending by category and income vs. spending by month.

Under the hood it's a production-style stack in four containers:

| Service | Image | Role |
|---|---|---|
| `nginx` | nginx:1.27-alpine | The only public port (8080). Serves the UI, proxies `/api/*` to the API |
| `api` | built from `api/Dockerfile` | Express 5 + TypeScript: `/health`, JWT login, Redis rate limiter, transactions CRUD |
| `mssql` | mcr.microsoft.com/mssql/server:2022-latest | Users + transactions. Migrated and seeded on API startup |
| `redis` | redis:7-alpine | Rate-limit counters shared by every API instance |

CI (GitHub Actions): lint → typecheck → unit tests → full-stack smoke test → build image → push to GHCR on `main`.

## Prerequisites

- Docker Desktop (or Docker Engine + Compose v2) with **≥ 4 GB RAM** for Docker (SQL Server needs 2 GB)
- An x86-64 machine (the SQL Server image has no ARM build; on Apple Silicon enable Rosetta emulation in Docker Desktop)
- Node.js 22, only if you want to run tests/lint outside Docker

## Run it

```bash
cp .env.example .env
# edit .env: set MSSQL_SA_PASSWORD (strong!), JWT_SECRET (32+ chars), ADMIN_PASSWORD
#   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   ← generates a JWT_SECRET

docker compose up -d --build --wait     # first run pulls ~2 GB; then ~30 s
```

Open **http://localhost:8080** and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`.
The admin account comes with 3 months of demo transactions.

```bash
docker compose ps                 # all four should say (healthy)
docker compose logs -f api        # startup: migrations applied, listening on :3000
./scripts/smoke.sh                # end-to-end curl test through Nginx
docker compose down               # stop (data is kept in named volumes)
docker compose down -v            # stop AND delete the database + redis data
```

## Develop / test the API

```bash
cd api
npm ci
npm test            # Jest + Supertest, in-memory fakes; no Docker needed
npm run lint
npm run typecheck
npm run build       # → dist/
```

After changing API code: `docker compose up -d --build api`. After changing `web/`: just refresh the browser (it's bind-mounted).

## API

All routes are reached through Nginx at `/api/...` (Nginx strips the prefix).

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/health` | – | `200 {status:"ok",checks:{db,redis}}` or `503`. Not rate limited |
| POST | `/auth/login` | – | `{email,password}` → `{token,expiresIn}`. Limited to 5/min per IP |
| GET | `/categories` | – | List of category names |
| GET | `/transactions` | Bearer | The caller's rows, newest first |
| GET | `/transactions/summary` | Bearer | `{byCategory:[{category,total}], byMonth:[{month,income,spending}]}` |
| GET | `/transactions/:id` | Bearer | 404 if missing *or not yours* |
| POST | `/transactions` | Bearer | `{date:"YYYY-MM-DD", description, amount, category?}`. Omit `category` → auto |
| PUT | `/transactions/:id` | Bearer | Same body. Omit `category` → re-categorized |
| DELETE | `/transactions/:id` | Bearer | 204 |

Amounts: negative = spending, positive = income. Every route except `/health` is limited to 100 requests/min per IP.

## Configuration (`.env`)

| Variable | Default | Purpose |
|---|---|---|
| `MSSQL_SA_PASSWORD` | – (required) | SA password for SQL Server, also used by the API |
| `JWT_SECRET` | – (required, ≥32 chars) | HMAC key used to sign tokens |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | admin@example.com / – | Seeded user (created once) |
| `RATE_LIMIT_WINDOW_SEC` / `RATE_LIMIT_MAX` / `RATE_LIMIT_LOGIN_MAX` | 60 / 100 / 5 | Limiter settings |
| `NGINX_PORT` | 8080 | Host port |

## Shipping (GHCR)

Push to `main` on GitHub. `.github/workflows/ci.yml` publishes `ghcr.io/<owner>/<repo>-api:latest` and `:sha-<short>`
using the built-in `GITHUB_TOKEN`, so there are no secrets to configure. To use the published image instead of building, replace
`build: ./api` with `image: ghcr.io/<owner>/<repo>-api:latest` in `docker-compose.yml`.

## Docs

[PLAN](PLAN.md) · [BUILD_LOG](BUILD_LOG.md) · [ARCHITECTURE](ARCHITECTURE.md) · [REPLICATE](REPLICATE.md) ·
[CONCEPTS](CONCEPTS.md) · [INTERVIEW](INTERVIEW.md)

## Troubleshooting

See the "Common errors" section of each step in [BUILD_LOG.md](BUILD_LOG.md). The usual ones:
`mssql` unhealthy (weak password or <2 GB RAM), "Login failed for sa" after changing the password (`down -v`),
429 on login while testing (wait 60 s), and 502 from Nginx (`docker compose logs api`).
