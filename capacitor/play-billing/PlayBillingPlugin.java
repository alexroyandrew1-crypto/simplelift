package app.simplelift.billing;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

import java.util.ArrayList;
import java.util.List;

/**
 * Google Play Billing bridge for the My Bench Pad web app (window.Capacitor.Plugins.PlayBilling).
 * Required-subscription paywall (billing.js). Returns every subscription offer (base plan + free-trial
 * offers) with its pricing phases so the paywall can show Google Play's own prices and pick the trial offer.
 * Purchases are acknowledged here on the device (within 3 days, or Google refunds them); the server can
 * also acknowledge when server verification is turned on. This class never decides whether someone is "paid".
 */
@CapacitorPlugin(name = "PlayBilling")
public class PlayBillingPlugin extends Plugin implements PurchasesUpdatedListener {
    private BillingClient client;
    private PluginCall pendingPurchase;

    @Override
    public void load() {
        client = BillingClient.newBuilder(getContext())
                .setListener(this)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().enablePrepaidPlans().build())
                .enableAutoServiceReconnection()
                .build();
    }

    private interface Ready { void run(); }

    private void whenReady(PluginCall call, Ready r) {
        if (client.isReady()) { r.run(); return; }
        client.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(BillingResult res) {
                if (res.getResponseCode() == BillingClient.BillingResponseCode.OK) r.run();
                else call.reject("Billing unavailable: " + res.getDebugMessage(), String.valueOf(res.getResponseCode()));
            }
            @Override public void onBillingServiceDisconnected() { /* auto reconnection is on */ }
        });
    }

    private List<QueryProductDetailsParams.Product> products(List<String> ids) {
        List<QueryProductDetailsParams.Product> out = new ArrayList<>();
        for (String id : ids) out.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(BillingClient.ProductType.SUBS).build());
        return out;
    }

    private static JSObject phase(ProductDetails.PricingPhase ph) {
        JSObject o = new JSObject();
        o.put("formattedPrice", ph.getFormattedPrice());
        o.put("priceAmountMicros", ph.getPriceAmountMicros());
        o.put("priceCurrencyCode", ph.getPriceCurrencyCode());
        o.put("billingPeriod", ph.getBillingPeriod());
        o.put("billingCycleCount", ph.getBillingCycleCount());
        o.put("recurrenceMode", ph.getRecurrenceMode());
        return o;
    }

    /** All offers Play returns for this user: each base plan, plus its eligible offers (e.g. the 7-day free trial). */
    @PluginMethod
    public void getProducts(PluginCall call) {
        JSArray arr = call.getArray("productIds");
        List<String> ids = new ArrayList<>();
        try { if (arr != null) ids = arr.toList(); } catch (JSONException e) { call.reject("bad productIds"); return; }
        if (ids.isEmpty()) { call.reject("productIds required"); return; }
        final List<String> want = ids;
        whenReady(call, () -> client.queryProductDetailsAsync(
                QueryProductDetailsParams.newBuilder().setProductList(products(want)).build(),
                (res, result) -> {
                    JSArray list = new JSArray();
                    if (res.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                        for (ProductDetails d : result.getProductDetailsList()) {
                            JSObject o = new JSObject();
                            o.put("productId", d.getProductId());
                            o.put("title", d.getName());
                            JSArray offers = new JSArray();
                            List<ProductDetails.SubscriptionOfferDetails> sod = d.getSubscriptionOfferDetails();
                            if (sod != null) for (ProductDetails.SubscriptionOfferDetails od : sod) {
                                JSObject jo = new JSObject();
                                jo.put("basePlanId", od.getBasePlanId());
                                jo.put("offerId", od.getOfferId() == null ? "" : od.getOfferId());
                                jo.put("offerToken", od.getOfferToken());
                                JSArray tags = new JSArray();
                                for (String t : od.getOfferTags()) tags.put(t);
                                jo.put("offerTags", tags);
                                JSArray phases = new JSArray();
                                for (ProductDetails.PricingPhase ph : od.getPricingPhases().getPricingPhaseList()) phases.put(phase(ph));
                                jo.put("phases", phases);
                                offers.put(jo);
                            }
                            o.put("offers", offers);
                            list.put(o);
                        }
                    }
                    JSObject ret = new JSObject();
                    ret.put("products", list);
                    ret.put("code", res.getResponseCode());
                    call.resolve(ret);
                }));
    }

    /** Offer to buy: the one whose token the paywall chose; else the trial offer of the chosen base plan; else its base plan. */
    private static ProductDetails.SubscriptionOfferDetails pickOffer(ProductDetails d, String offerToken, String basePlanId) {
        List<ProductDetails.SubscriptionOfferDetails> offers = d.getSubscriptionOfferDetails();
        if (offers == null || offers.isEmpty()) return null;
        if (offerToken != null && !offerToken.isEmpty())
            for (ProductDetails.SubscriptionOfferDetails o : offers) if (offerToken.equals(o.getOfferToken())) return o;
        ProductDetails.SubscriptionOfferDetails base = null, trial = null;
        for (ProductDetails.SubscriptionOfferDetails o : offers) {
            if (basePlanId != null && !basePlanId.isEmpty() && !basePlanId.equals(o.getBasePlanId())) continue;
            List<ProductDetails.PricingPhase> ph = o.getPricingPhases().getPricingPhaseList();
            boolean free = ph.size() > 1 && ph.get(0).getPriceAmountMicros() == 0;
            if (free && trial == null) trial = o;
            if ((o.getOfferId() == null || o.getOfferId().isEmpty()) && base == null) base = o;
        }
        if (trial != null) return trial;
        if (base != null) return base;
        for (ProductDetails.SubscriptionOfferDetails o : offers)
            if (basePlanId == null || basePlanId.isEmpty() || basePlanId.equals(o.getBasePlanId())) return o;
        return offers.get(0);
    }

    @PluginMethod
    public void purchase(PluginCall call) {
        String productId = call.getString("productId");
        String accountId = call.getString("accountId", "");
        final String offerToken = call.getString("offerToken", "");
        final String basePlanId = call.getString("basePlanId", "");
        if (productId == null) { call.reject("productId required"); return; }
        if (pendingPurchase != null) { call.reject("A purchase is already open", "busy"); return; }
        List<String> one = new ArrayList<>(); one.add(productId);
        whenReady(call, () -> client.queryProductDetailsAsync(
                QueryProductDetailsParams.newBuilder().setProductList(products(one)).build(),
                (res, result) -> {
                    List<ProductDetails> list = result.getProductDetailsList();
                    if (res.getResponseCode() != BillingClient.BillingResponseCode.OK || list.isEmpty()) {
                        call.reject("Product not found: " + productId, "not_found"); return;
                    }
                    ProductDetails d = list.get(0);
                    ProductDetails.SubscriptionOfferDetails chosen = pickOffer(d, offerToken, basePlanId);
                    if (chosen == null) { call.reject("No base plan", "no_offer"); return; }
                    List<BillingFlowParams.ProductDetailsParams> p = new ArrayList<>();
                    p.add(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).setOfferToken(chosen.getOfferToken()).build());
                    BillingFlowParams.Builder b = BillingFlowParams.newBuilder().setProductDetailsParamsList(p);
                    // Ties the Play purchase to the My Bench Pad account; RTDN and subscriptionsv2.get carry it back.
                    if (accountId != null && !accountId.isEmpty()) b.setObfuscatedAccountId(accountId.length() > 64 ? accountId.substring(0, 64) : accountId);
                    pendingPurchase = call;
                    getActivity().runOnUiThread(() -> {
                        BillingResult r = client.launchBillingFlow(getActivity(), b.build());
                        if (r.getResponseCode() != BillingClient.BillingResponseCode.OK && pendingPurchase != null) {
                            PluginCall c = pendingPurchase; pendingPurchase = null;
                            if (r.getResponseCode() == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
                                JSObject o = new JSObject(); o.put("alreadyOwned", true); o.put("cancelled", true); c.resolve(o);
                            } else c.reject("Could not open Google Play: " + r.getDebugMessage(), String.valueOf(r.getResponseCode()));
                        }
                    });
                }));
    }

    @Override
    public void onPurchasesUpdated(BillingResult res, List<Purchase> purchases) {
        PluginCall call = pendingPurchase;
        pendingPurchase = null;
        int code = res.getResponseCode();
        if (code == BillingClient.BillingResponseCode.OK && purchases != null && !purchases.isEmpty()) {
            JSObject o = toJs(purchases.get(0));
            if (call != null) call.resolve(o);
            else notifyListeners("purchase", o); // e.g. a pending payment that completed later
            return;
        }
        if (call == null) return;
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) { JSObject o = new JSObject(); o.put("cancelled", true); call.resolve(o); }
        else if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) { JSObject o = new JSObject(); o.put("cancelled", true); o.put("alreadyOwned", true); call.resolve(o); }
        else call.reject("Purchase failed: " + res.getDebugMessage(), String.valueOf(code));
    }

    /** Acknowledge a purchase on the device (required within 3 days). */
    @PluginMethod
    public void acknowledge(PluginCall call) {
        String token = call.getString("purchaseToken");
        if (token == null || token.isEmpty()) { call.reject("purchaseToken required"); return; }
        whenReady(call, () -> client.acknowledgePurchase(
                AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build(),
                res -> {
                    JSObject o = new JSObject();
                    o.put("code", res.getResponseCode());
                    o.put("ok", res.getResponseCode() == BillingClient.BillingResponseCode.OK);
                    call.resolve(o);
                }));
    }

    @PluginMethod
    public void restore(PluginCall call) {
        whenReady(call, () -> client.queryPurchasesAsync(
                QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build(),
                (res, list) -> {
                    JSArray arr = new JSArray();
                    if (res.getResponseCode() == BillingClient.BillingResponseCode.OK && list != null) for (Purchase p : list) arr.put(toJs(p));
                    JSObject o = new JSObject(); o.put("purchases", arr); o.put("code", res.getResponseCode());
                    call.resolve(o);
                }));
    }

    private JSObject toJs(Purchase p) {
        JSObject o = new JSObject();
        o.put("purchaseToken", p.getPurchaseToken());
        o.put("productId", p.getProducts().isEmpty() ? "" : p.getProducts().get(0));
        o.put("orderId", p.getOrderId());
        o.put("acknowledged", p.isAcknowledged());
        o.put("autoRenewing", p.isAutoRenewing());
        o.put("pending", p.getPurchaseState() == Purchase.PurchaseState.PENDING);
        o.put("purchaseState", p.getPurchaseState());
        return o;
    }
}
