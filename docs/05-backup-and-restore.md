# 05: Backup, restore, export, import

Requirements: R-40…R-47, R-49, R-52, R-56. Depends on spikes **S-01** (snapshot), **S-02** (appDataFolder across clients/reinstall), **S-03** (sign-in/token),
**S-04** (KDF), **S-05** (background pipeline), **S-09** (Drive metadata behaviour). Revised after review round 1 (F-01, F-02, F-07…F-10, F-15…F-17, F-30, F-31, F-33, F-39).

## 0. Principles

1. **Never destroy the last good backup** before a newer one is fully committed and verified.
2. **Never overwrite someone else's backup silently**: another phone, another app version, another person.
3. **No plaintext financial data ever touches disk outside the encrypted DB** (memory-only snapshot where possible).
4. **One global lock**: backup, restore, export, import and the background task never run at the same time (an in-process mutex plus a lock row/file).

## 1. The backup file (`.ftbk`, format v1)

Identical bytes for Drive upload and Export.

```
offset  bytes  content (all integers little-endian)
0       4      magic "FTBK"
4       2      format_version = 1
6       4      header_length  (≤ 4096, else reject before allocating)
10      n      header JSON (UTF-8). NOT secret, contains no financial data:
               { "kdf": {"name": "PBKDF2-SHA256" | "scrypt" | …, params…, "salt": b64},
                 "cipher": "AES-256-GCM", "nonce": b64(12),
                 "schema_version": 3, "app_version": "1.2.0", "created_at": "…Z" }
10+n    …      ciphertext ‖ 16-byte GCM tag
```

- **AAD = the raw file bytes from offset 0 to the end of the header** (magic, version, length and the exact header bytes as written, never re-serialised), so a downgrade or header tamper fails authentication.
- No `payload_bytes` and no record counts in the header (they leak activity; the ciphertext length is unavoidable).
- A fresh random nonce for every file. The salt is fixed per password (see §2).
- v1 encrypts the payload in one shot (fine for ≤ ~20 MB). **Format v2 (planned, before attachments exist):** chunked AEAD (STREAM construction) so large payloads never sit fully in the JS heap.
- **Self-check:** after producing a file, the app decrypts it once in memory and runs `PRAGMA integrity_check` on the result **before** uploading or sharing.

**Payload** = a plain SQLite database image produced in memory (§3).

## 2. Keys and passwords

- **Backup password**: chosen once. Rule: zxcvbn score ≥ 3, **or** accept an app-generated 5-word passphrase (offered by default). Warning screen:
  *"If you forget this password, nobody, including us, can recover your backup."*
- **KDF**: chosen by S-04. Preference order: **Argon2id or scrypt** if a native implementation is available and fast enough on a low-end Android phone; otherwise **PBKDF2-SHA256 ≥ 600,000** iterations.
  The algorithm and parameters live in the header, so they can be strengthened later.
- **Derived key cached, password never stored.** When automatic backups are on, the app stores the **32-byte derived key + its salt** in secure store (class: §06 D-08),
  not the password. Each new file reuses that salt and gets a new nonce. Changing the password = new salt + new key; the next backup replaces the file.
- **Manual-only mode (no cached key):** "Back up now" and Export ask for the password every time (G-30).
- **After a password change**, the *previous* generation is still encrypted with the old password; Advanced restore labels it "uses your previous password".
- **Password check-ins** (against K-01): 7 days after setup, then every 90 days, the app asks the user to type the password and verifies it by deriving the key and comparing it with the cached one (constant-time). The user can postpone.
- **Reinstall hygiene:** iOS Keychain items can survive app uninstall. On first launch with no DB, the app **wipes all its secure-store items** before onboarding.

## 3. Making the snapshot (S-01 picks the method)

Candidates, in order of preference:
- **A (memory only):** `ATTACH DATABASE ':memory:' AS snap KEY ''` → `SELECT sqlcipher_export('snap')` → serialize `snap` to bytes (expo-sqlite `serializeAsync`, if it can target an attached/in-memory DB) → encrypt. Nothing is written to disk.
- **B (temp file, hardened):** export to `cache/backup-tmp/snap.db` with `journal_mode=MEMORY`, iOS file protection *CompleteUntilFirstUserAuthentication* (a *Complete* file can't be created or read while the phone is locked, which is when background backups run, G-07); encrypt; delete the **whole directory** (`backup-tmp/`) in `finally` and at every app start.
- **C:** expo-sqlite `backupDatabaseAsync` / `serializeAsync` on the main DB, if S-01 shows they produce plaintext from SQLCipher.

Pre-backup sanity gate (F-10): `PRAGMA integrity_check` and `PRAGMA foreign_key_check` must pass. For **unattended** backups, also compare the record count with the count at
the last successful backup (stored **locally**, not in the header). A drop of more than 30% or more than 200 records pauses the automatic backup and asks the user
("Your data shrank a lot since the last backup. Back up anyway?").

## 4. Google Drive (scope `drive.appdata` only)

**Sign-in:** Settings → Backup → "Connect Google Drive" → consent → the app shows the connected email.

**Where:** the hidden **appDataFolder** of that Google account. Facts (VERIFIED, 02 §C): users can't open it in the Drive UI, **but they can delete it manually** (Drive settings → Manage apps),
and it's deleted if they uninstall the app from their My Drive. The Settings screen explains this, and offers **"Delete my backup from Google Drive"**.

**Identity metadata on every backup file** (Drive `appProperties`; behaviour confirmed in S-09):
`role=backup`, `state=committed|uploading`, `generation` (integer, +1 per backup), `install_id` (random UUID per installation, device-local),
`schema_version`, `created_at`.

**"One backup" in the UI, two generations on Drive (F-01, F-10).** The user sees one backup (the latest). Drive holds at most **two committed files**: *latest* and *previous*.
Restore offers the previous one only behind "Advanced → restore the older backup". This keeps the owner's "one file, overwrite" model while making a bad overwrite recoverable.

**Upload algorithm (crash-safe):**
1. `files.list` (appDataFolder, `appProperties has role=backup`) → find *latest* committed (highest `generation`).
2. **Ownership check, before every upload (F-02, F-09):**
   - If *latest* has an `install_id` ≠ this install's ID **and** this install hasn't already acknowledged that ID for **this Google account** → stop. Ask: *"This Google account has a backup from another phone (created <date>). Replacing it will lose that phone's data. Restore it, Replace it, or Cancel?"* Scheduled backups stay paused until the user answers.
   - If *latest*.`schema_version` > ours → refuse ("A newer app version made this backup. Update the app first.").
   - The acknowledgement is stored device-locally per (install_id, Google account) and cleared on any account change.
3. Create the new file with `state=uploading`, `generation = latest+1` (multipart ≤ 5 MB, resumable above).
4. Verify: Drive-reported `size` (and `md5Checksum` if S-09 confirms it's returned for appDataFolder files) equals the local values.
5. Mark the new file `state=committed` (metadata-only `files.update`).
6. Delete committed files older than *previous* (keep the newest two). Delete stale `uploading` files only if they're **older** than the newest committed file (never the only copy).
7. Any failure before step 5 leaves *latest* untouched. Retries: exponential backoff on 429/5xx, at most 3 attempts per trigger; the result goes to `backup_log`.


**Normal overwrite warning (R-42, G-15):** when backup is first enabled for an account, and on the first "Back up now" per account: *"This replaces your Google Drive backup from <date>. Continue?"*. After that, scheduled backups overwrite silently, as WhatsApp does.

**"Delete my backup from Google Drive" (R-49, G-17):** confirm → take the global lock → delete **all** `role=backup` files (committed and uploading) in appDataFolder → turn the schedule off → clear ownership acknowledgements for that account → log to `backup_log`.

**Binary transfer (G-18):** upload/download must move raw bytes without base64 (React Native `fetch` handles binary bodies poorly). Use `expo/fetch` or expo-file-system's upload/download with an **encrypted** temp file; S-09 confirms at 10 MB.

Restore candidates = committed files (newest first). If no committed file exists but an `uploading` one does, it's offered as *"incomplete backup, may fail"* (never auto-deleted).

**Network rule (R-47):** Wi-Fi only (default) or any network (`expo-network`).

## 5. Schedules (R-41)

Options: **Never · Daily · Weekly · Monthly · Manual only**.

`backupDue()` = enabled ∧ Drive token available ∧ derived key cached ∧ ownership acknowledged ∧ network rule ∧ `now − last_success ≥ period`.

Triggers: (1) **app open/resume**; (2) **expo-background-task**, requested every 12 h, best effort (iOS often overnight; never after the user swipes the app away); (3) **"Back up now"**.

**Health shown immediately, not after 2× the period (F-08):** if backup is enabled but any precondition fails (no key, token revoked, ownership question pending, Drive full),
Settings and the dashboard show a badge right away with the reason and a one-tap fix. "Last backup" text comes only from successful `backup_log` rows.

## 6. What's inside the backup vs device-local (F-08)

| Data | In backup? | Where it lives on device |
|---|---|---|
| Accounts, categories, transactions, loans, investments, valuations | Yes | SQLCipher DB |
| Shared preferences: currency (+ minor-unit exponent), week start, display options | Yes | DB `settings` table |
| **Device-local**: install_id, lock on/off + timeout, backup frequency, Wi-Fi rule, connected account, ownership acknowledgements, last-backup record count, `backup_log` (time, result, `size_bytes`, error), notification prefs | **No** | Separate small **device DB** (`device.db`, SQLCipher with its **own** key) + secure store |

After restoring on a new phone: the lock is off (re-enable if the device supports it); backup is **not** enabled until the user answers *"Keep backing up to <account>?"* (which also caches the key);
`backup_log` starts empty.

## 7. Restore (F-07, F-15, F-39)

**Pipeline:** get the file (Drive download or document picker) → parse with limits (magic, version, header ≤ 4 KB) → ask for the password → derive the key → decrypt **in memory** (GCM tag = right password + intact file) → load the payload into memory as a DB with `PRAGMA trusted_schema=OFF` and `PRAGMA query_only=ON` → validate.

**Mechanism (decided in S-01, G-03):** preferred = deserialize the payload into an **ATTACHed `:memory:` schema of the keyed `finance.db.restoring` connection**, so `INSERT … SELECT` works inside one connection. Fallback = the payload in its own in-memory connection, with rows copied **in JS in batches** (e.g. 500 rows per statement) between the two connections. Neither writes plaintext to disk.

**Validate, don't trust (F-15):**
- The payload's `_migrations` table is the source of truth for its schema version; it must match the header's `schema_version`, or reject.
- If newer than the app → refuse with "Update the app". If older → OK.
- Compare `sqlite_master` with the exact expected schema for that version (table/column list); any unknown trigger/view/table → reject.

**Import by copying rows, never by trusting the file:** create a fresh `finance.db.restoring` (SQLCipher, this device's key), run **our** migrations up to the payload's version,
copy rows table by table with our own SQL (`INSERT … SELECT`, or the JS batch fallback), run the remaining migrations up to current, then
`integrity_check` + `foreign_key_check`.

**Swap as a persisted state machine** (`restore.json` marker in app storage: `{phase, paths}`):
1. `prepared`: `finance.db.restoring` complete and verified.
2. Close every connection (UI provider, hooks, background task: the global lock is held), `PRAGMA wal_checkpoint(TRUNCATE)` on the current DB.
3. `swapping`: rename `finance.db` (+`-wal`/`-shm` if present) → `finance.db.pre-restore`; rename `finance.db.restoring` → `finance.db`.
4. `verifying`: open the new DB; **row counts per table must equal the validated payload's counts** (an empty backup is valid) → `done`: delete `.pre-restore`, delete the marker.
5. **App start reads the marker:** `prepared` → discard `.restoring`; `swapping` → finish or roll back from `.pre-restore`; `verifying` → re-verify or roll back. A crash at any point leaves exactly one valid DB.
6. Remount the DB provider (single React context re-keyed after restore; no OTA/`expo-updates` dependency).

**Fresh-install restore (R-43):** onboarding → "Restore from Google Drive" (sign in → list → shows date and app version) or "Import a backup file" → pipeline above.
A **Drive** restore records an ownership acknowledgement for that file's (`install_id`, account), so the next backup from this phone doesn't ask "backup from another phone?" about the user's own backup (G-14). A file import doesn't (the file may be anyone's).
**Existing install:** a hard warning first: *"This replaces ALL data on this phone with the backup from <date>."*
**Wrong password:** "Wrong password or damaged file"; nothing is changed; unlimited retries.

## 8. Export and import (R-45)

- **Export:** produce `.ftbk` in memory → write to `cache/export/` → share sheet → delete after the share sheet closes (and on next start).
- **Import:** document picker → restore pipeline (§7).
- No file-type association in v1.

## 9. Edge cases (each becomes a test, see 08)

| Case | Behaviour |
|---|---|
| App killed at any upload step | *latest* intact; the new file stays `uploading` and is cleaned up only once a newer committed file exists |
| App killed at any restore step | `restore.json` marker drives finish-or-rollback at next start |
| Two phones on one Google account | Ownership check stops the second phone before its first overwrite and after any change of owner |
| Switch Google account | Ownership check runs again for the new account; never overwrites the other person's file silently |
| Mass delete / logic bug before a nightly backup | Shrink gate pauses unattended backup; the *previous* generation is still on Drive |
| Drive full / token revoked / folder deleted by the user | Badge + reason immediately; the next backup recreates the folder |
| Backup from newer app / older app | Refused / restored then migrated |
| Android → iPhone | Works via Drive only if S-02 passes; otherwise Export → Import |
| Crafted malicious file | Rejected by size limits, GCM tag, schema whitelist; rows copied by our SQL only |
