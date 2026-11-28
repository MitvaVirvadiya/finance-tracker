# 09: Roadmap and timeline

Revised after review round 1 (F-18…F-26) and round 2 (G-01, G-02, G-08, G-09, G-17, G-21, G-28).

## Assumptions

- **Claude writes the code**; the owner tests on devices about **1 hour per working day** and does account/admin tasks.
- Calendar weeks of 5 working days. The bottlenecks are **store gates, device testing and owner availability**, not typing speed.
- **Mac:** needed by week 3. Before that: Android emulator, a physical Android phone and (if S-07 passes) a physical iPhone via EAS.
- **EAS Starter ($19/month) from week 1** (the free tier's 15+15 builds and low-priority queue would run out around week 3–4). Android builds can also run locally.
- Every closed-track **update** goes through Play review: budget **1–3 days** per update (UNVERIFIED estimate; observe the real number on the first one). The **first** closed-track review of a new app may take **up to ~7 days**; that slip is absorbed by the week 10–14 range.

## Week 0: prerequisites (before week 1)

| Task | Owner | Why it's a hard prerequisite |
|---|---|---|
| Answer Q-05 / Q-14 (individual vs organization; does a company exist?) | Owner | Decides the Apple enrollment type |
| **Apple Developer Program active.** If Q-05 = organization and the D-U-N-S isn't ready, **enroll as an individual now** (for spikes/TestFlight) and convert later (Apple Support converts individual → organization: SECONDARY, forum report) | Owner | S-03 (iOS), S-07 need a paid account |
| Google Play Console account + identity verification (+ device verification, UNVERIFIED) | Owner | Lead time of days |
| Domain; Google Cloud project; OAuth consent screen (External, `drive.appdata`) | Owner + Claude | S-02/S-03 |
| App name + **`<app-id>`** (Q-06) | Owner | Permanent after the first upload in week 3 |
| **Get test devices:** 1 low-end Android (2–3 GB RAM), 1 iPhone (iOS 16.4+), a second Android phone for the real D2D test | Owner | S-04, S-05, S-07, S-08 can't run without them |
| T-DSA: EU trader status decision (Q-13); T-PLAYVERIFY during Play sign-up | Owner | Needed before any store listing |
| Remaining open questions (11) | Owner | Defaults apply otherwise |

## Phases

| Phase | When | Deliverable (each ends with a device demo + a review-log entry) |
|---|---|---|
| **1 · Scaffold + spikes** | Weeks 1–2 | **S-07 first (day 1)**, then S-01…S-09. Expo SDK 58 app (TS strict, lint, Jest on Node ≥ 22.13, CI). Re-plan buffer at the end of week 2. T-WINDEV (Android emulator + Maestro on Windows) on day 1. **If S-07 fails** (no iPhone without a Mac), the iOS halves of S-02/S-03/S-04/S-05/S-08 and the buffer move to week 3; since week 3 is already full, weeks 3+ shift by up to 1 week (inside the 10–14 range) |
| **2 · Foundation + store prerequisites** | Week 3 | Encrypted `finance.db` + `device.db` (separate keys), key handling (06), startup order (04 §5), PRAGMAs, migration runner (04 §6), Db interface + node:sqlite tests, theme, navigation, app lock. **Store prerequisites:** privacy-policy site, minimal listing, Data safety, content rating, target audience, financial-features declaration, T-EXPORT + `ITSAppUsesNonExemptEncryption`. **First Play internal upload** → Play App Signing SHA-1 → OAuth client → **S-03 re-run**. TestFlight internal |
| **3 · Core ledger** | Week 4 | Accounts (opening balance, archive), categories + subcategories, all kinds incl. refund/transfer/adjustment (field matrix), search, balances |
| **4 · Views** | Week 5 | Monthly dashboard (default), weekly, daily, category drill-down, all three charts (R-37), month switcher, week start, perf at 10k records |
| **5 · Backup core** | Week 6 | `.ftbk` v1, crypto (KDF from S-04), memory snapshot, **export/import**, restore state machine, device-local settings, golden fixtures, "Protect your data" step + no-backup banners/reminders (R-56). **OAuth → In production** + brand verification (2–3 business days). **End of week 6: closed-track release submitted** (ledger + dashboard + export/import) |
| **6 · Drive backup** | Week 7 | Google sign-in, upload algorithm (generations, ownership, overwrite warning), schedules + background task, health badges, onboarding restore, **"Delete my backup" (R-49)**. Shipped to testers as a closed-track update. **Closed test day 1** as soon as the closed-track release is approved (≈ early week 7) |
| **7 · Investments & loans** | Week 8 | Investments (cost basis, gains, valuations), loans (rate history + `on_rate_change`, payment splits, schedule matching, third-party disbursal, statement adjustments), EMI reminders. **End of week 8: early real App Store review** (full feature set, manual release) |
| **8 · Hardening** | Week 9 | Fault-injection tests, accessibility pass, privacy toggles, D2D exclusions verified, final listings. **Closed test day 14 ≈ mid week 9 → apply for Play production** (review "usually ≤ 7 days") |
| **9 · Launch** | Week 10 | Play approved → publish. App Store final build (fixes from the week-8 review) → publish |

**Target: both stores at the end of week 10 (≈ 11 calendar weeks incl. week 0). Realistic range: weeks 10–14.**
The range covers spike re-plans, closed-track review delays, a closed-test extension for low engagement, and App Store review rounds.
**Outside the range:** if Apple requires an organization and no company exists, incorporating can take weeks to months (UNVERIFIED, Q-14). Android can still launch on time.

## Critical path

```mermaid
gantt
  dateFormat  X
  axisFormat  W%s
  section Owner/admin
  Week 0 prerequisites          :crit, a0, 0, 1
  Recruit 12 Android testers    :a2, 2, 7
  section Build
  Scaffold + spikes             :b1, 1, 3
  Foundation + store prereqs    :crit, b2, 3, 4
  Core ledger                   :crit, b3, 4, 5
  Views                         :crit, b4, 5, 6
  Backup core                   :crit, b5, 6, 7
  Drive backup                  :b6, 7, 8
  Investments & loans           :b7, 8, 9
  Hardening                     :b8, 9, 10
  section Store gates
  Closed-track review           :crit, c0, 7, 7.3
  Play closed test (14 days)    :crit, c1, 7.3, 9.3
  Early App Store review        :c2, 9, 9.5
  Play production review        :crit, c3, 9.3, 10
```

1. **The closed test starts on a usable app** (ledger + dashboard + export/import). Drive backup arrives in its **first week** as an update, so testers use the riskiest feature for most of the test. Loans/investments arrive in its second week.
2. **Play closed test**: 12 testers opted in for **14 consecutive days**. Each day of delay in the first approved closed-track release moves the launch by one day.
3. **OAuth in production (week 6) before Drive reaches testers (week 7)**: avoids Testing mode's 7-day token expiry.
4. **The early App Store review (end of week 8) sends the full feature set**, so a rejection can only be about policy (5.1.1(ix), 3.2.1(viii)), not "incomplete app" (Guideline 2.1/4.2). It leaves ~1.5 weeks to react inside the target.

## Owner task list

1. Week 0: the Week 0 table.
2. Weeks 1–2: install dev builds; leave phones locked overnight for S-05; report observations.
3. Week 2: start recruiting **12 Android testers**.
4. Weeks 3–9: test each build for 15–30 min; file GitHub issues.
5. End of week 6: all 12 testers opted in on the closed track; remind them to use it several times a week.
6. Weeks 9–10: approve listings/screenshots; publish.

## After v1 (Later backlog, ordered)

Recurring entries (R-07) → CSV export (R-48) → budgets & yearly report (R-39) → backup format v2 (chunked) → receipts (R-08) → lent money (R-27) → tablet layouts (R-65) → multi-currency.
