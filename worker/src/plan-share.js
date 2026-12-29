// Shared plan links. POST /plans/share stores a plan (no weights, no personal data) under a short id;
// GET /plans/share/<id> returns it; GET /p/<id> is the branded web page for people without the app.
// Nothing about the sender is stored: no account, no IP (rate-limit counters are the same per-IP windows the rest of the API uses).
import { HttpError } from './errors.js';

export const SHARE_MAX_BODY = 32 * 1024;
export const SHARE_TTL_MS = 365 * 864e5; // links work for a year
const ID_RE = /^[A-Za-z0-9]{8,12}$/;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export const SHARE_SCHEMA = `CREATE TABLE IF NOT EXISTS shared_plans (
  id TEXT PRIMARY KEY,
  plan TEXT NOT NULL,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL
)`;

const str = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n) : '';
const clamp = (v, lo, hi, d) => { v = Math.round(+v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };

// Keep only plan content. Weights and any other fields (ids, history, account data) are dropped.
export function cleanSharedPlan(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.days)) throw new HttpError(400, 'No plan', 'bad_plan');
  const days = p.days.slice(0, 14).map((d, i) => {
    if (!d || typeof d !== 'object') return null;
    const ex = (Array.isArray(d.exercises) ? d.exercises : []).slice(0, 20).map(e => {
      const name = str(e && e.name, 90); if (!name) return null;
      let lo = clamp(e.repMin, 1, 600, 8), hi = clamp(e.repMax, 1, 600, lo); if (hi < lo) [lo, hi] = [hi, lo];
      const o = { name, sets: clamp(e.sets, 1, 10, 3), repMin: lo, repMax: hi };
      if (e.rest !== '' && e.rest != null && Number.isFinite(+e.rest)) o.rest = clamp(e.rest, 0, 600, 90);
      const note = str(e.note, 140); if (note) o.note = note;
      return o;
    }).filter(Boolean);
    const rest = !!d.rest && !ex.length;
    return { name: str(d.name, 40) || (rest ? 'Rest' : 'Day ' + (i + 1)), rest, exercises: rest ? [] : ex };
  }).filter(d => d && (d.rest || d.exercises.length));
  if (!days.some(d => !d.rest)) throw new HttpError(400, 'The plan has no exercises', 'bad_plan');
  const out = { name: str(p.name, 60) || 'Shared plan', days };
  const notes = str(p.notes, 400); if (notes) out.notes = notes;
  if (p.schedule === 'week' || p.schedule === 'rotate') out.schedule = p.schedule;
  return out;
}

function newId(n = 8) {
  const b = new Uint8Array(n); crypto.getRandomValues(b);
  let s = ''; for (const x of b) s += ALPHABET[x % ALPHABET.length];
  return s;
}

async function ensure(env) { await env.DB.prepare(SHARE_SCHEMA).run(); }

export async function createShare(req, env, { body, rateLimit, now }) {
  await rateLimit(env, req, 'planshare');
  const b = await body(req, SHARE_MAX_BODY);
  const plan = cleanSharedPlan(b && b.plan);
  await ensure(env);
  if (Math.random() < 0.05) await env.DB.prepare('DELETE FROM shared_plans WHERE expires<?').bind(now()).run();
  for (let i = 0; i < 5; i++) {
    const id = newId();
    try {
      await env.DB.prepare('INSERT INTO shared_plans(id,plan,created,expires) VALUES(?,?,?,?)').bind(id, JSON.stringify(plan), now(), now() + SHARE_TTL_MS).run();
      return { id, path: '/p/' + id };
    } catch (e) { if (!/UNIQUE|constraint/i.test(String(e && e.message))) throw e; }
  }
  throw new HttpError(500, 'Could not create link');
}

export async function readShare(env, id, now) {
  if (!ID_RE.test(id || '')) return null;
  await ensure(env);
  const row = await env.DB.prepare('SELECT plan,expires FROM shared_plans WHERE id=?').bind(id).first();
  if (!row || row.expires < now()) return null;
  try { return JSON.parse(row.plan); } catch { return null; }
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PLAY = 'https://play.google.com/store/apps/details?id=app.simplelift';

export function sharePage(plan, id, appUrl) {
  const days = plan ? plan.days.map(d => d.rest
    ? '<div class="day rest"><b>' + esc(d.name) + '</b> <span>Rest</span></div>'
    : '<div class="day"><b>' + esc(d.name) + '</b><ul>' + d.exercises.map(e => '<li><span>' + esc(e.name) + '</span><span>' + e.sets + ' × ' + (e.repMin === e.repMax ? e.repMin : e.repMin + '–' + e.repMax) + '</span></li>').join('') + '</ul></div>').join('') : '';
  const title = plan ? esc(plan.name) : 'Plan not found';
  const open = appUrl ? '<a class="btn alt" href="' + esc(appUrl) + '">Open in My Bench Pad</a>' : '';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">' +
    '<title>' + title + ' · My Bench Pad</title><style>' +
    'body{margin:0;background:#0a0828;color:#eef1ff;font:16px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background-image:linear-gradient(160deg,#1b1464,#0a3d62 60%,#0a0828);min-height:100vh}' +
    'main{max-width:520px;margin:0 auto;padding:28px 16px 40px}.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:20px}.brand i{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#5ee8b2,#3ccf97);display:inline-block}' +
    'h1{font-size:24px;margin:22px 0 6px}.mut{color:#b9c0e6}.card{background:rgba(20,20,70,.6);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:14px 16px;margin-top:14px}' +
    '.day{padding:8px 0;border-bottom:1px solid rgba(255,255,255,.08)}.day:last-child{border:0}.day ul{list-style:none;margin:6px 0 0;padding:0}.day li{display:flex;justify-content:space-between;gap:10px;padding:3px 0;color:#dfe3ff}.rest span{color:#b9c0e6}' +
    '.btn{display:block;text-align:center;margin-top:14px;padding:14px;border-radius:14px;font-weight:800;text-decoration:none;background:linear-gradient(135deg,#5ee8b2,#3ccf97);color:#04281a}.btn.alt{background:transparent;border:1px solid #5ee8b2;color:#5ee8b2}' +
    '</style></head><body><main><div class="brand"><i></i>My Bench Pad</div>' +
    (plan ? '<p class="mut" style="margin-top:18px">A friend shared a plan with you</p><h1>' + title + '</h1>' +
      '<div class="card">' + days + '</div>' + open +
      '<a class="btn" href="' + PLAY + '">Get it on Google Play</a><p class="mut">Open this link on your Android phone with My Bench Pad installed to add the plan to your plans.</p>'
      : '<h1>Plan not found</h1><p class="mut">This shared plan link is invalid or has expired.</p><a class="btn" href="' + PLAY + '">Get it on Google Play</a>') +
    '</main></body></html>';
}

// Android App Links verification file. SHARE_APP_SHA256 = comma-separated SHA-256 fingerprints of the app signing cert (Play App Signing).
export function assetLinks(env) {
  const fps = String(env.SHARE_APP_SHA256 || '').split(',').map(s => s.trim().toUpperCase()).filter(s => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  return JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: env.GOOGLE_PACKAGE_NAME || 'app.simplelift', sha256_cert_fingerprints: fps } }]);
}
