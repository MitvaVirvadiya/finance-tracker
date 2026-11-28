import { Router } from 'express';
import type { HealthCheck } from '../types';

// Runs every dependency check in parallel. Responds 503 if any fails, so Docker marks the container unhealthy.
export function healthRouter(checks: Record<string, HealthCheck>) {
  const router = Router();
  router.get('/', async (_req, res) => {
    const names = Object.keys(checks);
    const results = await Promise.allSettled(names.map((name) => checks[name]()));
    const report: Record<string, string> = {};
    results.forEach((r, i) => (report[names[i]] = r.status === 'fulfilled' ? 'ok' : 'down'));
    const healthy = results.every((r) => r.status === 'fulfilled');
    res.status(healthy ? 200 : 503).json({ status: healthy ? 'ok' : 'degraded', checks: report });
  });
  return router;
}
