# 06: Security and privacy

## Threat model

| Threat | Mitigation |
|---|---|
| Someone picks up the unlocked phone | App lock (biometric / device passcode) on launch and after N minutes in background (R-53) |
| App switcher / recent-apps thumbnail shows amounts | Blur/privacy overlay when backgrounded (iOS); `FLAG_SECURE`-style screen protection on Android via expo-screen-capture (R-54). Spike S-08 confirms both |
| Phone stolen, storage dumped (rooted / forensic) | DB encrypted with SQLCipher; key in Keychain/Keystore, not on disk in plaintext (D-03, D-08) |
| OS cloud backups copy app data | Android: disable Auto Backup for the app (`allowBackup=false` via config/plugin; S-08 verifies in the generated manifest). iOS: DB file is encrypted and the Keychain item is *this-device-only*, so an iCloud device backup can't decrypt it (see "Key missing" below) |
| Google (or anyone with Drive access) reads the backup | Backup encrypted on the phone with a key derived from the user's backup password; Google sees only ciphertext (D-07) |
| Backup file tampered with | AES-GCM auth tag over ciphertext + header (AAD) → restore refuses |
| Brute-forcing a stolen backup file | PBKDF2-SHA256 with a high iteration count + password min length + strength meter. Honest limit: a weak password stays weak |
| Malicious import file | Parser checks magic/version/lengths before allocating; decrypt-then-`integrity_check`; restored DB is migrated by our own SQL; no code is executed from files |
| Network snooping | Only HTTPS to Google; no other endpoints exist. No ATS exceptions, no cleartext traffic on Android |
| Supply-chain (malicious npm package) | Lockfile committed, `npm ci`, Dependabot alerts, minimal dependency list, review of native modules with privacy manifests |
| Logs leaking data | No analytics/crash SDKs; `console.*` stripped from production builds via a Babel plugin; error messages never include amounts or notes |

## "Key missing" scenario (important)

If the OS restores the app's files to a new phone (Android device-to-device transfer, iOS iCloud/encrypted-backup restore) but **not** the this-device-only key,
the app finds `finance.db` without a key. Behaviour: show *"This phone can't open the data copied from your old phone. Restore from your Google Drive backup or a backup file."*
→ restore flow; the orphaned DB is deleted after a successful restore. This is why backups are the official migration path.

Note: iOS encrypted-backup restores *can* carry some Keychain items depending on the accessibility class; using a `…ThisDeviceOnly` class keeps the behaviour predictable.
Exact expo-secure-store option names are confirmed in spike S-08.

## App lock (R-53)

- `expo-local-authentication`: biometrics with **device passcode fallback** (no separate app PIN in v1, so there's no PIN to store or brute-force).
- Settings: lock on/off, lock after 0 / 1 / 5 / 15 min in background.
- If the device has no passcode/biometrics, the lock toggle is disabled with an explanation.

## Data minimization

- No account, no email collected (except the Google email returned by sign-in, kept on device only to show "Backing up to a…@gmail.com").
- No network calls at all until the user connects Google Drive.
- The privacy policy states exactly this (needed by both stores and Google OAuth even though nothing is collected).

## Store privacy declarations (derived)

- **Google Play Data safety:** "No data collected" and "No data shared". Justification: data stays on device; backups are end-to-end encrypted with a key only the user has;
  uploads go to the user's own Drive (02 §G). Re-read the form wording at submission; if Google's reviewers disagree, declare "Financial info: collected, encrypted in transit,
  user can request deletion = delete Drive backup" and keep going (no impact on the app).
- **Apple privacy "nutrition label":** "Data Not Collected", reasoning as above (Apple counts data as collected when it's transmitted off device and accessible to the developer or third parties;
  verify this definition on Apple's page at submission, task T-PRIVACY in 07).
- **Privacy manifest (iOS):** declare Required-Reason API usage reported by Xcode/EAS for our own code; rely on SDK manifests for Expo/Google SDKs (02 §H).
