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

// no hardcoded prices in app code
const src = fs.readFileSync(path.join(ROOT, 'billing.js'), 'utf8');
check(!/\$\s?\d|CA\$|\b2\.00\b|\b10\.00\b/.test(src), 'billing.js contains no hardcoded prices');

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
