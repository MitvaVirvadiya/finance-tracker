# 09: Roadmap and timeline

## Assumptions behind the numbers

- **Claude writes the code**; the owner reviews and tests on devices about **1 hour per working day**, and does the account/admin tasks.
- Calendar weeks, 5 working days each. Coding speed isn't the bottleneck. **Device testing, store gates and owner availability are.**
- The Mac arrives by **week 3**. Before that, Android emulator + (if S-07 passes) a physical iPhone via EAS.
- Week 1 starts the day the owner says "go". Ranges show the realistic spread; the plan targets the left number.

## Phases

| Phase | Weeks | Deliverable (each ends with a device demo + review-log entry) |
|---|---|---|
| **0 · Setup** | Days 1–3 (overlaps week 1) | Accounts started (Play, Apple, Expo, Google Cloud, domain); repo scaffolding on `app`: Expo SDK 58 app, TS strict, lint, Jest, CI `check` job green |
| **1 · Spikes** | Week 1 | S-01…S-08 answered; 02/03/05 updated; go/no-go on each design choice |
| **2 · Foundation** | Week 2 | Encrypted DB + key in secure store + `cipher_version` assert; migration runner + schema 001; `Db` interface + node:sqlite tests; theme (light/dark); navigation shell; app lock |
| **3 · Core ledger** | Weeks 3–4 | Accounts (opening balance), categories + subcategories (defaults, edit, archive), add/edit/delete income/expense/transfer/adjustment, search by note, balances. **First internal-test build to the Play internal track + TestFlight internal** |
| **4 · Views** | Week 5 | Monthly dashboard (default), weekly, daily; category drill-down; charts; month switcher; week-start setting; perf check at 10k records |
| **5 · Investments & loans** | Week 6 | Investments (out/in, valuations, gain); loans (received, EMI schedule, payments, outstanding, next due); local EMI reminders. **Closed test starts (12 testers, day 1 of 14)** |
| **6 · Backup & restore** | Weeks 7–8 | `.ftbk` format + crypto; export/import; Google sign-in + Drive appDataFolder; safe overwrite; schedules + background task; onboarding restore; all edge cases from 05 §8 |
| **7 · Hardening & store prep** | Week 9 | Accessibility pass; privacy overlay; Android backup off; empty/error states; store listings + screenshots; privacy policy site live; T-EXPORT, T-FIN, T-PRIVACY done; OAuth app → In production (+ brand verification 2–3 business days) |
| **8 · Store review & launch** | Week 10 (+0–2) | Play: closed test has run ≥ 14 days since week 6 → apply for production (review ≤ ~7 days). Apple: submit for review. **Launch both** |

**Target: public on both stores at the end of week 10. Realistic range: weeks 10–13.**

## Critical path (what actually sets the launch date)

```mermaid
gantt
  dateFormat  X
  axisFormat  W%s
  section Owner/admin
  Accounts + domain           :a1, 0, 1
  Recruit 12 Android testers  :a2, 3, 6
  section Build
  Spikes                      :b1, 0, 1
  Foundation                  :b2, 1, 2
  Core ledger                 :b3, 2, 4
  Views                       :b4, 4, 5
  Investments & loans         :b5, 5, 6
  Backup & restore            :b6, 6, 8
  Hardening + store prep      :b7, 8, 9
  section Store gates
  Play closed test (14 days)  :crit, c1, 5, 8
  Play production review      :crit, c2, 9, 10
  Apple review                :c3, 9, 10
```

1. **Play's 14-day closed test** must *start* by week 6 at the latest, with 12 engaged testers, or the launch slips one-for-one. Testers can start on an incomplete build and receive updates during the test.
2. **Apple 5.1.1(ix)**: if an individual account is rejected, add 2–4 weeks (D-U-N-S + organization enrollment). Deciding Q-05 = organization upfront removes this risk but costs the D-U-N-S wait **at the start** (in parallel with weeks 1–5, so usually free).
3. **Mac arrival**: if no Mac and S-07 fails, iOS testing slips to whenever a Mac is available; Android can still launch on time.

## Owner task list (in order)

1. Week 0: create Google Play Console account, enroll in Apple Developer Program (decide Q-05 first), buy a domain, answer Q-01…Q-07 in 11-open-decisions.md.
2. Week 1: install the dev build on your Android phone (and iPhone if S-07 passes); report spike observations (overnight background test).
3. Weeks 3–6: test each build for 15–30 min; file issues as GitHub issues on the repo.
4. Week 4: start recruiting 12 Android testers (Google accounts needed); week 6: get them opted in and actually using the app.
5. Week 9: review store listings, screenshots, privacy policy text.
6. Week 10: press "publish" in both consoles.

## After v1 (Later backlog, ordered)

Recurring entries (R-07) → CSV export (R-48) → budgets & yearly report (R-39) → receipts (R-08) → lent money (R-27) → tablet layouts (R-65) → multi-currency.
