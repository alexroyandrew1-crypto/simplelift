import { durationGuide, durationGuideTable } from './plan-validator.js';
import { selectBlueprint } from './plan-blueprints.js';
// AI plan features (xAI Grok API). Stores only per-user daily COUNTS and a global spend total. Never stores or logs plan text,
// and never logs/returns the API key.
// v22: up to AI_MAX_IMAGES pictures per photo import (pages of one plan), each <= AI_MAX_IMAGE_BYTES; one call = one daily use.
export const AI_MAX_IMAGES = 6;
export const AI_MAX_IMAGE_BYTES = 4 * 1024 * 1024, AI_MAX_IMAGE_BODY = (Math.ceil(AI_MAX_IMAGE_BYTES * 4 / 3) + 1024) * AI_MAX_IMAGES + 4096, IMAGE_MIMES = ['image/jpeg', 'image/png'];
export const AI_MAX_TEXT = 6000, AI_MAX_TOKENS = 4000, AI_TIMEOUT_MS = 45000;
const MAX_DAYS = 7, MAX_EX = 12;
const clampN = (v, lo, hi, d) => { v = Math.round(+v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
const str = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n) : '';
export const utcDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
export const resetsAt = (t = Date.now()) => new Date(Date.UTC(...utcDay(t).split('-').map((x, i) => i === 1 ? x - 1 : +x)) + 864e5).toISOString();

// ---- schema the model must follow (strict JSON schema) ----
const EX = { type: 'object', additionalProperties: false, required: ['name', 'sets', 'repMin', 'repMax', 'rest', 'note'],
  properties: { name: { type: 'string' }, sets: { type: 'integer' }, repMin: { type: 'integer' }, repMax: { type: 'integer' }, rest: { type: 'integer' }, note: { type: 'string' } } };
// v50: plans have lifting days and rest days only (cardio is logged from Today, not scheduled).
const DAY = { type: 'object', additionalProperties: false, required: ['name', 'rest', 'estMinutes', 'exercises'],
  properties: { name: { type: 'string' }, rest: { type: 'boolean' }, estMinutes: { type: 'integer' }, exercises: { type: 'array', items: EX } } };
const PLAN = { type: 'object', additionalProperties: false, required: ['name', 'notes', 'days'],
  properties: { name: { type: 'string' }, notes: { type: 'string' }, days: { type: 'array', items: DAY } } };
export const SCHEMA = { plan: PLAN,
  parse: { type: 'object', additionalProperties: false, required: ['name', 'notes', 'days', 'unparsed'],
    properties: { ...PLAN.properties, unparsed: { type: 'array', items: { type: 'string' } } } } };

// MYB-76: the only exercise notes that may ship (docs/MYB-32-cue-bank.md, MYB-52). The model never writes a cue; anything else becomes "".
// The chin-up/pull-up fact is left out until a human confirms its direction from the Youdas 2010 abstract.
const SQUAT = /^(barbell back squat|front squat|goblet squat|bodyweight squat)$/, INCLINE = /^(incline barbell bench press|incline dumbbell press)$/;
export const CUES = [
  [SQUAT, 'Let your knees move forward in line with your toes.'],
  [SQUAT, 'Squat to a depth you can control.'],
  [INCLINE, 'A steeper bench shifts more work to the upper chest and shoulders.']];
export const vettedCue = (name, note) => { const n = String(note || '').trim(); return CUES.some(([re, c]) => re.test(String(name).toLowerCase()) && c === n) ? n : ''; };

// ---- validation / normalisation: unknown fields dropped, numbers clamped, counts capped ----
export function normPlan(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.days)) throw new Error('bad_ai_output');
  const days = p.days.slice(0, MAX_DAYS).map((d, i) => {
    if (!d || typeof d !== 'object') return null;
    const seenEx = new Set();
    const ex = (Array.isArray(d.exercises) ? d.exercises : []).slice(0, MAX_EX).map(e => {
      const name = str(e && e.name, 90); if (!name) return null; // 90: room for "A or B" alternates
      const key = name.toLowerCase(); if (seenEx.has(key)) return null; seenEx.add(key);
      let lo = clampN(e.repMin, 1, 100, 8), hi = clampN(e.repMax, 1, 100, lo); if (hi < lo) [lo, hi] = [hi, lo];
      return { name, sets: clampN(e.sets, 1, 10, 3), repMin: lo, repMax: hi, rest: clampN(e.rest, 0, 600, 90), note: vettedCue(name, str(e.note, 140)) };
    }).filter(Boolean);
    const rest = (!!d.rest || !!d.cardio) && !ex.length; // an old-style cardio day (or a cardio-only day in a pasted plan) is a rest day
    return { name: str((rest && /cardio/i.test(String(d.name || ''))) ? String(d.name).replace(/cardio[^·\-–]*/i, 'Rest').trim() : d.name, 40) || (rest ? 'Rest' : 'Day ' + (i + 1)), rest, estMinutes: rest ? 0 : clampN(d.estMinutes, 0, 240, 0), exercises: rest ? [] : ex };
  }).filter(d => d && (d.rest || d.exercises.length));
  if (!days.some(d => !d.rest)) throw new Error('bad_ai_output');
  return { name: str(p.name, 50) || 'AI plan', notes: str(p.notes, 400), days };
}
export function normAnswers(a) {
  a = a && typeof a === 'object' ? a : {};
  const pick = (v, ok, d) => ok.includes(v) ? v : d;
  const out = { goal: pick(a.goal, ['muscle', 'strength', 'general', 'fatloss'], 'general'), experience: pick(a.experience, ['beginner', 'intermediate', 'advanced'], 'beginner'),
    days: clampN(a.days, 2, 7, 3), minutes: clampN(a.minutes, 20, 120, 45), equipment: equip(a.equipment),
    injuries: str(a.injuries, 500), changes: str(a.changes, 500), focus: (Array.isArray(a.focus) ? a.focus : []).filter(f => typeof f === 'string').slice(0, 3).map(f => str(f, 20)) };
  // v48 wizard answers
  out.split = pick(a.split, ['full', 'upper', 'ppl', 'bro', 'arnold', 'auto'], 'auto');
  out.schedule = pick(a.schedule, ['week', 'rotate'], 'week');
  const wd = [...new Set((Array.isArray(a.weekdays) ? a.weekdays : []).map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < 7))].sort((x, y) => x - y);
  out.weekdays = out.schedule === 'week' && wd.length === out.days ? wd : [];
  out.intensity = pick(a.intensity, ['auto', 'strength', 'muscle', 'endurance'], 'auto');
  out.alternates = a.alternates === true || a.alternates === 'yes';
  return out;
}
// v48: equipment is a list (multi-pick); a single legacy string still works. Unknown values dropped, empty = full gym.
const EQUIP = ['full', 'barbell', 'dumbbells', 'machines', 'bodyweight'];
function equip(v) { const l = [...new Set((Array.isArray(v) ? v : [v]).filter(x => EQUIP.includes(x)))]; return l.length ? l : ['full']; }

const RULES = 'Return JSON only. Exactly 7 days in week order (Mon..Sun) for generated plans; rest days have rest=true and no exercises.' +
  'Use common gym exercise names (e.g. "Barbell Bench Press", "Lat Pulldown", "Dumbbell Lateral Raise"). rest = seconds between sets for that exercise ' +
  '(heavy compounds 120-240, accessories 45-90, 0 for the first exercise of a superset). estMinutes = realistic session length including warm-up sets and rest. ' +
  'note: always "" (never write cues or tips). Supersets (rest 0) only pair exercises for different muscle groups. Respect injuries strictly: leave out anything that loads an injured area.';
const IMAGE_SYS = 'You read a photo or screenshot of a workout plan (a whiteboard, notebook, printout, or app screen) and convert it into the My Bench Pad plan format. ' +
  'Copy exercise names, sets, reps, rest times and day order exactly as written in the photo; only fix obvious spelling mistakes. When rest is missing, set a sensible rest for that exercise. ' +
  'Do not invent days or exercises that are not in the photo. Ignore anything that is not part of the workout. Put lines that look like exercises but cannot be read into unparsed. If the photo has no workout, return days: [].';
// v22: optional UI language. Only codes on this allowlist are used; anything else means English.
export const AI_LANGS = { en: 'English', es: 'Spanish', fr: 'French', de: 'German', pt: 'Brazilian Portuguese', it: 'Italian', nl: 'Dutch', ru: 'Russian', tr: 'Turkish', pl: 'Polish',
  zh: 'Simplified Chinese', ja: 'Japanese', ko: 'Korean', ar: 'Arabic', hi: 'Hindi', id: 'Indonesian' };
export const aiLang = v => typeof v === 'string' && Object.prototype.hasOwnProperty.call(AI_LANGS, v) ? v : 'en';
const langRule = lang => lang === 'en' ? '' : ' LANGUAGE: write the plan name, day names, notes and exercise notes in ' + AI_LANGS[lang] +
  '. For exercise names, use the common gym name in ' + AI_LANGS[lang] + ' only when it is widely used; otherwise keep the standard English exercise name so it stays recognizable. Keep JSON keys and numbers unchanged.';
// v48: plan rules follow the wizard answers (split, schedule, rep style, alternates). Old clients send none of
// these; normAnswers fills defaults (auto split, week schedule), which gives the old prompt plus a few neutral lines.
const WEEK7 = 'Exactly 7 days in week order (Mon..Sun) for generated plans; ';
export function planRules(a) {
  a = a && typeof a === 'object' ? a : {};
  const rotate = a.schedule === 'rotate';
  const sched = rotate
    ? 'schedule=rotate: return the training cycle in order (not tied to weekdays, do not use weekday names): the lifting days, then one rest day. '
    : WEEK7 + (Array.isArray(a.weekdays) && a.weekdays.length ? 'put the lifting days on weekdays ' + JSON.stringify(a.weekdays) + ' (0=Mon); ' : '');
  return RULES.replace(WEEK7, sched) +
    ' days = number of lifting days. split: full = full body every day, upper = upper/lower, ppl = push/pull/legs, bro = one muscle group per day (chest, back, shoulders, legs, arms),' +
    ' arnold = chest+back / shoulders+arms / legs, auto = you choose for the days and experience.' +
    ' every day is either a lifting day or a rest day (rest=true, exercises=[]); never add cardio days, a rest day stays a rest day.' +
    ' intensity: strength = 3-6 reps on compounds with longer rest, muscle = 6-12, endurance = 12-20 with short rest, auto = match the goal.' +
    ' equipment is a list of what the user has (full = full gym; bodyweight is always allowed).' +
    (a.alternates ? ' alternates=true: give every exercise one swap for the same muscle with the listed equipment, written in the name as "Exercise A or Exercise B".' : '');
}
// One structural reference for a newly generated plan; existing duration and coverage rules take priority.
export function blueprintPrompt(a) {
  a = a && typeof a === 'object' ? a : {};
  const { days, experience, goal, minutes, split } = a;
  return '\n' + selectBlueprint({ days, experience, goal, minutes, split }) + '\n' +
    'Adapt this structural reference to the user\'s exact equipment, focus muscles, target duration, injuries and limitations. Write original workouts; do not copy any existing or copyrighted program. ' +
    'The session length budget takes priority: get close to the target without ever exceeding it, and drop or rotate reference accessories if needed. ' +
    'Keep the weekly major-muscle coverage and natural direct core/abs work described above, respecting focus muscles and injuries. ' +
    (a.intensity && a.intensity !== 'auto' ? 'The user\'s intensity setting overrides the reference rep ranges. ' : '');
}

export function messages(kind, input, lang = 'en') {
  const L = langRule(aiLang(lang));
  if (kind === 'image') return [
    { role: 'system', content: IMAGE_SYS + ' ' + RULES.replace('Exactly 7 days in week order (Mon..Sun) for generated plans; ', '') + L },
    { role: 'user', content: [...(Array.isArray(input) ? input : [input]).map(url => ({ type: 'image_url', image_url: { url, detail: 'high' } })),
      { type: 'text', text: Array.isArray(input) && input.length > 1 ? 'These ' + input.length + ' photos are parts of ONE workout plan, in order (e.g. pages or screenshots). Read them all and return a single combined plan JSON; do not repeat a day that appears twice.' : 'Read this workout photo and return the plan JSON.' }] }];
  if (kind === 'plan' && input && input.edit) return [
    { role: 'system', content: 'You are an expert strength coach updating an existing weekly weight-training plan for the My Bench Pad app. You receive the full current plan and the user\'s change request, and you must return the COMPLETE updated plan in valid JSON. ' +
      'Make every change needed to fulfill the user\'s request cleanly while keeping untouched days and exercises consistent. ' +
      'If the user asks to change workout duration (e.g. "30 minutes", "45 mins", "1 hour"), adjust exercises and sets across every training day to match that length. ' + durationGuideTable() + ' Group exercises consecutively by muscle (compounds before isolations) and keep distinct A/B day titles when split days repeat. ' +
      'When the user asks to swap or remove an exercise, apply it to every variation of that exercise on every day (e.g. squats includes Goblet Squat and Front Squat), unless they name one exact exercise. ' +
      'NEVER duplicate an exercise on the same day: if a swap would repeat an exercise already in that day, choose a different suitable exercise for that muscle group or drop the duplicate. Never add weights. ' +
      RULES.replace('Exactly 7 days in week order (Mon..Sun) for generated plans; ', 'Keep the plan\'s day order and rest days unless the user asks to change the days; ') + L },
    { role: 'user', content: JSON.stringify({ instruction: input.edit.instruction, plan: input.edit.plan }) }];
  if (kind === 'plan') return [
    { role: 'system', content: 'You are an expert strength coach writing a weekly weight-training plan for the My Bench Pad app. ' + planRules(input) + ' Group exercises consecutively by muscle (heavy compounds -> secondary compounds -> isolations), give repeating split days distinct A/B/C focus titles, and match the requested session length. ' + durationGuide(input && input.minutes, input && input.goal) + ' Cover all major muscle groups across the week: chest, back, shoulders, quads, hamstrings, glutes, biceps, triceps and core/abs. Sprinkle direct core/ab work in across the week, about 2-3 times per week as a short finisher (e.g. Plank, Hanging Leg Raise, Cable Crunch, Ab Wheel) at the end of a training day when the schedule and session length allow; not forced on very short sessions. Especially for intermediate/advanced lifters or longer sessions, also include direct work for often-missed muscles like calves, rear delts/traps, and forearms/grip where they naturally fit the split and time budget. Use only the listed equipment. notes: 1-2 short lines explaining the split.' + blueprintPrompt(input) + L },
    { role: 'user', content: JSON.stringify(input) }];
  return [
    { role: 'system', content: 'You convert pasted workout text (often copied from a chat app, a website or OCR of a photo) into the My Bench Pad plan format. ' +
      'Keep the user\'s exercises, sets, reps, rest and day order exactly when given; fix obvious OCR typos in exercise names; when rest is missing, set a sensible rest for that exercise. ' +
      'Do not invent days or exercises that are not in the text. Ignore intros, tips, warm-ups and nutrition. Put lines that look like exercises but cannot be read into unparsed. ' + RULES.replace('Exactly 7 days in week order (Mon..Sun) for generated plans; ', '') + L },
    { role: 'user', content: input }];
}

// ---- spend tracking (USD micros). xAI may return usage.cost_in_usd_ticks (1 tick = 1e-10 USD); otherwise priced from tokens. ----
const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) && n >= 0 ? n : d; };
export const prices = env => ({ in: num(env.AI_PRICE_IN, 1.25), out: num(env.AI_PRICE_OUT, 2.5), cached: num(env.AI_PRICE_CACHED, 0.2) });
const MARGIN = 1.2; // safety margin on our own estimate
export function costMicros(usage, env) {
  const u = usage || {};
  if (Number.isFinite(+u.cost_in_usd_ticks) && +u.cost_in_usd_ticks > 0) return Math.ceil(+u.cost_in_usd_ticks / 1e4 * MARGIN);
  const P = prices(env), pin = num(u.prompt_tokens, 0), cached = Math.min(pin, num(u.prompt_tokens_details && u.prompt_tokens_details.cached_tokens, 0));
  const comp = num(u.completion_tokens, 0), reas = num(u.completion_tokens_details && u.completion_tokens_details.reasoning_tokens, 0);
  // count reasoning separately unless total_tokens shows it's already inside completion_tokens
  const out = comp + (num(u.total_tokens, 0) > pin + comp ? reas : 0);
  return Math.ceil(((pin - cached) * P.in + cached * P.cached + out * P.out) * MARGIN);
}
// worst case for one call: max input (text cap ~ 2 chars/token + prompt) at full price + max_tokens output + reasoning allowance
export const worstMicros = env => { const P = prices(env); return Math.ceil(((AI_MAX_TEXT / 2 + 1500) * P.in + AI_MAX_TOKENS * 2 * P.out) / 1e6 * 1e6 * MARGIN); };
export const capMicros = env => Math.round(num(env.AI_SPEND_CAP_USD, 20) * 1e6);
// photo worst case: a high-detail image (xAI tiles large images; allow 12k tokens) + prompt + max output, all at full price
export const worstImageMicros = (env, n = 1) => { const P = prices(env); return Math.ceil(((12000 * Math.max(1, n) + 1500) * P.in + AI_MAX_TOKENS * 2 * P.out) * MARGIN); };

// Optional plan edit ("Edit with AI"): {instruction, plan:{name, days:[{name, rest, exercises}]}}. Returns null when absent/invalid.
export function normEdit(e) {
  if (!e || typeof e !== 'object') return null;
  const instruction = str(e.instruction, 500); if (!instruction) return null;
  const p = e.plan && typeof e.plan === 'object' ? e.plan : {};
  const days = (Array.isArray(p.days) ? p.days : []).slice(0, 14).map(d => ({ name: str(d && d.name, 40), rest: !!(d && d.rest),
    exercises: (Array.isArray(d && d.exercises) ? d.exercises : []).slice(0, 20).map(x => ({ name: str(x && x.name, 90), sets: clampN(x && x.sets, 1, 10, 3), repMin: clampN(x && x.repMin, 1, 600, 8), repMax: clampN(x && x.repMax, 1, 600, 12), rest: clampN(x && x.rest, 0, 600, 90) })).filter(x => x.name) }));
  if (!days.length) return null;
  return { instruction, plan: { name: str(p.name, 60), days } };
}
