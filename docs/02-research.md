# 02: Research log

All facts checked on **2026-11-28**. Tags: `VERIFIED` (official page read), `SECONDARY` (third-party), `UNVERIFIED` (open → spike/task).
"Read" means the page text was fetched and quoted; "search" means only search-result snippets were seen.

## A. Cross-platform framework: Expo / React Native

| Fact | Status | Source |
|---|---|---|
| Latest Expo SDK is **58** (announced 2026-10-15), built for iOS 27, with **React Native 0.88**. (Both "built for iOS 27" and "Xcode 26.4+ minimum" are quoted from Expo pages. They don't conflict: 26.4 is the *minimum* Xcode, and building against the iOS 27 SDK needs a newer Xcode; re-check which Xcode the EAS image uses.) | VERIFIED (read) | https://expo.dev/changelog/sdk-58, https://docs.expo.dev/versions/latest/ |
| SDK 58 support row: **Android 7+, compileSdk 37, targetSdk 36, iOS 16.4+, Xcode 26.4+**. | VERIFIED (read) | https://docs.expo.dev/versions/latest/ |
| SDK 57 (2026-06-30) shipped RN 0.86; SDK 56 (2026-05-21) RN 0.85; SDK 55 dropped the Legacy Architecture. | VERIFIED (read: 57) / SECONDARY (55, 56 snippets) | https://expo.dev/changelog/sdk-57 |
| Expo Go for SDK 58 was to reach the stores "within a few weeks" of release. Irrelevant for us: we need a **development build** anyway (native modules). | VERIFIED | https://expo.dev/changelog/sdk-58 |
| Expo "free" plan: **up to 15 Android and 15 iOS builds** (the page doesn't say "per month"), low-priority queue (90+ min waits at peak), 45-min timeout. Starter plan: **$19/month** incl. $45 build credit, high-priority queue. | VERIFIED (read) | https://expo.dev/pricing |

## B. Local database

| Fact | Status | Source |
|---|---|---|
| `expo-sqlite` config option **`useSQLCipher`** (default false) switches to SQLCipher. Not supported in Expo Go; needs prebuild/dev build. | VERIFIED (read) | https://docs.expo.dev/versions/latest/sdk/sqlite/ |
| The key is set with **`PRAGMA key = '…'`** right after opening. "If the app binary does not include SQLCipher, `PRAGMA key` has no effect and does not throw." **Check `PRAGMA cipher_version` at startup.** | VERIFIED (read) | same |
| expo-sqlite has `backupDatabaseAsync`, `serializeAsync` (→ Uint8Array), `deserializeDatabaseAsync`, `SQLite.defaultDatabaseDirectory`, session/changeset APIs. | VERIFIED (read: SQLCipher option, PRAGMA key, directory) / SECONDARY (backup/serialize APIs, from the fetch tool's summary) → S-01 | same |
| How these backup/serialize APIs behave **with SQLCipher** (encrypted pages vs plaintext, keyed target DB) | **UNVERIFIED** → spike **S-01** | n/a |
| Drizzle ORM supports expo-sqlite with bundled migrations (`useMigrations`), but its docs install **`drizzle-orm@rc` / `drizzle-kit@rc`** (release-candidate packages). | VERIFIED (read) | https://orm.drizzle.team/docs/connect-expo-sqlite |

## C. Google Sign-In and Google Drive

| Fact | Status | Source |
|---|---|---|
| Scope `drive.appdata` (`drive.appfolder`) = **non-sensitive** ("View and manage the app's own configuration data in your Google Drive"). | VERIFIED (read) | https://developers.google.com/workspace/drive/api/guides/api-specific-auth |
| `drive.file` = non-sensitive; `drive` and `drive.readonly` = **restricted** (restricted = heavy verification, possibly a paid security assessment). **Never request restricted scopes.** | VERIFIED (read) | same |
| Non-sensitive scopes "only require basic OAuth App Verification". | VERIFIED (read) | same |
| **appDataFolder is hidden** from the user and other apps; it "can't be accessed using the Drive UI"; it's deleted "when a user uninstalls your app from their My Drive", and "users can also delete your app's data folder manually" (so the user *can* delete it; the page says nothing about plain token revocation deleting it); files there can't be shared or trashed; the folder is auto-created on first write; "Only the application that created the data in the appDataFolder can access it." | VERIFIED (read) | https://developers.google.com/workspace/drive/api/guides/appdata |
| Whether "application" = the Cloud **project** (shared by our Android + iOS OAuth clients) or a single OAuth **client**. Determines whether an **Android backup can be restored on iPhone**. | **UNVERIFIED** (one SECONDARY source says one project shares it; a forum says different client IDs see different folders) → spike **S-02** | https://docs.portalhq.io/resources/backup-options/gdrive (secondary) |
| appDataFolder size limit / quota accounting | **UNVERIFIED** (not stated). Assumed to count against the user's Drive quota; verify in S-02 | n/a |
| Whether `drive.file` keeps access to app-created files after reinstall / on a new device | **UNVERIFIED** (no official statement found). Not needed if we use appDataFolder | n/a |
| OAuth consent screen in **Testing**: max **100 test users**; test users' authorizations (and refresh tokens) **expire 7 days** after consent. → we must **publish to "In production"** before store release. | SECONDARY (official page, seen only as a search snippet) | https://support.google.com/cloud/answer/15549945 |
| **Brand verification** is required only if the app is External + Published **and** wants to show its logo/name on the consent screen. Needs a public home page, a privacy policy on the **same domain**, and domain ownership in Google Search Console. Takes about **2–3 business days** (sensitive scopes ~10 business days; restricted ~6 weeks). | VERIFIED (read) | https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification, https://support.google.com/cloud/answer/13463817 |
| User cap for unverified apps applies to **sensitive/restricted** scopes (100 users, lifetime). Not stated for non-sensitive-only apps. | VERIFIED (read) / gap noted | https://support.google.com/cloud/answer/13463817 |
| `@react-native-google-signin/google-signin`: free **"Original"** module is "built on the deprecated legacy Android Google Sign-In SDK … remains functional"; Android + iOS only. Paid **"Universal"** module uses Android Credential Manager; **$79/year personal**, $249/year team; "EAS customers may be eligible for a free license". Universal requirements table: expo 54+, RN 0.81+. | VERIFIED (read) | https://react-native-google-signin.github.io/docs/install, …/docs/original, https://universal-sign-in.com/#pricing |
| Original module: `configure({ scopes })`, `addScopes()`, `getTokens()` → `{ idToken, accessToken }`; on iOS `getTokens()` refreshes expired tokens. Neither module works in Expo Go. | VERIFIED (read) | same |
| Whether the Original module still works with Expo SDK 58 / RN 0.88, and how Universal requests the `drive.appdata` scope on Android | **UNVERIFIED** → spike **S-03** | n/a |

## D. Background work (scheduled backups)

| Fact | Status | Source |
|---|---|---|
| `expo-background-task`: Android uses WorkManager; **minimum interval 15 min**, default 12 h. | VERIFIED (read) | https://docs.expo.dev/versions/latest/sdk/background-task/ |
| iOS uses BGTaskScheduler; "the system may choose to run the task at a later time"; "short intervals are often ignored; the system typically runs background tasks during specific windows, such as overnight." | VERIFIED (read) | same |
| Tasks run only with enough battery (or charging) **and network available**. "Background tasks are stopped if the user kills the app"; on iOS swiping the app away "fully terminates it". Not available on iOS simulators. | VERIFIED (read) | same |
| **Consequence:** a WhatsApp-style exact schedule can't be guaranteed on iOS. Plan: background task (best effort) **plus** a "backup due?" check every time the app opens/resumes (see 05). | n/a (design, not a fact) | n/a |

## E. Crypto libraries

| Fact | Status | Source |
|---|---|---|
| `react-native-quick-crypto` implements WebCrypto **AES-GCM** encrypt/decrypt and **PBKDF2** deriveBits/deriveKey; installed with `expo install` + prebuild. | SECONDARY (coverage page snippet) | https://margelo.github.io/react-native-quick-crypto/docs/introduction/coverage |
| scrypt / Argon2id availability and speed in RN | UNVERIFIED → spike **S-04** | n/a |
| PBKDF2 speed on a low-end Android at a high iteration count | **UNVERIFIED** → spike **S-04** | n/a |

## F. Charts

| Fact | Status | Source |
|---|---|---|
| Victory Native XL is built on React Native Skia + Reanimated + Gesture Handler (GPU canvas); react-native-gifted-charts is simpler/"polished out of the box". | SECONDARY | https://github.com/FormidableLabs/victory-native-xl, https://blog.logrocket.com/top-react-native-chart-libraries |
| Compatibility of each with Expo SDK 58 / New Architecture | **UNVERIFIED** → spike **S-06** | n/a |

## G. Google Play

| Fact | Status | Source |
|---|---|---|
| Personal accounts created after 2023-11-13 must run a **closed test with ≥12 testers opted in continuously for ≥14 days** before applying for production; the application asks for a summary of tester feedback; review "usually takes seven days or less". Insufficient engagement → keep testing. | VERIFIED (read) | https://support.google.com/googleplay/android-developer/answer/14151465 |
| From **2026-08-31**, new apps and updates must **target Android 16 (API 36)**. Expo SDK 58 targets 36. Expect API 37 around Aug 2027 (secondary). | SECONDARY (official page, seen only as a search snippet) | https://developer.android.com/google/play/requirements/target-sdk |
| **Financial features declaration** is mandatory for every app, including test tracks. Apps without financial features must still certify "My app doesn't provide any financial features". Extra documents are needed only for personal-loan features (direct lender, facilitator). | VERIFIED (read) | https://support.google.com/googleplay/android-developer/answer/13849271 |
| Our app *records* loans; it doesn't lend or facilitate. Inference: declare **"doesn't provide any financial features"**. | UNVERIFIED (our inference; Google doesn't address this case) → task **T-FIN** at submission | same |
| **Data safety**: "'Collect' means transmitting data from your app off a user's device." On-device-only processing needn't be disclosed. **End-to-end encrypted** data that's "unreadable by you or anyone other than the sender and recipient" needn't be disclosed. FAQ: a user's own Drive upload isn't collection *if the app never collects or accesses the data*. Even apps collecting nothing must fill the form **and give a privacy-policy link**. | VERIFIED (read) | https://support.google.com/googleplay/android-developer/answer/10787469 |
| **Android developer verification**: for Play apps, "for most Play developers, no new action is required … Google Play automatically registers 99% of apps." Enforcement starts 2026-09-30 in BR/ID/SG/TH, globally "2027 and beyond". | VERIFIED (read) | https://developer.android.com/developer-verification |
| Play registration fee: one-time; amount **$25** appears only as a comparison in the verification FAQ. | SECONDARY (amount appears only on a Google page about developer verification) | developer-verification FAQ |
| Organization accounts need a **D-U-N-S** number (free, up to 30 days). Org account is mandatory for apps that *provide* financial products (banking, loans, trading…). | VERIFIED (read) | https://support.google.com/googleplay/android-developer/answer/13628312, …/13634885 |

## H. Apple App Store

| Fact | Status | Source |
|---|---|---|
| Since **2026-04-28**, uploads must be built with **Xcode 26+ / iOS 26 SDK**. (EAS builds with current Xcode; SDK 58 needs Xcode 26.4+.) | SECONDARY (official page, seen only as a search snippet) | https://developer.apple.com/news/upcoming-requirements/ |
| Developer Program: **US$99/year** for both individuals and organizations (local currency shown at enrollment; Indian users report ₹8,700, SECONDARY). India enrollment is through the Apple Developer app. Organizations need a D-U-N-S number. | SECONDARY (official page, seen only as a search snippet) | https://developer.apple.com/support/enrollment/ |
| Guideline **5.1.1(ix)**: "Apps that provide services in highly regulated fields (such as banking and financial services…) **or that require sensitive user information** should be submitted by a legal entity…, and not by an individual developer." | SECONDARY (official page, partly summarized by the fetch tool; re-check wording) | https://developer.apple.com/app-store/review/guidelines/ |
| Guideline **3.2.1(viii)**: apps for "financial trading, investing, or money management should be submitted by the financial institution performing such services". | SECONDARY (official page, partly summarized by the fetch tool) | same |
| Whether a manual, offline expense tracker triggers 5.1.1(ix) for an **individual** account | **UNVERIFIED**: risk **K-03**. Forum reports show reviewers apply (ix) broadly | https://developer.apple.com/forums/thread/717500 (secondary) |
| Export compliance: apps using **standard encryption algorithms** need an export-compliance determination; "it's your responsibility to review the EAR…". France's controls cover "Secure Storage". Which exemption (if any) fits SQLCipher + AES-GCM backups, and whether a French declaration is needed | **UNVERIFIED**: task **T-EXPORT** in 07 (resolve before first TestFlight upload) | https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance |
| Privacy manifest: Required-Reason API categories commonly cited are file timestamp, system boot time, disk space, active keyboards, UserDefaults. Expo packages ship their own `PrivacyInfo`; the app's manifest is configured in app config. Some SDK manifests have had issues. | SECONDARY | https://docs.expo.dev/guides/apple-privacy/ |
| Third-party SDKs that need a privacy manifest include **GoogleSignIn, GTMAppAuth, GTMSessionFetcher, GoogleUtilities** (all pulled in by Google Sign-In). | VERIFIED (read) | https://developer.apple.com/support/third-party-SDK-requirements/ |

## I. Development without a Mac (the owner has no Mac yet)

| Fact | Status | Source |
|---|---|---|
| EAS Build compiles iOS in the cloud on macOS workers; EAS Submit uploads to App Store Connect. **A Mac isn't required to build or ship iOS.** | SECONDARY (inferred from the pricing page listing iOS builds and "Submit to … App Store") → proven by S-07 | https://expo.dev/pricing |
| iOS **Simulator** and Xcode debugging need a Mac. A physical iPhone can run a development build installed via EAS internal distribution (ad hoc; requires a paid Apple account and device registration). | UNVERIFIED → S-07 | https://docs.expo.dev/build/internal-distribution/ |
| Android emulator + Maestro run on Windows. | UNVERIFIED → task **T-WINDEV** (week 1 setup) | n/a |

## J. Added after review round 2 (sources for facts used in other files)

| Fact | Status | Source |
|---|---|---|
| On Android 12+, on devices from some manufacturers, `android:allowBackup="false"` disables cloud backup but **not device-to-device transfer**; `dataExtractionRules` with `<device-transfer>` excludes are needed. | SECONDARY (read by the round-1 reviewer, quoted in 12) → **S-08** | https://developer.android.com/about/versions/12/behavior-changes-12 |
| PBKDF2-HMAC-SHA256 ≥ 600,000 iterations (OWASP password-storage guidance). | SECONDARY (commonly cited; not re-read) | https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html |
| App Store Connect needs an EU **DSA trader** declaration for EU distribution. | UNVERIFIED (reviewer's knowledge) → task **T-DSA**, week 0 | n/a |
| New Play personal accounts must verify access to a physical Android device in the Play Console app. | UNVERIFIED (reviewer's knowledge) → task **T-PLAYVERIFY**, week 0 | n/a |
| Apple Support can convert an individual membership to an organization. | SECONDARY (forum report) | https://developer.apple.com/forums/thread/717500 |
| `node:sqlite` works without a flag from Node 22.13. | UNVERIFIED (reviewer's knowledge) → CI pins Node ≥ 22.13; the first CI run confirms | n/a |
| Indian banks usually extend tenure (not EMI) on floating-rate changes. | UNVERIFIED (common practice) → user-selectable `on_rate_change` | n/a |
| Play review time for closed-track **updates** (budgeted 1–3 days). | UNVERIFIED estimate → measured on the first update | n/a |
