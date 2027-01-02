// iOS subscription check (MYB-97): mapping, route flag, and the full flow against a fake App Store Server API. No network, no real keys.
import path from 'node:path'; import os from 'node:os'; import { pathToFileURL } from 'node:url'; import { generateKeyPairSync } from 'node:crypto';
import { stageWorker } from './load-worker.mjs';
const dir = stageWorker(path.join(os.tmpdir(), 'sl-apple-billing-test'));
const W = await import(pathToFileURL(path.join(dir, 'index.mjs')).href);
const A = await import(pathToFileURL(path.join(dir, 'apple-billing.js')).href);
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const now = Date.now(), DAY = 86400000;
const jws = o => 'h.' + Buffer.from(JSON.stringify(o)).toString('base64url') + '.s';
const tx = (extra = {}) => ({ bundleId: 'app.simplelift', productId: 'simplelift_pro_yearly', expiresDate: now + 5 * DAY, originalTransactionId: '100', environment: 'Sandbox', ...extra });

let e = A.entitlementFromApple(1, tx(), now); ok(e.active && e.state === 'active', 'status 1 = active');
e = A.entitlementFromApple(1, tx({ expiresDate: now - DAY }), now); ok(!e.active && e.state === 'expired', 'status 1 but past expiry = expired');
e = A.entitlementFromApple(4, tx(), now); ok(e.active && e.state === 'grace', 'status 4 = grace, access');
for (const s of [2, 3, 5]) ok(!A.entitlementFromApple(s, tx(), now).active, 'status ' + s + ' = no access');
ok(A.entitlementFromApple(1, tx({ revocationDate: now }), now).state === 'revoked', 'revocationDate = revoked');
ok(A.jwsPayload('nope') === null && A.jwsPayload('a.!!!.c') === null, 'bad JWS = null');

const call = (env, body, f) => W.default.fetch(new Request('https://api.test/billing/apple/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, f);
let r = await call({}, { signedTransaction: jws(tx()) }); ok(r.status === 404, 'route is 404 while BILLING_ENABLED is off');
r = await call({ BILLING_ENABLED: 'true' }, { signedTransaction: 'junk' }); ok(r.status === 400, 'junk transaction = 400');
r = await call({ BILLING_ENABLED: 'true' }, { signedTransaction: jws(tx()) }); ok(r.status === 503, 'enabled but no Apple key = 503, not a crash');

// Full flow with a throwaway P-256 key generated here (never a real key).
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const env = { BILLING_ENABLED: 'true', APPLE_IAP_KEY_ID: 'KID', APPLE_IAP_ISSUER_ID: 'ISS', APPLE_IAP_KEY_P8: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
const seen = [];
const fake = (handlers) => async (url, init) => {
  seen.push({ url, auth: init && init.headers && init.headers.Authorization });
  const h = handlers(url);
  return new Response(JSON.stringify(h.body || {}), { status: h.status || 200 });
};
const status = (s, t) => ({ data: [{ subscriptionGroupIdentifier: 'g', lastTransactions: [{ originalTransactionId: '100', status: s, signedTransactionInfo: jws(t) }] }] });
const v = async (handlers, t = tx()) => { const res = await A.appleVerify(new Request('https://x/', { method: 'POST', body: JSON.stringify({ signedTransaction: jws(t) }) }), env, fake(handlers)); return res; };

let out = await v(u => u.includes('storekit-sandbox') ? { body: status(1, tx()) } : { status: 404 });
ok(out.active && seen.some(s => s.url.startsWith('https://api.storekit.apple.com/inApps/v1/subscriptions/100')) && seen.some(s => s.url.includes('storekit-sandbox')), 'production 404 falls back to sandbox');
const jwt = seen[0].auth.replace('Bearer ', '').split('.');
const hd = JSON.parse(Buffer.from(jwt[0], 'base64url')), pl = JSON.parse(Buffer.from(jwt[1], 'base64url'));
ok(hd.alg === 'ES256' && hd.kid === 'KID' && pl.aud === 'appstoreconnect-v1' && pl.bid === 'app.simplelift' && pl.exp - pl.iat <= 3600 && Buffer.from(jwt[2], 'base64url').length === 64, 'API JWT: ES256, kid, aud, bid, under 60 min, raw r||s signature');
out = await v(() => ({ body: status(1, tx({ bundleId: 'other.app' })) })); ok(!out.active, 'other bundle id = no access');
out = await v(() => ({ body: status(1, tx({ productId: 'something_else' })) })); ok(!out.active, 'unknown product = no access');
out = await v(() => ({ body: status(2, tx()) })); ok(!out.active && out.state === 'expired', 'expired = no access');
out = await v(() => ({ status: 404 })); ok(!out.active && out.state === 'none', 'unknown id everywhere = none');
try { await v(() => ({ status: 500 })); ok(false, '500 must throw'); } catch (err) { ok(err.status === 502, 'Apple 500 = 502'); }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
