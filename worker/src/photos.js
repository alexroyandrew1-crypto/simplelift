// v52: Progress photos API. Private to the signed-in account.
// GET /api/photos, POST /api/photos, GET /api/photos/:id/image, DELETE /api/photos/:id
// Photos are never read by Friends, AI prompts, shared plans or watches. Account deletion removes them (see index.js).
export const PHOTO_MAX_BYTES = 350 * 1024;
export const PHOTO_MAX_PER_USER = 100;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sniff(b) {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}
function fromB64(s) {
  if (typeof s !== 'string' || !s || s.length > Math.ceil(PHOTO_MAX_BYTES * 4 / 3) + 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null;
  try { const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; } catch { return null; }
}
function toBytes(v) {
  if (!v) return new Uint8Array();
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (Array.isArray(v)) return new Uint8Array(v);
  if (typeof v === 'string') { const out = new Uint8Array(v.length); for (let i = 0; i < v.length; i++) out[i] = v.charCodeAt(i) & 255; return out; }
  return new Uint8Array();
}
const meta = r => ({ id: r.id, date: r.date, pose: r.pose || '', weight: r.weight == null ? null : r.weight, unit: r.unit || '', mime: r.mime, bytes: r.bytes, createdAt: r.created_at });

// Returns a Response, or null when the path is not a photos route.
export async function photoRoutes(req, env, { path, h, auth, requireVerified, body, rateLimit, HttpError }) {
  if (path !== '/api/photos' && !path.startsWith('/api/photos/')) return null;
  const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...h, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  const a = await auth(req, env, 'web');
  await requireVerified(env, a.userId);
  const uid = a.userId; // every statement below is scoped to this user
  try {
    if (req.method === 'GET' && path === '/api/photos') {
      const rows = (await env.DB.prepare('SELECT id,date,pose,weight,unit,mime,bytes,created_at FROM progress_photos WHERE user_id=? ORDER BY date DESC, created_at DESC').bind(uid).all()).results || [];
      const del = (await env.DB.prepare('SELECT id FROM progress_photo_deletes WHERE user_id=? ORDER BY deleted_at DESC LIMIT 500').bind(uid).all()).results || [];
      return json({ photos: rows.map(meta), deleted: del.map(d => d.id), limit: PHOTO_MAX_PER_USER, maxBytes: PHOTO_MAX_BYTES });
    }
    if (req.method === 'POST' && path === '/api/photos') {
      await rateLimit(env, req, 'photoUpload', 'photo:' + uid);
      const b = await body(req, Math.ceil(PHOTO_MAX_BYTES * 4 / 3) + 4096);
      const id = typeof b.id === 'string' ? b.id : '';
      if (!ID_RE.test(id)) throw new HttpError(400, 'Bad photo id', 'bad_id');
      const date = typeof b.date === 'string' ? b.date : '';
      if (!DATE_RE.test(date) || isNaN(Date.parse(date + 'T12:00:00Z'))) throw new HttpError(400, 'Bad date', 'bad_date');
      const pose = b.pose == null ? '' : String(b.pose);
      if (!['', 'front', 'side', 'back'].includes(pose)) throw new HttpError(400, 'Bad pose', 'bad_pose');
      let weight = null, unit = '';
      if (b.weight != null && b.weight !== '') {
        weight = Number(b.weight);
        if (!isFinite(weight) || weight <= 0 || weight > 2000) throw new HttpError(400, 'Bad weight', 'bad_weight');
        weight = Math.round(weight * 10) / 10;
        unit = b.unit === 'kg' ? 'kg' : 'lb';
      }
      const img = fromB64(b.image);
      if (!img) throw new HttpError(400, 'Bad image data', 'bad_image');
      if (img.length > PHOTO_MAX_BYTES) throw new HttpError(413, 'Photo too large', 'too_large');
      const mime = sniff(img);
      if (!mime) throw new HttpError(415, 'Only JPEG or WebP photos are accepted', 'bad_type');
      const gone = await env.DB.prepare('SELECT id FROM progress_photo_deletes WHERE user_id=? AND id=?').bind(uid, id).first();
      if (gone) throw new HttpError(410, 'This photo was deleted', 'deleted');
      const mine = await env.DB.prepare('SELECT id FROM progress_photos WHERE user_id=? AND id=?').bind(uid, id).first();
      if (!mine) {
        const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM progress_photos WHERE user_id=?').bind(uid).first();
        if (c && c.n >= PHOTO_MAX_PER_USER) throw new HttpError(409, 'Photo limit reached', 'limit');
      }
      const created = Date.now();
      await env.DB.prepare('INSERT INTO progress_photos(id,user_id,date,pose,weight,unit,mime,bytes,image,created_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET date=excluded.date,pose=excluded.pose,weight=excluded.weight,unit=excluded.unit,mime=excluded.mime,bytes=excluded.bytes,image=excluded.image')
        .bind(id, uid, date, pose, weight, unit, mime, img.length, img, created).run();
      const row = await env.DB.prepare('SELECT id,date,pose,weight,unit,mime,bytes,created_at FROM progress_photos WHERE user_id=? AND id=?').bind(uid, id).first();
      return json({ ok: true, photo: meta(row) });
    }
    const im = req.method === 'GET' && path.match(/^\/api\/photos\/([A-Za-z0-9_-]{8,64})\/image$/);
    if (im) {
      const row = await env.DB.prepare('SELECT mime,image FROM progress_photos WHERE user_id=? AND id=?').bind(uid, im[1]).first();
      if (!row) throw new HttpError(404, 'Photo not found', 'not_found');
      return new Response(toBytes(row.image), { status: 200, headers: { ...h, 'Content-Type': row.mime === 'image/webp' ? 'image/webp' : 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' } });
    }
    const dm = req.method === 'DELETE' && path.match(/^\/api\/photos\/([A-Za-z0-9_-]{8,64})$/);
    if (dm) {
      const id = dm[1];
      await env.DB.batch([
        env.DB.prepare('DELETE FROM progress_photos WHERE user_id=? AND id=?').bind(uid, id),
        env.DB.prepare('INSERT INTO progress_photo_deletes(user_id,id,deleted_at) VALUES(?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET deleted_at=excluded.deleted_at').bind(uid, id, Date.now())]);
      return json({ ok: true, deleted: id });
    }
    return json({ error: 'Not found' }, 404);
  } catch (e) {
    if (/no such table/i.test(String(e && e.message))) return json({ error: 'photos_unavailable', message: 'Progress photos are not set up yet' }, 503);
    throw e;
  }
}

// Account deletion: remove every photo and deletion marker for this user.
export async function deleteUserPhotos(env, userId) {
  for (const sql of ['DELETE FROM progress_photos WHERE user_id=?', 'DELETE FROM progress_photo_deletes WHERE user_id=?']) {
    try { await env.DB.prepare(sql).bind(userId).run(); } catch (e) { if (!/no such table/i.test(String(e && e.message))) throw e; }
  }
}
