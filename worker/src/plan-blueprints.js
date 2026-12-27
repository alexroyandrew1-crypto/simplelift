// Original workout structures derived from general resistance-training principles.
// No dependencies. Inject only the one blueprint selected for the current request.

const FRAME = "Reference structure (adapt freely to the user's equipment, injuries, focus muscles, and exact session time budget—never copy blindly or exceed their target minutes)";

// Semicolons separate muscle blocks, ordered from heavy compounds to isolations.
const FULL = [
  ['Full Body A Quads', 'quads squat; chest flat press; back row; hamstrings/glutes hip thrust; shoulders side raises; triceps; core'],
  ['Full Body B Hinge', 'hamstrings/glutes hinge; shoulders overhead press; back pulldown; chest incline press; quads lunge; biceps; core'],
  ['Full Body C Mixed', 'quads squat; back pulldown; chest flat press; shoulders overhead press; hamstrings/glutes hip thrust; biceps; triceps; core'],
];
const UPPER = [
  ['Upper A Chest', 'chest flat press, incline press; back row; shoulders side raises; triceps; biceps'],
  ['Upper B Back & Shoulders', 'back pulldown; shoulders overhead press, rear delts; chest incline press; biceps; triceps'],
  ['Upper C Shoulders', 'shoulders overhead press, side raises; chest flat press; back row; triceps; biceps; core'],
];
const LOWER = [
  ['Lower A Quads', 'quads squat, lunge; hamstrings/glutes hinge; calves; core'],
  ['Lower B Hinge', 'hamstrings/glutes hinge, glute thrust; quads lunge; core'],
  ['Lower C Glutes', 'hamstrings/glutes hinge, glute thrust; quads step-up; calves; core'],
];
const PUSH = [
  ['Push A Chest', 'chest flat press, incline press; shoulders side raises; triceps'],
  ['Push B Shoulders', 'shoulders overhead press; chest incline press; triceps'],
  ['Push C Chest & Triceps', 'chest flat press; shoulders overhead press; triceps; core'],
];
const PULL = [
  ['Pull A Width', 'back pulldown, row; shoulders rear delts; biceps'],
  ['Pull B Thickness', 'back row, pulldown; shoulders traps; biceps'],
  ['Pull C Rear Delts', 'back pulldown; shoulders rear delts; biceps; core'],
];
const LEGS = [
  ['Legs A Quads', 'quads squat, lunge; hamstrings/glutes hinge; calves; core'],
  ['Legs B Hinge', 'hamstrings/glutes hinge, glute thrust; quads lunge; core'],
  ['Legs C Quads & Hamstrings', 'quads squat; hamstrings/glutes hinge, leg curl; calves; core'],
];
const HYBRID = [
  ['Upper A Chest', 'chest flat press; back row; shoulders overhead press, rear delts; biceps; triceps'],
  ['Lower A Quads', 'quads squat; hamstrings/glutes hinge; calves; core'],
  ['Push B Shoulders', 'shoulders overhead press, side raises; chest incline press; triceps'],
  ['Pull B Width', 'back pulldown; shoulders rear delts; biceps'],
  ['Legs B Hinge', 'hamstrings/glutes hinge, glute thrust; quads lunge; core'],
];
const SINGLE = [
  ['Chest A', 'chest flat press, incline press, fly; triceps; core'],
  ['Back A', 'back pulldown, row; shoulders rear delts; biceps'],
  ['Legs A Quads', 'quads squat, lunge; hamstrings/glutes hinge; calves; core'],
  ['Shoulders A', 'shoulders overhead press, side raises, rear delts; triceps; biceps; core'],
  ['Legs B Hinge', 'hamstrings/glutes hinge, glute thrust; quads lunge; calves; core'],
  ['Arms A', 'chest flat press; back row; biceps; triceps; core'],
  ['Chest B Upper Chest', 'chest incline press, fly; shoulders side raises; triceps; core'],
];
const TORSO = [
  ['Chest & Back A', 'chest flat press, incline press; back row, pulldown; core'],
  ['Chest & Back B', 'back pulldown, row; chest incline press; core'],
  ['Chest & Back C', 'chest flat press; back row; core'],
];
const SHOULDERS_ARMS = [
  ['Shoulders & Arms A', 'shoulders overhead press, side raises, rear delts; biceps; triceps'],
  ['Shoulders & Arms B', 'shoulders overhead press, rear delts; triceps; biceps'],
  ['Shoulders & Arms C', 'shoulders overhead press, side raises; biceps; triceps; core'],
];

const text = v => typeof v === 'string' ? v.trim().toLowerCase() : '';
function number(v, fallback, min, max) {
  if ((typeof v !== 'number' && typeof v !== 'string') || v === '') return fallback;
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return Number.isFinite(n) && n > 0 ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

function normSplit(v) {
  const s = text(v);
  if (/full|whole/.test(s)) return 'full';
  if (/hybrid|upper.*push/.test(s)) return 'hybrid';
  if (/upper|lower/.test(s)) return 'upper';
  if (/ppl|push/.test(s)) return 'ppl';
  if (/bro|single/.test(s)) return 'bro';
  // The app stores this split choice under the identifier matched here.
  if (/arnold|paired|chest.*back/.test(s)) return 'paired';
  return 'auto';
}

function normGoal(v) {
  const s = text(v);
  if (/strength|strong|power/.test(s)) return 'strength';
  if (/muscle|hypertrophy|bulk|size|bodybuild/.test(s)) return 'hypertrophy';
  return 'general';
}

function cycle(lists, n) {
  const used = lists.map(() => 0);
  return Array.from({ length: n }, (_, i) => {
    const k = i % lists.length;
    const list = lists[k];
    const j = used[k]++;
    const [title, body] = list[j % list.length];
    return [j < list.length ? title : title.replace(/\b[A-G]\b/, 'ABCDEFG'[j]), body];
  });
}

function choose(days, requested) {
  let split = requested;
  if (split === 'hybrid' && days !== 5) split = 'auto';
  if (split === 'auto') {
    split = days <= 3 ? 'full' : days === 4 ? 'upper' : days === 5 ? 'hybrid' : 'ppl';
  }
  let plan;
  if (split === 'hybrid') plan = HYBRID.map(d => [...d]);
  else if (split === 'full') plan = cycle([FULL], days);
  else if (split === 'upper') plan = cycle([UPPER, LOWER], days);
  else if (split === 'ppl') plan = cycle([PUSH, PULL, LEGS], days);
  else if (split === 'bro') plan = SINGLE.slice(0, days).map(d => [...d]);
  else plan = cycle([TORSO, SHOULDERS_ARMS, LEGS], days);
  return { split, plan };
}

const MUSCLES = ['hamstrings/glutes', 'quads', 'chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'calves', 'core'];
const muscleOf = block => MUSCLES.find(m => block === m || block.startsWith(m + ' ') || block.startsWith(m + ','));

// Keep shoulders, rear delts and traps together; keep forearms beside biceps.
function add(plan, i, muscle, item = '') {
  if (i < 0 || i >= plan.length) return;
  const blocks = plan[i][1].split('; ');
  const at = blocks.findIndex(b => muscleOf(b) === muscle);
  if (at >= 0) {
    if (item && !blocks[at].includes(item)) blocks[at] += ', ' + item;
  } else {
    const block = item ? muscle + ' ' + item : muscle;
    const neighbor = muscle === 'forearms' ? blocks.findIndex(b => muscleOf(b) === 'biceps') : -1;
    const core = blocks.findIndex(b => muscleOf(b) === 'core');
    if (neighbor >= 0) blocks.splice(neighbor + 1, 0, block);
    else if (core >= 0) blocks.splice(core, 0, block);
    else blocks.push(block);
  }
  plan[i][1] = blocks.join('; ');
}

function addCore(plan, i) {
  if (plan[i] && !plan[i][1].split('; ').includes('core')) plan[i][1] += '; core';
}

function accessories(plan, split, level, minutes) {
  const trained = level !== 'beginner';
  const long = minutes >= 55;
  const has = word => plan.some(d => d[1].includes(word));
  const shoulderDay = () => plan.findIndex(d => d[1].includes('shoulders'));

  if (trained || long) {
    if (split === 'full') {
      add(plan, 0, 'shoulders', 'rear delts');
      add(plan, 1, 'calves');
      if (plan.length >= 3 && level === 'advanced') {
        add(plan, 2, 'shoulders', 'rear delts');
        add(plan, 2, 'calves');
      }
      if (long || level === 'advanced') {
        add(plan, 1, 'shoulders', 'traps');
        add(plan, 1, 'forearms');
      }
    } else if (split === 'hybrid') {
      if (trained) {
        add(plan, 0, 'shoulders', 'traps');
        add(plan, 0, 'forearms');
        add(plan, 3, 'shoulders', 'traps');
        add(plan, 3, 'forearms');
        add(plan, 4, 'calves');
      } else {
        add(plan, 3, 'shoulders', 'traps');
        add(plan, 3, 'forearms');
      }
    } else {
      // Assign secondary accessories to the second pulling or upper day when present.
      let pull = plan.findIndex(d => /^(Upper|Pull|Back|Shoulders & Arms) B/.test(d[0]));
      if (pull < 0) pull = plan.findIndex(d => d[1].includes('biceps'));
      if (pull < 0) pull = plan.length - 1;
      add(plan, pull, 'shoulders', 'traps');
      add(plan, pull, 'forearms');
      if (long) {
        const lower = plan.findIndex(d => /^(Lower|Legs) B/.test(d[0]));
        if (lower >= 0) add(plan, lower, 'calves');
      }
      if (!has('calves')) {
        const lower = plan.findIndex(d => d[1].includes('quads'));
        if (lower >= 0) add(plan, lower, 'calves');
      }
    }
  }

  if (!has('rear delts')) {
    const i = shoulderDay();
    add(plan, i >= 0 ? i : 0, 'shoulders', 'rear delts');
  }

  // Short or unusual splits still cover the major muscles across the week.
  const weekly = [
    ['chest', 'chest flat press'],
    ['back', 'back row'],
    ['shoulders', 'shoulders overhead press'],
    ['quads', 'quads squat'],
    ['hamstrings/glutes', 'hamstrings/glutes hinge'],
    ['biceps', 'biceps'],
    ['triceps', 'triceps'],
  ];
  weekly.forEach(([muscle, block], k) => {
    if (!plan.some(d => d[1].split('; ').some(b => muscleOf(b) === muscle))) {
      const i = k % plan.length;
      const blocks = plan[i][1].split('; ');
      const isCompound = !['biceps', 'triceps'].includes(muscle);
      let at = blocks.findIndex(b => ['biceps', 'triceps', 'forearms', 'calves', 'core'].includes(muscleOf(b)) ||
        (isCompound && /^shoulders (side raises|rear delts|traps)/.test(b)));
      if (at < 0) at = blocks.length;
      blocks.splice(at, 0, block);
      plan[i][1] = blocks.join('; ');
    }
  });

  while (plan.filter(d => d[1].split('; ').includes('core')).length < 2) {
    const i = plan.findIndex(d => !d[1].split('; ').includes('core'));
    addCore(plan, i);
  }
}

const DOSE = {
  strength: 'Strength: main lifts 3-6 reps, rest 3-4 min; mostly compound sets, few isolations (8-12).',
  hypertrophy: 'Hypertrophy: compounds 6-10 reps, rest 2-3 min; isolations 10-15; balanced sets.',
  general: 'General fitness: 8-12 reps, compound rest 90-120s; even sets across movements.',
};
const VOLUME = {
  beginner: 'Beginner: 6-10 weekly sets/muscle.',
  intermediate: 'Intermediate: 10-16 weekly sets/muscle.',
  advanced: 'Advanced: 14-20 weekly sets/muscle.',
};

function tier(block) {
  const m = muscleOf(block);
  if (['biceps', 'triceps', 'forearms', 'calves', 'core'].includes(m)) return 2;
  if (m === 'shoulders') return block.startsWith('shoulders overhead press') ? (block.includes(',') ? 0.5 : 0) : 2;
  if (/^(quads (lunge|step-up)|chest incline|hamstrings\/glutes hip thrust)/.test(block)) return 1;
  return 0;
}

// Preserve the day's lead and keep every muscle in one consecutive block.
function renderDay([title, body], minutes) {
  let blocks = body.split('; ');
  if (minutes <= 35) {
    blocks = blocks.map(b => b
      .replace('chest flat press, incline press, fly', 'chest flat press')
      .replace('chest flat press, incline press', 'chest flat press')
      .replace('quads squat, lunge', 'quads squat'));
  }
  const rest = blocks.slice(1).map((b, i) => ({ b, i }));
  rest.sort((x, y) => tier(x.b) - tier(y.b) || x.i - y.i);
  blocks = [blocks[0], ...rest.map(x => x.b)];
  const out = blocks.join('; ')
    .replace(/shoulders overhead press/g, 'overhead press')
    .replace(/shoulders side raises/g, 'side delts')
    .replace(/shoulders rear delts/g, 'rear delts')
    .replace(/shoulders traps/g, 'traps')
    .replace(/hamstrings\/glutes hinge/g, 'hamstring/glute hinge')
    .replace(/hamstrings\/glutes hip thrust/g, 'hamstring/glute hip thrust');
  return title + ': ' + out;
}

/**
 * Returns one prompt-ready string describing a single training week.
 * Accepts the app's normalized answers: days 2-7; beginner/intermediate/advanced;
 * strength/muscle/general/fatloss; split auto/full/upper/ppl/bro/hybrid or the app's paired split.
 */
export function selectBlueprint(options = {}) {
  const o = options && typeof options === 'object' ? options : {};
  const days = number(o.days, 3, 2, 7);
  const minutes = number(o.minutes, 45, 15, 120);
  const e = text(o.experience);
  const level = /advanced|expert/.test(e) ? 'advanced' : /intermediate/.test(e) ? 'intermediate' : 'beginner';
  const goal = normGoal(o.goal);
  const { split, plan } = choose(days, normSplit(o.split));
  accessories(plan, split, level, minutes);

  let time;
  if (minutes <= 35) time = minutes + ' min: combine movements, rotate accessories; core if it fits.';
  else if (minutes < 55) time = minutes + ' min: rotate accessories as needed.';
  else time = minutes + ' min: expand existing muscle groups.';

  // Longer full-body weeks and the seventh day continue an existing rotation.
  const limit = split === 'full' ? 3 : 7;
  const shown = plan.slice(0, limit);
  const lines = shown.map(d => renderDay(d, minutes));
  if (shown.length < plan.length) {
    lines.push('Then continue the A/B/C rotation: ' + plan.slice(limit).map(d => d[0]).join(', ') + '.');
  }

  // State repeated core work once when every listed day finishes with it.
  let core = '';
  if (shown.length >= 3 && shown.every(d => d[1].split('; ').includes('core'))) {
    for (let i = 0; i < shown.length; i++) lines[i] = lines[i].replace(/; core$/, '');
    core = ' Finish each day with core/abs.';
  }

  // Keep the first posterior-chain description explicit and shorten later repetitions.
  let posteriorSeen = false;
  for (let i = 0; i < shown.length; i++) {
    lines[i] = lines[i].replace(/hamstring\/glute (hinge|hip thrust)/g, (match, movement) => {
      if (!posteriorSeen) { posteriorSeen = true; return match; }
      return movement;
    });
  }

  return [
    FRAME + ':',
    'Heavy compounds > secondary compounds > isolations; group by muscle.' +
      (split === 'hybrid' ? ' Each muscle twice weekly.' : '') + core,
    ...lines,
    DOSE[goal],
    VOLUME[level] + ' ' + time,
  ].join('\n');
}
