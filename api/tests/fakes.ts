import bcrypt from 'bcryptjs';
import type { Deps, RateLimitStore, Transaction, TransactionRepo, User, UserRepo } from '../src/types';

// In-memory stand-ins for MSSQL and Redis. They implement the same interfaces as the real adapters.

export const TEST_PASSWORD = 'secret123';

export function fakeUsers(): UserRepo {
  const users: User[] = [
    { id: 1, email: 'alice@example.com', passwordHash: bcrypt.hashSync(TEST_PASSWORD, 4) },
    { id: 2, email: 'bob@example.com', passwordHash: bcrypt.hashSync(TEST_PASSWORD, 4) },
  ];
  return { findByEmail: async (email) => users.find((u) => u.email === email) };
}

type Row = Transaction & { userId: number };

export function fakeTransactions(): TransactionRepo {
  const rows: Row[] = [];
  let nextId = 1;
  const strip = (r: Row): Transaction => ({
    id: r.id,
    date: r.date,
    description: r.description,
    amount: r.amount,
    category: r.category,
    categoryManual: r.categoryManual,
  });
  const find = (userId: number, id: number) => rows.find((r) => r.userId === userId && r.id === id);

  return {
    list: async (userId) => rows.filter((r) => r.userId === userId).map(strip),
    get: async (userId, id) => {
      const r = find(userId, id);
      return r && strip(r);
    },
    create: async (userId, input) => {
      const row = { ...input, id: nextId++, userId };
      rows.push(row);
      return strip(row);
    },
    update: async (userId, id, input) => {
      const r = find(userId, id);
      if (!r) return undefined;
      Object.assign(r, input);
      return strip(r);
    },
    remove: async (userId, id) => {
      const i = rows.findIndex((r) => r.userId === userId && r.id === id);
      if (i === -1) return false;
      rows.splice(i, 1);
      return true;
    },
    summary: async (userId) => {
      const byCat = new Map<string, number>();
      const byMonth = new Map<string, { income: number; spending: number }>();
      for (const r of rows.filter((x) => x.userId === userId)) {
        const key = r.date.slice(0, 7);
        const m = byMonth.get(key) ?? { income: 0, spending: 0 };
        if (r.amount < 0) {
          byCat.set(r.category, (byCat.get(r.category) ?? 0) - r.amount);
          m.spending -= r.amount;
        } else {
          m.income += r.amount;
        }
        byMonth.set(key, m);
      }
      return {
        byCategory: [...byCat].map(([category, total]) => ({ category, total })),
        byMonth: [...byMonth].map(([month, v]) => ({ month, ...v })),
      };
    },
  };
}

export function fakeRateLimitStore(): RateLimitStore {
  const counts = new Map<string, number>();
  return {
    hit: async (key) => {
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return n;
    },
  };
}

export function makeDeps(overrides: Partial<Deps> = {}): Deps {
  return {
    users: fakeUsers(),
    transactions: fakeTransactions(),
    rateLimitStore: fakeRateLimitStore(),
    healthChecks: { db: async () => {}, redis: async () => {} },
    jwtSecret: 'test-secret',
    rateLimit: { windowSec: 60, max: 1000, loginMax: 1000 },
    ...overrides,
  };
}
