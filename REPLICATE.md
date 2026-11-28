# REPLICATE — rebuild this project from an empty folder

Every command in order. Commands are bash (Git Bash on Windows works). Check after each ✅ before moving on.
For the *contents* of each file, use this repo as reference while you type them yourself. That's how it sticks.

## 0. Tools

1. Install Node.js 22, Docker Desktop (give it ≥ 4 GB RAM), Git.
2. Verify:
   ```bash
   node -v            # v22.x
   docker --version
   docker compose version
   docker info        # must not error → the daemon is running
   ```

## 1. Project skeleton

3. ```bash
   mkdir finance-tracker && cd finance-tracker
   git init
   mkdir -p api/src/routes api/src/middleware api/tests api/migrations nginx web scripts .github/workflows
   ```
4. Create `.gitignore`: `node_modules/`, `dist/`, `coverage/`, `.env`, `*.log`.
5. Write `PLAN.md` (goal, diagram, choices, steps) **before** coding.

## 2. API toolchain

6. ```bash
   cd api
   npm init -y
   npm i express mssql ioredis jsonwebtoken bcryptjs zod
   npm i -D typescript @types/node @types/express @types/jsonwebtoken @types/mssql \
            jest ts-jest @types/jest supertest @types/supertest \
            eslint @eslint/js typescript-eslint globals
   ```
7. Create `tsconfig.json` (`module`/`moduleResolution: nodenext`, `strict`, `isolatedModules`, `rootDir: "."`,
   `outDir: dist`, `types: ["node","jest"]`, include `src` + `tests`).
8. Create `tsconfig.build.json` (extends it, `rootDir: src`, `types: ["node"]`, include only `src`).
9. Create `jest.config.js` (`preset: 'ts-jest'`, `testEnvironment: 'node'`, `roots: ['<rootDir>/tests']`).
10. Create `eslint.config.mjs` (js recommended + typescript-eslint recommended + node/jest globals, ignore `dist`).
11. Add scripts to `package.json`:
    ```json
    "build": "tsc -p tsconfig.build.json", "start": "node dist/server.js", "migrate": "node dist/migrate.js",
    "lint": "eslint .", "typecheck": "tsc --noEmit", "test": "jest"
    ```

## 3. Health first (test-driven)

12. Write `src/types.ts` (interfaces: `UserRepo`, `TransactionRepo`, `RateLimitStore`, `Deps`).
13. Write `src/middleware/errors.ts` (`HttpError`, `notFound`, `errorHandler`).
14. Write `src/routes/health.ts` and `src/app.ts` (`createApp(deps)`, `trust proxy`, `express.json`, `/health`).
15. Write `tests/fakes.ts` (in-memory repos/store + `makeDeps()`) and `tests/health.test.ts`.
16. ```bash
    npm test && npm run typecheck && npm run lint      # ✅ 3 tests pass
    ```

## 4. Features, one at a time (write test → code → run)

17. `src/categorize.ts` + `tests/categorize.test.ts` → `npx jest tests/categorize.test.ts` ✅
18. `src/middleware/auth.ts` (`signToken`, `requireAuth`) + `src/routes/auth.ts` (`POST /login`) + mount in `app.ts`
    + `tests/auth.test.ts` → `npm test` ✅
19. `src/middleware/rateLimit.ts` + `src/redisStore.ts` + mount (after `/health`, before routes)
    + `tests/rateLimit.test.ts` → `npm test` ✅
20. `src/routes/transactions.ts` (zod body, `/summary` before `/:id`) + `GET /categories` + mount behind `requireAuth`
    + `tests/transactions.test.ts` → `npm test` ✅ (45 tests)

## 5. Real adapters

21. `src/config.ts` (`loadConfig()`, required vars).
22. `migrations/001_init.sql` (users, transactions, index) and `migrations/002_category_manual.sql`.
23. `src/db.ts` (`connectDb`, `mssqlUserRepo`, `mssqlTransactionRepo`, parameterized SQL, `OUTPUT INSERTED`).
24. `src/migrate.ts` (`ensureDatabase` on master → transaction + `sp_getapplock` → apply pending → seed).
25. `src/server.ts` (retry → Redis → migrate → pool → `createApp` → listen → SIGTERM handler).
26. ```bash
    npm run typecheck && npm run lint && npm run build && ls dist    # ✅ server.js, migrate.js …
    rm -rf dist
    ```

## 6. Container image

27. Write `api/Dockerfile` (stage `build`: `npm ci` → `npm run build` → `npm prune --omit=dev`;
    stage `runtime`: copy `node_modules`, `dist`, `package.json`, `migrations` with `--chown=node:node`, `USER node`,
    `HEALTHCHECK wget /health`, `CMD ["node","dist/server.js"]`).
28. Write `api/.dockerignore` (`node_modules`, `dist`, `tests`, `.env*`, `.git`, …).
29. ```bash
    docker build -t finance-api:local .
    docker image ls finance-api:local                                  # ✅ ~330 MB
    docker run --rm --entrypoint sh finance-api:local -c whoami         # ✅ node
    cd ..
    ```

## 7. Compose stack

30. Write `nginx/nginx.conf` (`/nginx-health`, `location /api/ { proxy_pass http://api:3000/; X-Forwarded-For $remote_addr }`, static root).
31. Write `docker-compose.yml` (mssql + redis on `backend` (internal), api on both, nginx on `frontend` publishing 8080;
    healthchecks; `depends_on: condition: service_healthy`; volumes `mssql-data`, `redis-data`).
32. Write `.env.example`, then:
    ```bash
    cp .env.example .env
    node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # paste as JWT_SECRET
    # set MSSQL_SA_PASSWORD (strong, no $) and ADMIN_PASSWORD
    docker compose config --quiet && echo valid                         # ✅ valid
    ```
33. Put a placeholder `web/index.html`, then:
    ```bash
    docker compose up -d --build --wait                                 # ✅ 4 × Healthy
    docker compose ps
    docker compose logs api | grep startup                              # ✅ migrations: 001…, 002…
    ```
34. Write `scripts/smoke.sh`, then:
    ```bash
    chmod +x scripts/smoke.sh && ./scripts/smoke.sh                     # ✅ SMOKE TEST PASSED
    ```
35. Prove the limiter, persistence and isolation:
    ```bash
    for i in 1 2 3 4 5 6 7; do curl -s -o /dev/null -w "%{http_code}\n" -H 'Content-Type: application/json' \
      -d '{"email":"admin@example.com","password":"bad"}' http://localhost:8080/api/auth/login; done   # ✅ 401 ×5, then 429
    docker compose down && docker compose up -d --wait                  # ✅ data still there, "migrations: up to date"
    docker compose exec nginx getent hosts mssql || echo isolated       # ✅ isolated
    ```

## 8. The Sheet UI

36. Write `web/index.html` (login view, tiles, two `<canvas>` + table views, sheet table), `web/styles.css`
    (light/dark vars, `[hidden]{display:none!important}`), `web/app.js` (fetch wrapper, render rows, save on change, charts).
37. Open http://localhost:8080 → sign in → add "Spotify -10.99" → category shows `Auto · Entertainment` ✅.
    Edit the description to "Costco" → `Auto · Groceries` ✅. Pick "Health" manually, edit again → stays Health ✅.

## 9. CI/CD

38. Write `.github/workflows/ci.yml` (jobs `test` → `e2e` → `image`; push to GHCR only on `main`).
39. Lint it:
    ```bash
    docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest -no-color .github/workflows/ci.yml   # ✅ no output
    ```
40. Publish:
    ```bash
    git add -A
    git commit -m "Finance tracker: Dockerized Express API + sheet UI"
    gh repo create finance-tracker --private --source=. --push     # or add a remote and `git push -u origin main`
    gh run watch                                                    # ✅ test, e2e, image all green
    docker pull ghcr.io/<your-user>/finance-tracker-api:latest      # ✅ (after `docker login ghcr.io`, if private)
    ```

## 10. Docs

41. README.md, ARCHITECTURE.md, CONCEPTS.md, INTERVIEW.md, and BUILD_LOG.md kept up to date as you go.

## Reset everything

```bash
docker compose down -v --rmi local     # containers, networks, volumes, the locally built image
```
