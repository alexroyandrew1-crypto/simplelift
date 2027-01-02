// App Store subscription check for the iOS paywall (MYB-97).
// POST /billing/apple/verify { signedTransaction } -> { active, state, expiresAt, productId, environment }
//
// Behind config: 404 unless BILLING_ENABLED === "true". Needs App Store Connect In-App Purchase key values as Worker
// SECRETS (never committed): APPLE_IAP_KEY_P8 (the .p8 text), APPLE_IAP_KEY_ID, APPLE_IAP_ISSUER_ID.
// Public vars: APPLE_BUNDLE_ID (default app.simplelift), APPLE_PRODUCT_IDS (comma list).
//
// Flow (Apple App Store Server API):
//  1. read originalTransactionId from the app's signed transaction (JWS payload, NOT trusted for entitlement),
//  2. GET /inApps/v1/subscriptions/{id} on production, then sandbox if production says TransactionIdNotFoundError (404),
//  3. decode signedTransactionInfo of the matching last transaction; check bundleId + productId; map status.
// shortcut: the JWS signatures in Apple's response are not verified against the x5c chain (trust is TLS to
// api.storekit.apple.com plus our own API key); add chain check to Apple Root CA G3 before any heavier use.
// Stateless: nothing is stored.
import { HttpError } from './errors.js';
import { billingOn } from './play-billing.js';

const HOSTS = { production: 'https://api.storekit.apple.com', sandbox: 'https://api.storekit-sandbox.apple.com' };
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const pemBytes = pem => fromB64url(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '').replace(/\+/g, '-').replace(/\//g, '_'));

/** Payload of a JWS compact string, or null. No signature check. */
export function jwsPayload(jws) {
  const p = typeof jws === 'string' ? jws.split('.') : [];
  if (p.length !== 3) return null;
  try { return JSON.parse(new TextDecoder().decode(fromB64url(p[1]))); } catch { return null; }
}

const bundleId = env => env.APPLE_BUNDLE_ID || 'app.simplelift';
const productIds = env => String(env.APPLE_PRODUCT_IDS || 'simplelift_pro_monthly,simplelift_pro_yearly').split(',').map(s => s.trim()).filter(Boolean);

// ES256 JWT, max 60 minutes, aud appstoreconnect-v1, bid = bundle id (Apple: Generating JSON Web Tokens for API requests).
async function apiJwt(env) {
  if (!env.APPLE_IAP_KEY_P8 || !env.APPLE_IAP_KEY_ID || !env.APPLE_IAP_ISSUER_ID) throw new HttpError(503, 'App Store verification is not configured', 'billing_unconfigured');
  const now = Math.floor(Date.now() / 1000), enc = new TextEncoder();
  const head = b64url(enc.encode(JSON.stringify({ alg: 'ES256', kid: env.APPLE_IAP_KEY_ID, typ: 'JWT' })));
  const body = b64url(enc.encode(JSON.stringify({ iss: env.APPLE_IAP_ISSUER_ID, iat: now, exp: now + 1800, aud: 'appstoreconnect-v1', bid: bundleId(env) })));
  let key;
  try { key = await crypto.subtle.importKey('pkcs8', pemBytes(String(env.APPLE_IAP_KEY_P8).replace(/\\n/g, '\n')), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']); }
  catch { throw new HttpError(503, 'App Store verification is not configured', 'billing_unconfigured'); }
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body)); // raw r||s, as JWS wants
  return head + '.' + body + '.' + b64url(sig);
}

/** Map App Store status (1 active, 2 expired, 3 billing retry, 4 grace, 5 revoked) + transaction to the app's states. */
export function entitlementFromApple(status, tx, now = Date.now()) {
  const expiresAt = tx && Number.isFinite(+tx.expiresDate) ? +tx.expiresDate : null;
  let state;
  if (tx && tx.revocationDate) state = 'revoked';
  else switch (status) {
    case 1: state = expiresAt && expiresAt <= now ? 'expired' : 'active'; break;
    case 4: state = !expiresAt || expiresAt > now ? 'grace' : 'expired'; break;
    case 3: state = 'on_hold'; break;
    case 5: state = 'revoked'; break;
    default: state = 'expired';
  }
  return { active: ['active', 'grace'].includes(state), state, expiresAt, productId: (tx && tx.productId) || null, environment: (tx && tx.environment) || null };
}

const NONE = { active: false, state: 'none', expiresAt: null };

export async function appleVerify(req, env, fetcher = fetch) {
  if (!billingOn(env)) throw new HttpError(404, 'Not found');
  let b;
  try { const t = await req.text(); if (t.length > 16384) throw new HttpError(413, 'Request too large'); b = t ? JSON.parse(t) : {}; }
  catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, 'Invalid JSON'); }
  const claim = jwsPayload(b.signedTransaction);
  const id = claim && String(claim.originalTransactionId || claim.transactionId || '');
  if (!id || !/^\d{1,30}$/.test(id)) throw new HttpError(400, 'Missing or invalid signedTransaction', 'bad_request');
  const auth = { Authorization: 'Bearer ' + await apiJwt(env) };
  let j = null;
  for (const host of [HOSTS.production, HOSTS.sandbox]) {
    const r = await fetcher(`${host}/inApps/v1/subscriptions/${id}`, { headers: auth });
    if (r.status === 404) continue; // TransactionIdNotFoundError here: the id lives in the other environment (or nowhere)
    if (r.status === 400) return NONE; // InvalidTransactionIdError
    if (!r.ok) throw new HttpError(502, 'Apple could not verify this purchase', 'apple_verify_failed');
    j = await r.json().catch(() => null);
    break;
  }
  if (!j) return NONE;
  const allowed = productIds(env);
  let best = null;
  for (const g of j.data || []) for (const l of g.lastTransactions || []) {
    const tx = jwsPayload(l.signedTransactionInfo);
    if (!tx || tx.bundleId !== bundleId(env) || !allowed.includes(tx.productId)) continue;
    const e = entitlementFromApple(+l.status, tx);
    if (!best || (e.active && !best.active) || (e.active === best.active && (e.expiresAt || 0) > (best.expiresAt || 0))) best = e;
  }
  return best || NONE;
}
