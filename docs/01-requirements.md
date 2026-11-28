# 01: Requirements

Source: the owner's brief (2026-11-28), restated as testable requirements. "Must" = v1.0. "Later" = after the first store release.

## Product in one paragraph

A **private, offline personal finance app** for Android and iOS. All data lives **only on the phone** in an encrypted
SQLite database. No account, no server, no analytics. The user records income, expenses, investments and loans across
several bank accounts and cash, sees **monthly** (default), **weekly** and **daily** views, and tracks loan EMIs and investments
separately. The only time the app touches the network is when the user chooses to **back up to their own Google Drive**
(scheduled like WhatsApp, or on a button press), or to restore from it. Backups can also be exported and imported as a file.

## Functional requirements

### Recording money

| ID | Requirement | Priority |
|---|---|---|
| R-01 | Record **income** with amount, date, account, category, subcategory, note | Must |
| R-02 | Record **expense** with amount, date, account, category, subcategory, note | Must |
| R-03 | **Categories with subcategories** (2 levels) for each kind (income, expense, investment), with sensible defaults; user can add, rename, re-order, archive | Must |
| R-04 | Amounts are exact (no floating-point drift); one currency for the whole app in v1 (see Q-01) | Must |
| R-05 | Edit and delete any record; deleting asks for confirmation | Must |
| R-06 | Optional **note** on every record; search by note/description | Must |
| R-09 | **Refunds / cashback / reversals** reduce expenses (and their category) instead of counting as income | Must |
| R-07 | Recurring entries (salary, SIP, rent) as reminders or auto-created entries | Later |
| R-08 | Attachments (receipt photos) | Later |

### Accounts and balances

| ID | Requirement | Priority |
|---|---|---|
| R-10 | Multiple **accounts**: bank accounts, **cash**, wallets, credit cards | Must |
| R-11 | Each account has an **opening balance** and an as-of date ("at the start I have X") | Must |
| R-12 | The current balance of each account is computed from its opening balance and its records | Must |
| R-13 | **No spending validation**: balances may go negative; the app never blocks a record because "there isn't enough money" | Must |
| R-14 | **Transfers** between own accounts (bank → cash ATM withdrawal, paying a credit-card bill) don't count as income or expense | Must |
| R-15 | Balance adjustment ("my real balance is X") without inventing income/expense | Must |

### Investments and loans

| ID | Requirement | Priority |
|---|---|---|
| R-20 | Record **investments** (SIP, FD, stocks, mutual funds, gold, PPF, …): money going into an investment is an *outflow* counted with spending totals but **shown separately** from expenses | Must |
| R-21 | An investment screen lists holdings: amount invested, optional current value (entered manually), gain/loss | Must |
| R-22 | Record a **loan taken**: the amount received is an *inflow* counted with income totals but **shown separately** | Must |
| R-23 | Loan details: lender, principal, interest rate (**with rate changes for floating loans**), tenure, EMI amount, EMI day, start date; loans **disbursed directly to a third party** (dealer/builder) | Must |
| R-24 | **EMI tracking**: each EMI payment is recorded against its loan; show paid / remaining EMIs, outstanding amount, next due date | Must |
| R-25 | EMI due reminders as **local** notifications (no server) | Must |
| R-26 | Investment redemption / maturity (money coming back) | Must (semantics in Q-03) |
| R-27 | Money lent to others (receivables) | Later (Q-04) |
| R-28 | Market prices fetched online for investments | **Never** (would break the no-network principle) |

### Views and dashboard

| ID | Requirement | Priority |
|---|---|---|
| R-30 | **Main dashboard = current month**: Income, Spent (expenses), Investments, Loan EMIs, Net. Shows "how much I earned vs how much I used" | Must |
| R-31 | Month switcher (previous/next month) | Must |
| R-32 | **Weekly view**: the week's totals and a per-day breakdown | Must |
| R-33 | **Daily view**: the day's records and totals | Must |
| R-34 | Spending by category (and by subcategory on drill-down) for the selected period | Must |
| R-35 | Account balances list (bank accounts, cash, cards) with a total | Must |
| R-36 | Separate **Investments** and **Loans** screens | Must |
| R-37 | Charts: category breakdown, daily spending in the month, month-over-month trend | Must |
| R-38 | Configurable first day of the week | Must |
| R-39 | Yearly report, custom date ranges, budgets | Later |

### Backup, restore, export, import

| ID | Requirement | Priority |
|---|---|---|
| R-40 | **Sign in with Google** inside the app, used **only** for Drive backup; the app works fully without it | Must |
| R-41 | Backup frequency like WhatsApp: **Never / Daily / Weekly / Monthly / Only when I tap "Back up"** | Must |
| R-42 | **One backup file per Google account**: a new backup **overwrites** the previous one, after a clear **warning** | Must |
| R-43 | **Fresh install**: offer "Restore from Google Drive" (sign in → find backup → restore), "Import a file", or "Start fresh" | Must |
| R-44 | A different person uses a **different Google account**; their backups never mix | Must |
| R-45 | **Export** the backup file to the phone/Files/share sheet; **import** a backup file | Must |
| R-46 | Show last backup time, size and status; show failures clearly | Must |
| R-47 | Option to back up over Wi-Fi only, or Wi-Fi + mobile data | Must |
| R-49 | **"Delete my backup from Google Drive"** button | Must |
| R-48 | Export records to CSV for spreadsheets | Later |

### Privacy and security (owner: "full privacy, these are finance data")

| ID | Requirement | Priority |
|---|---|---|
| R-50 | No backend, no analytics, no ads, no crash-reporting SDK, no third-party data sharing | Must |
| R-51 | Data encrypted at rest on the device | Must |
| R-52 | Backups are **encrypted before leaving the phone**, so Google (and anyone holding the file) can't read them | Must (D-07, Q-02) |
| R-53 | App lock with biometrics / device passcode | Must |
| R-54 | Hide app content in the app switcher / recent-apps screenshot | Must |
| R-56 | **"Protect your data"** onboarding step and no-backup warnings, because keys never leave the phone and a phone change without a backup loses everything (06, Q-12) | Must |
| R-55 | No financial data in logs or notifications text beyond what the user enables | Must |

### Platform and distribution

| ID | Requirement | Priority |
|---|---|---|
| R-60 | One codebase for **Android and iOS** | Must |
| R-61 | Published on **Google Play** and the **Apple App Store** | Must |
| R-62 | Source on GitHub (public repo, per owner), with CI | Must |
| R-63 | Works fully offline (airplane mode) except backup/restore | Must |
| R-64 | Light and dark mode | Must |
| R-65 | Tablet layouts | Later |

## Clarifications of the owner's brief (how the plan interprets them)

1. **"It will have a small server."** The app needs **no server, not even a local one**. A local HTTP server inside the app would
   only add an attack surface (an open port on the phone) and use battery. The "server" role is played by an in-app
   **data layer** (TypeScript modules that read/write SQLite). This keeps the owner's intent (everything inside the app) and removes the risk.
2. **"Docker and all this stuff is necessary as it will be part of GitHub."** Docker is **not needed** for a mobile app. iOS/Android
   binaries are built by **EAS Build** (Expo's cloud builders, macOS for iOS) and checked by **GitHub Actions** (lint, typecheck, tests).
   The Docker knowledge from the prototype still applies to CI concepts (images, caching), but the mobile app ships as `.aab`/`.ipa`.
3. **"Loan counted in income, investment in expense, shown separately."** Implemented as *flow kinds*: totals for "money in" include
   loans received; totals for "money out" include investments (and EMIs). Every screen shows the split, so "income" in the narrow sense
   (salary etc.) is never inflated by a loan. Exact maths: 04-architecture.md §Dashboard maths. Confirmation pending: Q-03.
4. **"Only one backup file; overwrite with a warning."** Kept in the UI: the user sees one backup and is warned before replacing it. Internally Drive keeps the **latest and the previous** backup,
   so a crash mid-upload or a bad overwrite (mass delete, bug) can never destroy the last good copy (05 §4). Owner sign-off: Q-16.

## Non-functional requirements

| ID | Requirement |
|---|---|
| N-01 | Cold start to usable dashboard < 2 s on a mid-range Android phone with 10,000 records |
| N-02 | Any list/summary query < 100 ms at 10,000 records; dashboard recompute < 200 ms |
| N-03 | Backup + encryption of a 10 MB database < 10 s on a mid-range phone (measured in spike S-04) |
| N-04 | No data loss: every write is transactional; schema migrations are tested on real old backups |
| N-05 | Accessibility: screen-reader labels, dynamic font size, colour never the only signal |
| N-06 | Minimum OS: whatever the chosen Expo SDK supports (SDK 58: iOS 16.4+, Android 7+, see 02-research.md) |
