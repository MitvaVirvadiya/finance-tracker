import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';
import bcrypt from 'bcryptjs';
import { connectDb } from './db';
import { categorize } from './categorize';
import { loadConfig, type Config } from './config';

// dist/migrate.js and src/migrate.ts both sit one level below the folder that holds migrations/.
const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');

async function ensureDatabase(cfg: Config['db']) {
  // CREATE DATABASE can't run inside a transaction or against a DB that doesn't exist yet → use master.
  const master = await connectDb({ ...cfg, database: 'master' });
  try {
    await master.request().input('name', sql.NVarChar(128), cfg.database).query(`
      IF DB_ID(@name) IS NULL
      BEGIN
        DECLARE @stmt NVARCHAR(300) = N'CREATE DATABASE ' + QUOTENAME(@name);
        EXEC (@stmt);
      END`);
  } catch (err) {
    // 1801 = "database already exists": another replica created it between our check and create.
    if ((err as { number?: number }).number !== 1801) throw err;
  } finally {
    await master.close();
  }
}

export async function migrate(cfg: Config): Promise<string[]> {
  await ensureDatabase(cfg.db);
  const pool = await connectDb(cfg.db);
  const applied: string[] = [];
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    // App-level lock: if two API containers start at once, the second waits here instead of
    // running the same migration twice. Released automatically on commit/rollback.
    await new sql.Request(tx).query(
      `EXEC sp_getapplock @Resource = 'migrations', @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 60000`,
    );
    await new sql.Request(tx).query(`
      IF OBJECT_ID('dbo._migrations') IS NULL
        CREATE TABLE _migrations (name NVARCHAR(255) PRIMARY KEY, applied_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME())`);

    const done = new Set(
      (await new sql.Request(tx).query<{ name: string }>('SELECT name FROM _migrations')).recordset.map((r) => r.name),
    );
    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();

    for (const file of files) {
      if (done.has(file)) continue;
      await new sql.Request(tx).batch(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
      await new sql.Request(tx).input('name', sql.NVarChar(255), file).query('INSERT INTO _migrations (name) VALUES (@name)');
      applied.push(file);
    }

    await seed(tx, cfg.admin);
    await tx.commit();
  } catch (err) {
    await tx.rollback();
    throw err;
  } finally {
    await pool.close();
  }
  return applied;
}

// Idempotent: safe to run on every startup. Creates the admin user once and gives them demo data once.
async function seed(tx: sql.Transaction, admin: Config['admin']) {
  const existing = await new sql.Request(tx)
    .input('email', sql.NVarChar(255), admin.email)
    .query<{ id: number }>('SELECT id FROM users WHERE email = @email');
  if (existing.recordset.length > 0) return;

  const hash = await bcrypt.hash(admin.password, 10);
  const created = await new sql.Request(tx)
    .input('email', sql.NVarChar(255), admin.email)
    .input('hash', sql.NVarChar(100), hash)
    .query<{ id: number }>('INSERT INTO users (email, password_hash) OUTPUT INSERTED.id VALUES (@email, @hash)');
  const userId = created.recordset[0].id;

  for (const [date, description, amount] of demoTransactions()) {
    await new sql.Request(tx)
      .input('userId', sql.Int, userId)
      .input('date', sql.Date, date)
      .input('description', sql.NVarChar(200), description)
      .input('amount', sql.Decimal(12, 2), amount)
      .input('category', sql.NVarChar(50), categorize(description, amount))
      .query(
        `INSERT INTO transactions (user_id, txn_date, description, amount, category) -- category_manual defaults to 0 (auto)
         VALUES (@userId, @date, @description, @amount, @category)`,
      );
  }
}

// Three months of realistic rows, dated relative to today so the charts always look current.
function demoTransactions(): [string, string, number][] {
  const template: [number, string, number][] = [
    [1, 'ACME Corp Payroll', 4200],
    [2, 'Monthly rent - landlord', -1500],
    [4, 'Whole Foods Market', -86.4],
    [6, 'Uber *Trip', -18.2],
    [8, 'Netflix.com', -15.49],
    [10, 'Starbucks', -6.75],
    [12, 'City Electricity Board', -72.3],
    [15, 'Amazon Marketplace', -49.99],
    [18, 'Shell gas station', -45],
    [21, 'Trader Joe\'s', -63.1],
    [24, 'Uber Eats order', -27.5],
    [26, 'CVS Pharmacy', -14.2],
  ];
  const rows: [string, string, number][] = [];
  const now = new Date();
  for (let monthsAgo = 2; monthsAgo >= 0; monthsAgo--) {
    for (const [day, description, amount] of template) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, day));
      if (d > now) continue; // no future-dated demo rows
      // Vary spending a little month to month so the bar chart isn't flat.
      const jitter = amount < 0 && !description.includes('rent') ? 1 + monthsAgo * 0.12 : 1;
      rows.push([d.toISOString().slice(0, 10), description, Math.round(amount * jitter * 100) / 100]);
    }
  }
  return rows;
}

// `npm run migrate` → run standalone (outside the server).
if (require.main === module) {
  migrate(loadConfig())
    .then((applied) => {
      console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'No pending migrations');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
