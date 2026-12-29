// node test/legal.test.mjs — GET /terms, /health, /privacy serve the same legal text as the app, no DB use.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { appLegalPath, stageWorker } from './load-worker.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), b = stageWorker(path.join(dir, '.build-legal'));
const W = (await import(pathToFileURL(path.join(b, 'index.mjs')).href)).default;
let n = 0, fail = 0; const ok = (c, m) => { if (c) { n++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const env = { ALLOWED_ORIGIN: 'https://localhost', DB: new Proxy({}, { get() { throw new Error('DB touched'); } }) };
const get = async p => { const r = await W.fetch(new Request('https://a' + p), env); return { s: r.status, h: r.headers, t: await r.text() }; };
for (const [p, re] of [['/terms', /Terms of Use/], ['/health', /Health &amp; Safety Disclaimer/], ['/privacy', /Privacy Policy/]]) {
  const r = await get(p); ok(r.s === 200 && re.test(r.t) && /text\/html/.test(r.h.get('Content-Type')) && /default-src 'none'/.test(r.h.get('Content-Security-Policy')), p + ' served as HTML with strict CSP'); }
const t = (await get('/terms')).t;
for (const re of [/not a medical device/, /assume all risks, known and unknown/, /death/, /release, waive and forever discharge/, /"as is"/, /maximum extent permitted by law/, /indemnify/, /18 years old/, /British Columbia/, /non-refundable/, /xAI/, /Garmin/, /simpleliftsupport@gmail\.com/, /Version 2026-12-25/, /mental health/i, /9-8-8/, /CAD \$50/, /shared by other users/, /continue to apply/, /discontinue/i, /does not cancel your subscription|does <strong>not<\/strong> cancel|Deleting your My Bench Pad account or uninstalling the App does not cancel/, /Google Play/, /Friends/, /personal, non-exclusive, non-transferable/, /survive|continue to apply/, /Events beyond our control/, /pre-existing/, /rate-capped/, /do not guarantee that the App or any feature will be available/, /handled under Google Play's refund policy/])
  ok(re.test(t), 'terms contain ' + re);
const h = (await get('/health')).t; ok(/pregnant/.test(h) && /physician/.test(h) && /Stop exercising immediately/.test(h) && /9-8-8/.test(h) && /not a mental health service/.test(h), 'health: physician, pregnancy, stop, mental health');
ok(!/provided free|My Bench Pad is free/.test(t), 'terms no longer say the app is free');
const pr = (await get('/privacy')).t; ok(/does not store or log it/.test(pr) && /simpleliftsupport@gmail\.com/.test(pr) && !/alexroyandrew1@gmail/.test(pr), 'privacy kept, support contact');
ok(/Cloudflare \(Workers AI\)/.test(pr) && /does <strong>not<\/strong> cancel|does not cancel a Google Play subscription/.test(pr) && /Shared plan links/.test(pr) && !/is free/.test(pr), 'privacy: AI providers, subscription note, shared links, not free');
const app = fs.readFileSync(appLegalPath(), 'utf8'); const L = JSON.parse(app.slice(app.indexOf('{'), app.lastIndexOf('}') + 1));
for (const [name, page] of [['/privacy', pr], ['/terms', t]]) {
  ok(!/free app|free workout|completely free|free to use|provided free|My Bench Pad is free|no cost/i.test(page), name + ': no free-app wording');
  ok(/paid subscription/.test(page) && /free trial/i.test(page), name + ': paid subscription and free trial');
}
ok(/7-day free trial/.test(pr) && /automatically becomes a paid subscription/.test(pr), '/privacy describes the 7-day free trial and automatic paid conversion');
const staticPath = path.join(dir, '..', '..', 'privacy.html');
const staticPrivacy = fs.existsSync(staticPath) ? fs.readFileSync(staticPath, 'utf8') : '';
const privacyDoc = L.docs.privacy;
ok(staticPrivacy.includes(privacyDoc) && pr.includes(privacyDoc), 'static privacy.html matches the app and Worker privacy policy');
ok(!/href="\/(terms|health|privacy)"/.test(staticPrivacy) && /href="delete\.html"/.test(staticPrivacy), 'static privacy.html uses links that work under the GitHub Pages path');
ok(fs.readFileSync(path.join(dir, '..', '..', 'sw.js'), 'utf8').includes("'privacy.html'"), 'service worker serves static privacy.html instead of falling back to index.html');
ok(t.includes(L.docs.terms.slice(0, 300)) && pr.includes(L.docs.privacy.slice(0, 200)), 'Worker text matches the app');
ok(/at least 18 years old/.test(t) && !/13 years|guardian|age of majority/.test(t), 'terms: 18+ only, no 13+/guardian wording');
ok(/aged 18 and over/.test(pr) && !/under 13/.test(pr), 'privacy: 18+ only');
ok(/only for adults aged 18 and over/.test(h), 'health: 18+ only');
const i18n = fs.readFileSync(path.join(dir, '..', '..', 'i18n.js'), 'utf8');
ok(/lg\.age": "I confirm I am 18 or older\."/.test(i18n) && /lg\.agree": "[^"]*confirm I am healthy enough to exercise or have my doctor's approval/.test(i18n) && /lg\.riskLine": "Exercise can cause injury/.test(i18n), 'onboarding: separate 18+ checkbox, terms checkbox confirms health; bold risk line present');
const sess = fs.readFileSync(path.join(dir, '..', '..', 'app-session.js'), 'utf8');
ok(/id="gateRisk"[\s\S]{0,200}id="gateAge"[\s\S]{0,300}id="gateChk"/.test(sess), 'onboarding: risk line is above the 18+ checkbox, which is above the agree checkbox');
console.log(`${n} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
