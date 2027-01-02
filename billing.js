// My Bench Pad required subscription (Google Play Billing). Branch swe/required-paywall.
// The whole app needs an active My Bench Pad subscription (or its 7-day free trial). Everyone pays: there is no
// allowlist, comp or free tier. Prices are never written here: they come from Google Play (queryProductDetails).
//
// Native side: capacitor/play-billing/PlayBillingPlugin.java (window.Capacitor.Plugins.PlayBilling).
// Server side (optional, behind BILLING_ENABLED): POST /billing/google/verify on the Worker checks the purchase
// token with the Play Developer API (purchases.subscriptionsv2) and acknowledges it.
//
// Pure decision logic lives in PaywallLogic so Node tests can load it (test/paywall.mjs).
'use strict';

const PaywallLogic = (() => {
  const DAY = 86400000;
  // Offline: a cached "active" answer is trusted for at most this long after the last successful check with Google Play.
  const OFFLINE_MAX_MS = 7 * DAY;
  // Small allowance past a known expiry for clock drift / renewal processing.
  const EXPIRY_SLACK_MS = 6 * 3600000;

  // states: active | trial | grace | canceled_active | pending | on_hold | paused | expired | revoked | none
  const ACCESS_STATES = ['active', 'trial', 'grace', 'canceled_active'];

  // One Play purchase from the native plugin -> state.
  // p: {productId, purchaseToken, pending, suspended, autoRenewing, acknowledged, purchaseState}
  function purchaseState(p) {
    if (!p) return 'none';
    if (p.pending || p.purchaseState === 2) return 'pending';
    if (p.purchaseState != null && p.purchaseState !== 1) return 'none';
    return p.autoRenewing === false ? 'canceled_active' : 'active';
  }

  // Best state across all purchases Google Play returned for this Google account.
  function bestState(states) {
    const order = ['active', 'trial', 'grace', 'canceled_active', 'pending', 'on_hold', 'paused', 'expired', 'revoked', 'none'];
    let best = 'none';
    for (const s of states) if (order.indexOf(s) >= 0 && order.indexOf(s) < order.indexOf(best)) best = s;
    return best;
  }

  const grants = s => ACCESS_STATES.includes(s);

  /**
   * fresh: {ok:true, state, expiresAt?} from a successful check this session, or {ok:false} if Play could not be reached.
   * cache: last saved answer {state, checkedAt, expiresAt?} or null.
   * returns {access, state, reason, source}
   */
  function decide({ fresh, cache, now }) {
    now = now || Date.now();
    if (fresh && fresh.ok) {
      const s = fresh.state || 'none';
      return { access: grants(s), state: s, reason: grants(s) ? 'entitled' : s, source: 'play' };
    }
    if (!cache || !cache.state) return { access: false, state: 'unknown', reason: 'offline_no_cache', source: 'cache' };
    if (!grants(cache.state)) return { access: false, state: cache.state, reason: cache.state, source: 'cache' };
    const checked = +cache.checkedAt || 0;
    if (!checked || now < checked - DAY) return { access: false, state: cache.state, reason: 'offline_bad_clock', source: 'cache' };
    if (now - checked > OFFLINE_MAX_MS) return { access: false, state: cache.state, reason: 'offline_cache_expired', source: 'cache' };
    if (cache.expiresAt && now > +cache.expiresAt + EXPIRY_SLACK_MS)
      return { access: false, state: 'expired', reason: 'offline_past_expiry', source: 'cache' };
    return { access: true, state: cache.state, reason: 'offline_cached', source: 'cache' };
  }

  // ---- offers / prices (every price string comes from Google Play) ----
  const micros = ph => ph ? +(ph.priceAmountMicros || 0) : 0;
  const isFree = ph => !!ph && micros(ph) === 0;

  function periodDays(p) {
    const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/.exec(p || '');
    if (!m) return 0;
    return (+m[1] || 0) * 365 + (+m[2] || 0) * 30 + (+m[3] || 0) * 7 + (+m[4] || 0);
  }

  /**
   * product: {productId, offers:[{basePlanId, offerId, offerToken, phases:[...]}]}
   * Returns {monthly, yearly}. For each base plan prefer an offer that starts with a free phase (Play only returns
   * offers this user is eligible for), otherwise the plain base plan. Among those, prefer one with an introductory
   * price. The last phase is always the regular recurring price; phases between the trial and it are introductory.
   */
  function planOptions(product) {
    const out = {};
    for (const o of (product && product.offers) || []) {
      const ph = o.phases || [];
      if (!ph.length) continue;
      const base = ph[ph.length - 1];
      const kind = base.billingPeriod === 'P1M' ? 'monthly' : base.billingPeriod === 'P1Y' ? 'yearly' : null;
      if (!kind) continue;
      const trial = ph.length > 1 && isFree(ph[0]) ? ph[0] : null;
      const intro = ph.slice(trial ? 1 : 0, -1).map(p => ({
        price: p.formattedPrice || '', priceMicros: micros(p), currency: p.priceCurrencyCode || '',
        period: p.billingPeriod || '', cycles: Math.max(1, +p.billingCycleCount || 0)
      }));
      const cand = {
        kind, basePlanId: o.basePlanId || '', offerId: o.offerId || '', offerToken: o.offerToken,
        price: base.formattedPrice || '', priceMicros: micros(base), currency: base.priceCurrencyCode || '',
        period: base.billingPeriod,
        trial: trial ? { period: trial.billingPeriod, days: periodDays(trial.billingPeriod) * Math.max(1, +trial.billingCycleCount || 1) } : null
      };
      if (intro.length) cand.intro = intro;
      const cur = out[kind];
      const rank = c => (c.trial ? 2 : 0) + (c.intro ? 1 : 0);
      if (!cur || rank(cand) > rank(cur)) out[kind] = cand;
    }
    return out;
  }

  // Yearly savings vs 12 monthly payments, from live prices. Null when unknown or not cheaper.
  function yearlySavingsPct(monthly, yearly) {
    if (!monthly || !yearly || !monthly.priceMicros || !yearly.priceMicros) return null;
    if (monthly.currency && yearly.currency && monthly.currency !== yearly.currency) return null;
    const pct = Math.round((1 - yearly.priceMicros / (monthly.priceMicros * 12)) * 100);
    return pct > 0 ? pct : null;
  }

  return { DAY, OFFLINE_MAX_MS, ACCESS_STATES, purchaseState, bestState, grants, decide, planOptions, yearlySavingsPct, periodDays };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PaywallLogic;


/* ======================= runtime (browser only) ======================= */
// ---- iOS billing provider (seam for StoreKit 2) ----
// TODO(ios): implement this with a StoreKit 2 Capacitor plugin (Product.products, product.purchase(),
// Transaction.currentEntitlements, AppStore.sync()) once there is an Apple Developer account and the
// subscription group exists in App Store Connect (docs/IOS-SETUP.md). The plugin should be exposed as
// window.Capacitor.Plugins.StoreKit and answer in the same shape the paywall already reads from Play:
//   getProducts({ productIds })  -> { products: [{ productId, offers: [{ basePlanId: 'monthly'|'yearly', offerId, offerToken, phases }] }] }
//   purchase({ productId, basePlanId, offerToken }) -> { purchaseToken: <signed transaction JWS>, pending?, cancelled? }
//   restore()                    -> { code: 0, purchases: [{ productId, purchaseToken, expiryTime, ... }] }
//   addListener('purchase', cb)  -> Transaction.updates
// Server side: send the JWS to a new Worker route POST /billing/apple/verify (App Store Server API), see docs/IOS-SETUP.md.
// Until then implemented=false: the iOS app is not locked by the paywall and the provider answers "unavailable".
const IOSBilling = (() => {
  const implemented = typeof IOS_BILLING_ENABLED !== 'undefined' && IOS_BILLING_ENABLED === true;
  const ids = () => { const i = typeof IOS_PRODUCT_IDS !== 'undefined' && IOS_PRODUCT_IDS || {}; return [i.monthly, i.yearly].filter(Boolean); };
  const nativePlugin = () => { try { const P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.StoreKit; return P && typeof P.restore === 'function' ? P : null; } catch (e) { return null; } };
  const unavailable = async () => { throw Object.assign(new Error('StoreKit is not available yet'), { code: 'ios_unavailable' }); };
  const stub = {
    getProducts: async () => ({ products: [] }),
    purchase: unavailable,
    restore: async () => ({ code: -1, purchases: [], unavailable: true }),
    acknowledge: async () => ({}),
    addListener: () => ({ remove: async () => {} })
  };
  return {
    provider: 'ios',
    implemented,
    plugin: () => (implemented && nativePlugin()) || stub,
    ids,
    // Ask the Worker to verify a StoreKit 2 signed transaction (JWS). Not wired until the Worker route exists.
    verifyUrl: api => String(api || '').replace(/\/+$/, '') + '/billing/apple/verify'
  };
})();
if (typeof window !== 'undefined') window.IOSBilling = IOSBilling;

const Paywall = (() => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const L = PaywallLogic;
  const CACHE_KEY = 'simplelift_sub_v1';
  const cfg = () => ({
    required: typeof PAYWALL_REQUIRED === 'undefined' ? true : !!PAYWALL_REQUIRED,
    product: typeof BILLING_PRODUCT_ID !== 'undefined' && BILLING_PRODUCT_ID ? BILLING_PRODUCT_ID : 'simplelift_pro',
    pkg: typeof BILLING_PACKAGE !== 'undefined' && BILLING_PACKAGE ? BILLING_PACKAGE : 'app.simplelift',
    server: typeof BILLING_SERVER_VERIFY !== 'undefined' && !!BILLING_SERVER_VERIFY,
    api: typeof API_URL !== 'undefined' ? API_URL : ''
  });
  const cap = () => window.Capacitor || null;
  const playPlugin = () => { const c = cap(); return c && c.Plugins && c.Plugins.PlayBilling ? c.Plugins.PlayBilling : null; };
  // iOS: purchases go through the 'ios' provider (StoreKit 2 later), never through Google Play Billing.
  const ios = () => typeof isIOSApp === 'function' && isIOSApp();
  const plugin = () => ios() ? IOSBilling.plugin() : playPlugin();
  const ownProduct = id => !id || (ios() ? IOSBilling.ids().includes(id) : id === cfg().product);
  // iOS: one merged product {offers: [monthly, yearly]} from the two StoreKit products.
  const mergeIOS = r => { const l = (r && r.products) || []; return l.length ? { productId: cfg().product, offers: l.flatMap(p => p.offers || []) } : null; };
  const isNative = () => { const c = cap(); try { return !!(c && (c.isNativePlatform ? c.isNativePlatform() : c.getPlatform && c.getPlatform() !== 'web')); } catch (e) { return false; } };
  const params = new URLSearchParams(location.search);
  const preview = params.get('paywall') === 'preview'; // mockup / screenshot only: shows the paywall with sample Play prices
  // Enforced in the Android app only. The website / installed PWA cannot use Google Play Billing, so it is not locked here.
  const isTestBuild = () => typeof TEST_BUILD === 'boolean' && TEST_BUILD === true;
  // iOS: the paywall stays off until the StoreKit 2 provider is implemented (IOSBilling.implemented).
  // TODO(ios): once StoreKit 2 works, enforce on iOS the same way as Android (and keep a Restore purchases button: App Store Guideline 3.1.1).
  const enforced = () => !isTestBuild() && (preview || (cfg().required && isNative() && !(ios() && !IOSBilling.implemented)));

  const tt = (k, v, fallback) => { try { if (typeof t === 'function') { const s = t(k, v); if (s !== k) return s; } } catch (e) {} return fallback; };
  const esc2 = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let state = { checked: false, access: false, sub: 'unknown', reason: '', products: null, options: {}, sel: 'yearly', busy: false, msg: '', msgKind: '', showLegal: null, unlockPlan: false };
  let root = null, checking = null;

  function readCache() { try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) { return null; } }
  function writeCache(c) { try { if (c) localStorage.setItem(CACHE_KEY, JSON.stringify(c)); else localStorage.removeItem(CACHE_KEY); } catch (e) {} }

  // Ask the Worker to check the token with Google (subscriptionsv2). Returns null when off / unreachable.
  async function serverCheck(purchaseToken) {
    const c = cfg();
    if (!c.server || !c.api || !purchaseToken || navigator.onLine === false) return null;
    try {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const to = ctl && setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(c.api.replace(/\/+$/, '') + (ios() ? '/billing/apple/verify' : '/billing/google/verify'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ios() ? { signedTransaction: purchaseToken } : { purchaseToken }), signal: ctl && ctl.signal });
      if (to) clearTimeout(to);
      if (!r.ok) return null;
      const j = await r.json();
      return j && j.state ? j : null;
    } catch (e) { return null; }
  }

  async function ackIfNeeded(P, p) {
    if (!p || p.acknowledged || p.pending || !p.purchaseToken || typeof P.acknowledge !== 'function') return;
    try { await P.acknowledge({ purchaseToken: p.purchaseToken }); } catch (e) { /* retried on next launch; must happen within 3 days */ }
  }

  // Check Google Play for this Google account's subscriptions.
  async function checkPlay() {
    const P = plugin();
    if (!P) return { ok: false, why: 'no_plugin' };
    let r;
    try { r = await P.restore(); } catch (e) { return { ok: false, why: 'error' }; }
    if (!r || (r.code != null && r.code !== 0)) return { ok: false, why: 'error' };
    const list = (r.purchases || []).filter(p => ownProduct(p.productId));
    const states = [];
    let expiresAt = null, token = null;
    for (const p of list) {
      let s = L.purchaseState(p);
      if (L.grants(s) || s === 'on_hold') {
        const sv = await serverCheck(p.purchaseToken);
        // Play: acknowledge first (3-day limit). iOS: finish() only after the Worker verified it (or when no server check is configured).
        if (!ios() || sv || !cfg().server) await ackIfNeeded(P, p);
        if (sv) { s = sv.state; if (sv.expiresAt) expiresAt = Math.max(expiresAt || 0, +sv.expiresAt); }
      }
      states.push(s);
      if (L.grants(s) && !token) token = p.purchaseToken;
    }
    return { ok: true, state: L.bestState(states), expiresAt, token, purchases: list };
  }

  async function refresh(opts) {
    if (!enforced()) { state.checked = true; state.access = true; return state; }
    if (preview) { state.checked = true; state.access = false; state.sub = 'none'; loadPreviewProducts(); renderWall(); return state; }
    if (checking) return checking;
    checking = (async () => {
      const fresh = await checkPlay();
      const cache = readCache();
      const d = L.decide({ fresh, cache, now: Date.now() });
      if (fresh.ok) writeCache({ state: fresh.state, checkedAt: Date.now(), expiresAt: fresh.expiresAt || null });
      const was = state.access;
      state.checked = true; state.access = d.access; state.sub = d.state; state.reason = d.reason; state.source = d.source;
      if (!d.access && fresh.ok === false && !state.msg) { state.msg = offlineMsg(d.reason); state.msgKind = 'warn'; }
      if (d.access && !was) hideWall();
      if (!d.access) { renderWall(); loadProducts(); }
      if (d.access) hideWall();
      return state;
    })().finally(() => { checking = null; });
    return checking;
  }

  function offlineMsg(reason) {
    if (reason === 'offline_cache_expired' || reason === 'offline_past_expiry') return tt('pw.offlineOld', null, 'Connect to the internet so My Bench Pad can check your subscription with Google Play.');
    if (reason === 'offline_no_cache') return tt('pw.offline', null, 'Connect to the internet to check your subscription with Google Play.');
    return '';
  }

  async function loadProducts() {
    const P = plugin();
    if (!P) { state.products = []; renderWall(); return; }
    try {
      const r = await P.getProducts({ productIds: ios() ? IOSBilling.ids() : [cfg().product] });
      const prod = ios() ? mergeIOS(r) : ((r && r.products) || []).find(p => p.productId === cfg().product) || ((r && r.products) || [])[0];
      state.products = prod || null;
      state.options = L.planOptions(prod);
    } catch (e) { state.products = null; state.options = {}; }
    if (!state.options[state.sel]) state.sel = state.options.yearly ? 'yearly' : 'monthly';
    renderWall();
  }

  function loadPreviewProducts() {
    // Sample data shaped like the plugin output, only for ?paywall=preview screenshots. Not used in the app.
    const m = window.__PAYWALL_PREVIEW_PRODUCT__;
    state.products = m || null; state.options = L.planOptions(m);
  }

  async function buy() {
    const P = plugin();
    const o = state.options[state.sel];
    if (!P) { state.msg = tt('pw.needPlay', null, 'Subscriptions are available in the My Bench Pad app from Google Play.'); state.msgKind = 'warn'; renderWall(); return; }
    if (!o) { await loadProducts(); if (!state.options[state.sel]) { state.msg = tt('pw.noProducts', null, 'Google Play could not load the subscription options. Check your connection and try again.'); state.msgKind = 'warn'; renderWall(); return; } }
    const opt = state.options[state.sel];
    state.busy = true; state.msg = ''; renderWall();
    try {
      const r = await P.purchase({ productId: ios() ? opt.offerToken : cfg().product, basePlanId: opt.basePlanId, offerToken: opt.offerToken });
      if (r && r.cancelled && !r.alreadyOwned) { state.busy = false; renderWall(); return; }
      if (r && r.pending) { state.msg = tt('pw.pending', null, 'Your payment is pending with Google Play. My Bench Pad unlocks as soon as it is confirmed.'); state.msgKind = 'warn'; }
      if (r && r.purchaseToken && !ios()) await ackIfNeeded(P, r); // iOS: refresh() below verifies, then finishes
    } catch (e) {
      state.msg = tt('pw.buyFail', null, 'Google Play could not complete the purchase. Please try again.'); state.msgKind = 'bad';
    }
    state.busy = false;
    await refresh();
    if (!state.access && !state.msg) {
      if (state.sub === 'pending') { state.msg = tt('pw.pending', null, 'Your payment is pending with Google Play. My Bench Pad unlocks as soon as it is confirmed.'); state.msgKind = 'warn'; }
      renderWall();
    }
  }

  async function restore() {
    state.busy = true; state.msg = ''; renderWall();
    const fresh = await checkPlay();
    state.busy = false;
    await refresh();
    if (state.access) { try { toast(tt('pw.restored', null, 'Subscription restored')); } catch (e) {} return; }
    if (!fresh.ok) state.msg = tt('pw.restoreOffline', null, 'Could not reach Google Play. Check your connection and try again.');
    else if (fresh.state === 'pending') state.msg = tt('pw.pending', null, 'Your payment is pending with Google Play. My Bench Pad unlocks as soon as it is confirmed.');
    else if (fresh.state === 'on_hold') state.msg = tt('pw.onHold', null, 'Your subscription is on hold because Google Play could not take payment. Update your payment method in Google Play.');
    else state.msg = tt('pw.noneFound', null, 'No active subscription was found for this Google account.');
    state.msgKind = 'warn';
    renderWall();
  }

  // iOS: Apple's subscription management page (opens the App Store / Settings > Apple Account > Subscriptions).
  function manageUrl() { if (ios()) return 'https://apps.apple.com/account/subscriptions'; return 'https://play.google.com/store/account/subscriptions?sku=' + encodeURIComponent(cfg().product) + '&package=' + encodeURIComponent(cfg().pkg); }
  function openManage() { window.open(manageUrl(), '_blank', 'noopener'); }

  // ---- UI ----
  const CHECK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  function statusNote() {
    const s = state.sub;
    if (state.msg) return '<div class="pw-msg ' + esc2(state.msgKind || '') + '" role="status">' + esc2(state.msg) + '</div>';
    if (s === 'pending') return '<div class="pw-msg warn" role="status">' + esc2(tt('pw.pending', null, 'Your payment is pending with Google Play. My Bench Pad unlocks as soon as it is confirmed.')) + '</div>';
    if (s === 'on_hold') return '<div class="pw-msg warn" role="status">' + esc2(tt('pw.onHold', null, 'Your subscription is on hold because Google Play could not take payment. Update your payment method in Google Play.')) + '</div>';
    if (s === 'expired' || s === 'revoked') return '<div class="pw-msg" role="status">' + esc2(tt('pw.expired', null, 'Your subscription has ended. Subscribe again to keep using My Bench Pad.')) + '</div>';
    if (!plugin() && !preview) return '<div class="pw-msg warn" role="status">' + esc2(tt('pw.update', null, 'Update My Bench Pad from Google Play to subscribe.')) + '</div>';
    return '';
  }

  // Duration of one introductory phase.
  function introSpan(p) {
    const units = { Y: 'year', M: 'month', W: 'week', D: 'day' };
    const m = /^P(\d+)([YMWD])$/.exec(p.period || '');
    if (!m) return tt('pw.introLabel', null, 'introductory price');
    const unit = units[m[2]], each = +m[1], total = each * p.cycles;
    const duration = n => n + ' ' + unit + (n === 1 ? '' : 's');
    // More than one cycle: the price is charged in every cycle.
    if (p.cycles > 1) {
      const every = each === 1 ? 'per ' + unit : 'every ' + duration(each);
      return tt('pw.introCyclesSpan', { every, duration: duration(total) }, every + ' for ' + duration(total));
    }
    return tt('pw.introSpan', { duration: duration(total) }, 'for the first ' + (total === 1 ? unit : duration(total)));
  }
  const introText = p => { const span = introSpan(p); return tt('pw.intro', { price: p.price, span }, p.price + ' ' + span); };

  function optionCard(kind) {
    const o = state.options[kind];
    const on = state.sel === kind;
    const name = kind === 'yearly' ? tt('pw.yearly', null, 'Yearly') : tt('pw.monthly', null, 'Monthly');
    const intro = o && o.intro && o.intro.length ? o.intro : null;
    const per = intro ? introSpan(intro[0]) : kind === 'yearly' ? tt('pw.perYear', null, 'per year') : tt('pw.perMonth', null, 'per month');
    const price = intro ? intro[0].price : o ? o.price : '—';
    let badge = '';
    if (kind === 'yearly') {
      const pct = L.yearlySavingsPct(state.options.monthly, state.options.yearly);
      badge = '<span class="pw-badge">' + esc2(pct ? tt('pw.save', { pct }, 'Save ' + pct + '%') : tt('pw.best', null, 'Best value')) + '</span>';
    }
    const trial = o && o.trial ? '<span class="pw-trial">' + esc2(tt('pw.trialDays', { n: o.trial.days }, o.trial.days + '-day free trial')) + '</span>' : '';
    let renewal = '';
    if (intro) {
      const regular = kind === 'yearly' ? tt('pw.perYear', null, 'per year') : tt('pw.perMonth', null, 'per month');
      const rest = intro.slice(1).map(introText).concat([o.price + ' ' + regular]).join(', then ');
      renewal = '<span class="pw-renewal">' + esc2(tt('pw.thenRenew', { rest }, 'Then ' + rest)) + '</span>';
    }
    return '<button type="button" class="pw-opt' + (on ? ' on' : '') + (kind === 'yearly' ? ' yr' : '') + '" role="radio" aria-checked="' + on + '" data-pw="sel" data-kind="' + kind + '">' +
      badge + '<span class="pw-radio" aria-hidden="true"></span><span class="pw-opt-main"><b>' + esc2(name) + '</b>' + trial + renewal + '</span>' +
      '<span class="pw-opt-price"><b>' + esc2(price) + '</b><small>' + esc2(per) + '</small></span></button>';
  }

  function disclosure() {
    const o = state.options[state.sel];
    const per = !o || o.kind === 'yearly' ? tt('pw.perYrShort', null, 'year') : tt('pw.perMoShort', null, 'month');
    const price = o ? o.price : '—';
    let line = o && !o.trial ? tt('pw.discNoTrial', { price, per }, price + '/' + per + '. Cancel anytime in Google Play.')
      : tt('pw.discLine', { n: o && o.trial ? o.trial.days : 7, price, per }, 'Free for ' + (o && o.trial ? o.trial.days : 7) + ' days, then ' + price + '/' + per + '. Cancel anytime in Google Play.');
    if (o && o.intro && o.intro.length) {
      const intro = o.intro.map(introText).join(', then ');
      line = o.trial
        ? tt('pw.discIntroTrial', { n: o.trial.days, intro, price, per }, 'Free for ' + o.trial.days + ' days, then ' + intro + ', then ' + price + '/' + per + '. Cancel anytime in Google Play.')
        : tt('pw.discIntro', { intro, price, per }, intro + ', then ' + price + '/' + per + '. Cancel anytime in Google Play.');
    }
    const renew = tt('pw.discRenew', null, 'Payment is charged to your Google Play account. Unless cancelled before the trial ends, the subscription starts automatically and renews until you cancel in Google Play > Payments & subscriptions.');
    return esc2(line) + '<br>' + esc2(renew);
  }

  function legalPanel() {
    if (!state.showLegal) return '';
    let html = '';
    try { html = LEGAL.docs[state.showLegal] || ''; } catch (e) {}
    const title = state.showLegal === 'privacy' ? tt('lg.privacy', null, 'Privacy policy') : tt('lg.terms', null, 'Terms of use');
    return '<div class="pw-legal" role="dialog" aria-modal="true" aria-label="' + esc2(title) + '"><div class="pw-legal-top"><b>' + esc2(title) + '</b><button type="button" class="btn sm" data-pw="legalClose">' + esc2(tt('pw.close', null, 'Close')) + '</button></div><div class="pw-legal-body doc">' + html + '</div></div>';
  }

  function html() {
    const o = state.options[state.sel];
    const cta = state.busy ? tt('pw.wait', null, 'Please wait…') : o && o.trial ? tt('pw.startTrial', { n: o.trial.days }, 'Start ' + o.trial.days + '-day free trial') : o ? tt('pw.subscribe', null, 'Subscribe') : tt('pw.startTrial', { n: 7 }, 'Start 7-day free trial');
    const bullets = [
      tt('pw.b1', null, 'Log every set, rep and weight in seconds'),
      tt('pw.b2', null, 'Build plans with AI, paste a plan, or write your own'),
      tt('pw.b3', null, 'Rest timer with alerts, supersets and exercise swaps'),
      tt('pw.b4', null, 'Progress charts, streaks and full workout history')
    ];
    return '<div class="pw-scroll"><div class="pw-hero"><img class="pw-logo" src="bench-mark.png" width="72" height="72" alt=""><h2>' + esc2(state.unlockPlan ? tt('pw.unlockTitle', null, 'Start your 7-day free trial to unlock this plan') : tt('pw.title', null, 'My Bench Pad')) + '</h2><p class="pw-sub">' + esc2(tt('pw.sub', null, 'Your training log, plans and progress. Try everything free for 7 days.')) + '</p></div>' +
      '<ul class="pw-bullets">' + bullets.map(b => '<li><span class="pw-check">' + CHECK + '</span><span>' + esc2(b) + '</span></li>').join('') + '</ul>' +
      statusNote() +
      '<div class="pw-opts" role="radiogroup" aria-label="' + esc2(tt('pw.choose', null, 'Choose a plan')) + '">' + optionCard('yearly') + optionCard('monthly') + '</div>' +
      '<button type="button" class="btn acc full pw-cta" data-pw="buy"' + (state.busy ? ' disabled' : '') + '>' + esc2(cta) + '</button>' +
      '<p class="pw-disc">' + disclosure() + '</p>' +
      '<div class="pw-links"><button type="button" data-pw="restore"' + (state.busy ? ' disabled' : '') + '>' + esc2(tt('pw.restore', null, 'Restore purchases')) + '</button><span aria-hidden="true">·</span>' +
      '<button type="button" data-pw="manage">' + esc2(tt('pw.manage', null, 'Manage subscription')) + '</button></div>' +
      '<div class="pw-links pw-legal-links"><button type="button" data-pw="privacy">' + esc2(tt('lg.privacy', null, 'Privacy policy')) + '</button><span aria-hidden="true">·</span>' +
      '<button type="button" data-pw="terms">' + esc2(tt('lg.terms', null, 'Terms of use')) + '</button></div></div>' + legalPanel();
  }

  function ensureRoot() {
    if (root && root.isConnected) return root;
    root = document.createElement('div');
    root.id = 'paywall';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.addEventListener('click', onClick);
    document.body.appendChild(root);
    return root;
  }

  function onClick(e) {
    const b = e.target.closest('[data-pw]');
    if (!b) return;
    const a = b.dataset.pw;
    if (a === 'sel') { state.sel = b.dataset.kind; state.msg = ''; renderWall(); }
    else if (a === 'buy') buy();
    else if (a === 'restore') restore();
    else if (a === 'manage') openManage();
    else if (a === 'privacy' || a === 'terms') { state.showLegal = a; renderWall(); }
    else if (a === 'legalClose') { state.showLegal = null; renderWall(); }
  }

  function renderWall() {
    if (!enforced() || state.access) return;
    // Every path that wants to show the wall (refresh, product loading, ...) goes through here, so the
    // onboarding rule lives here too: a new user with no plan may browse New plan / pre-built questions /
    // preview freely, and the first-run legal screen comes first. gateSave() sets unlockPlan, which ends onboarding.
    if (!preview) {
      let legal = true; try { legal = legalOK(); } catch (e) {}
      let signin = false; try { signin = typeof SignIn !== 'undefined' && SignIn.needed(); } catch (e) {}
      if (!legal || signin || onboarding()) { hideWall(); return; }
    }
    const r = ensureRoot();
    const y = r.querySelector('.pw-scroll') ? r.querySelector('.pw-scroll').scrollTop : 0;
    r.innerHTML = html();
    const sc = r.querySelector('.pw-scroll'); if (sc) sc.scrollTop = y;
    document.body.classList.add('paywalled');
  }

  function hideWall() {
    if (root) { root.remove(); root = null; }
    document.body.classList.remove('paywalled');
  }

  // New users may go through onboarding (no plan yet -> New plan -> questions / paste / build) and see the
  // matching plan in the editor before the paywall. Saving it, or leaving that flow, brings up the paywall.
  const ONBOARD_VIEWS = ['home', 'plans', 'chooser', 'ai', 'paste', 'editor', 'day', 'legal', 'pbQ', 'pbRes', 'pbPlan', 'planChat', 'planChatPreview', 'shared'];
  function onboarding() {
    if (state.unlockPlan) return false;
    let plans = 0; try { plans = (db().plans || []).length; } catch (e) { return false; }
    let v = 'home'; try { v = route.v; } catch (e) {}
    if (v === 'shared') return true; // a friend's shared plan can be previewed; "Add to my plans" brings up the paywall
    if (plans > 0) return false;
    if (!ONBOARD_VIEWS.includes(v)) return false;
    if (v === 'editor' || v === 'day') { try { return !!(typeof draft !== 'undefined' && draft && draft._new); } catch (e) { return false; } }
    return true;
  }
  // savePlan calls this first: returns true (and shows the paywall) when the new plan may not be saved yet.
  function gateSave() {
    if (!enforced() || state.access) return false;
    state.unlockPlan = true; state.checked = true;
    renderWall();
    return true;
  }

  // Called from render(): keep the wall in place (and re-check when the app returns to the foreground).
  function sync() {
    if (!enforced()) return;
    let legal = true;
    try { legal = legalOK(); } catch (e) {}
    if (!legal) { hideWall(); return; } // the first-run legal acceptance comes first
    try { if (typeof SignIn !== 'undefined' && SignIn.needed()) { hideWall(); return; } } catch (e) {} // required sign-in comes before the paywall
    if (!state.checked) { if (!onboarding()) renderWall(); refresh(); return; } // show the wall while checking so the app never flashes
    if (state.access || onboarding()) hideWall(); else renderWall();
  }

  const locked = () => enforced() && (!state.checked || !state.access) && !!root;

  function start() {
    if (isTestBuild() && !document.getElementById('testBuildBadge')) { const b = document.createElement('div'); b.id = 'testBuildBadge'; b.className = 'test-build-badge'; b.textContent = 'TEST BUILD'; document.body.appendChild(b); }
    if (!enforced()) return;
    const P = plugin();
    if (P && typeof P.addListener === 'function') {
      // a pending payment that completed later, or a purchase made outside the app
      try { P.addListener('purchase', () => refresh()); } catch (e) {}
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
    window.addEventListener('online', () => refresh());
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0);

  // Settings > Manage subscription / Restore purchases
  function manage() { openManage(); }
  async function restorePurchases() {
    if (ios() && !IOSBilling.implemented) { try { toast(tt('set.restoreSoonIOS', null, 'Restore purchases will be available with App Store subscriptions.')); } catch (e) {} return false; } // TODO(ios): StoreKit 2 AppStore.sync()
    if (!plugin()) { try { toast(tt('set.restoreBuyApp', null, 'Restore purchases works in the My Bench Pad Android app.')); } catch (e) {} return false; }
    const fresh = await checkPlay();
    await refresh();
    let msg;
    if (state.access) msg = tt('pw.restored', null, 'Subscription restored');
    else if (!fresh.ok) msg = tt('pw.restoreOffline', null, 'Could not reach Google Play. Check your connection and try again.');
    else if (fresh.state === 'pending') msg = tt('pw.pending', null, 'Your payment is pending with Google Play. My Bench Pad unlocks as soon as it is confirmed.');
    else if (fresh.state === 'on_hold') msg = tt('pw.onHold', null, 'Your subscription is on hold because Google Play could not take payment. Update your payment method in Google Play.');
    else msg = tt('pw.noneFound', null, 'No active subscription was found for this Google account.');
    try { toast(msg); } catch (e) {}
    return !!state.access;
  }
  return { sync, refresh, locked, gateSave, onboarding, state: () => state, manageUrl, manage, restorePurchases, provider: () => ios() ? 'ios' : (isNative() ? 'play' : 'none'), _logic: L };
})();
