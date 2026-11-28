# 03: Tech stack (decisions D-xx)

Owner profile: full-stack dev with React/Next.js, Node/Express, TypeScript. Goal: one codebase, both stores, maximum privacy.

## Summary

| Layer | Choice | ID |
|---|---|---|
| Framework | **React Native via Expo** (SDK 58 at kickoff; re-check latest stable then), TypeScript strict, New Architecture | D-01 |
| Navigation | **Expo Router** (file-based, like Next.js app router) | D-02 |
| Database | **expo-sqlite with SQLCipher** (`useSQLCipher: true`) | D-03 |
| Data access | **Plain SQL + small typed repository layer + own migration runner** (the pattern proven in the web prototype). Drizzle is optional, after S-01 | D-04 |
| State | Repositories are the source of truth; **Zustand** for UI state; re-query on `addDatabaseChangeListener` events | D-05 |
| Money | **Integer minor units** (paise/cents) in `INTEGER` columns; one app currency in v1 | D-06 |
| Backup crypto | **AES-256-GCM**, key from the user's **backup password** via **Argon2id/scrypt if S-04 finds a fast native one, else PBKDF2-HMAC-SHA256 ≥ 600k**, using `react-native-quick-crypto` (native) | D-07 |
| Device key storage | **expo-secure-store** (iOS Keychain / Android Keystore), class **AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY**, holds the random SQLCipher keys and the cached derived backup key | D-08 |
| Google sign-in | `@react-native-google-signin/google-signin` (Original free or Universal $79/yr: decided by spike S-03) | D-09 |
| Drive API | Plain `fetch` to Drive REST v3, scope **`drive.appdata` only** (non-sensitive) | D-10 |
| Background | **expo-background-task** (best effort) + "due check" on app open/resume | D-11 |
| Charts | **Victory Native XL** (Skia) preferred, **gifted-charts** fallback (decided by S-06) | D-12 |
| App lock | **expo-local-authentication** (biometrics / device passcode) | D-13 |
| Notifications | **expo-notifications**, *local* scheduling only (EMI reminders), no push | D-14 |
| Files | **expo-file-system** + **expo-sharing** + **expo-document-picker** for export/import | D-15 |
| Dates | **date-fns** (tree-shakable, locale-aware week start) | D-16 |
| Tests | **Jest** + **React Native Testing Library**; repository tests run against **Node's built-in `node:sqlite`** through the same interface; E2E with **Maestro** | D-17 |
| Build / release | **EAS Build + EAS Submit**; **GitHub Actions** for lint/typecheck/tests; no Docker | D-18 |

## Why each choice

**D-01 React Native + Expo over Flutter / native.** The owner already writes React + TypeScript, so there's no new language (Flutter = Dart).
Expo adds managed native config (config plugins, prebuild), cloud iOS builds without a Mac (EAS), and a maintained first-party
SQLite + SQLCipher module. Native Swift + Kotlin would mean two codebases. Rejected: Flutter (new language, separate ecosystem; Drift + sqlcipher_flutter_libs
would work technically), Capacitor/Ionic (WebView UX, weaker native modules), Kotlin Multiplatform (UI still per platform or Compose MP; steeper).

**D-02 Expo Router.** File-based routes mirror Next.js, so it's familiar. Typed routes. Standard in Expo templates.

**D-03 SQLite + SQLCipher.** Relational data (accounts ↔ transactions ↔ loans) with aggregates (GROUP BY month/category): SQL is the right tool.
SQLCipher encrypts the whole file (AES-256), so a copied DB file (rooted phone, OS backup, forensic dump) is unreadable without the key.
Pitfall (from Expo docs): without SQLCipher in the binary, `PRAGMA key` silently does nothing → **startup asserts `PRAGMA cipher_version` returns a value; otherwise the app refuses to create a DB.**

**D-04 Plain SQL + repositories instead of an ORM.** Drizzle's Expo docs currently point to `@rc` packages. A finance app's core shouldn't sit on a release
candidate. The prototype already proved the pattern: numbered `.sql` migrations, a `_migrations` table, one transaction per run, typed repository
functions behind interfaces (so tests can swap the engine). Revisit Drizzle once its Expo driver is stable.

**D-05 State.** No server means no cache to sync, so the DB *is* the state. Screens call repository hooks (`useMonthSummary(month)`),
which re-run when expo-sqlite reports a change. Zustand only holds UI state (selected month, filters, lock status). TanStack Query is unnecessary without a network.

**D-06 Integer minor units.** `0.1 + 0.2 !== 0.3` in floating point; money must be exact. ₹1,234.50 is stored as `123450`. Formatting uses `Intl.NumberFormat`
(Hermes supports Intl). All arithmetic stays in integers; division (e.g. EMI split) uses explicit rounding rules.

**D-07 Encrypt backups before upload.** "Full privacy" means Google mustn't be able to read the backup either. Bonus: Google Play's Data safety rules exempt
end-to-end-encrypted data that only the user can read (02-research §G). PBKDF2-SHA256 is in WebCrypto and quick-crypto; iteration count is set by spike S-04
Memory-hard Argon2id/scrypt is preferred if S-04 finds a fast native implementation; otherwise PBKDF2 at ≥ 600,000 iterations (the figure commonly cited from OWASP's password-storage guidance; SECONDARY, re-check). Parameters are recorded in the file header, so they can be raised later.

**D-08 Secure store.** The SQLCipher key is 32 random bytes generated on first launch, stored as *after first unlock, this device only*.
Not the strictest "when unlocked" class: iOS background backups run while the phone is locked and couldn't read it (review F-05). It never leaves the device inside an OS backup.
06-security-privacy.md covers "key not readable now" vs "key missing", and the no-backup data-loss risk.

**D-09 Google sign-in module.** The free Original module uses Google's deprecated legacy Android SDK ("remains functional"). That's a risk for a multi-year app.
Universal is maintained on Credential Manager. Decision rule in S-03: if Original works on SDK 58 for `drive.appdata` on both OSes, ship v1 on it and budget
a migration; if not, buy Universal ($79/yr, possibly free for EAS customers).

**D-10 Drive REST directly.** We need four calls (list, upload multipart/resumable, download, delete) in `appDataFolder`. A Google client library would add weight and more
privacy-manifest surface. Scope is **only** `https://www.googleapis.com/auth/drive.appdata`, which is non-sensitive, so no heavy verification.

**D-11 Background.** iOS won't honour exact schedules, so a "WhatsApp daily" backup is implemented as: background task asks for ~12 h intervals, and every app open/resume runs
`if (backupDue()) backupNow()`. The Settings screen says "Last backup: …" truthfully.

**D-12 Charts.** Victory Native XL renders on Skia (smooth, customizable) but needs Skia + Reanimated + Gesture Handler. gifted-charts is lighter. S-06 builds both
charts we need (category bars, daily bars) in a throwaway screen on SDK 58 and measures them.

**D-17 Tests without a phone.** Domain logic (balances, summaries, EMI schedules, backup format) is pure TypeScript and tested in Node. Repositories use a tiny
`Db` interface, implemented by expo-sqlite on device and by `node:sqlite` in Jest. Same SQL, real SQLite engine. E2E flows run in Maestro on the Android emulator
(Windows) and the iOS simulator (Mac).

**D-18 No Docker.** Mobile binaries are built by EAS (Linux workers for Android, macOS for iOS). GitHub Actions runs `npm ci`, lint, typecheck, Jest on every PR and can trigger
`eas build`/`eas submit` on tags. Docker brings nothing here.

## Explicitly rejected

| Option | Why not |
|---|---|
| Firebase / Supabase / any backend | Violates R-50 (no server, full privacy) |
| `drive` / `drive.readonly` scopes | Restricted scopes need heavy verification and give access to the user's whole Drive (privacy) |
| `drive.file` + visible folder | Possible, but access after reinstall isn't documented (02 §C). appDataFolder is documented and hidden, so the user can't accidentally delete or edit it. A visible copy is still possible via Export (R-45) |
| AsyncStorage for data | Unencrypted key-value store; no queries |
| Realm | SQL fits our aggregates better; Realm's future is unclear after MongoDB deprecated Atlas Device Sync (from memory, UNVERIFIED, not load-bearing for this decision) |
| Sentry/Crashlytics | Sends data off device (R-50). Crash diagnostics = opt-in "share diagnostic file" via share sheet (Later) |
| Local HTTP server in the app | No benefit; opens a port (see 01 clarification 1) |
