import request from 'supertest';
import { createApp } from '../src/app';
import { makeDeps, TEST_PASSWORD } from './fakes';

describe('rate limiting', () => {
  it('allows `loginMax` login attempts, then returns 429', async () => {
    const app = createApp(makeDeps({ rateLimit: { windowSec: 60, max: 100, loginMax: 3 } }));
    const attempt = () => request(app).post('/auth/login').send({ email: 'alice@example.com', password: 'wrong' });

    for (let i = 0; i < 3; i++) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBe('60');
    expect(blocked.headers['x-ratelimit-remaining']).toBe('0');

    // Even the correct password is blocked now: that's the point of a login limiter.
    const correct = await request(app).post('/auth/login').send({ email: 'alice@example.com', password: TEST_PASSWORD });
    expect(correct.status).toBe(429);
  });

  it('counts clients separately by IP (X-Forwarded-For from Nginx)', async () => {
    const app = createApp(makeDeps({ rateLimit: { windowSec: 60, max: 1, loginMax: 100 } }));
    const hit = (ip: string) => request(app).get('/transactions').set('X-Forwarded-For', ip);
    expect((await hit('1.1.1.1')).status).toBe(401); // passes limiter, fails auth
    expect((await hit('1.1.1.1')).status).toBe(429);
    expect((await hit('2.2.2.2')).status).toBe(401); // different client, own counter
  });

  it('fails open when the store is down', async () => {
    const app = createApp(
      makeDeps({
        rateLimitStore: {
          hit: async () => {
            throw new Error('redis down');
          },
        },
      }),
    );
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).get('/transactions');
    expect(res.status).toBe(401); // reached auth, not blocked by the limiter
    spy.mockRestore();
  });

  it('does not rate-limit /health (Docker polls it constantly)', async () => {
    const app = createApp(makeDeps({ rateLimit: { windowSec: 60, max: 1, loginMax: 1 } }));
    for (let i = 0; i < 5; i++) expect((await request(app).get('/health')).status).toBe(200);
  });
});
