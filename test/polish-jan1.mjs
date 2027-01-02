// Jan 1 2027 polish: plate-calculator barbell visible in Light (unchanged in Dark), rest alert defaults
// (rest start = vibration only, rest end = sound + vibration) without overriding explicit choices.
// Run: node test/polish-jan1.mjs   (screenshots: SHOTS_DIR, default ARTIFACTS_DIR/polish-jan1)
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {chromePath, artifactDir, pipeFile, legalVersion} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8817;
const SHOTS = process.env.SHOTS_DIR || artifactDir('polish-jan1');
fs.mkdirSync(SHOTS, {recursive: true});

const PLAN = {id: 'p1', name: 'Upper A', created: 1, next: 0,
  days: [{id: 'd1', name: 'Upper A', rest: false, color: '#3dcf97', exercises: [
    {id: 'e1', name: 'Barbell Bench Press', sets: 4, repMin: 8, repMax: 8, weight: 275, rest: 3, note: ''}]}]};

let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  pipeFile(file, res);
});

async function open(browser, {appearance, ls = {}, settings = {}} = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.evaluateOnNewDocument((plan, appearance, ls, settings, termsV) => {
    if (!localStorage.getItem('simplelift_auth')) localStorage.setItem('simplelift_auth', JSON.stringify({token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid'}));
    localStorage.setItem('simplelift_terms', JSON.stringify({v: termsV, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en');
    localStorage.setItem('simplelift_bgalert_asked', '1');
    if (appearance) localStorage.setItem('simplelift_appearance', appearance);
    for (const k in ls) { if (ls[k] === null) localStorage.removeItem(k); else localStorage.setItem(k, ls[k]); }
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: Object.assign({units: 'lb', unitsChosen: true}, settings), plans: [plan], activePlanId: plan.id, history: [], active: null, updatedAt: 1}));
      sessionStorage.setItem('seeded', '1');
    }
    // record vibration calls (navigator.vibrate path)
    window.__vib = [];
    try { Object.defineProperty(navigator, 'vibrate', {configurable: true, value: p => { window.__vib.push(p); return true; }}); } catch (e) {}
  }, PLAN, appearance || '', ls, settings, legalVersion(ROOT));
  page.touchscreen.idGenerator = () => 0;
  await page.setViewport({width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'networkidle2'});
  page.__errors = errors; page.__ctx = ctx;
  return page;
}
async function startWorkout(page) {
  await page.waitForFunction(() => document.querySelector('[data-act="start"]'));
  await page.click('[data-act="start"]');
  await page.waitForFunction(() => document.querySelector('#title') && document.querySelector('#title').textContent === 'Workout');
  await page.evaluate(() => { const l = document.querySelector('[data-act="bnLater"]'); if (l) l.click(); });
  await sleep(200);
}
const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

async function platesShot(browser, appearance, file) {
  const page = await open(browser, {appearance});
  await startWorkout(page);
  const W = 'input[data-bind="set.0.0.w"]';
  await page.evaluate(s => { document.querySelector(s).scrollIntoView({block: 'start'}); scrollBy(0, -130); }, W);
  await sleep(100);
  await page.tap(W); await sleep(300);
  await page.tap('#slkp [data-kp="mode"][data-m="plates"]'); await sleep(200);
  // 275 lb as in the reported screenshot: Bar 45 + 45 + 35 + 35 per side
  for (const sel of ['#kpSleeve .kp-pl:first-child', '#kpSleeve .kp-pl:last-child', '.kp-plate[data-p="35"]', '.kp-plate[data-p="35"]']) { await page.tap('#slkp ' + sel); await sleep(80); }
  const info = await page.evaluate(() => {
    const g = s => { const el = document.querySelector(s), cs = getComputedStyle(el); return {bg: cs.backgroundImage, shadow: cs.boxShadow}; };
    return {theme: document.documentElement.getAttribute('data-theme'), plates: [...document.querySelectorAll('#kpSleeve .kp-pl')].map(x => x.textContent.trim()),
      tot: document.querySelector('#kpTot').textContent.replace(/\s+/g, ' '),
      shaft: g('.kp-shaft'), collar: g('.kp-collar'), sleeve: g('.kp-sleeve'), well: getComputedStyle(document.querySelector('.kp-viz')).backgroundColor};
  });
  // sample the sleeve colour just right of the collar and the panel just above the sleeve, from a screenshot
  const pts = await page.evaluate(() => {
    const s = document.querySelector('.kp-sleeve').getBoundingClientRect(), c = document.querySelector('.kp-collar').getBoundingClientRect();
    return {sx: c.right + 2, sy: s.top + s.height / 2, syTop: s.top + 2, wx: c.right + 2, wy: s.top - 8};
  });
  const shot = await page.screenshot({encoding: 'base64'});
  const px = await page.evaluate(async (b64, pts) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0);
    const dpr = img.width / innerWidth;
    const at = (x, y) => [...cx.getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data].slice(0, 3);
    return {sleeve: at(pts.sx, pts.sy), sleeveTop: at(pts.sx, pts.syTop), panel: at(pts.wx, pts.wy)};
  }, shot, pts);
  await page.screenshot({path: path.join(SHOTS, file)});
  const kp = await page.$('#slkp');
  await kp.screenshot({path: path.join(SHOTS, file.replace('.png', '-keypad.png'))});
  await page.__ctx.close();
  return {info, px, c: contrast(px.sleeve, px.panel), cTop: contrast(px.sleeveTop, px.panel)};
}

async function restSettings(browser, opts, file) {
  const page = await open(browser, opts);
  await sleep(300); await page.evaluate(() => document.querySelector('#tabs button[data-tab="settings"]').click());
  await page.waitForSelector('#setSec-workout');
  await page.evaluate(() => document.querySelector('#setSec-workout').click());
  await page.waitForSelector('#rtStart');
  await page.evaluate(() => document.querySelector('#restCard').scrollIntoView({block: 'center'}));
  await sleep(200);
  const chips = await page.evaluate(() => ({
    start: [...document.querySelectorAll('#rtStart .chip')].map(x => x.textContent + ':' + x.getAttribute('aria-pressed')).join(','),
    end: [...document.querySelectorAll('#rtEnd .chip')].map(x => x.textContent + ':' + x.getAttribute('aria-pressed')).join(',')}));
  if (file) await page.screenshot({path: path.join(SHOTS, file)});
  return {page, chips};
}

async function behaviour(browser, opts) {
  const page = await open(browser, opts);
  await startWorkout(page);
  await page.evaluate(() => { window.__vib = []; window.__chimes = []; window.__taps = 0; window.__buzz = 0; window.__beeps = 0; });
  await page.evaluate(() => document.querySelector('[data-act="setDone"][data-j="0"][data-k="0"]').click());
  await sleep(300);
  const start = await page.evaluate(() => ({taps: window.__taps || 0, chimes: (window.__chimes || []).slice(), vib: window.__vib.slice()}));
  await page.waitForFunction(() => !timer, {timeout: 8000}).catch(() => {});
  await sleep(300);
  const end = await page.evaluate(() => ({buzz: window.__buzz || 0, beeps: window.__beeps || 0, chimes: (window.__chimes || []).slice(), vib: window.__vib.slice()}));
  await page.__ctx.close();
  return {start, end};
}

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-polish-')),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--lang=en-US']});
  try {
    // 1) barbell in Light vs Dark
    const light = await platesShot(browser, 'light', 'plates-light.png');
    const dark = await platesShot(browser, '', 'plates-dark.png');
    check(light.info.theme === 'light' && dark.info.theme === 'dark', 'screens use Light and Dark appearance (' + light.info.theme + ', ' + dark.info.theme + ')');
    check(light.info.plates.join() === '45,35,35' && dark.info.plates.join() === '45,35,35' && /275/.test(light.info.tot), 'Light: loaded bar shows 45/35/35 = 275 lb (' + light.info.plates + ', ' + light.info.tot + ')');
    console.log('   light sleeve px', light.px, 'contrast', light.c.toFixed(2), light.cTop.toFixed(2));
    console.log('   dark sleeve px', dark.px, 'contrast', dark.c.toFixed(2));
    check(light.c >= 2.2 && light.cTop >= 1.6, 'Light: the barbell sleeve stands out from the panel (contrast ' + light.c.toFixed(2) + ' middle, ' + light.cTop.toFixed(2) + ' top)');
    check(/rgba\(28, 34, 46/.test(light.info.sleeve.shadow) && /rgba\(28, 34, 46/.test(light.info.collar.shadow), 'Light: sleeve and collar have a visible outline (' + light.info.sleeve.shadow + ')');
    check(dark.info.sleeve.bg === 'linear-gradient(rgb(227, 229, 242), rgb(154, 159, 187))' && dark.info.sleeve.shadow === 'none'
      && dark.info.collar.bg === 'linear-gradient(rgb(201, 205, 224), rgb(125, 130, 160))' && dark.info.collar.shadow === 'none'
      && dark.info.shaft.bg === 'linear-gradient(rgb(154, 160, 189), rgb(93, 98, 133))' && dark.info.shaft.shadow === 'none',
      'Dark: barbell keeps its original colours and no outline (' + dark.info.sleeve.bg + ')');

    // 2) rest alert defaults
    const fresh = await restSettings(browser, {}, 'rest-alerts-defaults.png');
    check(fresh.chips.start === 'Chime:false,Vibration:true', 'new user: rest start is vibration only (' + fresh.chips.start + ')');
    check(fresh.chips.end === 'Chime:true,Vibration:true', 'new user: rest end is sound + vibration (' + fresh.chips.end + ')');
    await fresh.page.__ctx.close();

    const b = await behaviour(browser, {});
    check(b.start.taps === 1 && !b.start.chimes.includes('start'), 'new user: rest start vibrates once and plays no chime (' + JSON.stringify(b.start) + ')');
    check(b.start.vib.length === 1 && b.start.vib[0] === 80, 'new user: rest start uses navigator.vibrate (' + JSON.stringify(b.start.vib) + ')');
    check(b.end.buzz === 1 && b.end.beeps === 1 && b.end.chimes.includes('end'), 'new user: rest end vibrates and plays the chime (' + JSON.stringify({buzz: b.end.buzz, beeps: b.end.beeps, chimes: b.end.chimes}) + ')');

    // explicit choices are kept
    const off = await restSettings(browser, {settings: {startBuzz: false}, ls: {simplelift_alert: 'vib'}});
    check(off.chips.start === 'Chime:false,Vibration:false', 'start vibration turned off stays off (' + off.chips.start + ')');
    check(off.chips.end === 'Chime:false,Vibration:true', 'end saved as vibrate only stays vibrate only (' + off.chips.end + ')');
    await off.page.__ctx.close();
    const bo = await behaviour(browser, {settings: {startBuzz: false}, ls: {simplelift_alert: 'vib'}});
    check(bo.start.taps === 0 && bo.end.buzz === 1 && bo.end.beeps === 0, 'saved choices drive behaviour: no start buzz, end vibrates without sound (' + JSON.stringify({taps: bo.start.taps, buzz: bo.end.buzz, beeps: bo.end.beeps}) + ')');
    const so = await restSettings(browser, {ls: {simplelift_alert: 'snd', simplelift_chime_start: '1'}});
    check(so.chips.end === 'Chime:true,Vibration:false' && so.chips.start === 'Chime:true,Vibration:true', 'end saved as sound only stays sound only; start chime turned on stays on (' + so.chips.end + ' / ' + so.chips.start + ')');
    await so.page.__ctx.close();
    const offf = await restSettings(browser, {ls: {simplelift_alert: 'off'}});
    check(offf.chips.end === 'Chime:false,Vibration:false', 'end saved as off stays off (' + offf.chips.end + ')');
    await offf.page.__ctx.close();

    // toggling from the new defaults stores an explicit choice
    const t = await restSettings(browser, {});
    await t.page.evaluate(() => document.querySelector('#rtStart [data-act="startT"]').click()); await sleep(200);
    await t.page.evaluate(() => document.querySelector('#rtEnd [data-k="snd"]').click()); await sleep(200);
    const after = await t.page.evaluate(() => ({buzz: Store.db.settings.startBuzz, alert: localStorage.getItem('simplelift_alert'),
      start: [...document.querySelectorAll('#rtStart .chip')].map(x => x.getAttribute('aria-pressed')).join(','),
      end: [...document.querySelectorAll('#rtEnd .chip')].map(x => x.getAttribute('aria-pressed')).join(',')}));
    check(after.buzz === false && after.start === 'false,false', 'turning start vibration off from the default saves false (' + JSON.stringify(after) + ')');
    check(after.alert === 'vib' && after.end === 'false,true', 'turning end sound off saves vibrate only explicitly (' + JSON.stringify(after) + ')');
    await t.page.reload({waitUntil: 'networkidle2'});
    await sleep(500); await t.page.evaluate(() => document.querySelector('#tabs button[data-tab="settings"]').click());
    await t.page.waitForSelector('#setSec-workout');
    // Settings re-renders when the watch list arrives, which can detach the row mid-click.
    await t.page.evaluate(() => document.querySelector('#setSec-workout').click());
    await t.page.waitForSelector('#rtStart');
    const again = await t.page.evaluate(() => [...document.querySelectorAll('#rtStart .chip,#rtEnd .chip')].map(x => x.getAttribute('aria-pressed')).join(','));
    check(again === 'false,false,false,true', 'those choices survive a reload (' + again + ')');
    await t.page.__ctx.close();
  } finally { await browser.close(); server.close(); }
  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('all passed');
}
main().catch(e => { console.error(e); process.exit(1); });
