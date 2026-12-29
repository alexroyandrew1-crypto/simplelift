// Realistic eval inputs for My Bench Pad AI. Each case: id, route, body, and checks on the returned plan.
const lift = (days) => days.filter(d => !d.rest);
const names = (p) => p.days.flatMap(d => (d.exercises || []).map(e => e.name.toLowerCase()));
const basePlan = { name: 'Full Body 3-Day', days: [
  { name: 'Day A', rest: false, exercises: [{ name: 'Barbell Back Squat', sets: 4, repMin: 6, repMax: 8, rest: 180 }, { name: 'Barbell Bench Press', sets: 4, repMin: 6, repMax: 8, rest: 150 }, { name: 'Barbell Row', sets: 3, repMin: 8, repMax: 10, rest: 120 }, { name: 'Plank', sets: 3, repMin: 30, repMax: 45, rest: 60 }] },
  { name: 'Day B', rest: false, exercises: [{ name: 'Deadlift', sets: 3, repMin: 5, repMax: 5, rest: 180 }, { name: 'Overhead Press', sets: 3, repMin: 8, repMax: 10, rest: 120 }, { name: 'Lat Pulldown', sets: 3, repMin: 10, repMax: 12, rest: 90 }, { name: 'Running', sets: 1, repMin: 20, repMax: 20, rest: 0 }] },
  { name: 'Day C', rest: false, exercises: [{ name: 'Goblet Squat', sets: 3, repMin: 10, repMax: 12, rest: 90 }, { name: 'Incline Dumbbell Press', sets: 3, repMin: 8, repMax: 12, rest: 90 }, { name: 'Seated Cable Row', sets: 3, repMin: 10, repMax: 12, rest: 90 }] }] };

export const CASES = [
  { id: 'guided-muscle-4d-full', route: '/ai/plan', body: { answers: { goal: 'muscle', experience: 'intermediate', days: 4, minutes: 60, equipment: ['full'], split: 'upper', schedule: 'week' } },
    checks: { liftingDays: 4 } },
  { id: 'guided-fatloss-3d-bodyweight-30', route: '/ai/plan', body: { answers: { goal: 'fatloss', experience: 'beginner', days: 3, minutes: 30, equipment: ['bodyweight'] } },
    checks: { liftingDays: 3, forbid: ['barbell', 'cable', 'machine', 'dumbbell', 'leg press', 'lat pulldown'] } },
  { id: 'guided-strength-3d-dumbbells-45', route: '/ai/plan', body: { answers: { goal: 'strength', experience: 'beginner', days: 3, minutes: 45, equipment: ['dumbbells'], injuries: 'bad lower back' } },
    checks: { liftingDays: 3, forbid: ['barbell', 'cable', 'machine'] } },
  { id: 'paste-dash-list', route: '/ai/parse', body: { text: 'Push Day\n- Bench Press 4x8\n- Incline DB Press 3x10\n- Shoulder Press 3x10\n- Lateral Raises 3x15\n- Tricep Pushdown 3x12\n\nPull Day\n- Deadlift 3x5\n- Pull ups 4x8\n- Barbell Row 3x8\n- Face pulls 3x15\n- Barbell Curl 3x10' },
    checks: { expect: ['bench press', 'deadlift', 'pull'], minExercises: 10 } },
  { id: 'paste-chat-paragraph', route: '/ai/parse', body: { text: 'hey! here\'s what i do: monday legs - squats 5 sets of 5, lunges 3x12 each leg, leg curl 3x15, calf raises 4x20. wednesday upper - bench 5x5, rows 4x8, ohp 3x8, curls 3x12. friday full body - deadlift 3x5, incline db press 3x10, pulldowns 3x12. rest 2 min between heavy sets' },
    checks: { expect: ['squat', 'deadlift', 'bench'], minDays: 3 } },
  { id: 'paste-table', route: '/ai/parse', body: { text: 'Day | Exercise | Sets | Reps | Rest\nA | Back Squat | 4 | 6-8 | 3 min\nA | Romanian Deadlift | 3 | 8-10 | 2 min\nA | Walking Lunge | 3 | 12 | 90 s\nB | Bench Press | 4 | 6-8 | 3 min\nB | Lat Pulldown | 3 | 10-12 | 90 s\nB | Dumbbell Lateral Raise | 3 | 15 | 60 s' },
    checks: { expect: ['squat', 'romanian', 'bench', 'lateral'], minDays: 2 } },
  { id: 'paste-ocr-noisy', route: '/ai/parse', body: { text: 'W0RKOUT A\nBarbell 8ench Press  4 x 8\nlncline Dumbell Press 3 x 10\nCable Flye 3 x 12\nTricep 0verhead Ext 3 x 12\n\nW0RKOUT B\nLat Pull down 4 x 10\nSeated Cab1e Row 3 x 10\nDumbell Hammer Cur1 3 x 12' },
    checks: { expect: ['bench', 'pulldown', 'row'], minExercises: 7 } },
  { id: 'edit-swap-squats-leg-press', route: '/ai/plan', body: { edit: { instruction: 'swap squats for leg press', plan: basePlan } },
    checks: { expect: ['leg press', 'bench press', 'deadlift'], forbid: ['squat'] } },
  { id: 'edit-make-it-4-days', route: '/ai/plan', body: { edit: { instruction: 'make it 4 days', plan: basePlan } },
    checks: { liftingDays: 4 } },
  { id: 'edit-no-running', route: '/ai/plan', body: { edit: { instruction: 'no running', plan: basePlan } },
    checks: { forbid: ['running', 'run '], expect: ['deadlift', 'squat'] } },
];

export function evaluate(c, plan) {
  const problems = [];
  if (!plan || !Array.isArray(plan.days)) return ['no plan'];
  const L = lift(plan.days), N = names(plan), all = N.join(' | ');
  const k = c.checks || {};
  if (k.liftingDays != null && L.length !== k.liftingDays) problems.push(`lifting days ${L.length}, expected ${k.liftingDays}`);
  if (k.minDays != null && L.length < k.minDays) problems.push(`only ${L.length} lifting days`);
  if (k.minExercises != null && N.length < k.minExercises) problems.push(`only ${N.length} exercises`);
  for (const e of k.expect || []) if (!all.includes(e)) problems.push('missing ' + e);
  for (const f of k.forbid || []) if (all.includes(f)) problems.push('contains ' + f.trim());
  for (const d of L) if (!d.exercises.length) problems.push('empty lifting day');
  return problems;
}
