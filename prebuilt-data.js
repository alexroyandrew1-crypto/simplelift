// Pre-built plans library (static, generated from a grid: goal x equipment x days/week x level x session length).
// No suggested weights anywhere: every exercise has weight ''. Plans are week-based but continuous (no fixed end).
// Classic script: exposes globalThis.Prebuilt. Works in the browser and in Node tests.
(function (G) {
  'use strict';
  const GOALS = ['lose', 'muscle', 'strength', 'general', 'endurance'];
  const EQUIPS = ['full', 'limited', 'body'];
  const DAYS = [2, 3, 4, 5, 6];
  const LEVELS = ['beginner', 'intermediate', 'advanced'];
  const MINS = [20, 30, 45, 60, 90];
  const GOAL_ICON = { lose: '🔥', muscle: '💪', strength: '🏋️', general: '⭐', endurance: '🏃' };
  const EQUIP_ICON = { full: '🏋️', limited: '🏠', body: '🤸' };

  // Movement slots -> exercise choices per equipment, best first. Later entries are the week-to-week variations.
  const POOL = {
    full: {
      squat: ['Barbell Back Squat', 'Goblet Squat', 'Leg Press', 'Front Squat', 'Hack Squat'],
      hpush: ['Barbell Bench Press', 'Dumbbell Bench Press', 'Machine Chest Press', 'Incline Dumbbell Press', 'Incline Barbell Bench Press'],
      hpull: ['Barbell Row', 'Seated Cable Row', 'Dumbbell Row', 'Chest-Supported Dumbbell Row', 'Machine Row'],
      hinge: ['Romanian Deadlift', 'Dumbbell Romanian Deadlift', 'Deadlift', 'Lying Leg Curl'],
      vpush: ['Barbell Overhead Press', 'Seated Dumbbell Shoulder Press', 'Machine Shoulder Press'],
      vpull: ['Lat Pulldown', 'Pull-Up', 'Assisted Pull-Up', 'Chin-Up'],
      lunge: ['Bulgarian Split Squat', 'Dumbbell Lunge', 'Walking Lunge', 'Step-Up'],
      side: ['Dumbbell Lateral Raise', 'Cable Lateral Raise', 'Machine Lateral Raise'],
      rear: ['Face Pull', 'Rear Delt Fly', 'Reverse Pec Deck'],
      curl: ['Dumbbell Curl', 'Barbell Curl', 'Cable Curl', 'Hammer Curl', 'EZ-Bar Curl'],
      tri: ['Triceps Pushdown', 'Overhead Cable Triceps Extension', 'Skull Crusher', 'Dips'],
      core: ['Plank', 'Cable Crunch', 'Hanging Knee Raise', 'Dead Bug', 'Ab Wheel Rollout'],
      calf: ['Standing Calf Raise', 'Seated Calf Raise', 'Dumbbell Calf Raise'],
      glute: ['Hip Thrust', 'Dumbbell Hip Thrust', 'Glute Bridge', 'Cable Pull-Through'],
      fly: ['Cable Crossover', 'Dumbbell Fly', 'Pec Deck'],
      quad: ['Leg Extension', 'Hack Squat', 'Leg Press'],
      ham: ['Lying Leg Curl', 'Seated Leg Curl', 'Nordic Curl']
    },
    limited: {
      squat: ['Goblet Squat', 'Dumbbell Lunge', 'Bulgarian Split Squat'],
      hpush: ['Dumbbell Bench Press', 'Incline Dumbbell Press', 'Push-Up'],
      hpull: ['Dumbbell Row', 'Chest-Supported Dumbbell Row', 'Inverted Row'],
      hinge: ['Dumbbell Romanian Deadlift', 'Glute Bridge', 'Nordic Curl'],
      vpush: ['Seated Dumbbell Shoulder Press', 'Pike Push-Up'],
      vpull: ['Dumbbell Row', 'Chest-Supported Dumbbell Row', 'Pull-Up'],
      lunge: ['Bulgarian Split Squat', 'Dumbbell Lunge', 'Step-Up', 'Walking Lunge'],
      side: ['Dumbbell Lateral Raise', 'Rear Delt Fly'],
      rear: ['Rear Delt Fly'],
      curl: ['Dumbbell Curl', 'Hammer Curl', 'Incline Dumbbell Curl'],
      tri: ['Dumbbell Overhead Triceps Extension', 'Bench Dip', 'Diamond Push-Up'],
      core: ['Plank', 'Dead Bug', 'Bicycle Crunch', 'Hanging Knee Raise'],
      calf: ['Dumbbell Calf Raise', 'Bodyweight Calf Raise'],
      glute: ['Dumbbell Hip Thrust', 'Glute Bridge'],
      fly: ['Dumbbell Fly', 'Push-Up'],
      quad: ['Step-Up', 'Dumbbell Lunge', 'Bodyweight Squat'],
      ham: ['Dumbbell Romanian Deadlift', 'Nordic Curl']
    },
    body: {
      squat: ['Bodyweight Squat', 'Walking Lunge', 'Bulgarian Split Squat'],
      hpush: ['Push-Up', 'Incline Push-Up', 'Diamond Push-Up', 'Dips'],
      hpull: ['Inverted Row', 'Pull-Up', 'Chin-Up'],
      hinge: ['Glute Bridge', 'Nordic Curl', 'Back Extension'],
      vpush: ['Pike Push-Up', 'Dips'],
      vpull: ['Pull-Up', 'Chin-Up', 'Inverted Row'],
      lunge: ['Walking Lunge', 'Bulgarian Split Squat', 'Step-Up'],
      side: ['Pike Push-Up', 'Push-Up'],
      rear: ['Inverted Row', 'Back Extension'],
      curl: ['Chin-Up', 'Inverted Row'],
      tri: ['Diamond Push-Up', 'Bench Dip', 'Dips'],
      core: ['Plank', 'Dead Bug', 'Bicycle Crunch', 'Hanging Knee Raise'],
      calf: ['Bodyweight Calf Raise'],
      glute: ['Glute Bridge', 'Back Extension'],
      fly: ['Push-Up', 'Incline Push-Up'],
      quad: ['Walking Lunge', 'Step-Up', 'Bodyweight Squat'],
      ham: ['Nordic Curl', 'Glute Bridge']
    }
  };
  // Day templates: ordered slots (most important first). Short sessions keep the first few.
  const T = {
    full: ['squat', 'hpush', 'hpull', 'hinge', 'vpush', 'core', 'lunge', 'side', 'calf', 'curl'],
    fullB: ['hinge', 'vpull', 'hpush', 'lunge', 'hpull', 'core', 'glute', 'rear', 'tri', 'calf'],
    fullC: ['squat', 'vpull', 'vpush', 'hinge', 'hpush', 'core', 'lunge', 'curl', 'tri', 'side'],
    upper: ['hpush', 'hpull', 'vpush', 'vpull', 'side', 'curl', 'tri', 'rear', 'fly', 'core'],
    upperB: ['vpush', 'vpull', 'hpush', 'hpull', 'rear', 'tri', 'curl', 'side', 'fly', 'core'],
    lower: ['squat', 'hinge', 'lunge', 'glute', 'ham', 'calf', 'core', 'quad', 'hinge', 'core'],
    lowerB: ['hinge', 'squat', 'glute', 'lunge', 'quad', 'core', 'calf', 'ham', 'lunge', 'core'],
    push: ['hpush', 'vpush', 'fly', 'side', 'tri', 'hpush', 'tri', 'core', 'side', 'vpush'],
    pull: ['hpull', 'vpull', 'rear', 'curl', 'hpull', 'vpull', 'curl', 'core', 'rear', 'ham'],
    legs: ['squat', 'hinge', 'lunge', 'ham', 'calf', 'glute', 'core', 'quad', 'lunge', 'core']
  };
  const SPLIT = {
    2: [['Full Body A', 'full'], ['Full Body B', 'fullB']],
    3: [['Full Body A', 'full'], ['Full Body B', 'fullB'], ['Full Body C', 'fullC']],
    4: [['Upper A', 'upper'], ['Lower A', 'lower'], ['Upper B', 'upperB'], ['Lower B', 'lowerB']],
    5: [['Upper', 'upper'], ['Lower', 'lower'], ['Push', 'push'], ['Pull', 'pull'], ['Legs', 'legs']],
    6: [['Push A', 'push'], ['Pull A', 'pull'], ['Legs A', 'legs'], ['Push B', 'push'], ['Pull B', 'pull'], ['Legs B', 'legs']]
  };
  const SPLIT_LABEL = { 2: 'Full Body', 3: 'Full Body', 4: 'Upper / Lower', 5: 'Upper Lower + PPL', 6: 'Push Pull Legs' };
  const WEEK = { 2: 'WRRWRRR', 3: 'WRWRWRR', 4: 'WWRWWRR', 5: 'WWWRWWR', 6: 'WWWWWWR' };
  const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  // Style word used in names, by goal and level, so plans of the same goal read differently.
  const STYLE = {
    lose: { beginner: 'Fat Loss', intermediate: 'Lean Machine', advanced: 'Cut & Condition' },
    muscle: { beginner: 'Muscle Builder', intermediate: 'Hypertrophy', advanced: 'Mass Builder' },
    strength: { beginner: 'Strength Foundations', intermediate: 'Strength Builder', advanced: 'Strength Peak' },
    general: { beginner: 'Fit Start', intermediate: 'Total Fitness', advanced: 'Athletic Fitness' },
    endurance: { beginner: 'Muscular Endurance', intermediate: 'Conditioning', advanced: 'Endurance Athlete' }
  };
  const EQUIP_LABEL = { full: 'Full Gym', limited: 'Limited Gym', body: 'Bodyweight' };
  const GOAL_LABEL = { lose: 'Lose weight', muscle: 'Build muscle', strength: 'Get stronger', general: 'General fitness', endurance: 'Endurance' };
  const LEVEL_LABEL = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
  const MINS_LABEL = { 20: '20 min', 30: '30 min', 45: '45 min', 60: '1 hr', 90: '1.5 hr' };

  const COUNT = { 20: 3, 30: 4, 45: 5, 60: 6, 90: 8 };
  function exCount(mins, level) {
    let n = COUNT[mins] || 5;
    if (level === 'beginner' && mins >= 45) n -= 1;
    if (level === 'advanced' && mins >= 45) n += 1;
    return Math.max(3, n);
  }
  function setsFor(mins, level, compound) {
    let s = mins <= 20 ? 2 : mins >= 90 ? 4 : 3;
    if (level === 'advanced' && mins >= 45) s += 1;
    if (level === 'beginner' && !compound && mins >= 60) s = Math.max(2, s - 1);
    return Math.min(5, s);
  }
  // [compound lo, hi, isolation lo, hi]
  const REPS = { lose: [10, 12, 12, 15], muscle: [8, 12, 10, 15], strength: [4, 6, 8, 10], general: [8, 12, 10, 15], endurance: [15, 20, 15, 20] };
  const REST = { lose: [75, 45], muscle: [120, 60], strength: [180, 90], general: [90, 60], endurance: [60, 40] };
  const COMPOUND = /Squat|Press|Row|Deadlift|Pull-Up|Chin-Up|Lunge|Dips|Step-Up|Hip Thrust|Push-Up|Pulldown/;

  const uid = () => (typeof Store !== 'undefined' && Store.uid ? Store.uid() : Math.random().toString(36).slice(2, 10));

  // null when every choice for this slot is already in the day (small bodyweight pools): the slot is skipped.
  function pickName(equip, slot, week, offset, used) {
    const list = POOL[equip][slot] || POOL[equip].core;
    for (let k = 0; k < list.length; k++) {
      const nm = list[(offset + (week - 1) + k) % list.length];
      if (!used.has(nm)) return nm;
    }
    return null;
  }

  // Build the days of a plan for a given week (1-based). Week 1 is the base; later weeks rotate light variations.
  function buildDays(p, week) {
    week = Math.max(1, week | 0 || 1);
    const split = SPLIT[p.days], pat = WEEK[p.days];
    const n = exCount(p.mins, p.level), out = [];
    let wi = 0;
    for (let i = 0; i < 7; i++) {
      if (pat[i] === 'R') { out.push({ id: uid(), name: WD[i] + ' · Rest', rest: true, exercises: [] }); continue; }
      const [dn, tpl] = split[wi];
      const slots = T[tpl], used = new Set(), ex = [];
      for (let s = 0; s < slots.length && ex.length < n; s++) {
        const slot = slots[s];
        // second use of the same slot in one day starts from the next choice
        const offset = wi + slots.slice(0, s).filter(x => x === slot).length;
        const name = pickName(p.equip, slot, week, offset, used);
        if (!name) continue;
        used.add(name);
        const compound = COMPOUND.test(name) && name !== 'Plank';
        const R = REPS[p.goal], rest = REST[p.goal];
        const plank = name === 'Plank';
        ex.push({
          id: uid(), name,
          sets: setsFor(p.mins, p.level, compound),
          repMin: plank ? 30 : compound ? R[0] : R[2],
          repMax: plank ? 60 : compound ? R[1] : R[3],
          weight: '',
          rest: plank ? 45 : compound ? rest[0] : rest[1],
          note: plank ? 'Seconds, not reps' : ''
        });
      }
      out.push({ id: uid(), name: dn, rest: false, exercises: ex });
      wi++;
    }
    return out;
  }

  function planName(goal, equip, days, level) {
    return STYLE[goal][level] + ' ' + SPLIT_LABEL[days] + ' – ' + EQUIP_LABEL[equip] + ', ' + days + ' days';
  }

  let LIB = null;
  function library() {
    if (LIB) return LIB;
    LIB = [];
    // Not every cell of the grid exists (a real library has gaps), so some answers land on "Closest matches".
    // Session length follows the level, with short and long options where they make sense.
    const add = (goal, equip, days, level, mins) => LIB.push({ id: [goal, equip, days, level, mins].join('-'), goal, equip, days, level, mins, name: planName(goal, equip, days, level) + ' · ' + MINS_LABEL[mins] });
    for (const goal of GOALS) for (const equip of EQUIPS) for (const days of DAYS) for (const level of LEVELS) {
      const gi = GOALS.indexOf(goal), base = { beginner: 30, intermediate: 45, advanced: 60 }[level];
      add(goal, equip, days, level, base);
      if (level === 'beginner' && days <= 4) add(goal, equip, days, level, 45);
      if (level === 'beginner' && days <= 3 && equip !== 'full') add(goal, equip, days, level, 20);
      if (level === 'intermediate' && (gi + days) % 2 === 0) add(goal, equip, days, level, 60);
      if (level === 'intermediate' && days <= 3 && goal !== 'strength') add(goal, equip, days, level, 30);
      if (level === 'advanced' && days >= 4) add(goal, equip, days, level, 90);
      if (level === 'advanced' && days <= 3) add(goal, equip, days, level, 45);
    }
    return LIB;
  }
  const byId = id => library().find(p => p.id === id) || null;

  // ---- matching ----
  const KEYS = ['goal', 'equip', 'days', 'level', 'mins'];
  const isAny = v => v == null || v === '' || v === 'any';
  function normAnswers(a) {
    a = a || {};
    const o = {};
    for (const k of KEYS) { let v = a[k]; if (!isAny(v) && (k === 'days' || k === 'mins')) v = +v; o[k] = isAny(v) ? 'any' : v; }
    return o;
  }
  function matches(p, a) {
    a = normAnswers(a);
    return KEYS.every(k => a[k] === 'any' || p[k] === a[k]);
  }
  function filter(a, lib) { return (lib || library()).filter(p => matches(p, a)); }

  const LVL_I = { beginner: 0, intermediate: 1, advanced: 2 };
  const MIN_I = { 20: 0, 30: 1, 45: 2, 60: 3, 90: 4 };
  const EQ_I = { body: 0, limited: 1, full: 2 };
  function distance(p, a) {
    a = normAnswers(a);
    let d = 0;
    if (a.goal !== 'any' && p.goal !== a.goal) d += 100;
    if (a.equip !== 'any' && p.equip !== a.equip) d += 30 + 5 * Math.abs(EQ_I[p.equip] - EQ_I[a.equip]);
    if (a.days !== 'any' && p.days !== a.days) d += 8 * Math.abs(p.days - a.days);
    if (a.level !== 'any' && p.level !== a.level) d += 10 * Math.abs(LVL_I[p.level] - LVL_I[a.level]);
    if (a.mins !== 'any' && p.mins !== a.mins) d += 6 * Math.abs(MIN_I[p.mins] - MIN_I[a.mins]);
    return d;
  }
  // differences between a plan and the answers: [{key, want, got}]
  function diffs(p, a) {
    a = normAnswers(a);
    return KEYS.filter(k => a[k] !== 'any' && p[k] !== a[k]).map(k => ({ key: k, want: a[k], got: p[k] }));
  }
  // Exact matches, or the closest plans (sorted by distance) when nothing fits every answer.
  function search(a, lib) {
    lib = lib || library();
    const exact = filter(a, lib);
    if (exact.length) return { exact: true, plans: exact };
    const scored = lib.map(p => ({ p, d: distance(p, a) })).sort((x, y) => x.d - y.d || x.p.days - y.p.days || x.p.mins - y.p.mins);
    const best = scored.length ? scored[0].d : 0;
    const close = scored.filter(x => x.d <= best + 24).slice(0, 6).map(x => x.p);
    return { exact: false, plans: close };
  }

  // ---- week progress on a started plan (plan.pb = {id, week, sig, nudgeOff}) ----
  const sigOf = days => JSON.stringify((days || []).map(d => [d.name, !!d.rest, (d.exercises || []).map(e => [e.name, +e.sets, +e.repMin, +e.repMax])]));
  function materialize(meta, week) {
    const days = buildDays(meta, week);
    return { days, sig: sigOf(days) };
  }
  // Carry the user's own weights over to the same exercise in the new week.
  function carryWeights(oldDays, newDays) {
    const w = new Map();
    (oldDays || []).forEach(d => (d.exercises || []).forEach(e => { if (e.weight !== '' && e.weight != null && !w.has(e.name)) w.set(e.name, e.weight); }));
    newDays.forEach(d => (d.exercises || []).forEach(e => { if (w.has(e.name)) e.weight = w.get(e.name); }));
    return newDays;
  }
  const customized = plan => !!(plan && plan.pb && (!plan.pb.sig || sigOf(plan.days) !== plan.pb.sig));
  function nextWeek(plan) {
    if (!plan || !plan.pb) return plan;
    const meta = byId(plan.pb.id);
    const week = (plan.pb.week | 0 || 1) + 1;
    if (meta && !customized(plan)) {
      const m = materialize(meta, week);
      plan.days = carryWeights(plan.days, m.days);
      plan.pb.sig = m.sig;
    }
    plan.pb.week = week;
    return plan;
  }
  function repeatWeek(plan) { return plan; } // same week again: nothing changes, the counter stays
  // Nudge weeks: 8, 12, then every 8 weeks (20, 28, ...).
  function nudgeDue(plan) {
    if (!plan || !plan.pb) return false;
    const w = plan.pb.week | 0;
    const due = w === 8 || (w >= 12 && (w - 12) % 8 === 0);
    return due && (plan.pb.nudgeOff | 0) < w;
  }
  // "Try a variation": rotate this week's exercises to the next variation, keeping the user's weights where the exercise stays.
  function variation(plan) {
    if (!plan || !plan.pb) return plan;
    const meta = byId(plan.pb.id); if (!meta) return plan;
    const m = materialize(meta, (plan.pb.week | 0 || 1) + 1);
    plan.days = carryWeights(plan.days, m.days);
    plan.pb.sig = m.sig;
    return plan;
  }

  // A Store-shaped plan for a library entry, at week 1.
  function toPlan(meta, week) {
    week = week || 1;
    const m = materialize(meta, week);
    return { id: uid(), name: meta.name.slice(0, 60), created: Date.now(), next: 0, schedule: 'week', days: m.days,
      pb: { id: meta.id, week, sig: m.sig, nudgeOff: 0 } };
  }

  G.Prebuilt = { GOALS, EQUIPS, DAYS, LEVELS, MINS, GOAL_ICON, EQUIP_ICON, GOAL_LABEL, EQUIP_LABEL, LEVEL_LABEL, MINS_LABEL, KEYS,
    library, byId, normAnswers, matches, filter, distance, diffs, search, buildDays, sigOf, customized, nextWeek, repeatWeek, nudgeDue, variation, toPlan, exCount };
})(typeof globalThis !== 'undefined' ? globalThis : this);
