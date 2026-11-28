# 09: Roadmap and timeline

Revised after review round 1 (F-18…F-21, F-24…F-26): store prerequisites moved early, backup moved before polish, spikes get two weeks, OAuth goes to production before the closed test.

## Assumptions

- **Claude writes the code**; the owner tests on devices about **1 hour per working day** and does account/admin tasks.
- Calendar weeks of 5 working days. The bottlenecks are **store gates, device testing and owner availability**, not typing speed.
- The Mac arrives by **week 3**. Before that: Android emulator, a physical Android phone, and (if S-07 passes) a physical iPhone via EAS.
- **EAS Starter ($19/month) from week 1.** The free tier's 15+15 builds and low-priority queue (90+ min at peak) would run out around week 3–4 (F-26). Android builds can also run locally.

## Week 0: prerequisites (must be done before week 1 starts)

| Task | Owner | Why it's a hard prerequisite |
|---|---|---|
| Answer Q-05 / Q-14 (individual vs organization; does a legal entity exist?) | Owner | Decides which Apple enrollment to start and whether a D-U-N-S wait applies |
| **Apple Developer Program active** | Owner | S-03 (iOS) and S-07 need a paid account (device registration, signing) |
| **Google Play Console account created + identity verified + device verification in the Play Console app** (new personal accounts) | Owner | Lead time of days; the developer contact details become public |
| Domain bought; Google Cloud project + OAuth consent screen (External, scope `drive.appdata`) | Owner + Claude | Needed for S-02/S-03 |
| Decide app name and **package/bundle ID** (Q-06) | Owner | Permanent after the first upload in week 3 |
| Answer the remaining open questions (11) | Owner | Defaults apply otherwise |

## Phases

| Phase | When | Deliverable (each ends with a device demo + a review-log entry) |
|---|---|---|
| **1 · Scaffold + spikes** | Weeks 1–2 | Expo SDK 58 app (TS strict, lint, Jest, CI); spikes S-01…S-09 (10-spikes); **re-plan buffer** at the end of week 2 if S-01/S-02 fail |
| **2 · Foundation + store prerequisites** | Week 3 | Encrypted `finance.db` + `device.db`, key handling (06), PRAGMAs, migration runner (04 §6), Db interface + node:sqlite tests, theme, navigation, app lock. **Store prerequisites:** privacy-policy site live, minimal store listing, Play Data safety + content rating + target audience + financial-features declaration, `ITSAppUsesNonExemptEncryption` decided (T-EXPORT). **First upload** to the Play internal track → get the Play App Signing SHA-1 → register it on the OAuth client → **re-run the S-03 release check**. TestFlight internal build |
| **3 · Core ledger** | Week 4 | Accounts (opening balance, archive), categories + subcategories, all kinds incl. refund/transfer/adjustment with the field matrix, search, balances |
| **4 · Backup core** | Week 5 | `.ftbk` v1 format, crypto, memory snapshot, **export/import**, restore state machine, device-local settings, golden fixtures. **OAuth app → In production** + brand verification (2–3 business days). **Closed-track release submitted** (Play review of the closed track: allow 3–7 days) |
| **5 · Drive backup** | Week 6 | Google sign-in, upload algorithm with generations + ownership checks, schedules + background task, health badges, onboarding restore. **Closed test day 1** (12 testers opted in). **Apple: submit an early build for a real App Store review** (manual release) to surface 5.1.1(ix) / 3.2.1(viii) early (TestFlight beta review is lighter and won't) |
| **6 · Views** | Week 7 | Monthly dashboard (default), weekly, daily, category drill-down, charts, month switcher, week-start setting, perf at 10k records |
| **7 · Investments & loans** | Week 8 | Investments (cost basis, gains, valuations), loans (rates history, payments with splits, schedule matching, third-party disbursal, statement adjustments), EMI reminders. **Closed test day 14 reached** |
| **8 · Hardening** | Week 9 | Fault-injection tests (08), accessibility pass, privacy overlay toggle, D2D/backup exclusions verified, final listings + screenshots. **Apply for Play production** (review "usually ≤ 7 days") |
| **9 · Launch** | Week 10 | Play production approved → publish. App Store final submission (manual release) → publish |

**Target: both stores at the end of week 10 (≈ 11 calendar weeks including week 0). Realistic range: weeks 10–14.** The range covers spike re-plans, a closed-test extension for low engagement, and store review delays.
**Outside the range:** if Apple requires an organization and the owner has no legal entity, incorporation (+ D-U-N-S) can take weeks to months (UNVERIFIED, Q-14). Android can still launch on time.

## Critical path

```mermaid
gantt
  dateFormat  X
  axisFormat  W%s
  section Owner/admin
  Week 0 prerequisites          :crit, a0, 0, 1
  Recruit 12 Android testers    :a2, 2, 6
  section Build
  Scaffold + spikes             :b1, 1, 3
  Foundation + store prereqs    :crit, b2, 3, 4
  Core ledger                   :b3, 4, 5
  Backup core                   :crit, b4, 5, 6
  Drive backup                  :crit, b5, 6, 7
  Views                         :b6, 7, 8
  Investments & loans           :b7, 8, 9
  Hardening                     :b8, 9, 10
  section Store gates
  Closed-track review           :crit, c0, 5, 6
  Play closed test (14 days)    :crit, c1, 6, 9
  Early App Store review        :c2, 6, 7
  Play production review        :crit, c3, 9, 10
```

1. **Play closed test**: needs an approved closed-track release (prerequisites done in week 3, review in week 5), then **12 testers opted in for 14 consecutive days**. Every day of delay moves the launch by one day.
2. **Backup is built before polish** (weeks 5–6), so testers use the riskiest feature for the whole closed test.
3. **OAuth in production before the closed test**: in Testing mode only listed users can sign in and their tokens expire after 7 days, which would break testers' scheduled backups.
4. **Early App Store review** in week 6 reveals the account-type question while there's still time.

## Owner task list

1. Week 0: everything in the Week 0 table.
2. Weeks 1–2: install dev builds on your Android phone (and iPhone if S-07 passes); leave phones locked overnight for S-05; report observations.
3. Week 2: start recruiting **12 Android testers** (Google accounts, willing to open the app several times a week for 2+ weeks).
4. Weeks 3–9: test each build for 15–30 min; file GitHub issues.
5. Week 6: make sure all 12 testers have opted in and installed the build.
6. Weeks 9–10: approve listings and screenshots; press publish.

## After v1 (Later backlog, ordered)

Recurring entries (R-07) → CSV export (R-48) → budgets & yearly report (R-39) → backup format v2 (chunked) → receipts (R-08) → lent money (R-27) → tablet layouts (R-65) → multi-currency.
