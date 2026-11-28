# 04: Architecture

## 1. Big picture

```mermaid
flowchart TB
  subgraph Phone["Phone (everything lives here)"]
    UI["UI: Expo Router screens<br/>Dashboard · Week · Day · Accounts · Investments · Loans · Settings"]
    Hooks["Hooks: useMonthSummary, useAccounts, …"]
    Domain["Domain (pure TS)<br/>money, balances, summaries, EMI schedule, backup format"]
    Repo["Repositories (SQL)<br/>accounts, categories, transactions, loans, investments, settings"]
    DB[("SQLCipher DB<br/>finance.db (AES-256)")]
    KS[["Keychain / Keystore<br/>DB key"]]
    BK["Backup service<br/>snapshot → encrypt → upload"]
    Lock["App lock<br/>biometrics"]
    UI --> Hooks --> Repo --> DB
    Hooks --> Domain
    Repo --> Domain
    DB -. key .- KS
    BK --> Repo
  end
  BK -- "HTTPS, only when user enabled backup<br/>scope drive.appdata" --> GD[("User's Google Drive<br/>hidden appDataFolder<br/>finance-backup.ftbk (encrypted)")]
  BK -- "Export / Import" --> Files[["Files app / share sheet"]]
```

There's no server, and no network calls except `www.googleapis.com` (Drive) and Google sign-in, both only after the user opts in.

## 2. Folder structure (planned)

```
app/                       # Expo Router routes
  (tabs)/index.tsx         # Dashboard (month)
  (tabs)/week.tsx  (tabs)/day.tsx  (tabs)/accounts.tsx  (tabs)/more.tsx
  transaction/[id].tsx     # add/edit sheet
  loans/  investments/  settings/  backup/  onboarding/
src/
  db/        client.ts (open + key + cipher check), migrate.ts, migrations/NNN_*.sql
  repos/     *.ts           # SQL only; take a Db interface
  domain/    money.ts balances.ts summary.ts emi.ts backupFormat.ts dates.ts
  services/  backup/ (snapshot, crypto, drive, scheduler), lock.ts, notifications.ts
  ui/        components, theme (light/dark), charts
  state/     zustand stores (UI only)
tests/       unit (domain), repo (node:sqlite), component (RNTL)
e2e/         maestro flows (*.yaml)
```

## 3. Data model (v1 schema, migration 001)

All IDs are **UUIDv7 text** (sortable, merge-safe for a future multi-device feature). Money = `INTEGER` minor units, always **positive**;
the direction comes from `kind`. Dates the user picks are **local calendar dates** stored as `'YYYY-MM-DD'` text (a prototype lesson: never
store a calendar date as a timestamp, or it shifts across timezones). Audit timestamps are UTC epoch ms.

```mermaid
erDiagram
  accounts ||--o{ transactions : "account_id"
  accounts ||--o{ transactions : "to_account_id (transfers)"
  categories ||--o{ categories : "parent_id (subcategory)"
  categories ||--o{ transactions : "category_id"
  loans ||--o{ transactions : "loan_id"
  investments ||--o{ transactions : "investment_id"
  investments ||--o{ investment_valuations : "investment_id"

  accounts {
    text id PK
    text name
    text type "bank|cash|wallet|credit_card"
    int opening_balance "minor units, signed (card debt = negative)"
    text opening_date "YYYY-MM-DD"
    int archived
    int sort_order
  }
  categories {
    text id PK
    text parent_id FK "NULL = top level; max depth 2"
    text kind "income|expense|investment"
    text name
    text icon
    int archived
    int sort_order
  }
  transactions {
    text id PK
    text kind "income|expense|transfer|investment_out|investment_in|loan_in|loan_payment|adjustment"
    int amount "minor units, > 0"
    text date "YYYY-MM-DD local"
    text account_id FK
    text to_account_id FK "transfer only"
    text category_id FK "income/expense/investment kinds"
    text loan_id FK "loan_in, loan_payment"
    text investment_id FK "investment_out, investment_in"
    int adjustment_sign "+1/-1, adjustment only"
    text note
    int created_at
    int updated_at
  }
  loans {
    text id PK
    text name
    text lender
    int principal
    int annual_rate_bps "e.g. 1050 = 10.50%"
    int tenure_months
    int emi_amount
    int emi_day "1-28"
    text start_date
    text status "active|closed"
  }
  investments {
    text id PK
    text name
    text type "sip|mutual_fund|stock|fd|rd|gold|ppf|nps|other"
    text category_id FK
    int archived
  }
  investment_valuations {
    text id PK
    text investment_id FK
    text date
    int value "user-entered current value"
  }
```

Also: `settings(key TEXT PK, value TEXT)` (currency, week start, backup frequency, Wi-Fi only, lock on/off), `backup_log` (time, result, size, error), `_migrations`.

**Constraints enforced in SQL** (CHECK constraints + triggers where SQLite allows): `amount > 0`; `transfer` ⇒ `to_account_id NOT NULL AND to_account_id <> account_id`;
`loan_in/loan_payment` ⇒ `loan_id NOT NULL`; `investment_out/in` ⇒ `investment_id NOT NULL`; category kind must match transaction kind (trigger).
**Indexes:** `transactions(date)`, `transactions(account_id, date)`, `transactions(category_id, date)`, `transactions(loan_id)`, `transactions(investment_id)`.

**Deleting:** hard delete with confirmation (a soft-delete bin is a later feature). Categories/accounts with records can only be **archived**, never deleted, so history stays intact.

## 4. Money rules (the owner's semantics)

| kind | Account effect | Counted in dashboard group | Shown on |
|---|---|---|---|
| `income` | + account | **Income** | Dashboard, category report |
| `expense` | − account | **Expenses** | Dashboard, category report |
| `transfer` | − from, + to | *not counted* (own money moving) | Accounts |
| `investment_out` | − account | **Investments** (part of money out, shown separately) | Investments screen |
| `investment_in` (redeem/maturity) | + account | **Investment returns** (part of money in, shown separately; Q-03) | Investments screen |
| `loan_in` | + account | **Loans received** (part of money in, shown separately) | Loans screen |
| `loan_payment` (EMI / prepayment) | − account | **Loan payments** (part of money out, shown separately) | Loans screen |
| `adjustment` | ± account | *not counted* (correction) | Accounts |

**Account balance** = `opening_balance` + Σ(inflows into it) − Σ(outflows from it) for records dated **on or after** `opening_date`.
Records dated before the opening date are allowed but flagged in the UI ("before opening balance date, not in balance").
Balances may go negative (R-13). A credit card is an account whose balance is normally negative (amount owed).

### Dashboard maths (month M)

```
Money in   = Income + Loans received + Investment returns
Money out  = Expenses + Investments + Loan payments
Net        = Money in − Money out
Savings rate (optional tile) = (Income − Expenses) / Income   ← uses only "true" income/expense
```

The dashboard shows **Income** and **Expenses** big (the owner's "how much I earn vs how much I used"), then a row with Investments, Loan payments,
Loans received, then **Net**. Totals for the week and day views use the same formulas over their date ranges.

### Loans and EMIs

- On creating a loan, the app optionally records the `loan_in` (amount received into an account).
- **EMI schedule** is computed, not stored: standard reducing-balance amortization
  `EMI = P·r·(1+r)^n / ((1+r)^n − 1)`, `r = annual_rate/12`. The user may override the EMI amount (banks round differently). Interest/principal
  split per installment is computed in integers with banker's rounding; the last installment absorbs the rounding difference.
- **Outstanding** = principal − Σ(principal part of recorded payments). **EMIs paid** = count of `loan_payment` records. **Next due** = next `emi_day` after the last payment.
- Reminders: a local notification at 09:00 on each EMI day (configurable / off). Text never includes the amount unless the user enables it (R-55).

### Investments

- **Invested** = Σ `investment_out` − Σ `investment_in` (net cash in), per investment.
- **Current value** = latest `investment_valuations.value` (manual entry); **Gain** = current value − invested (shown only if a valuation exists).

## 5. Key flows

**Add expense:** FAB → amount keypad (integer entry, no float parsing) → category → subcategory → account (default = last used) → date (default today) → note → Save.
One SQL transaction. The list and summaries re-query through the change listener.

**App start:** open DB → `PRAGMA key` from secure store → assert `cipher_version` → run migrations (one transaction, as in the prototype) → if lock enabled, show lock → dashboard → `backupDue()` check.

**First launch (no DB, no key):** onboarding → choose currency and week start → "Restore from Google Drive" / "Import backup file" / "Start fresh" → (fresh) create accounts with opening balances.

## 6. Migrations policy

- Numbered `NNN_name.sql`, applied in order inside one transaction, recorded in `_migrations` (prototype pattern).
- Never edit a shipped migration; add a new one. Every migration ships with a backfill statement when existing rows need a value (prototype lesson: the
  `category_manual` default was a guess about old data).
- The backup header stores `schema_version`. Restore of an **older** backup runs pending migrations after restore; restore of a **newer** backup is refused with
  "Update the app to restore this backup".
