// v48: AI wizard (10 questions + review), the free rule builder with splits / cardio days / weekdays, the manual builder
// (split template, cardio days, weekdays/rotate, rep style, alternates), the cardio logger (inline on a cardio day and
// from the + Cardio chip on Today), cardio history, the gold streak day, and old plans/data still loading.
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

// an old-format plan (no schedule, no cardio flags) with one cardio day added the new way
const PLAN = {id: 'p1', name: 'PPL', created: 1, next: 0, days: [
  {id: 'd1', name: 'Push', rest: false, exercises: [{id: 'e1', name: 'Bench Press', sets: 3, repMin: 6, repMax: 8, weight: 155, rest: 120, note: ''}]},
  {id: 'd2', name: 'Cardio', rest: false, cardio: true, cardioType: 'steady', cardioMin: 20, exercises: []},
  {id: 'd3', name: 'Pull', rest: false, exercises: [{id: 'e2', name: 'Barbell Row', sets: 3, repMin: 6, repMax: 8, weight: 115, rest: 120, note: ''}]},
  {id: 'd4', name: 'Rest', rest: true, exercises: []}]};

async function openApp(browser, {plans = [PLAN], hist = [], active = 'p1'} = {}) {
  const page = await browser.newPage();
  await page.setViewport({width: 412, height: 915, deviceScaleFactor: 1});
  page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
  await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
  await page.goto('http://127.0.0.1:' + PORT + '/', {waitUntil: 'domcontentloaded'});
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
      const lifts = ppl.days.filter(d => !d.rest && !d.cardio), cardio = ppl.days.filter(d => d.cardio);
      const eqOK = lifts.every(d => d.exercises.every(e => { const L = libFind(e.name); return !L || ['barbell', 'dumbbell', 'bodyweight'].includes(L.equip); }));
      const wd = rulePlan({split: 'upper', days: 4, weekdays: [0, 1, 3, 4], cardioDays: 1, equipment: 'full'});
      const rot = rulePlan({split: 'arnold', days: 3, cardioDays: 2, schedule: 'rotate', equipment: ['full']});
      const bro = rulePlan({split: 'bro', days: 5, equipment: ['full']});
      const capped = rulePlan({split: 'full', days: 6, cardioDays: 4});
      const strength = rulePlan({goal: 'muscle', intensity: 'strength', split: 'full', days: 3});
      const endur = rulePlan({goal: 'strength', intensity: 'endurance', split: 'full', days: 3});
      const alts = rulePlan({split: 'ppl', days: 3, alternates: 'yes', equipment: ['full']});
      const legacy = rulePlan({goal: 'muscle', experience: 'intermediate', days: 3, minutes: 45, equipment: 'full', focus: [], injuries: ''});
      const legacyMach = rulePlan({days: 3, equipment: 'machines'});
      return {
        pplLen: ppl.days.length, lifts: lifts.length, cardio: cardio.length, cardioFields: cardio.every(d => d.exercises.length === 0 && d.rest === false && d.cardioType === 'steady' && d.cardioMin === 20),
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
    check(r.pplLen === 7 && r.lifts === 5 && r.cardio === 2 && r.cardioFields && r.sched === 'week', 'PPL 5 days + 2 cardio: a 7-day week with 5 lifting days and 2 cardio days (no exercises, type and length kept)');
    check(r.pplNames.join('|') === 'Mon · Push A|Tue · Pull A|Wed · Legs A|Thu · Cardio|Fri · Push B|Sat · Pull B|Sun · Cardio' || r.pplNames.filter(n => /Cardio/.test(n)).length === 2, 'cardio days land on the free days (' + r.pplNames.join(', ') + ')');
    check(r.eqOK, 'multi-pick equipment: barbell + dumbbells uses only barbell, dumbbell and bodyweight exercises');
    check(/cardio day/.test(r.note), 'plan notes mention the cardio days (' + r.note.split('\n')[1] + ')');
    check(r.wdPattern === 'WWCWWRR' || (r.wdPattern.slice(0, 2) === 'WW' && r.wdPattern[3] === 'W' && r.wdPattern[4] === 'W' && r.wdPattern.split('C').length === 2), 'weekdays Mon, Tue, Thu, Fri get the lifts and one cardio day goes on a free day (' + r.wdPattern + ')');
    check(r.rotSched === 'rotate' && r.rotNames.length === 6 && r.rotNames.every(n => !/·/.test(n)) && r.rotNames[r.rotNames.length - 1] === 'Rest' && r.rotNames.filter(n => /^Cardio/.test(n)).length === 2 && r.rotNames.includes('Chest & Back') && r.rotNames.includes('Shoulders & Arms'), 'rotation: Arnold split with cardio spread between the lifts, one rest day, no weekday names (' + r.rotNames.join(', ') + ')');
    check(JSON.stringify(r.broNames) === JSON.stringify(['Chest', 'Back', 'Shoulders', 'Legs', 'Arms']), 'bro split: one muscle group per day (' + r.broNames + ')');
    check(r.capped === 1, 'cardio days are capped at the free days of the week (6 lifts + 4 cardio asked = 1 cardio)');
    check(r.sReps.repMin <= 6 && r.eReps.repMax >= 15, 'rep style overrides the goal (strength ' + r.sReps.repMin + '–' + r.sReps.repMax + ', endurance ' + r.eReps.repMin + '–' + r.eReps.repMax + ')');
    check(r.altN >= r.altTot - 2 && r.altN > 0, 'alternates: exercises come as "A or B" (' + r.altN + '/' + r.altTot + ')');
    check(r.legacyNames.join('|') === 'Mon · Push|Tue · Rest|Wed · Pull|Thu · Rest|Fri · Legs|Sat · Rest|Sun · Rest' && r.legacyMach, 'old answers (no split, equipment as a string) build the same plan as before');
    check(r.streakAllow === 2, 'the streak allowance of a 5-lift + 2-cardio week counts lifting days only (2)');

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


    // ---------- v50: cardio days and rest days stay what they are (rulePlan, AI normalisation, Build your own) ----------
    r = await page.evaluate(() => {
      const pat = p => p.days.map(d => d.rest ? 'R' : d.cardio ? 'C' : 'W').join('');
      const base = {goal: 'muscle', experience: 'intermediate', split: 'ppl', minutes: 45, equipment: ['full'], focus: [], injuries: ''};
      const out = {};
      for (const [days, c] of [[3, 2], [4, 1], [5, 2], [2, 4]]) { const p = rulePlan(Object.assign({}, base, {days, cardioDays: c, schedule: 'week'})); out['rule' + days + c] = [pat(p), p.days.filter(d => d.rest).length, p.days.filter(d => d.cardio).length]; }
      const L = (name, rest, cardio, ex) => ({name, rest, cardio, estMinutes: 30, exercises: ex ? [{name: 'Bench Press', sets: 3, repMin: 8, repMax: 10, rest: 90, note: ''}] : []});
      const raw = {name: 'x', days: [L('Mon', false, false, 1), L('Rest', true, false), L('Wed', false, false, 1), L('Rest', true, false), L('Fri', false, false, 1), L('Rest', true, false), L('Rest', true, false)]};
      out.aiRaw = pat(aiToPlan(raw));
      out.aiFixed = pat(fixCardioDays(aiToPlan(raw), {days: 3, cardioDays: 2, schedule: 'week', cardioType: 'steady', cardioMin: 20}));
      out.aiBoth = pat(aiToPlan({name: 'x', days: [L('Mon', false, false, 1), L('Cardio', true, true), L('Rest', true, false)]}));
      // Build your own: split template + cardio chip -> Fill in
      draft = null; openDraft({id: 'b1', name: '', created: 1, next: 0, days: []}); tplOf(draft);
      ACT.tplSet({dataset: {k: 'days', v: '3'}}); ACT.tplSet({dataset: {k: 'cardio', v: '2'}});
      out.tplCardio = tplOf(draft).cardio; ACT.tplSet({dataset: {k: 'days', v: '6'}}); out.tplClamped = tplOf(draft).cardio;
      return out;
    });
    check(r.rule32[0].length === 7 && r.rule32[1] === 2 && r.rule32[2] === 2 && r.rule41[1] === 2 && r.rule41[2] === 1 && r.rule52[1] === 0 && r.rule52[2] === 2 && r.rule24[2] === 4 && r.rule24[1] === 1,
      'rulePlan: cardio days and rest days both appear (3 lift + 2 cardio = ' + r.rule32[0] + ', 2 lift + 4 cardio = ' + r.rule24[0] + ')');
    check(r.aiRaw === 'WRWRWRR' && r.aiFixed.split('C').length - 1 === 2 && r.aiFixed.split('R').length - 1 === 2 && r.aiBoth === 'WCR',
      'AI plan: cardio the model left as rest comes back as cardio (' + r.aiRaw + ' -> ' + r.aiFixed + '), cardio+rest flags = cardio');
    check(r.tplCardio === 2 && r.tplClamped === 1, 'Build your own: lifting + cardio days never exceed 7 (6 lift days leaves 1 cardio)');
    await page.evaluate(() => { draft = null; });

    // ---------- AI wizard: 10 questions + review, split + cardio mix-in, days + weekdays, multi equipment ----------
    r = await page.evaluate(() => { ACT.ai(); return {steps: AI_STEPS.length, keys: AI_STEPS.map(s => s.key).join(','), head: document.querySelector('.wiz-step').textContent}; });
    check(r.steps === 10 && r.keys === 'goal,experience,split,days,minutes,equipment,focus,injuries,intensity,alternates' && r.head === 'Step 1 of 11', 'wizard: 10 questions + review (' + r.keys + ')');
    // v50: tapping an option only selects it (green, same step); single-select replaces; only Next advances
    await clickAct(page, 'aiPick', '[data-v="strength"]'); await clickAct(page, 'aiPick', '[data-v="muscle"]');
    r = await page.evaluate(() => ({step: ai.step, on: [...document.querySelectorAll('#view [data-act="aiPick"].on')].map(b => b.dataset.v), bg: getComputedStyle(document.querySelector('#view [data-act="aiPick"].on')).backgroundImage}));
    check(r.step === 0 && r.on.join() === 'muscle' && /gradient/.test(r.bg), 'goal: a tap selects (green) and stays on the step; the next tap replaces it');
    await clickAct(page, 'aiNext'); await clickAct(page, 'aiPick', '[data-v="intermediate"]');
    check(await page.evaluate(() => ai.step === 1), 'experience: a tap does not advance');
    await clickAct(page, 'aiNext');
    r = await page.evaluate(() => ({h: document.querySelector('#view h2').textContent, chips: document.querySelectorAll('.alttitle.optwrap .chip').length, mix: !!document.querySelector('.mixcard'), type: document.querySelectorAll('[data-k="cardioType"]').length}));
    check(r.h === 'What kind of split do you like?' && r.chips === 6 && r.mix && r.type === 0, 'split step: 6 split chips and the "Mix in cardio days?" card (type/length hidden at None)');
    await clickAct(page, 'aiPick', '[data-v="ppl"]'); await clickAct(page, 'aiSet', '[data-k="cardioDays"][data-v="2"]');
    await clickAct(page, 'aiSet', '[data-k="cardioType"][data-v="steady"]'); await clickAct(page, 'aiSet', '[data-k="cardioMin"][data-v="20"]');
    r = await page.evaluate(() => ({step: ai.step, a: ai.a, hint: document.querySelector('.mixhint').textContent, on: [...document.querySelectorAll('.mixcard .chip.on')].map(b => b.textContent)}));
    check(r.step === 2 && r.a.split === 'ppl' && r.a.cardioDays === 2 && r.a.cardioType === 'steady' && r.a.cardioMin === 20 && r.on.join(',') === '2,Steady,20 min', 'picking a split stays on the step; cardio 2 · steady · 20 min selected');
    check(/Logging cardio keeps your streak going\./.test(r.hint), 'split hint: "Logging cardio keeps your streak going."');
    await page.screenshot({path: path.join(ART, 'wizard-split.png')});
    await clickAct(page, 'aiNext');
    await clickAct(page, 'aiPick', '[data-v="4"]');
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
    await clickAct(page, 'aiNext'); await clickAct(page, 'aiNext'); // focus, injuries skipped
    await clickAct(page, 'aiNext'); // rep style skipped
    check(await page.evaluate(() => ai.step === 9 && ai.a.intensity == null), 'optional rep style can be skipped');
    await clickAct(page, 'aiPick', '[data-v="yes"]');
    check(await page.evaluate(() => ai.step === 9 && ai.a.alternates === 'yes'), 'alternates: a tap selects only');
    await clickAct(page, 'aiNext');
    r = await page.evaluate(() => ({step: ai.step, rows: [...document.querySelectorAll('.recap-list li')].map(li => li.querySelector('span').textContent + '=' + li.querySelector('b').textContent)}));
    check(r.step === 10 && r.rows.includes('Split=Push / Pull / Legs') && r.rows.includes('Schedule=4 lift days · Mon, Tue, Thu, Fri') && r.rows.includes('Equipment=Barbell, Dumbbells, Bodyweight') && r.rows.includes('Cardio=2 days · Steady · 20 min') && r.rows.includes('Alternates=Include A or B swaps'), 'review recap lists every answer (' + r.rows.join(' | ') + ')');
    r = await page.evaluate(() => { const x = aiAnswers(ai.a); return x; });
    check(r.split === 'ppl' && r.cardioDays === 2 && r.schedule === 'week' && r.weekdays.join() === '0,1,3,4' && r.equipment.join() === 'barbell,dumbbells,bodyweight' && r.alternates === true && r.intensity === 'auto', 'the AI request carries split, cardio, schedule, weekdays, equipment list, rep style and alternates');
    await clickAct(page, 'aiQuick');
    r = await page.evaluate(() => ({v: route.v, pat: draft.days.map(d => d.rest ? 'R' : d.cardio ? 'C' : 'W').join(''), alts: draft.days.flatMap(d => d.exercises).some(e => / or /.test(e.name)), sched: draft.schedule}));
    check(r.v === 'editor' && r.pat.length === 7 && r.pat.split('W').length - 1 === 4 && r.pat.split('C').length - 1 === 2 && r.pat[0] === 'W' && r.pat[1] === 'W' && r.pat[3] === 'W' && r.pat[4] === 'W' && r.alts && r.sched === 'week', 'Quick build honors the answers (' + r.pat + ')');
    // an old saved wizard flow (equipment as a string) still loads
    r = await page.evaluate(() => { ai = {step: 5, a: {goal: 'muscle', equipment: 'machines', injuries: '', focus: []}}; route = {v: 'ai', p: {}}; render(); return [...document.querySelectorAll('.alttitle.optwrap .chip.on')].map(b => b.textContent).join(','); });
    check(r === 'Machines & cables', 'an old in-progress wizard with a single equipment string shows it picked');
    await page.close();

    // ---------- manual builder: split template, cardio day, weekdays/rotate, rep style, alternates ----------
    page = await openApp(browser);
    await page.evaluate(() => { ACT.newPlan(); });
    r = await page.evaluate(() => ({tpl: !!document.querySelector('#tplCard[open]'), add: !!document.querySelector('[data-act="addCardio"]'), seg: document.querySelectorAll('[data-act="planSched"]').length}));
    check(r.tpl && r.add && r.seg === 2, 'Build your own: "Start from a split" card is open, + Cardio day button, Weekdays / Rotate');
    await clickAct(page, 'tplSet', '[data-k="split"][data-v="upper"]'); await clickAct(page, 'tplSet', '[data-k="days"][data-v="4"]');
    await clickAct(page, 'tplSet', '[data-k="cardio"][data-v="2"]');
    await clickAct(page, 'tplFill');
    r = await page.evaluate(() => ({n: draft.days.length, pat: draft.days.map(d => d.rest ? 'R' : d.cardio ? 'C' : 'W').join(''), name: draft.name, tags: document.querySelectorAll('.dayrow .tag.cardio').length, sched: draft.schedule}));
    check(r.n === 7 && r.pat.split('W').length - 1 === 4 && r.pat.split('C').length - 1 === 2 && r.tags === 2 && r.sched === 'week' && /Upper \/ Lower/.test(r.name), 'Fill days: Upper/Lower 4 days + 2 cardio days, tagged Cardio in the list (' + r.pat + ', ' + r.name + ')');
    await clickAct(page, 'repAll', '[data-v="strength"]');
    r = await page.evaluate(() => draft.days.filter(d => !d.rest && !d.cardio).flatMap(d => d.exercises).filter(e => !/plank/i.test(e.name)).every(e => e.repMin === 4 && e.repMax === 6));
    check(r, 'rep style for every exercise: Strength sets 4–6 reps');
    await clickAct(page, 'addCardio');
    r = await page.evaluate(() => { const d = draft.days[draft.days.length - 1]; return {cardio: d.cardio, rest: d.rest, n: draft.days.length}; });
    check(r.cardio === true && r.rest === false && r.n === 8, '+ Cardio day adds a cardio day');
    await clickAct(page, 'planSched', '[data-v="rotate"]');
    check(await page.evaluate(() => draft.schedule === 'rotate'), 'Rotate sets the plan schedule');
    await clickAct(page, 'planSched', '[data-v="week"]');
    check(await page.evaluate(() => /has 8/.test(document.querySelector('#view').textContent)), 'Weekdays with 8 days says a weekday plan has 7');
    // day editor: first lifting day, cardio toggle and alternates
    await page.evaluate(() => ACT.openDay({dataset: {i: 0}}));
    await page.waitForSelector('#exalt0');
    await page.click('#exalt0', {clickCount: 3}); await page.type('#exalt0', 'Dumbbell Bench Press');
    r = await page.evaluate(() => draft.days[0].exercises[0].name);
    check(/ or Dumbbell Bench Press$/.test(r), 'Alternate field saves the exercise as "A or B" (' + r + ')');
    await page.click('#exn0', {clickCount: 3}); await page.type('#exn0', 'Incline Bench Press');
    r = await page.evaluate(() => draft.days[0].exercises[0].name);
    check(r === 'Incline Bench Press or Dumbbell Bench Press', 'editing the main name keeps the alternate (' + r + ')');
    await clickAct(page, 'toggleCardio');
    r = await page.evaluate(() => ({cardio: draft.days[0].cardio, card: !!document.querySelector('.mixcard'), ex: document.querySelectorAll('.ex').length}));
    check(r.cardio && r.card && r.ex === 0, 'a lifting day can be turned into a cardio day (logger hint, no exercise cards)');
    await clickAct(page, 'dayCardio', '[data-k="min"][data-v="30"]');
    await clickAct(page, 'toggleRest');
    check(await page.evaluate(() => draft.days[0].rest && !draft.days[0].cardio), 'Rest and Cardio are either/or');
    await clickAct(page, 'toggleCardio'); await clickAct(page, 'back');
    await page.screenshot({path: path.join(ART, 'builder.png'), fullPage: true});
    await clickAct(page, 'savePlan');
    r = await page.evaluate(() => { const p = Store.activePlan(); return {c: p.days.filter(d => d.cardio).length, ex: p.days.filter(d => d.cardio).every(d => d.exercises.length === 0), tmp: '_tpl' in p, sched: p.schedule, min: p.days[0].cardioMin}; });
    check(r.c === 4 && r.ex && !r.tmp && r.sched === 'week' && r.min === 30, 'saved plan keeps cardio days (no exercises), the schedule, and drops builder-only fields');
    await page.close();

    // ---------- Today: cardio day logger, + Cardio chip, streak, history ----------
    page = await openApp(browser);
    r = await page.evaluate(() => ({chip: document.querySelector('.daytabs .daytab.add-cardio') && document.querySelector('.daytabs .daytab.add-cardio').textContent, last: document.querySelector('.daytabs').lastElementChild.classList.contains('add-cardio'), upnext: document.querySelector('.dayname').textContent}));
    check(r.chip === '+ Cardio' && r.last && /Push/.test(r.upnext), 'Today: "+ Cardio" is the last chip in the day picker; Up next skips the cardio day');
    await clickAct(page, 'selDay', '[data-i="1"]');
    r = await page.evaluate(() => ({logger: !!document.querySelector('.daycard #cardioLog'), start: !!document.querySelector('[data-act="start"]'), planned: document.querySelector('.daycard').textContent}));
    check(r.logger && !r.start && /Planned: Steady · 20 min/.test(r.planned), 'a cardio day opens the cardio logger instead of set cards');
    r = await page.evaluate(() => { const b = document.querySelector('[data-act="cardioSave"]'); b.click(); return document.querySelector('.cd-err').textContent; });
    check(/Add a time or a note/.test(r), 'Save needs a time or a note');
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
    await clickAct(page, 'cardioSave');
    r = await page.evaluate(() => { const w = db().history.find(h => h.kind === 'cardio'); return w && {day: w.dayName, sec: w.cardio.sec, type: w.cardio.type, notes: w.cardio.notes, ex: w.exercises.length, plan: w.planId, sw: localStorage.getItem('simplelift_cardio_sw')}; });
    check(r && r.day === 'Cardio' && r.sec >= 75 && r.sec < 80 && r.type === 'bike' && r.notes === 'easy 2k' && r.ex === 0 && r.plan === 'p1', 'saved as a history entry: kind cardio, duration, type, notes (' + JSON.stringify(r) + ')');
    check(r && JSON.parse(r.sw).t0 === 0 && JSON.parse(r.sw).acc === 0, 'the stopwatch resets after saving');
    r = await page.evaluate(() => document.querySelector('.cdlogged') && document.querySelector('.cdlogged').textContent);
    check(/Logged today/.test(r || ''), 'the logger lists what was logged today');
    // manual time via the + Cardio chip on a lifting day
    await clickAct(page, 'selDay', '[data-i="0"]');
    await clickAct(page, 'cardioOpen');
    await page.waitForSelector('.sheet.cardio-sheet #cardioLog');
    await page.type('#cdMin', '25'); await page.type('#cdSec', '30');
    await page.evaluate(() => [...document.querySelectorAll('.sheet [data-sv]')].find(b => /Save cardio/.test(b.textContent)).click());
    await sleep(200);
    r = await page.evaluate(() => ({n: db().history.filter(h => h.kind === 'cardio').length, last: db().history.filter(h => h.kind === 'cardio').slice(-1)[0], sheet: !!document.querySelector('.sheet-bg')}));
    check(r.n === 2 && r.last.cardio.sec === 1530 && r.last.dayName === 'Cardio' && !r.sheet, '+ Cardio: the same logger in a sheet, manual 25:30 saved');
    // streak: a workout today + cardio today = gold; cardio-only day = green; history row
    r = await page.evaluate(() => {
      const t = Date.now(); Store.addHistory({id: 'w1', date: t, planId: 'p1', planName: 'PPL', dayName: 'Push', units: 'lb', minutes: 40, exercises: [{name: 'Bench Press', sets: [{w: 155, r: 8}]}]});
      const S = pgStats(); return {dots: S.dots, today: S.today, n: S.n, streak: S.streak};
    });
    check(r.dots[r.today] === 'g' && r.n === 1 && r.streak >= 1, 'workout + cardio on the same day is gold; weekly workouts count lifting only (n=' + r.n + ')');
    await page.click('#tabs button[data-tab="history"]'); await page.waitForSelector('#pgSummary');
    r = await page.evaluate(() => ({gold: document.querySelectorAll('.pgd.gold').length, goldBg: getComputedStyle(document.querySelector('.pgd.gold b')).backgroundColor, rows: document.querySelectorAll('.hrow .tag.cardio').length}));
    check(r.gold === 1 && r.goldBg === 'rgb(245, 197, 66)' && r.rows === 2, 'Progress: gold check (#f5c542) and cardio rows in the history list');
    await page.screenshot({path: path.join(ART, 'streak-gold.png')});
    await page.evaluate(() => document.querySelector('.hrow .tag.cardio').closest('.hrow').click());
    r = await page.evaluate(() => ({h: document.querySelector('#view h2').textContent, txt: document.querySelector('#view').textContent}));
    check(r.h === 'Cardio' && /25:30|1:1\d/.test(r.txt) && /Delete this cardio log/.test(r.txt), 'cardio detail page shows the time, and can be deleted');
    await page.close();

    // ---------- old data: plan without cardio/schedule and history without kind ----------
    const OLD = {id: 'p2', name: 'Old', created: 1, next: 0, days: [{id: 'a', name: 'A', rest: false, exercises: [{id: 'x', name: 'Squat', sets: 3, repMin: 5, repMax: 5, weight: 185, rest: 120, note: ''}]}, {id: 'b', name: 'Rest', rest: true, exercises: []}]};
    page = await openApp(browser, {plans: [OLD], active: 'p2', hist: [{id: 'h1', date: Date.now() - 864e5, planId: 'p2', planName: 'Old', dayName: 'A', units: 'lb', minutes: 30, exercises: [{name: 'Squat', sets: [{w: 185, r: 5}]}]}]});
    r = await page.evaluate(() => ({day: document.querySelector('.dayname').textContent, start: !!document.querySelector('[data-act="start"]'), chip: !!document.querySelector('.add-cardio'), S: pgStats().streak}));
    check(/A/.test(r.day) && r.start && r.chip && r.S >= 1, 'an old plan and old history still load (Start workout, + Cardio chip, streak ' + r.S + ')');
    await page.close();
  } finally {
    await browser.close(); server.close();
  }
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nall ai-cardio checks passed');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
