# 04: Architecture

Revised after review round 1 (F-11…F-14, F-27…F-29, F-37, F-39).

## 1. Big picture

```mermaid
flowchart TB
  subgraph Phone["Phone (everything lives here)"]
    UI["UI: Expo Router screens<br/>Dashboard · Week · Day · Accounts · Investments · Loans · Settings"]
    Hooks["Hooks: useMonthSummary, useAccounts, …"]
    Domain["Domain (pure TS)<br/>money, balances, summaries, loan schedule, backup format"]
    Repo["Repositories (SQL)"]
    DB[("finance.db<br/>SQLCipher: user data")]
    DDB[("device.db<br/>SQLCipher: device-local settings, backup_log")]
    KS[["Keychain / Keystore<br/>keys (AfterFirstUnlock, ThisDeviceOnly)"]]
    BK["Backup service<br/>snapshot (memory) → encrypt → upload"]
    UI --> Hooks --> Repo --> DB
    Repo --> DDB
    Hooks --> Domain
    DB -. key .- KS
    DDB -. key .- KS
    BK --> Repo
  end
  BK -- "HTTPS, only after the user connects Drive<br/>scope drive.appdata" --> GD[("User's Google Drive<br/>hidden appDataFolder<br/>latest + previous .ftbk (encrypted)")]
  BK -- "Export / Import" --> Files[["Files / share sheet"]]
```

No server. The only network endpoints are Google sign-in and `www.googleapis.com` (Drive), and only after the user opts in.
After a restore, the single DB provider (React context) is re-keyed, so every hook reconnects. No OTA/reload dependency (F-39).

## 2. Folder structure (planned)

```
app/                       # Expo Router routes: (tabs)/index (month), week, day, accounts, more; transaction/[id]; loans/; investments/; settings/; backup/; onboarding/
src/
  db/        client.ts (open, key, cipher check, PRAGMAs), migrate.ts, migrations/NNN_*.sql, device/ (device.db)
  repos/     *.ts           # SQL only; take a Db interface
  domain/    money.ts balances.ts summary.ts loanSchedule.ts investments.ts backupFormat.ts dates.ts kinds.ts (field matrix)
  services/  backup/ (snapshot, crypto, drive, scheduler, restoreStateMachine), lock.ts, notifications.ts, mutex.ts
  ui/        components, theme, charts
  state/     zustand (UI only)
tests/  e2e/
```

## 3. Data model (v1 schema)

IDs: **UUIDv7 text**. Money: `INTEGER` **minor units**. `transactions.amount` is **> 0** (and NULL for `adjustment`); direction comes from `kind`. `opening_balance` and `target_balance` are **signed** (G-11). Currency + **minor-unit exponent** (₹ = 2, ¥ = 0, KWD = 3) are stored in settings and **locked once any record exists** (F-37).
User-picked dates: local `'YYYY-MM-DD'` text. Audit timestamps: UTC epoch ms.

**Connection PRAGMAs (every open, F-14):** `PRAGMA key`, assert `cipher_version`, `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA trusted_schema = OFF`.

### Tables

| Table | Columns (main) |
|---|---|
| `accounts` | id, name, type `bank\|cash\|wallet\|credit_card` (loans live in their own table), `opening_balance` (signed minor units; card debt negative), `opening_date`, archived, sort_order |
| `categories` | id, parent_id (NULL = top; depth ≤ 2), kind `income\|expense\|investment`, name, icon, archived, sort_order |
| `transactions` | id, kind, amount (>0), date, account_id, to_account_id, category_id, loan_id, investment_id, `principal_part`, `interest_part`, `payment_type`, `gain_part`, `target_balance`, note, created_at, updated_at |
| `loans` | id, name, lender, principal, tenure_months, `on_rate_change` `tenure\|emi` (default tenure), emi_amount (user-overridable), emi_day (1–31, clamped to month end), start_date, `disbursed_to` `account\|third_party`, status `active\|closed` |
| `loan_rates` | id, loan_id, from_date, annual_rate_bps (floating-rate history, F-11) |
| `loan_outstanding_adjustments` | id, loan_id, date, outstanding (from the bank statement) |
| `investments` | id, name, type `sip\|mutual_fund\|stock\|fd\|rd\|gold\|ppf\|nps\|other`, category_id, archived |
| `investment_valuations` | id, investment_id, date, value |
| `settings` | key, value: **shared** prefs only (currency, exponent, week start, display options) |
| `_migrations` | name, applied_at |

Device-local data (lock, backup config, install_id, backup_log, acknowledgements) lives in **`device.db`**, never in backups (05 §6).

### Transaction kinds and the field matrix (F-12, F-28)

R = required, — = must be NULL (CHECK constraints enforce this; the editor clears forbidden fields when the kind changes).

| kind | account_id | to_account_id | category_id (kind of category) | loan_id | investment_id | extra |
|---|---|---|---|---|---|---|
| `income` | R | — | R (income) | — | — | — |
| `expense` | R | — | R (expense) | — | — | — |
| `refund` (money back for an expense: refund, cashback, reversal) | R | — | R (expense) | — | — | — |
| `transfer` | R | R (≠ account_id) | — | — | — | — |
| `investment_out` | R | — | — (derived from the investment) | — | R | — |
| `investment_in` (redeem / maturity / dividend) | R | — | — | — | R | `gain_part` ≥ 0 (≤ amount) |
| `loan_in` | R, or NULL if `loans.disbursed_to = third_party` | — | — | R | — | — |
| `loan_payment` | R | — | — | R | — | `payment_type` `emi\|prepayment\|fee`, `principal_part` + `interest_part` = amount (fee: both 0) |
| `adjustment` | R | — | — | — | — | `target_balance` R; `amount` NULL (effect computed, F-27/G-11) |

### Delete / archive rules

| Entity | Has records? | Rule |
|---|---|---|
| Account | yes | Archive only. Archived accounts are **excluded** from the balances total but listed under "Archived" with their balance |
| Category / subcategory | yes | Archive only (or "merge into…", which re-points records then deletes) |
| Loan / investment | yes | Archive / close only. FKs are `ON DELETE RESTRICT` |
| Transaction | n/a | Hard delete with confirmation |

**Indexes:** `transactions(date)`, `(account_id, date)`, `(to_account_id, date)`, `(category_id, date)`, `(loan_id, date)`, `(investment_id, date)`.

## 4. Money rules

| kind | Account effect | Dashboard group |
|---|---|---|
| `income` | + | **Income** |
| `expense` | − | **Expenses** (+ its category) |
| `refund` | + | **Expenses** reduced (nets against its category; it is *not* income) |
| `transfer` | − from, + to | not counted |
| `investment_out` | − | **Investments** |
| `investment_in` | + | principal part → **Investment withdrawals** (shown separately); `gain_part` → **Investment gains** |
| `loan_in` | + (or none if third-party) | **Loans received** (only loans disbursed to one of your accounts; third-party disbursals appear on the Loans screen only, G-10) |
| `loan_payment` | − | **Loan payments** (split: principal / interest / fees) |
| `adjustment` | ± (computed) | not counted |

### Balances (F-27)

- **Account balance** = `opening_balance` + Σ effects of records dated **on or after** `opening_date`.
- Adjustments store a **target balance**. Their effect is computed at read time as `target − balance just before it`, so editing an earlier record doesn't corrupt "my real balance was X". "Before" uses the total order **(date, created_at, id)**; balances are computed sequentially per account in that order (the perf check confirms N-02 at 10k records).
- **Transfers** whose date is before either account's opening date are **rejected** with an explanation (otherwise money disappears from the total).
- Changing an account's `opening_date` shows which records start/stop counting and asks for confirmation.
- **Dashboard totals ignore opening dates**: they count every income/expense in the period. Balances use opening dates. This is stated in the UI help.
- Balances may go negative (R-13). A credit card's balance is normally negative.

### Dashboard maths (period P = month / week / day)

```
Income            = Σ income
Expenses          = Σ expense − Σ refund
Investments       = Σ investment_out
Loan payments     = Σ loan_payment
Loans received    = Σ loan_in into your own accounts (third-party disbursals excluded: no money reached you)
Investment returns = Σ investment_in   (shown as: withdrawals + gains)

Money in   = Income + Loans received + Investment returns
Money out  = Expenses + Investments + Loan payments
Net        = Money in − Money out
Savings rate = (Income − Expenses) / Income      (only "true" income/expense; hidden if Income = 0)
```

The dashboard headline is **Income vs Expenses** (the owner's "how much I earn vs how much I used"). A second row shows Investments, Loan payments, Loans received and Investment returns; then **Net**.
Q-15 asks the owner to confirm the withdrawals/gains lines; Q-03 covers loan payments and third-party loans.

### Loans and EMIs (F-11, F-29)

- **Schedule** = reducing-balance amortization using the rate in effect per period (`loan_rates`); `EMI = P·r·(1+r)^n / ((1+r)^n − 1)`, `r = rate/12`. The user can override the EMI (banks round differently).
- Each payment stores **`principal_part` / `interest_part` / `payment_type`**, pre-filled from the schedule and editable (prepayments: all principal; fees: neither).
- **Outstanding** = principal − Σ principal_part, or the latest `loan_outstanding_adjustments` value **minus** principal parts paid after it (the bank statement wins).
- **Rate change:** `on_rate_change = tenure` (default; typical Indian bank practice, UNVERIFIED, see 02 §J) keeps the EMI and re-computes the remaining tenure; `emi` keeps the tenure and re-computes the EMI.
- **Remaining EMIs** = number of schedule rows left after re-amortising the current outstanding at the current rate and EMI (stays right after prepayments and rate changes).
- **Installments** are matched to scheduled due dates (the first unmatched due date = **next due**). **EMIs paid** = matched `emi` payments; prepayments/fees are listed separately.
- `emi_day` 1–31, clamped to the last day of short months.
- **Third-party disbursal** (car/home loan paid to the dealer/builder): `loans.disbursed_to = third_party`, and `loan_in` has no account (no balance effect). Optionally an asset note. It appears on the Loans screen only, not in Loans received or Money in.
- Reminders: for `emi_day` ≤ 28, **one repeating monthly notification per loan**; for `emi_day` 29–31 (calendar repeats would skip short months), schedule the **next 2–3 one-shot notifications** and re-schedule on app open and after each payment. Both stay far below iOS's 64 pending-notification limit. Text has no amounts by default. Android 13+ asks for notification permission at the moment the first reminder is enabled (S-08 checks the merged manifest for exact-alarm permissions).

### Investments (F-13)

- **Cost basis** = Σ investment_out − Σ (investment_in − gain_part), clamped at ≥ 0. Partial withdrawal reduces cost basis by its principal part.
- **Current value** = latest valuation; it's marked **stale** if a flow happened after it ("update value").
- **Gain** = current value − cost basis (only with a non-stale valuation); realised gains = Σ gain_part.
- FD maturity example: ₹1,07,000 back with ₹7,000 interest → withdrawals ₹1,00,000, gains ₹7,000; the dashboard shows both lines, not a ₹1.07L "return".

## 5. Key flows

**Add expense:** FAB → amount keypad (integer entry) → category → subcategory → account (last used) → date (today) → note → Save (one SQL transaction).

**App start (order matters, G-04):** read keys (06 distinguishes "not readable now" from "missing") → **process the `restore.json` marker first** (finish or roll back, 05 §7; delete any `finance.db.restoring` without a marker) → open DBs with the PRAGMAs → migrations (§6) → lock → dashboard → `backupDue()`. Opening `finance.db` before handling the marker could silently create an empty DB mid-swap.

**First launch:** wipe stale secure-store items → onboarding (currency + exponent, week start) → Restore from Drive / Import file / Start fresh → "Protect your data" step (06) → accounts with opening balances.

## 6. Migrations (F-14)

- Numbered `NNN_name.sql`, recorded in `_migrations`. Each migration is one transaction.
- **schema_version** = the highest applied `NNN` in `_migrations` (this is what 05 §7 compares with the backup header).
- **Before running any pending migration**: `PRAGMA wal_checkpoint(TRUNCATE)`, then copy `finance.db` (still encrypted) to `finance.db.pre-migrate` (or `sqlcipher_export` into it; S-01 decides); keep it until the next successful launch.
- **If a migration fails**: close the DB, restore `finance.db.pre-migrate` over `finance.db` (removing `-wal`/`-shm`), show an error with "export diagnostics", and never open the app on a half-migrated DB.
- Table-rebuild migrations (SQLite can't ALTER most constraints): runner sets `PRAGMA foreign_keys=OFF` **outside** the transaction, runs the migration transaction, runs `PRAGMA foreign_key_check` (must be empty), then `foreign_keys=ON`.
- Never edit a shipped migration; every migration ships with any needed **backfill** (prototype lesson P-3).
- Backups: older → restored then migrated; newer → refused (05 §7).
