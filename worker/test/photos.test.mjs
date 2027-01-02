// v52 Progress photos API: auth required, per-user isolation, JPEG/WebP magic bytes, 350 KB limit, 100-photo cap,
// delete + tombstones, and account deletion cascade. D1 is mocked with sql.js. Run: node test/photos.test.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import initSqlJs from 'sql.js';
import { stageWorker } from './load-worker.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.join(dir, '..');
const built = path.join(stageWorker(path.join(dir, '.build-photos')), 'index.mjs');
const W = (await import(pathToFileURL(built).href)).default;
const SQL = await initSqlJs();
const sdb = new SQL.Database();
sdb.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
for (const f of fs.readdirSync(path.join(root, 'migrations')).filter(f => f.endsWith('.sql')).sort()) {
  try { sdb.exec(fs.readFileSync(path.join(root, 'migrations', f), 'utf8')); } catch (e) { if (!/duplicate column/i.test(String(e.message))) throw e; }
}
class Stmt { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a.map(x => x instanceof Uint8Array ? x : x); return this; }
  _rows() { const st = sdb.prepare(this.sql); st.bind(this.args); const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out; }
  async first() { return this._rows()[0] || null; } async all() { return { results: this._rows() }; } async run() { this._rows(); return { success: true }; } }
const DB = { prepare: s => new Stmt(s), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
const env = { DB, PBKDF2_PASSES: '1', ALLOWED_ORIGIN: 'https://localhost', FETCH: async () => new Response('{}', { status: 200 }) };
let ip = 1, pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } };
async function call(method, p, b, tok, origin) {
  const res = await W.fetch(new Request('http://x' + p, { method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.1.0.' + (ip++ % 250), ...(tok ? { Authorization: 'Bearer ' + tok } : {}), ...(origin ? { Origin: origin } : {}) }, body: b ? JSON.stringify(b) : undefined }), env);
  const ct = res.headers.get('Content-Type') || '';
  if (ct.startsWith('image/')) return { s: res.status, bytes: new Uint8Array(await res.arrayBuffer()), ct, h: res.headers };
  return { s: res.status, j: await res.json().catch(() => null), h: res.headers };
}
const pw = 'correct horse 1';
const mk = async (email) => { const x = await call('POST', '/register', { email, password: pw }); sdb.run('UPDATE users SET verified=1 WHERE email=?', [email]); return x.j.token; };
const uid = email => sdb.exec('SELECT id FROM users WHERE email=?', [email])[0].values[0][0];
const jpeg = (n = 2000, fill = 7) => { const b = new Uint8Array(n); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; b[3] = 0xe0; for (let i = 4; i < n; i++) b[i] = (i * fill) & 255; b[n - 2] = 0xff; b[n - 1] = 0xd9; return b; };
const webp = (n = 1500) => { const b = new Uint8Array(n); b.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 0); return b; };
const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const b64 = b => Buffer.from(b).toString('base64');

const A = await mk('photoa@test.dev'), B = await mk('photob@test.dev');
let x = await call('GET', '/api/photos', null, null); ok(x.s === 401, 'list without token -> 401');
x = await call('GET', '/api/photos', null, 'a'.repeat(64)); ok(x.s === 401, 'list with bogus token -> 401');
x = await call('POST', '/api/photos', { id: 'photo0001', date: '2026-01-12', image: b64(jpeg()) }, null); ok(x.s === 401, 'upload without token -> 401');
x = await call('GET', '/api/photos', null, A); ok(x.s === 200 && x.j.photos.length === 0, 'A starts with no photos');

const imgA = jpeg(3000, 3);
x = await call('POST', '/api/photos', { id: 'photoA001', date: '2026-01-12', pose: 'front', weight: 186.2, unit: 'lb', image: b64(imgA) }, A);
ok(x.s === 200 && x.j.photo.id === 'photoA001' && x.j.photo.mime === 'image/jpeg' && x.j.photo.bytes === 3000 && x.j.photo.weight === 186.2, 'A uploads a JPEG with pose + weight');
x = await call('POST', '/api/photos', { id: 'photoA002', date: '2026-03-24', pose: 'side', image: b64(webp()) }, A);
ok(x.s === 200 && x.j.photo.mime === 'image/webp' && x.j.photo.weight === null, 'A uploads a WebP without weight');
x = await call('GET', '/api/photos', null, A); ok(x.s === 200 && x.j.photos.map(p => p.id).join() === 'photoA002,photoA001' && !JSON.stringify(x.j).includes('image"'), 'A lists own photos newest first, metadata only');
x = await call('GET', '/api/photos/photoA001/image', null, A);
ok(x.s === 200 && x.ct === 'image/jpeg' && Buffer.compare(Buffer.from(x.bytes), Buffer.from(imgA)) === 0 && /no-store/.test(x.h.get('Cache-Control')), 'A downloads own image bytes unchanged, not cached');
x = await call('GET', '/api/photos/photoA002/image', null, A); ok(x.s === 200 && x.ct === 'image/webp', 'WebP served with its own type');

// isolation
x = await call('GET', '/api/photos', null, B); ok(x.s === 200 && x.j.photos.length === 0, "B cannot list A's photos");
x = await call('GET', '/api/photos/photoA001/image', null, B); ok(x.s === 404, "B cannot download A's image");
x = await call('DELETE', '/api/photos/photoA001', null, B); ok(x.s === 200, "B's delete of A's id is a no-op for A");
x = await call('GET', '/api/photos/photoA001/image', null, A); ok(x.s === 200, "A's photo survives B's delete attempt");
x = await call('GET', '/api/photos', null, A); ok(x.j.deleted.length === 0, "B's delete attempt does not mark A's photo deleted");
x = await call('POST', '/api/photos', { id: 'photoB001', date: '2026-01-12', image: b64(jpeg(1000, 9)) }, B);
ok(x.s === 200, 'B uploads own photo');
x = await call('POST', '/api/photos', { id: 'photoA001', date: '2026-01-12', image: b64(jpeg(1000, 9)) }, B);
ok(x.s === 410, "B cannot reuse an id B deleted earlier (tombstone is per user)");
x = await call('GET', '/api/photos/photoA001/image', null, A); ok(Buffer.compare(Buffer.from(x.bytes), Buffer.from(imgA)) === 0, "B uploading the same id does not overwrite A's image");
x = await call('GET', '/api/photos/photoA001/image', null, null); ok(x.s === 401, 'image without token -> 401');
x = await call('DELETE', '/api/photos/photoA001', null, null); ok(x.s === 401, 'delete without token -> 401');

// validation
x = await call('POST', '/api/photos', { id: 'photoA003', date: '2026-02-01', image: b64(png()) }, A); ok(x.s === 415, 'PNG magic bytes rejected (415)');
x = await call('POST', '/api/photos', { id: 'photoA003', date: '2026-02-01', image: b64(new TextEncoder().encode('<svg onload=alert(1)>')) }, A); ok(x.s === 415, 'non-image content rejected (415)');
x = await call('POST', '/api/photos', { id: 'photoA003', date: '2026-02-01', image: b64(jpeg(350 * 1024 + 1)) }, A); ok(x.s === 413, 'image over 350 KB rejected (413)');
x = await call('POST', '/api/photos', { id: 'photoA003', date: '2026-02-01', image: b64(jpeg(350 * 1024)) }, A); ok(x.s === 200, 'image of exactly 350 KB accepted');
x = await call('POST', '/api/photos', { id: 'photoA004', date: '2026-13-40', image: b64(jpeg()) }, A); ok(x.s === 400, 'bad date rejected');
x = await call('POST', '/api/photos', { id: 'photoA004', date: '2026-02-01', pose: 'top', image: b64(jpeg()) }, A); ok(x.s === 400, 'bad pose rejected');
x = await call('POST', '/api/photos', { id: '../x', date: '2026-02-01', image: b64(jpeg()) }, A); ok(x.s === 400, 'bad id rejected');
x = await call('POST', '/api/photos', { id: 'photoA004', date: '2026-02-01', weight: -5, image: b64(jpeg()) }, A); ok(x.s === 400, 'bad weight rejected');
x = await call('POST', '/api/photos', { id: 'photoA004', date: '2026-02-01', image: '!!!not base64' }, A); ok(x.s === 400, 'bad base64 rejected');

// delete + tombstone
x = await call('DELETE', '/api/photos/photoA003', null, A); ok(x.s === 200, 'A deletes own photo');
x = await call('GET', '/api/photos/photoA003/image', null, A); ok(x.s === 404, 'deleted image is gone');
x = await call('GET', '/api/photos', null, A); ok(!x.j.photos.some(p => p.id === 'photoA003') && x.j.deleted.includes('photoA003'), 'list omits deleted photo and reports it in deleted');
x = await call('POST', '/api/photos', { id: 'photoA003', date: '2026-02-01', image: b64(jpeg()) }, A); ok(x.s === 410, 're-upload of a deleted id -> 410 (another device cannot resurrect it)');

// per-user cap
const idB = uid('photob@test.dev');
const n = sdb.exec("SELECT COUNT(*) FROM progress_photos WHERE user_id='" + uid('photoa@test.dev') + "'")[0].values[0][0];
for (let i = n; i < 100; i++) sdb.run("INSERT INTO progress_photos(id,user_id,date,pose,weight,unit,mime,bytes,image,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)", ['capfill' + String(i).padStart(4, '0'), uid('photoa@test.dev'), '2026-01-01', '', null, '', 'image/jpeg', 10, jpeg(10), 1]);
x = await call('POST', '/api/photos', { id: 'photoA099', date: '2026-02-01', image: b64(jpeg()) }, A); ok(x.s === 409 && x.j.error === 'limit', '101st photo rejected (cap 100)');
x = await call('POST', '/api/photos', { id: 'photoA001', date: '2026-01-13', pose: 'back', image: b64(imgA) }, A); ok(x.s === 200 && x.j.photo.pose === 'back', 'updating an existing photo is allowed at the cap');
x = await call('POST', '/api/photos', { id: 'photoB777', date: '2026-02-01', image: b64(jpeg()) }, B); ok(x.s === 200, "A's cap does not affect B");

// CORS preflight allows DELETE
{
  const res = await W.fetch(new Request('http://x/api/photos/photoA001', { method: 'OPTIONS', headers: { Origin: 'https://localhost', 'Access-Control-Request-Method': 'DELETE' } }), env);
  ok(/DELETE/.test(res.headers.get('Access-Control-Allow-Methods') || ''), 'CORS preflight allows DELETE');
}

// account deletion cascade
const aId = uid('photoa@test.dev');
x = await call('POST', '/auth/delete-account', { password: pw, confirm: 'DELETE' }, A);
ok(x.s === 200 && x.j.deleted === true, 'A deletes account');
const left = sdb.exec("SELECT COUNT(*) FROM progress_photos WHERE user_id='" + aId + "'")[0].values[0][0];
const leftD = sdb.exec("SELECT COUNT(*) FROM progress_photo_deletes WHERE user_id='" + aId + "'")[0].values[0][0];
ok(left === 0 && leftD === 0, 'account deletion removes all of A photos and deletion markers');
const bLeft = sdb.exec("SELECT COUNT(*) FROM progress_photos WHERE user_id='" + idB + "'")[0].values[0][0];
ok(bLeft === 2, "B's photos untouched by A's account deletion (" + bLeft + ')');
x = await call('GET', '/api/photos', null, A); ok(x.s === 401, "A's old token no longer works");

// photos never leak into friends / AI surfaces
const src = ['friends.js', 'progress-chat.js', 'plan-chat.js', 'ai.js'].map(f => fs.readFileSync(path.join(root, 'src', f), 'utf8')).join('\n');
ok(!/progress_photos/.test(src), 'Friends and AI modules never read progress_photos');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
