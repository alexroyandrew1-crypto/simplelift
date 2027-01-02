// v52: + Add exercise inside an active workout, with a "Save to plan" toggle that defaults to OFF.
// Run: node test/add-exercise-workout.mjs
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {chromePath} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const PLAN = {id: 'p1', name: 'PPL', created: 1, next: 0, days: [
  {id: 'd1', name: 'Push', rest: false, exercises: [{id: 'e1', name: 'Bench Press', sets: 3, repMin: 6, repMax: 8, weight: 155, rest: 120, note: ''}]},
  {id: 'd2', name: 'Rest', rest: true, exercises: []},
  {id: 'd3', name: 'Pull', rest: false, exercises: [{id: 'e2', name: 'Barbell Row', sets: 3, repMin: 6, repMax: 8, weight: 115, rest: 120, note: ''}]}]};

async function openApp(browser) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
  await page.setViewport({width: 412, height: 915, deviceScaleFactor: 1});
  page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
  await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
  await page.goto('http://127.0.0.1:' + server.address().port + '/?dev=1', {waitUntil: 'domcontentloaded'});
  await page.evaluate((plans) => {
    localStorage.clear();
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en');
    localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true}, plans, activePlanId: 'p1', history: [], active: null, updatedAt: 1}));
  }, [PLAN]);
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => document.querySelector('#view') && document.querySelector('#view').children.length > 0);
  await page.evaluate(async () => { await startWorkout(0); });
  await sleep(300);
  return page;
}
const dbState = page => page.evaluate(() => { const d = JSON.parse(localStorage.getItem('simplelift_v1')); return {
  active: d.active && d.active.exercises.map(e => ({name: e.name, sets: e.sets.length, reps: e.sets.map(s => s.r), w: e.sets.map(s => s.w), rest: e.rest, id: e.id})),
  plan: d.plans.find(p => p.id === 'p1').days[0].exercises.map(e => ({name: e.name, sets: e.sets, repMin: e.repMin, repMax: e.repMax, id: e.id})),
  pull: d.plans.find(p => p.id === 'p1').days[2].exercises.map(e => e.name) }; });
const click = (page, sel) => page.evaluate(s => { const b = document.querySelector(s); if (!b) return false; b.click(); return true; }, sel);
async function addVia(page, name, saveOn) {
  check(await click(page, '[data-act="sessAddEx"]'), 'open + Add exercise');
  await page.waitForSelector('.sheet-bg #sxName');
  const st = await page.evaluate(() => { const b = document.querySelector('.sheet-bg [data-act="sxSaveT"]'); return b ? {pressed: b.getAttribute('aria-pressed'), on: b.classList.contains('on'), txt: b.textContent, label: document.querySelector('#sxSaveL').textContent, hint: document.querySelector('#sxSaveRow .mut').textContent} : null; });
  if (saveOn) { await click(page, '.sheet-bg [data-act="sxSaveT"]'); await sleep(100); }
  await page.type('.sheet-bg #sxName', name);
  await sleep(100);
  await click(page, '.sheet-bg [data-sv="0"]');
  await sleep(500);
  return st;
}

async function main() {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-addex-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  try {
    let page = await openApp(browser);
    const ui = await page.evaluate(() => {
      const b = document.querySelector('[data-act="sessAddEx"]'), f = document.querySelector('.sessfoot');
      return {route: route.v, text: b && b.textContent.trim(), before: !!(b && f && (b.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING)), cardio: !!document.querySelector('.sess-cardio [data-act="cardioOpen"]')};
    });
    check(ui.route === 'session', 'active workout is open');
    check(ui.text === '+ Add exercise', '+ Add exercise button appears in the active workout (' + ui.text + ')');
    check(ui.before, '+ Add exercise sits right above the ... / Finish workout bar');
    check(ui.cardio, '+ Add cardio is still there');

    // Save to plan OFF (default)
    let st = await addVia(page, 'Dumbbell Fly', false);
    check(st && st.pressed === 'false' && !st.on && st.txt === 'Off', 'sheet shows Save to plan defaulting to OFF (' + JSON.stringify(st) + ')');
    check(st && st.label === 'Save to plan' && /future sessions/.test(st.hint), 'toggle label and subtitle');
    let s = await dbState(page);
    check(s.active.length === 2 && s.active[1].name === 'Dumbbell Fly', 'OFF: exercise added to the active workout (' + s.active.map(e => e.name).join(', ') + ')');
    check(s.active[1].sets === 3 && s.active[1].reps.every(r => +r === 8) && s.active[1].w.every(w => w === '' || w == null), 'new exercise: 3 sets, 8 reps, empty weights');
    check(s.active[1].rest > 0, 'new exercise has a rest time (' + s.active[1].rest + ')');
    check(s.plan.length === 1 && s.plan[0].name === 'Bench Press', 'OFF: saved plan day untouched (' + s.plan.map(e => e.name).join(', ') + ')');
    const shown = await page.evaluate(() => [...document.querySelectorAll('.ex-card h3')].map(h => h.textContent));
    check(shown.includes('Dumbbell Fly'), 'new exercise card is rendered (' + shown.join(', ') + ')');
    check(!(await page.$('.sheet-bg')), 'sheet closed after adding');

    // reopen: toggle resets to OFF
    await click(page, '[data-act="sessAddEx"]');
    await page.waitForSelector('.sheet-bg #sxName');
    await click(page, '.sheet-bg [data-act="sxSaveT"]'); await sleep(80);
    const onNow = await page.evaluate(() => document.querySelector('.sheet-bg [data-act="sxSaveT"]').getAttribute('aria-pressed'));
    // flash check: toggling must not replace the sheet or the view
    const same = await page.evaluate(() => { window.__sh = document.querySelector('.sheet-bg'); window.__v = document.querySelector('#view').firstElementChild; return true; });
    await click(page, '.sheet-bg [data-act="sxSaveT"]'); await sleep(80);
    await click(page, '.sheet-bg [data-act="sxSaveT"]'); await sleep(80);
    const kept = await page.evaluate(() => window.__sh === document.querySelector('.sheet-bg') && window.__v === document.querySelector('#view').firstElementChild);
    check(onNow === 'true', 'toggle switches ON when tapped');
    check(same && kept, 'toggling Save to plan does not redraw the sheet or the page');
    await click(page, '.sheet-bg [data-sv="1"]'); await sleep(200);
    await click(page, '[data-act="sessAddEx"]');
    await page.waitForSelector('.sheet-bg #sxName');
    const reset = await page.evaluate(() => document.querySelector('.sheet-bg [data-act="sxSaveT"]').getAttribute('aria-pressed'));
    check(reset === 'false', 'Save to plan is OFF again the next time the sheet opens');
    // empty name is refused
    await click(page, '.sheet-bg [data-sv="0"]'); await sleep(150);
    const err = await page.evaluate(() => { const e = document.querySelector('.sheet-bg .sheet-err'); return e ? e.textContent : null; });
    check(!!err && !!(await page.$('.sheet-bg')), 'empty name shows an error and keeps the sheet open (' + err + ')');
    await page.type('.sheet-bg #sxName', 'Cable Crossover');
    await click(page, '.sheet-bg [data-act="sxSaveT"]'); await sleep(80);
    await click(page, '.sheet-bg [data-sv="0"]'); await sleep(500);
    s = await dbState(page);
    check(s.active.map(e => e.name).join('|') === 'Bench Press|Dumbbell Fly|Cable Crossover', 'ON: exercise added to the active workout (' + s.active.map(e => e.name).join(', ') + ')');
    check(s.plan.map(e => e.name).join('|') === 'Bench Press|Cable Crossover', 'ON: exercise also added to the saved plan day (' + s.plan.map(e => e.name).join(', ') + ')');
    check(s.plan[1] && s.plan[1].sets === 3 && s.plan[1].repMin === 8 && s.plan[1].repMax === 10, 'saved plan exercise: 3 sets, 8-10 reps');
    check(s.pull.join('|') === 'Barbell Row', 'other plan days untouched');

    // survives reload
    await page.reload({waitUntil: 'domcontentloaded'}); await sleep(600);
    s = await dbState(page);
    check(s.active.length === 3 && s.plan.length === 2, 'changes persist after reload');

    // custom exercise name
    if (await page.evaluate(() => route.v !== 'session')) { await page.evaluate(() => go('session')); await sleep(300); }
    await addVia(page, 'My Custom Move', false);
    s = await dbState(page);
    check(s.active.some(e => e.name === 'My Custom Move') && s.plan.length === 2, 'custom exercise name added to the workout only');

    // suggestion pick
    await click(page, '[data-act="sessAddEx"]'); await page.waitForSelector('.sheet-bg #sxName');
    await page.type('.sheet-bg #sxName', 'lateral'); await sleep(150);
    const sug = await page.evaluate(() => { const x = document.querySelector('#sxAc [data-sxpick]'); if (x) x.click(); return x && document.querySelector('#sxName').value; });
    check(!!sug, 'library suggestions appear while typing (' + sug + ')');
    await click(page, '.sheet-bg [data-sv="0"]'); await sleep(500);
    s = await dbState(page);
    check(!!sug && s.active[s.active.length - 1].name === sug, 'picked suggestion is added');

    // not tied to a saved plan day: toggle hidden, adding still works
    await page.evaluate(() => { db().active.planId = 'gone'; Store.save(); render(); }); await sleep(200);
    await click(page, '[data-act="sessAddEx"]'); await page.waitForSelector('.sheet-bg #sxName');
    check(!(await page.$('.sheet-bg [data-act="sxSaveT"]')), 'Save to plan hidden when the workout is not tied to a saved plan day');
    await page.type('.sheet-bg #sxName', 'Plank'); await click(page, '.sheet-bg [data-sv="0"]'); await sleep(400);
    s = await dbState(page);
    check(s.active.some(e => e.name === 'Plank') && s.plan.length === 2, 'untied workout: added to the workout, plans untouched');

    // translations present in all 16 languages
    const langs = ['en','es','fr','de','pt','it','nl','ru','tr','pl','zh','ja','ko','ar','hi','id'];
    const missing = [];
    for (const l of langs) {
      if (l !== 'en') await page.addScriptTag({path: path.join(ROOT, 'lang-' + l + '.js')}).catch(() => {});
    }
    const tr = await page.evaluate(ls => ls.filter(l => { const d = I18N.dict(l); return !d || !['sx.savePlan','sx.savePlanHint','sx.needName','sx.added','sx.addedPlan'].every(k => d[k]); }), langs);
    check(tr.length === 0, 'new strings exist in all 16 languages' + (tr.length ? ' (missing: ' + tr.join(',') + ')' : ''));
    await page.close();
  } finally { await browser.close(); server.close(); }
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
