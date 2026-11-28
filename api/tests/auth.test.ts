import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app';
import { makeDeps, TEST_PASSWORD } from './fakes';

describe('POST /auth/login', () => {
  const app = createApp(makeDeps());

  it('returns a JWT for valid credentials', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'Alice@Example.com', password: TEST_PASSWORD }); // email is case-insensitive
    expect(res.status).toBe(200);
    const payload = jwt.verify(res.body.token, 'test-secret') as jwt.JwtPayload;
    expect(payload.sub).toBe('1');
    expect(payload.email).toBe('alice@example.com');
  });

  it('rejects a wrong password with 401', async () => {
    const res = await request(app).post('/auth/login').send({ email: 'alice@example.com', password: 'nope' });
    expect(res.status).toBe(401);
    expect(res.body.token).toBeUndefined();
  });

  it('rejects an unknown user with the same 401 message', async () => {
    const res = await request(app).post('/auth/login').send({ email: 'ghost@example.com', password: 'x' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid email or password');
  });

  it('returns 400 for an invalid body', async () => {
    const res = await request(app).post('/auth/login').send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app).post('/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });
});

describe('requireAuth', () => {
  const app = createApp(makeDeps());

  it('rejects requests without a token', async () => {
    expect((await request(app).get('/transactions')).status).toBe(401);
  });

  it('rejects a token signed with a different secret', async () => {
    const forged = jwt.sign({ email: 'alice@example.com' }, 'wrong-secret', { subject: '1' });
    const res = await request(app).get('/transactions').set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const expired = jwt.sign({ email: 'a@b.c', exp: Math.floor(Date.now() / 1000) - 10 }, 'test-secret', {
      subject: '1',
    });
    const res = await request(app).get('/transactions').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid or expired token');
  });
});
