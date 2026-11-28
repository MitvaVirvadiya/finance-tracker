# Interview questions about this project, with answers

### 1. Walk me through what happens when a user adds a transaction.

The browser POSTs `/api/transactions` with a Bearer token. Nginx strips `/api`, sets `X-Forwarded-For` to the client IP,
and proxies to `api:3000`. In Express, the JSON body is parsed, then the Redis rate limiter does an atomic `INCR` + `EXPIRE NX`
on `rl:api:<ip>` (429 if over the limit). `requireAuth` verifies the JWT (HS256 pinned) and sets `req.user`. zod validates the body
and rounds the amount to cents. If no category was sent, `categorize()` picks one from keyword rules and `category_manual` is set to 0.
The repo runs a parameterized `INSERT … OUTPUT INSERTED.*` scoped to the user, and the API returns `201` with a `Location` header.
The UI then refetches `/summary` and redraws the charts.

### 2. Why a multi-stage Dockerfile? What did it actually save?

The build stage needs TypeScript, Jest, ESLint and the source; the runtime needs only compiled JS and production deps.
The runtime stage copies just `dist/` + pruned `node_modules`. I measured 550 MB (build stage) vs. 333 MB (shipped), about 39% smaller.
It also shrinks the attack surface (no compiler, fewer packages to carry CVEs) and makes it impossible to ship tests or source by accident.
I also order layers so `npm ci` is cached until `package-lock.json` changes.

### 3. Your API depends on MSSQL. How do the tests run in CI without a database?

Routes depend on interfaces (`TransactionRepo`, `RateLimitStore`), and `createApp(deps)` receives implementations.
Production injects MSSQL/Redis adapters from `server.ts`; tests inject in-memory fakes. Supertest calls the app in-process.
So the 45 unit/integration tests run in about 3 s with no containers. Then a separate CI job brings up the **real** compose stack and
runs a curl smoke test through Nginx, which catches SQL errors and wiring that the fakes can't.

### 4. How does the rate limiter work, and why Redis?

It's a fixed window. The key is `rl:<name>:<ip>`. `MULTI` → `INCR key` → `EXPIRE key 60 NX` → `EXEC`. The count is returned, and above
the limit we send 429 with `Retry-After`. `NX` starts the TTL on the first hit only, and `MULTI` makes it atomic, so a crash can't
leave a key without a TTL (which would lock that IP out forever). Redis rather than memory, because with several API replicas each would
keep its own count, and restarts would reset everything. Because the app is behind Nginx, I set `trust proxy` to 1, and Nginx
**overwrites** `X-Forwarded-For`, so clients can't spoof their IP. If Redis is down the limiter fails open (logged).
Login has a stricter separate limit (5/min) against brute force.

### 5. How do you make sure the API doesn't start before the database is ready?

Three layers. (1) MSSQL has a healthcheck (`sqlcmd SELECT 1`) with a `start_period`. (2) The API's `depends_on` uses
`condition: service_healthy`, because plain `depends_on` only waits for the container process to start, and SQL Server takes about 20 s to accept
logins. (3) The API still retries its connections a few times (`retry()` in `server.ts`), because health can blip. We actually see
that in the logs: "redis failed (attempt 1/10)" and then success. The API's own healthcheck checks DB + Redis, and Nginx waits for it.

### 6. How do migrations work? What if two API containers start at the same time?

`.sql` files are numbered. A `_migrations` table records which have run. On startup the runner creates the database if
missing (on `master`, since `CREATE DATABASE` can't run in a transaction), then opens **one transaction**, takes an
exclusive `sp_getapplock`, applies pending files in order, records them, runs the idempotent seed, and commits. A second replica blocks on
the lock, then sees nothing pending. A failure rolls back everything and the container exits non-zero. I tested both a fresh DB
(`001`, `002` applied) and an existing one (`002` applied on top of live data, `001` skipped).

### 7. How is one user prevented from reading another user's data?

Every query includes `WHERE user_id = @userId`, with `userId` taken from the verified JWT and never from the request body or URL.
A request for someone else's row returns 404, not 403, so you can't even confirm it exists. There's a test where Bob tries to
GET and DELETE Alice's row.

### 8. What security measures are in place, and what would you add for real production?

In place: bcrypt password hashes; a constant-time-ish login (dummy hash compare, the same error for an unknown user or a bad password); a JWT with
a 1h expiry and pinned algorithm; zod validation; parameterized SQL; a non-root container; a JSON body limit; DB/Redis on an internal
network with no published ports; secrets only via env (`.dockerignore` excludes `.env`); rate limiting; `textContent` in the UI (no XSS
via descriptions); least-privilege `permissions` in CI.

To add: HTTPS (TLS at Nginx or the load balancer); an app-specific SQL login with only the needed grants instead of `sa`; the token in
an HttpOnly + SameSite cookie with CSRF protection rather than sessionStorage; refresh tokens/revocation; a Content-Security-Policy
(and vendoring Chart.js instead of a CDN); secrets from a secret manager; image scanning (Trivy) and pinning images by digest in CI.

### 9. How does auto-categorization work, and how would you improve it?

It's an ordered list of (category, keywords) compiled into whole-word regexes. The first match wins; more specific rules come first
("uber eats" → Dining before "uber" → Transport). Only positive amounts can be Income. A user's manual choice is stored with
`category_manual = 1` and never overwritten; auto rows are re-categorized when their description changes. A bug I caught: substring
matching labelled "Coca-Cola" as Transport (it contains "ola"), and whole-word matching fixed it.

Improvements: per-user rules learned from their overrides ("you changed 'Joe's' to Dining three times, so make it a rule"), merchant
normalization, rules stored in the DB, or a small ML classifier trained on the overrides, keeping the rules as a fallback.

### 10. How does the CI/CD pipeline work, and how would you deploy the image?

Job 1 (`test`): `npm ci`, lint, typecheck, Jest, build, with npm caching. Job 2 (`e2e`): `docker compose up --build --wait` with
throwaway secrets, then the smoke script through Nginx, logs on failure, and teardown always. Job 3 (`image`): Buildx with the GHA layer
cache. `metadata-action` creates `sha-<commit>` and `latest` tags (lowercase, as GHCR requires). It pushes only on `main`, logging in
with the per-run `GITHUB_TOKEN` and `packages: write`.

To deploy: on a server, swap `build: ./api` for `image: ghcr.io/<owner>/<repo>-api:sha-…`, then `docker compose pull && docker compose up -d`.
The immutable SHA tag means you know exactly what's running, and rolling back means redeploying the previous SHA. Next steps would be a
deploy job (SSH or a platform such as Azure Container Apps or ECS), a managed SQL database instead of a container, and zero-downtime
rollouts behind a load balancer.

---

**Bonus quick ones**

- *Why did a new row's id jump from 36 to 1002?* SQL Server caches IDENTITY values in blocks of 1000, and a restart discards the unused ones.
  IDs are unique, not gap-free. Never use them as a count.
- *Why `DECIMAL(12,2)` and not `FLOAT` for money?* Floats can't represent 0.1 exactly; `DECIMAL` is exact.
- *Why return dates as strings from SQL?* A `DATE` turned into a JS `Date` is UTC midnight, which shows as the previous day in negative-UTC timezones.
- *Why `CMD ["node", …]` and not `npm start`?* So Node is PID 1 and receives SIGTERM, which lets the graceful shutdown run.
