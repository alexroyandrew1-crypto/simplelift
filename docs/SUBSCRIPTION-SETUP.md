# Simple Lift required subscription: setup

Branch `swe/required-paywall`. Nothing here is deployed or uploaded.

Simple Lift was published on Google Play as a free download, and Google does not allow a free app to become a
paid download. So the listing stays free and the Android app requires a subscription (Google Play Billing).
Everyone pays: there is no allowlist or comp account.

## What Alex chose (Dec 25, 2026)
- Whole app paid. 7-day free trial that turns into a paid subscription unless cancelled.
- Monthly or yearly. Current price idea: **CA$2 / month** and **CA$10 / year**. These prices live only in Play
  Console; the app always shows the prices Google Play returns (`queryProductDetails`), never hardcoded ones.
- New users go through onboarding and the plan questions and see their matching plan first. The paywall
  ("Start your 7-day free trial to unlock this plan") appears when they save/use that plan, and everything
  beyond that preview is locked without an active subscription or trial.

## Play Console steps
1. **Upload a build with Billing first.** Subscription products only become queryable by the app after an app
   bundle that includes the `com.android.vending.BILLING` permission is on a track (internal testing is enough).
   The next release build must include `capacitor/play-billing/PlayBillingPlugin.java` and Billing 8.x.
2. **Create the subscription.** Play Console > Monetize > Products > Subscriptions > Create subscription.
   - Product ID: `simplelift_pro` (must match `BILLING_PRODUCT_ID` in `config.js` and `BILLING_PRODUCT_ID` in `worker/wrangler.toml`).
   - Name: e.g. "Simple Lift".
3. **Base plan: monthly.** Add base plan, ID `monthly`, auto-renewing, billing period **Monthly**. Set the price
   (idea: CA$2.00) for Canada and the other countries, then activate the base plan.
4. **Base plan: yearly.** Add base plan, ID `yearly`, auto-renewing, billing period **Yearly**. Set the price
   (idea: CA$10.00), then activate.
5. **Free-trial offer on monthly.** On the monthly base plan > Add offer, ID `trial7` (any ID containing "trial"
   lets the server label it as a trial), eligibility **New customer acquisition: never had this subscription**,
   phase: **Free trial, 7 days**. Activate the offer.
6. **Free-trial offer on yearly.** Same as step 5 on the yearly base plan (ID `trial7`), free trial 7 days. Activate.
7. **License testers.** Play Console > Settings > License testing: add the Google accounts used for testing.
   They get test cards and are never charged; test subscriptions renew on an accelerated schedule.
8. **Test on the internal testing track.** Install from the internal track opt-in link (Play Billing does not work
   on a sideloaded APK). Check: trial purchase, restore, cancel (access stays until the end), pending test card,
   declined renewal / grace period.
9. Payments profile, tax and banking must be set up in Play Console for subscriptions to be sold.

## App behaviour
- Enforced only in the Android app (Capacitor native). The website / installed PWA cannot use Play Billing and is not locked.
- Access: active, trial, grace period, and cancelled-but-not-yet-expired. No access: pending payment, on hold,
  paused, expired, revoked.
- Offline: the last successful Google Play answer is cached. A cached "active" answer is trusted for up to 7 days
  after that check, and never past a known expiry (the expiry is only known when server verification is on).
- Acknowledgement: the app acknowledges purchases on the device right after purchase and on every launch
  (Google refunds unacknowledged purchases after 3 days). The server also acknowledges when verification is on.
- Restore purchases and Manage subscription (opens Google Play > Subscriptions for `simplelift_pro`).

## Server (optional, not deployed)
`POST /billing/google/verify {purchaseToken}` checks the token with the Google Play Developer API
(`purchases.subscriptionsv2.get`) and acknowledges it. It answers 404 unless `BILLING_ENABLED = "true"`.
To turn it on later:
1. Google Cloud: create a service account, enable the Google Play Android Developer API.
2. Play Console > Users and permissions: invite the service account with permission to view financial data and manage orders for Simple Lift.
3. `npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON` (never commit it).
4. Set `BILLING_ENABLED = "true"` in `worker/wrangler.toml`, deploy the Worker, then set `BILLING_SERVER_VERIFY=true` in `config.js`.

`DEFAULT_PLAN = "paid"` still makes new accounts paid for the AI builder. When the subscription ships, set it to
`"free"`; AI access should then follow the verified Play subscription. Left unchanged on this branch so live
behaviour does not change before that release.

## Still to do
- Copy the plugin into the Android wrapper and build the next AAB (not done here).
- Real-time developer notifications (Pub/Sub) for renewals/cancellations; today the app re-checks on launch and resume.
- Translations: paywall text is English (other languages fall back to English).
- Server-side enforcement of AI endpoints by subscription (needs server verification on, and a way to tie a Play
  purchase to requests, since the app does not require sign-in).
