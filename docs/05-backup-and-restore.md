# 05: Backup, restore, export, import

Requirements covered: R-40…R-47, R-52. Spikes this design depends on: **S-01** (snapshot with SQLCipher), **S-02** (appDataFolder across
Android/iOS and reinstall), **S-03** (sign-in + token), **S-04** (KDF speed), **S-05** (background task behaviour).

## 1. What a backup is

A single file, **`finance-backup.ftbk`**, that is exactly the same bytes whether it's exported to Files or uploaded to Drive.

```
offset  content
0       magic "FTBK" (4 bytes)
4       format_version (uint16) = 1
6       header_length (uint32)
10      header JSON (UTF-8, NOT secret):
          { "kdf": "PBKDF2-SHA256", "iterations": N, "salt": b64(16B),
            "cipher": "AES-256-GCM", "nonce": b64(12B),
            "schema_version": 3, "app_version": "1.2.0", "created_at": "2026-…Z",
            "payload_bytes": 123456 }
…       ciphertext + 16-byte GCM tag  (encrypts the payload below)
```

**Payload (plaintext before encryption)** = a plain (non-SQLCipher) SQLite database snapshot. The header JSON is passed as GCM **additional authenticated
data (AAD)**, so tampering with any header field (iterations, schema version) makes decryption fail. The header holds **no financial data**: no names,
amounts or record counts (counts would leak how active the user is).

Why a whole SQLite DB rather than JSON: restore is a file swap plus migrations, with nothing to re-insert row by row. Integrity is checked with `PRAGMA integrity_check`.

## 2. Keys and passwords

- **Backup password** (set once when enabling backup or exporting; Q-02). Key = PBKDF2-HMAC-SHA256(password, random salt, N iterations) → 32 bytes.
  N is decided by S-04 (target ≥ 600,000; it's stored in the header, so it can be raised later without breaking old files).
- The **DB key** (device secret in Keychain/Keystore) is **never** put in the backup. Restore re-encrypts the restored data with the new device's own DB key.
- Password strength: minimum 8 characters, strength meter, and an explicit warning screen: **"If you forget this password, nobody, including us, can recover your backup."**
- The password is cached in secure store **only if** the user opts into automatic backups (needed to encrypt unattended). Otherwise it's asked for at each manual backup.
- Change password = next backup is written with the new key (the old file is replaced).

## 3. Making the snapshot (depends on S-01)

Goal: a consistent, **plaintext SQLite file that exists only briefly in the app's private cache**, then gets encrypted and deleted.

Candidate A (documented SQLCipher approach): `ATTACH DATABASE '<cache>/snap.db' AS plaintext KEY ''; SELECT sqlcipher_export('plaintext'); DETACH DATABASE plaintext;`
Candidate B: expo-sqlite `serializeAsync` / `backupDatabaseAsync` (behaviour with SQLCipher unknown).
S-01 picks the one that (1) works on both OSes with SQLCipher, (2) gives a consistent copy while the app is open, (3) never leaves plaintext outside the app sandbox.
The snapshot file is deleted in a `finally` block; on next app start, any leftover `snap*.db` is wiped.

## 4. Google Drive (scope `drive.appdata` only)

- **Sign-in:** Settings → Backup → "Connect Google Drive" → Google sign-in sheet → consent for "app's own configuration data in your Google Drive". The app stores the
  account email (shown in Settings) and lets the SDK manage tokens.
- **Where:** the hidden **appDataFolder** of that Google account. The user can't see or accidentally delete it in the Drive UI (verified behaviour). It's removed if the user
  disconnects the app in Drive settings. The Settings screen explains both points.
- **One file per Google account (R-42, R-44):** the backup name is fixed. Different person = different Google account = different appDataFolder, so data never mixes.
- **Safe overwrite (R-42):**
  1. Before the **first** backup from this install, `files.list` in appDataFolder. If a backup exists that **this install didn't create** (e.g. from an old phone),
     show: *"A backup from 12 Mar 2026 already exists in this Google account. Backing up now will REPLACE it. Restore it instead?"* [Restore] [Replace] [Cancel].
  2. Upload the new file under a temporary name (`finance-backup.ftbk.uploading`).
  3. Verify: the Drive file's size matches the local file's size, and its `md5Checksum` (if returned by the API; S-02 confirms) matches the local MD5.
  4. Delete the old `finance-backup.ftbk`, then rename the new one to the final name.
  5. If any step fails, the old backup is untouched; the leftover temp file is cleaned up on the next run.
- **Uploads:** multipart upload for ≤ 5 MB, resumable upload above that (Drive REST v3). Retry with exponential backoff on 429/5xx; give up after 3 attempts and record it in `backup_log`.
- **Network rule (R-47):** check `expo-network` state: Wi-Fi only (default) or any network.

## 5. Schedules (R-41)

Options: **Never · Daily · Weekly · Monthly · Manual only ("Back up now" button)**.

`backupDue()` = enabled && Drive connected && password cached && network rule satisfied && `now − last_success ≥ period`.

Triggers (because iOS doesn't honour exact schedules; see 02 §D):
1. **App open / resume:** run `backupDue()` → back up silently with a small progress indicator.
2. **Background task** (`expo-background-task`, minimum interval requested 12 h): run `backupDue()`. Best effort: Android WorkManager is fairly reliable;
   iOS runs it at the system's discretion (often overnight) and **never after the user swipes the app away**.
3. **Manual:** "Back up now".

The UI never claims a backup happened unless `backup_log` has a success: "Last backup: today 02:14 · 1.2 MB · Google Drive (a…@gmail.com)".
If the last success is older than 2× the period, Settings shows a warning badge.

## 6. Restore

**On a fresh install (R-43):** onboarding offers **Restore from Google Drive** → sign in → `files.list` → shows date, size and app version of the backup → enter backup password →
download to cache → verify magic/format → derive key → decrypt (GCM tag check = integrity + right password) → write plaintext snapshot to cache →
`PRAGMA integrity_check` → check `schema_version` (newer than the app → refuse) → create a new SQLCipher DB with this device's key and import
(`sqlcipher_export` into it, or the S-01 equivalent) → run migrations → delete all temp files → open dashboard.

**From Settings on an existing install:** same flow, but first a hard warning: *"This replaces ALL data on this phone with the backup from <date>."*
The current DB is kept as `finance.db.pre-restore` until the restore succeeds, then deleted (rollback on failure).

**Wrong password:** GCM authentication fails → "Wrong password or damaged file". Unlimited retries; nothing is modified until success.

## 7. Export and import (R-45)

- **Export:** builds the same `.ftbk` (password required) into cache → share sheet (`expo-sharing`) → user picks Files / Drive app / email. The file is deleted from cache afterwards.
- **Import:** `expo-document-picker` → same restore pipeline as §6.
- The app registers no file-type association in v1 (so other apps can't push files into it); Later: "Open with" support.

## 8. Edge cases checklist (each becomes a test)

| Case | Behaviour |
|---|---|
| App killed mid-upload | Old backup intact; temp file cleaned up next run |
| Drive full (`storageQuotaExceeded`) | Clear error, no retries until next trigger |
| Token revoked / user removed app access in Google settings | Settings shows "Reconnect Google Drive"; schedule paused |
| Backup made on Android, restore on iPhone | Works only if S-02 passes; otherwise documented workaround: export file → import |
| Two phones backing up to the same Google account | Last writer wins; the first-backup warning (§4.1) catches the common case. Documented limitation (no multi-device sync in v1) |
| Backup from a newer app version | Refused with "Update the app" |
| Backup from an older app version | Restored, then migrated |
| Very large DB (≥ 50 MB, e.g. later with attachments) | Resumable upload; progress UI; Later feature |
| Phone clock wrong | `created_at` informational only; ordering uses Drive's `modifiedTime` |
