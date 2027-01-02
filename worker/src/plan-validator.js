// Deterministic science-based validator and normalizer for AI-generated/edited workout plans.
// Pure functions, zero external dependencies.

const GROUP_PRIORITY = {
  quads: 1,
  hamstrings_glutes: 2,
  chest: 3,
  back: 4,
  shoulders: 5,
  biceps: 6,
  triceps: 7,
  calves: 8,
  core: 9,
  other: 10,
};

const TIER_RANK = { compound: 0, secondary: 1, isolation: 2 };

// Order matters: more specific patterns come before broader ones.
const RULES = [
  // Hamstrings & Glutes (before Biceps so "leg curl" / "hamstring curl" never matches generic "curl")
  [/\b(romanian\s*deadlift|rdl|stiff[- ]?leg\s*deadlift|conventional\s*deadlift|sumo\s*deadlift|trap\s*bar\s*deadlift|deadlift|good\s*mornings?)\b/i, 'hamstrings_glutes', 'compound', 'hinge'],
  [/\b(hip\s*thrusts?|glute\s*bridges?|back\s*extensions?|hyperextensions?|45[- ]?degree\s*back|reverse\s*hyper|kettlebell\s*swings?)\b/i, 'hamstrings_glutes', 'secondary', 'hinge'],
  [/\b(leg\s*curls?|hamstring\s*curls?|nordic\s*curls?|glute\s*kickbacks?|hip\s*abduction|hip\s*adduction|cable\s*pull[- ]?through)\b/i, 'hamstrings_glutes', 'isolation', 'hinge'],

  // Triceps (before Shoulders so "overhead tricep extension" matches triceps, not overhead press)
  [/\b(triceps?|pushdowns?|pressdowns?|skull\s*crushers?|overhead\s*(?:dumbbell\s*|db\s*|cable\s*|rope\s*)?(?:tricep\s*)?extensions?|french\s*press|kickbacks?|jm\s*press)\b/i, 'triceps', 'isolation', 'other'],
  [/\b(close[- ]?grip\s*bench|bench\s*dips?|tricep\s*dips?)\b/i, 'triceps', 'secondary', 'h_push'],

  // Biceps
  [/\b(biceps?|hammer\s*curls?|preacher\s*curls?|incline\s*curls?|bayesian\s*curls?|ez[- ]?bar\s*curls?|barbell\s*curls?|dumbbell\s*curls?|cable\s*curls?|concentration\s*curls?|spider\s*curls?|reverse\s*curls?|wrist\s*curls?|curls?)\b/i, 'biceps', 'isolation', 'other'],

  // Calves
  [/\b(calf|calves|soleus|tibialis)\b/i, 'calves', 'isolation', 'other'],

  // Core
  [/\b(planks?|crunchs?|crunches|sit[- ]?ups?|leg\s*raises?|knee\s*raises?|ab\s*wheel|rollouts?|pallof|woodchops?|russian\s*twists?|dead\s*bugs?|hollow\s*holds?|side\s*bends?|cable\s*crunches?|hanging\s*leg)\b/i, 'core', 'isolation', 'other'],

  // Quads (check specific secondary variations like goblet/split squat before generic squat)
  [/\b(leg\s*extensions?|quad\s*extensions?)\b/i, 'quads', 'isolation', 'quad'],
  [/\b(leg\s*press|bulgarian\s*split|split\s*squats?|lunges?|step[- ]?ups?|goblet\s*squats?|smith\s*squats?|v[- ]?squat|sissy\s*squats?)\b/i, 'quads', 'secondary', 'quad'],
  [/\b(back\s*squats?|front\s*squats?|barbell\s*squats?|box\s*squats?|safety\s*bar\s*squats?|hack\s*squats?|pendulum\s*squats?|belt\s*squats?|squats?)\b/i, 'quads', 'compound', 'quad'],

  // Shoulders
  [/\b(overhead\s*(?:barbell\s*|bb\s*|standing\s*)?press|military\s*press|barbell\s*shoulder\s*press|standing\s*press|ohp|push\s*press)\b/i, 'shoulders', 'compound', 'v_push'],
  [/\b(overhead\s*(?:dumbbell|db|seated|machine|smith|kettlebell|kb)\s*press|shoulder\s*press|arnold\s*press|landmine\s*press|seated\s*dumbbell\s*press|machine\s*shoulder\s*press|upright\s*rows?)\b/i, 'shoulders', 'secondary', 'v_push'],
  [/\b(lateral\s*raises?|side\s*raises?|front\s*raises?|rear\s*delt|reverse\s*flye?s?|reverse\s*pec|face\s*pulls?|y[- ]?raises?|lu\s*raises?|shrugs?)\b/i, 'shoulders', 'isolation', 'other'],

  // Chest (check flyes/pec deck BEFORE incline dumbbell so "Incline Dumbbell Flyes" is isolation, not secondary!)
  [/\b(pec\s*deck|chest\s*flye?s?|cable\s*flye?s?|dumbbell\s*flye?s?|incline\s*(?:dumbbell\s*|db\s*)?flye?s?|cable\s*crossovers?|fly|flye|flyes|flies)\b/i, 'chest', 'isolation', 'h_push'],
  [/\b(barbell\s*bench|flat\s*bench|bench\s*press|incline\s*barbell\s*bench|decline\s*bench)\b/i, 'chest', 'compound', 'h_push'],
  [/\b(incline\s*dumbbell|dumbbell\s*bench|chest\s*press|machine\s*press|floor\s*press|weighted\s*dips?|chest\s*dips?|dips?|push[- ]?ups?|svend\s*press)\b/i, 'chest', 'secondary', 'h_push'],

  // Back
  [/\b(pull[- ]?up|chin[- ]?up|barbell\s*row|pendlay\s*row|bent[- ]?over\s*row|t[- ]?bar\s*row)\b/i, 'back', 'compound', 'h_pull'],
  [/\b(lat\s*pulldown|pulldown|seated\s*cable\s*row|cable\s*row|chest[- ]?supported\s*row|dumbbell\s*row|one[- ]?arm\s*row|single[- ]?arm\s*row|machine\s*row|seal\s*row|meadows\s*row|inverted\s*row|\brow\b)\b/i, 'back', 'secondary', 'h_pull'],
  [/\b(straight[- ]?arm\s*pulldown|pullover|lat\s*prayer)\b/i, 'back', 'isolation', 'v_pull'],
];

export function classifyExercise(name) {
  const raw = String(name || '').split(/\s+or\s+/i)[0].trim();
  for (const [re, group, tier, pattern] of RULES) {
    if (re.test(raw)) {
      let pat = pattern;
      if (group === 'back' && /pull[- ]?up|chin[- ]?up|pulldown/i.test(raw)) pat = 'v_pull';
      return { group, tier, pattern: pat };
    }
  }
  return { group: 'other', tier: 'secondary', pattern: 'other' };
}

export function isExplicitSuperset(ex) {
  if (!ex || typeof ex !== 'object') return false;
  return ex.rest === 0 || /\b(superset|super\s*set|ss\b|pair\s*with)\b/i.test(String(ex.note || ''));
}

export function durationTargets(minutes, goal = 'hypertrophy') {
  const m = Number.isFinite(+minutes) && +minutes > 0 ? +minutes : 45;
  const isStrength = /strength|power|strong|heavy|1rm/i.test(String(goal || ''));
  if (m <= 35) return isStrength ? { minEx: 3, maxEx: 4, minSets: 10, maxSets: 13 } : { minEx: 4, maxEx: 5, minSets: 11, maxSets: 15 };
  if (m <= 52) return isStrength ? { minEx: 4, maxEx: 5, minSets: 13, maxSets: 17 } : { minEx: 5, maxEx: 6, minSets: 15, maxSets: 19 };
  if (m <= 67) return isStrength ? { minEx: 5, maxEx: 6, minSets: 16, maxSets: 21 } : { minEx: 6, maxEx: 7, minSets: 18, maxSets: 24 };
  if (m <= 82) return isStrength ? { minEx: 6, maxEx: 7, minSets: 19, maxSets: 25 } : { minEx: 7, maxEx: 8, minSets: 22, maxSets: 28 };
  return isStrength ? { minEx: 6, maxEx: 8, minSets: 22, maxSets: 28 } : { minEx: 7, maxEx: 9, minSets: 25, maxSets: 31 };
}

// v52: duration targeting. The app shows each day's estMinutes, which is estimateDayMinutes() below, so the AI is guided
// and checked with that same number. A training day should land within the window [floor, target]: close to the chosen
// length (no more than ~12%, and at least 6 min, under it) and never over it. Nothing is padded or trimmed afterwards;
// the AI is steered by the prompt budget and, if needed, one retry.
export function durationFloor(minutes) {
  const m = Number.isFinite(+minutes) && +minutes > 0 ? +minutes : 45;
  return Math.max(1, m - Math.max(6, Math.round(m * 0.12)));
}

const BUDGET_RESTS = {
  longer: n => Array.from({ length: n }, (_, i) => (i < Math.ceil(n / 3) ? 150 : i < Math.ceil((2 * n) / 3) ? 105 : 75)),
  shorter: n => Array.from({ length: n }, (_, i) => (i < Math.ceil(n / 3) ? 120 : i < Math.ceil((2 * n) / 3) ? 90 : 60)),
  strength: n => Array.from({ length: n }, (_, i) => (i < Math.ceil(n / 2) ? 210 : 120)),
};
function budgetCandidates(minutes, profile) {
  const out = [];
  for (let nEx = 2; nEx <= 14; nEx++) {
    const rests = BUDGET_RESTS[profile](nEx);
    for (let fours = 0; fours <= nEx; fours++) {
      const sets = Array.from({ length: nEx }, (_, i) => (i < nEx - fours ? 3 : 4));
      const est = estimateDayMinutes({ exercises: sets.map((s, i) => ({ name: 'x', sets: s, rest: rests[i] })) }, minutes);
      out.push({ nEx, sets: sets.reduce((a, b) => a + b, 0), est });
    }
  }
  return out;
}
const span = (list, k) => [Math.min(...list.map(c => c[k])), Math.max(...list.map(c => c[k]))];

// Exercise / working-set budget per training day that lands inside the duration window with normal rest times.
export function durationBudget(minutes, goal = 'hypertrophy') {
  const m = Number.isFinite(+minutes) && +minutes > 0 ? +minutes : 45;
  const floor = durationFloor(m);
  const isStrength = /strength|power|strong|heavy|1rm/i.test(String(goal || ''));
  let ok;
  if (isStrength) ok = budgetCandidates(m, 'strength').filter(c => c.est <= m && c.est >= floor);
  else {
    const longer = budgetCandidates(m, 'longer'), shorter = budgetCandidates(m, 'shorter');
    ok = longer.filter((c, i) => c.est <= m && shorter[i].est >= floor);
  }
  if (!ok.length) { // very short or very long targets: fall back to the closest candidates that do not go over
    const all = budgetCandidates(m, isStrength ? 'strength' : 'longer').filter(c => c.est <= m);
    ok = all.length ? all.filter(c => c.est === Math.max(...all.map(x => x.est))) : budgetCandidates(m, 'shorter').slice(0, 1);
  }
  const [minEx, maxEx] = span(ok, 'nEx'), [minSets, maxSets] = span(ok, 'sets');
  return { minutes: m, floor, minEx, maxEx, minSets, maxSets };
}

const ESTIMATE_FORMULA =
  'The app estimates a training day as: warm-up (4 min for sessions up to 35 min, 7 min for 75 min or more, otherwise 5 min) + 40 s per working set + the rest seconds between sets of the same exercise + 90 s to move to the next exercise (30 s inside a superset). ';

const range = (a, b) => (a === b ? String(a) : a + '-' + b);
function budgetText(b) {
  return range(b.minEx, b.maxEx) + ' exercises and ' + range(b.minSets, b.maxSets) + ' working sets per training day';
}

// Prompt text for one known target duration.
export function durationGuide(minutes, goal) {
  const m = Number.isFinite(+minutes) && +minutes > 0 ? +minutes : null;
  if (!m) return durationGuideTable();
  const h = durationBudget(m, 'hypertrophy'), s = durationBudget(m, 'strength');
  return 'SESSION LENGTH ' + m + ' MIN: ' + ESTIMATE_FORMULA +
    'Size every training day so this estimate is between ' + h.floor + ' and ' + m + ' min, as close to ' + m + ' as possible, and NEVER over ' + m + ' min. ' +
    'Guide: ' + budgetText(h) + ' (hypertrophy / general / lean, higher reps), or ' + budgetText(s) + ' (strength, longer rests). ' +
    'Mostly 3 sets per exercise, 4 on the main compounds when needed to fill the time. Keep normal rest times; do not cut rest short or add filler exercises just to change the estimate. ';
}

// Prompt text when the target duration is only known from the conversation or edit request.
export function durationGuideTable() {
  const rows = [30, 45, 50, 60, 75, 90].map(m => {
    const h = durationBudget(m, 'hypertrophy'), s = durationBudget(m, 'strength');
    return m + ' min: aim ' + h.floor + '-' + m + ' min, ' + range(h.minEx, h.maxEx) + ' ex / ' + range(h.minSets, h.maxSets) + ' sets (strength ' + range(s.minEx, s.maxEx) + ' ex / ' + range(s.minSets, s.maxSets) + ' sets)';
  });
  return 'SESSION LENGTH: ' + ESTIMATE_FORMULA +
    'Size every training day so this estimate is close to the requested session length and NEVER over it. ' + rows.join('; ') + '. ' +
    'For other lengths, scale between these rows. Keep normal rest times; do not cut rest short or add filler exercises just to change the estimate. ';
}

export function estimateDayMinutes(day, requestedMin) {
  const exs = Array.isArray(day && day.exercises) ? day.exercises : [];
  if (!exs.length || (day && day.rest)) return 0;
  const req = Number.isFinite(+requestedMin) && +requestedMin > 0 ? +requestedMin : 45;
  const warmupMin = req <= 35 ? 4 : req >= 75 ? 7 : 5;
  let sec = 0;
  for (let i = 0; i < exs.length; i++) {
    const e = exs[i];
    const sets = Math.max(1, Math.min(10, Math.round(+e.sets) || 3));
    const rest = Math.max(0, Math.min(600, Math.round(e.rest == null ? 90 : +e.rest)));
    sec += sets * 40;
    if (sets > 1) sec += (sets - 1) * rest;
    if (i < exs.length - 1) {
      sec += isExplicitSuperset(e) ? 30 : 90;
    }
  }
  return Math.max(15, Math.min(180, Math.round(warmupMin + sec / 60)));
}

export function checkAndOrderExercises(exercises) {
  const list = Array.isArray(exercises) ? exercises.slice() : [];
  if (list.length <= 1) return { exercises: list, issues: [] };
  const hasSuperset = list.some(isExplicitSuperset);
  const meta = list.map((e, idx) => ({ e, idx, ...classifyExercise(e.name) }));
  const issues = [];

  // Detect split muscle groups (e.g. Chest -> Shoulders -> Chest) when not explicit supersets.
  if (!hasSuperset) {
    const seenGroups = new Set();
    let prevGroup = null;
    for (const item of meta) {
      if (item.group === 'other') continue;
      if (item.group !== prevGroup) {
        if (seenGroups.has(item.group)) {
          issues.push('split_group:' + item.group);
        }
        seenGroups.add(item.group);
        prevGroup = item.group;
      }
    }
    // Detect isolation-before-compound within the same muscle group.
    const worstRankByGroup = {};
    for (const item of meta) {
      if (item.group === 'other') continue;
      const r = TIER_RANK[item.tier] ?? 1;
      if (worstRankByGroup[item.group] != null && r < worstRankByGroup[item.group]) {
        issues.push('order:' + item.group);
      }
      worstRankByGroup[item.group] = Math.max(worstRankByGroup[item.group] ?? -1, r);
    }
  }

  if (!issues.length || hasSuperset) {
    return { exercises: list, issues };
  }

  // Deterministic safe reorder: preserve order of first appearance of each muscle group,
  // but ensure compound-bearing groups come before pure isolation/accessory groups (e.g. biceps/triceps/calves/core)
  // if an accessory group accidentally led the day, and sort compound -> secondary -> isolation inside each group.
  const groupOrder = [];
  const byGroup = new Map();
  for (const item of meta) {
    if (!byGroup.has(item.group)) {
      byGroup.set(item.group, []);
      groupOrder.push(item.group);
    }
    byGroup.get(item.group).push(item);
  }
  const hasCompound = g => byGroup.get(g).some(x => x.tier === 'compound');
  const hasSecondary = g => byGroup.get(g).some(x => x.tier === 'secondary');
  const firstIdx = g => byGroup.get(g)[0].idx;

  groupOrder.sort((a, b) => {
    const aPureIso = !hasCompound(a) && !hasSecondary(a);
    const bPureIso = !hasCompound(b) && !hasSecondary(b);
    if (aPureIso !== bPureIso) return aPureIso ? 1 : -1;
    // Keep major compound groups before pure small-muscle groups if both exist
    const aSmall = a === 'biceps' || a === 'triceps' || a === 'calves' || a === 'core';
    const bSmall = b === 'biceps' || b === 'triceps' || b === 'calves' || b === 'core';
    if (aSmall !== bSmall) return aSmall ? 1 : -1;
    return firstIdx(a) - firstIdx(b) || (GROUP_PRIORITY[a] - GROUP_PRIORITY[b]);
  });

  const reordered = [];
  for (const g of groupOrder) {
    const items = byGroup.get(g).slice().sort((a, b) => (TIER_RANK[a.tier] - TIER_RANK[b.tier]) || (a.idx - b.idx));
    for (const it of items) reordered.push(it.e);
  }
  return { exercises: reordered, issues };
}

function dayFocusLabel(day) {
  const exs = Array.isArray(day && day.exercises) ? day.exercises : [];
  if (!exs.length) return '';
  const lead = classifyExercise(exs[0].name);
  const name0 = String(exs[0].name || '');
  if (lead.group === 'chest') return /incline/i.test(name0) ? 'Upper Chest' : 'Chest';
  if (lead.group === 'shoulders') return 'Shoulders';
  if (lead.group === 'back') return lead.pattern === 'v_pull' ? 'Width' : 'Thickness';
  if (lead.group === 'quads') return 'Quads';
  if (lead.group === 'hamstrings_glutes') return 'Hinge';
  if (lead.group === 'biceps' || lead.group === 'triceps') return 'Arms';
  return '';
}

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

export function ensureDistinctDayTitles(days) {
  const out = (Array.isArray(days) ? days : []).map(d => ({ ...d }));
  const normBase = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const counts = new Map();
  for (const d of out) {
    if (d.rest) continue;
    const k = normBase(d.name);
    if (!k) continue;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const seen = new Map();
  const renamed = [];
  for (const d of out) {
    if (d.rest) continue;
    const k = normBase(d.name);
    if (!k || (counts.get(k) || 0) < 2) continue;
    const idx = seen.get(k) || 0;
    seen.set(k, idx + 1);
    const letter = LETTERS[idx] || String(idx + 1);
    const focus = dayFocusLabel(d);
    const base = String(d.name || '').trim().slice(0, 22);
    d.name = (focus ? base + ' ' + letter + ' · ' + focus : base + ' ' + letter).slice(0, 40);
    renamed.push(d.name);
  }
  return { days: out, renamed };
}

const DAY_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, twice: 2, once: 1 };
const DAY_NUM = '(?:[1-7]|one|two|three|four|five|six|seven)';
const dayNumber = v => DAY_WORDS[String(v).toLowerCase()] || Number(v);

function negatedAt(txt, index) {
  const before = txt.slice(0, index).split(/[.!?;,\n]|\bbut\b|\bactually\b/i).pop();
  return /(?:\b(?:not|no|avoid|without|instead of|rather than|don['’]t want|do not want|don['’]t like|do not like|no longer)\b(?:\s+(?:a|an|the|to|do|doing|use|using|want|any|more|be|am|i['’]m))*\s*)$/i.test(before);
}

// Latest non-negated match within a message, so corrections in the same message work.
function lastMatch(txt, patterns) {
  let best = null;
  for (const [pattern, value] of patterns) {
    const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g');
    for (const m of txt.matchAll(re)) {
      if (negatedAt(txt, m.index)) continue;
      const v = typeof value === 'function' ? value(m) : value;
      if (v == null) continue;
      if (!best || m.index >= best.index) best = { index: m.index, value: v };
    }
  }
  return best ? best.value : null;
}

function chatDays(txt, question) {
  const patterns = [
    [new RegExp('\\b(' + DAY_NUM + ')\\s*[- ]?\\s*(?:(?:training|lifting|workout|gym|exercise)\\s+)?(?:days?|sessions?|workouts?)\\b(?!\\s*(?:ago|off|of rest|rest))', 'gi'),
      m => dayNumber(m[1])],
    [new RegExp('\\b(' + DAY_NUM + ')\\s*(?:x|times?)\\s*(?:a|per|/|each|every)?\\s*(?:week|weekly|wk)\\b', 'gi'), m => dayNumber(m[1])],
    [new RegExp('\\b(?:train|training|lift|lifting|workout|work out|go to the gym)\\s+(' + DAY_NUM + ')\\s+times\\b', 'gi'), m => dayNumber(m[1])],
    [/\b(twice|once)\s*(?:a|per|each|every)?\s*(?:week|weekly)\b/gi, m => dayNumber(m[1])],
    [/\b(?:every day|everyday|daily)\b/gi, 7],
  ];
  // Remove unrelated day counts before matching training frequency.
  const cleaned = txt.replace(new RegExp('\\b' + DAY_NUM + '\\s+(?:rest|recovery|off)\\s+days?\\b', 'gi'), ' ');
  const found = lastMatch(cleaned, patterns);
  if (found != null) return found;

  const askedDays = /how many days|days (?:a|per|each) week|days\/week|lifting days|days per week|how often/i.test(question);
  if (askedDays) {
    const bare = txt.trim().toLowerCase().match(new RegExp('^(?:make it\\s+|actually\\s+)?(' + DAY_NUM + ')(?:\\s*(?:x|times))?[.!]?$'));
    if (bare) return dayNumber(bare[1]);
  }

  const weekdays = [...cleaned.matchAll(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b/gi)]
    .filter(m => !negatedAt(cleaned, m.index));
  const unique = new Set(weekdays.map(m => m[1].toLowerCase()));
  if (unique.size >= 2) return unique.size;
  return null;
}

function chatExperience(txt) {
  return lastMatch(txt, [
    [/\b(?:beginners?|novice|newbie|new to (?:lifting|training|weights|working out|the gym)|just start(?:ed|ing)|never (?:lifted|trained)|no experience)\b/gi, 'beginner'],
    [/\bintermediate\b/gi, 'intermediate'],
    [/\b(?:advanced|experienced|expert)\b/gi, 'advanced'],
  ]);
}

function chatSplit(txt, question) {
  const patterns = [
    [/\b(?:hybrid|upper\s*(?:\/|and|-)?\s*lower\s*(?:\+|and|plus)\s*(?:push|ppl))\b/gi, 'hybrid'],
    [/\b(?:ppl|push[\s,/&+-]*pull[\s,/&+-]*legs?)\b/gi, 'ppl'],
    [/\bupper[\s,/&+-]*(?:and\s+)?lower\b|\bupper\s*body\s*(?:\/|and|&)\s*lower\s*body\b/gi, 'upper'],
    [/\b(?:full[\s-]*body|whole[\s-]*body|total[\s-]*body)\b/gi, 'full'],
    [/\bbro[\s-]*split\b/gi, 'bro'],
    [/\barnold(?:\s+split)?\b/gi, 'arnold'],
  ];
  if (/split/i.test(question) || /\bsplit\b/i.test(txt)) {
    patterns.push([/\b(?:coach['’]s pick|you choose|you pick|auto(?:matic)?)\b/gi, 'auto']);
  }
  return lastMatch(txt, patterns);
}

export function inferContextFromChat(messages) {
  const list = Array.isArray(messages) ? messages : [];
  let minutes = null, goal = 'hypertrophy';
  let days = null, experience = null, split = null;
  // Scan user messages from latest to oldest so later choices override earlier ones.
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    if (!m || m.role !== 'user' || typeof m.content !== 'string') continue;
    const txt = m.content;
    let question = '';
    for (let j = i - 1; j >= 0; j--) {
      if (list[j] && list[j].role === 'assistant' && typeof list[j].content === 'string') { question = list[j].content; break; }
    }
    if (days == null) days = chatDays(txt, question);
    if (experience == null) experience = chatExperience(txt);
    if (split == null) split = chatSplit(txt, question);
    if (minutes == null) {
      const hm = txt.match(/\b(1\.5|1|2)\s*(?:hr|hrs|hour|hours)\b/i);
      const mm = txt.match(/\b(20|25|30|35|40|45|50|55|60|70|75|80|90|105|120)\s*(?:m|min|mins|minute|minutes)\b/i);
      if (mm) minutes = parseInt(mm[1], 10);
      else if (hm) minutes = Math.round(parseFloat(hm[1]) * 60);
    }
    if (goal === 'hypertrophy') {
      if (/\b(strength|powerlift|get\s*stronger|stronger|1rm|heavy\s*singles)\b/i.test(txt)) goal = 'strength';
      else if (/\b(muscle|hypertrophy|size|bulk|aesthetic|bodybuild)\b/i.test(txt)) goal = 'hypertrophy';
    }
  }
  return { minutes: minutes || 45, goal, days: days || 3, experience: experience || 'beginner', split: split || 'auto' };
}

export function validateAndFixPlan(plan, ctx = {}) {
  const requestedMin = Number.isFinite(+ctx.minutes) && +ctx.minutes > 0 ? +ctx.minutes : null;
  const goal = ctx.goal || 'hypertrophy';
  const fixedIssues = [];
  const majorIssues = [];

  const titleRes = ensureDistinctDayTitles(plan.days || []);
  if (titleRes.renamed.length) fixedIssues.push('renamed_days:' + titleRes.renamed.join(','));

  const days = titleRes.days.map(d => {
    if (d.rest) return { ...d, estMinutes: 0, exercises: [] };
    const ord = checkAndOrderExercises(d.exercises || []);
    if (ord.issues.length) fixedIssues.push(d.name + ':' + ord.issues.join(','));
    const estMinutes = estimateDayMinutes({ ...d, exercises: ord.exercises }, requestedMin || d.estMinutes || 45);
    return { ...d, exercises: ord.exercises, estMinutes };
  });

  if (requestedMin && !ctx.skipVolumeCheck) {
    const floor = durationFloor(requestedMin);
    const budget = durationBudget(requestedMin, goal);
    for (const d of days) {
      if (d.rest || !d.exercises.length) continue;
      const nEx = d.exercises.length;
      const nSets = d.exercises.reduce((s, e) => s + (Math.max(1, Math.round(+e.sets) || 3)), 0);
      const counts = nEx + ' exercises, ' + nSets + ' working sets, estimated ' + d.estMinutes + ' min by the app';
      const guide = ' Aim for ' + budget.minEx + '-' + budget.maxEx + ' exercises and ' + budget.minSets + '-' + budget.maxSets + ' working sets with normal rest times.';
      if (d.estMinutes > requestedMin) {
        majorIssues.push(
          'Day "' + d.name + '" is over the ' + requestedMin + '-minute session length (' + counts + '). Bring it to ' +
          floor + '-' + requestedMin + ' min, never over ' + requestedMin + ' min.' + guide
        );
      } else if (d.estMinutes < floor) {
        majorIssues.push(
          'Day "' + d.name + '" is too short for a ' + requestedMin + '-minute session (' + counts + '). Bring it to ' +
          floor + '-' + requestedMin + ' min, never over ' + requestedMin + ' min.' + guide
        );
      }
    }
  }

  return {
    plan: { ...plan, days },
    ok: majorIssues.length === 0,
    majorIssues,
    fixedIssues,
  };
}

export function buildRetryMessage(majorIssues) {
  return {
    role: 'user',
    content: 'Please fix these workout programming issues and return the complete corrected plan JSON: ' +
      majorIssues.join(' ') +
      ' Keep exercises grouped by muscle (compounds before isolations) and use distinct A/B day titles when split days repeat.' +
      ' For session length, add or remove exercises or working sets; keep normal rest times and good programming.'
  };
}
