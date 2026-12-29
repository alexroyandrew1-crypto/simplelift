// Google Play subscription check for the required-subscription paywall.
// POST /billing/google/verify { purchaseToken } -> { active, state, expiresAt, basePlanId, offerId, acknowledged }
//
// Behind config: does nothing unless BILLING_ENABLED === "true" (wrangler var). Needs the Google service-account
// credentials as Worker SECRETS (never committed): GOOGLE_SERVICE_ACCOUNT_JSON, or GOOGLE_SA_EMAIL + GOOGLE_SA_PRIVATE_KEY.
// The service account must be granted access to the app in Play Console (Users and permissions / API access).
//
// Uses purchases.subscriptionsv2.get for the truth, and acknowledges the purchase (purchases.subscriptions.acknowledge)
// when Google reports it as not yet acknowledged, so it is acknowledged within 3 days.
// Stateless: My Bench Pad does not require an account, so nothing is stored. No allowlist or comp accounts.
import { HttpError } from './errors.js';

const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export const billingOn = env => !!env && (env.BILLING_ENABLED === 'true' || env.BILLING_ENABLED === true);

function serviceAccount(env) {
  if (env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    try { const j = typeof env.GOOGLE_SERVICE_ACCOUNT_JSON === 'string' ? JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON) : env.GOOGLE_SERVICE_ACCOUNT_JSON;
      if (j && j.client_email && j.private_key) return j; } catch { return null; }
  }
  if (env.GOOGLE_SA_EMAIL && env.GOOGLE_SA_PRIVATE_KEY) return { client_email: env.GOOGLE_SA_EMAIL, private_key: String(env.GOOGLE_SA_PRIVATE_KEY).replace(/\\n/g, '\n') };
  return null;
}

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pemBytes = pem => { const b = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''); return Uint8Array.from(atob(b), c => c.charCodeAt(0)); };

async function signJwt(sa) {
  const now = Math.floor(Date.now() / 1000);
  const enc = new TextEncoder();
  const head = b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT', ...(sa.private_key_id ? { kid: sa.private_key_id } : {}) })));
  const body = b64url(enc.encode(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3500 })));
  const key = await crypto.subtle.importKey('pkcs8', pemBytes(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + body));
  return head + '.' + body + '.' + b64url(sig);
}

let cached = { token: null, exp: 0 };
async function accessToken(env, fetcher) {
  if (cached.token && cached.exp > Date.now() + 60000) return cached.token;
  const sa = serviceAccount(env);
  if (!sa) throw new HttpError(503, 'Google Play verification is not configured', 'billing_unconfigured');
  const r = await fetcher(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + encodeURIComponent(await signJwt(sa)) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new HttpError(502, 'Google auth failed', 'google_auth_failed');
  cached = { token: j.access_token, exp: Date.now() + (+j.expires_in || 3600) * 1000 };
  return j.access_token;
}

const pkg = env => env.GOOGLE_PACKAGE_NAME || 'app.simplelift';
const ms = s => { if (!s) return null; const n = typeof s === 'number' ? s : Date.parse(s); return Number.isFinite(n) ? n : null; };

/** Map a subscriptionsv2 SubscriptionPurchaseV2 to the app's states. */
export function entitlementFromPlay(j, now = Date.now()) {
  const item = (j && j.lineItems && j.lineItems[0]) || {};
  const st = String((j && j.subscriptionState) || '');
  const expiresAt = ms(item.expiryTime);
  const offer = item.offerDetails || {};
  const autoRenew = !!(item.autoRenewingPlan && item.autoRenewingPlan.autoRenewEnabled);
  let state;
  switch (st) {
    case 'SUBSCRIPTION_STATE_ACTIVE':
      if (expiresAt && expiresAt <= now) state = 'expired';
      else if (offer.offerId && /trial/i.test(offer.offerId)) state = 'trial';
      else state = autoRenew ? 'active' : 'canceled_active'; // canceled = auto-renew off, still paid until expiry
      break;
    case 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD': state = !expiresAt || expiresAt > now ? 'grace' : 'expired'; break;
    case 'SUBSCRIPTION_STATE_CANCELED': state = expiresAt && expiresAt > now ? 'canceled_active' : 'expired'; break;
    case 'SUBSCRIPTION_STATE_PENDING': state = 'pending'; break;
    case 'SUBSCRIPTION_STATE_ON_HOLD': state = 'on_hold'; break;
    case 'SUBSCRIPTION_STATE_PAUSED': state = 'paused'; break;
    case 'SUBSCRIPTION_STATE_EXPIRED':
    case 'SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED': state = 'expired'; break;
    default: state = 'none';
  }
  const active = ['active', 'trial', 'grace', 'canceled_active'].includes(state);
  return {
    active, state, expiresAt,
    productId: item.productId || null,
    basePlanId: offer.basePlanId || null,
    offerId: offer.offerId || null,
    autoRenew,
    acknowledged: j && j.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
    testPurchase: !!(j && j.testPurchase)
  };
}

export async function googleVerify(req, env, fetcher = fetch) {
  if (!billingOn(env)) throw new HttpError(404, 'Not found');
  let b;
  try { const t = await req.text(); if (t.length > 8192) throw new HttpError(413, 'Request too large'); b = t ? JSON.parse(t) : {}; }
  catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, 'Invalid JSON'); }
  const token = typeof b.purchaseToken === 'string' ? b.purchaseToken.trim() : '';
  if (!token || token.length > 4096 || !/^[A-Za-z0-9._\-]+$/.test(token)) throw new HttpError(400, 'Missing or invalid purchaseToken', 'bad_request');
  const at = await accessToken(env, fetcher);
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(pkg(env))}/purchases`;
  const r = await fetcher(`${base}/subscriptionsv2/tokens/${encodeURIComponent(token)}`, { headers: { Authorization: 'Bearer ' + at } });
  if (r.status === 404 || r.status === 400 || r.status === 410) return { active: false, state: 'none', expiresAt: null, acknowledged: false };
  if (!r.ok) throw new HttpError(502, 'Google could not verify this purchase', 'google_verify_failed');
  const j = await r.json();
  const out = entitlementFromPlay(j);
  const allowed = String(env.BILLING_PRODUCT_ID || 'simplelift_pro');
  if (out.productId && out.productId !== allowed) return { active: false, state: 'none', expiresAt: null, acknowledged: out.acknowledged };
  // Acknowledge within 3 days or Google refunds. Only for purchases that grant access.
  if (out.active && !out.acknowledged && out.productId) {
    try {
      const a = await fetcher(`${base}/subscriptions/${encodeURIComponent(out.productId)}/tokens/${encodeURIComponent(token)}:acknowledge`,
        { method: 'POST', headers: { Authorization: 'Bearer ' + at, 'Content-Type': 'application/json' }, body: '{}' });
      if (a.ok) out.acknowledged = true;
    } catch (e) { /* the app also acknowledges on the device */ }
  }
  return out;
}
