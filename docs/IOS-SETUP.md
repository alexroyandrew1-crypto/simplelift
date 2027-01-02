# My Bench Pad for iOS: setup checklist

Branch `ios/v1` (draft PR into `main`). Nothing here has been submitted to Apple, and no Apple account,
certificate or key exists in this repository. The iOS project compiles in CI as an **unsigned simulator build**
(`.github/workflows/ios-build.yml`). StoreKit 2 purchases and Sign in with Apple are **not implemented yet**;
the code has seams for them (see "What is in the branch").

## What Alex must provide

1. **Apple Developer Program membership.** USD $99 / year, enrolled as an **individual** (or an organization, which
   needs a D-U-N-S number). Enrol at https://developer.apple.com/programs/enroll/ with the Apple Account that will own the app.
   Needed for signing, TestFlight and the App Store.
2. **App Store Connect app record.** In App Store Connect: My Apps > + > New App. Platform iOS, name "My Bench Pad: Workout Log",
   primary language English (Canada), bundle ID `app.simplelift` (register it first under Certificates, Identifiers &
   Profiles > Identifiers, with the **Sign in with Apple** and **In-App Purchase** capabilities enabled), SKU e.g. `simplelift-ios`.
   Note the numeric **Apple ID** of the app: it becomes the App Store link (`https://apps.apple.com/app/id<APPLE_ID>`),
   which goes into `APP_STORE_URL` in `config.js`.
3. **StoreKit subscription group** with the same pricing as Google Play (docs/SUBSCRIPTION-SETUP.md):
   - One subscription group, e.g. "My Bench Pad Pro".
   - **Monthly**: product ID e.g. `simplelift_pro_monthly`, 1 month, **CA$3.99 / month**. Introductory offer: **free trial, 7 days**, new subscribers.
   - **Yearly**: product ID e.g. `simplelift_pro_yearly`, 1 year, **CA$24.99 / year**. Introductory offer: **free trial, 7 days**, new subscribers.
   - **Launch offer (yearly)**: on Google Play this is 7-day free trial, then **CA$19.99 for Year 1**, then CA$24.99 / year,
     for new subscribers in the first 30 days. An Apple introductory offer has a single type (free trial, pay as you go, or
     pay up front), so the trial and the CA$19.99 first year cannot be one introductory offer. Options: keep the **7-day free
     trial** as the yearly introductory offer and give the CA$19.99 first year through **offer codes**
     during the launch window, or make the introductory offer **pay up front CA$19.99 for 1 year** without the trial.
     Alex should pick one before the products are created.
   - Paid Apps Agreement, banking and tax forms must be completed in App Store Connect before subscriptions can be sold.
   - Add the subscription review screenshot and localized display names.
4. **Sign in with Apple.** App Store Review Guideline 4.8 requires an equivalent privacy-focused login option when an app
   uses a third-party login such as Google. Enable the capability on the App ID, and create a **Services ID** and a
   **Sign in with Apple key (.p8)** if the Worker will verify Apple identity tokens or exchange authorization codes
   (needed to revoke tokens when an account is deleted). Until this exists, the iOS app hides "Continue with Google"
   and offers email + password with the 6-digit emailed code.
5. **Signing for CI → TestFlight**, one of:
   - an **Apple Distribution certificate** (.p12 + password) and an **App Store provisioning profile** for `app.simplelift`, or
   - an **App Store Connect API key** (Users and Access > Integrations > App Store Connect API; Issuer ID, Key ID, .p8),
     which can also be used with automatic signing (`xcodebuild -allowProvisioningUpdates -authenticationKey...`).
   Store these only as GitHub Actions secrets, never in the repo. None are needed for the current unsigned build.
6. **iOS OAuth client for Google sign-in** in Google Cloud project **simple-lift-519110**: create an OAuth client of type
   **iOS** with bundle ID `app.simplelift`. The ID token it returns must be accepted by the Worker, so its client ID has to be
   added to the Worker var `GOOGLE_CLIENT_IDS` (alongside the web client ID). Add the reversed client ID as a URL scheme in
   `Info.plist` when Google Sign-In for iOS is added. Only needed if Google sign-in is offered on iOS (see item 4).
7. **App privacy ("nutrition labels")** in App Store Connect > App Privacy. Base it on the existing privacy policy
   (`privacy.html`) and the Play Data safety form: account email, workout data synced to the account, progress photos if
   stored on the server, purchase history. No ads, no tracking. Also a **privacy policy URL** and a **support URL**.
8. **In-app account deletion.** App Store Guideline 5.1.1(v): apps that support account creation must let users start
   account deletion inside the app. My Bench Pad already has Settings > Account & sync > Delete account; confirm it deletes
   the account and server data on iOS too. If Sign in with Apple is added, deletion must also revoke the Apple tokens.
9. **Worker changes to verify App Store transactions** (not built yet, no deploy):
   - New route `POST /billing/apple/verify` that takes the StoreKit 2 signed transaction (JWS) from the app.
   - Verify the JWS signature and certificate chain (Apple Root CA - G3), check `bundleId` = `app.simplelift`, and read
     `productId`, `expiresDate`, `offerType` (1 = introductory offer / free trial), `revocationDate`.
   - Optionally call the **App Store Server API** (`GET /inApps/v1/subscriptions/{originalTransactionId}`) for the current
     status, using a Worker secret: App Store Connect **In-App Purchase key** (.p8, Key ID, Issuer ID). Never commit it.
   - Configure **App Store Server Notifications V2** to a Worker URL for renewals, cancellations, refunds and billing retry.
   - Return the same shape the paywall already understands: `{ active, state, expiresAt }`.
10. **Decisions / content:** App Store screenshots (6.9" and 6.5" iPhone, iPad if supported), description, keywords,
    age rating, and updated Terms / Privacy text that mentions the App Store next to Google Play (`legal.js`, `privacy.html`,
    `delete.html` still describe Google Play only).

## What is in the branch

| Area | Status |
| --- | --- |
| `ios/` Capacitor 7.6.10 Xcode project, bundle ID `app.simplelift`, name "My Bench Pad" | Done |
| App icon (1024x1024, no alpha, from `icon.svg`) and splash (logo on #0a051c) | Done |
| Plugins: @capacitor/app, @capacitor/local-notifications, @capacitor/share (same versions as Android) | Done |
| Camera / photo library usage descriptions in Info.plist | Done |
| `scripts/build-ios-www.mjs` builds `www/` (gitignored) from the repo root web files | Done |
| Platform checks (`isIOSApp()`, `SL_PLATFORM` in `config.js`) | Done |
| Billing: `IOSBilling` provider seam in `billing.js`, `implemented=false`, iOS not locked by the paywall | Stub |
| Sign in: Google hidden on iOS, email + 6-digit code works | Stub / seam |
| Rate / Share / Manage subscription wording and links on iOS | Done (Rate hidden until `APP_STORE_URL` is set) |
| Keep screen on | Falls back to the web Wake Lock API (iOS 16.4+); optional native plugin later |
| "Open notification settings" when notifications are blocked | Not on iOS yet (button only shows in the Android app); iOS seam: open `UIApplication.openSettingsURLString` |
| Universal Links for shared plans / friend invites | Not yet (needs Associated Domains + `apple-app-site-association` on the Worker) |
| StoreKit 2 plugin, Sign in with Apple, Worker Apple verification | Not started (needs Apple Developer account) |

## Build locally (Mac with Xcode)

```sh
npm ci
node scripts/build-ios-www.mjs
npx cap sync ios
npx cap open ios        # or the unsigned CI build:
xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Debug \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

The iOS project uses CocoaPods (`ios/App/Podfile`); `npx cap sync ios` runs `pod install`. `ios/App/Pods`,
`ios/App/App/public` and build output are ignored by `ios/.gitignore`.

## Signed build for TestFlight: what CI will need (later step)

The Apple Developer Program membership is active (Dec 28, 2026). Signing, the App Store Connect app record and
TestFlight are a later step and are not set up yet. The current workflow stays an unsigned simulator build.

A signed archive + upload job on a macOS runner will need an **App Store Connect API key** (App Store Connect >
Users and Access > Integrations > App Store Connect API, role App Manager or Admin), stored only as GitHub Actions
repository secrets, never committed:

| Secret name | Contents |
| --- | --- |
| `APP_STORE_CONNECT_API_KEY_ID` | Key ID of the API key |
| `APP_STORE_CONNECT_API_ISSUER_ID` | Issuer ID shown on the API keys page |
| `APP_STORE_CONNECT_API_KEY_P8_BASE64` | The downloaded `.p8` private key, base64-encoded (it can only be downloaded once) |
| `APPLE_TEAM_ID` | 10-character Team ID (Membership details) |

With those, CI can use automatic signing (`xcodebuild -allowProvisioningUpdates -authenticationKeyPath ...
-authenticationKeyID ... -authenticationKeyIssuerID ...`) to archive for a generic iOS device, export an `.ipa`
with an App Store distribution profile, and upload it with `xcrun altool --upload-app` or
`xcrun iTMSTransporter`. Alternatively, store a Distribution certificate as `IOS_DIST_CERT_P12_BASE64` +
`IOS_DIST_CERT_PASSWORD` and a provisioning profile as `IOS_PROVISIONING_PROFILE_BASE64`.
Uploading to TestFlight also needs the app record for bundle ID `app.simplelift` in App Store Connect.
