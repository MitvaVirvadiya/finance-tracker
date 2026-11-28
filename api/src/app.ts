import express from 'express';
import type { Deps } from './types';
import { healthRouter } from './routes/health';
import { authRouter } from './routes/auth';
import { transactionsRouter } from './routes/transactions';
import { CATEGORIES } from './categorize';
import { requireAuth } from './middleware/auth';
import { rateLimit } from './middleware/rateLimit';
import { errorHandler, notFound } from './middleware/errors';

// Builds the Express app from its dependencies. No I/O happens here, so tests can call it freely.
export function createApp(deps: Deps) {
  const app = express();
  app.set('trust proxy', 1); // exactly one proxy (Nginx) sits in front: req.ip becomes the real client IP
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  const { windowSec, max, loginMax } = deps.rateLimit;
  const store = deps.rateLimitStore;

  // Order matters: /health is registered before the limiter, so Docker's polling is never throttled.
  app.use('/health', healthRouter(deps.healthChecks));
  app.use(rateLimit({ store, name: 'api', windowSec, max }));
  app.use('/auth/login', rateLimit({ store, name: 'login', windowSec, max: loginMax })); // stricter: brute-force guard
  app.use('/auth', authRouter(deps.users, deps.jwtSecret));
  app.get('/categories', (_req, res) => {
    res.json(CATEGORIES);
  });
  app.use('/transactions', requireAuth(deps.jwtSecret), transactionsRouter(deps.transactions));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
