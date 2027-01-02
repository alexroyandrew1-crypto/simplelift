# StoreKit (iOS Capacitor plugin, MYB-97)

Source: `ios/App/App/StoreKitPlugin.swift` (registered in `BenchBridgeViewController`, like `Appearance`). `billing.js` calls
`window.Capacitor.Plugins.StoreKit` only when `IOS_BILLING_ENABLED=true` in `config.js` (default `false`: the iOS app is not locked).
Same shape as `capacitor/play-billing`:

- `getProducts({productIds})` -> one entry per StoreKit product, `offers: [{basePlanId: 'monthly'|'yearly', offerToken: <productId>, phases}]`.
  A free-trial phase is included only when `isEligibleForIntroOffer` is true. `billing.js` merges the two products into one.
- `purchase({productId, offerToken})` -> `{productId, purchaseToken: <signed transaction JWS>, purchaseState, ...}`, `{pending:true}` or `{cancelled:true}`.
- `restore()` -> `AppStore.sync()` then `Transaction.currentEntitlements`: `{code:0, purchases:[...]}`.
- `acknowledge({purchaseToken})` = `Transaction.finish()`; `billing.js` calls it only after the Worker verified the JWS (or when server check is off). Purchases are returned with `acknowledged:false` and no `autoRenewing` (the Worker state decides).
- event `purchase` from `Transaction.updates`.

Apple references: Product (https://developer.apple.com/documentation/storekit/product), Product.purchase(options:)
(https://developer.apple.com/documentation/storekit/product/purchase(options:)).

**Not compiled or run**: there is no Mac here. Needs Xcode check; StoreKit 2 needs iOS 15 (the project target is 15.0, raised from 14.0 on the CEO's approval, MYB-105).

Worker: `POST /billing/apple/verify { signedTransaction }` (`worker/src/apple-billing.js`), 404 unless `BILLING_ENABLED="true"`.
It reads the transaction id from the JWS, then calls App Store Server API `GET /inApps/v1/subscriptions/{id}` (production, then sandbox on 404)
with an ES256 JWT (https://developer.apple.com/documentation/appstoreserverapi/generating-json-web-tokens-for-api-requests,
https://developer.apple.com/documentation/appstoreserverapi/get-all-subscription-statuses). Status values: 1 active, 2 expired,
3 billing retry, 4 grace, 5 revoked (https://developer.apple.com/documentation/appstoreserverapi/status).
Secrets to set by the owner, never committed: `APPLE_IAP_KEY_P8`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`. Product IDs in `wrangler.toml`
(`APPLE_PRODUCT_IDS`) and `IOS_PRODUCT_IDS` in `config.js` are placeholders until the App Store Connect products exist.

Known limits: Apple's response JWS signatures are not chain-verified (TLS + our API key only); no App Store Server Notifications V2;
introductory-offer trial is not told apart from other intro offers (state `active`); cancelled-but-paid shows `active`.
