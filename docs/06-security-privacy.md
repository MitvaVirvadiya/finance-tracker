# 06: Security and privacy

Revised after review round 1 (F-03…F-06, F-15, F-16, F-38).

## Threat model

| Threat | Mitigation |
|---|---|
| Someone picks up the unlocked phone | App lock (biometric / device passcode) on launch and after N minutes in background (R-53) |
| App switcher / recent-apps thumbnail shows amounts | Privacy overlay when backgrounded (iOS) and secure-window flag on Android via expo-screen-capture (R-54). **User toggle** "Block screenshots" (default on), because the Android flag also blocks the user's own screenshots; dev builds bypass it for store screenshots (S-08) |
| Phone stolen, storage dumped (rooted / forensic) | DB encrypted with SQLCipher; key in Keychain/Keystore (D-03, D-08). Snapshots are memory-only where possible, with a hardened, always-wiped temp-dir fallback (05 §3) |
| OS cloud backup or **device-to-device (D2D) transfer** copies app data | Android: `allowBackup=false` **and** `android:dataExtractionRules` excluding everything for both `<cloud-backup>` and `<device-transfer>`. On Android 12+, some manufacturers still do D2D transfers when only `allowBackup=false` is set (Android 12 behaviour-changes page, cited by the reviewer). Done through a config plugin; S-08 verifies the merged manifest **and** a real D2D transfer. iOS: DB encrypted; key is `…ThisDeviceOnly`, so it doesn't travel |
| Google (or anyone with Drive access) reads the backup | Encrypted on the phone with a key derived from the user's backup password (05 §2) |
| Backup tampered with / downgraded | AES-GCM with AAD over magic + version + header (05 §1) |
| Brute-forcing a stolen backup | Memory-hard KDF if S-04 allows (Argon2id/scrypt), else PBKDF2 ≥ 600k; zxcvbn ≥ 3 or a generated 5-word passphrase. Honest limit: a weak password stays weak |
| **Malicious import file** | A crafted SQLite file *can* carry triggers/views that would fire on our SQL. So: size limits before parsing, GCM check, open the payload read-only with `trusted_schema=OFF`, compare its schema against a whitelist, and **copy rows into a fresh DB built by our own migrations** (05 §7). The file's schema is never adopted |
| Network snooping | HTTPS to Google only; no other endpoints; no cleartext traffic |
| Supply chain | Lockfile, `npm ci`, Dependabot, minimal native dependencies, review of each SDK's privacy manifest |
| Logs leaking data | No analytics/crash SDKs; `console.*` stripped in production; errors never include amounts or notes |

## Key storage classes (D-08, revised: F-05)

- DB key, device-DB key and cached backup key: expo-secure-store with **`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`** (iOS), Android Keystore-backed.
  Why not the "strictest" `WHEN_UNLOCKED…`: iOS background tasks run while the phone is **locked** (often overnight), and a `WhenUnlocked` item can't be read then,
  so every background backup would fail. `AfterFirstUnlock…ThisDeviceOnly` is readable after the first unlock since boot and still never leaves the device.
- DB files: iOS data protection `CompleteUntilFirstUserAuthentication` (matches the key class). Exact option names are confirmed in S-08.

## Key read failure ≠ key missing (F-03)

At startup, the secure-store read can fail for two very different reasons:
1. **Not readable right now** (iOS before first unlock / interaction not allowed; transient Android KeyStore exceptions). → Show "Unlock your phone / try again", retry with backoff. **Never touch the DB.**
2. **Item definitely not found** (fresh key store, but a `finance.db` exists: an OS restore or D2D copy without the key). → Explain and offer restore from Drive / file.
   The unreadable DB is **never deleted automatically**. It's deleted only after a successful restore, or when the user types `DELETE` to confirm "Start fresh".

## The "no backup" danger (F-04)

Keys never leave the device. So **a user who never sets up a backup loses everything when changing phones**, even with iCloud/Google device restore.
This is the price of the privacy design (owner decision **Q-12**). Mitigations:
- Onboarding step "Protect your data" (Drive backup or export) is shown **before** the first entry; skipping needs an explicit "I understand I'll lose data if I change or lose my phone".
- A persistent dashboard banner while no backup exists, and a reminder at 7 days and at 50 records.
- If backups are on but failing, the badge described in 05 §5.

## App lock (R-53)

- expo-local-authentication: biometrics with **device passcode fallback** (no app PIN in v1).
- Lock after 0 / 1 / 5 / 15 min in background. Disabled with an explanation if the device has no passcode/biometrics.
- Lock state is **device-local** (not restored from backups; 05 §6).

## Data minimization

- No account. The only personal identifier is the Google email from Drive sign-in, kept on device to show where backups go.
- No network calls until the user connects Google Drive.
- Privacy policy says exactly this (required by both stores and Google OAuth).

## Store privacy declarations

- **Google Play Data safety:** "No data collected / shared", because data stays on device and backups are end-to-end encrypted with a key only the user holds (VERIFIED definitions, 02 §G).
  If Google's reviewers disagree: declare "Financial info: collected, encrypted in transit, deletable" (the "Delete my backup from Google Drive" button, 05 §4, makes that true).
- **Apple App Privacy:** "Data Not Collected"; confirm Apple's definition of "collect" at submission (T-PRIVACY).
- **iOS privacy manifest:** declare Required-Reason APIs our code uses; SDK manifests cover Expo/Google SDKs; fix any ITMS-91053 warning.
