# 07: Store release (Google Play + App Store)

Re-verify every item on release day; store rules change. Sources are in 02-research.md §G/§H.

## Accounts and one-time setup (owner tasks, start in week 0)

| Task | Who | Cost | Lead time | Notes |
|---|---|---|---|---|
| Google Play Console account (personal) | Owner | one-time (~$25, SECONDARY) | identity verification: days | Personal accounts must run the 12-tester / 14-day closed test (below). New personal accounts also verify **access to a physical Android device** through the Play Console mobile app, and developer contact details are shown publicly (UNVERIFIED, task T-PLAYVERIFY: confirm while signing up) |
| **EU Digital Services Act trader status** (both stores) | Owner | free | minutes | App Store Connect asks for trader status before EU distribution; traders' address/phone are shown publicly. Options: declare (and publish contact details) or exclude EU storefronts (Q-13; UNVERIFIED, task T-DSA) |
| Apple Developer Program (individual or organization; Q-05) | Owner | **$99/year** (SECONDARY) | individual: usually quick; **organization needs D-U-N-S (free; Apple page snippet says ~5 business days + 2 for Apple, Play says up to 30 days: SECONDARY)** | In India, enroll through the Apple Developer app (SECONDARY) |
| Domain + static site for **home page + privacy policy** | Owner + Claude | ~$10–15/year (estimate) | 1 day | Needed by both stores and by Google OAuth brand verification (policy must be on the same verified domain) |
| Google Cloud project + OAuth consent screen + OAuth clients (Android, iOS) | Claude (owner clicks) | free | 1 day | Scope `drive.appdata` only; External; publish to **In production** before release (Testing = 100 users + 7-day token expiry) |
| Google Search Console domain verification | Owner | free | minutes–hours | For brand verification (logo/name on the consent screen) |
| Expo account + EAS project | Claude | free tier (15+15 builds) | minutes | Starter $19/mo only if queues slow us down |
| Google Sign-In Universal licence (if S-03 says so) | Owner | $79/year (or free via EAS) | minutes | D-09 |
| GitHub repo (public), branch `app` | Done | free | n/a | **Public repo ⇒ never commit keys**: EAS secrets / GitHub secrets only |

**Signing keys:** let EAS manage the Android upload keystore and iOS certificates (backed up in the Expo account). Enrol in **Play App Signing**.
The Android **SHA-1** from the EAS keystore *and* the Play App Signing SHA-1 must both be registered on the Android OAuth client, or Google sign-in fails in production
(a classic failure: works in dev, fails from the Play Store).

## Google Play checklist

0. **Everything below except production access is needed before the first closed-track release** (work starts in week 3; the closed-track release is submitted at the end of week 6, 09), not at the end: a closed-track release goes through app review too, and needs the listing, privacy policy, Data safety, content rating, target audience and financial-features declaration (review F-18).
1. App created in Play Console; package name **`<app-id>`** (decided in Q-06 before the first upload in week 3; permanent).
2. **Target API 36** (Expo SDK 58 default, VERIFIED). From late Aug 2027 expect API 37 (SECONDARY).
3. **Internal testing** track first (no review wait), then a **closed testing** track.
4. **Closed test: ≥ 12 testers opted in continuously for ≥ 14 consecutive days** (VERIFIED). Then "Apply for production" with a summary of the testers' feedback.
   Review "usually seven days or less". **Recruiting 12 real testers is the owner's critical-path task** (friends/family with Android phones and Google accounts).
   Weak engagement → Google may ask to keep testing (VERIFIED wording).
5. Store listing: name, short and full description, icon 512², feature graphic 1024×500, ≥ 2 phone screenshots, category **Finance**, contact email, privacy-policy URL.
6. **Content rating** questionnaire; **target audience** (18+ recommended: finance); **ads: no**.
7. **Data safety**: "No data collected / shared" (06 §Store privacy). Privacy-policy link mandatory.
8. **Financial features declaration**: "My app doesn't provide any financial features" (inference; tracking ≠ lending; re-read options at submission) (task T-FIN).
9. **App access**: "All functionality available without special access" (no login).
10. Countries; pricing **free**.
11. Android developer verification: covered automatically by Play for Play-distributed apps (VERIFIED).

## App Store checklist

1. Bundle ID **`<app-id>`** (same as Android, Q-06); App Store Connect record; SKU.
2. Built with **Xcode 26+ SDK** (EAS image for SDK 58 uses Xcode 26.4+). Deployment target iOS 16.4 (Expo 58 minimum).
3. **TestFlight**: internal testers (up to 100 team members, no review) → external testers (beta review).
4. **Guideline 5.1.1(ix) risk (K-03):** finance apps "that require sensitive user information" may be told to submit from an **organization** account.
   Plan: submit as individual if Q-05 = individual; in App Review notes explain: *"Personal expense tracker. No financial services, no bank connections, no server: all data stays on device,
   optional end-to-end-encrypted backup to the user's own Google Drive."* If rejected under 5.1.1(ix): enroll/convert to an organization (needs D-U-N-S) and resubmit. Budget **+2–4 weeks if a legal entity already exists**.
   Apple's organization enrollment may not accept sole proprietorships/DBAs (reviewer's understanding, UNVERIFIED), so without a company this can mean incorporating first (weeks to months; Q-14).
   **Detect early:** submit a build for a *real* App Store review (manual release) at the end of week 8 (09), with the full feature set. TestFlight's beta review is lighter and won't reveal this. The same review also tests 3.2.1(viii) ("money management").
5. **App Privacy** label: "Data Not Collected" (T-PRIVACY: confirm Apple's definition of "collect" on its page at submission).
6. **Privacy manifest**: generated via app config + SDK manifests; fix any ITMS-91053 warnings EAS/App Store Connect report.
7. **Export compliance (T-EXPORT, UNVERIFIED → resolve in week 3, before the first TestFlight upload, and set `ITSAppUsesNonExemptEncryption` in app config so builds don't stall in App Store Connect):** we use standard algorithms (AES via SQLCipher, AES-GCM, PBKDF2), so App Store Connect
   will ask. Steps: read Apple's "Complying with encryption export regulations" and BIS guidance for mass-market/exempt status; decide `ITSAppUsesNonExemptEncryption` and whether any
   documentation (incl. the French declaration) must be uploaded. Don't guess this answer.
8. Screenshots (required iPhone sizes: UNVERIFIED, check App Store Connect at upload), description, keywords, support URL, privacy-policy URL, age rating.
9. **Sign in with Apple:** not required. Guideline 4.8 applies to apps whose *account login* uses a third-party login. Google sign-in here is only for connecting a backup
   destination, and the app has no accounts. State this in the review notes (re-check 4.8 wording at submission).

## Release process (repeatable)

```
git tag v1.0.0  →  GitHub Actions: lint + typecheck + tests
                →  eas build --platform all --profile production
                →  eas submit --platform android (to internal/closed track)
                →  eas submit --platform ios (to TestFlight)
                →  manual promotion to production in each console after testing
```

Over-the-air updates (EAS Update) are **not** used in v1: shipping JS changes outside store review adds risk for a finance app, and OTA requires a network fetch at startup (R-63).
