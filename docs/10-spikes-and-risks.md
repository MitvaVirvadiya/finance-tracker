# 10: Spikes and risks

A **spike** is a throwaway, time-boxed experiment on a real device that turns an `UNVERIFIED` fact into a decision. Spikes run in **week 1** in a scratch Expo app (`spikes/` folder, deleted afterwards).
Each spike records its result (pass/fail + numbers + screenshots/logs) in 12-review-log.md and updates 02-research.md.

## Spikes

| ID | Question | How to test | Pass → | Fail → | Box |
|---|---|---|---|---|---|
| S-01 | How do we get a consistent **plaintext snapshot** of a **SQLCipher** DB, and import a plaintext DB into a new SQLCipher DB, in expo-sqlite on both OSes? | Dev build with `useSQLCipher`; check `PRAGMA cipher_version`; try `ATTACH … KEY ''` + `sqlcipher_export`, then `serializeAsync`/`backupDatabaseAsync`; write while snapshotting | Use the working method in 05 §3 | Fallback: export rows to an in-memory JSON → encrypt (slower, more code); re-plan backup format | 1 day |
| S-02 | Does a file written to **appDataFolder** by the **Android** OAuth client appear for the **iOS** client (same Cloud project, same Google account)? After uninstall/reinstall? Does `files.create` return `md5Checksum`? Is quota counted? | Two OAuth clients in one project; upload from Android build, list from iOS build; reinstall both | Cross-platform restore via Drive is supported | Document "Android ↔ iPhone: use Export/Import file"; optionally evaluate `drive.file` + visible folder | 1 day |
| S-03 | Does the free **Original** google-signin module work on **Expo SDK 58 / RN 0.88**, request `drive.appdata`, and return a usable access token on both OSes, including in a **release** build signed by EAS (SHA-1s registered)? | Build both modules into the spike app; call Drive `files.list` with the token | Original for v1 (log the deprecation risk K-05) | Buy **Universal** ($79/yr) and repeat | 1 day |
| S-04 | How long does **PBKDF2-SHA256** take at 600k / 300k / 210k iterations via react-native-quick-crypto on a **low-end Android** and an iPhone? AES-GCM on a 10 MB payload? | Timing screen in the spike app | Choose the highest N with ≤ 1.5 s on the low-end phone (store N in header) | If quick-crypto fails to build: try WebCrypto availability or `@noble/hashes` + `@noble/ciphers` (pure JS, slower) | 0.5 day |
| S-05 | **expo-background-task** behaviour: does a 12 h task run on Android (Doze) and iOS (real device, not force-quit) within 24–48 h? Can it do network I/O + SQLite + crypto in its time budget? | Task writes a log row + uploads a tiny file; leave phones overnight 2 nights | Keep design 05 §5 | Rely only on open/resume trigger; set user expectations in UI copy | runs in background during week 1–2 |
| S-06 | Charts: Victory Native XL vs gifted-charts on SDK 58 (New Architecture): build both target charts; check rendering, a11y labels, dark mode, bundle size | Spike screens | Pick the one that renders correctly with less setup | The other one | 0.5 day |
| S-07 | Without a Mac: install an EAS **development build** on the owner's physical iPhone via internal distribution | Register device, `eas build --profile development --platform ios` | iPhone testing starts before the Mac arrives | Wait for the Mac; iOS testing shifts later (timeline impact in 09) | 0.5 day |
| S-08 | Platform switches: Android `allowBackup=false` actually in the merged manifest; expo-screen-capture / app-switcher privacy overlay on both OSes; expo-secure-store "this device only" accessibility option and its behaviour after an iCloud-encrypted-backup restore | Prebuild + inspect `AndroidManifest.xml`; device tests | Keep 06 as written | Write a small config plugin / adjust 06 | 0.5 day |

## Risk register

| ID | Risk | Likelihood | Impact | Mitigation / owner |
|---|---|---|---|---|
| K-01 | Users forget the backup password → backup unrecoverable | Medium | High (data loss) | Strong warnings, optional "show password hint" (no password itself), periodic "test your password" prompt, export reminder (Q-02) |
| K-02 | Can't recruit **12 Android testers for 14 days** | Medium | Delays Play launch | Owner starts recruiting in week 4; testers join the closed track as soon as the first build exists |
| K-03 | Apple rejects an **individual** account under 5.1.1(ix) | Medium (forum reports) | +2–4 weeks | Clear review notes; fallback: organization enrollment (needs D-U-N-S); or decide org upfront (Q-05) |
| K-04 | Cross-platform Drive restore not possible (S-02 fails) | Low–Medium | Feature gap | File export/import path; document in UI |
| K-05 | Free google-signin module is on a **deprecated** Android SDK and may break with a future Google/Android change | Medium (multi-year) | Backup sign-in breaks | Budget a migration to Universal / Credential Manager; keep the Drive layer behind an interface |
| K-06 | Background backups don't run on iOS as often as users expect | High | Stale backups | Open/resume trigger + "last backup" badge + honest copy (02 §D) |
| K-07 | Data loss from a migration bug | Low | Critical | Golden backup fixtures per schema, pre-migration DB copy, transactional migrations |
| K-08 | SQLCipher not actually linked in a build (silent no-op) | Low | Critical (unencrypted DB) | Startup assertion on `cipher_version` + CI check of the device self-test |
| K-09 | Store policy changes (target API Aug each year, Xcode SDK minimums each spring) | Certain | Updates blocked | Calendar reminders; 07 re-check list |
| K-10 | Export-compliance answer wrong | Low | Legal/admin | T-EXPORT done carefully from primary sources before the first TestFlight upload |
| K-11 | Expo SDK upgrade cadence (≈3 per year) brings breaking changes | High | Maintenance | Upgrade one SDK at a time; Expo upgrade guides; E2E suite as safety net |
