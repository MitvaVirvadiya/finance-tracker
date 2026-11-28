# 12: Review log (what broke, what was fixed)

Newest entries at the bottom. Every review round, spike result and decision change gets an entry.

---

## 2026-11-28 · Lessons carried over from the web prototype (`main` branch)

The prototype (Express + MSSQL + Redis + Nginx, Docker, CI) was built and tested end-to-end. Bugs found **only by running it for real**,
and how each one shapes the mobile plan:

| # | What broke | How it was found | Fix | Carried into the app plan as |
|---|---|---|---|---|
| P-1 | Keyword categorizer: substring match tagged "Coca-Cola" as Transport ("ola") | Unit-test review | Whole-word regex | Tests for every rule overlap (if auto-categorization returns) |
| P-2 | UI sent category "Other" for "Auto": moving `<option>`s between selects re-selected the last one | Playwright browser run | Fill selects in place, set value explicitly | **Every phase ends with an E2E/device run** (08) |
| P-3 | Editing an auto-categorized row never re-categorized it (DB couldn't tell auto from manual) | Playwright | Migration 002 adds `category_manual` | Model *intent* explicitly in the schema; migrations ship with backfills (04 §6) |
| P-4 | Login card visible after login (`display:grid` beat `[hidden]`); crowded chart axes | Screenshot review | `[hidden]{display:none!important}`, compact axis labels | Screenshot review of every screen in light **and** dark mode |
| P-5 | Validation errors leaked zod's internal regex | Smoke test output | Return only `{path, message}` | Error messages never include internals or user data (06) |
| P-6 | Calendar dates as `DATE` → JS `Date` shift by timezone | Design review | `CONVERT(char(10), …)` to `'YYYY-MM-DD'` | Dates stored as local `'YYYY-MM-DD'` text (04 §3) |
| P-7 | GitHub push rejected: token lacks `workflow` scope | Real `git push` | Owner runs `gh auth refresh -s workflow` | Noted in 08 (CI) |
| P-8 | Files committed from Windows could lose `+x` / get CRLF | Git warnings | `.gitattributes eol=lf`, `bash script.sh` in CI | Same in the app repo (08) |
| P-9 | Rate limiter blocked repeated test logins (429) | Test re-runs | Clear Redis keys between runs | Tests must reset state between runs (fixtures per test) |
| P-10 | MSSQL IDENTITY jumped 36 → 1002 after restart | Observation | No fix needed (identity cache) | IDs are UUIDv7 text; never use IDs as counts (04 §3) |

---

## 2026-11-28 · Plan v1 written

Initial plan written from the owner's brief + research (02). Unverified facts converted to spikes S-01…S-08 (10).

---

## 2026-11-28 · Review round 1: adversarial review by a fresh agent

**Setup:** a fresh agent with no context read all 13 docs and was told to *break* the plan (money maths, data loss, crypto, facts, missing requirements, timeline, tests, store blockers).
It checked two facts on the web (Android 12 D2D behaviour; Drive appDataFolder deletion wording) and relied on its own knowledge for others (marked below).
**Result: 41 findings: 5 Critical, 16 High, 15 Medium, 5 Low (counts corrected in round 2, G-25). All accepted; none rejected.**

| ID | Sev | Problem (short) | Disposition | Where fixed |
|---|---|---|---|---|
| F-01 | Crit | Upload → delete old → rename: a crash between steps left only a temp file, which cleanup would delete = **no backup** | Fixed: generations + `state=uploading/committed` in `appProperties`; never delete before commit; keep *previous*; never auto-delete the only copy | 05 §4 |
| F-02 | Crit | Ownership check only before the first backup → two phones flip-flop overwriting each other; older app overwrites newer-schema backup | Fixed: `install_id` + `schema_version` checked before **every** upload | 05 §4 |
| F-03 | Crit | Transient Keychain/Keystore read failure treated as "key missing" → DB deleted | Fixed: two distinct paths; DB never auto-deleted; typed `DELETE` confirmation | 06 |
| F-04 | Crit | iCloud/D2D phone upgrade without a Drive backup = total data loss | Fixed in design: "Protect your data" step, banners, reminders; Q-12; R-56; K-12 | 06, 01, 11, 10 |
| F-05 | Crit | Strictest Keychain class unreadable while locked → every iOS background backup fails | Fixed: `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` + matching file protection; tested locked in S-05/S-08 | 03 D-08, 06, 10 |
| F-06 | High | `allowBackup=false` doesn't stop D2D on some Android 12+ OEMs | Fixed: `dataExtractionRules` (cloud + device-transfer excluded); real D2D test | 06, 10 |
| F-07 | High | Restore swap ignored WAL, open connections, crash mid-swap | Fixed: persisted restore state machine, checkpoint, global mutex | 05 §0, §7 |
| F-08 | High | Settings/backup_log restored from backup → wrong "last backup", silent non-running schedule | Fixed: device-local `device.db`; immediate health badge; re-confirm backup after restore | 05 §5–6, 04 |
| F-09 | High | Switching Google account could silently overwrite another person's backup | Fixed: acknowledgements per (install, account), reset on account change | 05 §4 |
| F-10 | High | Single file spreads a mass delete / logic bug into the only backup | Fixed: *previous* generation kept; integrity + shrink gate for unattended backups | 05 §3–4 |
| F-11 | High | Loans: prepayments, fees, floating rates, late payments, day 31 | Fixed: per-payment splits + type, `loan_rates`, statement adjustments, schedule matching, day 1–31 clamped | 04, 01 R-23 |
| F-12 | High | No refunds → refunds inflate income | Fixed: `refund` kind nets against expenses | 04, 01 R-09 |
| F-13 | High | Investment cost basis negative / stale gains / FD maturity shown as a huge "return" | Fixed: `gain_part`, clamped cost basis, stale valuations, withdrawals vs gains | 04 §4, Q-15 |
| F-14 | High | `foreign_keys` never enabled; FK-off rebuilds impossible in a transaction; pre-migration copy missing | Fixed: PRAGMAs per connection, runner procedure, `finance.db.pre-migrate` | 04 §3, §6 |
| F-15 | High | Imported SQLite payload trusted (triggers/views could execute) | Fixed: read-only + `trusted_schema=OFF`, schema whitelist, rows copied into a fresh DB | 05 §7, 06 |
| F-16 | High | Plaintext snapshot files on flash; wipe pattern missed `-journal`/`-wal` | Fixed: memory-only snapshot preferred; hardened temp dir as fallback | 05 §3, S-01 |
| F-17 | High | Raw password cached; never re-typed; Keychain survives reinstall | Fixed: cache derived key + salt; check-ins 7/90 days; wipe secure store on first launch | 05 §2 |
| F-18 | High | Closed track needs listing/policy/declarations, but those were in week 9; SHA-1 circularity | Fixed: store prerequisites week 3; closed-track review buffer; S-03 re-run after first Play upload | 09, 07, 10 |
| F-19 | High | OAuth in Testing during the closed test → 7-day token expiry breaks testers | Fixed: OAuth → production in week 5 (superseded by G-01: week 6) | 09 |
| F-20 | High | Backup (riskiest) scheduled last | Fixed: backup core week 5, Drive week 6, polish later (superseded by G-01: views wk 5, backup core wk 6, Drive wk 7) | 09 |
| F-21 | High | Org fallback may need incorporation (reviewer's knowledge, UNVERIFIED); 3.2.1(viii) unmitigated | Fixed: early real App Store review in week 6; Q-14 (superseded by G-02: end of week 8) | 07, 09, 11 |
| F-22 | Med | EU DSA trader status missing (reviewer's knowledge) | Added as SECONDARY + Q-13 | 07, 11 |
| F-23 | Med | Play personal-account identity + device verification missing (reviewer's knowledge) | Added to week 0 as SECONDARY | 07, 09 |
| F-24 | Med | T-EXPORT in week 9 vs "before first TestFlight" | Fixed: week 3 + Info.plist key in app config | 07, 09 |
| F-25 | Med | Week-1 spikes depend on an active Apple account etc.; no buffer | Fixed: week 0 hard prerequisites; 2-week spikes + re-plan buffer | 09, 10 |
| F-26 | Med | EAS free tier runs out | Fixed: Starter from week 1 (or local Android builds) | 09 |
| F-27 | Med | Opening-date edge cases | Fixed: rules + `target_balance` adjustments | 04 §4 |
| F-28 | Med | Kind changes leave invalid fields; category/archive/delete rules undefined | Fixed: field matrix + delete/archive table | 04 §3 |
| F-29 | Med | Loans paid directly to a third party | Fixed: `disbursed_to = third_party` | 04 §4 |
| F-30 | Med | AAD incomplete, endianness, header cap, size leak, one-shot GCM memory | Fixed in v1 (AAD = bytes 0..header end, LE, ≤ 4 KB, no size field, self-check); chunked AEAD deferred to format v2 | 05 §1 |
| F-31 | Med | PBKDF2 + 8-char minimum weak; scrypt dismissed unchecked | Fixed: S-04 evaluates Argon2id/scrypt; zxcvbn ≥ 3 or generated passphrase | 05 §2, 03, 10 |
| F-32 | Med | S-05 tested only a tiny upload | Fixed: full pipeline, phone locked, both OSes | 10 |
| F-33 | Med | Snippet-only facts tagged VERIFIED; "-ish" tags; wrong Drive deletion wording | Fixed: re-tagged SECONDARY; tag definitions clarified; wording corrected; delete-backup button (R-49) | 02, 07, README, 05 |
| F-34 | Med | README claimed review rounds that weren't logged | Fixed: this entry; README status | README |
| F-35 | Med | Missing tests (cross-impl crypto, fault injection, upgrades, invariants, dates, a11y) | Fixed: new test table | 08 |
| F-36 | Med | Owner's "server"/"Docker" overridden without sign-off | Fixed: Q-11 | 11 |
| F-37 | Low | Currency exponent / changing currency | Fixed: exponent stored; currency locked once records exist | 04 §3 |
| F-38 | Low | Screenshot blocking also blocks the user's screenshots | Fixed: user toggle + dev bypass | 06 |
| F-39 | Low | No DB reload after restore | Fixed: re-keyed DB provider | 04 §1, 05 §7 |
| F-40 | Low | Inconsistent package ID placeholders | Fixed: single `<app-id>`, decided in week 0 | 07, 11 |
| F-41 | Low | Notification permission, exact alarms, iOS 64-notification limit | Fixed: one repeating trigger per loan; S-08 checks | 04 §4, 10 |

**Kept unchanged** (reviewer: "good, do not change"): integer minor units, local date strings, UUIDv7; `drive.appdata` only; encrypt before upload; KDF params in the header;
`cipher_version` assertion; same `.ftbk` for Drive and export; refuse newer schema; golden fixtures; due-check on open/resume; honest "last backup"; spikes before building;
no OTA; Play closed test and SHA-1 traps on the critical path; separate dashboard groups.

**Timeline impact:** launch target still end of week 10, now with an explicit **week 0** of prerequisites (≈ 11 calendar weeks) and a range of 10–14 weeks.
The "must create a company for Apple" path is outside the range.

---

## 2026-11-28 · Review round 2: fresh agent, full read + consistency check

**Setup:** a second fresh agent read all 13 files, checked each F-xx fix, swept for contradictions and stale text, and checked requirement coverage.
**Result: 30 findings: 0 Critical, 9 High, 13 Medium, 8 Low.** 26 of the 41 round-1 fixes held. 15 were partial or introduced a new problem.
**Verdict given:** week 0 (admin) can start now; fix the High items before week 1. **All 30 were fixed in this round.**

| ID | Sev | Problem | Fix | Where |
|---|---|---|---|---|
| G-01 | High | Closed test would start on an app with no dashboard/Drive; update reviews not budgeted | Re-sequenced: Views (wk 5) → Backup core (wk 6) → closed-track submit end of wk 6 → Drive (wk 7) as an update; 1–3 days per update review | 09 |
| G-02 | High | Early App Store review in week 6 would be rejected as incomplete (2.1/4.2), hiding 5.1.1(ix) | Moved to end of week 8 with the full feature set | 09 |
| G-03 | High | Restore row copy unimplementable as written (read-only attached in-memory DB) | Preferred: payload deserialized into an ATTACHed `:memory:` schema; fallback: JS batch copy; `query_only=ON`; added to S-01 | 05 §7, 10 |
| G-04 | High | App start opened `finance.db` before processing the restore marker | Marker processed first | 04 §5 |
| G-05 | High | Loan outstanding formula had the wrong sign ("plus later principal") | "minus" | 04 §4 |
| G-06 | High | Rate-change semantics and "remaining EMIs" undefined | `on_rate_change = tenure\|emi`; remaining EMIs by re-amortisation | 04 |
| G-07 | High | Temp file class *Complete* unreadable while locked | *CompleteUntilFirstUserAuthentication* | 05 §3 |
| G-08 | High | iOS halves of spikes depend on S-07 | S-07 is the day-1 spike; fallback moves iOS halves + buffer to week 3 | 09, 10 |
| G-09 | High | "Apple active in week 0" impossible for an organization waiting for D-U-N-S | Enroll as individual now, convert later (SECONDARY) | 09 |
| G-10 | Med | Third-party loan disbursal inflated Money in | Excluded from Money in; Loans screen only; Q-03 | 04, 11 |
| G-11 | Med | "> 0" applied to signed fields; adjustment ordering undefined | Scoped to `transactions.amount`; adjustment amount NULL; order (date, created_at, id) | 04 |
| G-12 | Med | Repeating notification can't do EMI day 29–31 | One-shot next 2–3 for day > 28 | 04 §4 |
| G-13 | Med | Pre-migration copy ignored WAL; no rollback procedure | Checkpoint first; rollback steps | 04 §6 |
| G-14 | Med | Own restored backup would trigger "another phone" prompt | Drive restore records an acknowledgement | 05 §7 |
| G-15 | Med | R-42 normal-overwrite warning missing | One-time warning per account | 05 §4 |
| G-16 | Med | 01 clarification 4 stale vs two generations | Updated + Q-16 | 01, 11 |
| G-17 | Med | "Delete my backup" had no algorithm/week | Algorithm in 05 §4, week 7 in 09 | 05, 09 |
| G-18 | Med | RN `fetch` and binary bodies | `expo/fetch` / expo-file-system with an encrypted temp file; S-09 | 05 §4, 10 |
| G-19 | Med | device.db "same key" vs "device-DB key" | Separate keys | 05 §6 |
| G-20 | Med | Maestro can't read the sandbox | Self-test screen in a `preview` profile | 08, 10 |
| G-21 | Med | Closed-test day-14 arithmetic / idle week | Re-computed: day 1 ≈ early wk 7, day 14 ≈ mid wk 9 | 09 |
| G-22 | Med | Weak restore verification (> 0 rows) | Per-table counts must equal the payload's | 05 §7 |
| G-23 | Low | Stale "scrypt not needed" | → S-04 | 02 |
| G-24 | Low | Non-standard tags; unsourced facts | Re-tagged; new 02 §J with sources/tasks (T-DSA, T-PLAYVERIFY, T-WINDEV, T-FIN) | 02, 07 |
| G-25 | Low | Round-1 severity counts wrong | Corrected (15 Med, 5 Low) | 12 |
| G-26 | Low | Q-03 duplicated Q-15 | Q-03 narrowed | 04, 11 |
| G-27 | Low | S-06 missed the trend chart | Added | 10 |
| G-28 | Low | R-56 and R-46 size had no home | R-56 in week 6; `backup_log.size_bytes` | 09, 05 |
| G-29 | Low | Node 22 vs node:sqlite flag; KDF tests | Node ≥ 22.13; KDF-matched tests | 08 |
| G-30 | Low | Manual-only mode and password change unspecified | Specified | 05 §2 |

Stale-text sweep items also fixed: 06 "No plaintext snapshot files" → memory-first wording; `settings` contents aligned between 04 and 05.

---

## 2026-11-28 · Review round 3: fresh agent, verification only

**Result:** 28/30 G-fixes confirmed in place. Verdict: **week 0 READY; week 1 READY once the test-device row is added** (now done).
Items found and fixed in this round (H-xx):

| ID | Sev | Problem | Fix |
|---|---|---|---|
| H-01 | Med | G-10 leftover: 04 still said third-party loans "still show under Loans received" | Loans screen only |
| H-02 | High | G-02 fixed only in 09; 07 and 10 K-03 still said "week 6" | Both now "end of week 8, full feature set" |
| H-03 | Low | G-18 paragraph broke the numbered upload list in 05 §4 (and had split step 6) | Moved after step 7; step 6 sentence restored |
| H-04 | Med | 07 Play item 0 said closed track in "week 3–5" | "work starts week 3; submitted end of week 6" |
| H-05 | Low | F-19/20/21 history could mislead | Marked "superseded by G-01/G-02" |
| H-06 | Low | README: "coding begins on a Mac"; wrong R-12 example; ID list incomplete | Fixed (week 1 on Windows; R-42; N/T/P/F/G/H IDs listed) |
| H-07 | Low | Tags mismatched 02 §J (bank practice; update review time) | UNVERIFIED in 04 and 09; first closed-track review up to ~7 days noted |
| H-08 | **High** | **Test devices not in week 0**, but S-04/05/07/08 need them from day 1 | Week-0 row: low-end Android, iPhone, second Android for D2D; T-DSA named |
| H-09 | Med | S-07 failure overloads week 3; T-WINDEV unscheduled | Stated: weeks 3+ shift ≤ 1 week (inside range); T-WINDEV on day 1 |
| H-10 | Med | `schema_version` undefined in 04 | = highest applied `NNN` in `_migrations` |

All replacements were applied by a script that asserts every target text exists (0 failures). Plan status: **ready for week 0**.
