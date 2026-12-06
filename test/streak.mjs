// Day-streak logic: week-based vs rotation, rest allowance from the plan, today pending.
// Run: node --test test/streak.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'module';
import path from 'path';
import {fileURLToPath} from 'url';

const require = createRequire(import.meta.url);
const {pgPlanKind, pgRestAllow, pgDayStart, pgAddDays, pgMonday, pgDayStreak, pgLiftDay} =
  require(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'streak.js'));

const noon = (y, m, d) => new Date(y, m, d, 12, 0, 0).getTime();
const hist = (...ts) => ts.map((date, i) => ({id: 'w' + i, date}));
// A 7-day Mon–Sun template with `work` training days and the rest marked rest: true.
const weekPlan = work => ({days: Array.from({length: 7}, (_, i) => ({
  name: i < work ? 'Day ' + (i + 1) : 'Rest', rest: i >= work, exercises: i >= work ? [] : [{name: 'Squat'}]
}))});
// A rotation of `work` training days plus `rest` explicit rest: true days.
const cyclePlan = (work, rest) => ({days: [
  ...Array.from({length: work}, (_, i) => ({name: 'W' + (i + 1), rest: false, exercises: [{name: 'Lift'}]})),
  ...Array.from({length: rest}, (_, i) => ({name: 'R' + (i + 1), rest: true, exercises: []}))
]});
const fiveDay = weekPlan(5); // 2 rest days, same shape as a generated 5-day plan

test('plan kind: 7-day or empty is week-based; any other length is a rotation', () => {
  assert.deepEqual(pgPlanKind(fiveDay), {weekBased: true, cycle: 7, allow: 2});
  assert.deepEqual(pgPlanKind({days: []}), {weekBased: true, cycle: 7, allow: 4});
  assert.deepEqual(pgPlanKind(null), {weekBased: true, cycle: 7, allow: 4});
  assert.deepEqual(pgPlanKind(cyclePlan(3, 1)), {weekBased: false, cycle: 4, allow: 1});
  assert.equal(pgPlanKind({days: [{}, {}, {}, {}, {}, {}]}).weekBased, false);
});

test('allowance comes from the plan: 1, 2, 3 and 5 rest days', () => {
  assert.equal(pgRestAllow(weekPlan(6)), 1); // 6-day week → 1 rest
  assert.equal(pgRestAllow(weekPlan(5)), 2);
  assert.equal(pgRestAllow(weekPlan(4)), 3);
  assert.equal(pgRestAllow(weekPlan(2)), 5);
  assert.equal(pgRestAllow(weekPlan(7)), 0);
  assert.equal(pgRestAllow(cyclePlan(5, 1)), 1); // explicit rest entries
  assert.equal(pgRestAllow(cyclePlan(4, 2)), 2);
  assert.equal(pgRestAllow(cyclePlan(3, 3)), 3);
  assert.equal(pgRestAllow(cyclePlan(3, 5)), 5);
  // no rest: true slots: fall back to cycle length minus training days (0 if every slot is a workout)
  assert.equal(pgRestAllow({days: [{rest: false}, {rest: false}, {rest: false}, {rest: false}]}), 0);
  assert.equal(pgRestAllow(null), 4); // no plan: same default as the weekly goal (3 training days)
  assert.ok(pgRestAllow(weekPlan(0)) >= 0 && pgRestAllow(cyclePlan(0, 0)) >= 0);
});

test('week-based (2 rest): workouts and one rest make a 4-day streak', () => {
  // Week of Mon 30 Nov – Sun 6 Dec 2026. Today Thu 3 Dec, already trained.
  const now = noon(2026, 11, 3);
  const s = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 1), noon(2026, 11, 3)), fiveDay, now);
  assert.equal(s.kind.weekBased, true);
  assert.equal(s.allow, 2);
  assert.equal(s.streak, 4);
  assert.equal(s.best, 4);
  assert.deepEqual(s.dots, ['w', 'w', 'r', 'w', '', '', '']);
});

test('week-based (2 rest): a third off-day in the calendar week breaks the streak', () => {
  // Mon W, Tue rest, Wed rest, Thu miss; today Fri pending.
  const now = noon(2026, 11, 4);
  const s = pgDayStreak(hist(noon(2026, 10, 30)), fiveDay, now);
  assert.equal(s.streak, 0);
  assert.equal(s.best, 3); // Mon–Wed
  assert.deepEqual(s.dots, ['w', 'r', 'r', '', '', '', '']);
});

test('week-based (1 rest): the second off-day in the week breaks the streak', () => {
  const now = noon(2026, 11, 3); // Thu pending
  const s = pgDayStreak(hist(noon(2026, 10, 30)), weekPlan(6), now);
  assert.equal(s.allow, 1);
  assert.equal(s.streak, 0);
  assert.equal(s.best, 2); // Mon W, Tue rest, Wed miss
  assert.deepEqual(s.dots, ['w', 'r', '', '', '', '', '']);
});

test('week-based (3 rest): a fourth off-day in the week breaks the streak', () => {
  const now = noon(2026, 11, 5); // Sat pending
  const s = pgDayStreak(hist(noon(2026, 10, 30)), weekPlan(4), now);
  assert.equal(s.allow, 3);
  assert.equal(s.streak, 0);
  assert.equal(s.best, 4); // Mon W + Tue–Thu rest, Fri miss
  assert.deepEqual(s.dots, ['w', 'r', 'r', 'r', '', '', '']);
});

test('week-based (5 rest): a sixth off-day in the week breaks the streak', () => {
  // Mon W, Tue–Sat rest (5), Sun miss. Today is the following Mon, after a new workout.
  const s = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 7)), weekPlan(2), noon(2026, 11, 7));
  assert.equal(s.allow, 5);
  assert.equal(s.streak, 1);
  assert.equal(s.best, 6); // Mon–Sat
});

test('week-based: today not yet trained does not break or lengthen the streak', () => {
  const now = noon(2026, 11, 3); // Thu
  const s = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 1), noon(2026, 11, 2)), fiveDay, now);
  assert.equal(s.streak, 3);
  assert.equal(s.best, 3);
  assert.deepEqual(s.dots, ['w', 'w', 'w', '', '', '', '']); // Thu pending, empty
});

test('week-based: no history is a zero streak', () => {
  const s = pgDayStreak([], fiveDay, noon(2026, 11, 3));
  assert.equal(s.streak, 0);
  assert.equal(s.best, 0);
  assert.equal(s.allow, 2);
  assert.deepEqual(s.dots, ['', '', '', '', '', '', '']);
});

test('week-based: rest allowance resets on Monday, so a streak can cross weeks', () => {
  // Week of 23 Nov: Mon–Fri trained, Sat+Sun rest (2 used).
  // Week of 30 Nov: Mon–Thu trained. Today Thu 3 Dec.
  const days = [];
  for (let d = 23; d <= 27; d++) days.push(noon(2026, 10, d));
  days.push(noon(2026, 10, 30), noon(2026, 11, 1), noon(2026, 11, 2), noon(2026, 11, 3));
  const s = pgDayStreak(hist(...days), fiveDay, noon(2026, 11, 3));
  assert.equal(s.streak, 11); // 23–29 (7) + 30–3 (4)
  assert.equal(s.best, 11);
  assert.deepEqual(s.dots, ['w', 'w', 'w', 'w', '', '', '']);
});

test('week-based: a third rest at the end of a week starts a new streak the next training day', () => {
  // Mon 23–Thu 26 W, Fri–Sat rest, Sun missed; Mon 30 W. Today Mon 30.
  const days = [23, 24, 25, 26, 30].map(d => noon(2026, 10, d));
  const s = pgDayStreak(hist(...days), fiveDay, noon(2026, 10, 30));
  assert.equal(s.streak, 1);
  assert.equal(s.best, 6); // Mon–Sat
});

test('rotation (1 rest in a 4-day cycle): one rest continues the streak', () => {
  // First workout Mon 30 Nov; cycles are 30 Nov–3 Dec, 4–7 Dec, …
  const now = noon(2026, 11, 3);
  const s = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 1), noon(2026, 11, 3)), cyclePlan(3, 1), now);
  assert.equal(s.kind.weekBased, false);
  assert.equal(s.kind.cycle, 4);
  assert.equal(s.allow, 1);
  assert.equal(s.streak, 4);
  assert.deepEqual(s.dots, ['w', 'w', 'r', 'w', '', '', '']);
});

test('rotation (1 rest): a second off-day in the same cycle breaks the streak', () => {
  // Mon W, Tue rest, Wed miss; today Thu 3 Dec pending.
  const s = pgDayStreak(hist(noon(2026, 10, 30)), cyclePlan(3, 1), noon(2026, 11, 3));
  assert.equal(s.allow, 1);
  assert.equal(s.streak, 0);
  assert.equal(s.best, 2);
});

test('rotation (3 rest): a fourth off-day in the cycle breaks the streak', () => {
  // 5-day cycle, 2 training + 3 rest. Mon W, Tue–Thu rest, Fri miss; today Sat pending (new cycle).
  const s = pgDayStreak(hist(noon(2026, 10, 30)), cyclePlan(2, 3), noon(2026, 11, 5));
  assert.equal(s.allow, 3);
  assert.equal(s.kind.cycle, 5);
  assert.equal(s.streak, 0);
  assert.equal(s.best, 4);
});

test('rotation (5 rest): a sixth off-day in the cycle breaks the streak', () => {
  // 8-day cycle, 3 training + 5 rest. Mon W, then 5 rests, 7th day (Sun) is the 6th off → miss.
  // Today is the following Monday (start of the next cycle) after a new workout.
  const plan = cyclePlan(3, 5);
  assert.equal(pgRestAllow(plan), 5);
  assert.equal(pgPlanKind(plan).cycle, 8);
  const s = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 8)), plan, noon(2026, 11, 8));
  assert.equal(s.streak, 1);
  assert.equal(s.best, 6); // Mon–Sat
});

test('rotation: the rest allowance resets when the cycle restarts', () => {
  // 4-day cycle, 1 rest. Cycle 1 (30 Nov–3 Dec): Mon W, Tue W, Wed W, Thu rest.
  // Cycle 2 (4–7 Dec): Fri W, Sat rest; today Sun 6 Dec pending.
  const days = [noon(2026, 10, 30), noon(2026, 11, 1), noon(2026, 11, 2), noon(2026, 11, 4)];
  const s = pgDayStreak(hist(...days), cyclePlan(3, 1), noon(2026, 11, 6));
  assert.equal(s.allow, 1);
  assert.equal(s.streak, 6); // Mon–Sat, Sat is rest #1 of the new cycle
  assert.equal(s.best, 6);
  assert.deepEqual(s.dots, ['w', 'w', 'w', 'r', 'w', 'r', '']);
});

test('rotation: today pending does not break a live cycle streak', () => {
  const s = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 1)), cyclePlan(3, 1), noon(2026, 11, 2));
  assert.equal(s.streak, 2);
  assert.deepEqual(s.dots, ['w', 'w', '', '', '', '', '']);
});

test('two workouts on the same local day count as one day', () => {
  const a = new Date(2026, 10, 30, 8, 0, 0).getTime();
  const b = new Date(2026, 10, 30, 20, 0, 0).getTime();
  const s = pgDayStreak(hist(a, b), fiveDay, noon(2026, 10, 30));
  assert.equal(s.streak, 1);
  assert.equal(s.best, 1);
});

test('helpers use local midnights (DST-safe day steps)', () => {
  const mon = pgMonday(noon(2026, 11, 3));
  assert.equal(new Date(mon).getDay(), 1);
  assert.equal(pgDayStart(noon(2026, 11, 3)), pgDayStart(new Date(2026, 11, 3, 23, 59, 0).getTime()));
  assert.equal(pgAddDays(mon, 3), pgDayStart(noon(2026, 11, 3)));
});

// ---- v48 cardio rules ----
const cardio = (date, id = 'c' + date) => ({id, date, kind: 'cardio', exercises: [], cardio: {sec: 1200, type: 'run', notes: ''}});
// 5 lifting days + 2 cardio days, Mon–Sun (Tue and Sat are cardio)
const liftCardioPlan = {days: ['L', 'C', 'L', 'L', 'L', 'C', 'L'].map((k, i) => ({name: k + i, rest: false, cardio: k === 'C', exercises: k === 'C' ? [] : [{name: 'Squat'}]}))};

test('cardio days are not lifting days: the allowance counts lifting days only', () => {
  assert.equal(pgLiftDay({rest: false}), true);
  assert.equal(pgLiftDay({rest: false, cardio: true}), false);
  assert.equal(pgLiftDay({rest: true}), false);
  assert.equal(pgRestAllow(liftCardioPlan), 2); // 7 - 5 lifting days (the old rule gave 0)
  // rotation: 3 lifting + 1 cardio + 1 rest → allowance 2
  assert.equal(pgRestAllow({days: [{}, {}, {}, {cardio: true}, {rest: true}]}), 2);
});

test('plan.schedule overrides the 7-day guess; old plans without it are unchanged', () => {
  assert.equal(pgPlanKind({schedule: 'rotate', days: weekPlan(5).days}).weekBased, false);
  assert.equal(pgPlanKind({schedule: 'week', days: cyclePlan(3, 1).days}).weekBased, true);
  assert.equal(pgPlanKind({schedule: 'week', days: cyclePlan(3, 1).days}).allow, 4);
  assert.deepEqual(pgPlanKind(fiveDay), {weekBased: true, cycle: 7, allow: 2});
});

test('logged cardio is an active day (green) and does not use a rest', () => {
  // Mon W, Tue cardio, Wed rest, Thu rest, Fri W; today Sat pending. 1-rest plan would break without the cardio counting.
  const now = noon(2026, 11, 5);
  const s = pgDayStreak([...hist(noon(2026, 10, 30), noon(2026, 11, 4)), cardio(noon(2026, 11, 1))], fiveDay, now);
  assert.deepEqual(s.dots, ['w', 'c', 'r', 'r', 'w', '', '']);
  assert.equal(s.streak, 5);
  // the same week with a 1-rest plan: cardio still keeps it going, the second off day is the miss
  const s1 = pgDayStreak([...hist(noon(2026, 10, 30), noon(2026, 11, 4)), cardio(noon(2026, 11, 1))], weekPlan(6), now);
  assert.deepEqual(s1.dots, ['w', 'c', 'r', '', 'w', '', '']);
  assert.equal(s1.streak, 1);
});

test('a workout and cardio on the same day is a gold check', () => {
  const now = noon(2026, 11, 2); // Wed, trained
  const s = pgDayStreak([...hist(noon(2026, 10, 30), noon(2026, 11, 1) - 3600e3, noon(2026, 11, 2)), cardio(noon(2026, 11, 1))], fiveDay, now);
  assert.deepEqual(s.dots.slice(0, 3), ['w', 'g', 'w']);
  assert.equal(s.streak, 3);
});

test('cardio alone can start a streak, and today with only cardio counts', () => {
  const now = noon(2026, 11, 2); // Wed; Mon 30 Nov and Wed 2 Dec are cardio only, Tue is a rest
  const s = pgDayStreak([cardio(noon(2026, 10, 30)), cardio(noon(2026, 11, 2))], fiveDay, now);
  assert.deepEqual(s.dots.slice(0, 3), ['c', 'r', 'c']);
  assert.equal(s.streak, 3);
});

test('a skipped scheduled cardio day uses a rest, then breaks the streak like a missed workout', () => {
  // liftCardioPlan has allowance 2. Mon W, Tue (cardio day) skipped, Wed W, Thu W, Fri W, Sat (cardio) skipped, Sun W.
  const s = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 2), noon(2026, 11, 3), noon(2026, 11, 4), noon(2026, 11, 6)), liftCardioPlan, noon(2026, 11, 6));
  assert.deepEqual(s.dots, ['w', 'r', 'w', 'w', 'w', 'r', 'w']);
  assert.equal(s.streak, 7);
  // one more skip in the same week (Thu) is a miss
  const s2 = pgDayStreak(hist(noon(2026, 10, 30), noon(2026, 11, 2), noon(2026, 11, 4), noon(2026, 11, 6)), liftCardioPlan, noon(2026, 11, 6));
  assert.deepEqual(s2.dots, ['w', 'r', 'w', 'r', 'w', '', 'w']);
  assert.equal(s2.streak, 1);
});

test('today with nothing logged stays pending even with cardio before it', () => {
  const now = noon(2026, 11, 2); // Wed, nothing yet
  const s = pgDayStreak([...hist(noon(2026, 10, 30)), cardio(noon(2026, 11, 1))], fiveDay, now);
  assert.deepEqual(s.dots.slice(0, 3), ['w', 'c', '']);
  assert.equal(s.streak, 2);
});

test('old history (no kind field) and old plans still work', () => {
  const s = pgDayStreak([{id: 'x', date: noon(2026, 11, 1), exercises: [{name: 'Squat', sets: []}]}], {days: [{name: 'A', exercises: []}]}, noon(2026, 11, 1));
  assert.equal(s.dots[1], 'w');
  assert.equal(s.streak, 1);
});
