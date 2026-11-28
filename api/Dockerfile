# syntax=docker/dockerfile:1

# ---------- Stage 1: build ----------
# Has the full toolchain: devDependencies, TypeScript compiler, source. None of this ships.
FROM node:22-alpine AS build
WORKDIR /app

# Copy only the manifests first: this layer (and the slow `npm ci`) is cached until dependencies change.
COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build \
 && npm prune --omit=dev

# ---------- Stage 2: runtime ----------
# Starts from a clean base. Only compiled JS + production node_modules are copied in.
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

# The official node image ships a non-root "node" user (uid 1000). --chown so it owns its files.
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node migrations ./migrations

USER node
EXPOSE 3000

# busybox wget is already in alpine, so we don't need to install curl.
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

# Exec form (JSON array): node is PID 1 and receives SIGTERM directly → graceful shutdown works.
CMD ["node", "dist/server.js"]
