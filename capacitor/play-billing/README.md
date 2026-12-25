# PlayBilling (Capacitor plugin, one class)

`billing.js` calls `window.Capacitor.Plugins.PlayBilling` for the required-subscription paywall.

The Android wrapper project is not in this repository. To add the plugin there:

1. Copy `PlayBillingPlugin.java` to `android/app/src/main/java/app/simplelift/billing/` (it replaces the earlier
   PlayBillingPlugin.java that was added to the local wrapper on Dec 11, 2026).
2. In `MainActivity.onCreate`, before `super.onCreate(...)`, keep `registerPlugin(PlayBillingPlugin.class);`.
3. In `android/app/build.gradle`: `implementation "com.android.billingclient:billing:8.0.0"` (Billing 8.x is accepted
   for new uploads until Aug 31, 2027). The library adds the `com.android.vending.BILLING` permission.

Methods exposed to JS:
- `getProducts({productIds})` -> `{products: [{productId, title, offers: [{basePlanId, offerId, offerToken, offerTags, phases: [{formattedPrice, priceAmountMicros, priceCurrencyCode, billingPeriod, billingCycleCount, recurrenceMode}]}]}], code}`
- `purchase({productId, basePlanId, offerToken, accountId})` -> the purchase (`purchaseToken`, `acknowledged`, `autoRenewing`, `pending`, `purchaseState`), or `{cancelled: true}`, or `{cancelled: true, alreadyOwned: true}`
- `restore()` -> `{purchases: [...], code}` (queryPurchases for subscriptions)
- `acknowledge({purchaseToken})` -> `{ok, code}`
- event `purchase` when a purchase completes outside the flow (e.g. a pending payment confirmed later)

The plugin compiled with `./gradlew :app:compileReleaseJavaWithJavac` against the local v50 wrapper (Billing 8.0.0).
