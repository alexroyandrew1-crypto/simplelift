// Offline tests for required sign-in: Google ID token verification (mocked Google keys), account linking,
// Google-only account deletion, code expiry (10 min), rate limits, password hashing, Cloudflare Email Service binding.
// Run: node test/signin.test.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import initSqlJs from 'sql.js';
import { stageWorker } from './load-worker.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.join(dir, '..');
const built = path.join(stageWorker(path.join(dir, '.build-signin')), 'index.mjs');
const W = (await import(pathToFileURL(built).href)).default;
const G = await import(pathToFileURL(path.join(dir, '.build-signin', 'google-signin.js')).href);
const SQL = await initSqlJs();
const sdb = new SQL.Database();
sdb.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
for (const m of ['0003_ai.sql', '0004_plans_admin.sql', '0005_watches.sql']) { try { sdb.exec(fs.readFileSync(path.join(root, 'migrations', m), 'utf8')); } catch (e) {} }
class Stmt { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a; return this; }
  _rows() { const st = sdb.prepare(this.sql); st.bind(this.args); const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out; }
  async first() { return this._rows()[0] || null; } async all() { return { results: this._rows() }; } async run() { this._rows(); return { success: true }; } }
const DB = { prepare: s => new Stmt(s), batch: async list => { for (const s of list) await s.run(); } };

let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } };
const logs = []; const origErr = console.error; console.error = (...a) => { logs.push(a.join(' ')); origErr(...a.map(x => x && x.stack || x)); };

// ---- mail: fake Gmail fetch + fake Cloudflare EMAIL binding ----
let mails = [], cfMails = [], cfFail = false;
const FETCH = async (url, opt) => {
  if (String(url).includes('googleapis.com/oauth2/v3/certs')) return certResponse();
  if (String(url).includes('oauth2')) return new Response(JSON.stringify({ access_token: 'at' }), { status: 200 });
  if (String(url).includes('gmail')) { const raw = JSON.parse(opt.body).raw.replace(/-/g, '+').replace(/_/g, '/'); const mime = Buffer.from(raw, 'base64').toString();
    mails.push({ text: Buffer.from(mime.split('\r\n\r\n')[1], 'base64').toString(), to: (mime.match(/^To: (.*)$/m) || [])[1] }); return new Response('{}', { status: 200 }); }
  return new Response('{}', { status: 404 });
};
const EMAIL = { send: async m => { if (cfFail) { const e = new Error('boom'); e.code = 'E_SEND'; throw e; } cfMails.push(m); return { messageId: 'm1' }; } };
const WEB = 'web-client-id.apps.googleusercontent.com';
const gmailEnv = { GMAIL_CLIENT_ID: 'id', GMAIL_CLIENT_SECRET: 's', GMAIL_REFRESH_TOKEN: 'r', MAIL_FROM: 'no-reply@example.com' };
let env = { DB, PBKDF2_PASSES: '1', ALLOWED_ORIGIN: 'https://localhost', FETCH, GOOGLE_CLIENT_IDS: WEB + ',android-client-id.apps.googleusercontent.com', ...gmailEnv };
let ip = 1;
const r = async (method, p, b, tok, e = env, ipx) => { const res = await W.fetch(new Request('http://x' + p, { method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ipx || ('10.1.0.' + (ip++ % 250)), ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: b ? JSON.stringify(b) : undefined }), e);
  return { s: res.status, j: await res.json().catch(() => ({})) }; };
const clearRl = () => sdb.run('DELETE FROM rl');
const codeOf = m => (m.text.match(/\b(\d{6})\b/) || [])[1];
const user = email => { const st = sdb.prepare('SELECT * FROM users WHERE email=?'); st.bind([email]); const o = st.step() ? st.getAsObject() : null; st.free(); return o; };

// ---- Google keys: generate an RSA key pair and publish it as a JWK ----
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pub = await crypto.subtle.exportKey('jwk', kp.publicKey);
let certFetches = 0;
const certResponse = () => { certFetches++; return new Response(JSON.stringify({ keys: [{ kty: 'RSA', kid: 'k1', alg: 'RS256', use: 'sig', n: pub.n, e: pub.e }] }), { status: 200, headers: { 'Cache-Control': 'public, max-age=3600' } }); };
const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function idToken(claims = {}, { key = kp.privateKey, kid = 'k1', alg = 'RS256' } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const c = { iss: 'https://accounts.google.com', aud: WEB, sub: '1234567890', email: 'gina@example.com', email_verified: true, iat: now - 5, exp: now + 3600, name: 'Gina', ...claims };
  const h = b64u(JSON.stringify({ alg, kid, typ: 'JWT' })), p = b64u(JSON.stringify(c));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(h + '.' + p));
  return h + '.' + p + '.' + b64u(sig);
}

// ---- config ----
let x = await r('GET', '/auth/config');
ok(x.s === 200 && x.j.google === true && x.j.googleClientId === WEB && x.j.codeMinutes === 10, 'GET /auth/config: Google on, web client id, 10-minute codes');
x = await r('GET', '/auth/config', null, null, { ...env, GOOGLE_CLIENT_IDS: '' });
ok(x.s === 200 && x.j.google === false && x.j.googleClientId === null, 'GET /auth/config: Google off when GOOGLE_CLIENT_IDS is empty');

// ---- Google sign-in: new account ----
x = await r('POST', '/auth/google', { idToken: await idToken() });
ok(x.s === 200 && x.j.token && x.j.email === 'gina@example.com' && x.j.verified === true && x.j.created === true && x.j.hasPassword === false, 'Google: new account created, verified, no password');
const gTok = x.j.token;
let u = user('gina@example.com');
ok(u && u.google_sub === '1234567890' && u.verified === 1 && u.has_pw === 0, 'Google: google_sub stored, verified=1, has_pw=0');
ok(mails.length === 0, 'Google: no verification email sent');
x = await r('GET', '/auth/me', null, gTok);
ok(x.s === 200 && x.j.google === true && x.j.hasPassword === false, '/auth/me reports google + hasPassword=false');
x = await r('GET', '/data', null, gTok);
ok(x.s === 200, 'Google account can sync straight away (verified)');
x = await r('POST', '/auth/google', { idToken: await idToken({ aud: 'android-client-id.apps.googleusercontent.com', iss: 'accounts.google.com' }) });
ok(x.s === 200 && x.j.created === false && x.j.email === 'gina@example.com', 'Google: same Google id signs in to the same account (second allowed audience, bare issuer)');
ok(certFetches === 1, 'Google keys are cached');

// ---- Google token rejection ----
const rejects = [
  ['signed by another key', await idToken({}, { key: other.privateKey })],
  ['unknown kid', await idToken({}, { kid: 'nope' })],
  ['wrong audience', await idToken({ aud: 'someone-else.apps.googleusercontent.com' })],
  ['wrong issuer', await idToken({ iss: 'https://evil.example' })],
  ['expired', await idToken({ exp: Math.floor(Date.now() / 1000) - 3600 })],
  ['email not verified', await idToken({ email_verified: false })],
  ['alg none', await idToken({}, { alg: 'none' })],
  ['not a JWT', 'abc'],
];
for (const [name, tok] of rejects) { x = await r('POST', '/auth/google', { idToken: tok }); ok(x.s === 401, 'Google rejects token: ' + name + ' (' + x.s + ')'); }
{ const t = await idToken(); const parts = t.split('.'); const forged = parts[0] + '.' + b64u(JSON.stringify({ ...JSON.parse(Buffer.from(parts[1], 'base64url').toString()), email: 'victim@example.com' })) + '.' + parts[2];
  x = await r('POST', '/auth/google', { idToken: forged }); ok(x.s === 401, 'Google rejects a tampered payload'); }
x = await r('POST', '/auth/google', { idToken: await idToken() }, null, { ...env, GOOGLE_CLIENT_IDS: '' });
ok(x.s === 503 && x.j.error === 'google_not_configured', 'Google sign-in answers 503 when not configured');
x = await r('POST', '/login', { email: 'gina@example.com', password: 'whatever12' });
ok(x.s === 401 && x.j.error === 'google_account', 'Google-only account: password login explains to use Google or Forgot password');

// ---- linking to existing email accounts ----
clearRl();
x = await r('POST', '/register', { email: 'vic@example.com', password: 'attacker pw 1' });
const vicCode = codeOf(mails[mails.length - 1]);
x = await r('POST', '/auth/verify', { email: 'vic@example.com', code: vicCode });
x = await r('POST', '/auth/google', { idToken: await idToken({ sub: 'vic-google', email: 'Vic@example.com' }) });
ok(x.s === 200 && x.j.created === false && x.j.email === 'vic@example.com' && x.j.hasPassword === true, 'Google links to an existing verified account with the same email');
x = await r('POST', '/login', { email: 'vic@example.com', password: 'attacker pw 1' });
ok(x.s === 200, 'linked verified account keeps its password');

clearRl(); mails = [];
x = await r('POST', '/register', { email: 'pre@example.com', password: 'squatter pw 1' });
const squatterTok = x.j.token;
ok(user('pre@example.com').verified === 0, 'unverified account registered by someone');
x = await r('POST', '/auth/google', { idToken: await idToken({ sub: 'pre-google', email: 'pre@example.com' }) });
ok(x.s === 200 && x.j.verified === true, 'Google links to an unverified account with the same email and verifies it');
x = await r('POST', '/login', { email: 'pre@example.com', password: 'squatter pw 1' });
ok(x.s === 401, 'unverified squatter password no longer works after Google link');
x = await r('GET', '/auth/me', null, squatterTok);
ok(x.s === 401, 'unverified squatter session is signed out after Google link');

// ---- Google-only account deletion (no password), email accounts still need the password ----
x = await r('POST', '/auth/delete-account', { confirm: 'DELETE' }, gTok);
ok(x.s === 200 && x.j.deleted === true && !user('gina@example.com'), 'Google-only account deletes with typed DELETE and no password');
const vicTok = (await r('POST', '/login', { email: 'vic@example.com', password: 'attacker pw 1' })).j.token;
x = await r('POST', '/auth/delete-account', { confirm: 'DELETE' }, vicTok);
ok(x.s === 403, 'account with a password still needs the password to delete');

// ---- email codes: 6 digits, 10-minute expiry, tries, rate limits ----
clearRl(); mails = [];
const t0 = Date.now();
x = await r('POST', '/register', { email: 'eve@example.com', password: 'password 123' });
ok(x.s === 200 && x.j.verified === false && mails.length === 1 && /^\d{6}$/.test(codeOf(mails[0])), 'email sign-up sends a 6-digit code');
ok(/10 minutes/.test(mails[0].text), 'code email says it expires in 10 minutes');
{ const st = sdb.prepare("SELECT expires FROM codes WHERE purpose='verify'"); const exp = st.step() ? st.getAsObject().expires : 0; st.free();
  ok(exp - t0 > 9.5 * 6e4 && exp - t0 <= 10 * 6e4 + 5000, 'verify code expires about 10 minutes after it is sent'); }
const eveTok = x.j.token, eveCode = codeOf(mails[0]);
const wrong = eveCode === '000000' ? '111111' : '000000';
x = await r('POST', '/auth/verify', { email: 'eve@example.com', code: wrong });
ok(x.s === 400 && x.j.error === 'bad_code', 'wrong code rejected');
sdb.run("UPDATE codes SET expires=1 WHERE purpose='verify'");
x = await r('POST', '/auth/verify', { email: 'eve@example.com', code: eveCode });
ok(x.s === 400, 'expired code rejected even if correct');
sdb.run("UPDATE codes SET expires=? WHERE purpose='verify'", [Date.now() + 6e4]);
x = await r('POST', '/auth/resend', {}, eveTok);
ok(x.s === 429, 'resend within 60 s is rate limited');
clearRl();
x = await r('POST', '/auth/resend', {}, eveTok);
ok(x.s === 200 && mails.length === 2, 'resend sends a new code');
const eveCode2 = codeOf(mails[1]);
let locked = null;
for (let i = 0; i < 5; i++) { clearRl(); locked = await r('POST', '/auth/verify', { email: 'eve@example.com', code: wrong }); }
ok(locked.j.error === 'code_locked', 'code is burned after 5 wrong tries');
clearRl();
x = await r('POST', '/auth/verify', { email: 'eve@example.com', code: eveCode2 });
ok(x.s === 400, 'burned code no longer works');
clearRl();
await r('POST', '/auth/resend', {}, eveTok);
const eveCode3 = codeOf(mails[mails.length - 1]);
x = await r('POST', '/auth/verify', { email: 'eve@example.com', code: eveCode3 });
ok(x.s === 200 && x.j.verified === true, 'correct code verifies the account');

// forgot password with a code
clearRl(); mails = [];
x = await r('POST', '/auth/forgot', { email: 'eve@example.com' });
ok(x.s === 200 && mails.length === 1 && /10 minutes/.test(mails[0].text), 'forgot password emails a 6-digit code (10 minutes)');
const rc = codeOf(mails[0]);
sdb.run("UPDATE codes SET expires=1 WHERE purpose='reset'");
x = await r('POST', '/auth/reset', { email: 'eve@example.com', code: rc, newPassword: 'new password 1' });
ok(x.s === 400, 'expired reset code rejected');
clearRl(); mails = [];
await r('POST', '/auth/forgot', { email: 'eve@example.com' });
x = await r('POST', '/auth/reset', { email: 'eve@example.com', code: codeOf(mails[0]), newPassword: 'new password 1' });
ok(x.s === 200 && x.j.token, 'reset with the code sets a new password and signs in');
x = await r('POST', '/login', { email: 'eve@example.com', password: 'new password 1' });
ok(x.s === 200, 'login with the new password');
clearRl();
let last;
for (let i = 0; i < 12; i++) last = await r('POST', '/auth/forgot', { email: 'nobody' + i + '@example.com' }, null, env, '10.9.9.9');
ok(last.s === 429, 'forgot password is rate limited per IP');

// ---- password hashing ----
const idx = await import(pathToFileURL(built).href);
u = user('eve@example.com');
ok(/^[0-9a-f]{32}$/.test(u.salt) && /^[0-9a-f]{64}$/.test(u.hash) && u.hash !== 'new password 1', 'password stored as salted PBKDF2 hash, not plain text');
const h1 = await idx.pbkdf2('new password 1', u.salt, 1), h2 = await idx.pbkdf2('new password 1', u.salt, 1), h3 = await idx.pbkdf2('new password 2', u.salt, 1);
ok(h1 === u.hash && h1 === h2 && h1 !== h3, 'PBKDF2 verify: same password matches, different password does not');
const v2 = user('vic@example.com');
ok(v2.salt !== u.salt, 'each user has their own salt');
ok(u.iter >= 100000, 'PBKDF2 iterations recorded (>= 100k)');

// ---- Cloudflare Email Service binding ----
clearRl(); cfMails = [];
const cfEnv = { ...env, MAIL_PROVIDER: 'cloudflare', EMAIL, MAIL_FROM: 'no-reply@example.com' };
x = await r('POST', '/register', { email: 'cf@example.com', password: 'password 123' }, null, cfEnv);
ok(x.s === 200 && cfMails.length === 1 && cfMails[0].to === 'cf@example.com' && cfMails[0].from.email === 'no-reply@example.com' && /\b\d{6}\b/.test(cfMails[0].text), 'MAIL_PROVIDER=cloudflare sends the code through the EMAIL binding');
clearRl(); cfFail = true;
x = await r('POST', '/register', { email: 'cf2@example.com', password: 'password 123' }, null, cfEnv);
ok(x.s === 200 && x.j.mailError === 'mail_failed', 'Cloudflare send failure is reported as mail_failed');
cfFail = false;
x = await r('POST', '/register', { email: 'cf3@example.com', password: 'password 123' }, null, { ...cfEnv, EMAIL: undefined });
ok(x.s === 200 && x.j.mailError === 'mail_not_configured', 'Cloudflare provider without the binding: mail_not_configured');
ok(!logs.some(l => /cf@example|gina@example/.test(l)), 'logs contain no email addresses');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
