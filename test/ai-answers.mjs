// v48: the server side of the AI plan builder: wizard answers are normalised (split, cardio days, schedule, weekdays,
// equipment list, rep style, alternates), the strict schema has the cardio flag, cardio days survive normPlan, the plan
// prompt follows the answers, and the watch skips cardio days. Code only: no network, no AI call.
// Run: node --test test/ai-answers.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {normAnswers, normPlan, fixCardio, messages, planRules, SCHEMA} from '../worker/src/ai.js';
import {todayIndex, dayCode} from '../worker/src/watch-plans.js';

test('old clients: defaults give the old answers plus neutral new fields', () => {
  const a = normAnswers({goal: 'muscle', days: 4, minutes: 60, equipment: 'machines', injuries: 'knee', focus: ['chest']});
  assert.equal(a.goal, 'muscle'); assert.equal(a.days, 4); assert.deepEqual(a.equipment, ['machines']);
  assert.equal(a.split, 'auto'); assert.equal(a.schedule, 'week'); assert.equal(a.cardioDays, 0); assert.equal(a.cardioType, '');
  assert.equal(a.cardioMin, 0); assert.deepEqual(a.weekdays, []); assert.equal(a.intensity, 'auto'); assert.equal(a.alternates, false);
});

test('wizard answers are checked and clamped', () => {
  const a = normAnswers({days: 5, split: 'arnold', cardioDays: 9, cardioType: 'hiit', cardioMin: 500, schedule: 'week', weekdays: [4, 0, 1, 2, 3, 3, 9, 'x'],
    equipment: ['barbell', 'dumbbells', 'laser', 'barbell'], intensity: 'endurance', alternates: 'yes'});
  assert.equal(a.split, 'arnold');
  assert.equal(a.cardioDays, 2, 'a week has room for 7 - 5 cardio days');
  assert.equal(a.cardioType, 'hiit'); assert.equal(a.cardioMin, 90);
  assert.deepEqual(a.weekdays, [0, 1, 2, 3, 4]);
  assert.deepEqual(a.equipment, ['barbell', 'dumbbells']);
  assert.equal(a.intensity, 'endurance'); assert.equal(a.alternates, true);
});

test('bad values fall back; weekdays must match the day count; rotation allows up to 4 cardio days', () => {
  const a = normAnswers({split: 'yolo', schedule: 'daily', equipment: [], cardioDays: -2, cardioType: 'run', intensity: 'max', days: 3, weekdays: [0, 2]});
  assert.equal(a.split, 'auto'); assert.equal(a.schedule, 'week'); assert.deepEqual(a.equipment, ['full']);
  assert.equal(a.cardioDays, 0); assert.equal(a.cardioType, ''); assert.equal(a.intensity, 'auto'); assert.deepEqual(a.weekdays, []);
  const r = normAnswers({schedule: 'rotate', days: 6, cardioDays: 4, weekdays: [0, 1, 2, 3, 4, 5]});
  assert.equal(r.cardioDays, 4); assert.deepEqual(r.weekdays, [], 'no weekdays in a rotation');
});

test('strict schema requires the cardio flag on every day', () => {
  const day = SCHEMA.plan.properties.days.items;
  assert.ok(day.required.includes('cardio'));
  assert.equal(day.properties.cardio.type, 'boolean');
  assert.equal(SCHEMA.parse.properties.days.items, day);
});

test('normPlan keeps cardio days (no exercises) and needs at least one lifting day', () => {
  const p = normPlan({name: 'X', notes: '', days: [
    {name: 'Mon · Push', rest: false, cardio: false, estMinutes: 50, exercises: [{name: 'Bench Press or Dumbbell Bench Press', sets: 3, repMin: 6, repMax: 10, rest: 120, note: ''}]},
    {name: 'Tue · Cardio', rest: false, cardio: true, estMinutes: 25, exercises: []},
    {name: 'Wed', rest: true, cardio: false, estMinutes: 0, exercises: []},
    {name: 'Thu', rest: false, cardio: false, estMinutes: 0, exercises: []}]});
  assert.equal(p.days.length, 3, 'an empty non-rest, non-cardio day is dropped');
  assert.deepEqual(p.days[1], {name: 'Tue · Cardio', rest: false, cardio: true, estMinutes: 25, exercises: []});
  assert.equal(p.days[0].exercises[0].name, 'Bench Press or Dumbbell Bench Press', 'room for "A or B"');
  assert.equal(p.days[0].cardio, false);
  assert.throws(() => normPlan({days: [{name: 'C', rest: false, cardio: true, exercises: []}, {name: 'R', rest: true, exercises: []}]}), /bad_ai_output/);
  // a day flagged cardio that has exercises is a lifting day
  const q = normPlan({days: [{name: 'Mixed', cardio: true, exercises: [{name: 'Squat', sets: 3, repMin: 5, repMax: 5, rest: 120}]}]});
  assert.equal(q.days[0].cardio, false);
});

test('the plan prompt follows the answers', () => {
  const week = messages('plan', normAnswers({days: 4, weekdays: [0, 1, 3, 4], cardioDays: 2, split: 'bro', alternates: true}))[0].content;
  assert.match(week, /Exactly 7 days in week order/);
  assert.match(week, /weekdays \[0,1,3,4\]/);
  assert.match(week, /cardio=true, rest=false, exercises=\[\]/);
  assert.match(week, /bro = one muscle group per day/);
  assert.match(week, /"Exercise A or Exercise B"/);
  const rot = planRules(normAnswers({schedule: 'rotate'}));
  assert.doesNotMatch(rot, /Exactly 7 days/);
  assert.match(rot, /do not use weekday names/);
  assert.doesNotMatch(rot, /A or B/, 'no alternates line unless asked');
  // parse and photo prompts never get the 7-day rule
  assert.doesNotMatch(messages('parse', 'x')[0].content, /Exactly 7 days/);
  assert.doesNotMatch(messages('image', 'data:x')[0].content, /Exactly 7 days/);
});

test('the watch skips cardio days like rest days', () => {
  const plan = {next: 1, days: [{name: 'Push', exercises: [{name: 'Bench', sets: 3, repMin: 5}]}, {name: 'Cardio', cardio: true, exercises: []}, {name: 'Rest', rest: true, exercises: []}, {name: 'Pull', exercises: [{name: 'Row', sets: 3, repMin: 8}]}]};
  assert.equal(todayIndex(plan), 3);
  assert.equal(dayCode(plan.days[1], 'lb', 'set'), null);
  assert.equal(todayIndex({next: 0, days: [{cardio: true, exercises: []}, {rest: true, exercises: []}]}), -1);
});

// v50: cardio days the model labelled as rest must come back as cardio, and real rest days stay rest
const EX = [{name: 'Bench Press', sets: 3, repMin: 8, repMax: 10, rest: 90, note: ''}];
const D = (name, rest, cardio, exercises = []) => ({name, rest, cardio, estMinutes: 30, exercises});
const pat = p => p.days.map(d => d.rest ? 'R' : d.cardio ? 'C' : 'W').join('');
test('a day flagged cardio stays cardio even when the model also set rest', () => {
  const p = normPlan({name: 'x', notes: '', days: [D('Mon', false, false, EX), D('Cardio', true, true), D('Rest', true, false), D('Cardio', false, true)]});
  assert.equal(pat(p), 'WCRC');
});
test('cardio days the model returned as rest are restored to the requested count; extra rest days stay rest', () => {
  const a = normAnswers({days: 3, cardioDays: 2, schedule: 'week'});
  const p = normPlan({name: 'x', notes: '', days: [D('Monday', false, false, EX), D('Rest', true, false), D('Wednesday', false, false, EX), D('Rest', true, false), D('Friday', false, false, EX), D('Rest', true, false), D('Rest', true, false)]}, a);
  assert.equal(p.days.filter(d => d.cardio).length, 2);
  assert.equal(p.days.filter(d => d.rest).length, 2);
  assert.equal(p.days.filter(d => !d.rest && !d.cardio).length, 3);
  assert.ok(p.days.filter(d => d.cardio).every(d => !d.rest && d.exercises.length === 0));
});
test('fixCardio never turns cardio into rest, and does nothing when no cardio was asked for', () => {
  const days = [D('Mon', false, false, EX), D('Cardio', false, true), D('Rest', true, false)];
  assert.equal(pat({days: fixCardio(days.map(d => ({...d})), {cardioDays: 0})}), 'WCR');
  assert.equal(pat({days: fixCardio(days.map(d => ({...d})), {cardioDays: 1})}), 'WCR');
  assert.equal(pat({days: fixCardio(days.map(d => ({...d})), {cardioDays: 2})}), 'WCC');
});
