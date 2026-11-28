import sql from 'mssql';
import type { DbConfig } from './config';
import type { Transaction, TransactionInput, TransactionRepo, UserRepo } from './types';

export async function connectDb(cfg: DbConfig): Promise<sql.ConnectionPool> {
  const pool = new sql.ConnectionPool({
    server: cfg.server,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    // The dev container uses a self-signed cert. In production, use a real cert and set this to false.
    options: { encrypt: true, trustServerCertificate: true },
    pool: { max: 10 },
  });
  return pool.connect();
}

export function mssqlUserRepo(pool: sql.ConnectionPool): UserRepo {
  return {
    async findByEmail(email) {
      const { recordset } = await pool
        .request()
        .input('email', sql.NVarChar(255), email)
        .query('SELECT id, email, password_hash AS passwordHash FROM users WHERE email = @email');
      return recordset[0];
    },
  };
}

// Column list shared by SELECT and OUTPUT clauses. CONVERT(..., 23) formats DATE as 'YYYY-MM-DD' in SQL,
// so the driver doesn't turn it into a JS Date shifted by the server's timezone.
const cols = (t: string) =>
  `${t}.id, CONVERT(char(10), ${t}.txn_date, 23) AS date, ${t}.description,
   CAST(${t}.amount AS float) AS amount, ${t}.category, ${t}.category_manual AS categoryManual`;

export function mssqlTransactionRepo(pool: sql.ConnectionPool): TransactionRepo {
  // Parameters (@name) are sent separately from the SQL text: this is what prevents SQL injection.
  const req = (userId: number) => pool.request().input('userId', sql.Int, userId);
  const withInput = (userId: number, t: TransactionInput) =>
    req(userId)
      .input('date', sql.Date, t.date)
      .input('description', sql.NVarChar(200), t.description)
      .input('amount', sql.Decimal(12, 2), t.amount)
      .input('category', sql.NVarChar(50), t.category)
      .input('manual', sql.Bit, t.categoryManual);

  return {
    async list(userId) {
      const r = await req(userId).query<Transaction>(
        `SELECT ${cols('t')} FROM transactions t WHERE t.user_id = @userId ORDER BY t.txn_date DESC, t.id DESC`,
      );
      return r.recordset;
    },

    async get(userId, id) {
      const r = await req(userId)
        .input('id', sql.Int, id)
        .query<Transaction>(`SELECT ${cols('t')} FROM transactions t WHERE t.id = @id AND t.user_id = @userId`);
      return r.recordset[0];
    },

    async create(userId, t) {
      // OUTPUT INSERTED.* returns the new row in the same round trip (like Postgres's RETURNING).
      const r = await withInput(userId, t).query<Transaction>(
        `INSERT INTO transactions (user_id, txn_date, description, amount, category, category_manual)
         OUTPUT ${cols('INSERTED')}
         VALUES (@userId, @date, @description, @amount, @category, @manual)`,
      );
      return r.recordset[0];
    },

    async update(userId, id, t) {
      const r = await withInput(userId, t)
        .input('id', sql.Int, id)
        .query<Transaction>(
          `UPDATE transactions
           SET txn_date = @date, description = @description, amount = @amount, category = @category,
               category_manual = @manual, updated_at = SYSUTCDATETIME()
           OUTPUT ${cols('INSERTED')}
           WHERE id = @id AND user_id = @userId`,
        );
      return r.recordset[0];
    },

    async remove(userId, id) {
      const r = await req(userId)
        .input('id', sql.Int, id)
        .query('DELETE FROM transactions WHERE id = @id AND user_id = @userId');
      return r.rowsAffected[0] > 0;
    },

    async summary(userId) {
      const byCategory = await req(userId).query(
        `SELECT category, CAST(SUM(-amount) AS float) AS total
         FROM transactions WHERE user_id = @userId AND amount < 0
         GROUP BY category ORDER BY total DESC`,
      );
      const byMonth = await req(userId).query(
        `SELECT CONVERT(char(7), txn_date, 23) AS month,
                CAST(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END) AS float) AS income,
                CAST(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END) AS float) AS spending
         FROM transactions WHERE user_id = @userId
         GROUP BY CONVERT(char(7), txn_date, 23) ORDER BY month`,
      );
      return { byCategory: byCategory.recordset, byMonth: byMonth.recordset };
    },
  };
}
