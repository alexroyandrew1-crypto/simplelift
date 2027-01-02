// Cloudflare Workers AI as the primary AI provider (text + photos), with xAI Grok kept as the fallback in index.js.
// Uses the [ai] binding "AI" (env.AI.run). Never stores or logs plan text, photos or model output.

export const CF_DEFAULT_TEXT_MODEL = '@cf/google/gemma-4-26b-a4b-it';
export const CF_DEFAULT_VISION_MODEL = '@cf/google/gemma-4-26b-a4b-it';

// Neurons per 1M tokens, from https://developers.cloudflare.com/workers-ai/platform/pricing/ (Dec 2026).
// Unknown models fall back to the default model's rates. Override with CF_AI_NEURONS_IN / CF_AI_NEURONS_OUT.
export const CF_NEURON_RATES = {
  '@cf/google/gemma-4-26b-a4b-it': { in: 9091, out: 27273 },
  '@cf/zai-org/glm-4.7-flash': { in: 5500, out: 36400 },
  '@cf/openai/gpt-oss-20b': { in: 18182, out: 27273 },
  '@cf/openai/gpt-oss-120b': { in: 31818, out: 68182 },
  '@cf/meta/llama-4-scout-17b-16e-instruct': { in: 24545, out: 77273 },
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast': { in: 26668, out: 204805 },
  '@cf/meta/llama-3.2-11b-vision-instruct': { in: 4410, out: 61493 },
  '@cf/mistralai/mistral-small-3.1-24b-instruct': { in: 31876, out: 50488 },
  '@cf/ibm-granite/granite-4.0-h-micro': { in: 1542, out: 10158 },
};
export const CF_USD_PER_1K_NEURONS = 0.011; // Workers Paid price above the free 10,000 neurons/day
export const CF_FREE_NEURONS_PER_DAY = 10000;

const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) && n >= 0 ? n : d; };

// AI_PROVIDER: "auto" (default: Workers AI first when the binding exists, else Grok), "workers" (Workers AI only), "xai" (old behaviour).
export function providerMode(env) {
  const m = String(env.AI_PROVIDER || 'auto').toLowerCase();
  return m === 'xai' || m === 'workers' ? m : 'auto';
}
export const workersAiOn = env => providerMode(env) !== 'xai' && !!env.AI && typeof env.AI.run === 'function';
export const cfModel = (env, kind) => kind === 'image'
  ? (env.CF_AI_VISION_MODEL || CF_DEFAULT_VISION_MODEL)
  : (env.CF_AI_MODEL || CF_DEFAULT_TEXT_MODEL);

export function neuronRates(env, model) {
  const base = CF_NEURON_RATES[model] || CF_NEURON_RATES[CF_DEFAULT_TEXT_MODEL];
  return { in: num(env.CF_AI_NEURONS_IN, base.in), out: num(env.CF_AI_NEURONS_OUT, base.out) };
}
export function neuronsFor(usage, env, model) {
  const R = neuronRates(env, model), u = usage || {};
  if (num(u.neurons, 0) > 0) return Math.ceil(+u.neurons); // Workers AI reports the actual neurons used
  return Math.ceil((num(u.prompt_tokens, 0) * R.in + num(u.completion_tokens, 0) * R.out) / 1e6);
}
// estimated USD micros at the paid rate (what it would cost above the free daily allocation), with the same 20% margin as xAI
export const neuronsToMicros = n => Math.ceil(n / 1000 * CF_USD_PER_1K_NEURONS * 1e6 * 1.2);
// our own daily neuron budget before Workers AI is skipped in favour of Grok (default = the free allocation)
export const cfDailyNeuronLimit = env => Math.round(num(env.CF_AI_DAILY_NEURONS, CF_FREE_NEURONS_PER_DAY));

// Pull the text (or already-parsed object) out of the different shapes Workers AI returns.
export function cfContent(res) {
  if (res == null) return null;
  if (typeof res === 'string') return res;
  if (res.response != null) return res.response;
  const c = res.choices && res.choices[0] && res.choices[0].message && res.choices[0].message.content;
  if (c != null) return Array.isArray(c) ? c.map(p => (p && p.text) || '').join('') : c;
  if (res.result != null) return cfContent(res.result);
  return null;
}
export function cfUsage(res) {
  const u = (res && (res.usage || (res.result && res.result.usage))) || null;
  if (!u) return null;
  const pin = num(u.prompt_tokens ?? u.input_tokens, 0), pout = num(u.completion_tokens ?? u.output_tokens, 0);
  const neurons = num(u.neurons, 0);
  return { prompt_tokens: pin, completion_tokens: pout, ...(neurons > 0 ? { neurons } : {}) };
}
// Parse JSON from model text: plain JSON, a ```json fence, or JSON with text around it.
export function parseJsonLoose(c) {
  if (c && typeof c === 'object') return c;
  if (typeof c !== 'string') throw new Error('no_content');
  let s = c.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(s); } catch { }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1));
  throw new Error('bad_json');
}
// Models sometimes drift from the schema (day names under "day", a single "reps" instead of repMin/repMax,
// days as an object keyed by weekday). Map those onto the app schema before validating.
const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const repsOf = v => { if (typeof v === 'number') return [v, v]; const m = String(v ?? '').match(/\d+/g); return m ? [+m[0], +m[m.length - 1]] : null; };
export function coercePlan(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return p;
  let days = p.days;
  if (days && typeof days === 'object' && !Array.isArray(days)) {
    const keys = Object.keys(days);
    const wk = k => WEEK.indexOf(k.toLowerCase().replace(/[^a-z].*$/, ''));
    if (keys.length && keys.every(k => wk(k) >= 0)) keys.sort((a, b) => wk(a) - wk(b));
    days = keys.map(k => ({ name: k, ...(days[k] && typeof days[k] === 'object' ? days[k] : {}) }));
  }
  if (!Array.isArray(days)) return p;
  days = days.map(d => {
    if (!d || typeof d !== 'object') return d;
    const o = { ...d };
    if (typeof o.name !== 'string' && typeof o.day === 'string') o.name = o.day;
    if (Array.isArray(o.exercises)) o.exercises = o.exercises.map(e => {
      if (typeof e === 'string') return { name: e };
      if (!e || typeof e !== 'object') return e;
      const x = { ...e };
      if (x.repMin == null && x.repMax == null && x.reps != null) { const r = repsOf(x.reps); if (r) { x.repMin = r[0]; x.repMax = r[1]; } }
      if (typeof x.name !== 'string' && typeof x.exercise === 'string') x.name = x.exercise;
      return x;
    });
    return o;
  });
  return { ...p, days };
}

// Strict-ish schema check before the existing normaliser: the object must look like the plan schema
// (days[] of objects, each exercise an object with a non-empty string name). normPlan then clamps/caps as before.
export function checkPlanShape(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p) || !Array.isArray(p.days)) throw new Error('bad_shape');
  let named = 0;
  for (const d of p.days) {
    if (!d || typeof d !== 'object') throw new Error('bad_shape');
    if (d.exercises != null && !Array.isArray(d.exercises)) throw new Error('bad_shape');
    for (const e of d.exercises || []) {
      if (typeof e === 'string' ? !e.trim() : !(e && typeof e === 'object' && typeof e.name === 'string' && e.name.trim())) throw new Error('bad_shape');
      named++;
    }
  }
  if (!named) throw new Error('bad_shape');
  return p;
}

// Rough token estimate when a response carries no usage (about 4 chars per token; images ~1,600 tokens each).
export function estimateUsage(msgs, outText, images = 0) {
  const chars = JSON.stringify(msgs.map(m => typeof m.content === 'string' ? m.content : (m.content || []).filter(p => p.type === 'text'))).length;
  const out = typeof outText === 'string' ? outText.length : JSON.stringify(outText || '').length;
  return { prompt_tokens: Math.ceil(chars / 4) + 1600 * images, completion_tokens: Math.ceil(out / 4), estimated: true };
}

export function isNeuronLimitError(e) {
  const s = String((e && (e.message || e)) || '') + ' ' + String((e && e.code) || '');
  return /neuron|daily free allocation|allocation|quota|3040|4006|capacity|rate.?limit|too many requests|429/i.test(s);
}

function withTimeout(p, ms) {
  let t; const timeout = new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error('workers ai timeout'), { name: 'TimeoutError' })), ms); });
  return Promise.race([p, timeout]).finally(() => clearTimeout(t));
}

// One Workers AI call. Returns { content, usage, model }. Throws on transport/model errors.
export async function cfRun(env, kind, msgs, schema, timeoutMs) {
  const model = cfModel(env, kind);
  // Gemma 4 thinks by default, which made plan requests take 45-80 s; turning thinking off keeps them well under the app's 50 s limit.
  // json_schema mode has been reported to stall on Gemma 4, so ask for a JSON object and put the schema in the system prompt.
  const withSchema = msgs.map((m, i) => i === 0 && m.role === 'system'
    ? { ...m, content: m.content + ' JSON schema for your answer: ' + JSON.stringify(schema) }
    : m);
  const extra = String(env.CF_AI_THINKING || 'off').toLowerCase() === 'on' ? {} : { chat_template_kwargs: { enable_thinking: false } };
  const fmt = String(env.CF_AI_JSON_MODE || 'json_object').toLowerCase();
  const req = { messages: fmt === 'json_schema' ? msgs : withSchema, max_tokens: 4000, temperature: 0.3, ...extra,
    ...(fmt === 'none' ? {} : fmt === 'json_schema' ? { response_format: { type: 'json_schema', json_schema: schema } } : { response_format: { type: 'json_object' } }) };
  let res;
  try { res = await withTimeout(env.AI.run(model, req), timeoutMs); }
  catch (e) {
    // some models reject response_format; retry that one case without it (the prompt already says "Return JSON only")
    if (!isNeuronLimitError(e) && /response_format|json mode|json_schema|5025|not supported/i.test(String(e && e.message || e))) {
      const { response_format, ...plain } = req;
      res = await withTimeout(env.AI.run(model, plain), timeoutMs);
    } else throw e;
  }
  return { content: cfContent(res), usage: cfUsage(res), model };
}
