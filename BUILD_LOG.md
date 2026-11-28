# BUILD LOG

Each step: what was built, why, key code, how to run/test it, common errors. Real command output is pasted where it matters.

---

## Step 1 — Scaffold the API + `/health`

**What:** `api/` package with TypeScript, ESLint (flat config), Jest + ts-jest, and the first route `GET /health`.

**Why:** Get the toolchain (build, lint, test) green before writing any features, so every later step is checked by it.
`/health` comes first because Docker and Nginx both depend on it later.

**Key code**

- `src/types.ts` — the *interfaces* the HTTP layer depends on (`UserRepo`, `TransactionRepo`, `RateLimitStore`, `Deps`).
  Routes never import `mssql` or `ioredis` directly.
- `src/app.ts` — `createApp(deps)` builds the Express app from injected dependencies. It does no I/O, so a test can
  call it a thousand times. `app.set('trust proxy', 1)` makes `req.ip` the real client IP behind Nginx (this matters for the rate limiter).
- `src/routes/health.ts` — runs every check with `Promise.allSettled` (one failure doesn't hide another) and
  returns `200 {status:'ok'}` or `503 {status:'degraded'}`. Docker's healthcheck relies on that status code.
- `src/middleware/errors.ts` — single error handler: `ZodError` → 400, `HttpError` → its status, anything else → 500.
  Express 5 forwards rejected promises from async handlers here automatically.
- `tests/fakes.ts` — in-memory repos + store implementing the same interfaces. `makeDeps()` assembles them.

**Run / test**

```bash
cd api
npm test          # jest
npm run typecheck # tsc --noEmit
npm run lint      # eslint .
npm run build     # tsc -p tsconfig.build.json → dist/
```

Real output:

```
Test Suites: 1 passed, 1 total
Tests:       3 passed, 3 total
```

**Common errors (I hit the first two)**

- `TS5011: The common source directory ... 'rootDir' setting must be explicitly set` — TypeScript 6 requires an
  explicit `rootDir` when `outDir` is set. Fix: `"rootDir": "."` in tsconfig.json and `"rootDir": "src"` in tsconfig.build.json.
- `ts-jest TS151002: hybrid module kind ... isolatedModules` — with `module: nodenext`, set `"isolatedModules": true`.
  This requires `import type` for type-only imports.
- Tests can't find `describe`/`expect` types — TS 6 no longer auto-includes every `@types/*`; list them: `"types": ["node","jest"]`.
- Two tsconfigs: `tsconfig.json` (src + tests, used by the editor/jest/typecheck) and `tsconfig.build.json` (src only → dist).
  Without the split, test files end up inside the Docker image.

---

## Step 2 — Auto-categorizer

**What:** `src/categorize.ts` — `categorize(description, amount)` → one of 10 categories.

**Why:** "Auto-categorized spending" is the core feature. A pure function (no I/O) is easy to test and to explain in an interview.

**Key code**

```ts
const MATCHERS = RULES.map(([category, keywords]) =>
  [category, new RegExp(`\b(${keywords.join('|')})s?\b`, 'i')]);
```

- Rules are an **ordered** list, and the first match wins. `Dining` (with "uber eats") comes before `Transport` (with "uber").
- `\b...\b` is a **whole-word** match. My first version used `text.includes(k)`, which labelled "Coca-Cola" as
  Transport because it contains "ola". A test now pins that bug.
- Sign check: only `amount > 0` can be Income; an unmatched positive amount defaults to Income, an unmatched debit to Other.
- The API runs this on create/update **only when the client doesn't send a category**, so a manual override always wins.

**Run / test:** `cd api && npx jest tests/categorize.test.ts --verbose` → `Tests: 15 passed, 15 total`

**Common errors**

- Rule order bugs ("UBER EATS" → Transport): put more specific rules first and add a test for each overlap.
- Building a RegExp from user-editable keywords: escape special chars (`.`, `*`, `+`) if you ever load rules from the DB.

---

## Step 3 — JWT login + `requireAuth`

**What:** `POST /auth/login` (email + password → signed JWT, 1h expiry) and a `requireAuth` middleware guarding `/transactions`.

**Why:** The API must know *which user* owns each transaction. A JWT is stateless: the server checks the signature
and doesn't need a session lookup in Redis or the DB.

**Key code**

- `routes/auth.ts`: zod parses `{email, password}` (and lowercases the email), then the route calls `bcrypt.compare` against the stored hash.
  If the user doesn't exist, it compares against `DUMMY_HASH` anyway, so unknown-user and wrong-password take the same time
  and return the **same** message. Otherwise an attacker could learn which emails are registered.
- `middleware/auth.ts`: reads `Authorization: Bearer <token>` and calls `jwt.verify(token, secret, { algorithms: ['HS256'] })`.
  Pinning the algorithm blocks "alg confusion" tricks. On success it sets `req.user = { id, email }`.
- `declare module 'express-serve-static-core'` adds `user` to Express's `Request` type (TypeScript declaration merging).

**Run / test:** `cd api && npm test`

```
Test Suites: 3 passed, 3 total
Tests:       26 passed, 26 total
```

**Common errors**

- `401` with a valid-looking token: the API and the token were signed with different `JWT_SECRET`s (e.g. after you changed `.env`, old tokens die).
- `jwt malformed`: the client sent `Bearer undefined` because the token wasn't stored. Check localStorage in the browser.
- Forgetting `subject` is a **string** in JWT (`sub: "1"`), so convert it with `Number(payload.sub)`.

---

## Step 4 — Redis-backed rate limiter

**What:** `middleware/rateLimit.ts` (fixed-window limiter with a pluggable store) and `redisStore.ts` (the Redis store).
There are two limiters: a general `api` limiter (default 100 req/min per IP) and a stricter `login` limiter (default 5/min per IP).

**Why Redis and not a `Map` in memory?** Run 3 API containers and each would have its own Map, so a client
would get 3× the limit, and a restart would reset every count. Redis is shared and survives API restarts.

**Key code**

```ts
const results = await redis.multi().incr(key).expire(key, windowSec, 'NX').exec();
```

- `INCR` creates the key at 1 or adds 1. `EXPIRE ... NX` (Redis 7+) sets the TTL **only if none exists**, so the window
  starts at the first hit. `MULTI/EXEC` runs both atomically, so a crash between them can't leave a key without a TTL (a key that would block that IP forever).
- Key = `rl:<name>:<req.ip>`. `req.ip` is correct only because of `app.set('trust proxy', 1)`. Without it, every
  request appears to come from Nginx's container IP and *all users share one counter*.
- **Fail open**: if Redis throws, log it and let the request through. Availability beats strict limiting for this app.
  (For a login limiter on a bank you might choose fail **closed**. It's a deliberate trade-off.)
- Response headers `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After` tell clients what's going on.

**Run / test:** `cd api && npm test` → `Tests: 30 passed, 30 total`. The real Redis path is tested in Step 8 with curl.

**Common errors**

- Everyone gets 429 at once → missing `trust proxy`, or Nginx not sending `X-Forwarded-For`.
- `ERR syntax error` on `EXPIRE ... NX` → Redis older than 7. The compose file pins `redis:7-alpine`.
- `Stream isn't writeable and enableOfflineQueue options is false` → Redis isn't connected yet. Wait for `ready` at startup (server.ts does).

---

## Step 5 — Transactions CRUD + summary

**What:** `routes/transactions.ts` with `GET /transactions`, `GET /transactions/summary`, `GET/PUT/DELETE /transactions/:id`,
`POST /transactions`, plus a public `GET /categories` for the sheet's dropdown.

**Why:** This is the "one MSSQL CRUD resource". Transactions are the sheet's rows; `summary` feeds the charts.

**Key code**

- **zod schema** = validation + types in one place: `z.iso.date()` for `YYYY-MM-DD`, `amount` must be a non-zero
  number (the string `"12"` is rejected) and is rounded to 2 decimals to match `DECIMAL(12,2)`, and `category` is an optional enum.
- `parseBody()` fills in `category ?? categorize(description, amount)`, so **auto-categorizing happens on the server**
  for create *and* update, and an explicit category is respected.
- **Per-user scoping**: every repo call takes `req.user.id`. Bob asking for Alice's row gets **404, not 403**,
  so he can't even confirm the row exists.
- `/summary` is registered **before** `/:id`, or Express would try to parse "summary" as an id.
- `POST` returns `201` + a `Location` header; `DELETE` returns `204` with no body (REST conventions).

**Run / test:** `cd api && npm test`

```
Test Suites: 5 passed, 5 total
Tests:       42 passed, 42 total
```

**Common errors**

- `400 Validation failed` from the UI: the HTML number input sends a string. Use `Number(input.value)` before `JSON.stringify`.
- `GET /transactions/summary` → 400 "id expected number": route order. `/summary` must come before `/:id`.

---

## Step 6 — Real adapters: MSSQL, Redis, migrations + seed, server entry

**What:**
- `config.ts` — reads every env var once and fails fast if `JWT_SECRET` (≥32 chars), `DB_PASSWORD` or `ADMIN_PASSWORD` is missing.
- `db.ts` — MSSQL connection pool + `mssqlUserRepo` / `mssqlTransactionRepo` implementing the Step 1 interfaces.
- `migrations/001_init.sql` — `users`, `transactions`, an index on `(user_id, txn_date DESC)`.
- `migrate.ts` — creates the DB if missing, applies pending `.sql` files in order, records them in `_migrations`, and seeds an admin user + 3 months of demo data.
- `server.ts` — the only file that does real I/O at startup: connect Redis → migrate → connect pool → `createApp(...)` → listen. It also shuts down gracefully on SIGTERM.

**Why this shape:** `app.ts` stays pure (tests) and `server.ts` is the composition root (production). Swapping MSSQL
for Postgres later would mean writing a new `db.ts` without touching any route.

**Key code**

- **Parameterized queries**: `.input('amount', sql.Decimal(12,2), t.amount)` + `@amount` in SQL. Values never get
  concatenated into SQL text, which blocks SQL injection.
- `OUTPUT INSERTED.*` returns the created/updated row in one round trip.
- `CONVERT(char(10), txn_date, 23)` returns `'2026-11-03'` as a string. Otherwise the driver gives a JS `Date` at UTC midnight,
  which a browser in UTC−5 renders as the previous day.
- **Migration safety**: the whole run is one transaction guarded by `sp_getapplock`, so two API replicas starting together can't
  both apply `001_init.sql`. If any statement fails, everything rolls back and the container exits non-zero (Docker restarts it).
- **Idempotent seed**: "insert admin if missing" can run on every boot.
- **`retry()`** around Redis/MSSQL: `depends_on: service_healthy` covers most of it, but a short retry loop absorbs blips.

**Run / test:** `cd api && npx tsc --noEmit && npm run lint && npm run build` → clean, `dist/` contains `server.js`, `migrate.js`, ….
The real end-to-end test happens in Step 8 (it needs MSSQL running).

**Common errors**

- `Login failed for user 'sa'` → `DB_PASSWORD` doesn't match `MSSQL_SA_PASSWORD`. Both come from the same `.env` value in compose.
  **Note:** MSSQL sets the SA password only when the volume is first created. If you change it later, run `docker compose down -v`.
- `self signed certificate` → set `trustServerCertificate: true` (dev only).
- `Incorrect syntax near 'GO'` → `GO` is a sqlcmd/SSMS separator, not T-SQL. This runner sends a file as one batch, so don't use `GO`.
- `Cannot find module '../migrations'` inside Docker → the Dockerfile must `COPY migrations ./migrations` next to `dist/`.

---

## Step 7 — Multi-stage Dockerfile + .dockerignore

**What:** `api/Dockerfile` with a `build` stage (npm ci, tsc, prune) and a `runtime` stage (dist + prod node_modules, non-root, healthcheck).

**Why:** The image you ship should contain what it needs *to run*, not what it needed *to build*.

**Key code**

- `COPY package.json package-lock.json ./` → `RUN npm ci` **before** `COPY src`. Docker caches each layer, so editing a
  `.ts` file reuses the cached `npm ci` layer and rebuilds take seconds.
- `npm prune --omit=dev` after the build removes TypeScript/Jest/ESLint from `node_modules`.
- `COPY --from=build --chown=node:node` + `USER node` → the process isn't root. If someone exploits the app, they
  can't write outside `/app` or install packages.
- `CMD ["node", "dist/server.js"]` (exec form) makes `node` PID 1, so it receives `SIGTERM` from `docker stop`.
  With `CMD npm start` the signal goes to npm, and the graceful shutdown in server.ts may never run.
- `.dockerignore` excludes `node_modules`, `.env`, `tests`, `.git`, which keeps the context small and secrets out of layers.

**Run / test (real output)**

```bash
docker build -t finance-api:local api
docker image ls finance-api:local                 # runtime image: 333MB
docker build --target build -t finance-api:buildstage api
docker image ls finance-api:buildstage            # build stage:   550MB  (what a single-stage image would ship)
docker run --rm --entrypoint sh finance-api:local -c 'whoami'   # → node  (uid=1000)
docker history finance-api:local                  # see each layer's size
```

So the multi-stage build saves ~217MB (−39%). Most of the remaining size is the Node runtime (~150MB) and the `mssql`/`tedious` dependencies (~79MB).

**Common errors**

- `npm ci` fails with "package-lock.json not found" → the lockfile is missing or ignored. Commit it, and don't put it in `.dockerignore`.
- `EACCES: permission denied` at runtime → files copied without `--chown`, and the app tries to write to them as `node`.
- An image that's suspiciously huge → check `.dockerignore` (a host `node_modules` sneaking in), then `docker history`.
- Leftover empty `@jest`, `@eslint` dirs in `node_modules` after `npm prune` are harmless (4 KB each). I checked them with `du -sh`.

---

## Step 8 — docker-compose: MSSQL + Redis + API + Nginx

**What:** `docker-compose.yml` (4 services, healthchecks, 2 named volumes, 2 networks), `nginx/nginx.conf`,
`.env.example` → `.env`, and `scripts/smoke.sh` (an end-to-end curl test).

**Why:** One command brings up the whole system in the right order, the same way on every machine.

**Key code**

- **Health-gated startup**: `api.depends_on.mssql.condition: service_healthy`. Plain `depends_on` only waits for the
  container to *start*, but SQL Server needs ~20s after that to accept logins.
- **MSSQL healthcheck**: `sqlcmd ... -C -b -Q 'SELECT 1'`. `$$MSSQL_SA_PASSWORD` uses `$$` so *compose* doesn't substitute it
  and the container's shell does. `start_period: 30s` gives SQL Server time to boot.
- **Networks**: `backend` is `internal: true` (no internet, not reachable from Nginx); `frontend` holds Nginx + API.
  The API is the only service on both. Only Nginx publishes a port (`8080:80`).
- **Nginx**: `proxy_pass http://api:3000/;`. The trailing `/` strips `/api`. `X-Forwarded-For $remote_addr` *overwrites*
  the header, so a client can't spoof its IP to dodge the rate limiter.
- **Volumes**: `mssql-data:/var/opt/mssql`, `redis-data:/data`. They outlive containers.
- **.env**: compose auto-loads `./.env` for `${VAR}` substitution. `${JWT_SECRET:?msg}` makes compose **refuse to start** if it's unset.

**Run / test (real output)**

```bash
cp .env.example .env            # then edit secrets
docker compose up -d --build --wait
docker compose ps
```
```
SERVICE   STATUS                    PORTS
api       Up 20 seconds (healthy)   3000/tcp
mssql     Up 27 seconds (healthy)
nginx     Up 14 seconds (healthy)   0.0.0.0:8080->80/tcp
redis     Up 27 seconds (healthy)
```
API log on first boot (the retry absorbed Redis not being connected yet):
```
[startup] redis failed (attempt 1/10): Stream isn't writeable and enableOfflineQueue options is false
[startup] migrations: 001_init.sql
[startup] API listening on :3000
```
`./scripts/smoke.sh` (abridged):
```
== GET /health                       {"status":"ok","checks":{"db":"ok","redis":"ok"}}
== POST /auth/login (wrong password)  status 401
== GET /transactions (seeded rows)    36 rows; first: {"id":36,"date":"2026-11-26","description":"CVS Pharmacy","amount":-14.2,"category":"Health"}
== POST /transactions                 {"id":37,"date":"2026-11-20","description":"UBER EATS late dinner","amount":-23.46,"category":"Dining"}
== PUT (override)                     {..."category":"Entertainment"}
== DELETE → 204, then GET → 404
SMOKE TEST PASSED
```
Real Redis rate limiter (login limit 5/min, 2 already used by the smoke test):
```
attempt 1: 401  remaining=2
attempt 2: 401  remaining=1
attempt 3: 401  remaining=0
attempt 4: 429  remaining=0
```
Persistence + idempotent migrations: `docker compose down` (no `-v`) → `up` again:
```
volume kept: finance-tracker_mssql-data
[startup] migrations: up to date
rows after restart: 36
```
Network isolation:
```
nginx → mssql:  cannot resolve (isolated)
nginx → api:    172.20.0.2  api
backend → internet: wget: bad address 'example.com'  (internal network)
```

**Fix made during this step:** the 400 body included zod's internal date regex. `errors.ts` now returns only `{path, message}` per issue.

**Common errors**

- `mssql` never healthy, and the logs say "password does not meet requirements" → choose a stronger `MSSQL_SA_PASSWORD`.
- `mssql` exits with code 137 → out of memory. SQL Server needs ≥2GB; raise Docker Desktop's memory.
- Changed `MSSQL_SA_PASSWORD` and now get "Login failed" → the old password lives in the volume. Run `docker compose down -v` (deletes data).
- `/opt/mssql-tools18/bin/sqlcmd: not found` → older image tags use `/opt/mssql-tools/bin/sqlcmd` (without `-C`).
- Nginx `502 Bad Gateway` → the API is down or restarting. Run `docker compose logs api`. After an API restart, Nginx may still hold
  the old container IP. `docker compose restart nginx`, or use `resolver 127.0.0.11` + a variable in `proxy_pass`.
- Port 8080 already in use → set `NGINX_PORT=8081` in `.env`.
- `while read k; do docker compose exec ...; done` processes only one line → `exec` reads the loop's stdin. Use `exec -T ... < /dev/null`.

---

## Step 9 — The Sheet UI + charts (and three bugs the browser test caught)

**What:** `web/index.html`, `web/styles.css`, `web/app.js`. Login → three "this month" tiles → two charts with a table view each →
an editable transactions sheet (new-row at top, edit any cell, delete). Nginx serves it with no build step.

**Why vanilla JS:** the project is about the API and containers. A framework would add a build pipeline and a second Dockerfile.

**Key code**

- `api(path, opts)` — one fetch wrapper: adds `Authorization: Bearer`, logs out on 401, and turns zod issues into a readable message.
- The token is kept in **sessionStorage** (cleared when the tab closes). Any XSS could still read it; the stronger option is an
  `HttpOnly` cookie set by the API, which needs CSRF protection. That's the trade-off to explain in interviews.
- **Rows save on `change`** (blur/enter) with `PUT`. Category `''` ("Auto") is *omitted* from the body → the server categorizes.
- Charts (Chart.js), chosen with the dataviz rules:
  - *Spending by category* = magnitude across 8–9 categories → **sorted horizontal bars, one hue**, no legend.
    (A doughnut with 9 colours would exceed the 8 safe categorical colours, and angles are hard to compare.)
  - *Income vs. spending by month* = 2 series, both dollars → **grouped bars on one axis** + legend.
  - The palette was validated with the dataviz script in both modes. Light-mode orange is 2.88:1 on white (WARN), so each chart
    has a **Table view** with exact numbers.
- All DOM text uses `textContent` / `new Option(...)`, never `innerHTML`, so a description like `<img onerror=...>` can't run script.

**Bugs found by actually driving the UI in Chromium (Playwright), and their fixes**

1. *"Spotify Premium" saved as Other.* I built `<option>`s in a temp `<select>` and **moved** them into the real one; each move
   auto-selected the next option, so "Other" (the last one) ended up selected and was sent as a manual category.
   Fix: `fillCategories(sel)` fills in place and sets `sel.value = ''` explicitly.
2. *Editing an auto row's description didn't re-categorize.* The DB couldn't tell an auto category from a manual one.
   Fix: **migration `002_category_manual.sql`** adds a `category_manual BIT` column. The API sets it from "was `category` sent?",
   and the UI shows `Auto · Groceries` for auto rows. This was also a real test of the migration runner on a DB that already had data:
   ```
   [startup] migrations: 002_category_manual.sql
   001_init.sql            2026-11-28 09:26:46
   002_category_manual.sql 2026-11-28 09:32:57
   ```
3. *Login card still showing after login, and axis labels rotated.* `.login { display: grid }` overrides the `hidden` attribute
   → added `[hidden] { display: none !important; }`. Axis ticks now use compact currency (`$4.5K`).

**Run / test:** open http://localhost:8080 (admin@example.com / your `ADMIN_PASSWORD`). The Playwright run (real output):
```
[light] status after add: Added · Spotify Premium → Entertainment
[light] new row select shows: Auto · Entertainment
[light] auto row after edit: Saved · Costco wholesale → Groceries | select: Auto · Groceries
[light] manual row after edit: Saved · Costco pharmacy counter → Health | select: Health
[light] after reload select: Health
[light] validation status: amount: amount cannot be 0
[light] charts drawn: 2      [dark] charts drawn: 2
```
(The only console errors were the 401/400 responses the test provoked on purpose.)

**Common errors**

- Every login returns 429 while testing → that's the 5/min login limiter. Wait a minute, or
  `docker compose exec redis sh -c "redis-cli --scan --pattern 'rl:*' | xargs -r redis-cli del"`.
- Charts blank → Chart.js loads from a CDN; offline machines need it vendored into `web/`.
- UI changes not showing → `web/` is bind-mounted, so just hard-refresh (Ctrl+F5). No rebuild needed.
- Lesson on migrations: rows that existed before `002` got `category_manual = 0` by default. A default is a guess about old data.
  When the right value is knowable, add a backfill `UPDATE` in the same migration.

---

## Step 10 — GitHub Actions: lint, test, e2e, build, push to GHCR

**What:** `.github/workflows/ci.yml` with three jobs:

1. `test`: `npm ci` → `lint` → `typecheck` → `jest --ci` → `build`. No Docker; uses the fakes; about 1 min.
2. `e2e` (needs test): writes a throwaway `.env`, `docker compose up --build --wait`, runs `scripts/smoke.sh`, dumps logs on
   failure, and always runs `down -v`.
3. `image` (needs both): `metadata-action` computes tags (`sha-<short>`, plus `latest` on main), and `build-push-action` builds `./api`
   with the GHA layer cache. **It pushes only for pushes to `main`**; PRs just prove the image builds.

**Why:** every PR is checked by the same commands you run locally, and `main` always produces a pullable image tagged with the commit SHA.

**Key code**

- `permissions: contents: read` at the top, `packages: write` only on the `image` job (least privilege).
- `password: ${{ secrets.GITHUB_TOKEN }}`: the built-in per-run token, so there's no PAT to create.
- `concurrency: cancel-in-progress` saves minutes when you push twice in a row.
- `cache: npm` in setup-node + `cache-from/to: type=gha` for Docker layers make repeat runs much faster.
- Action versions were checked against their real tags (`git ls-remote --tags`): checkout@v7, setup-node@v7,
  setup-buildx@v4, login@v4, metadata@v6, build-push@v7.

**Run / test (what I could verify without pushing to GitHub)**

```bash
# 1. Static check of the workflow (also shellchecks every run: block)
docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest -no-color .github/workflows/ci.yml
#  → no output = no issues

# 2. The test job, reproduced in a clean Linux node:22 container
cd api && tar --exclude=node_modules --exclude=dist -cf - . | docker run --rm -i node:22 bash -c \
  'mkdir /app && cd /app && tar -xf - && npm ci && npm run lint && npm run typecheck && npm test -- --ci && npm run build'
#  → Tests: 45 passed, 45 total   CI TEST JOB: PASSED

# 3. The e2e job: a brand-new stack under another project name, fresh volumes, port 8081
docker compose -p ft-ci --env-file ci.env up -d --build --wait     # real 0m34s, all 4 Healthy
ENV_FILE=ci.env ./scripts/smoke.sh                                 # SMOKE TEST PASSED
#  [startup] migrations: 001_init.sql, 002_category_manual.sql    ← from zero, in order
docker compose -p ft-ci --env-file ci.env down -v
```

**Not verified here:** an actual run on GitHub's runners and the push to GHCR. Both need the repo on GitHub.
After your first push to `main`, check the **Actions** tab, then **Packages** on your profile. The first time, you may need to link
the package to the repo (Package settings → "Manage Actions access").

**Common errors**

- `denied: installation not allowed to Create organization package` / `403` on push → missing `permissions: packages: write`,
  or (for org repos) the org's package settings block Actions.
- `invalid reference format: repository name must be lowercase` → don't build `ghcr.io/${{ github.repository }}` by hand
  if your username has capitals. `metadata-action` lowercases it for you.
- The e2e job times out on `mssql` → the runner is short on memory, or the SA password in the CI `.env` is too weak.
- `npm ci` fails in CI but `npm install` works locally → the lockfile is out of date. Run `npm install` and commit `package-lock.json`.
- `./scripts/smoke.sh: Permission denied` → a repo committed from Windows loses the +x bit. The workflow calls `bash scripts/smoke.sh`, which avoids it (or run `git update-index --chmod=+x scripts/smoke.sh`).

---

## Step 11 — Docs + final verification

**What:** README, ARCHITECTURE, REPLICATE, CONCEPTS, INTERVIEW.

**Final check, run after every change was in (real output):**
```
Test Suites: 5 passed, 5 total
Tests:       45 passed, 45 total
LINT+TYPECHECK OK
api: Up 16 seconds (healthy)
mssql: Up 18 minutes (healthy)
nginx: Up 11 seconds (healthy)
redis: Up 18 minutes (healthy)
SMOKE TEST PASSED
CI TEST JOB: PASSED   (clean node:22 Linux container)
ACTIONLINT: no issues
```

**Still unverified:** the workflow running on GitHub itself and the push to GHCR (that needs the repo on GitHub).

---

## Step 12 — First real run on GitHub Actions (2026-11-28)

Pushing failed at first: `refusing to allow an OAuth App to create or update workflow .github/workflows/ci.yml without workflow scope`.
Fix: `gh auth refresh -h github.com -s workflow` (one-time browser approval), then `git push -u origin main`.

Run 46133726142 on `main` (real output of `gh run view`):
```
success
test: success
e2e: success     (full compose stack + smoke test on GitHub's ubuntu runner, 1m12s)
image: success   (Build (and push on main) to GHCR, 1m5s)
```
The "Still unverified" item from Step 11 is now verified.
