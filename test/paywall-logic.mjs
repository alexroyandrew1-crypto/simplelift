// Required subscription: gating logic (billing.js PaywallLogic). Run: node test/paywall-logic.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const L = require(path.join(ROOT, 'billing.js'));
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const DAY = 86400000, now = Date.UTC(2026, 11, 25);

// purchase -> state
check(L.purchaseState({ purchaseState: 1, autoRenewing: true }) === 'active', 'purchased + auto-renewing = active');
check(L.purchaseState({ purchaseState: 1, autoRenewing: false }) === 'canceled_active', 'cancelled but not expired = canceled_active (still has access)');
check(L.purchaseState({ pending: true, purchaseState: 2 }) === 'pending', 'pending purchase = pending');
check(L.bestState(['pending', 'active']) === 'active', 'an active purchase wins over a pending one');
check(L.bestState([]) === 'none', 'no purchases = none');

// fresh checks
for (const s of ['active', 'trial', 'grace', 'canceled_active']) check(L.decide({ fresh: { ok: true, state: s }, cache: null, now }).access, `fresh ${s} grants access`);
for (const s of ['pending', 'on_hold', 'paused', 'expired', 'revoked', 'none']) check(!L.decide({ fresh: { ok: true, state: s }, cache: { state: 'active', checkedAt: now }, now }).access, `fresh ${s} blocks, even with an active cache`);

// offline
check(L.decide({ fresh: { ok: false }, cache: { state: 'active', checkedAt: now - 2 * DAY }, now }).access, 'offline: active cache from 2 days ago keeps access');
check(L.decide({ fresh: { ok: false }, cache: { state: 'grace', checkedAt: now - 6 * DAY }, now }).access, 'offline: grace cache within 7 days keeps access');
check(!L.decide({ fresh: { ok: false }, cache: { state: 'active', checkedAt: now - 8 * DAY }, now }).access, 'offline: cache older than 7 days locks');
check(!L.decide({ fresh: { ok: false }, cache: null, now }).access, 'offline with no cache locks');
check(!L.decide({ fresh: { ok: false }, cache: { state: 'expired', checkedAt: now }, now }).access, 'offline: cached expired stays locked');
check(!L.decide({ fresh: { ok: false }, cache: { state: 'canceled_active', checkedAt: now - DAY, expiresAt: now - 2 * DAY }, now }).access, 'offline: past the known expiry locks');
check(L.decide({ fresh: { ok: false }, cache: { state: 'canceled_active', checkedAt: now - DAY, expiresAt: now + 2 * DAY }, now }).access, 'offline: cancelled but before expiry keeps access');
check(!L.decide({ fresh: { ok: false }, cache: { state: 'active', checkedAt: now + 3 * DAY }, now }).access, 'clock set back before the cached check locks');

// offers and prices (sample Play data; prices are not in the app)
const ph = (price, micros, period, cycles = 0) => ({ formattedPrice: price, priceAmountMicros: micros, priceCurrencyCode: 'CAD', billingPeriod: period, billingCycleCount: cycles });
const prod = { productId: 'simplelift_pro', offers: [
  { basePlanId: 'monthly', offerId: '', offerToken: 'm0', phases: [ph('CA$2.00', 2000000, 'P1M')] },
  { basePlanId: 'monthly', offerId: 'trial7', offerToken: 'm7', phases: [ph('Free', 0, 'P1W', 1), ph('CA$2.00', 2000000, 'P1M')] },
  { basePlanId: 'yearly', offerId: '', offerToken: 'y0', phases: [ph('CA$10.00', 10000000, 'P1Y')] },
  { basePlanId: 'yearly', offerId: 'trial7', offerToken: 'y7', phases: [ph('Free', 0, 'P7D', 1), ph('CA$10.00', 10000000, 'P1Y')] }
] };
const o = L.planOptions(prod);
check(o.monthly && o.monthly.offerToken === 'm7' && o.monthly.trial && o.monthly.trial.days === 7, 'monthly picks the 7-day trial offer');
check(o.yearly && o.yearly.offerToken === 'y7' && o.yearly.price === 'CA$10.00', 'yearly picks the trial offer and shows the recurring Play price');
check(L.yearlySavingsPct(o.monthly, o.yearly) === 58, 'yearly savings computed from live prices (58%)');
const noTrial = L.planOptions({ offers: prod.offers.filter(x => !x.offerId) });
check(noTrial.monthly.offerToken === 'm0' && !noTrial.monthly.trial, 'not eligible for a trial: plain base plan, no trial');
check(L.yearlySavingsPct(null, o.yearly) === null, 'no savings without both prices');
check(Object.keys(L.planOptions(null)).length === 0, 'no product = no options');

// three-phase launch offer: free trial -> introductory year -> regular yearly renewal
const launchPhase = (price, amount, period, cycles, recurrenceMode) => ({ ...ph(price, amount, period, cycles), recurrenceMode });
const launchBase = { basePlanId: 'yearly', offerId: '', offerToken: 'ly0', phases: [launchPhase('CA$24.99', 24990000, 'P1Y', 0, 1)] };
const launchTrial = { basePlanId: 'yearly', offerId: 'trial7', offerToken: 'ly7', phases: [
  launchPhase('Free', 0, 'P1W', 1, 2), launchPhase('CA$24.99', 24990000, 'P1Y', 0, 1)] };
const launchOffer = { basePlanId: 'yearly', offerId: 'trial7-launch', offerToken: 'ly-launch', phases: [
  launchPhase('Free', 0, 'P1W', 1, 2),
  launchPhase('CA$19.99', 19990000, 'P1Y', 1, 3),
  launchPhase('CA$24.99', 24990000, 'P1Y', 0, 1)] };
const launchMonthly = { basePlanId: 'monthly', offerId: 'trial7', offerToken: 'lm7', phases: [
  launchPhase('Free', 0, 'P7D', 1, 2), launchPhase('CA$3.99', 3990000, 'P1M', 0, 1)] };
const launchProduct = { productId: 'simplelift_pro', offers: [launchBase, launchMonthly, launchOffer] };
const launch = L.planOptions(launchProduct);
const ly = launch.yearly;
check(ly.offerToken === 'ly-launch' && ly.basePlanId === 'yearly', 'three-phase offer: purchase uses the launch offer token');
check(ly.trial && ly.trial.days === 7 && ly.trial.period === 'P1W', 'three-phase offer: phase 1 is the 7-day free trial');
check(Array.isArray(ly.intro) && ly.intro.length === 1 && ly.intro[0].price === 'CA$19.99' && ly.intro[0].priceMicros === 19990000 &&
  ly.intro[0].currency === 'CAD' && ly.intro[0].period === 'P1Y' && ly.intro[0].cycles === 1, 'three-phase offer: phase 2 is the introductory year from Play');
check(ly.price === 'CA$24.99' && ly.priceMicros === 24990000 && ly.period === 'P1Y', 'three-phase offer: phase 3 is the regular yearly renewal');
check(launch.monthly.price === 'CA$3.99' && launch.monthly.trial.days === 7 && !launch.monthly.intro, 'three-phase offer: monthly plan is unchanged');
check(L.planOptions({ offers: [launchOffer, launchBase, launchTrial] }).yearly.offerToken === 'ly-launch' &&
  L.planOptions({ offers: [launchTrial, launchBase, launchOffer] }).yearly.offerToken === 'ly-launch', 'three-phase offer wins over a plain trial in either order');
const afterLaunch = L.planOptions({ offers: [launchBase, launchTrial] }).yearly;
check(afterLaunch.offerToken === 'ly7' && !afterLaunch.intro && afterLaunch.price === 'CA$24.99', 'after the launch window: normal trial and regular price');
const ineligible = L.planOptions({ offers: [launchBase] }).yearly;
check(ineligible.offerToken === 'ly0' && !ineligible.trial && !ineligible.intro, 'ineligible user: base plan only');
const singlePayment = L.planOptions({ offers: [{ ...launchOffer, phases: [launchOffer.phases[0], { ...launchOffer.phases[1], billingCycleCount: 0 }, launchOffer.phases[2]] }] }).yearly;
check(singlePayment.intro && singlePayment.intro[0].cycles === 1, 'single-payment introductory phase with zero cycle count lasts one period');
check(!o.yearly.intro && !o.monthly.intro, 'ordinary two-phase trial offers have no introductory price');

// Render the actual paywall in preview mode with a minimal DOM.
async function renderPreview(product) {
  const vm = await import('node:vm');
  let root = null;
  const document = {
    readyState: 'loading',
    addEventListener() {},
    getElementById() { return null; },
    createElement() {
      return { isConnected: true, innerHTML: '', setAttribute() {}, addEventListener() {}, querySelector() { return null; } };
    },
    body: { classList: { add() {}, remove() {} }, appendChild(el) { root = el; } }
  };
  const window = { __PAYWALL_PREVIEW_PRODUCT__: product };
  const ctx = { module: { exports: {} }, window, document, location: { search: '?paywall=preview' }, URLSearchParams };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'billing.js'), 'utf8'), ctx);
  vm.runInNewContext('globalThis.__paywall = Paywall', ctx);
  await ctx.__paywall.refresh();
  return root ? root.innerHTML : '';
}
const launchHtml = await renderPreview(launchProduct);
check(launchHtml.includes('7-day free trial'), 'rendered three-phase paywall shows the 7-day free trial');
check(launchHtml.includes('CA$19.99') && launchHtml.includes('for the first year'), 'rendered three-phase paywall shows the introductory yearly price');
check(launchHtml.includes('Then CA$24.99 per year'), 'rendered three-phase paywall shows the renewal price on the yearly card');
check(launchHtml.includes('Free for 7 days, then CA$19.99 for the first year, then CA$24.99/year. Cancel anytime in Google Play.'), 'rendered disclosure lists all three phases in order');
check(launchHtml.includes('CA$3.99'), 'rendered three-phase paywall keeps the monthly price');
const normalHtml = await renderPreview(prod);
check(normalHtml.includes('Free for 7 days, then CA$10.00/year. Cancel anytime in Google Play.') && !normalHtml.includes('for the first year'), 'rendered two-phase paywall keeps its existing disclosure');
const baseHtml = await renderPreview({ offers: [launchBase] });
check(baseHtml.includes('CA$24.99/year. Cancel anytime in Google Play.') && !baseHtml.includes('CA$19.99'), 'rendered base-plan paywall shows only the regular price');
check(!/free trial|Try everything free|Free for 7 days/i.test(baseHtml) && /Subscribe/.test(baseHtml), 'base-plan paywall does not promise a free trial');
const noTrialIntro = await renderPreview({ offers: [{ ...launchOffer, phases: launchOffer.phases.slice(1) }] });
check(noTrialIntro.includes('CA$19.99 for the first year, then CA$24.99/year. Cancel anytime in Google Play.'), 'introductory offer without a trial shows both paid phases');
check(!/free trial|Try everything free|Free for 7 days/i.test(noTrialIntro), 'introductory offer without a trial does not promise a free trial');
check(/Try everything free for 7 days/.test(normalHtml) && /Start 7-day free trial/.test(normalHtml), 'trial offer still shows free-trial wording');
const recurringIntro = await renderPreview({ offers: [{ basePlanId: 'yearly', offerId: 'intro', offerToken: 'yi', phases: [
  launchPhase('CA$1.50', 1500000, 'P1M', 3, 2), launchPhase('CA$24.99', 24990000, 'P1Y', 0, 1)] }] });
check(recurringIntro.includes('CA$1.50 per month for 3 months, then CA$24.99/year'), 'multi-cycle introductory offer states how often it charges');
const escapedIntro = await renderPreview({ offers: [{ ...launchOffer, phases: [launchOffer.phases[0], { ...launchOffer.phases[1], formattedPrice: '<b>x</b>' }, launchOffer.phases[2]] }] });
check(escapedIntro.includes('&lt;b&gt;x&lt;/b&gt;') && !escapedIntro.includes('<b>x</b>'), 'introductory price text is escaped');

// no hardcoded prices in app code
const src = fs.readFileSync(path.join(ROOT, 'billing.js'), 'utf8');
check(!/\$\s?\d|CA\$|\b2\.00\b|\b10\.00\b|\b19\.99\b|\b24\.99\b|\b3\.99\b/.test(src), 'billing.js contains no hardcoded prices');

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
