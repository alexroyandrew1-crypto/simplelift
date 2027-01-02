import Foundation
import Capacitor
import StoreKit

/// window.Capacitor.Plugins.StoreKit: StoreKit 2 subscriptions, same JS shape as the Android PlayBilling plugin.
/// Needs iOS 15+ (StoreKit 2); the project target is 15.0, the #available guards are kept as a safety net.
/// Apple: https://developer.apple.com/documentation/storekit/product
@objc(StoreKitPlugin)
public class StoreKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreKitPlugin"
    public let jsName = "StoreKit"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "acknowledge", returnType: CAPPluginReturnPromise)
    ]
    private var updates: Any?
    // Verified but unfinished transactions by JWS. finish() runs only when the app reports the Worker verified it (acknowledge).
    private let pending = PendingTx()

    override public func load() {
        if #available(iOS 15.0, *) {
            // Transaction.updates: renewals, Ask to Buy approvals and purchases made outside the app.
            updates = Task.detached { [weak self] in
                for await result in Transaction.updates {
                    guard case .verified(let t) = result else { continue }
                    await self?.pending.put(result.jwsRepresentation, t)
                    self?.notifyListeners("purchase", data: StoreKitPlugin.purchaseDict(t, jws: result.jwsRepresentation))
                }
            }
        }
    }

    // StoreKit's acknowledge step is Transaction.finish(): called after the Worker verified the JWS (see billing.js).
    @objc func acknowledge(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else { return call.resolve(["ok": false, "code": -1]) }
        guard let jws = call.getString("purchaseToken") else { return call.reject("Missing token", "bad_request") }
        Task { await pending.finish(jws); call.resolve(["ok": true, "code": 0]) }
    }

    @objc func getProducts(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else { return call.reject("StoreKit 2 needs iOS 15", "ios_unavailable") }
        let ids = call.getArray("productIds", String.self) ?? []
        Task {
            do {
                let products = try await Product.products(for: ids)
                var out: [[String: Any]] = []
                for p in products {
                    guard let sub = p.subscription, let kind = StoreKitPlugin.kind(sub.subscriptionPeriod) else { continue }
                    var phases: [[String: Any]] = []
                    // Only offer the trial when the Apple Account is still eligible for it.
                    if let intro = sub.introductoryOffer, intro.paymentMode == .freeTrial, await sub.isEligibleForIntroOffer {
                        phases.append(["formattedPrice": "Free", "priceAmountMicros": 0, "priceCurrencyCode": p.priceFormatStyle.currencyCode,
                                       "billingPeriod": StoreKitPlugin.iso(intro.period), "billingCycleCount": intro.periodCount])
                    }
                    phases.append(["formattedPrice": p.displayPrice, "priceAmountMicros": NSDecimalNumber(decimal: p.price * 1_000_000).int64Value,
                                   "priceCurrencyCode": p.priceFormatStyle.currencyCode, "billingPeriod": StoreKitPlugin.iso(sub.subscriptionPeriod), "billingCycleCount": 0])
                    // offerToken carries the StoreKit product id back to purchase().
                    out.append(["productId": p.id, "title": p.displayName, "offers": [["basePlanId": kind, "offerId": "", "offerToken": p.id, "phases": phases]]])
                }
                call.resolve(["products": out, "code": 0])
            } catch { call.reject("Could not load products", "products_failed") }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else { return call.reject("StoreKit 2 needs iOS 15", "ios_unavailable") }
        guard let id = call.getString("offerToken") ?? call.getString("productId") else { return call.reject("Missing product", "bad_request") }
        Task {
            do {
                guard let product = try await Product.products(for: [id]).first else { return call.reject("Unknown product", "products_failed") }
                switch try await product.purchase() {
                case .success(let result):
                    guard case .verified(let t) = result else { return call.reject("Purchase could not be verified", "unverified") }
                    await pending.put(result.jwsRepresentation, t)
                    call.resolve(StoreKitPlugin.purchaseDict(t, jws: result.jwsRepresentation))
                case .pending: call.resolve(["pending": true])
                case .userCancelled: call.resolve(["cancelled": true])
                @unknown default: call.reject("Unknown purchase result", "unknown")
                }
            } catch { call.reject("Purchase failed", "purchase_failed") }
        }
    }

    /// Restore = AppStore.sync() (may ask for the Apple Account sign-in), then the current entitlements.
    @objc func restore(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else { return call.resolve(["code": -1, "purchases": [], "unavailable": true]) }
        Task {
            do { try await AppStore.sync() } catch { /* sign-in cancelled: still report what the device already has */ }
            var list: [[String: Any]] = []
            for await result in Transaction.currentEntitlements {
                if case .verified(let t) = result { await pending.put(result.jwsRepresentation, t); list.append(StoreKitPlugin.purchaseDict(t, jws: result.jwsRepresentation)) }
            }
            call.resolve(["code": 0, "purchases": list])
        }
    }

    @available(iOS 15.0, *)
    static func purchaseDict(_ t: Transaction, jws: String) -> [String: Any] {
        // purchaseToken = the signed transaction (JWS); the Worker reads its ids and asks the App Store Server API.
        ["productId": t.productID, "purchaseToken": jws, "acknowledged": false, "pending": false,
         // no autoRenewing here: the Worker answer (App Store status) decides active vs canceled_active
         "purchaseState": t.revocationDate == nil ? 1 : 0,
         "expiryTime": t.expirationDate.map { Int($0.timeIntervalSince1970 * 1000) } ?? 0]
    }
    @available(iOS 15.0, *)
    static func iso(_ p: Product.SubscriptionPeriod) -> String {
        let u: String
        switch p.unit { case .day: u = "D"; case .week: u = "W"; case .month: u = "M"; case .year: u = "Y"; @unknown default: u = "D" }
        return "P\(p.value)\(u)"
    }
    @available(iOS 15.0, *)
    static func kind(_ p: Product.SubscriptionPeriod) -> String? {
        p.value == 1 && p.unit == .month ? "monthly" : p.value == 1 && p.unit == .year ? "yearly" : nil
    }
}

actor PendingTx {
    private var byJws: [String: Any] = [:]
    @available(iOS 15.0, *) func put(_ jws: String, _ t: Transaction) { byJws[jws] = t }
    @available(iOS 15.0, *) func finish(_ jws: String) async { if let t = byJws.removeValue(forKey: jws) as? Transaction { await t.finish() } }
}
