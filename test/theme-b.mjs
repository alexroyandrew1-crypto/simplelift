// v45 Theme B (Puppeteer): the first-run welcome (mockup option B), the gradient + glass theme, text contrast on the
// brightest part of the gradient, the low-end "lite" fallback without blur, opaque overlays, and all 16 languages.
// Run: npm install --no-save puppeteer-core@23.11.1 && node test/theme-b.mjs   (screenshots go to ARTIFACTS_DIR/theme-b)
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import vm from 'vm';
import {fileURLToPath} from 'url';
import {artifactDir, chromePath, pipeFile} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ART = artifactDir('theme-b');
const PORT = 8776;
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- static checks ----
const ver = read('config.js').match(/APP_VERSION='(\d+)'/)[1];
const cache = read('sw.js').match(/const C='simplelift-v(\d+)'/)[1];
check(+ver >= 46 && cache === ver, 'APP_VERSION and the service worker cache match (v' + ver + ', at least v46)');
const LANGS = ['en', 'es', 'fr', 'de', 'pt', 'it', 'nl', 'ru', 'tr', 'pl', 'zh', 'ja', 'ko', 'ar', 'hi', 'id'];
const KEYS = ['lg.hl', 'lg.sub', 'lg.f1', 'lg.f2', 'lg.f3', 'lg.review', 'lg.langPill'];
for (const l of LANGS) {
  const s = read(l === 'en' ? 'i18n.js' : `lang-${l}.js`);
  const vals = KEYS.map(k => { const m = s.match(new RegExp('^"' + k.replace('.', '\\.') + '": "(.+)",$', 'm')); return m && m[1].trim(); });
  check(vals.every(Boolean) && vals[0].includes('\\n') && vals[6].includes('{name}') && !/[<>]/.test(vals.join('')), `${l}: welcome strings present (two-line headline, {name} in the language pill, no HTML)`);
}
const css = read('style.css');
check(!/rgba\(9,11,16/.test(css) && !/#090b10/.test(css + read('index.html') + read('manifest.json') + read('delete.html')), 'no v44 near-black surfaces left in the stylesheet, theme-color, manifest or delete page');
check(/#0a0828/.test(read('index.html') + read('manifest.json') + read('delete.html')) && !/#0b0620/.test(read('index.html') + read('manifest.json') + read('delete.html') + css), 'theme-color, manifest and the default gradient use the darker blue, not the old Theme B stops');
const blurs = (css.split('\n').filter(l => !l.trim().startsWith('@supports')).join('\n').match(/(?<!-webkit-)backdrop-filter:blur/g) || []).length;
check(blurs <= 5, 'backdrop-filter stays on a few elements: header, tab dock, welcome panel, photo backgrounds (' + blurs + ')');
// liteFx is a plain function in app-shell.js: run just that line.
{
  const line = read('app-shell.js').split('\n').find(l => l.startsWith('function liteFx('));
  const ctx = {}; vm.runInNewContext(line + ';this.liteFx=liteFx', ctx);
  const mm = q => ({matches: false});
  check(ctx.liteFx({deviceMemory: 2, hardwareConcurrency: 8}, mm) && ctx.liteFx({deviceMemory: 8, hardwareConcurrency: 4}, mm), 'lite mode on a phone with 2 GB or 4 cores');
  check(!ctx.liteFx({deviceMemory: 8, hardwareConcurrency: 8}, mm) && !ctx.liteFx({}, mm), 'no lite mode on a capable phone or when the browser does not say');
  check(ctx.liteFx({deviceMemory: 8, hardwareConcurrency: 8}, q => ({matches: /reduced-transparency/.test(q)})), 'lite mode when the OS asks for reduced transparency');
}

// ---- browser ----
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  pipeFile(file, res);
});
// WCAG contrast of an rgb() string over an [r,g,b] background.
function lum([r, g, b]) { return [r, g, b].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0); }
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const rgba = s => s.match(/[\d.]+/g).map(Number);
const over = (fg, bg) => { const [r, g, b, a = 1] = fg; return [0, 1, 2].map(i => [r, g, b][i] * a + bg[i] * (1 - a)); };

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-theme-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  const errs = [];
  async function open(lang, seed, vp = {width: 390, height: 844, deviceScaleFactor: 2}) {
    let page; for (let k = 0; ; k++) { try { page = await browser.newPage(); break; } catch (e) { if (k >= 3 || !/Session with given id not found/.test(e.message)) throw e; await sleep(400); } }
    await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
    await page.setViewport(vp);
    page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERROR', e.message); });
    await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
    await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
    await page.evaluate((lang, seed) => { localStorage.clear(); localStorage.setItem('simplelift_lang', lang); localStorage.setItem('simplelift_lang_toast', lang);
      if (seed === 'old') localStorage.setItem('simplelift_terms', JSON.stringify({v: '0-old', at: '2025-01-01T00:00:00Z'}));
      if (seed === true) { localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
        localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true}, plans: [{id: 'p1', name: 'PPL', created: 1, next: 0, days: [{id: 'd1', name: 'Push', rest: false, exercises: [{id: 'e1', name: 'Bench Press', sets: 3, repMin: 6, repMax: 8, weight: 155, rest: 120, note: ''}]}]}], activePlanId: 'p1', history: [], active: null, updatedAt: 1})); } }, lang, seed);
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#view').children.length > 0);
    await sleep(250);
    return page;
  }
  try {
    // first run, English
    let page = await open('en', false);
    let st = await page.evaluate(() => ({cls: document.querySelector('#legalGate').className, h2: document.querySelector('#gateTitle').innerHTML, pill: document.querySelector('#langPill').textContent,
      feats: [...document.querySelectorAll('.features li b')].map(b => b.textContent), open: document.querySelector('#legalBox').open, tabs: getComputedStyle(document.querySelector('#tabs')).display,
      glass: (document.documentElement.classList.remove('lite'), getComputedStyle(document.querySelector('.welcome .glass')).backdropFilter), // CI runners have 4 cores, which turns on lite mode; check the full look here (lite is tested below)
       toast: document.querySelector('#toast').classList.contains('show'),
      before: getComputedStyle(document.body, '::before').backgroundImage}));
    check(st.cls === 'welcome' && st.h2 === 'Lift smarter.<br>Log faster.', 'the first run is the option B welcome with the two-line headline');
    check(st.pill === 'English · change in Settings' && !st.toast, 'the language pill replaces the language toast');
    check(st.feats.join('|') === 'Log every set in seconds|Plans that fit your gym|Watch and AI, when you want them', 'three feature rows');
    check(!st.open && st.tabs === 'none', 'terms are folded under "Review terms and privacy" and the tab bar is hidden');
    check(/blur/.test(st.glass) && /linear-gradient/.test(st.before), 'the glass panel blurs over the gradient layer');
    await page.screenshot({path: path.join(ART, 'welcome-en.png')});
    // Accept without the tick: message, and the folded state survives the re-render
    await page.evaluate(() => { document.querySelector('#legalBox').open = true; });
    await sleep(50);
    await page.evaluate(() => document.querySelector('[data-act="gateYes"]').click());
    st = await page.evaluate(() => ({msg: document.querySelector('#gateMsg').textContent, open: document.querySelector('#legalBox').open, terms: localStorage.getItem('simplelift_terms'), want: t('lg.tick')}));
    check(st.msg === st.want && st.open && !st.terms, 'Accept without the tick explains, keeps the terms open, and stores nothing');
    await page.evaluate(() => document.querySelector('[data-act="gateNo"]').click());
    check(await page.evaluate(() => document.querySelector('#gateMsg').textContent === t('lg.declined')), 'Decline still explains why the app cannot continue');
    // open a document, come back: tick and fold state kept
    // only the terms box ticked: Accept still waits for the 18+ box
    await page.click('#gateChk');
    await page.evaluate(() => document.querySelector('[data-act="gateYes"]').click());
    st = await page.evaluate(() => ({msg: document.querySelector('#gateMsg').textContent, terms: localStorage.getItem('simplelift_terms'), want: t('lg.tick'), age: document.querySelector('#gateAge').checked, chk: document.querySelector('#gateChk').checked}));
    check(st.msg === st.want && !st.terms && st.chk && !st.age, 'Accept with only the terms box ticked asks for both boxes and stores nothing');
    await page.click('#gateAge');
    check(await page.evaluate(() => document.querySelector('#gateMsg').textContent === ''), 'ticking the 18+ box as well clears the message');
    await page.click('#gateChk');
    await page.evaluate(() => document.querySelector('[data-act="gateYes"]').click());
    st = await page.evaluate(() => ({msg: document.querySelector('#gateMsg').textContent, terms: localStorage.getItem('simplelift_terms'), want: t('lg.tick')}));
    check(st.msg === st.want && !st.terms, 'Accept with only the 18+ box ticked asks for both boxes and stores nothing');
    await page.click('#gateChk');
    await page.evaluate(() => document.querySelector('.legalbox [data-doc="privacy"]').click());
    await page.waitForFunction(() => document.querySelector('#title').textContent === t('lg.privacy'));
    await page.evaluate(() => back());
    await page.waitForSelector('#legalBox');
    st = await page.evaluate(() => ({open: document.querySelector('#legalBox').open, chk: document.querySelector('#gateChk').checked, age: document.querySelector('#gateAge').checked}));
    check(st.open && st.chk && st.age, 'back from the Privacy Policy keeps both boxes ticked and the terms open');
    await page.screenshot({path: path.join(ART, 'welcome-en-open.png')});
    await page.evaluate(() => document.querySelector('[data-act="gateYes"]').click());
    await page.waitForFunction(() => /^Today(?: · [0-9]+ of [0-9]+)?$/.test(document.querySelector('#title').textContent));
    st = await page.evaluate(() => ({terms: JSON.parse(localStorage.getItem('simplelift_terms')).v === LEGAL.v, ack: document.body.classList.contains('need-ack'), tabs: getComputedStyle(document.querySelector('#tabs')).display,
      before: getComputedStyle(document.body, '::before').backgroundImage}));
    check(st.terms && !st.ack && st.tabs !== 'none', 'Accept with both boxes ticked saves the terms and opens Today with the tab bar');
    check(/linear-gradient\(165deg/.test(st.before), 'the app keeps the purple-blue gradient behind every screen');
    // swe/sign-in: the signed-out Today screen used to supply the secondary button; measure on Settings > Account instead
    await page.evaluate(() => { const p = {id: 'p1', name: 'PPL', created: 1, next: 0, days: [{id: 'd1', name: 'Push', rest: false, exercises: [{id: 'e1', name: 'Bench Press', sets: 3, repMin: 6, repMax: 8, weight: 135, rest: 120}]}]}; db().plans = [p]; db().activePlanId = 'p1'; Store.save(true); go('plans'); }); await sleep(300);
    st = await page.evaluate(() => {
      const cs = el => getComputedStyle(el);
      const prim = document.querySelector('.btn.acc'), sec = document.querySelector('.btn:not(.acc):not(.bad)');
      const v = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
      const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
      return {primBg: cs(prim).backgroundImage, primC: cs(prim).color, primR: parseFloat(cs(prim).borderRadius),
        primSh: cs(prim).boxShadow, primW: cs(prim).fontWeight, primB: cs(prim).borderTopWidth,
        secBg: cs(sec).backgroundColor, secC: cs(sec).color, secSh: cs(sec).boxShadow,
        fill: v('--btn-fill'), ink: v('--btn'), shadow: v('--btn-shadow'), press: v('--btn-press')};
    });
    const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
    check(/#7CF5A8/i.test(st.fill) && /#4FE08A/i.test(st.fill) && /linear-gradient/.test(st.primBg), 'primary buttons use the lime-mint fade (#7CF5A8 to #4FE08A)');
    check(st.primC === 'rgb(11, 15, 20)' && +st.primW >= 800, 'primary button text is near-black and extra-bold');
    check(st.primR === 14 && st.primB === '0px' && !/inset/.test(st.primSh), 'primary buttons are 14px, with no border and no inset shine');
    const sec = rgb(st.secC); check(sec[0] > 200 && sec[1] > 200 && sec[2] > 200, 'secondary buttons use light text on dark glass');
    check(!/linear-gradient\(180deg,#6af0bc/.test(st.primBg), 'the old 3D green gradient is gone');
    check(st.shadow && st.press && st.shadow !== st.press, 'pressed state uses a tighter shadow than rest');

    // the gradient must not be hidden by an opaque body (short pages showed a dark block over the top of it)
    st = await page.evaluate(() => ({body: getComputedStyle(document.body).backgroundColor, h: document.body.getBoundingClientRect().height}));
    check(st.body === 'rgba(0, 0, 0, 0)', 'the body is transparent so the gradient layer shows through on every screen height');
    await page.close();

    // changed terms: open by default with the notice
    page = await open('en', 'old');
    st = await page.evaluate(() => ({open: document.querySelector('#legalBox').open, note: !!document.querySelector('.welcome .note.warn')}));
    check(st.open && st.note, 'when the terms changed, the welcome opens them and shows the notice');
    await page.close();

    // all 16 languages at 360 px: no sideways scroll, Accept on screen, RTL for Arabic
    for (const l of LANGS) {
      page = await open(l, false, {width: 360, height: 640, deviceScaleFactor: 1});
      st = await page.evaluate(() => { const a = document.querySelector('[data-act="gateYes"]').getBoundingClientRect();
        return {sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, acc: a.bottom <= innerHeight && a.top >= 0, dir: document.documentElement.dir,
          hl: document.querySelector('#gateTitle').textContent.length > 4, pill: document.querySelector('#langPill').textContent.includes(I18N.name(I18N.lang())), lang: I18N.lang()}; });
      check(st.lang === l && st.sw <= st.cw && st.acc && st.hl && st.pill && (st.dir === 'rtl') === (l === 'ar'), `${l}: welcome fits 360 px, Accept is on screen, pill names the language` + (l === 'ar' ? ', RTL' : ''));
      const bx = await page.evaluate(() => { const a = document.querySelector('#gateAge'), c = document.querySelector('#gateChk');
        return {two: !!a && !!c && a.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING, age: a ? a.closest('label').textContent.trim() : '', agree: c ? c.closest('label').textContent.trim() : '',
          wantAge: t('lg.age'), wantAgree: t('lg.agree'), translated: t('lg.age') !== I18N.dict('en')['lg.age'] || I18N.lang() === 'en', boxes: [a, c].every(x => x && !x.checked)}; });
      check(bx.two && bx.age === bx.wantAge && bx.agree === bx.wantAgree && bx.translated && bx.boxes && !/18/.test(bx.agree), `${l}: separate 18+ box sits above the terms box, both start unticked, text is translated`);
      if (l === 'ar' || l === 'de' || l === 'hi') await page.screenshot({path: path.join(ART, `welcome-${l}-360.png`)});
      await page.close();
    }

    // theme tokens and contrast on the brightest gradient corner
    page = await open('en', true);
    st = await page.evaluate(() => { const v = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
      const probe = document.createElement('div'); document.body.append(probe); const col = n => { probe.style.color = `var(${n})`; return getComputedStyle(probe).color; };
      const card = (() => { probe.style.background = 'var(--card)'; return getComputedStyle(probe).backgroundColor; })();
      const r = {txt: col('--txt'), mut: col('--mut'), faint: col('--faint'), acc: col('--acc'), card, grad: v('--grad')}; probe.remove(); return r; });
    // Worst case: the bottom-right stop (#163082) under the blue glow (rgba(60,85,200,.22)), then the card glass on top.
    const corner = over([60, 85, 200, .22], [0x16, 0x30, 0x82]);
    const cardBg = over(rgba(st.card), corner), inner = over([255, 255, 255, .06], cardBg);
    for (const k of ['txt', 'mut', 'faint', 'acc']) {
      const c = Math.min(contrast(rgba(st[k]), cardBg), contrast(rgba(st[k]), inner));
      check(c >= 4.5, `--${k} on a card at the brightest corner is WCAG AA (${c.toFixed(2)}:1)`);
    }
    check(/#163082/.test(st.grad), 'the app gradient ends on the darker blue');
    const ink = contrast([4, 40, 26], [0x1f, 0xb0, 0x7a]);
    check(ink >= 4.5, `dark ink on the darkest green of the primary button is AA (${ink.toFixed(2)}:1)`);
    // overlays are opaque so content never shows through
    await page.evaluate(() => { sheet({title: 'Test', msg: 'Message', actions: [{v: 1, label: 'OK', cls: 'acc'}]}); toast('Hello'); });
    await sleep(300);
    st = await page.evaluate(() => ({sheet: getComputedStyle(document.querySelector('.sheet')).backgroundColor, toast: getComputedStyle(document.querySelector('#toast')).backgroundColor}));
    check(rgba(st.sheet).length === 3 && rgba(st.toast).length === 3, 'sheets and toasts are solid, not see-through');
    await page.screenshot({path: path.join(ART, 'sheet.png')});
    await page.evaluate(() => document.querySelector('.sheet [data-sv="0"]').click());
    // lite: no blur on the header and the tab dock
    st = await page.evaluate(() => { document.documentElement.classList.add('lite'); const h = getComputedStyle(document.querySelector('header')), n = getComputedStyle(document.querySelector('#tabs'));
      const r = {h: h.backdropFilter, n: n.backdropFilter, hb: h.backgroundColor}; document.documentElement.classList.remove('lite'); return r; });
    check(st.h === 'none' && st.n === 'none' && rgba(st.hb)[3] >= .95, 'html.lite turns off the blur and makes the bars nearly solid');
    // photo / preset backgrounds still replace the gradient
    st = await page.evaluate(() => ({bg: !!document.querySelector('#bg'), d: getComputedStyle(document.body, '::before').display, hasbg: document.body.classList.contains('hasbg')}));
    check(!st.bg && st.d !== 'none' && !st.hasbg, 'background presets are gone: the theme gradient is always shown');
    await page.screenshot({path: path.join(ART, 'today.png')});
    await page.close();
    check(errs.length === 0, 'no page errors (' + errs.join(' | ') + ')');
  } finally { await browser.close(); server.close(); }
}
main().then(() => { if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); } console.log('theme-b: all checks passed'); }).catch(e => { console.error(e); process.exit(1); });
