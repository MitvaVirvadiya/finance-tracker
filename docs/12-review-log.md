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
