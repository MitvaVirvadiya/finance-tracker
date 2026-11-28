# PLAN — Finance Tracker (Dockerized Node/Express API + Sheet UI)

## Goal

A personal finance tracker you can run with one command (`docker compose up`):

- A **sheet-style web page** where you type transactions (date, description, amount). Each row is
  **auto-categorized** from its description (e.g. "UBER *TRIP" → Transport), and you can override the category.
- **Charts**: spending by category (doughnut) and income vs. spending by month (bar).
- Behind it, a production-style **TypeScript Express API**: `/health`, JWT login, a Redis-backed rate
  limiter, a `transactions` CRUD resource in MSSQL, and a migration + seed step that runs on startup.
- Shipped as containers (API, MSSQL, Redis, Nginx) with healthchecks, named volumes and `.env` files.
- **CI** (GitHub Actions): lint → test → build image → push to GHCR on `main`.

## Architecture

```mermaid
flowchart LR
    B[Browser<br/>sheet UI + charts] -->|http://localhost:8080| N[Nginx<br/>reverse proxy]
    N -->|/ static files| W[(web/ folder)]
    N -->|/api/* → strip /api| A[Express API<br/>TypeScript, port 3000]
    A -->|rate-limit counters| R[(Redis)]
    A -->|users, transactions| M[(MSSQL 2022)]
    M --- V1[[volume: mssql-data]]
    R --- V2[[volume: redis-data]]

    subgraph docker compose network
      N
      A
      R
      M
    end
```

Startup order is enforced by `depends_on: condition: service_healthy`:
`mssql` + `redis` healthy → `api` starts, runs migrations/seed, becomes healthy → `nginx` starts.

## Tech choices (and why)

| Choice | Why |
|---|---|
| **Express 5 + TypeScript** | You know Express; v5 forwards rejected promises from async handlers to the error middleware, so no `try/catch` wrapper per route. TS catches shape mistakes at build time. |
| **`mssql` package** (tedious driver) | Official-ish, pure JS driver for SQL Server; parameterized queries prevent SQL injection. |
| **`ioredis`** | Mature Redis client with `MULTI` support (needed for an atomic rate-limit counter). |
| **`jsonwebtoken` + `bcryptjs`** | Standard JWT signing; `bcryptjs` is pure JS, so there's no native build step in Alpine images. |
| **`zod`** | Validates request bodies and gives typed results in a single step. |
| **Plain SQL migration files + tiny runner** | You can see exactly what runs. A `_migrations` table records which files have been applied, so each runs once. No ORM to learn. |
| **Dependency injection (`createApp(deps)`)** | Routes depend on interfaces (repos, rate-limit store), not on real MSSQL/Redis. Tests pass in-memory fakes, so CI doesn't need a database for unit tests. |
| **Jest + Supertest** | Supertest calls the Express app in-process (no port needed); Jest is the test runner you'll meet most often. |
| **Rule-based categorizer (keyword → category)** | Deterministic, explainable, unit-testable, no ML or external API. User overrides always win. |
| **Vanilla JS + Chart.js (CDN) for the sheet** | No frontend build step; the focus is Docker/API. Nginx serves the files as-is. |
| **Nginx reverse proxy** | One public port. Serves static files, proxies `/api`, adds `X-Forwarded-For`. The API and DB are never exposed directly. |
| **Multi-stage Dockerfile, `node:22-alpine`, non-root `node` user** | The build stage has the compiler and devDependencies; the runtime stage has only `dist/` + prod `node_modules`. Smaller, faster to pull, smaller attack surface. |
| **GHCR + `docker/metadata-action`** | Free registry tied to the repo; the metadata action builds lowercase tags (GHCR requires lowercase). |

## Folder structure

```
finance-tracker/
├── docker-compose.yml        # 4 services, healthchecks, volumes, network
├── .env.example              # template; copy to .env (git-ignored)
├── .gitignore
├── nginx/nginx.conf          # static + /api proxy
├── web/                      # the "Sheet" UI
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── api/
│   ├── Dockerfile            # multi-stage
│   ├── .dockerignore
│   ├── package.json
│   ├── tsconfig.json
│   ├── eslint.config.mjs
│   ├── jest.config.js
│   ├── migrations/001_init.sql
│   ├── src/
│   │   ├── server.ts         # entry: connect, migrate+seed, listen
│   │   ├── app.ts            # createApp(deps) — wiring only
│   │   ├── config.ts         # reads env vars once
│   │   ├── types.ts          # repo/store interfaces
│   │   ├── categorize.ts     # description → category
│   │   ├── db.ts             # MSSQL pool + repo implementations
│   │   ├── redisStore.ts     # Redis rate-limit store
│   │   ├── migrate.ts        # migration runner + seed
│   │   ├── middleware/{auth,rateLimit,errors}.ts
│   │   └── routes/{health,auth,transactions}.ts
│   └── tests/                # Jest + Supertest with in-memory fakes
├── .github/workflows/ci.yml
└── docs: PLAN, BUILD_LOG, README, ARCHITECTURE, REPLICATE, CONCEPTS, INTERVIEW
```

## Ordered build steps

1. **Scaffold the API**: package.json, TypeScript, ESLint, Jest; `GET /health` with fake deps and its first test.
2. **Categorizer**: pure function plus tests.
3. **Auth**: `POST /auth/login` → JWT; `requireAuth` middleware; tests.
4. **Rate limiter**: middleware with a pluggable store; Redis store; tests (429 after N hits).
5. **Transactions CRUD + summary**: zod validation, per-user scoping, auto-categorize on create/update; tests.
6. **Real adapters**: MSSQL pool + repos, Redis store, migration/seed runner, `server.ts`.
7. **Dockerfile + .dockerignore**: build the image, check its size and that it runs as non-root.
8. **docker-compose**: mssql, redis, api, nginx; healthchecks; named volumes; `.env`. Bring it up and curl every endpoint.
9. **Sheet UI**: login, editable grid, auto-category, charts, served by Nginx.
10. **GitHub Actions**: lint, test, build, push to GHCR on `main` (plus a compose smoke test).
11. **Docs**: README, ARCHITECTURE, REPLICATE, CONCEPTS, INTERVIEW, then a file-by-file walkthrough.
