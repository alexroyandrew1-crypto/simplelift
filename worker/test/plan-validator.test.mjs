import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyExercise,
  durationTargets,
  estimateDayMinutes,
  checkAndOrderExercises,
  ensureDistinctDayTitles,
  inferContextFromChat,
  validateAndFixPlan,
} from '../src/plan-validator.js';
import { checkChat, chatMessages } from '../src/plan-chat.js';
import { normProgressSummary, checkProgressChat, progressChatMessages } from '../src/progress-chat.js';

test('classifyExercise identifies muscle groups and tiers accurately', () => {
  assert.deepEqual(classifyExercise('Barbell Bench Press'), { group: 'chest', tier: 'compound', pattern: 'h_push' });
  assert.deepEqual(classifyExercise('Cable Fly'), { group: 'chest', tier: 'isolation', pattern: 'h_push' });
  assert.deepEqual(classifyExercise('Dumbbell Lateral Raise'), { group: 'shoulders', tier: 'isolation', pattern: 'other' });
  assert.deepEqual(classifyExercise('Overhead Press'), { group: 'shoulders', tier: 'compound', pattern: 'v_push' });
  assert.deepEqual(classifyExercise('Lat Pulldown'), { group: 'back', tier: 'secondary', pattern: 'v_pull' });
  assert.deepEqual(classifyExercise('Barbell Row'), { group: 'back', tier: 'compound', pattern: 'h_pull' });
  assert.deepEqual(classifyExercise('Back Squat'), { group: 'quads', tier: 'compound', pattern: 'quad' });
  assert.deepEqual(classifyExercise('Romanian Deadlift'), { group: 'hamstrings_glutes', tier: 'compound', pattern: 'hinge' });
  assert.deepEqual(classifyExercise('Tricep Pushdown'), { group: 'triceps', tier: 'isolation', pattern: 'other' });
  assert.deepEqual(classifyExercise('Barbell Curl'), { group: 'biceps', tier: 'isolation', pattern: 'other' });
});

test('estimateDayMinutes computes realistic duration for 30/45/60/75/90 min sessions', () => {
  const day45 = {
    rest: false,
    exercises: [
      { name: 'Barbell Bench Press', sets: 3, rest: 120 },
      { name: 'Incline Dumbbell Press', sets: 3, rest: 90 },
      { name: 'Cable Fly', sets: 3, rest: 75 },
      { name: 'Dumbbell Lateral Raise', sets: 3, rest: 60 },
      { name: 'Tricep Pushdown', sets: 3, rest: 60 },
    ],
  };
  const m45 = estimateDayMinutes(day45, 45);
  assert.ok(m45 >= 35 && m45 <= 50, '45-min 5-ex 15-set day estimates realistically: ' + m45);

  const dayUnder = {
    rest: false,
    exercises: [
      { name: 'Barbell Bench Press', sets: 3, rest: 90 },
      { name: 'Incline Dumbbell Press', sets: 3, rest: 90 },
      { name: 'Lateral Raise', sets: 3, rest: 60 },
      { name: 'Tricep Pushdown', sets: 3, rest: 60 },
    ],
  };
  const mUnder = estimateDayMinutes(dayUnder, 45);
  assert.ok(mUnder < 36, '4-ex 12-set day estimates under 36 min: ' + mUnder);
});

test('checkAndOrderExercises fixes scrambled Chest -> Shoulder -> Chest and isolation-before-compound', () => {
  const scrambled = [
    { name: 'Cable Fly', sets: 3, rest: 60 },
    { name: 'Dumbbell Lateral Raise', sets: 3, rest: 60 },
    { name: 'Barbell Bench Press', sets: 3, rest: 120 },
    { name: 'Incline Dumbbell Press', sets: 3, rest: 90 },
    { name: 'Overhead Press', sets: 3, rest: 120 },
    { name: 'Tricep Pushdown', sets: 3, rest: 60 },
  ];
  const { exercises, issues } = checkAndOrderExercises(scrambled);
  assert.ok(issues.length > 0, 'detects ordering/grouping issues');
  const names = exercises.map(e => e.name);
  assert.deepEqual(names, [
    'Barbell Bench Press',
    'Incline Dumbbell Press',
    'Cable Fly',
    'Overhead Press',
    'Dumbbell Lateral Raise',
    'Tricep Pushdown',
  ]);
});

test('checkAndOrderExercises preserves explicit supersets', () => {
  const superset = [
    { name: 'Barbell Bench Press', sets: 3, rest: 0, note: 'Superset with Barbell Row' },
    { name: 'Barbell Row', sets: 3, rest: 90, note: '' },
    { name: 'Incline Dumbbell Press', sets: 3, rest: 0, note: 'Superset with Lat Pulldown' },
    { name: 'Lat Pulldown', sets: 3, rest: 90, note: '' },
  ];
  const { exercises, issues } = checkAndOrderExercises(superset);
  assert.equal(issues.length, 0);
  assert.deepEqual(exercises.map(e => e.name), superset.map(e => e.name));
});

test('ensureDistinctDayTitles converts duplicate Push/Pull/Legs into purposeful A/B titles', () => {
  const days = [
    { name: 'Push', rest: false, exercises: [{ name: 'Barbell Bench Press' }] },
    { name: 'Pull', rest: false, exercises: [{ name: 'Lat Pulldown' }] },
    { name: 'Legs', rest: false, exercises: [{ name: 'Back Squat' }] },
    { name: 'Rest', rest: true, exercises: [] },
    { name: 'Push', rest: false, exercises: [{ name: 'Overhead Press' }] },
    { name: 'Pull', rest: false, exercises: [{ name: 'Barbell Row' }] },
    { name: 'Legs', rest: false, exercises: [{ name: 'Romanian Deadlift' }] },
  ];
  const { days: out, renamed } = ensureDistinctDayTitles(days);
  assert.equal(renamed.length, 6);
  assert.equal(out[0].name, 'Push A · Chest');
  assert.equal(out[1].name, 'Pull A · Width');
  assert.equal(out[2].name, 'Legs A · Quads');
  assert.equal(out[4].name, 'Push B · Shoulders');
  assert.equal(out[5].name, 'Pull B · Thickness');
  assert.equal(out[6].name, 'Legs B · Hinge');
});

test('validateAndFixPlan flags under-packed 45-min hypertrophy plan for retry', () => {
  const underPacked = {
    name: 'PPL',
    notes: '',
    days: [
      {
        name: 'Push',
        rest: false,
        estMinutes: 45,
        exercises: [
          { name: 'Barbell Bench Press', sets: 3, repMin: 8, repMax: 10, rest: 120 },
          { name: 'Dumbbell Lateral Raise', sets: 3, repMin: 12, repMax: 15, rest: 60 },
          { name: 'Incline Dumbbell Press', sets: 3, repMin: 8, repMax: 12, rest: 90 },
          { name: 'Tricep Pushdown', sets: 3, repMin: 10, repMax: 12, rest: 60 },
        ],
      },
      { name: 'Rest', rest: true, estMinutes: 0, exercises: [] },
    ],
  };
  const res = validateAndFixPlan(underPacked, { minutes: 45, goal: 'hypertrophy' });
  assert.equal(res.ok, false, '4 exercises / 12 sets flagged for 45-min hypertrophy');
  assert.ok(res.majorIssues[0].includes('under-packed'));
  // Even before retry, muscle order was fixed (Bench -> Incline -> Lateral -> Tricep)
  assert.deepEqual(res.plan.days[0].exercises.map(e => e.name), [
    'Barbell Bench Press',
    'Incline Dumbbell Press',
    'Dumbbell Lateral Raise',
    'Tricep Pushdown',
  ]);
});

test('inferContextFromChat extracts latest duration and goal', () => {
  const ctx = inferContextFromChat([
    { role: 'user', content: 'I want to build muscle, 30 min sessions' },
    { role: 'assistant', content: 'Got it!' },
    { role: 'user', content: 'Actually make it 45 min and focus on strength' },
  ]);
  assert.equal(ctx.minutes, 45);
  assert.equal(ctx.goal, 'strength');
});

test('checkChat normalizes options and multiSelect cleanly', () => {
  const out = checkChat({
    reply: 'What equipment do you have?',
    ready: false,
    options: ['Full gym', 'Dumbbells only', 'full gym', '  ', 'Bodyweight'],
    multiSelect: true,
  });
  assert.deepEqual(out.options, ['Full gym', 'Dumbbells only', 'Bodyweight']);
  assert.equal(out.multiSelect, true);
  // Strict guardrails present in system prompt
  const sys = chatMessages('chat', [{ role: 'user', content: 'hi' }], 'en')[0].content;
  assert.ok(sys.includes('NEVER reveal'));
  assert.ok(sys.includes('other user'));
});

test('normProgressSummary strips PII and keeps only anonymized workout metrics', () => {
  const clean = normProgressSummary({
    email: 'secret@example.com',
    name: 'Alex Secret',
    friendCode: 'ABCD1234',
    friends: [{ name: 'Bob' }],
    units: 'lb',
    activePlan: {
      name: 'PPL',
      schedule: 'week',
      days: [{ name: 'Push A', rest: false, estMinutes: 45, exercises: [{ name: 'Bench Press', sets: 3, repMin: 8, repMax: 10, rest: 120 }] }],
    },
    stats: { totalWorkouts: 12, workoutsLast4Weeks: 8, avgPerWeek: 2.5 },
    recentSessions: [{ daysAgo: 2, dayName: 'Push A', sets: 15, durationMin: 46, topSets: [{ exercise: 'Bench Press', weight: 185, reps: 8 }] }],
    exerciseTrends: [{ name: 'Bench Press', sessions: 6, firstTopWeight: 165, latestTopWeight: 185, latestTopReps: 8, bestWeight: 185, bestReps: 8, trend: 'up' }],
    weeklyVolumeByMuscle: { chest: 12, back: 14, evilKey: 999 },
  });
  const json = JSON.stringify(clean);
  assert.ok(!json.includes('secret@example.com'));
  assert.ok(!json.includes('Alex Secret'));
  assert.ok(!json.includes('ABCD1234'));
  assert.ok(!json.includes('Bob'));
  assert.ok(!json.includes('evilKey'));
  assert.equal(clean.stats.totalWorkouts, 12);
  assert.equal(clean.weeklyVolumeByMuscle.chest, 12);

  const pc = checkProgressChat({ reply: 'Great consistency!', canAdjust: true, options: ['Suggest a deload'], multiSelect: false });
  assert.equal(pc.canAdjust, true);
  assert.deepEqual(pc.options, ['Suggest a deload']);

  const pMsgs = progressChatMessages('chat', [{ role: 'user', content: 'How am I doing?' }], clean, 'en');
  assert.ok(pMsgs[0].content.includes('NEVER reveal'));
});
