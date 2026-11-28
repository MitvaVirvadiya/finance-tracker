// All environment variables are read here, once. Everything else receives plain values.
// It's a function (not a top-level const) so importing this file in tests doesn't throw.

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

const num = (name: string, fallback: number) => Number(process.env[name] ?? fallback);

export function loadConfig() {
  const jwtSecret = required('JWT_SECRET');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');

  return {
    port: num('PORT', 3000),
    jwtSecret,
    redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
    db: {
      server: process.env.DB_HOST ?? 'localhost',
      port: num('DB_PORT', 1433),
      user: process.env.DB_USER ?? 'sa',
      password: required('DB_PASSWORD'),
      database: process.env.DB_NAME ?? 'finance',
    },
    admin: {
      email: (process.env.ADMIN_EMAIL ?? 'admin@example.com').toLowerCase(),
      password: required('ADMIN_PASSWORD'),
    },
    rateLimit: {
      windowSec: num('RATE_LIMIT_WINDOW_SEC', 60),
      max: num('RATE_LIMIT_MAX', 100),
      loginMax: num('RATE_LIMIT_LOGIN_MAX', 5),
    },
  };
}

export type Config = ReturnType<typeof loadConfig>;
export type DbConfig = Config['db'];
