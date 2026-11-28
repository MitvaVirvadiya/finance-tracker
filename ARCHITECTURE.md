# Architecture

## Components

```mermaid
flowchart TB
    subgraph host[Your machine]
      B[Browser]
    end
    subgraph frontend[network: frontend]
      N["nginx :80<br/>(published as :8080)"]
    end
    subgraph both[on both networks]
      A["api :3000<br/>Express 5 + TS<br/>non-root, healthcheck"]
    end
    subgraph backend["network: backend (internal: no internet)"]
      R[("redis :6379<br/>rate-limit counters")]
      M[("mssql :1433<br/>users, transactions,<br/>_migrations")]
    end
    B -- "GET /, /app.js" --> N
    B -- "/api/*" --> N
    N -- "proxy_pass http://api:3000/" --> A
    A -- "INCR/EXPIRE (MULTI)" --> R
    A -- "TDS, parameterized SQL" --> M
    M --- VM[["volume mssql-data"]]
    R --- VR[["volume redis-data"]]
```

| Component | Responsibility | Talks to |
|---|---|---|
| **Nginx** | Single entry point; serves `web/` statically; reverse-proxies `/api/` to `api:3000` and strips the prefix; sets `X-Forwarded-For` | api |
| **API** (`api/src`) | Auth, validation, rate limiting, categorization, CRUD, aggregation | mssql, redis |
| **MSSQL** | Source of truth: `users`, `transactions`, `_migrations` | – |
| **Redis** | Shared, expiring counters for the rate limiter | – |
| **Web** (`web/`) | Sheet + charts in the browser. Talks only to `/api` on the same origin, so no CORS needed | nginx |

### Inside the API: layers

```
server.ts        composition root: reads config, connects Redis/MSSQL, runs migrations, builds the app, listens
   │
app.ts           createApp(deps): middleware order + routes. No I/O, pure wiring
   │
middleware/      rateLimit → requireAuth → (route) → errorHandler
routes/          health, auth, transactions: HTTP concerns + zod validation
   │
types.ts         interfaces: UserRepo, TransactionRepo, RateLimitStore
   │
db.ts            MSSQL implementations       redisStore.ts   Redis implementation
categorize.ts    pure function, no dependencies
migrate.ts       schema + seed (startup and `npm run migrate`)
```

Routes depend on **interfaces**, and `server.ts` decides which implementation to plug in. Tests plug in
`tests/fakes.ts`, which is why 45 tests run in about 3 s with no database.

## Data model

```mermaid
erDiagram
    users ||--o{ transactions : owns
    users {
      int id PK
      nvarchar email UK
      nvarchar password_hash "bcrypt"
      datetime2 created_at
    }
    transactions {
      int id PK
      int user_id FK "ON DELETE CASCADE"
      date txn_date
      nvarchar description
      decimal amount "12,2; negative = spending"
      nvarchar category
      bit category_manual "1 = user picked it"
      datetime2 created_at
      datetime2 updated_at
    }
    _migrations {
      nvarchar name PK "e.g. 001_init.sql"
      datetime2 applied_at
    }
```

Index: `IX_transactions_user_date (user_id, txn_date DESC)` matches every query's `WHERE user_id = … ORDER BY txn_date DESC`.

## Startup sequence

```mermaid
sequenceDiagram
    participant DC as docker compose
    participant M as mssql
    participant R as redis
    participant A as api
    participant N as nginx
    DC->>M: start
    DC->>R: start
    loop every 10s / 5s
      DC->>M: healthcheck: sqlcmd SELECT 1
      DC->>R: healthcheck: redis-cli ping
    end
    Note over DC: both healthy → start api (depends_on: service_healthy)
    DC->>A: start (node dist/server.js as user "node")
    A->>R: PING (retry up to 10×)
    A->>M: CREATE DATABASE finance if missing (on master)
    A->>M: BEGIN TRAN, sp_getapplock, apply pending *.sql, seed admin, COMMIT
    A->>A: app.listen(3000)
    loop every 10s
      DC->>A: HEALTHCHECK wget /health → checks db + redis
    end
    Note over DC: api healthy → start nginx
    DC->>N: start
```

## Request lifecycle: `POST /api/transactions`

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Nginx
    participant A as Express
    participant R as Redis
    participant M as MSSQL
    B->>N: POST /api/transactions<br/>Authorization: Bearer eyJ…<br/>{"date":"2026-11-20","description":"UBER EATS","amount":-23.456}
    N->>A: POST /transactions<br/>X-Forwarded-For: <client ip>
    A->>A: express.json() parses body (≤100kb, else 413)
    A->>R: MULTI INCR rl:api:<ip>, EXPIRE NX 60, EXEC
    R-->>A: 7
    alt hits > max
      A-->>B: 429 Too many requests (Retry-After)
    end
    A->>A: requireAuth: jwt.verify(HS256) → req.user = {id: 1}
    A->>A: zod: validate body, round amount → -23.46
    A->>A: no category sent → categorize() → "Dining", categoryManual=false
    A->>M: INSERT … OUTPUT INSERTED.* (parameterized)
    M-->>A: {id, date, description, amount, category, categoryManual}
    A-->>N: 201 Created, Location: /transactions/37
    N-->>B: 201 + JSON
    B->>N: GET /api/transactions/summary (refresh charts)
```

On any thrown error, Express 5 forwards it to `errorHandler`: `ZodError` → 400, `HttpError` → its status,
body-parser errors → 4xx, anything else → 500 (logged; the client sees a generic message).

### Middleware order (in `app.ts`), and why

1. `express.json` parses bodies.
2. `/health` goes **before** the limiter, so Docker's constant polling isn't throttled and doesn't use up anyone's budget.
3. The global `rateLimit('api')` runs before auth, so unauthenticated floods are cheap to reject.
4. `/auth/login` gets the extra `rateLimit('login')` (5/min) against password guessing.
5. `requireAuth` sits on `/transactions` only. `/categories` is public.
6. `notFound` → `errorHandler` come last.

## Data flow for the charts

`GET /transactions/summary` runs two `GROUP BY` queries in SQL (by category for `amount < 0`; by `YYYY-MM` month with
conditional sums). The database aggregates, so only a few rows travel to the browser, which hands them to Chart.js.

## Security boundaries

- Only Nginx is published. MSSQL and Redis are on an `internal` network: no host port, and no internet access.
- The API container runs as the non-root `node` user. Secrets come from env vars, never from the image (`.dockerignore` excludes `.env`).
- Passwords are stored as bcrypt hashes. Every SQL statement is parameterized. JWTs are pinned to HS256 with a 1h expiry.
- Users are isolated in SQL (`WHERE user_id = @userId`), not in JavaScript after fetching.
- Known simplifications (see INTERVIEW.md): the API connects as `sa`; there's no HTTPS (terminate TLS at Nginx or a load balancer);
  the token lives in sessionStorage rather than an HttpOnly cookie.
