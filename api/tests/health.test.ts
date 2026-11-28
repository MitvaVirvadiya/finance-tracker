import request from 'supertest';
import { createApp } from '../src/app';
import { makeDeps } from './fakes';

describe('GET /health', () => {
  it('returns 200 when all dependencies are up', async () => {
    const res = await request(createApp(makeDeps())).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', checks: { db: 'ok', redis: 'ok' } });
  });

  it('returns 503 and names the failing dependency', async () => {
    const deps = makeDeps({
      healthChecks: {
        db: async () => {},
        redis: async () => {
          throw new Error('ECONNREFUSED');
        },
      },
    });
    const res = await request(createApp(deps)).get('/health');
    expect(res.status).toBe(503);
    expect(res.body.checks).toEqual({ db: 'ok', redis: 'down' });
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(createApp(makeDeps())).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});
