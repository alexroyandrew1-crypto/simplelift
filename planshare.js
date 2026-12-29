// Share a plan as a link. Share -> POST /plans/share (plan only: no weights, no personal data) -> short link <SHARE_BASE>/p/<id>
// -> the phone's share sheet (same Capacitor Share / navigator.share path as Settings > Share My Bench Pad).
// If the link cannot be made (offline, server error), fall back to sharing a readable text version of the plan.
// Opening a link: ?share=<id> or #/p/<id> on the web app, or the Android App Link https://<domain>/p/<id> passed in by the wrapper
// (Capacitor App plugin: getLaunchUrl / appUrlOpen).
'use strict';
const PlanShare = (() => {
  const tt = (k, v, fb) => { try { const s = t(k, v); if (s !== k) return s; } catch (e) {} return fb == null ? k : String(fb).replace(/\{(\w+)\}/g, (m, x) => v && v[x] != null ? v[x] : m); };
  const api = () => (typeof API_URL === 'string' ? API_URL : '').replace(/\/+$/, '');
  const linkBase = () => (typeof SHARE_BASE === 'string' && SHARE_BASE ? SHARE_BASE : api()).replace(/\/+$/, '');
  const PLAY = typeof PLAY_URL === 'string' ? PLAY_URL : 'https://play.google.com/store/apps/details?id=app.simplelift';

  // Plan content only. Weights, ids, history and settings never leave the phone.
  function sharePayload(p) {
    return { name: String(p.name || '').slice(0, 60), notes: p.notes ? String(p.notes).slice(0, 400) : undefined, schedule: p.schedule === 'rotate' ? 'rotate' : p.schedule === 'week' ? 'week' : undefined,
      days: (p.days || []).map(d => ({ name: String(d.name || '').slice(0, 40), rest: !!d.rest, exercises: d.rest ? [] : (d.exercises || []).filter(e => String(e.name || '').trim()).map(e => {
        const o = { name: String(e.name).trim().slice(0, 90), sets: +e.sets || 3, repMin: +e.repMin || 8, repMax: +e.repMax || +e.repMin || 12 };
        if (e.rest !== '' && e.rest != null) o.rest = +e.rest; if (e.note) o.note = String(e.note).slice(0, 140); return o; }) })) };
  }
  function textVersion(p) {
    const lines = [String(p.name || 'My Bench Pad plan')];
    (p.days || []).forEach(d => { lines.push(''); lines.push(d.name + (d.rest ? ': Rest' : '')); if (!d.rest) (d.exercises || []).forEach(e => lines.push('- ' + e.name + ' ' + e.sets + 'x' + (e.repMin === e.repMax ? e.repMin : e.repMin + '-' + e.repMax))); });
    if(typeof isIOSApp==='function'&&isIOSApp()){const u=typeof APP_STORE_URL==='string'?APP_STORE_URL:'';if(u)lines.push('',tt('ps.getIOS',null,'Get My Bench Pad on the App Store:')+' '+u)} // iOS: never the Play link
    else lines.push('', tt('ps.get', null, 'Get My Bench Pad on Google Play:') + ' ' + PLAY);
    return lines.join('\n');
  }
  async function createLink(p) {
    if (!api() || typeof fetch !== 'function' || (typeof navigator !== 'undefined' && navigator.onLine === false)) throw new Error('offline');
    const ctl = typeof AbortController === 'function' ? new AbortController() : null; const to = ctl && setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(api() + '/plans/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: sharePayload(p) }), signal: ctl && ctl.signal });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j || !/^[A-Za-z0-9]{8,12}$/.test(j.id || '')) throw new Error('share failed');
      return linkBase() + '/p/' + j.id;
    } finally { if (to) clearTimeout(to); }
  }
  async function send(opts) {
    const S = typeof capPlugin === 'function' ? capPlugin('Share') : null;
    if (S && typeof S.share === 'function') { try { await S.share(Object.assign({ dialogTitle: tt('ps.share', null, 'Share plan') }, opts)); return 'native'; } catch (e) { if (/cancel/i.test(String(e && e.message || e))) return 'cancelled'; } }
    else if (typeof navigator.share === 'function') { try { await navigator.share(opts); return 'web'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; } }
    const ok = typeof copyText === 'function' ? await copyText(opts.url || opts.text) : false;
    toast(ok ? tt('ps.copied', null, 'Plan link copied') : (opts.url || ''), ok ? '' : 'err'); return ok ? 'copied' : 'none';
  }
  async function sharePlan(p) {
    if (!p) return 'none';
    let url = null;
    try { url = await createLink(p); } catch (e) { url = null; }
    const msg = tt('ps.msg', { name: p.name }, 'Check out my workout plan "' + p.name + '" on My Bench Pad');
    if (url) return send({ title: p.name, text: msg, url });
    toast(tt('ps.offline', null, 'Could not create a link, sharing the plan as text instead'));
    return send({ title: p.name, text: textVersion(p) });
  }
  const btn = (id, cls) => '<button type="button" class="icon-btn pb-share ' + (cls || '') + '" data-act="sharePlan" data-id="' + esc(id) + '" aria-label="' + esc(tt('ps.share', null, 'Share plan')) + '" title="' + esc(tt('ps.share', null, 'Share plan')) + '"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg></button>';

  // ---- receiving ----
  const R = { id: null, plan: null, state: 'idle', err: '' };
  function idFromUrl(u) {
    try {
      const x = new URL(u, location.href);
      let m = x.pathname.match(/\/p\/([A-Za-z0-9]{8,12})\/?$/); if (m) return m[1];
      const q = x.searchParams.get('share'); if (q && /^[A-Za-z0-9]{8,12}$/.test(q)) return q;
      m = x.hash.match(/#\/?p\/([A-Za-z0-9]{8,12})/); if (m) return m[1];
    } catch (e) {}
    return null;
  }
  async function fetchShared(id) {
    const r = await fetch(api() + '/plans/share/' + encodeURIComponent(id), { cache: 'no-store' });
    if (r.status === 404) throw new Error('notfound');
    const j = await r.json();
    if (!r.ok || !j.plan || !Array.isArray(j.plan.days)) throw new Error('bad');
    return j.plan;
  }
  // shared JSON -> Store plan (fresh ids, no weights)
  function toStorePlan(sp) {
    const uid = () => Store.uid();
    return { id: uid(), name: String(sp.name || 'Shared plan').slice(0, 60), created: Date.now(), next: 0, ...(sp.notes ? { notes: String(sp.notes).slice(0, 400) } : {}), ...(sp.schedule ? { schedule: sp.schedule } : {}),
      days: sp.days.map((d, i) => ({ id: uid(), name: String(d.name || 'Day ' + (i + 1)).slice(0, 40), rest: !!d.rest && !(d.exercises || []).length,
        exercises: d.rest ? [] : (d.exercises || []).map(e => ({ id: uid(), name: String(e.name), sets: +e.sets || 3, repMin: +e.repMin || 8, repMax: +e.repMax || +e.repMin || 12, weight: '', rest: e.rest != null ? +e.rest : restFor(e.name), note: e.note || '' })) })) };
  }
  async function open(id) {
    if (!id) return;
    R.id = id; R.plan = null; R.state = 'loading'; R.err = '';
    stack = []; go('shared', {}, false);
    try { R.plan = await fetchShared(id); R.state = 'ready'; }
    catch (e) { R.state = 'error'; R.err = e && e.message === 'notfound' ? tt('ps.notFound', null, 'This shared plan link is invalid or has expired.') : tt('ps.loadFail', null, 'Could not load the shared plan. Check your connection and try again.'); }
    if (route.v === 'shared') render();
  }
  function view() {
    if (R.state === 'loading') return '<div class="card center"><div class="mut">' + esc(tt('ps.loading', null, 'Loading shared plan…')) + '</div></div>';
    if (R.state !== 'ready' || !R.plan) return '<div class="card center"><h3>' + esc(tt('ps.unavailable', null, 'Plan not available')) + '</h3><div class="mut">' + esc(R.err) + '</div><button type="button" class="btn" data-act="psClose">' + esc(tt('ps.close', null, 'Close')) + '</button></div>';
    const p = R.plan;
    return '<div class="card pb-shared-h"><div class="mut">' + esc(tt('ps.friend', null, 'Friend shared a plan:')) + '</div><h2 class="pb-h">' + esc(p.name) + '</h2><div class="mut">' + esc(t('n.trainingDay', { n: p.days.filter(d => !d.rest).length })) + '</div></div>' +
      p.days.map(d => '<div class="card"><b>' + esc(d.name) + '</b>' + (d.rest ? ' <span class="tag">' + esc(tt('rest', null, 'Rest')) + '</span>' : '<div class="exlist">' + (d.exercises || []).map(e => '<div class="between lrow"><span>' + esc(I18N.exName(e.name)) + '</span><span class="right mut">' + e.sets + '×' + (e.repMin === e.repMax ? e.repMin : e.repMin + '–' + e.repMax) + '</span></div>').join('') + '</div>') + '</div>').join('') +
      foot('<button type="button" class="btn" data-act="psClose">' + esc(tt('ps.notNow', null, 'Not now')) + '</button>', '<button type="button" class="btn acc" data-act="psAdd">＋ ' + esc(tt('ps.add', null, 'Add to my plans')) + '</button>');
  }
  function add() {
    if (R.state !== 'ready' || !R.plan) return;
    if (typeof Paywall !== 'undefined' && Paywall && Paywall.gateSave()) return; // not subscribed: the trial paywall, same as saving any new plan
    const p = toStorePlan(R.plan);
    // Importing normally only adds the plan; activating it later goes through ACT.activate.
    const addPlan = discarded => {
      Store.upsertPlan(p);
      toast(tt('ps.added', { name: p.name }, 'Added "' + p.name + '" to your plans'));
      R.state = 'idle'; stack = []; go(discarded ? 'home' : 'plans', {}, false);
    };
    return db().activePlanId ? addPlan(false) : withPlanSwitchConfirm(p.id, addPlan);
  }
  function start() {
    const id = idFromUrl(location.href);
    if (id) { try { history.replaceState(null, '', location.pathname); } catch (e) {} setTimeout(() => open(id), 0); }
    const A = typeof capPlugin === 'function' ? capPlugin('App') : null;
    if (A) {
      try { if (typeof A.getLaunchUrl === 'function') A.getLaunchUrl().then(r => { const i = r && r.url && idFromUrl(r.url); if (i && i !== R.id) open(i); }).catch(() => {}); } catch (e) {}
      try { if (typeof A.addListener === 'function') A.addListener('appUrlOpen', ev => { const i = ev && ev.url && idFromUrl(ev.url); if (i) open(i); }); } catch (e) {}
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0);
  return { sharePlan, sharePayload, textVersion, createLink, open, view, add, idFromUrl, toStorePlan, btn, R };
})();

VIEWS.shared = () => PlanShare.view();
TITLES.shared = 'ps.title'; ROOT.shared = 'plans';
ACT.sharePlan = b => { const id = b.dataset.id; const p = id === 'draft' ? draft : id === 'pb' ? pbPreviewPlan() : Store.plan(id) || (id === 'active' ? Store.activePlan() : null); PlanShare.sharePlan(p); };
ACT.psAdd = () => PlanShare.add();
ACT.psClose = () => { PlanShare.R.state = 'idle'; stack = []; go(db().plans.length ? 'plans' : 'home', {}, false); };
function pbPreviewPlan() { const w = PB.work(); if (!w) return null; const days = PB.weekDays(w, PB.S.week); return { name: PB.planTitle(w.meta), days }; }
