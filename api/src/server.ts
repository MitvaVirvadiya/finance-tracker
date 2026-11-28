import { loadConfig } from './config';
import { createApp } from './app';
import { connectDb, mssqlTransactionRepo, mssqlUserRepo } from './db';
import { createRedis, redisRateLimitStore } from './redisStore';
import { migrate } from './migrate';

// depends_on: service_healthy gets us most of the way, but a dependency can still blip during startup.
// A short retry loop makes startup robust instead of crash-looping.
async function retry<T>(label: string, fn: () => Promise<T>, attempts = 10, delayMs = 3000): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= attempts) throw err;
      console.warn(`[startup] ${label} failed (attempt ${i}/${attempts}): ${(err as Error).message}`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

async function main() {
  const cfg = loadConfig();

  const redis = createRedis(cfg.redisUrl);
  redis.on('error', (err) => console.error('[redis]', err.message)); // without a listener ioredis logs "Unhandled error event"
  await retry('redis', () => redis.ping());

  const applied = await retry('migrations', () => migrate(cfg));
  console.log(`[startup] migrations: ${applied.length ? applied.join(', ') : 'up to date'}`);

  const pool = await retry('mssql', () => connectDb(cfg.db));

  const app = createApp({
    users: mssqlUserRepo(pool),
    transactions: mssqlTransactionRepo(pool),
    rateLimitStore: redisRateLimitStore(redis),
    healthChecks: {
      db: async () => {
        await pool.request().query('SELECT 1');
      },
      redis: async () => {
        await redis.ping();
      },
    },
    jwtSecret: cfg.jwtSecret,
    rateLimit: cfg.rateLimit,
  });

  const server = app.listen(cfg.port, () => console.log(`[startup] API listening on :${cfg.port}`));

  // `docker stop` sends SIGTERM, then SIGKILL after 10s. Finish in-flight requests and close connections cleanly.
  const shutdown = (signal: string) => {
    console.log(`[shutdown] ${signal} received`);
    server.close(async () => {
      await Promise.allSettled([pool.close(), redis.quit()]);
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[startup] fatal:', err);
  process.exit(1);
});
