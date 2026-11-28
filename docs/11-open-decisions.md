# 11: Open decisions (owner)

Each has a **recommended default**. If the owner doesn't answer, coding proceeds with the default, and changing it later is noted in the "cost of changing later" column.

| ID | Question | Recommended default | Why | Cost of changing later |
|---|---|---|---|---|
| Q-01 | Which **currency**? One for the whole app, or several? | **One currency (INR ₹)**, chosen at onboarding; multi-currency Later | Multi-currency needs exchange rates (network, or manual entry) and complicates every total | Medium (schema has room: add `currency` to accounts) |
| Q-02 | **Backup password**: mandatory, optional, or none? | **Mandatory** for Drive backups and exports | "Full privacy" means Google can't read it. Without a password the file is readable by anyone with Drive access | High: unencrypted backups already uploaded can't be un-leaked |
| Q-03 | Confirm: loan payments (EMIs) count in **Money out** (shown separately); loans paid straight to a dealer/builder are **not** in Money in (shown on the Loans screen only) | Yes to both | Mirrors "loan in income, investment in expense, shown separately" | Low (display-only formulas) |
| Q-04 | Track **money lent to friends** (receivables) in v1? | No (Later) | Keeps v1 scope tight | Low |
| Q-05 | Apple account: **individual or organization**? | Organization **if** you have (or can register) a business entity; otherwise individual + accept risk K-03 | Guideline 5.1.1(ix) risk for finance apps | Medium (+2–4 weeks if forced later) |
| Q-06 | App **name**, package/bundle ID (`<app-id>`, same on both stores), domain | Decide in week 0; e.g. `com.<you>.<appname>`; check name availability on both stores | IDs are permanent after the first upload | **Impossible** for package IDs after publishing |
| Q-07 | Pay for **Universal Google Sign-In** ($79/yr) now, or start on the free module? | Decide after spike S-03 | Avoid paying if the free one works | Low |
| Q-08 | Default **first day of week** | Monday | Common in India/ISO; user-configurable anyway | None |
| Q-09 | Default backup **frequency** after connecting Drive | Daily, Wi-Fi only | Matches WhatsApp-like expectation | None |
| Q-10 | Minimum OS | Expo SDK 58 minimums: **iOS 16.4+, Android 7+** | Free with the stack | Raising later drops old devices |

## Added after review round 1

| ID | Question | Recommended default | Why | Cost of changing later |
|---|---|---|---|---|
| Q-11 | You asked for a "small server" and Docker. The plan replaces the server with an in-app data layer and Docker with EAS + GitHub Actions (01 clarifications 1–2). **Do you agree?** | Yes | A server/port inside the app adds attack surface and no benefit; Docker doesn't build mobile apps | Low now, high later |
| Q-12 | **Key portability vs privacy.** Keys never leave the phone, so **without a backup, changing phones loses all data** (even with an iCloud/Google device restore). Accept this (with strong backup nudges), or let the iOS key travel inside encrypted iCloud backups (weaker privacy, iOS only; Android keys never travel)? | Keep keys on the device + mandatory "Protect your data" step | Consistent with "full privacy"; behaves the same on both OSes | Medium |
| Q-13 | **EU distribution**: declare DSA trader status (your address/phone shown publicly) or exclude EU storefronts? | Exclude EU at launch if you don't want contact details public; add later | Privacy of the developer | Low |
| Q-14 | Do you **already own a registered company** (LLP / Pvt Ltd)? | n/a, a fact to tell us | Decides whether the Apple organization fallback is +2–4 weeks or needs incorporation first | n/a |
| Q-15 | Investment returns on the dashboard: show **withdrawals (your own principal) and gains** as separate lines (plan), or only gains in Money in? | Separate lines, both in Money in | Matches "investment is part of the money flow, shown separately" without hiding principal coming back | Low (display only) |

## Added after review round 2

| ID | Question | Recommended default | Why | Cost of changing later |
|---|---|---|---|---|
| Q-16 | You asked for **one** backup file that's overwritten. The plan shows one backup but keeps the **previous** one hidden on Drive as a safety net (05 §4). OK? | Yes | A crash mid-upload or a bad overwrite can't destroy your only backup | Low |
