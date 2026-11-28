# 08: Testing and CI

The prototype's lesson: the browser test found 3 bugs that 45 unit tests missed. So **every phase ends with the app driven on a real device/emulator**, not just green unit tests.

## Test pyramid

| Level | Tool | Runs on | What it covers | Gate |
|---|---|---|---|---|
| Unit (domain) | Jest | Node (CI + local) | money formatting/parsing, balances, month/week/day summaries, EMI schedule & rounding, backup header encode/decode, `backupDue()` | every PR |
| Repository | Jest + `node:sqlite` via the `Db` interface | Node | every SQL query, migrations from empty **and** from each previous schema, constraints/triggers reject bad rows | every PR |
| Crypto | Jest + Node crypto, using the KDF S-04 picks (WebCrypto PBKDF2, `crypto.scrypt`, or an Argon2 package) | Node | `.ftbk` round-trip, wrong password fails, header tamper fails (AAD), truncated file fails | every PR |
| Component | React Native Testing Library | Node | forms (amount keypad, category picker), dashboard tiles render the right totals | every PR |
| E2E | **Maestro** flows (`e2e/*.yaml`) | Android emulator (Windows/Linux), iOS simulator (Mac) | onboarding, add/edit/delete, transfer, loan + EMI, investment, month switch, export → import, lock | before every release; nightly once stable |
| Device-only | Manual script (checklist) | Real Android + real iPhone | SQLCipher active (`cipher_version`), Drive backup/restore, background task, biometrics, app-switcher blur, notifications | every release candidate |

**Golden fixtures:** keep a backup file from every released schema version in `tests/fixtures/backups/` (made from synthetic data) and test restore + migrate for each one.
This is what protects real users' backups across years.

**Cross-engine caveat:** `node:sqlite` (Node's SQLite build) ≠ SQLCipher on device. SQL behaviour is the same SQLite engine family, but version differences can exist,
so the device-only checklist re-runs a smoke query set on the phone (a hidden "self-test" screen in dev builds).

## Tests added after review round 1 (F-35)

| Test | What it proves |
|---|---|
| **Cross-implementation `.ftbk`** | Files produced on a real Android and a real iPhone (quick-crypto) decrypt in Node CI, and Node-made files restore on both phones. Device-made golden files are committed (synthetic data) |
| **Fault injection (backup)** | A fake Drive server (local HTTP mock in Jest) returning 429/5xx, partial uploads, a missing `md5Checksum`, duplicate files; the upload is killed at every step of 05 §4 → *latest* is always intact |
| **Fault injection (restore)** | Kill/throw at every phase of the 05 §7 state machine → the next start finishes or rolls back, with exactly one valid DB |
| **Ownership** | Two simulated installs + account switch → no silent overwrite (05 §4 step 2); newer-schema backups are never overwritten |
| **Malicious payloads** | Payloads with extra triggers/views/tables, wrong `_migrations`, mismatched header → rejected |
| **Real store upgrade** | Install store build vN with data → update to vN+1 → the SQLCipher DB migrates in place (not only via restore), the pre-migration copy exists |
| **Encrypted at rest** | A hidden **self-test screen** in a `preview` build profile (identical to production plus a debug entry point) reads its own `finance.db` header and asserts the first 16 bytes ≠ `SQLite format 3\0`; Maestro taps it and checks the result. Maestro can't read the app sandbox and `run-as` fails on production builds (G-20) |
| **Money invariants** (property-based, fast-check) | Σ balances = Σ openings + Σ net flows; transfers net to zero; refunds never raise Income; investment cost basis ≥ 0 |
| **Dates** | Timezone changes, DST transitions, week-start boundaries, month ends (EMI day 31 in February) |
| **Release-only behaviour** | R8/Hermes production build runs the self-test screen; no `console.*` output |
| **Accessibility** | RNTL checks `accessibilityLabel`/roles on core controls; manual TalkBack/VoiceOver pass in week 9; dynamic type at 200% |

## Performance checks (N-01…N-03)

A dev-only "seed 10,000 records" button; measure cold start, dashboard query and backup time on the slowest test phone. Record the numbers in 12-review-log.md.

## CI (GitHub Actions)

```yaml
# .github/workflows/ci.yml (planned)
on: [pull_request, push to app/main]
jobs:
  check:   ubuntu-latest · node ≥ 22.13 (node:sqlite without a flag) · npm ci · npm run lint · npm run typecheck · npm test -- --ci
  e2e-android (later, nightly): ubuntu + Android emulator (reactivecircus/android-emulator-runner) + maestro
  release (on tag v*): eas build --platform all --non-interactive --profile production   (EXPO_TOKEN secret)
```

- Secrets live only in **GitHub Actions secrets** / **EAS secrets** (public repo).
- Branch protection on `app`: PRs need a green `check` job.
- Dependabot for npm + GitHub Actions.
- Lessons carried from the prototype CI: pin action **major** versions verified against real tags; run `actionlint`; call scripts with `bash script.sh` (Windows-committed files may lose `+x`); `.gitattributes` forces LF.

## Devices for testing

| Device | Why |
|---|---|
| Android emulator (API 36) on Windows | Daily development before the Mac arrives |
| One **low-end real Android** (2–3 GB RAM) | KDF speed (S-04), cold start, background task behaviour |
| One real iPhone (iOS 16.4+ ideally an older model) | Keychain, Face ID, BGTask, App Switcher blur. Background tasks don't run on the simulator (VERIFIED) |
| iOS simulator (Mac) | UI iteration, Maestro iOS flows |
