# Concepts, in plain language

Each concept has a one-line definition, an analogy, and where it shows up in this project.

---

## Docker

### Image vs. container

- **Image** = a read-only *template*: a filesystem snapshot (OS files, Node, your `dist/`) plus metadata (which user,
  which command, which port).
- **Container** = a *running instance* of an image: the image's files, plus a thin writable layer on top, plus a process.

**Analogy:** an image is a **class**, a container is an **object** (`new`). Or: an image is a frozen meal in the freezer,
a container is that meal heated up on your plate. You can heat up many plates from the same recipe, and eating one
doesn't change the frozen one.

**Here:** `docker build` produced the image `finance-api:local`. `docker compose up` created the container `finance-tracker-api-1` from it.
Delete the container and the image is untouched. Run `docker compose up` again and you get a fresh container.

### Layers

Every `FROM`, `COPY` and `RUN` instruction in a Dockerfile produces a **layer**, a diff of filesystem changes. An image is a stack
of layers. Layers are **cached** and **shared**: if nothing that went into a layer changed, Docker reuses it.

**Analogy:** transparent sheets on an overhead projector, stacked. To change sheet 3 you must redo sheets 3, 4, 5…
but sheets 1–2 stay as they are.

**Here:** in `api/Dockerfile` we `COPY package*.json` and `RUN npm ci` **before** `COPY src`. Editing a `.ts` file
only invalidates the layers from `COPY src` on, so the slow `npm ci` layer comes from cache.
See them yourself: `docker history finance-api:local`.

Rule of thumb: **order instructions from least to most frequently changing.**

### Multi-stage builds, and why they help

A Dockerfile can have several `FROM` lines. Each starts a new **stage**. A later stage can `COPY --from=<earlier stage>`
just the files it wants. **Only the last stage becomes the image.**

**Analogy:** a restaurant kitchen vs. the plate. The kitchen (build stage) has knives, flour, pans and scraps. The
customer (production) gets only the plate (runtime stage).

**Why it helps (measured on this project):**

| | Size | Contains |
|---|---|---|
| build stage (what a single-stage image would ship) | 550 MB | TypeScript, Jest, ESLint, `src/`, devDependencies |
| runtime stage (what we ship) | **333 MB** | `dist/`, production `node_modules`, `migrations/` |

1. **Smaller** → faster pulls and deploys, cheaper storage.
2. **Safer** → fewer packages means fewer CVEs, and no compiler for an attacker to use.
3. **Cleaner** → there's no chance of shipping source maps, test fixtures, or a stray `.env`.

### Networks

Containers on the same Docker **network** can reach each other **by service name** (Docker runs a small DNS server).
Containers on different networks can't see each other at all.

**Analogy:** office floors. People on the same floor can walk over and talk to each other by name. Different floors need the stairs, and
if there are no stairs, they can't talk at all.

**Here:** two networks.
- `frontend`: nginx + api
- `backend` (`internal: true`): api + mssql + redis, with no route to the internet

The API is on both, so it's the only bridge. We verified it: from the nginx container, `getent hosts mssql` → *cannot resolve*.
That's why the API connects to `DB_HOST=mssql`, not `localhost`. Inside a container, `localhost` means *that container itself*.

**Publishing a port** (`ports: "8080:80"`) is a separate thing: it opens a door from **your host** into a container.
Only nginx has one.

### Volumes

A container's writable layer is deleted together with the container. A **named volume** is storage managed by Docker that
lives outside any container and gets mounted into one.

**Analogy:** a container is a hotel room (cleaned out when you check out); a volume is a storage unit you keep renting.
Any room you stay in later can have your stuff brought in.

**Here:** `mssql-data:/var/opt/mssql` and `redis-data:/data`. We tested it: `docker compose down` then `up` → still 36 rows,
and migrations reported "up to date". `docker compose down -v` deletes the volumes (and the data).

A **bind mount** (`./web:/usr/share/nginx/html:ro`) maps a host folder instead. It's great in development because edits show up instantly.
`:ro` = read-only.

### Healthchecks and `depends_on: condition: service_healthy`

A **healthcheck** is a command Docker runs periodically inside the container. Exit code 0 = healthy.
Plain `depends_on` waits only until a container **has started**. `condition: service_healthy` waits until it's **ready**.

**Analogy:** "the restaurant's lights are on" vs. "the kitchen is taking orders."

**Here:** SQL Server's process starts in about 1 s but accepts logins only after about 20 s. Without the health condition, the API
would crash-loop at startup.

### `.env` files and environment variables

Configuration that differs per environment (passwords, secrets, ports) comes from env vars, not from code or the image.
Compose automatically reads `./.env` and substitutes `${VAR}` in `docker-compose.yml`. `${VAR:?message}` makes compose
refuse to start when the variable is unset. `.env` is git-ignored; `.env.example` is the committed template.

### PID 1 and signals

`docker stop` sends `SIGTERM` to the container's main process (PID 1), waits 10 s, then sends `SIGKILL`. With `CMD ["node", "dist/server.js"]`,
Node *is* PID 1 and our `process.on('SIGTERM')` closes the HTTP server and DB pool cleanly. With `CMD npm start`, npm would
be PID 1 and might not forward the signal.

### Non-root user

By default a container runs as root. If the app is exploited, the attacker is root inside the container, which makes
escaping or tampering easier. `USER node` (uid 1000) limits the damage.

---

## Backend concepts

### Reverse proxy (Nginx)

A server that receives client requests and forwards them to internal servers.
**Analogy:** a receptionist. Visitors only ever meet the receptionist, who routes them to the right office.
It gives you one public port, static file serving, TLS termination, and the ability to add more API containers behind it later.

### JWT (JSON Web Token)

A signed string `header.payload.signature`. The server signs `{sub: "1", email, exp}` with a secret; later it verifies
the signature instead of looking up a session.
**Analogy:** a wristband at a festival. Staff check that the wristband is genuine (signature) and not expired. They don't
phone the ticket office for every person.
Trade-off: you can't easily revoke one token before it expires (keep expiry short, or keep a denylist in Redis).

### bcrypt

A deliberately **slow** hashing function with a built-in salt, used for passwords. Slow is the point: guessing billions of
passwords becomes impractical. Cost factor 10 ≈ 2^10 rounds.

### Rate limiting (fixed window)

Count requests per client per time window and reject with **429** past a limit.
**Analogy:** a turnstile that lets 5 people through per minute per ticket.
**Here:** Redis key `rl:login:<ip>`. `INCR` counts, `EXPIRE NX 60` starts a 60 s timer on the first hit, and `MULTI` makes the pair atomic.
Redis (not a JS `Map`) so all API replicas share one count.
Fixed-window weakness: a burst at 0:59 plus another at 1:01 lets through 2× the limit. Sliding-window or token-bucket algorithms smooth that out.

### Migrations

Versioned, ordered schema changes (`001_init.sql`, `002_category_manual.sql`) applied once each and recorded in a
table (`_migrations`). **Analogy:** git commits for your database schema. You never rewrite an applied one; you add a new one.
**Here:** it runs on startup inside one transaction, with `sp_getapplock` so two replicas can't both run it.

### Seeding

Inserting starter data (admin user + demo transactions). Must be **idempotent**: running it twice changes nothing.

### Parameterized queries

The SQL text and the values travel separately (`WHERE id = @id` + `.input('id', sql.Int, 5)`). The database never parses the
values as SQL, which makes SQL injection impossible.

### Dependency injection

Code receives its collaborators (`createApp(deps)`) instead of creating them (`new Redis()` inside a route).
**Analogy:** a phone charger with a standard plug. The phone doesn't care which socket you plug into.
That's why tests can pass fakes and production passes MSSQL/Redis.

### Fail open vs. fail closed

When a safety dependency (Redis) is down: **fail open** = allow the request (keeps the app up); **fail closed** = reject it
(safer, but an outage of Redis becomes an outage of everything). Our limiter fails open and logs the error.

---

## CI/CD concepts

### CI pipeline

On every push or PR, a fresh machine checks out the code and runs `lint → typecheck → test → build`. If anything fails, the PR is red.
**Analogy:** an automatic inspector at the factory door. Nothing goes out without passing.

### Container registry (GHCR)

A server that stores images, the way npm stores packages. `docker push ghcr.io/owner/repo-api:sha-abc1234` uploads; any server
can then `docker pull` the exact same bytes. Tag `:sha-…` is immutable and traceable to a commit. `:latest` is a moving pointer.

### `GITHUB_TOKEN`

A short-lived token GitHub creates for each workflow run. With `permissions: packages: write`, it can push to GHCR, so there's
no personal token to create or leak.
