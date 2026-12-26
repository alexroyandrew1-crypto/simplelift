// "Continue with Google": verify a Google ID token (OpenID Connect) and sign in or create the account.
// The token is checked here, never trusted from the app: RS256 signature against Google's published keys,
// issuer, audience (one of GOOGLE_CLIENT_IDS), expiry, and a Google-verified email.
import { HttpError } from './errors.js';

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
let certCache = { keys: null, until: 0 };

const b64uBytes = s => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
const b64uJson = s => JSON.parse(new TextDecoder().decode(b64uBytes(s)));

export const googleClientIds = env => String((env && env.GOOGLE_CLIENT_IDS) || '').split(',').map(s => s.trim()).filter(Boolean);

async function googleKeys(env, force) {
  const t = Date.now();
  if (!force && certCache.keys && certCache.until > t) return certCache.keys;
  const f = env.FETCH || fetch;
  const r = await f(CERTS_URL);
  if (!r.ok) throw new HttpError(503, 'Could not check Google sign-in right now. Try again.', 'google_unavailable');
  const j = await r.json();
  const cc = r.headers.get('Cache-Control') || '';
  const m = cc.match(/max-age=(\d+)/);
  certCache = { keys: Array.isArray(j.keys) ? j.keys : [], until: t + (m ? Math.max(300, +m[1]) : 3600) * 1000 };
  return certCache.keys;
}

/** Returns { sub, email, name } for a valid Google ID token, otherwise throws HttpError 401. */
export async function verifyGoogleIdToken(env, idToken, nowMs = Date.now()) {
  const auds = googleClientIds(env);
  if (!auds.length) throw new HttpError(503, 'Google sign-in is not set up yet.', 'google_not_configured');
  const bad = () => new HttpError(401, 'Google sign-in could not be verified. Try again.', 'google_bad_token');
  if (typeof idToken !== 'string' || idToken.length > 4096) throw bad();
  const parts = idToken.split('.');
  if (parts.length !== 3) throw bad();
  let head, claims;
  try { head = b64uJson(parts[0]); claims = b64uJson(parts[1]); } catch { throw bad(); }
  if (!head || head.alg !== 'RS256' || typeof head.kid !== 'string') throw bad();
  let keys = await googleKeys(env, false);
  let jwk = keys.find(k => k && k.kid === head.kid);
  if (!jwk) { keys = await googleKeys(env, true); jwk = keys.find(k => k && k.kid === head.kid); } // Google rotates keys
  if (!jwk) throw bad();
  let okSig = false;
  try {
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    okSig = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64uBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  } catch { okSig = false; }
  if (!okSig) throw bad();
  const nowS = Math.floor(nowMs / 1000);
  if (!ISSUERS.includes(claims.iss)) throw bad();
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.some(a => auds.includes(a))) throw bad();
  if (!(typeof claims.exp === 'number' && claims.exp > nowS - 60)) throw bad();
  if (typeof claims.iat === 'number' && claims.iat > nowS + 600) throw bad();
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw bad();
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  if (!email || !(claims.email_verified === true || claims.email_verified === 'true')) throw new HttpError(401, 'Your Google account email is not verified.', 'google_email_unverified');
  return { sub: claims.sub, email, name: typeof claims.name === 'string' ? claims.name.slice(0, 100) : '' };
}

export function _resetCertCache() { certCache = { keys: null, until: 0 }; }
