import test from 'node:test';
import assert from 'node:assert/strict';
import { selectBlueprint } from '../src/plan-blueprints.js';
import { messages, normAnswers } from '../src/ai.js';
import { chatMessages } from '../src/plan-chat.js';
import { inferContextFromChat, durationGuide } from '../src/plan-validator.js';

const FRAME = "Reference structure (adapt freely to the user's equipment, injuries, focus muscles, and exact session time budget—never copy blindly or exceed their target minutes)";
const BANNED = /5\s*\/\s*3\s*\/\s*1|starting strength|stronglifts|gzcl|wendler|rippetoe|arnold|schwarzenegger|nippard|athlean|renaissance periodization|israetel|schoenfeld|phul|phat|nsuns|crossfit|p90x|insanity|nasm|acsm|fitbod|hevy|stronger by science|ppl by|copyright|©|https?:\/\//i;

// Dependency-free approximation; actual counts vary slightly by model tokenizer.
function estimateTokens(s) {
  return Math.ceil(s.length / 4);
}

function muscle(block) {
  if (/^(hamstring|hinge|hip thrust|glute)/.test(block)) return 'posterior';
  if (/^quads/.test(block)) return 'quads';
  if (/^chest/.test(block)) return 'chest';
  if (/^back/.test(block)) return 'back';
  if (/^(shoulders|overhead press|side delts|rear delts|traps)/.test(block)) return 'shoulders';
  for (const m of ['biceps', 'triceps', 'forearms', 'calves', 'core']) if (block.startsWith(m)) return m;
  return 'unknown';
}

function tier(block) {
  const m = muscle(block);
  if (['biceps', 'triceps', 'forearms', 'calves', 'core'].includes(m)) return 2;
  if (m === 'shoulders') return block.startsWith('overhead press') ? (block.includes(',') ? 0.5 : 0) : 2;
  if (/^(quads (lunge|step-up)|chest incline|hamstring\/glute hip thrust|hip thrust)/.test(block)) return 1;
  return 0;
}

function parse(s) {
  const days = [];
  for (const line of s.split('\n')) {
    if (line.startsWith('Then continue the A/B/C rotation: ')) {
      const titles = line.slice('Then continue the A/B/C rotation: '.length, -1).split(', ');
      titles.forEach((title, i) => days.push({ title, body: days[(3 + i) % 3].body }));
    } else {
      const m = line.match(/^((?:Full Body|Upper|Lower|Push|Pull|Legs|Chest & Back|Shoulders & Arms|Chest|Back|Shoulders|Arms) [A-G](?: [^:]*)?): (.+)$/);
      if (m) days.push({ title: m[1], body: m[2] });
    }
  }
  if (s.includes('Finish each day with core/abs.')) for (const d of days) d.body += '; core';
  return days;
}

const stats = { count: 0, minChars: Infinity, maxChars: 0, minTokens: Infinity, maxTokens: 0 };

function verify(input) {
  const s = selectBlueprint(input);
  const label = JSON.stringify(input) + '\n' + s;
  assert.equal(typeof s, 'string', label);
  assert.ok(s.startsWith(FRAME + ':'), label);
  assert.equal(s.split('Reference structure').length - 1, 1, label);
  assert.ok(s.length < 1200, 'Too long: ' + s.length + '\n' + label);
  assert.ok(!BANNED.test(s), 'Branded term: ' + label);
  assert.ok(estimateTokens(s) <= 300, 'Token budget exceeded: ' + label);
  if ((input.split || 'auto') === 'auto' && input.days <= 6) {
    assert.ok(estimateTokens(s) >= 120 && estimateTokens(s) <= 220, 'Default blueprint token budget: ' + label);
  }
  assert.ok(!/undefined|null|NaN/.test(s), label);
  assert.ok(s.includes('Heavy compounds > secondary compounds > isolations; group by muscle.'), label);

  const days = parse(s);
  assert.equal(days.length, input.days, label);
  assert.equal(new Set(days.map(d => d.title)).size, days.length, label);
  for (const d of days) {
    assert.ok(d.title.length <= 30, label);
    const blocks = d.body.split('; ');
    const groups = blocks.map(muscle);
    assert.ok(!groups.includes('unknown'), 'Unknown block: ' + label);
    assert.equal(new Set(groups).size, groups.length, 'Repeated muscle block: ' + d.title + '\n' + label);
    // The lead block is preserved; classify it by its opening movement.
    const ranks = blocks.map((b, i) => i === 0 && b.startsWith('overhead press') ? 0 : tier(b));
    for (let i = 1; i < ranks.length; i++) {
      assert.ok(ranks[i] >= ranks[i - 1], 'Ordering: ' + d.title + '\n' + label);
    }
  }

  const week = days.map(d => d.body).join('; ');
  for (const term of ['chest', 'back', 'quads', 'hamstring', 'glute', 'biceps', 'triceps', 'core', 'rear delts']) {
    assert.ok(week.includes(term), 'Missing ' + term + ': ' + label);
  }
  assert.ok(/shoulders|overhead press|side delts|rear delts/.test(week), label);
  assert.ok(days.filter(d => d.body.includes('core')).length >= 2, label);

  const tokens = estimateTokens(s);
  stats.count++;
  stats.minChars = Math.min(stats.minChars, s.length);
  stats.maxChars = Math.max(stats.maxChars, s.length);
  stats.minTokens = Math.min(stats.minTokens, tokens);
  stats.maxTokens = Math.max(stats.maxTokens, tokens);
  return { s, days, titles: days.map(d => d.title) };
}

const named = [
  ['2-day beginner', { days: 2, experience: 'beginner', goal: 'general', minutes: 45, split: 'auto' }],
  ['3-day full body', { days: 3, experience: 'intermediate', goal: 'muscle', minutes: 45, split: 'full' }],
  ['4-day upper/lower strength', { days: 4, experience: 'intermediate', goal: 'strength', minutes: 60, split: 'upper' }],
  ['4-day upper/lower hypertrophy', { days: 4, experience: 'intermediate', goal: 'muscle', minutes: 60, split: 'upper' }],
  ['5-day intermediate', { days: 5, experience: 'intermediate', goal: 'muscle', minutes: 60, split: 'auto' }],
  ['6-day advanced PPL', { days: 6, experience: 'advanced', goal: 'muscle', minutes: 60, split: 'ppl' }],
  ['30-minute session', { days: 4, experience: 'beginner', goal: 'general', minutes: 30, split: 'auto' }],
  ['60-minute session', { days: 4, experience: 'beginner', goal: 'general', minutes: 60, split: 'auto' }],
];


const user = content => ({ role: 'user', content });
const assistant = content => ({ role: 'assistant', content });
const occurrences = (s, part) => s.split(part).length - 1;

test('selects the default split for each weekly frequency', () => {
  const expected = {
    2: ['Full Body A Quads', 'Full Body B Hinge'],
    3: ['Full Body A Quads', 'Full Body B Hinge', 'Full Body C Mixed'],
    4: ['Upper A Chest', 'Lower A Quads', 'Upper B Back & Shoulders', 'Lower B Hinge'],
    5: ['Upper A Chest', 'Lower A Quads', 'Push B Shoulders', 'Pull B Width', 'Legs B Hinge'],
    6: ['Push A Chest', 'Pull A Width', 'Legs A Quads', 'Push B Shoulders', 'Pull B Thickness', 'Legs B Hinge'],
  };
  for (const [days, titles] of Object.entries(expected)) {
    const r = verify({ days: Number(days), experience: 'intermediate', goal: 'muscle', minutes: 60, split: 'auto' });
    assert.deepEqual(r.titles, titles);
  }
  const hybrid = verify({ days: 5, experience: 'intermediate', goal: 'muscle', minutes: 60 });
  for (const term of ['chest', 'back', 'quads', 'hinge', 'biceps', 'triceps', 'core', 'calves', 'rear delts', 'traps', 'forearms']) {
    assert.ok(hybrid.days.filter(d => d.body.includes(term)).length >= 2, term);
  }
});

test('adapts to goal, experience, explicit split and session length', () => {
  const base = { days: 4, experience: 'intermediate', minutes: 60, split: 'upper' };
  assert.match(selectBlueprint({ ...base, goal: 'strength' }), /Strength: main lifts 3-6 reps, rest 3-4 min/);
  assert.match(selectBlueprint({ ...base, goal: 'muscle' }), /Hypertrophy: compounds 6-10 reps, rest 2-3 min/);
  assert.match(selectBlueprint({ ...base, goal: 'general' }), /General fitness: 8-12 reps/);
  assert.match(selectBlueprint({ ...base, experience: 'beginner' }), /Beginner: 6-10/);
  assert.match(selectBlueprint({ ...base, experience: 'advanced' }), /Advanced: 14-20/);
  assert.ok(parse(selectBlueprint({ ...base, split: 'full' })).every(d => d.title.startsWith('Full Body')));
  const short = selectBlueprint({ ...base, experience: 'beginner', minutes: 30 });
  const long = selectBlueprint({ ...base, experience: 'beginner', minutes: 60 });
  assert.match(short, /30 min: combine movements/);
  assert.match(long, /60 min: expand existing muscle groups/);
  assert.equal(selectBlueprint(), selectBlueprint({ days: 3, experience: 'beginner', goal: 'general', minutes: 45, split: 'auto' }));
  assert.equal(selectBlueprint(null), selectBlueprint());
  assert.ok(!selectBlueprint({ split: 'untrusted input', goal: 'untrusted input' }).includes('untrusted input'));
});

test('all blueprints are compact, balanced, ordered and free of branded programs', () => {
  for (const days of [2, 3, 4, 5, 6, 7]) {
    for (const experience of ['beginner', 'intermediate', 'advanced']) {
      for (const goal of ['strength', 'muscle', 'general', 'fatloss']) {
        for (const minutes of [20, 30, 45, 50, 60, 90, 120]) {
          for (const split of ['auto', 'full', 'upper', 'ppl', 'bro', 'arnold']) {
            verify({ days, experience, goal, minutes, split });
          }
        }
      }
    }
  }
});

test('wizard injects one matching blueprint and preserves duration and coverage rules', () => {
  const input = normAnswers({
    days: 5, experience: 'advanced', goal: 'strength', minutes: 50, split: 'auto',
    equipment: ['dumbbells'], focus: ['Core / Abs'], injuries: 'bad knee',
  });
  const out = messages('plan', input);
  const sys = out[0].content;
  const blueprint = selectBlueprint(input);
  assert.equal(occurrences(sys, FRAME), 1);
  assert.ok(sys.includes(blueprint));
  assert.ok(sys.includes(durationGuide(50, 'strength')));
  assert.match(sys, /NEVER over 50 min/);
  assert.match(sys, /without ever exceeding it/);
  assert.match(sys, /exact equipment, focus muscles, target duration, injuries and limitations/);
  assert.match(sys, /do not copy any existing or copyrighted program/);
  assert.match(sys, /chest, back, shoulders, quads, hamstrings, glutes, biceps, triceps and core\/abs/);
  assert.match(sys, /Sprinkle direct core\/ab work/);
  assert.deepEqual(JSON.parse(out[1].content), input);

  const custom = messages('plan', { ...input, intensity: 'endurance' })[0].content;
  assert.match(custom, /intensity setting overrides the reference rep ranges/);
});

test('chat infers days, experience and split, with later user choices winning', () => {
  const ctx = inferContextFromChat([
    user('Build muscle, 3 days a week, beginner, full body, 45 min'),
    assistant('Which split?'),
    user('Actually 6 days, I am advanced, Push / Pull / Legs, 60 min'),
    assistant('Would you prefer upper/lower?'),
  ]);
  assert.deepEqual(ctx, { minutes: 60, goal: 'hypertrophy', days: 6, experience: 'advanced', split: 'ppl' });

  assert.equal(inferContextFromChat([assistant('How many days per week can you lift?'), user('4')]).days, 4);
  assert.equal(inferContextFromChat([user('I can train four times a week')]).days, 4);
  assert.equal(inferContextFromChat([user('Monday, Wednesday, Thursday and Saturday')]).days, 4);
  assert.equal(inferContextFromChat([user('3 rest days and 5 training days')]).days, 5);
  assert.equal(inferContextFromChat([user('not PPL, upper / lower')]).split, 'upper');
  assert.equal(inferContextFromChat([user('I want to focus on upper body')]).split, 'auto');
  assert.equal(inferContextFromChat([
    user('PPL'), assistant('Which split do you prefer?'), user("Coach's pick"),
  ]).split, 'auto');
  assert.deepEqual(inferContextFromChat([]), { minutes: 45, goal: 'hypertrophy', days: 3, experience: 'beginner', split: 'auto' });
});

test('chat plan build injects one matching blueprint while preserving existing rules', () => {
  const conversation = [
    user('I am intermediate and want general fitness'),
    user('4 days a week, Upper / Lower, 30 minutes'),
    user('Dumbbells only, focus on Core / Abs, avoid overhead pressing because of my shoulder'),
  ];
  const out = chatMessages('chat-build', conversation);
  const sys = out[0].content;
  const expected = selectBlueprint({ days: 4, experience: 'intermediate', goal: 'general', minutes: 30, split: 'upper' });
  assert.equal(occurrences(sys, FRAME), 1);
  assert.ok(sys.includes(expected));
  assert.ok(sys.includes(durationGuide(30, 'hypertrophy')));
  assert.match(sys, /NEVER over 30 min/);
  assert.match(sys, /without ever exceeding it/);
  assert.match(sys, /Sprinkle direct core\/ab work/);
  assert.deepEqual(JSON.parse(out[1].content).conversation, conversation);
});

test('intake chat, plan edits and imports do not receive a new blueprint', () => {
  assert.ok(!chatMessages('chat', [user('hi')])[0].content.includes(FRAME));
  const edit = { edit: { instruction: 'Make it shorter', plan: { days: [] } } };
  assert.ok(!messages('plan', edit)[0].content.includes(FRAME));
  assert.ok(!messages('parse', 'Bench press 3x8')[0].content.includes(FRAME));
});
