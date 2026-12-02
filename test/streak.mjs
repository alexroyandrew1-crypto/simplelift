// Day-streak logic: week-based vs rotation, rest allowance, today pending.
// Run: node --test test/streak.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'module';
import path from 'path';
import {fileURLToPath} from 'url';

const require = createRequire(import.meta.url);
const {PG_REST_ALLOW, pgPlanKind, pgDayStart, pgAddDays, pgMonday, pgDayStreak} =
  require(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'streak.js'));

const noon = (y, m, d) => new Date(y, m, d, 12, 0, 0).getTime();
const hist = (...ts) => ts.map((date, i) => ({id: 'w' + i, date}));
const weekPlan = {days: Array.from({length: 7}, (_, i) => ({
  name: i >= 5 ? 'Rest' : 'Day ' + (i + 1), rest: i >= 5, exercises: i >= 5 ? [] : [{name: 'Squat'}]
}))};
const cyclePlan = {days: [
  {name: 'Push', rest: false, exercises: [{name: 'Bench'}]},
  {name: 'Pull', rest: false, exercises: [{name: 'Row'}]},
  {name: 'Legs', rest: false, exercises: [{name: 'Squat'}]},
  {name: 'Rest', rest: true, exercises: []}
]};

test('plan kind: 7-day or empty is week-based; any other length is a rotation', () => {
  assert.deepEqual(pgPlanKind(weekPlan), {weekBased: true, cycle: 7});
  assert.deepEqual(pgPlanKind({days: []}), {weekBased: true, cycle: 7});
  assert.deepEqual(pgPlanKind(null), {weekBased: true, cycle: 7});
  assert.deepEqual(pgPlanKind(cyclePlan), {weekBased: false, cycle: 4});
  assert.equal(pgPlanKind({days: [{}, {}, {}, {}, {}, {}]}).weekBased, false);
  assert.equal(PG_REST_ALLOW, 2);
});

test('week-based: workouts and one rest make a 4-day streak', () => {
  // Week of Mon 30 Nov – Sun 6 Dec 2026. Today Thu 3 Dec, already trained.
  const now = noon(2026, 11, 3);
  const s = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 1), noon(2026, 11, 3)), weekPlan, now);
  assert.equal(s.kind.weekBased, true);
  assert.equal(s.streak, 4);
  assert.equal(s.best, 4);
  assert.deepEqual(s.dots, ['w', 'w', 'r', 'w', '', '', '']);
});

test('week-based: a third off-day in the calendar week breaks the streak', () => {
  // Mon W, Tue rest, Wed rest, Thu miss; today Fri pending.
  const now = noon(2026, 11, 4);
  const s = pgDayStreak(hist(noon(2026, 10, 30)), weekPlan, now);
  assert.equal(s.streak, 0);
  assert.equal(s.best, 3); // Mon–Wed
  assert.deepEqual(s.dots, ['w', 'r', 'r', '', '', '', '']);
});

test('week-based: today not yet trained does not break or lengthen the streak', () => {
  const now = noon(2026, 11, 3); // Thu
  const s = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 1), noon(2026, 11, 2)), weekPlan, now);
  assert.equal(s.streak, 3);
  assert.equal(s.best, 3);
  assert.deepEqual(s.dots, ['w', 'w', 'w', '', '', '', '']); // Thu pending, empty
});

test('week-based: no history is a zero streak', () => {
  const s = pgDayStreak([], weekPlan, noon(2026, 11, 3));
  assert.equal(s.streak, 0);
  assert.equal(s.best, 0);
  assert.deepEqual(s.dots, ['', '', '', '', '', '', '']);
});

test('week-based: rest allowance resets on Monday, so a streak can cross weeks', () => {
  // Week of 23 Nov: Mon–Fri trained, Sat+Sun rest (2 used).
  // Week of 30 Nov: Mon–Thu trained. Today Thu 3 Dec.
  const days = [];
  for (let d = 23; d <= 27; d++) days.push(noon(2026, 10, d));
  days.push(noon(2026, 10, 30), noon(2026, 11, 1), noon(2026, 11, 2), noon(2026, 11, 3));
  const s = pgDayStreak(hist(...days), weekPlan, noon(2026, 11, 3));
  assert.equal(s.streak, 11); // 23–29 (7) + 30–3 (4)
  assert.equal(s.best, 11);
  assert.deepEqual(s.dots, ['w', 'w', 'w', 'w', '', '', '']);
});

test('week-based: a third rest at the end of a week starts a new streak the next training day', () => {
  // Mon 23–Thu 26 W, Fri–Sat rest, Sun missed; Mon 30 W. Today Mon 30.
  const days = [23, 24, 25, 26, 30].map(d => noon(2026, 10, d));
  const s = pgDayStreak(hist(...days), weekPlan, noon(2026, 10, 30));
  assert.equal(s.streak, 1);
  assert.equal(s.best, 6); // Mon–Sat
});

test('rotation: 4-day cycle allows 2 rests until the cycle restarts', () => {
  // First workout Mon 30 Nov; cycles are 30 Nov–3 Dec, 4–7 Dec, …
  const now = noon(2026, 11, 3);
  const s = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 1), noon(2026, 11, 3)), cyclePlan, now);
  assert.equal(s.kind.weekBased, false);
  assert.equal(s.kind.cycle, 4);
  assert.equal(s.streak, 4);
  assert.deepEqual(s.dots, ['w', 'w', 'r', 'w', '', '', '']);
});

test('rotation: a third off-day in the same cycle breaks the streak', () => {
  // Mon W, Tue rest, Wed rest, Thu miss; today Fri 4 Dec pending (new cycle, does not repair the break).
  const now = noon(2026, 11, 4);
  const s = pgDayStreak(hist(noon(2026, 10, 30)), cyclePlan, now);
  assert.equal(s.streak, 0);
  assert.equal(s.best, 3);
});

test('rotation: the 2-rest allowance resets when the cycle restarts', () => {
  // Cycle 1 (30 Nov–3 Dec): Mon W, Tue W, Wed rest, Thu rest.
  // Cycle 2 (4–7 Dec): Fri W, Sat rest; today Sun 6 Dec pending.
  const days = [noon(2026, 10, 30), noon(2026, 11, 1), noon(2026, 11, 4)];
  const s = pgDayStreak(hist(...days), cyclePlan, noon(2026, 11, 6));
  assert.equal(s.streak, 6); // Mon–Sat, Sat is rest #1 of the new cycle
  assert.equal(s.best, 6);
  // This calendar week: Mon W, Tue W, Wed r, Thu r, Fri W, Sat r, Sun pending
  assert.deepEqual(s.dots, ['w', 'w', 'r', 'r', 'w', 'r', '']);
});

test('rotation: today pending does not break a live cycle streak', () => {
  const s = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 1)), cyclePlan, noon(2026, 11, 2));
  assert.equal(s.streak, 2);
  assert.deepEqual(s.dots, ['w', 'w', '', '', '', '', '']);
});

test('two workouts on the same local day count as one day', () => {
  const a = new Date(2026, 10, 30, 8, 0, 0).getTime();
  const b = new Date(2026, 10, 30, 20, 0, 0).getTime();
  const s = pgDayStreak(hist(a, b), weekPlan, noon(2026, 10, 30));
  assert.equal(s.streak, 1);
  assert.equal(s.best, 1);
});

test('helpers use local midnights (DST-safe day steps)', () => {
  const mon = pgMonday(noon(2026, 11, 3));
  assert.equal(new Date(mon).getDay(), 1);
  assert.equal(pgDayStart(noon(2026, 11, 3)), pgDayStart(new Date(2026, 11, 3, 23, 59, 0).getTime()));
  assert.equal(pgAddDays(mon, 3), pgDayStart(noon(2026, 11, 3)));
});
