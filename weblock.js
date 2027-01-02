// Website / PWA lock. The web version cannot use Google Play Billing, so outside the Android app it shows a branded
// "Get it on Google Play" page instead of the app. Legal documents, delete.html and shared-plan links keep working
// (a shared link shows the plan summary + Get it on Google Play).
// Developer / test escape: ?dev=1 on localhost / 127.0.0.1 only (remembered for the tab, since share links clear the query).
'use strict';
const WebLock = (() => {
  const PLAY = typeof PLAY_URL === 'string' ? PLAY_URL : 'https://play.google.com/store/apps/details?id=app.simplelift';
  const native = () => { try { const C = window.Capacitor; return !!(C && (typeof C.isNativePlatform === 'function' ? C.isNativePlatform() : (typeof C.getPlatform === 'function' && C.getPlatform() !== 'web'))); } catch (e) { return false; } };
  const local = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  function dev() {
    if (!local()) return false;
    try {
      if (new URLSearchParams(location.search).get('dev') === '1') { sessionStorage.setItem('simplelift_dev', '1'); return true; }
      return sessionStorage.getItem('simplelift_dev') === '1';
    } catch (e) { return false; }
  }
  function shareId() {
    try {
      const x = new URL(location.href);
      let m = x.pathname.match(/\/p\/([A-Za-z0-9]{8,12})\/?$/); if (m) return m[1];
      const q = x.searchParams.get('share'); if (q && /^[A-Za-z0-9]{8,12}$/.test(q)) return q;
      m = x.hash.match(/#\/?p\/([A-Za-z0-9]{8,12})/); if (m) return m[1];
    } catch (e) {}
    return null;
  }
  const locked = !native() && !dev();
  const SID = locked ? shareId() : null;
  const S = { state: SID ? 'loading' : 'none', plan: null };
  const tt = (k, fb) => { try { if (typeof t === 'function') { const s = t(k); if (s && s !== k) return s; } } catch (e) {} return fb; };
  const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = () => (typeof API_URL === 'string' ? API_URL : '').replace(/\/+$/, '');

  function links() {
    const base = api();
    return '<nav class="wl-links" aria-label="Legal"><a href="' + E(base + '/terms') + '">' + E(tt('lg.terms', 'Terms of Use')) + '</a><a href="' + E('https://mybenchpad.com/privacy') + '">' + E(tt('lg.privacy', 'Privacy Policy')) + '</a><a href="' + E(base + '/health') + '">' + E(tt('lg.health', 'Health & Safety')) + '</a><a href="https://mybenchpad.com/delete">' + E(tt('acc.del', 'Delete account')) + '</a></nav>';
  }
  function sharedHtml() {
    if (S.state === 'loading') return '<p class="wl-mut">' + E(tt('wl.loading', 'Loading shared plan…')) + '</p>';
    if (S.state !== 'ready' || !S.plan) return '<h1>' + E(tt('wl.unavailable', 'Plan not available')) + '</h1><p class="wl-mut">' + E(tt('wl.notFound', 'This shared plan link is invalid or has expired.')) + '</p>';
    const p = S.plan;
    return '<p class="wl-mut wl-from">' + E(tt('wl.friend', 'A friend shared a plan with you')) + '</p><h1>' + E(p.name) + '</h1><div class="wl-card">' +
      (p.days || []).map(d => d.rest ? '<div class="wl-day"><b>' + E(d.name) + '</b>' + (String(d.name || '').toLowerCase().includes(String(tt('rest', 'Rest')).toLowerCase()) || /\brest\b/i.test(String(d.name || '')) ? '' : ' <span class="wl-mut">' + E(tt('rest', 'Rest')) + '</span>') + '</div>'
        : '<div class="wl-day"><b>' + E(d.name) + '</b><ul>' + (d.exercises || []).map(e => '<li><span>' + E(e.name) + '</span><span>' + E(e.sets) + ' × ' + E(e.repMin === e.repMax ? e.repMin : e.repMin + '–' + e.repMax) + '</span></li>').join('') + '</ul></div>').join('') +
      '</div><p class="wl-mut">' + E(tt('wl.get', 'Get My Bench Pad on Google Play to add this plan and start training.')) + '</p>';
  }
  function paint() {
    if (!locked) return;
    document.body.classList.add('weblock');
    let el = document.getElementById('wl');
    if (!el) { el = document.createElement('main'); el.id = 'wl'; document.body.appendChild(el); }
    el.innerHTML = '<div class="wl-brand"><img src="bench-mark.png" alt="" width="72" height="72"><div>My Bench Pad</div></div>' +
      (SID ? '<div class="wl-shared">' + sharedHtml() + '</div>'
        : '<h1>' + E(tt('wl.pitch', 'Your workout plans, made simple.')) + '</h1><p class="wl-mut">' + E(tt('wl.sub', 'My Bench Pad is an Android app. Log every set, follow guided and pre-built plans, and track your progress.')) + '</p>') +
      '<a class="wl-play" id="wlPlay" href="' + E(PLAY) + '" rel="noopener"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="currentColor"><path d="M4 3.5v17l14-8.5z"/></svg>' + E(tt('wl.play', 'Get it on Google Play')) + '</a>' +
      links();
  }
  async function loadShared() {
    try {
      const r = await fetch(api() + '/plans/share/' + encodeURIComponent(SID), { cache: 'no-store' });
      const j = r.ok ? await r.json() : null;
      if (j && j.plan && Array.isArray(j.plan.days)) { S.plan = j.plan; S.state = 'ready'; } else S.state = 'error';
    } catch (e) { S.state = 'error'; }
    paint();
  }
  if (locked) {
    document.documentElement.classList.add('weblock');
    const start = () => { paint(); if (SID) loadShared(); };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }
  return { locked, paint, dev, shareId: SID, state: S };
})();
window.WebLock = WebLock; window.SL_WEB_LOCK = WebLock.locked;
