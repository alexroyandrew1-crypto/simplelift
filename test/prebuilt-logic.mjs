// Pre-built plans: library validity, matching, closest matches, week advance/repeat. Run: node test/prebuilt-logic.mjs
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0, fail = 0; const ok = (c, m) => { if (c) { n++; console.log('ok:', m); } else { fail++; console.error('FAIL:', m); } };
let uid = 0;
const ctx = { Store: { uid: () => 'id' + (++uid) }, console }; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'library.js'), 'utf8') + '\n' + fs.readFileSync(path.join(ROOT, 'prebuilt-data.js'), 'utf8') + '\n;globalThis.__LIB = LIBRARY;', ctx);
const P = ctx.Prebuilt, LIB = P.library(), NAMES = new Map(ctx.__LIB.map(x => [x.name, x]));

// ---- library validity ----
ok(LIB.length >= 100, 'library has 100+ plans (' + LIB.length + ')');
ok(new Set(LIB.map(p => p.id)).size === LIB.length && new Set(LIB.map(p => p.name)).size === LIB.length, 'plan ids and names are unique');
for (const k of ['goal', 'equip', 'level']) ok(new Set(LIB.map(p => p[k])).size === { goal: 5, equip: 3, level: 3 }[k], 'every ' + k + ' is represented');
ok(new Set(LIB.map(p => p.days)).size === 5 && new Set(LIB.map(p => p.mins)).size === 5, 'every days/week (2-6) and session length (20 min-1.5 hr) is represented');
let bad = [];
for (const m of LIB) {
  if (!/ – .+Gym| – Bodyweight/.test(m.name) || !/days/.test(m.name)) bad.push('name ' + m.name);
  for (let w = 1; w <= 12; w++) {
    const days = P.buildDays(m, w), work = days.filter(d => !d.rest);
    if (days.length !== 7) bad.push(m.id + ' not a week');
    if (work.length !== m.days) bad.push(m.id + ' days ' + work.length);
    for (const d of work) {
      if (!d.exercises.length) bad.push(m.id + ' empty day');
      const ns = d.exercises.map(e => e.name); if (new Set(ns).size !== ns.length) bad.push(m.id + ' duplicate exercise');
      for (const e of d.exercises) {
        if (!NAMES.has(e.name)) bad.push('unknown exercise ' + e.name);
        if (e.weight !== '') bad.push('weight on ' + e.name);
        if (!(e.sets >= 1 && e.sets <= 6) || !(e.repMin >= 1 && e.repMax >= e.repMin)) bad.push('sets/reps ' + e.name);
        const q = NAMES.get(e.name) && NAMES.get(e.name).equip;
        if (m.equip === 'body' && ['barbell', 'machine', 'cable'].includes(q)) bad.push('bodyweight plan uses ' + e.name);
        if (m.equip === 'limited' && ['barbell', 'machine', 'cable'].includes(q)) bad.push('limited plan uses ' + e.name);
      }
    }
  }
  const plan = P.toPlan(m);
  if (JSON.stringify(plan).includes('"weight":"') === false) bad.push('weight field missing');
  if (/"weight":\s*\d/.test(JSON.stringify(plan))) bad.push('numeric weight');
}
ok(!bad.length, 'every plan (weeks 1-12): 7-day week, right training-day count, exercises from the library, valid sets x reps, equipment fits, no weights' + (bad.length ? ' -> ' + [...new Set(bad)].slice(0, 8).join('; ') : ''));
const st = LIB.find(p => p.goal === 'strength' && p.level !== 'beginner'), lo = LIB.find(p => p.goal === 'endurance');
ok(P.buildDays(st, 1).flatMap(d => d.exercises).some(e => e.repMax <= 6) && P.buildDays(lo, 1).flatMap(d => d.exercises).every(e => e.name === 'Plank' || e.repMin >= 15), 'rep ranges follow the goal (strength low reps, endurance high reps)');
const short = LIB.find(p => p.mins === 20), long = LIB.find(p => p.mins === 90 && p.equip === 'full');
ok(P.buildDays(short, 1).find(d => !d.rest).exercises.length < P.buildDays(long, 1).find(d => !d.rest).exercises.length, 'session length drives exercise count');
const m0 = LIB.find(p => p.equip === 'full');
ok(JSON.stringify(P.buildDays(m0, 1).map(d => d.exercises.map(e => e.name))) !== JSON.stringify(P.buildDays(m0, 2).map(d => d.exercises.map(e => e.name))), 'weeks rotate exercise variations');
ok(JSON.stringify(P.buildDays(m0, 1).map(d => d.exercises.map(e => e.name))) === JSON.stringify(P.buildDays(m0, 1).map(d => d.exercises.map(e => e.name))), 'a week is deterministic (repeat week shows the same workout)');

// ---- matching ----
const a1 = { goal: 'lose', equip: 'full', days: 3, level: 'beginner', mins: 'any' };
const f1 = P.filter(a1);
ok(f1.length > 0 && f1.every(p => p.goal === 'lose' && p.equip === 'full' && p.days === 3 && p.level === 'beginner'), 'filters by goal, equipment, days, level');
const f2 = P.filter({ ...a1, mins: 30 });
ok(f2.length > 0 && f2.length <= f1.length && f2.every(p => p.mins === 30), 'session length narrows the matches');
ok(P.filter({}).length === LIB.length && P.filter({ goal: 'any', equip: 'any', days: 'any', level: 'any', mins: 'any' }).length === LIB.length, 'Any on every question matches all plans');
ok(P.filter({ goal: 'lose' }).length === LIB.filter(p => p.goal === 'lose').length, 'unanswered questions count as Any (live count)');
ok(P.search(a1).exact === true && P.search(a1).plans.length === f1.length, 'search returns exact matches when there are some');

// ---- closest ----
let zeros = 0, badClose = [];
for (const goal of P.GOALS) for (const equip of P.EQUIPS) for (const days of P.DAYS) for (const level of P.LEVELS) for (const mins of P.MINS) {
  const a = { goal, equip, days, level, mins }, r = P.search(a);
  if (r.exact) continue;
  zeros++;
  if (!r.plans.length) badClose.push('empty');
  const ds = r.plans.map(p => P.distance(p, a));
  if (ds.some((d, i) => i && d < ds[i - 1])) badClose.push('unsorted');
  if (r.plans.some(p => P.matches(p, a))) badClose.push('exact in closest');
  if (r.plans.some(p => !P.diffs(p, a).length)) badClose.push('no diff');
  if (r.plans.some(p => p.goal !== goal)) badClose.push('other goal');
}
ok(zeros === 0, 'every answer combination has an exact match since the full 1125-plan grid (' + zeros + ' without)'); // was zeros > 0 before the grid was filled (6a64458)
ok(!badClose.length, 'closest matches: never empty, sorted by distance, same goal, each lists what differs' + (badClose.length ? ' -> ' + [...new Set(badClose)].join(',') : ''));
// Exhaustive check: EVERY single 5-answer combination must return > 0 exact matching plans
let emptyCombos = 0;
for (const goal of P.GOALS) for (const equip of P.EQUIPS) for (const days of P.DAYS) for (const level of P.LEVELS) for (const mins of P.MINS) {
  const r = P.search({ goal, equip, days, level, mins });
  if (!r.exact || r.plans.length === 0) emptyCombos++;
}
ok(emptyCombos === 0, 'all ' + (P.GOALS.length * P.EQUIPS.length * P.DAYS.length * P.LEVELS.length * P.MINS.length) + ' 5-answer combinations return > 0 exact matches (empty: ' + emptyCombos + ')');
const alexCombo = P.search({ goal: 'lose', equip: 'limited', days: 5, level: 'intermediate', mins: 20 });
ok(alexCombo.exact && alexCombo.plans.length > 0, 'Lose weight + Limited gym + 5 days + Intermediate + 20 min returns matches');
const alexDays = P.buildDays(alexCombo.plans[0], 1).filter(d => !d.rest);
ok(alexDays.length === 5 && alexDays.every(d => d.exercises.length === 3 && d.exercises.every(e => e.sets <= 2 && e.rest <= 45)), '20 min plan scales down exercises, sets, and rest times');

// ---- weeks on a started plan ----
const plan = P.toPlan(m0);
ok(plan.pb.week === 1 && plan.days.length === 7, 'started plan begins at week 1');
const w1 = JSON.stringify(plan.days.map(d => d.exercises.map(e => e.name)));
P.repeatWeek(plan);
ok(plan.pb.week === 1 && JSON.stringify(plan.days.map(d => d.exercises.map(e => e.name))) === w1, 'repeat week keeps the week and the workouts');
plan.days[0].exercises.length; const sq = plan.days.find(d => !d.rest).exercises[0]; sq.weight = 135;
P.nextWeek(plan);
ok(plan.pb.week === 2, 'next week advances the counter');
ok(JSON.stringify(plan.days.map(d => d.exercises.map(e => e.name))) !== w1, 'next week rotates to the next variation');
ok(!/"weight":\s*\d/.test(JSON.stringify(P.buildDays(m0, 2))), 'generated weeks have no weights');
for (let i = 0; i < 12; i++) P.nextWeek(plan);
ok(plan.pb.week === 14, 'plans are continuous (week 14 exists)');
// user edits are kept
const p2 = P.toPlan(m0); p2.days.find(d => !d.rest).exercises[0].name = 'My Custom Move';
P.nextWeek(p2);
ok(p2.pb.week === 2 && p2.days.some(d => d.exercises.some(e => e.name === 'My Custom Move')), 'after editing by hand, next week keeps the user version');
// nudge
const p3 = P.toPlan(m0);
const due = []; for (let w = 1; w <= 30; w++) { p3.pb.week = w; if (P.nudgeDue(p3)) due.push(w); }
ok(JSON.stringify(due) === JSON.stringify([8, 12, 20, 28]), 'switch-things-up nudge at weeks 8, 12, 20, 28 (' + due.join(',') + ')');
p3.pb.week = 8; p3.pb.nudgeOff = 8; ok(!P.nudgeDue(p3), 'dismissed nudge stays dismissed for that week');
p3.pb.week = 12; ok(P.nudgeDue(p3), 'nudge returns at the next nudge week');
console.log(`${n} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
