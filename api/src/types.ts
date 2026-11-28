// Interfaces the HTTP layer depends on. Real implementations live in db.ts / redisStore.ts;
// tests pass in-memory fakes (tests/fakes.ts). This is what makes the app testable without Docker.

export interface User {
  id: number;
  email: string;
  passwordHash: string;
}

export interface Transaction {
  id: number;
  date: string; // YYYY-MM-DD
  description: string;
  amount: number; // negative = spending, positive = income
  category: string;
  categoryManual: boolean; // true = user picked it; false = set by categorize()
}

export type TransactionInput = Omit<Transaction, 'id'>;

export interface Summary {
  byCategory: { category: string; total: number }[]; // spending only, as positive numbers
  byMonth: { month: string; income: number; spending: number }[];
}

export interface UserRepo {
  findByEmail(email: string): Promise<User | undefined>;
}

export interface TransactionRepo {
  list(userId: number): Promise<Transaction[]>;
  get(userId: number, id: number): Promise<Transaction | undefined>;
  create(userId: number, input: TransactionInput): Promise<Transaction>;
  update(userId: number, id: number, input: TransactionInput): Promise<Transaction | undefined>;
  remove(userId: number, id: number): Promise<boolean>;
  summary(userId: number): Promise<Summary>;
}

export interface RateLimitStore {
  /** Count one hit for `key` and return the total hits in the current window. */
  hit(key: string, windowSec: number): Promise<number>;
}

export type HealthCheck = () => Promise<void>;

export interface Deps {
  users: UserRepo;
  transactions: TransactionRepo;
  rateLimitStore: RateLimitStore;
  healthChecks: Record<string, HealthCheck>;
  jwtSecret: string;
  rateLimit: { windowSec: number; max: number; loginMax: number };
}
