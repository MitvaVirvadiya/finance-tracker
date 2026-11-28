# 08: Testing and CI

The prototype's lesson: the browser test found 3 bugs that 45 unit tests missed. So **every phase ends with the app driven on a real device/emulator**, not just green unit tests.

## Test pyramid

| Level | Tool | Runs on | What it covers | Gate |
|---|---|---|---|---|
| Unit (domain) | Jest | Node (CI + local) | money formatting/parsing, balances, month/week/day summaries, EMI schedule & rounding, backup header encode/decode, `backupDue()` | every PR |
| Repository | Jest + `node:sqlite` via the `Db` interface | Node | every SQL query, migrations from empty **and** from each previous schema, constraints/triggers reject bad rows | every PR |
| Crypto | Jest + Node WebCrypto | Node | `.ftbk` round-trip, wrong password fails, header tamper fails (AAD), truncated file fails | every PR |
| Component | React Native Testing Library | Node | forms (amount keypad, category picker), dashboard tiles render the right totals | every PR |
| E2E | **Maestro** flows (`e2e/*.yaml`) | Android emulator (Windows/Linux), iOS simulator (Mac) | onboarding, add/edit/delete, transfer, loan + EMI, investment, month switch, export → import, lock | before every release; nightly once stable |
| Device-only | Manual script (checklist) | Real Android + real iPhone | SQLCipher active (`cipher_version`), Drive backup/restore, background task, biometrics, app-switcher blur, notifications | every release candidate |

**Golden fixtures:** keep a backup file from every released schema version in `tests/fixtures/backups/` (made from synthetic data) and test restore + migrate for each one.
This is what protects real users' backups across years.

**Cross-engine caveat:** `node:sqlite` (Node's SQLite build) ≠ SQLCipher on device. SQL behaviour is the same SQLite engine family, but version differences can exist,
so the device-only checklist re-runs a smoke query set on the phone (a hidden "self-test" screen in dev builds).

## Performance checks (N-01…N-03)

A dev-only "seed 10,000 records" button; measure cold start, dashboard query and backup time on the slowest test phone. Record the numbers in 12-review-log.md.

## CI (GitHub Actions)

```yaml
# .github/workflows/ci.yml (planned)
on: [pull_request, push to app/main]
jobs:
  check:   ubuntu-latest · node 22 · npm ci · npm run lint · npm run typecheck · npm test -- --ci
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
