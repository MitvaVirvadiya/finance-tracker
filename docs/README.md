# Finance App: Plan & Research (branch `app`)

This folder is the **single source of truth** for the offline-first mobile finance app (Android + iOS).
No app code exists yet. This branch holds the requirements, research, decisions, plan, timeline and review history.
`main` holds the earlier **web prototype** (Dockerized Express API + sheet UI), which is kept as a reference.

## Read in this order

| # | File | What's in it |
|---|---|---|
| 1 | [01-requirements.md](01-requirements.md) | What the owner asked for, turned into numbered requirements (R-xx) |
| 2 | [02-research.md](02-research.md) | Every external fact, with its source URL, check date and **verification status** |
| 3 | [03-tech-stack.md](03-tech-stack.md) | Chosen stack, the reason for each choice, and rejected alternatives |
| 4 | [04-architecture.md](04-architecture.md) | App structure, data model, money rules, dashboard maths |
| 5 | [05-backup-and-restore.md](05-backup-and-restore.md) | Backup file format, encryption, Google Drive, schedules, restore flows |
| 6 | [06-security-privacy.md](06-security-privacy.md) | Threat model, on-device encryption, app lock, OS backup leaks |
| 7 | [07-store-release.md](07-store-release.md) | Google Play + App Store accounts, policies, forms, costs |
| 8 | [08-testing-and-ci.md](08-testing-and-ci.md) | Test pyramid, devices, GitHub Actions + EAS pipeline |
| 9 | [09-roadmap-timeline.md](09-roadmap-timeline.md) | Phases, week-by-week timeline, critical path, owner tasks |
| 10 | [10-spikes-and-risks.md](10-spikes-and-risks.md) | Unknowns that must be proven on a real device **before** building on them |
| 11 | [11-open-decisions.md](11-open-decisions.md) | Decisions only the owner can make (each has a recommended default) |
| 12 | [12-review-log.md](12-review-log.md) | What reviewers broke, what was fixed, prototype lessons |

## Conventions (agents: follow these)

- **Verification tags** on every external fact (only these three):
  - `VERIFIED`: read on an official page (URL + date given).
  - `SECONDARY`: from a third-party article or forum, **or** an official page seen only as a search snippet / tool summary; plausible but not authoritative.
  - `UNVERIFIED`: not confirmed. Must become a spike (S-xx) or a task before anything depends on it.
- Never turn an `UNVERIFIED` fact into a decision without first resolving its spike.
- IDs are stable: requirements `R-xx`, non-functional `N-xx`, decisions `D-xx`, spikes `S-xx`, risks `K-xx`, open questions `Q-xx`, tasks `T-XXX`,
  prototype lessons `P-x`, review findings `F-xx` (round 1), `G-xx` (round 2), `H-xx` (round 3).
  Reference them in commits and code comments (e.g. `// R-42: overwrite warning`).
- When you change a decision, update the doc **and** add an entry to `12-review-log.md`.
- Facts were checked on **2026-11-28**. Store policies change yearly (each August for Play's target API level).
  Re-check `07-store-release.md` before every release.

## Status

| Item | State |
|---|---|
| Requirements | Drafted from the owner's brief (some open questions in 11) |
| Research | Done; unverified items converted to spikes |
| Review round 1 (adversarial, fresh agent) | Done: 41 findings, all dispositioned in 12-review-log.md |
| Review round 2 (fresh agent, full read) | Done: 30 findings (0 Critical), all fixed; see 12-review-log.md |
| Review round 3 (fresh agent, verification) | Done: READY for week 0; 10 follow-ups (H-01…H-10) fixed |
| Code | **Not started**. Coding begins in week 1 on Windows + Android emulator (+ iPhone via EAS if S-07 passes); Mac needed by week 3 (09) |
