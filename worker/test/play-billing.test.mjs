// Required subscription: server-side Play check (subscriptionsv2 mapping + route behind BILLING_ENABLED). No network.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { pathToFileURL } from 'node:url';
import { stageWorker } from './load-worker.mjs';
const dir = stageWorker(path.join(os.tmpdir(), 'sl-play-billing-test'));
const W = await import(pathToFileURL(path.join(dir, 'index.mjs')).href);
const P = await import(pathToFileURL(path.join(dir, 'play-billing.js')).href);
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const now = Date.now(), iso = t => new Date(t).toISOString(), DAY = 86400000;
const sub = (state, extra = {}, item = {}) => ({ subscriptionState: state, acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
  lineItems: [{ productId: 'simplelift_pro', expiryTime: iso(now + 5 * DAY), autoRenewingPlan: { autoRenewEnabled: true }, offerDetails: { basePlanId: 'monthly' }, ...item }], ...extra });

let e = P.entitlementFromPlay(sub('SUBSCRIPTION_STATE_ACTIVE', {}, { offerDetails: { basePlanId: 'yearly', offerId: 'trial7' } }), now);
ok(e.active && e.state === 'trial', 'active on the trial offer = trial, access');
e = P.entitlementFromPlay(sub('SUBSCRIPTION_STATE_ACTIVE'), now); ok(e.active && e.state === 'active', 'active = access');
e = P.entitlementFromPlay(sub('SUBSCRIPTION_STATE_ACTIVE', {}, { autoRenewingPlan: { autoRenewEnabled: false } }), now); ok(e.active && e.state === 'canceled_active', 'auto-renew off but active = canceled_active, access until expiry');
e = P.entitlementFromPlay(sub('SUBSCRIPTION_STATE_CANCELED'), now); ok(e.active && e.state === 'canceled_active', 'CANCELED before expiry = access');
e = P.entitlementFromPlay(sub('SUBSCRIPTION_STATE_CANCELED', {}, { expiryTime: iso(now - DAY) }), now); ok(!e.active, 'CANCELED after expiry = no access');
e = P.entitlementFromPlay(sub('SUBSCRIPTION_STATE_IN_GRACE_PERIOD'), now); ok(e.active && e.state === 'grace', 'grace period = access');
for (const s of ['SUBSCRIPTION_STATE_PENDING', 'SUBSCRIPTION_STATE_ON_HOLD', 'SUBSCRIPTION_STATE_PAUSED', 'SUBSCRIPTION_STATE_EXPIRED'])
  ok(!P.entitlementFromPlay(sub(s), now).active, s + ' = no access');

const call = (env, body) => W.default.fetch(new Request('https://api.test/billing/google/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env);
let r = await call({}, { purchaseToken: 'abc' }); ok(r.status === 404, 'route is 404 while BILLING_ENABLED is off');
r = await call({ BILLING_ENABLED: 'true' }, { purchaseToken: 'abc' }); ok(r.status === 503, 'enabled but no service-account secret = 503, not a crash');
r = await call({ BILLING_ENABLED: 'true' }, {}); ok(r.status === 400, 'missing token = 400');
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
