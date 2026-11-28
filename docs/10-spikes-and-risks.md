# 10: Spikes and risks

A **spike** is a throwaway, time-boxed experiment on a real device that turns an `UNVERIFIED` fact into a decision. Spikes run in **weeks 1–2** in a scratch Expo app (`spikes/`, deleted afterwards).
Each result (pass/fail, numbers, logs) goes into 12-review-log.md, and 02-research.md is updated. Revised after review round 1 (F-16, F-25, F-31, F-32, F-41).

## Spikes

| ID | Question | How to test | Pass → | Fail → | Box |
|---|---|---|---|---|---|
| S-01 | How to get a **plaintext snapshot of a SQLCipher DB without writing plaintext to disk**, and to build a new SQLCipher DB from a payload, on both OSes? | Dev build with `useSQLCipher`; assert `cipher_version`; try A) `ATTACH ':memory:' … KEY ''` + `sqlcipher_export` + serialize; B) temp-file export in a wiped dir; C) `serializeAsync`/`backupDatabaseAsync`; snapshot while writing. **Restore side (G-03):** deserialize a payload into an ATTACHed `:memory:` schema of a keyed DB; if impossible, time the JS batch-copy fallback at 10k rows. **Plus** the pre-migration copy method (04 §6) | Method A (or B) in 05 §3 | Re-plan the snapshot (row export to an in-memory JSON payload) during the week-2 buffer | 1.5 days |
| S-02 | Does an **appDataFolder** file written by the **Android** OAuth client show up for the **iOS** client (same project, same account)? After uninstall/reinstall? Quota? | Two clients, one project; upload from Android, list from iOS; reinstall | Cross-platform Drive restore | Export/Import as the cross-platform path (UI copy) | 1 day |
| S-03 | Does the free **Original** google-signin work on **SDK 58 / RN 0.88** with `drive.appdata` on both OSes, including a **release build**? **Re-run in week 3** after the first Play upload, once the **Play App Signing SHA-1** is registered | Both modules in the spike app; call `files.list` with the token | Original for v1 (risk K-05) | Universal ($79/yr), repeat | 1 day + 0.5 day in week 3 |
| S-04 | KDF choice: availability and speed of **Argon2id / scrypt** (native) vs **PBKDF2-SHA256** at 600k on a **low-end Android** and an iPhone; AES-GCM on 10 MB; heap use | Timing screen | Strongest KDF with ≤ 1.5 s on the low-end phone | PBKDF2 at the highest N within budget; recorded in the header | 1 day |
| S-05 | The **real background pipeline** with the **phone locked**: headless token refresh, reading keys (AfterFirstUnlock), memory snapshot of a 10 MB DB, encrypt, resumable upload, `backup_log` write. Does it finish inside the OS time budget on Android (Doze) and iOS? | Two nights per OS, phone locked and charging; log every step's duration | Keep 05 §5 | Open/resume trigger only + honest UI copy; maybe "backup while charging" hint | runs over weeks 1–2 |
| S-06 | Charts: Victory Native XL vs gifted-charts on SDK 58 (New Architecture): all **three** R-37 charts (category bars, daily bars, month-over-month trend), a11y labels, dark mode, size | Spike screens | Pick one | The other | 0.5 day |
| S-07 | **Day 1, first spike** (the iOS halves of S-02/03/04/05/08 depend on it). No Mac: install an EAS **development build** on a physical iPhone via internal distribution | Register device, build, install | iPhone testing from week 1 | iOS testing waits for the Mac | 0.5 day |
| S-08 | Platform switches: merged manifest has `allowBackup=false` + `dataExtractionRules` (cloud + device-transfer excludes) and **a real D2D transfer copies nothing**; expo-screen-capture + iOS app-switcher overlay; secure-store `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` readable while locked; iOS file protection class; **POST_NOTIFICATIONS** prompt; no `SCHEDULE_EXACT_ALARM` in the merged manifest (else a Play declaration) | Prebuild + inspect manifests; device tests | 06 as written | Config plugin fixes | 1 day |
| S-09 | Drive metadata: `appProperties` set/read/query (`appProperties has {…}`) in appDataFolder; `md5Checksum` and `size` returned for appDataFolder files; metadata-only `files.update`; behaviour of `files.list` ordering; **binary upload/download of 10 MB without base64** (`expo/fetch` or expo-file-system, G-18) | Calls from the spike app | Keep 05 §4 algorithm | Track generations in the file name instead of `appProperties` | 0.5 day |

## Risk register

| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| K-01 | User forgets the backup password | Medium | High | Generated passphrase option, check-ins at 7 days / 90 days (05 §2), warnings |
| K-02 | Can't keep **12 Android testers engaged for 14 days** | Medium | Play launch slips | Recruit from week 2; reminders to testers; collect feedback for the production application |
| K-03 | Apple rejects an individual account under 5.1.1(ix) / 3.2.1(viii) | Medium | +2–4 weeks if a legal entity exists; much more if one must be created | Early real App Store review at the end of week 8; Q-05/Q-14 decided in week 0 |
| K-04 | Cross-platform Drive restore impossible (S-02) | Low–Med | Feature gap | Export → Import path |
| K-05 | Free google-signin module (deprecated Android SDK) breaks | Medium (multi-year) | Drive backup breaks | Drive layer behind an interface; Universal as the fallback |
| K-06 | iOS background backups rarely run | High | Stale backups | Open/resume trigger, immediate health badge, honest copy |
| K-07 | Migration bug loses data | Low | Critical | Pre-migration copy, golden fixtures, real store-upgrade test (08) |
| K-08 | SQLCipher missing from a build | Low | Critical | Startup `cipher_version` assertion; self-test screen in the `preview` profile checks `finance.db`'s header (08) |
| K-09 | Yearly store rule changes (target API each August; Xcode SDK each spring) | Certain | Updates blocked | Calendar reminders; re-check 07 per release |
| K-10 | Export-compliance answer wrong | Low | Admin/legal | T-EXPORT from primary sources in week 3 |
| K-11 | Expo SDK upgrades (~3 per year) break things | High | Maintenance | One SDK at a time; E2E suite as a safety net |
| K-12 | **User changes phones without ever backing up → total data loss** (keys never leave the device) | Medium | Critical for that user | "Protect your data" onboarding step, banners, reminders (06); Q-12 |
| K-13 | Two phones / two people write to one Google account | Low–Med | Data overwritten | Ownership check before every overwrite + previous generation kept (05 §4) |
| K-14 | Spikes S-01/S-02/S-05 fail and force a backup re-design | Medium | +1 week | Week-2 buffer; memory-free fallbacks listed |
