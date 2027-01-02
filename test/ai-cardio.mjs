// v48/v50: AI wizard (10 questions + review), the free rule builder with splits / weekdays, the manual builder
// (split template, weekdays/rotate, rep style, alternates), the cardio logger (the + Add cardio button on every Today day,
// rest or workout), cardio history, the gold streak day, and old plans/data (incl. old cardio days) still loading.
// v50: plans have lifting days and rest days only; there are no scheduled cardio days.
// Run: npm install --no-save puppeteer-core@23.11.1 && node test/ai-cardio.mjs   (screenshots go to ARTIFACTS_DIR/ai-cardio)
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {artifactDir, chromePath} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ART = artifactDir('ai-cardio');
const PORT = 8786;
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

// an old-format plan (no schedule): two lifting days and two rest days
const PLAN = {id: 'p1', name: 'PPL', created: 1, next: 0, days: [
  {id: 'd1', name: 'Push', rest: false, exercises: [{id: 'e1', name: 'Bench Press', sets: 3, repMin: 6, repMax: 8, weight: 155, rest: 120, note: ''}]},
  {id: 'd2', name: 'Rest', rest: true, exercises: []},
  {id: 'd3', name: 'Pull', rest: false, exercises: [{id: 'e2', name: 'Barbell Row', sets: 3, repMin: 6, repMax: 8, weight: 115, rest: 120, note: ''}]},
  {id: 'd4', name: 'Rest', rest: true, exercises: []}]};

async function openApp(browser, {plans = [PLAN], hist = [], active = 'p1'} = {}) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
  await page.setViewport({width: 412, height: 915, deviceScaleFactor: 1});
  page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
  await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
  await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
  await page.evaluate((plans, hist, active) => {
    localStorage.clear();
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en');
    localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true}, plans, activePlanId: active, history: hist, active: null, updatedAt: 1}));
  }, plans, hist, active);
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => document.querySelector('#view') && document.querySelector('#view').children.length > 0);
  return page;
}
const clickAct = (page, act, extra = '') => page.evaluate((s) => { const b = document.querySelector(s); if (!b) return false; b.click(); return true; }, `[data-act="${act}"]${extra}`);

async function main() {
  fs.mkdirSync(ART, {recursive: true});
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-aicd-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  try {
    // ---------- rulePlan: splits, cardio days, weekdays, rotation, equipment, rep style, alternates ----------
    let page = await openApp(browser);
    let r = await page.evaluate(() => {
      const names = p => p.days.map(d => d.name);
      const ppl = rulePlan({goal: 'muscle', experience: 'intermediate', split: 'ppl', days: 5, cardioDays: 2, cardioType: 'steady', cardioMin: 20, minutes: 45, equipment: ['barbell', 'dumbbells'], focus: [], injuries: ''});
      const lifts = ppl.days.filter(d => !d.rest), cardio = ppl.days.filter(d => d.cardio || d.cardioType || d.cardioMin);
      const eqOK = lifts.every(d => d.exercises.every(e => { const L = libFind(e.name); return !L || ['barbell', 'dumbbell', 'bodyweight'].includes(L.equip); }));
      const wd = rulePlan({split: 'upper', days: 4, weekdays: [0, 1, 3, 4], equipment: 'full'});
      const rot = rulePlan({split: 'arnold', days: 3, cardioDays: 2, schedule: 'rotate', equipment: ['full']});
      const bro = rulePlan({split: 'bro', days: 5, equipment: ['full']});
      const capped = rulePlan({split: 'full', days: 6, cardioDays: 4});
      const strength = rulePlan({goal: 'muscle', intensity: 'strength', split: 'full', days: 3});
      const endur = rulePlan({goal: 'strength', intensity: 'endurance', split: 'full', days: 3});
      const alts = rulePlan({split: 'ppl', days: 3, alternates: 'yes', equipment: ['full']});
      const legacy = rulePlan({goal: 'muscle', experience: 'intermediate', days: 3, minutes: 45, equipment: 'full', focus: [], injuries: ''});
      const legacyMach = rulePlan({days: 3, equipment: 'machines'});
      return {
        pplLen: ppl.days.length, lifts: lifts.length, cardio: cardio.length, rests: ppl.days.filter(d => d.rest).length,
        pplNames: names(ppl), eqOK, sched: ppl.schedule, note: ppl.notes,
        wdPattern: wd.days.map(d => d.rest ? 'R' : d.cardio ? 'C' : 'W').join(''),
        rotNames: names(rot), rotSched: rot.schedule,
        broNames: lifts.length && bro.days.filter(d => !d.rest).map(d => d.name.split(' · ')[1]),
        capped: capped.days.filter(d => d.cardio).length,
        sReps: strength.days.find(d => !d.rest).exercises[0], eReps: endur.days.find(d => !d.rest).exercises.slice(-1)[0],
        altN: alts.days.filter(d => !d.rest).flatMap(d => d.exercises).filter(e => / or /.test(e.name)).length, altTot: alts.days.filter(d => !d.rest).flatMap(d => d.exercises).length,
        legacyNames: names(legacy), legacyMach: legacyMach.days.filter(d => !d.rest).every(d => d.exercises.every(e => { const L = libFind(e.name); return !L || ['machine', 'cable', 'bodyweight'].includes(L.equip); })),
        streakAllow: pgPlanKind(ppl).allow
      };
    });
    check(r.pplLen === 7 && r.lifts === 5 && r.rests === 2 && r.cardio === 0 && r.sched === 'week', 'PPL 5 days: a 7-day week with 5 lifting days and 2 rest days; old cardio answers are ignored (no cardio days)');
    check(r.pplNames.join('|') === 'Mon · Push A|Tue · Pull A|Wed · Legs A|Thu · Rest|Fri · Push B|Sat · Pull B|Sun · Rest', 'rest days stay rest days (' + r.pplNames.join(', ') + ')');
    check(r.eqOK, 'multi-pick equipment: barbell + dumbbells uses only barbell, dumbbell and bodyweight exercises');
    check(!/cardio/i.test(r.note || ''), 'plan notes do not mention cardio days');
    check(r.wdPattern === 'WWRWWRR', 'weekdays Mon, Tue, Thu, Fri get the lifts, the other days are rest (' + r.wdPattern + ')');
    check(r.rotSched === 'rotate' && r.rotNames.join('|') === 'Chest & Back|Shoulders & Arms|Legs|Rest', 'rotation: Arnold split, one rest day, no weekday names (' + r.rotNames.join(', ') + ')');
    check(JSON.stringify(r.broNames) === JSON.stringify(['Chest', 'Back', 'Shoulders', 'Legs', 'Arms']), 'bro split: one muscle group per day (' + r.broNames + ')');
    check(r.capped === 0, 'cardio answers (old clients / old saved wizard flows) never create a cardio day');
    check(r.sReps.repMin <= 6 && r.eReps.repMax >= 15, 'rep style overrides the goal (strength ' + r.sReps.repMin + '–' + r.sReps.repMax + ', endurance ' + r.eReps.repMin + '–' + r.eReps.repMax + ')');
    check(r.altN >= r.altTot - 2 && r.altN > 0, 'alternates: exercises come as "A or B" (' + r.altN + '/' + r.altTot + ')');
    check(r.legacyNames.join('|') === 'Mon · Push|Tue · Rest|Wed · Pull|Thu · Rest|Fri · Legs|Sat · Rest|Sun · Rest' && r.legacyMach, 'old answers (no split, equipment as a string) build the same plan as before');
    check(r.streakAllow === 2, 'the streak allowance of a 5-lift week is its 2 rest days (2)');

    // Movement pattern: a pull day must not get a press (the bug: Pull A had Barbell Overhead Press because
    // the pull template used the 'shoulders' slot, which prefers compounds). Vice versa for push days.
    r = await page.evaluate(() => {
      const dayKind = name => {
        const n = String(name || '').replace(/^[^·]*·\s*/, '').replace(/\s+[A-Z]$/, '').trim();
        if (/chest\s*&\s*back|upper|full body|recovery|shoulders\s*&\s*arms/i.test(n)) return 'mixed';
        if (/^push/i.test(n) || /^chest$/i.test(n)) return 'push';
        if (/^pull/i.test(n) || /^back$/i.test(n)) return 'pull';
        if (/^legs$/i.test(n) || /^lower$/i.test(n)) return 'legs';
        if (/^shoulders$/i.test(n)) return 'shoulders';
        if (/^arms$/i.test(n)) return 'arms';
        return 'other';
      };
      const parts = n => String(n || '').split(/\s+or\s+/i).map(x => x.trim()).filter(Boolean);
      const bad = [], sample = [];
      const splits = ['ppl', 'upper', 'bro', 'arnold', 'auto', 'full'];
      for (const split of splits) for (const days of [3, 4, 5, 6, 7]) {
        const p = rulePlan({split, days, minutes: 60, equipment: 'full', experience: 'intermediate', alternates: 'yes', focus: [], injuries: ''});
        for (const d of p.days) {
          if (d.rest || d.cardio) continue;
          const kind = dayKind(d.name);
          const names = d.exercises.flatMap(e => parts(e.name));
          if (kind === 'pull' && /Overhead Press|Shoulder Press|Bench Press|Chest Press|Pike Push/i.test(names.join(' | '))) {
            bad.push(d.name + ': ' + names.join(', '));
          }
          for (const n of names) {
            const move = exMove(n);
            if (kind === 'pull' && move === 'push') bad.push(split + '/' + days + ' ' + d.name + ' has push ' + n);
            if (kind === 'push' && move === 'pull') bad.push(split + '/' + days + ' ' + d.name + ' has pull ' + n);
            // bro shoulder day may have rear delts, not rows or pulldowns
            if (kind === 'shoulders' && move === 'pull' && !REAR_DELT.test(n)) bad.push(split + '/' + days + ' ' + d.name + ' has pull ' + n);
          }
          if (split === 'ppl' && days === 5 && /Pull A/.test(d.name)) sample.push(d.name + ': ' + names.join(', '));
        }
      }
      return {bad, sample, pullMove: exMove('Barbell Overhead Press'), rearMove: exMove('Face Pull')};
    });
    check(r.pullMove === 'push' && r.rearMove === 'pull', 'exMove: overhead press is push, face pull is pull');
    check(!r.bad.length, 'no pressing movement on a pull day and no pulling movement on a push day' + (r.bad.length ? ' (' + r.bad.slice(0, 8).join(' | ') + ')' : ''));
    check(r.sample.length && !/Overhead Press|Shoulder Press|Bench Press/.test(r.sample[0]), 'PPL Pull A has no press (' + r.sample[0] + ')');


    // ---------- AI wizard: 10 questions + review, split, days + weekdays, multi equipment (no cardio questions) ----------
    r = await page.evaluate(() => { ACT.ai(); return {steps: AI_STEPS.length, keys: AI_STEPS.map(s => s.key).join(','), head: document.querySelector('.wiz-step').textContent}; });
    check(r.steps === 7 && r.keys === 'goal,experience,split,days,minutes,equipment,extras' && r.head === 'Step 1 of 8', 'wizard: 6 questions + one optional screen + review (' + r.keys + ')');
    // v50: tapping an option only selects it (green, same step); single-select replaces; only Next advances
    await clickAct(page, 'aiPick', '[data-v="strength"]'); await clickAct(page, 'aiPick', '[data-v="muscle"]');
    r = await page.evaluate(() => ({step: ai.step, on: [...document.querySelectorAll('#view [data-act="aiPick"].on')].map(b => b.dataset.v), bg: getComputedStyle(document.querySelector('#view [data-act="aiPick"].on')).backgroundImage}));
    check(r.step === 0 && r.on.join() === 'muscle' && /gradient/.test(r.bg), 'goal: a tap selects (green) and stays on the step; the next tap replaces it');
    await clickAct(page, 'aiNext'); await clickAct(page, 'aiPick', '[data-v="intermediate"]');
    check(await page.evaluate(() => ai.step === 1), 'experience: a tap does not advance');
    await clickAct(page, 'aiNext');
    r = await page.evaluate(() => ({h: document.querySelector('#view h2').textContent, chips: document.querySelectorAll('.alttitle.optwrap .chip').length, mix: !!document.querySelector('.mixcard'), cardio: /cardio/i.test(document.querySelector('#view').textContent)}));
    check(r.h === 'What kind of split do you like?' && r.chips === 6 && !r.mix && !r.cardio, 'split step: 6 split chips and no cardio questions');
    await clickAct(page, 'aiPick', '[data-v="ppl"]');
    r = await page.evaluate(() => ({step: ai.step, a: ai.a}));
    check(r.step === 2 && r.a.split === 'ppl' && !('cardioDays' in r.a), 'picking a split stays on the step');
    await page.screenshot({path: path.join(ART, 'wizard-split.png')});
    await clickAct(page, 'aiNext');
    await clickAct(page, 'aiPick', '[data-v="4"]');
    check(await page.evaluate(() => !/Cardio/i.test(document.querySelector('#view').textContent)), 'days step: no cardio hint');
    for (const d of [0, 1, 3]) await clickAct(page, 'aiSet', `[data-k="weekday"][data-v="${d}"]`);
    await clickAct(page, 'aiNext');
    r = await page.evaluate(() => ({step: ai.step, toast: document.querySelector('#toast').textContent}));
    check(r.step === 3 && /Pick 4 weekdays/.test(r.toast), 'days step: 3 of 4 weekdays picked blocks Next with a hint');
    await clickAct(page, 'aiSet', '[data-k="weekday"][data-v="4"]'); await clickAct(page, 'aiNext');
    await clickAct(page, 'aiPick', '[data-v="45"]'); await clickAct(page, 'aiPick', '[data-v="60"]');
    r = await page.evaluate(() => ({step: ai.step, on: [...document.querySelectorAll('#view [data-act="aiPick"].on')].map(b => b.dataset.v)}));
    check(r.step === 4 && r.on.join() === '60', 'session length: a tap selects only (60 replaces 45), no jump');
    await page.screenshot({path: path.join(ART, 'wizard-minutes-selected.png')});
    await clickAct(page, 'aiNext');
    r = await page.evaluate(() => ({h: document.querySelector('#view h2').textContent, chips: [...document.querySelectorAll('.alttitle.optwrap .chip')].map(b => b.textContent)}));
    check(r.h === 'What equipment do you have?' && r.chips.join(',') === 'Full gym,Barbell,Dumbbells,Machines & cables,Bodyweight', 'equipment step: multi-pick chips including Barbell');
    await clickAct(page, 'aiNext');
    check(await page.evaluate(() => ai.step === 5), 'equipment needs at least one pick');
    for (const v of ['barbell', 'dumbbells', 'bodyweight']) await clickAct(page, 'aiPick', `[data-v="${v}"]`);
    r = await page.evaluate(() => ai.a.equipment.join(','));
    check(r === 'barbell,dumbbells,bodyweight', 'equipment: several kits at once (' + r + ')');
    await page.screenshot({path: path.join(ART, 'wizard-equipment.png')});
    await clickAct(page, 'aiPick', '[data-v="full"]');
    check(await page.evaluate(() => ai.a.equipment.join(',')) === 'full', 'Full gym replaces the single kits');
    await clickAct(page, 'aiPick', '[data-v="full"]');
    for (const v of ['barbell', 'dumbbells', 'bodyweight']) await clickAct(page, 'aiPick', `[data-v="${v}"]`);
    await clickAct(page, 'aiNext');
    r = await page.evaluate(() => document.querySelector('.wiz-step').parentElement.textContent);
    check(/Optional/.test(r), 'focus is marked Optional');
    r = await page.evaluate(() => ({step: ai.step, groups: [...document.querySelectorAll('.wizextra h3')].map(h => h.textContent), inj: !!document.querySelector('#aiText'), head: document.querySelector('.wiz-step').textContent}));
    check(r.step === 6 && r.groups.length === 4 && r.inj && r.head === 'Step 7 of 8', 'the four optional questions share one screen (' + r.groups.join(' | ') + ')');
    await page.screenshot({path: path.join(ART, 'wizard-optional-one-screen.png'), fullPage: true});
    await clickAct(page, 'aiNext'); // optional screen skipped
    check(await page.evaluate(() => ai.step === 7 && ai.a.intensity == null), 'the optional screen can be skipped');
    await clickAct(page, 'aiPrev');
    await clickAct(page, 'aiPick', '[data-k="focus"][data-v="chest"]');
    await page.evaluate(() => { const tx = document.querySelector('#aiText'); tx.value = 'sore left knee'; tx.dispatchEvent(new Event('input', {bubbles: true})); });
    await clickAct(page, 'aiPick', '[data-k="alternates"][data-v="yes"]');
    check(await page.evaluate(() => ai.step === 6 && ai.a.alternates === 'yes' && ai.a.focus.join() === 'chest' && ai.a.injuries === 'sore left knee'), 'optional screen: taps select only, and the injuries text is kept');
    await clickAct(page, 'aiNext');
    r = await page.evaluate(() => ({step: ai.step, rows: [...document.querySelectorAll('.recap-list li')].map(li => li.querySelector('span').textContent + '=' + li.querySelector('b').textContent)}));
    check(r.step === 7 && r.rows.includes('Split=Push / Pull / Legs') && r.rows.includes('Schedule=4 lift days · Mon, Tue, Thu, Fri') && r.rows.includes('Equipment=Barbell, Dumbbells, Bodyweight') && !r.rows.some(x => /^Cardio/.test(x)) && r.rows.includes('Alternates=Include A or B swaps'), 'review recap lists every answer (' + r.rows.join(' | ') + ')');
    r = await page.evaluate(() => { const x = aiAnswers(ai.a); return x; });
    check(r.split === 'ppl' && !('cardioDays' in r) && !('cardioType' in r) && r.schedule === 'week' && r.weekdays.join() === '0,1,3,4' && r.equipment.join() === 'barbell,dumbbells,bodyweight' && r.alternates === true && r.intensity === 'auto', 'the AI request carries split, schedule, weekdays, equipment list, rep style and alternates');
    await clickAct(page, 'aiQuick');
    r = await page.evaluate(() => ({v: route.v, pat: draft.days.map(d => d.rest ? 'R' : d.cardio ? 'C' : 'W').join(''), alts: draft.days.flatMap(d => d.exercises).some(e => / or /.test(e.name)), sched: draft.schedule}));
    check(r.v === 'editor' && r.pat === 'WWRWWRR' && r.pat[0] === 'W' && r.pat[1] === 'W' && r.pat[3] === 'W' && r.pat[4] === 'W' && r.alts && r.sched === 'week', 'Quick build honors the answers (' + r.pat + ')');
    // an old saved wizard flow (equipment as a string) still loads
    r = await page.evaluate(() => { ai = {step: 5, a: {goal: 'muscle', equipment: 'machines', injuries: '', focus: []}}; route = {v: 'ai', p: {}}; render(); return [...document.querySelectorAll('.alttitle.optwrap .chip.on')].map(b => b.textContent).join(','); });
    check(r === 'Machines & cables', 'an old in-progress wizard with a single equipment string shows it picked');
    await page.close();

    // ---------- manual builder: split template, weekdays/rotate, rep style, alternates (no cardio days) ----------
    page = await openApp(browser);
    await page.evaluate(() => { ACT.newPlan(); });
    r = await page.evaluate(() => ({tpl: !!document.querySelector('#tplCard[open]'), add: !document.querySelector('[data-act="addCardio"],[data-k="cardio"]'), seg: document.querySelectorAll('[data-act="planSched"],[data-act="padWeek"]').length}));
    check(r.tpl && r.add && r.seg === 0, 'Build your own: "Start from a split" card is open, no cardio day button or cardio chips, no Weekdays / Rotate toggle');
    await clickAct(page, 'tplSet', '[data-k="split"][data-v="upper"]'); await clickAct(page, 'tplSet', '[data-k="days"][data-v="4"]');
   
    await clickAct(page, 'tplFill');
    r = await page.evaluate(() => ({n: draft.days.length, pat: draft.days.map(d => d.rest ? 'R' : d.cardio ? 'C' : 'W').join(''), name: draft.name, tags: document.querySelectorAll('.dayrow .tag.cardio').length, sched: draft.schedule}));
    check(r.n === 7 && r.pat.split('W').length - 1 === 4 && r.pat.split('R').length - 1 === 3 && r.tags === 0 && r.sched === 'week' && /Upper \/ Lower/.test(r.name), 'Fill days: Upper/Lower 4 days + 3 rest days, no cardio days (' + r.pat + ', ' + r.name + ')');
    await clickAct(page, 'repAll', '[data-v="strength"]');
    r = await page.evaluate(() => draft.days.filter(d => !d.rest).flatMap(d => d.exercises).filter(e => !/plank/i.test(e.name)).every(e => e.repMin === 4 && e.repMax === 6));
    check(r, 'rep style for every exercise: Strength sets 4–6 reps');
    await clickAct(page, 'addRest');
    r = await page.evaluate(() => { const d = draft.days[draft.days.length - 1]; return {cardio: !!d.cardio, rest: d.rest, n: draft.days.length}; });
    check(!r.cardio && r.rest === true && r.n === 8, '+ Rest day adds a rest day');
    check(await page.evaluate(() => !document.querySelector('[data-act="planSched"],[data-act="padWeek"]')), 'the builder has no Weekdays / Rotate toggle or Fill the week button');
    // day editor: first lifting day, cardio toggle and alternates
    await page.evaluate(() => ACT.openDay({dataset: {i: 0}}));
    await page.waitForSelector('#exalt0');
    await page.click('#exalt0', {clickCount: 3}); await page.type('#exalt0', 'Dumbbell Bench Press');
    r = await page.evaluate(() => draft.days[0].exercises[0].name);
    check(/ or Dumbbell Bench Press$/.test(r), 'Alternate field saves the exercise as "A or B" (' + r + ')');
    await page.click('#exn0', {clickCount: 3}); await page.type('#exn0', 'Incline Bench Press');
    r = await page.evaluate(() => draft.days[0].exercises[0].name);
    check(r === 'Incline Bench Press or Dumbbell Bench Press', 'editing the main name keeps the alternate (' + r + ')');
    check(await page.evaluate(() => !document.querySelector('[data-act="toggleCardio"]') && !/Cardio day/i.test(document.querySelector('#view').textContent)), 'the day editor has no cardio switch');
    await clickAct(page, 'back');
    await page.screenshot({path: path.join(ART, 'builder.png'), fullPage: true});
    await clickAct(page, 'savePlan');
    r = await page.evaluate(() => { const p = Store.activePlan(); return {c: p.days.filter(d => 'cardio' in d || 'cardioMin' in d).length, tmp: '_tpl' in p, sched: p.schedule, rest: p.days.filter(d => d.rest).length}; });
    check(r.c === 0 && !r.tmp && r.sched === 'rotate' && r.rest === 4, 'saved 8-day plan has no cardio fields, gets the automatic rotate schedule, and drops builder-only fields');
    // ---------- Edit plan: no "Start from a split", no Weekdays / Rotate; saving sets the schedule from the day count ----------
    r = await page.evaluate(() => { const p = Store.activePlan(); p.schedule = 'week'; Store.upsertPlan(p); ACT.edit({dataset: {id: p.id}});
      return {v: route.v, title: document.querySelector('#title').textContent, tpl: !!document.querySelector('#tplCard'), split: /Start from a split/.test(document.querySelector('#view').textContent), seg: document.querySelectorAll('[data-act="planSched"],[data-act="padWeek"]').length, n: draft.days.length}; });
    check(r.v === 'editor' && !r.tpl && !r.split && r.seg === 0 && r.n === 8, 'Edit plan: no "Start from a split" section and no Weekdays / Rotate toggle (' + r.title + ')');
    await clickAct(page, 'savePlan');
    r = await page.evaluate(() => Store.activePlan().schedule);
    check(r === 'rotate', 'Edit plan save: an 8-day plan is saved as rotate (' + r + ')');
    await page.evaluate(() => { const p = Store.activePlan(); p.days = p.days.slice(0, 7); p.schedule = 'rotate'; Store.upsertPlan(p); ACT.edit({dataset: {id: p.id}}); });
    await clickAct(page, 'savePlan');
    r = await page.evaluate(() => Store.activePlan().schedule);
    check(r === 'week', 'Edit plan save: a 7-day plan is saved as weekdays (' + r + ')');
    await page.close();

    // ---------- Today: + Add cardio on every day (rest or workout), logger sheet, streak, history ----------
    page = await openApp(browser);
    r = await page.evaluate(() => ({chip: !!document.querySelector('.daytabs .add-cardio'), btn: document.querySelector('#todayCardio .add-cardio-btn') && document.querySelector('#todayCardio .add-cardio-btn').textContent, start: !!document.querySelector('[data-act="start"]')}));
    check(!r.chip && r.btn === '+ Add cardio' && r.start, 'Today (workout day): "+ Add cardio" button in a separate Cardio card, no cardio chip in the day picker');
    r = await page.evaluate(() => { const card = document.querySelector('.daycard'), start = card.querySelector('[data-act="start"]'), list = card.querySelector('.exlist'), cd = document.querySelector('#todayCardio .add-cardio-btn');
      const before = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      return {startBeforeList: before(start, list), listBeforeCardio: before(list, cd), startTop: start.getBoundingClientRect().top, listTop: list.getBoundingClientRect().top, cdTop: cd.getBoundingClientRect().top}; });
    check(r.startBeforeList && r.startTop < r.listTop, 'Today (workout day): Start workout is above the exercise list (' + JSON.stringify(r) + ')');
    check(r.listBeforeCardio && r.cdTop > r.listTop, 'Today (workout day): + Add cardio stays below the exercise list');
    await page.screenshot({path: path.join(ART, 'today-workout-day.png')});
    await clickAct(page, 'selDay', '[data-i="1"]');
    r = await page.evaluate(() => ({rest: !!document.querySelector('.restbox'), btn: !document.querySelector('.daycard .add-cardio-btn') && document.querySelectorAll('#todayCardio .add-cardio-btn').length === 1 && document.querySelectorAll('#view .add-cardio-btn').length === 1}));
    check(r.rest && r.btn, 'Today (rest day): the same "+ Add cardio" button');
    await page.screenshot({path: path.join(ART, 'today-rest-day.png')});
    await clickAct(page, 'cardioOpen');
    await page.waitForSelector('.sheet.cardio-sheet #cardioLog');
    // stopwatch: start, fake 75 s elapsed, stop
    await clickAct(page, 'cardioGo');
    r = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('simplelift_cardio_sw')); s.t0 -= 75e3; localStorage.setItem('simplelift_cardio_sw', JSON.stringify(s)); return document.querySelector('[data-act="cardioGo"]').textContent; });
    check(r === 'Stop', 'Start turns into Stop');
    await sleep(1200);
    r = await page.evaluate(() => ({clock: document.querySelector('#cdClock').textContent, min: document.querySelector('#cdMin').value}));
    check(/^1:1\d$/.test(r.clock) && r.min === '1', 'the stopwatch runs and fills minutes:seconds (' + r.clock + ')');
    await clickAct(page, 'cardioGo');
    await clickAct(page, 'cardioType', '[data-v="run"]');
    await page.type('#cdNotes', 'easy 2k');
    await clickAct(page, 'cardioType', '[data-v="bike"]');
    r = await page.evaluate(() => ({notes: document.querySelector('#cdNotes').value, on: [...document.querySelectorAll('[data-act="cardioType"].on')].map(b => b.dataset.v)}));
    check(r.notes === 'easy 2k' && r.on.join() === 'bike', 'type chips toggle without losing the typed note');
    await page.screenshot({path: path.join(ART, 'cardio-logger.png')});
    await page.evaluate(() => [...document.querySelectorAll('.sheet [data-sv]')].find(b => /Save cardio/.test(b.textContent)).click());
    await sleep(250);
    r = await page.evaluate(() => { const w = db().history.find(h => h.kind === 'cardio'); return w && {day: w.dayName, sec: w.cardio.sec, type: w.cardio.type, notes: w.cardio.notes, ex: w.exercises.length, plan: w.planId, sw: localStorage.getItem('simplelift_cardio_sw')}; });
    check(r && r.day === 'Cardio' && r.sec >= 75 && r.sec < 80 && r.type === 'bike' && r.notes === 'easy 2k' && r.ex === 0 && r.plan === 'p1', 'saved as a history entry on a rest day: kind cardio, duration, type, notes (' + JSON.stringify(r) + ')');
    check(r && JSON.parse(r.sw).t0 === 0 && JSON.parse(r.sw).acc === 0, 'the stopwatch resets after saving');
    // manual time on a workout day
    await clickAct(page, 'selDay', '[data-i="0"]');
    await clickAct(page, 'cardioOpen');
    await page.waitForSelector('.sheet.cardio-sheet #cardioLog');
    check(await page.evaluate(() => /Logged today/.test(document.querySelector('.sheet #cardioLog').textContent)), 'the logger lists what was logged today');
    await page.type('#cdMin', '25'); await page.type('#cdSec', '30');
    await page.evaluate(() => [...document.querySelectorAll('.sheet [data-sv]')].find(b => /Save cardio/.test(b.textContent)).click());
    await sleep(200);
    r = await page.evaluate(() => ({n: db().history.filter(h => h.kind === 'cardio').length, last: db().history.filter(h => h.kind === 'cardio').slice(-1)[0], sheet: !!document.querySelector('.sheet-bg')}));
    check(r.n === 2 && r.last.cardio.sec === 1530 && r.last.dayName === 'Cardio' && !r.sheet, '+ Add cardio on a workout day: manual 25:30 saved');
    // streak: a workout today + cardio today = gold; cardio-only day = green; history row
    r = await page.evaluate(() => {
      const t = Date.now(); Store.addHistory({id: 'w1', date: t, planId: 'p1', planName: 'PPL', dayName: 'Push', units: 'lb', minutes: 40, exercises: [{name: 'Bench Press', sets: [{w: 155, r: 8}]}]});
      const S = pgStats(); return {dots: S.dots, today: S.today, n: S.n, streak: S.streak};
    });
    check(r.dots[r.today] === 'g' && r.n === 1 && r.streak >= 1, 'workout + cardio on the same day is gold; weekly workouts count lifting only (n=' + r.n + ')');
    await page.click('#tabs button[data-tab="history"]'); await page.waitForSelector('#pgSummary');
    await page.evaluate(s => document.querySelector(s).click(), '[data-act="trackKind"][data-v="workouts"]');
    r = await page.evaluate(() => ({gold: document.querySelectorAll('.pgd.gold').length, goldBg: getComputedStyle(document.querySelector('.pgd.gold b')).backgroundColor, rows: document.querySelectorAll('.hrow .tag.cardio').length}));
    check(r.gold === 1 && r.goldBg === 'rgb(245, 197, 66)' && r.rows === 2, 'Progress: gold check (#f5c542) and cardio rows in the history list');
    await page.screenshot({path: path.join(ART, 'streak-gold.png')});
    await page.evaluate(() => document.querySelector('.hrow .tag.cardio').closest('.hrow').click());
    r = await page.evaluate(() => ({h: document.querySelector('#view h2').textContent, txt: document.querySelector('#view').textContent}));
    check(r.h === 'Cardio' && /25:30|1:1\d/.test(r.txt) && /Delete this cardio log/.test(r.txt), 'cardio detail page shows the time, and can be deleted');
    await page.close();

    // ---------- active workout: warm-up tip on by default, + Add cardio under it, cardio logged without losing the workout ----------
    page = await openApp(browser);
    await clickAct(page, 'selDay', '[data-i="0"]');
    await clickAct(page, 'start');
    await page.waitForSelector('.ex-card');
    const sessTop = () => page.evaluate(() => { const v = document.querySelector('#view'), tip = v.querySelector('#wuTip'), cd = v.querySelector('.sess-cardio .add-cardio-btn'), ex = v.querySelector('.ex-card'), bar = v.querySelector('.progress');
      const before = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
      return {tip: tip && tip.textContent, cd: cd && cd.textContent, n: v.querySelectorAll('.add-cardio-btn').length, tipBeforeCd: before(tip, cd), cdBeforeEx: before(cd, ex), barBeforeCd: before(bar, cd),
        cdTop: cd && cd.getBoundingClientRect().top, exTop: ex && ex.getBoundingClientRect().top, view: route.v, active: !!db().active, setting: db().settings.showWarmup}; });
    r = await sessTop();
    check(r.view === 'session' && r.tip === 'Start each session warmed up' && r.setting === undefined, 'active workout: the warm-up suggestion is on by default for a new user (' + JSON.stringify(r) + ')');
    check(r.cd === '+ Add cardio' && r.n === 1 && r.tipBeforeCd && r.cdBeforeEx && r.cdTop < r.exTop, 'active workout: one "+ Add cardio" right under the warm-up suggestion, above the first exercise');
    await page.screenshot({path: path.join(ART, 'session-cardio-top.png')});
    // type a weight, then log cardio from inside the workout
    const wIn = await page.$('.ex-card [data-bind="set.0.0.w"]'); await wIn.evaluate(e => { e.readOnly = false; }); // touch viewport renders it readonly (custom keypad)
    await wIn.click({clickCount: 3}); await page.keyboard.type('185'); await page.keyboard.press('Tab'); await sleep(150);
    const before = await page.evaluate(() => ({id: db().active.id, w: db().active.exercises[0].sets[0].w, n: db().history.filter(h => h.kind === 'cardio').length}));
    await page.evaluate(() => document.querySelector('.sess-cardio .add-cardio-btn').click());
    await page.waitForSelector('.sheet.cardio-sheet #cardioLog');
    await page.type('#cdMin', '12'); await page.type('#cdSec', '05');
    await page.evaluate(() => [...document.querySelectorAll('.sheet [data-sv]')].find(b => /Save cardio/.test(b.textContent)).click());
    await sleep(300);
    r = await page.evaluate(() => { const c = db().history.filter(h => h.kind === 'cardio').slice(-1)[0]; return {n: db().history.filter(h => h.kind === 'cardio').length, sec: c && c.cardio.sec, sheet: !!document.querySelector('.sheet-bg'),
      view: route.v, id: db().active && db().active.id, w: db().active && db().active.exercises[0].sets[0].w, shown: document.querySelector('.ex-card [data-bind="set.0.0.w"]').value, cd: !!document.querySelector('.sess-cardio .add-cardio-btn')}; });
    check(r.n === before.n + 1 && r.sec === 725 && !r.sheet, '+ Add cardio inside the workout: manual 12:05 saved as a cardio log (' + JSON.stringify(r) + ')');
    check(r.view === 'session' && r.id === before.id && String(r.w) === '185' && r.shown === '185' && r.cd, 'saving cardio keeps the active workout (same session, typed weight 185 kept, still on the workout screen)');
    // Settings > Workout: the warm-up reminder can be turned off; + Add cardio stays near the top
    await page.evaluate(() => go('settings', {sec: 'workout'})); await page.waitForSelector('[data-act="toggleWarmupSetting"]');
    r = await page.evaluate(() => { const b = document.querySelector('[data-act="toggleWarmupSetting"]'); return {on: b.classList.contains('on'), pressed: b.getAttribute('aria-pressed')}; });
    check(r.on && r.pressed === 'true', 'Settings > Workout: Show warm-up reminder is on by default');
    await clickAct(page, 'toggleWarmupSetting'); await sleep(150);
    check(await page.evaluate(() => db().settings.showWarmup === false && !document.querySelector('[data-act="toggleWarmupSetting"]').classList.contains('on')), 'Settings > Workout: the warm-up reminder can be turned off');
    await page.evaluate(() => go('session')); await page.waitForSelector('.ex-card');
    r = await sessTop();
    check(!r.tip && r.cd === '+ Add cardio' && r.n === 1 && r.barBeforeCd && r.cdBeforeEx && r.cdTop < r.exTop, 'warm-up off: no tip, and + Add cardio still sits near the top of the workout (' + JSON.stringify(r) + ')');
    await page.screenshot({path: path.join(ART, 'session-cardio-warmup-off.png')});
    await page.evaluate(() => go('settings', {sec: 'workout'})); await page.waitForSelector('[data-act="toggleWarmupSetting"]');
    await clickAct(page, 'toggleWarmupSetting'); await sleep(150);
    await page.evaluate(() => go('session')); await page.waitForSelector('.ex-card');
    r = await sessTop();
    check(r.tip === 'Start each session warmed up' && r.tipBeforeCd, 'turning the warm-up reminder back on shows the tip again, with + Add cardio under it');
    // after the first set is checked off the tip goes away, but + Add cardio stays at the top
    await page.evaluate(() => { const b = document.querySelector('.ex-card [data-act="setDone"]'); if (b) b.click(); else { db().active.exercises[0].sets[0].done = true; Store.save(); render(); } });
    await sleep(200);
    r = await sessTop();
    check(!r.tip && r.cd === '+ Add cardio' && r.cdBeforeEx, 'after the first set is checked the tip hides and + Add cardio stays at the top (' + JSON.stringify(r) + ')');
    // closing a page with a workout in progress flushes it to storage, which can land after the next page seeds its data
    await page.evaluate(() => { db().active = null; Store.save(true); });
    await page.close();

    // ---------- old data: plan without cardio/schedule and history without kind ----------
    const OLD = {id: 'p2', name: 'Old', created: 1, next: 0, days: [{id: 'a', name: 'A', rest: false, exercises: [{id: 'x', name: 'Squat', sets: 3, repMin: 5, repMax: 5, weight: 185, rest: 120, note: ''}]}, {id: 'b', name: 'Rest', rest: true, exercises: []}]};
    page = await openApp(browser, {plans: [OLD], active: 'p2', hist: [{id: 'h1', date: Date.now() - 864e5, planId: 'p2', planName: 'Old', dayName: 'A', units: 'lb', minutes: 30, exercises: [{name: 'Squat', sets: [{w: 185, r: 5}]}]}]});
    r = await page.evaluate(() => ({day: document.querySelector('.dayname').textContent, start: !!document.querySelector('[data-act="start"]'), chip: !!document.querySelector('.add-cardio-btn'), S: pgStats().streak}));
    check(/A/.test(r.day) && r.start && r.chip && r.S >= 1, 'an old plan and old history still load (Start workout, + Add cardio button, streak ' + r.S + ')');
    await page.close();

    // ---------- an older plan with scheduled cardio days loads as rest days ----------
    const OLDC = {id: 'p3', name: 'Cardio plan', created: 1, next: 0, schedule: 'week', days: [
      {id: 'a', name: 'Mon · Push', rest: false, exercises: [{id: 'x', name: 'Bench Press', sets: 3, repMin: 5, repMax: 5, weight: 135, rest: 120, note: ''}]},
      {id: 'b', name: 'Tue · Cardio', rest: false, cardio: true, cardioType: 'steady', cardioMin: 20, exercises: []},
      {id: 'c', name: 'Wed · Rest', rest: true, exercises: []}]};
    page = await openApp(browser, {plans: [OLDC], active: 'p3'});
    r = await page.evaluate(() => ({days: Store.activePlan().days.map(d => (d.rest ? 'R' : 'W') + ('cardio' in d || 'cardioType' in d || 'cardioMin' in d ? '!' : '')).join(''), list: (() => { tab('plans'); return document.querySelector('#view').textContent; })()}));
    check(r.days === 'WRR', 'an old plan with a cardio day loads it as a rest day with no cardio fields (' + r.days + ')');
    check(!/cardio day/i.test(r.list), 'the plans list shows no cardio days');
    check(await page.evaluate(() => Store.activePlan().days[1].name === 'Tue · Rest'), 'an old "Tue · Cardio" day is renamed "Tue · Rest"');
    await page.evaluate(() => tab('home'));
    await sleep(200);
    await clickAct(page, 'selDay', '[data-i="1"]');
    check(await page.evaluate(() => !!document.querySelector('.restbox') && !!document.querySelector('.add-cardio-btn')), 'the old cardio day is a rest day on Today, with + Add cardio');
    await page.close();
  } finally {
    await browser.close(); server.close();
  }
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nall ai-cardio checks passed');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
