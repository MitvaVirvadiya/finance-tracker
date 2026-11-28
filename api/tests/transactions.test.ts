import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app';
import { makeDeps, TEST_PASSWORD } from './fakes';

async function login(app: Express, email: string) {
  const res = await request(app).post('/auth/login').send({ email, password: TEST_PASSWORD });
  return `Bearer ${res.body.token}`;
}

describe('/transactions', () => {
  let app: Express;
  let alice: string;
  let bob: string;

  beforeEach(async () => {
    app = createApp(makeDeps());
    alice = await login(app, 'alice@example.com');
    bob = await login(app, 'bob@example.com');
  });

  const create = (auth: string, body: object) => request(app).post('/transactions').set('Authorization', auth).send(body);

  it('creates a transaction and auto-categorizes it', async () => {
    const res = await create(alice, { date: '2026-11-03', description: 'WHOLE FOODS #12', amount: -54.239 });
    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/transactions/${res.body.id}`);
    expect(res.body).toMatchObject({ description: 'WHOLE FOODS #12', amount: -54.24, category: 'Groceries' });
  });

  it('keeps a manually chosen category (override beats auto)', async () => {
    const res = await create(alice, { date: '2026-11-03', description: 'Amazon', amount: -20, category: 'Health' });
    expect(res.body).toMatchObject({ category: 'Health', categoryManual: true });
  });

  it('flags auto rows, and switches back to auto when a PUT omits category', async () => {
    const { body: t } = await create(alice, { date: '2026-11-03', description: 'Netflix', amount: -15 });
    expect(t.categoryManual).toBe(false);

    const manual = await request(app)
      .put(`/transactions/${t.id}`)
      .set('Authorization', alice)
      .send({ date: t.date, description: 'Netflix', amount: -15, category: 'Shopping' });
    expect(manual.body).toMatchObject({ category: 'Shopping', categoryManual: true });

    const auto = await request(app)
      .put(`/transactions/${t.id}`)
      .set('Authorization', alice)
      .send({ date: t.date, description: 'Costco run', amount: -60 });
    expect(auto.body).toMatchObject({ category: 'Groceries', categoryManual: false });
  });

  it('reads, updates (re-categorizing) and deletes', async () => {
    const { body: t } = await create(alice, { date: '2026-11-01', description: 'Starbucks', amount: -5 });
    expect(t.category).toBe('Dining');

    const got = await request(app).get(`/transactions/${t.id}`).set('Authorization', alice);
    expect(got.body).toEqual(t);

    const put = await request(app)
      .put(`/transactions/${t.id}`)
      .set('Authorization', alice)
      .send({ date: '2026-11-01', description: 'Shell gas station', amount: -40 });
    expect(put.body.category).toBe('Transport');

    expect((await request(app).delete(`/transactions/${t.id}`).set('Authorization', alice)).status).toBe(204);
    expect((await request(app).get(`/transactions/${t.id}`).set('Authorization', alice)).status).toBe(404);
  });

  it("isolates users: Bob can't see or delete Alice's rows", async () => {
    const { body: t } = await create(alice, { date: '2026-11-01', description: 'Rent', amount: -1500 });
    expect((await request(app).get('/transactions').set('Authorization', bob)).body).toEqual([]);
    expect((await request(app).get(`/transactions/${t.id}`).set('Authorization', bob)).status).toBe(404);
    expect((await request(app).delete(`/transactions/${t.id}`).set('Authorization', bob)).status).toBe(404);
  });

  it.each([
    [{ date: '03/11/2026', description: 'x', amount: -1 }, 'date'],
    [{ date: '2026-11-03', description: '   ', amount: -1 }, 'description'],
    [{ date: '2026-11-03', description: 'x', amount: 0 }, 'amount'],
    [{ date: '2026-11-03', description: 'x', amount: '12' }, 'amount'],
    [{ date: '2026-11-03', description: 'x', amount: -1, category: 'Crypto' }, 'category'],
  ])('rejects invalid body %j (bad %s)', async (body, field) => {
    const res = await create(alice, body);
    expect(res.status).toBe(400);
    expect(res.body.issues[0].path).toEqual([field]);
  });

  it('rejects a non-numeric id with 400', async () => {
    expect((await request(app).get('/transactions/abc').set('Authorization', alice)).status).toBe(400);
  });

  it('summarizes spending by category and month', async () => {
    await create(alice, { date: '2026-10-05', description: 'Payroll', amount: 3000 });
    await create(alice, { date: '2026-10-06', description: 'Walmart', amount: -100 });
    await create(alice, { date: '2026-11-06', description: 'Aldi', amount: -50 });
    await create(alice, { date: '2026-11-07', description: 'Netflix', amount: -15 });

    const { body } = await request(app).get('/transactions/summary').set('Authorization', alice);
    expect(body.byCategory).toEqual(
      expect.arrayContaining([
        { category: 'Groceries', total: 150 },
        { category: 'Entertainment', total: 15 },
      ]),
    );
    expect(body.byMonth).toEqual(
      expect.arrayContaining([
        { month: '2026-10', income: 3000, spending: 100 },
        { month: '2026-11', income: 0, spending: 65 },
      ]),
    );
  });
});

describe('GET /categories', () => {
  it('lists the categories (public, used by the sheet dropdown)', async () => {
    const res = await request(createApp(makeDeps())).get('/categories');
    expect(res.status).toBe(200);
    expect(res.body).toContain('Groceries');
  });
});
