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
for (const re of [/not a medical device/, /assume all risks, known and unknown/, /death/, /release, waive and forever discharge/, /"as is"/, /maximum extent permitted by law/, /indemnify/, /18 years old/, /British Columbia/, /non-refundable/, /xAI/, /Garmin/, /support@mybenchpad\.com/, /Version 2027-01-01/, /mental health/i, /9-8-8/, /CAD \$50/, /shared by other users/, /continue to apply/, /discontinue/i, /does not cancel your subscription|does <strong>not<\/strong> cancel|Deleting your My Bench Pad account or uninstalling the App does not cancel/, /Google Play/, /Friends/, /personal, non-exclusive, non-transferable/, /survive|continue to apply/, /Events beyond our control/, /pre-existing/, /rate-capped/, /do not guarantee that the App or any feature will be available/, /handled under Google Play's refund policy/])
  ok(re.test(t), 'terms contain ' + re);
ok(!/If we offer Friends/.test(t), 'terms describe Friends as a live feature');
ok(/Cloudflare D1/.test(t) && /encrypts/.test(t), 'terms describe progress-photo storage as Cloudflare D1 encryption at rest');
ok(/Workout plans, exercise, weight and rep suggestions, and coach notes produced by AI/.test(t) && /general fitness information/.test(t) && /not medical, physiotherapy or nutrition advice/.test(t), 'terms say AI plans, suggestions and coach notes are general fitness information, not medical advice');
ok(/may be inaccurate/.test(t) && /choosing loads within your ability/.test(t), 'terms say AI suggestions may be inaccurate and the user chooses loads within their ability');
ok(/stop and consult a qualified professional/.test(t) && /injury or a medical condition/.test(t), 'terms tell the user to stop and consult a professional for pain, injury or a medical condition');
ok(/section 4/.test(t) && /section 12/.test(t) && /assumption of risk in section 4/.test(t) && /limitation of liability in section 12/.test(t), 'AI clause ties into assumption of risk and limitation of liability instead of restating them');
const h = (await get('/health')).t; ok(/pregnant/.test(h) && /physician/.test(h) && /Stop exercising immediately/.test(h) && /9-8-8/.test(h) && /not a mental health service/.test(h), 'health: physician, pregnancy, stop, mental health');
ok(!/provided free|Simple Lift is free|My Bench Pad is free/.test(t), 'terms no longer say the app is free');
const pr = (await get('/privacy')).t; ok(/does not store or log it/.test(pr) && /support@mybenchpad\.com/.test(pr) && !/simpleliftsupport@gmail\.com/.test(pr) && !/alexroyandrew1@gmail/.test(pr), 'privacy kept, support contact');
ok(/Cloudflare \(Workers AI\)/.test(pr) && /does <strong>not<\/strong> cancel|does not cancel a Google Play subscription/.test(pr) && /Shared plan links/.test(pr) && !/is free/.test(pr), 'privacy: AI providers, subscription note, shared links, not free');
ok(/Version 2027-01-01/.test(pr) && /January 1, 2027/.test(pr), 'privacy version date is 2027-01-01');
ok(/Saved AI chats/.test(pr) && /coach chats/.test(pr) && /Clear AI history/.test(pr) && /Time Travel/.test(pr), 'privacy discloses saved AI chats, coach reviews, clearing history, and D1 Time Travel');
ok(/does not share them with friends/.test(pr) && /not repeat itself/.test(pr), 'privacy says saved chats stay private and help the AI avoid repeating itself');
ok(/saved AI chats and cached post-workout reviews/.test(pr), 'privacy says account deletion removes saved AI chats and cached reviews');
ok(/Continue with Google/.test(pr) && /Google receives/.test(pr) && !/If we add "Continue with Google"/.test(pr), 'privacy describes Google Sign-In as live');
ok(/<h2>Friends<\/h2>/.test(pr) && /time-zone offset/.test(pr) && /display name/.test(pr) && /friend code/.test(pr) && !/Friends \(if offered\)/.test(pr) && !/before Friends launches/.test(pr), 'privacy describes live Friends data, including time-zone offset');
ok(/6,000 characters/.test(pr) && /90 days/.test(pr) && /AI content/.test(pr), 'privacy discloses stored AI reports and a 90-day retention period');
ok(/Cloudflare D1/.test(pr) && /encrypts D1/.test(pr) && !/encrypted in transit \(HTTPS\) and at rest/.test(pr), 'privacy describes D1 infrastructure encryption at rest');
ok(/does not read heart rate/.test(pr), 'privacy still says the Galaxy Watch app does not read heart rate');
ok(/do not have a password/.test(pr) && /type DELETE/.test(pr), 'privacy explains deletion for Google-only accounts');
const app = fs.readFileSync(appLegalPath(), 'utf8'); const L = JSON.parse(app.slice(app.indexOf('{'), app.lastIndexOf('}') + 1));
ok(L.docs.terms.includes('Workout plans, exercise, weight and rep suggestions, and coach notes produced by AI') && L.docs.terms.includes('assumption of risk in section 4') && L.docs.terms.includes('limitation of liability in section 12'), 'in-app terms include the same AI-suggestions clause');
for (const [name, page] of [['/privacy', pr], ['/terms', t]]) {
  ok(!/free app|free workout|completely free|free to use|provided free|Simple Lift is free|My Bench Pad is free|no cost/i.test(page), name + ': no free-app wording');
  ok(/paid subscription/.test(page) && /free trial/i.test(page), name + ': paid subscription and free trial');
}
ok(/7-day free trial/.test(pr) && /automatically becomes a paid subscription/.test(pr), '/privacy describes the 7-day free trial and automatic paid conversion');
const staticPath = path.join(dir, '..', '..', 'privacy.html');
const staticPrivacy = fs.existsSync(staticPath) ? fs.readFileSync(staticPath, 'utf8') : '';
const privacyDoc = L.docs.privacy;
ok(staticPrivacy.includes(privacyDoc) && pr.includes(privacyDoc), 'static privacy.html matches the app and Worker privacy policy');
ok(!/href="\/(terms|health|privacy)"/.test(staticPrivacy) && /href="delete\.html"/.test(staticPrivacy), 'static privacy.html uses links that work under the GitHub Pages path');
ok(fs.readFileSync(path.join(dir, '..', '..', 'sw.js'), 'utf8').includes("'privacy.html'"), 'service worker serves static privacy.html instead of falling back to index.html');
const del = fs.readFileSync(path.join(dir, '..', '..', 'delete.html'), 'utf8');
ok(/Friends/.test(del) && /AI content report/.test(del), 'delete.html lists Friends data and AI reports');
ok(/Cloudflare Workers AI/.test(del) && /xAI/.test(del), 'delete.html names Cloudflare Workers AI and xAI');
ok(/Continue with Google/.test(del) && /do not have a password|no password|without a password/.test(del), 'delete.html explains Google-only deletion');
ok(/does <strong>not<\/strong> cancel a Google Play subscription/.test(del), 'delete.html still says deletion does not cancel the subscription');
const wearManifest = fs.readFileSync(path.join(dir, '..', '..', 'wear/app/src/main/AndroidManifest.xml'), 'utf8');
ok(!/BODY_SENSORS/.test(wearManifest), 'Wear manifest no longer declares BODY_SENSORS');
ok(!fs.existsSync(path.join(dir, '..', '..', 'wear/app/src/main/kotlin/app/simplelift/wear/data/HeartRate.kt')), 'Wear HeartRate.kt is gone');
ok(t.includes(L.docs.terms) && pr.includes(L.docs.privacy), 'Worker text matches the app');
ok(/at least 18 years old/.test(t) && !/13 years|guardian|age of majority/.test(t), 'terms: 18+ only, no 13+/guardian wording');
ok(/aged 18 and over/.test(pr) && !/under 13/.test(pr), 'privacy: 18+ only');
ok(/only for adults aged 18 and over/.test(h), 'health: 18+ only');
const i18n = fs.readFileSync(path.join(dir, '..', '..', 'i18n.js'), 'utf8');
ok(/lg\.age": "I confirm I am 18 or older\."/.test(i18n) && /lg\.agree": "[^"]*confirm I am healthy enough to exercise or have my doctor's approval/.test(i18n) && /lg\.riskLine": "Exercise can cause injury/.test(i18n), 'onboarding: separate 18+ checkbox, terms checkbox confirms health; bold risk line present');
ok(L.v === '2027-01-01', 'legal version is 2027-01-01');
ok(/Saved AI chats/.test(L.docs.privacy) && /Clear AI history/.test(del), 'in-app privacy and delete.html disclose saved AI chats');
ok(/My Bench Pad/.test(L.docs.terms) && /My Bench Pad/.test(L.docs.privacy), 'in-app terms and privacy name My Bench Pad');
ok(/My Bench Pad/.test(t) && /My Bench Pad/.test(pr), 'Worker /terms and /privacy name My Bench Pad');
ok(/My Bench Pad/.test(staticPrivacy), 'static privacy.html names My Bench Pad');
ok(/My Bench Pad/.test(h) && /My Bench Pad/.test(del), 'health disclaimer and delete.html use My Bench Pad');
for (const [name, page] of [['terms', L.docs.terms], ['privacy', L.docs.privacy], ['health', L.docs.health], ['/terms', t], ['/privacy', pr], ['/health', h], ['privacy.html', staticPrivacy], ['delete.html', del]]) {
  ok(!/formerly Simple Lift/i.test(page), name + ': no formerly Simple Lift line');
  ok(!/Simple Lift/.test(page), name + ': no Simple Lift in user-facing legal text');
  ok(!/®/.test(page), name + ': no registered-trademark mark');
}
ok(/support@mybenchpad\.com/.test(L.docs.privacy) && /support@mybenchpad\.com/.test(L.docs.terms) && /support@mybenchpad\.com/.test(del) && /support@mybenchpad\.com/.test(staticPrivacy), 'legal contact email is support@mybenchpad.com');
ok(!/simpleliftsupport@gmail\.com/.test(L.docs.privacy + L.docs.terms + L.docs.health + del + staticPrivacy + t + pr + h), 'legal pages no longer show the old Gmail support address');
ok(/https:\/\/mybenchpad\.com\/delete/.test(L.docs.privacy) && /https:\/\/mybenchpad\.com\/delete/.test(staticPrivacy) && /https:\/\/mybenchpad\.com\/delete/.test(pr), 'deletion URL is https://mybenchpad.com/delete');
ok(!/github\.io\/simplelift\/delete/.test(L.docs.privacy + staticPrivacy + pr + del), 'legal pages no longer link the old GitHub Pages deletion URL');
ok(/lg\.intro": "My Bench Pad/.test(i18n) && /lg\.p4": "[^"]*My Bench Pad/.test(i18n) && /lg\.riskLine": "[^"]*My Bench Pad/.test(i18n) && /lg\.healthShort": "My Bench Pad/.test(i18n) && /lg\.declined": "[^"]*My Bench Pad/.test(i18n), 'consent and 18+ strings use My Bench Pad');
ok(/del\.msg": "[^"]*My Bench Pad/.test(i18n) && /ac\.stored": "[^"]*My Bench Pad/.test(i18n), 'account deletion and stored-data copy use My Bench Pad');
ok(!/lg\.(intro|p4|riskLine|healthShort|declined)": "[^"]*Simple Lift/.test(i18n), 'English consent strings no longer say Simple Lift');
const langs = ['es','fr','de','pt','it','nl','ru','tr','pl','zh','ja','ko','ar','hi','id'];
for (const lang of langs) {
  const src = fs.readFileSync(path.join(dir, '..', '..', 'lang-' + lang + '.js'), 'utf8');
  ok(!/"lg\.(intro|p4|riskLine|healthShort|declined)": "[^"]*Simple Lift/.test(src) && /"lg\.intro": "[^"]*My Bench Pad/.test(src), 'lang-' + lang + ' consent strings use My Bench Pad');
  ok(!/"del\.msg": "[^"]*Simple Lift/.test(src) && /"del\.msg": "[^"]*My Bench Pad/.test(src), 'lang-' + lang + ' deletion copy uses My Bench Pad');
}
const sess = fs.readFileSync(path.join(dir, '..', '..', 'app-session.js'), 'utf8');
ok(/id="gateRisk"[\s\S]{0,200}id="gateAge"[\s\S]{0,300}id="gateChk"/.test(sess), 'onboarding: risk line is above the 18+ checkbox, which is above the agree checkbox');
console.log(`${n} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
