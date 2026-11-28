# 11: Open decisions (owner)

Each has a **recommended default**. If the owner doesn't answer, coding proceeds with the default, and changing it later is noted in the "cost of changing later" column.

| ID | Question | Recommended default | Why | Cost of changing later |
|---|---|---|---|---|
| Q-01 | Which **currency**? One for the whole app, or several? | **One currency (INR ₹)**, chosen at onboarding; multi-currency Later | Multi-currency needs exchange rates (network, or manual entry) and complicates every total | Medium (schema has room: add `currency` to accounts) |
| Q-02 | **Backup password**: mandatory, optional, or none? | **Mandatory** for Drive backups and exports | "Full privacy" means Google can't read it. Without a password the file is readable by anyone with Drive access | High: unencrypted backups already uploaded can't be un-leaked |
| Q-03 | Confirm money semantics: EMI payments count in **money out**; investment redemptions/maturity count in **money in** (shown separately) | Yes to both | Mirrors "loan in income, investment in expense, shown separately" | Low (display-only formulas) |
| Q-04 | Track **money lent to friends** (receivables) in v1? | No (Later) | Keeps v1 scope tight | Low |
| Q-05 | Apple account: **individual or organization**? | Organization **if** you have (or can register) a business entity; otherwise individual + accept risk K-03 | Guideline 5.1.1(ix) risk for finance apps | Medium (+2–4 weeks if forced later) |
| Q-06 | App **name**, package/bundle ID, domain | e.g. name "Ledgerly" (check trademark/store availability), ID `com.<you>.ledger` | IDs are permanent after the first upload | **Impossible** for package IDs after publishing |
| Q-07 | Pay for **Universal Google Sign-In** ($79/yr) now, or start on the free module? | Decide after spike S-03 | Avoid paying if the free one works | Low |
| Q-08 | Default **first day of week** | Monday | Common in India/ISO; user-configurable anyway | None |
| Q-09 | Default backup **frequency** after connecting Drive | Daily, Wi-Fi only | Matches WhatsApp-like expectation | None |
| Q-10 | Minimum OS | Expo SDK 58 minimums: **iOS 16.4+, Android 7+** | Free with the stack | Raising later drops old devices |
