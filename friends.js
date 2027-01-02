// Friends tab: weekly board, activity feed with fist bumps, add friends (code, QR, invite link), requests,
// friend profiles with "Copy this plan", privacy toggles, block and report. All data comes from the API (/friends...),
// which enforces privacy. The last loaded overview is cached per account so the tab still shows something offline.
'use strict';
const Friends = (() => {
  const tt = (k, v, fb) => { try { const s = t(k, v); if (s !== k) return s; } catch (e) {} return fb == null ? k : String(fb).replace(/\{(\w+)\}/g, (m, x) => v && v[x] != null ? v[x] : m); };
  const api = () => (typeof API_URL === 'string' ? API_URL : '').replace(/\/+$/, '');
  const linkBase = () => (typeof SHARE_BASE === 'string' && SHARE_BASE ? SHARE_BASE : api()).replace(/\/+$/, '');
  const CACHE = 'simplelift_friends_cache';
  const S = { data: null, loading: false, err: '', offline: false, at: 0, prof: {}, profErr: {}, menu: false, report: null, busy: false, prefill: '', pendingInvite: null, nameDraft: '' };
  const signedIn = () => typeof Sync !== 'undefined' && Sync.on && Sync.on();
  const tz = () => new Date().getTimezoneOffset();
  const cacheKey = () => { try { return CACHE + ':' + String(Sync.a.email || '').toLowerCase(); } catch (e) { return CACHE; } };
  function readCache() { try { const j = JSON.parse(localStorage.getItem(cacheKey())); return j && j.profile !== undefined ? j : null; } catch (e) { return null; } }
  function writeCache(d) { try { localStorage.setItem(cacheKey(), JSON.stringify(d)); } catch (e) {} }

  async function call(method, path, body) {
    if (!signedIn()) { const e = new Error(tt('fr.signIn', null, 'Sign in to use Friends')); e.code = 'signed_out'; throw e; }
    return Sync.req(method, path, body, Sync.a.token);
  }
  const isOffline = e => !!(e && (e.code === 'network' || (typeof navigator !== 'undefined' && navigator.onLine === false)));
  const FR_VIEWS = ['friends', 'frAdd', 'frProfile', 'frPrivacy'];
  const rerender = () => { if (FR_VIEWS.includes(route.v)) render(); };

  async function load(force) {
    if (S.loading) return;
    if (!force && S.data && Date.now() - S.at < 20000) return;
    if (!force && S.err && Date.now() - S.errAt < 15000) return;
    if (!S.data) { const c = readCache(); if (c) { S.data = c; S.cached = true; } }
    S.loading = true; S.err = ''; rerender();
    try {
      // push the latest workouts first so friends see them (sync is a no-op when nothing changed)
      try { if (signedIn() && navigator.onLine !== false) await Sync.now(); } catch (e) {}
      const d = await call('GET', '/friends?tz=' + tz());
      S.data = d; S.at = Date.now(); S.offline = false; S.cached = false; writeCache(d);
    } catch (e) {
      S.offline = isOffline(e);
      S.errAt = Date.now(); S.err = S.offline ? tt('fr.offline', null, "You're offline. Friends need a connection.") : (e.message || tt('err.generic'));
    } finally { S.loading = false; rerender(); if (S.pendingInvite && S.data && S.data.profile) openInvite(S.pendingInvite); }
  }
  function setData(d) { if (d && d.profile !== undefined) { S.data = d; S.at = Date.now(); writeCache(d); } }

  // ---- formatting ----
  const AV = ['', 'b', 'c', 'd'];
  const avCls = name => { let h = 0; for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0; return AV[h % AV.length]; };
  const initial = name => { const s = String(name || '').trim(); return s ? [...s][0].toUpperCase() : '?'; };
  const avatar = (name, cls = '', me = false) => '<span class="fr-av ' + (me ? 'me' : avCls(name)) + ' ' + cls + '" aria-hidden="true">' + esc(me ? initial(name) : initial(name)) + '</span>';
  function ago(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    try { const rtf = new Intl.RelativeTimeFormat(I18N.locale(), { numeric: 'auto' });
      if (s < 60) return rtf.format(0, 'second');
      if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
      if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
      if (s < 7 * 86400) return rtf.format(-Math.round(s / 86400), 'day');
      if (s < 30 * 86400) return rtf.format(-Math.round(s / (7 * 86400)), 'week');
      return new Date(ts).toLocaleDateString(I18N.locale(), { month: 'short', day: 'numeric' });
    } catch (e) { return new Date(ts).toLocaleDateString(); }
  }
  const monthYear = ts => { try { return new Date(ts).toLocaleDateString(I18N.locale(), { month: 'long' }); } catch (e) { return ''; } };
  const n = v => { try { return I18N.num(v); } catch (e) { return String(v); } };
  const streakTxt = w => w == null ? '' : '🔥 ' + tt('fr.weekStreak', { n: w }, n(w) + '-week streak');
  const exName = s => { try { return I18N.exName(s); } catch (e) { return s; } };
  const unitLbl = u => esc(u === 'kg' ? 'kg' : (typeof U === 'function' && u !== 'lb' ? U() : 'lb'));
  // PR text: "225 lb × 5" when weights are shared, "5 reps" when the owner hides weights
  function prTxt(p) {
    if (p.w == null) return tt('fr.reps', { n: p.r }, n(p.r) + ' reps');
    let w = p.w, u = p.units;
    try { const mine = U(); if (u !== mine) { w = toUnit(w, u, mine); u = mine; } } catch (e) {}
    return esc(fmtN(w)) + ' ' + unitLbl(u) + ' × ' + esc(n(p.r));
  }
  const fmtN = v => { const x = Math.round(v * 100) / 100; try { return I18N.num(x); } catch (e) { return String(x); } };

  // ---- QR (vendored qrcode-generator, MIT) ----
  function qrSvg(text) {
    if (typeof qrcode !== 'function') return '';
    try {
      const q = qrcode(0, 'M'); q.addData(text); q.make();
      const m = q.getModuleCount(), quiet = 2, size = m + quiet * 2; let d = '';
      for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) if (q.isDark(r, c)) d += 'M' + (c + quiet) + ' ' + (r + quiet) + 'h1v1h-1z';
      return '<svg class="fr-qr" viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges" role="img" aria-label="' + esc(tt('fr.qrAlt', null, 'QR code for your friend invite link')) + '"><rect width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
    } catch (e) { return ''; }
  }
  const inviteLink = code => linkBase() + '/f/' + encodeURIComponent(code);
  function normCode(s) { let c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.startsWith('SL')) c = c.slice(2); return c; }

  // ---- pieces ----
  const stateNote = () => {
    if (S.loading && !S.data) return '<div class="card center fr-state" id="frLoading"><div class="mut">' + esc(tt('fr.loading', null, 'Loading friends…')) + '</div></div>';
    if (S.err) return '<div class="card fr-state fr-offline" id="frErr" role="status"><b>' + esc(S.offline ? tt('fr.offlineTitle', null, "You're offline") : tt('fr.loadFail', null, "Couldn't load Friends")) + '</b><div class="mut">' + esc(S.err) + (S.data && S.cached ? ' ' + esc(tt('fr.cached', null, 'Showing what was loaded last time.')) : '') + '</div><button type="button" class="btn" data-act="frReload">' + esc(tt('fr.retry', null, 'Try again')) + '</button></div>';
    return '';
  };

  function namePicker() {
    return '<div class="card fr-name" id="frNamePick"><div class="fr-name-ic" aria-hidden="true">👋</div><h2>' + esc(tt('fr.pickName', null, 'Choose a display name')) + '</h2>' +
      '<p class="mut">' + esc(tt('fr.pickHint', null, "This is the name your friends see. It doesn't have to be your real name.")) + '</p>' +
      '<label class="sr-only" for="frName">' + esc(tt('fr.displayName', null, 'Display name')) + '</label>' +
      '<input id="frName" maxlength="24" autocomplete="nickname" placeholder="' + esc(tt('fr.namePh', null, 'Display name')) + '" value="' + esc(S.nameDraft) + '">' +
      '<div class="fr-err" id="frNameErr" role="alert"></div>' +
      '<button type="button" class="btn acc full" data-act="frSaveName">' + esc(tt('fr.continue', null, 'Continue')) + '</button></div>';
  }

  function codeCard(p) {
    const link = inviteLink(p.code);
    return '<div class="card fr-code"><div class="fr-cl">' + esc(tt('fr.yourCode', null, 'Your friend code')) + '</div>' +
      '<div class="fr-crow"><span class="fr-codev" id="frMyCode">' + esc(p.code) + '</span><button type="button" class="fr-copy" data-act="frCopyCode">⧉ ' + esc(tt('fr.copy', null, 'Copy')) + '</button></div>' +
      '<div class="fr-qrwrap">' + qrSvg(link) + '</div>' +
      '<div class="fr-qrhint">' + esc(tt('fr.qrHint', null, 'A friend can scan this to add you')) + '</div>' +
      '<button type="button" class="btn acc full fr-share" data-act="frShareInvite">🔗 ' + esc(tt('fr.shareInvite', null, 'Share invite link')) + '</button></div>';
  }

  function board(d) {
    const rows = (d.board || []).map(b => {
      const wk = b.workouts == null ? '<b class="mut">–</b><span>' + esc(tt('fr.hidden', null, 'hidden')) + '</span>' : '<b>' + esc(n(b.workouts)) + '</b><span>' + esc(tt('fr.workouts', { n: b.workouts }, b.workouts === 1 ? 'workout' : 'workouts')) + '</span>';
      const st = b.me || b.streak != null ? streakTxt(b.me ? b.streak : b.streak) : esc(tt('fr.streakHidden', null, 'Streak hidden'));
      return '<button type="button" class="fr-brow' + (b.me ? ' me' : '') + '"' + (b.me ? ' disabled' : ' data-act="frOpen" data-id="' + esc(b.id) + '"') + '><span class="rk' + (b.rank === 1 ? ' gold' : '') + '">' + esc(n(b.rank)) + '</span>' + avatar(b.name, '', b.me) +
        '<div><div class="nm">' + esc(b.me ? tt('fr.you', null, 'You') : b.name) + '</div><div class="st">' + st + '</div></div><div class="wk">' + wk + '</div></button>';
    }).join('');
    return '<div class="fr-sh"><h2>🏆 ' + esc(tt('fr.board', null, "This week's board")) + '</h2><span>' + esc(tt('fr.resets', null, 'Resets Monday')) + '</span></div>' +
      '<div class="card fr-board" id="frBoard">' + rows + '</div>' +
      '<div class="fr-boardnote">' + esc(tt('fr.boardNote', null, 'Ranked by workouts this week, then streak · not weight lifted')) + '</div>';
  }

  function feedText(it) {
    const name = '<bdi>' + esc(it.user.name) + '</bdi>';
    if (it.kind === 'workout') return tt('fr.finished', { name, day: '<em>' + esc(it.day || tt('fr.workout', null, 'Workout')) + '</em>' }, '{name} finished {day}');
    if (it.kind === 'pr') {
      const what = esc(exName(it.name)) + ' ' + (it.w == null ? tt('fr.reps', { n: it.r }, n(it.r) + ' reps') : prTxt(it));
      return tt('fr.prHit', { name, pr: '<em>' + what + '</em>' }, '{name} hit a PR: {pr}');
    }
    return tt('fr.streakHit', { name, s: '<em>' + esc(tt('fr.weekStreak', { n: it.weeks }, n(it.weeks) + '-week streak')) + '</em>' }, '{name} is on a {s}');
  }
  function feedItem(it) {
    const sub = it.kind === 'workout'
      ? tt('fr.exN', { n: it.ex }, n(it.ex) + ' exercises') + (it.min > 0 ? ' · ' + tt('fr.minN', { n: it.min }, n(it.min) + ' min') : '') + ' · ' + ago(it.at)
      : ago(it.at);
    return '<div class="card fr-feed" data-ev="' + esc(it.id) + '">' + avatar(it.user.name) + '<div class="tx"><b>' + feedText(it) + '</b><small>' + esc(sub) + '</small></div>' +
      '<button type="button" class="fr-bump' + (it.bumped ? ' on' : '') + '" data-act="frBump" data-id="' + esc(it.id) + '" aria-pressed="' + (it.bumped ? 'true' : 'false') + '" aria-label="' + esc(tt('fr.bump', null, 'Fist bump')) + '"><i aria-hidden="true">👊</i>' + esc(n(it.bumps || 0)) + '</button></div>';
  }

  function requestsBanner(d) {
    const k = (d.incoming || []).length; if (!k) return '';
    return '<button type="button" class="card fr-reqban" data-act="frAdd" id="frReqBan"><span aria-hidden="true">👋</span><b>' + esc(tt('fr.reqN', { n: k }, k === 1 ? '1 friend request' : k + ' friend requests')) + '</b><span class="go" aria-hidden="true">›</span></button>';
  }

  function home() {
    if (!signedIn()) return '<div class="card center"><div class="mut">' + esc(tt('fr.signIn', null, 'Sign in to use Friends')) + '</div></div>';
    const d = S.data;
    if (!d) return stateNote() || '<div class="card center fr-state"><div class="mut">' + esc(tt('fr.loading', null, 'Loading friends…')) + '</div></div>';
    if (!d.profile) return stateNote() + namePicker();
    let h = stateNote();
    h += requestsBanner(d);
    if (!(d.friends || []).length) {
      h += '<div class="fr-empty" id="frEmpty"><div class="fr-empty-ic" aria-hidden="true">🤝</div><h2>' + esc(tt('fr.first', null, 'Add your first friend')) + '</h2>' +
        '<p class="mut">' + esc(tt('fr.firstHint', null, 'Share your code or invite link. When they add you, you can cheer each other on here.')) + '</p>' +
        codeCard(d.profile) +
        '<button type="button" class="btn full" data-act="frAdd">' + esc(tt('fr.enterOrRequests', null, "Enter a friend's code")) + '</button>' +
        ((d.outgoing || []).length ? '<div class="mut center fr-sent">' + esc(tt('fr.sentN', { n: d.outgoing.length }, d.outgoing.length + ' sent, waiting for a reply')) + '</div>' : '') + '</div>';
    } else {
      h += board(d);
      const weekCut = Date.now() - 7 * 864e5;
      const allFeed = d.feed || [];
      const recentFeed = allFeed.filter(it => (it.at || 0) >= weekCut);
      const olderCount = allFeed.length - recentFeed.length;
      const shownFeed = S.showOlder ? allFeed : recentFeed;
      h += '<div class="fr-sh" id="frHomeFriends"><h2>' + esc(tt('fr.yourFriends', null, 'Your friends')) + '</h2><span>' + esc(n(d.friends.length)) + '</span></div><div class="card fr-flist">' +
        d.friends.map(f => '<button type="button" class="fr-frow" data-act="frOpen" data-id="' + esc(f.id) + '">' + avatar(f.name) + '<b>' + esc(f.name) + '</b><span class="go" aria-hidden="true">›</span></button>').join('') + '</div>';
      h += '<div class="fr-sh"><h2>' + esc(tt('fr.recent', null, 'Recent activity')) + '</h2><span>' + esc(tt('fr.last7d', null, 'Past 7 days')) + '</span></div>';
      if (shownFeed.length) {
        h += '<div class="card grouped-list fr-feed-group" id="frFeedGroup">' + shownFeed.map(feedItem).join('') + '</div>';
      } else if (olderCount) {
        h += '<div class="card center fr-nofeed"><div class="mut">' + esc(tt('fr.noRecent7d', null, 'No friend activity in the past 7 days.')) + '</div></div>';
      } else {
        h += '<div class="card center fr-nofeed"><div class="mut">' + esc(tt('fr.noFeed', null, 'No activity yet. When your friends share workouts, they show up here.')) + '</div></div>';
      }
      if (olderCount && !S.showOlder) {
        h += '<button type="button" class="btn full fr-older" data-act="frShowOlder">' + esc(tt('fr.showOlder', { n: olderCount }, 'Show older activity (' + n(olderCount) + ')')) + '</button>';
      } else if (olderCount && S.showOlder) {
        h += '<button type="button" class="btn full fr-older" data-act="frHideOlder">' + esc(tt('fr.hideOlder', null, 'Show past 7 days only')) + '</button>';
      }
    }
    h += '<div class="fr-links"><button type="button" class="btn" data-act="frPrivacy">🔒 ' + esc(tt('fr.privacy', null, 'Friends privacy')) + '</button></div>';
    return h;
  }

  function personRow(r, kind) {
    const btns = kind === 'in'
      ? '<button type="button" class="acc" data-act="frAccept" data-id="' + esc(r.id) + '">' + esc(tt('fr.accept', null, 'Accept')) + '</button><button type="button" class="dec" data-act="frDecline" data-id="' + esc(r.id) + '">' + esc(tt('fr.decline', null, 'Decline')) + '</button>'
      : '<span class="mut fr-wait">' + esc(tt('fr.waiting', null, 'Waiting')) + '</span><button type="button" class="dec" data-act="frCancel" data-id="' + esc(r.id) + '">' + esc(tt('cancel', null, 'Cancel')) + '</button>';
    return '<div class="card fr-req">' + avatar(r.name) + '<div class="rt"><b>' + esc(r.name) + '</b><small>' + esc(ago(r.at)) + '</small></div>' + btns + '</div>';
  }

  function addView() {
    const d = S.data;
    if (!d) return stateNote();
    if (!d.profile) return namePicker();
    let h = stateNote() + codeCard(d.profile);
    h += '<div class="fr-sh"><h2>' + esc(tt('fr.enter', null, "Enter a friend's code")) + '</h2></div>' +
      '<div class="fr-enter"><div class="fr-inp"><span aria-hidden="true">SL-</span><input id="frCodeIn" maxlength="9" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="XXXX" aria-label="' + esc(tt('fr.enter', null, "Enter a friend's code")) + '" value="' + esc(S.prefill) + '"></div>' +
      '<button type="button" class="fr-addb" data-act="frSendCode">' + esc(tt('fr.addBtn', null, 'Add')) + '</button></div><div class="fr-err" id="frCodeErr" role="alert"></div>';
    const inc = d.incoming || [], out = d.outgoing || [];
    h += '<div class="fr-sh"><h2>' + esc(tt('fr.pending', null, 'Pending requests')) + '</h2><span>' + esc(n(inc.length)) + '</span></div>';
    h += inc.length ? inc.map(r => personRow(r, 'in')).join('') : '<div class="mut fr-none">' + esc(tt('fr.noPending', null, 'No pending requests')) + '</div>';
    if (out.length) { h += '<div class="fr-sh"><h2>' + esc(tt('fr.sentReq', null, 'Sent requests')) + '</h2><span>' + esc(n(out.length)) + '</span></div>' + out.map(r => personRow(r, 'out')).join(''); }
    if ((d.friends || []).length) {
      h += '<div class="fr-sh"><h2>' + esc(tt('fr.yourFriends', null, 'Your friends')) + '</h2><span>' + esc(n(d.friends.length)) + '</span></div><div class="card fr-flist">' +
        d.friends.map(f => '<button type="button" class="fr-frow" data-act="frOpen" data-id="' + esc(f.id) + '">' + avatar(f.name) + '<b>' + esc(f.name) + '</b><span class="go" aria-hidden="true">›</span></button>').join('') + '</div>';
    }
    return h;
  }

  function profileView(p) {
    const id = p.id, f = S.prof[id];
    if (!f) {
      if (S.profErr[id]) return '<div class="card center fr-state"><div class="mut">' + esc(S.profErr[id]) + '</div><button type="button" class="btn" data-act="frReloadProf" data-id="' + esc(id) + '">' + esc(tt('fr.retry', null, 'Try again')) + '</button></div>';
      return '<div class="card center fr-state"><div class="mut">' + esc(tt('fr.loading', null, 'Loading friends…')) + '</div></div>';
    }
    let h = '';
    if (S.menu) h += '<div class="fr-menu" id="frMenu" role="menu"><button type="button" class="mi" role="menuitem" data-act="frRemove" data-id="' + esc(id) + '">🚫 ' + esc(tt('fr.remove', null, 'Remove friend')) + '</button>' +
      '<button type="button" class="mi" role="menuitem" data-act="frBlock" data-id="' + esc(id) + '">⛔ ' + esc(tt('fr.block', null, 'Block')) + '</button>' +
      '<button type="button" class="mi bad" role="menuitem" data-act="frReport" data-id="' + esc(id) + '">⚑ ' + esc(tt('fr.report', null, 'Report')) + '</button></div>';
    h += '<div class="fr-hero">' + avatar(f.name, 'big') + '<div class="hn">' + esc(f.name) + '</div></div>';
    h += '<div class="fr-hsub">' + esc(tt('fr.since', { d: monthYear(f.since) }, 'Friends since ' + monthYear(f.since))) + ' · 👊 ' + esc(tt('fr.bumpsRx', { n: f.bumps || 0 }, n(f.bumps || 0) + ' fist bumps received')) + '</div>';
    if (f.private) h += '<div class="card fr-privnote" id="frPrivNote">🔒 <span>' + esc(tt('fr.friendPrivate', { name: f.name }, f.name + ' keeps their activity private.')) + '</span></div>';
    const dash = '<span class="mut">–</span>';
    h += '<div class="fr-stats">' +
      '<div><b>' + (f.streak != null ? '🔥 ' + esc(n(f.streak)) : dash) + '</b><span>' + esc(tt('fr.weekStreakLbl', null, 'week streak')) + '</span></div>' +
      '<div><b>' + (f.month != null ? esc(n(f.month)) : dash) + '</b><span>' + esc(tt('fr.monthWorkouts', null, 'workouts this month')) + '</span></div>' +
      '<div><b>' + (f.prsMonth != null ? esc(n(f.prsMonth)) : dash) + '</b><span>' + esc(tt('fr.prsMonth', null, 'PRs this month')) + '</span></div></div>';
    if (f.prs) {
      h += '<div class="fr-sh"><h2>' + esc(tt('fr.recentPrs', null, 'Recent PRs')) + '</h2></div>';
      h += f.prs.length ? '<div class="card fr-prs">' + f.prs.map(x => '<div class="fr-pr"><span aria-hidden="true">🏆</span><b>' + esc(exName(x.name)) + '</b><em>' + prTxt(x) + '</em><small>' + esc(ago(x.at)) + '</small></div>').join('') + '</div>'
        : '<div class="mut fr-none">' + esc(tt('fr.noPrs', null, 'No personal records yet')) + '</div>';
    }
    if (f.plan) {
      const days = (f.plan.days || []).filter(x => !x.rest).length;
      h += '<div class="fr-sh"><h2>' + esc(tt('fr.currentPlan', null, 'Current plan')) + '</h2></div><div class="card fr-plan" id="frPlan"><div class="ptop"><span class="ic" aria-hidden="true">🏋️</span><div><b class="nm">' + esc(f.plan.name) + '</b></div></div>' +
        '<div class="meta"><span>' + esc(tt('n.trainingDay', { n: days })) + '</span>' + (f.planWeek ? '<span>' + esc(tt('fr.weekN', { n: f.planWeek }, 'Week ' + f.planWeek)) + '</span>' : '') + '</div>' +
        '<button type="button" class="btn acc full fr-copyplan" data-act="frCopyPlan" data-id="' + esc(id) + '">＋ ' + esc(tt('fr.copyPlan', null, 'Copy this plan')) + '</button></div>';
    }
    return h;
  }

  function toggle(key, icon, title, hint, on, dis) {
    return '<button type="button" class="fr-trow" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" data-act="frToggle" data-k="' + key + '"' + (dis ? ' disabled' : '') + '><span class="ti" aria-hidden="true">' + icon + '</span><div class="tt"><b>' + esc(title) + '</b><small>' + esc(hint) + '</small></div><span class="fr-tg' + (on ? ' on' : '') + (dis ? ' dis' : '') + '" aria-hidden="true"><i></i></span></button>';
  }
  function privacyView() {
    const d = S.data; if (!d || !d.profile) return stateNote() || '';
    const p = d.profile.privacy, on = !!p.share;
    return stateNote() + '<div class="card fr-status"><span class="lk" aria-hidden="true">' + (on ? '👥' : '🔒') + '</span><div><b>' + esc(on ? tt('fr.sharedTitle', null, 'Sharing with friends') : tt('fr.privateTitle', null, 'Your profile is Private')) + '</b><small>' +
      esc(on ? tt('fr.sharedHint', null, 'Friends see only what is switched on below.') : tt('fr.privateHint', null, 'New profiles start private. Friends see nothing until you choose to share.')) + '</small></div></div>' +
      '<div class="card fr-master">' + toggle('share', '👥', tt('fr.master', null, 'Share with friends'), tt('fr.masterHint', null, 'Master switch for everything below'), on, false) + '</div>' +
      '<div class="fr-sh"><h2>' + esc(tt('fr.canSee', null, 'What friends can see')) + '</h2>' + (on ? '' : '<span>' + esc(tt('fr.offPrivate', null, 'Off while private')) + '</span>') + '</div>' +
      '<div class="card fr-tlist' + (on ? '' : ' dim') + '">' +
      toggle('workouts', '✅', tt('fr.workoutsDone', null, 'Workouts done'), tt('fr.workoutsHint', null, 'Finished workouts in the friends feed'), p.workouts, !on) +
      toggle('streak', '🔥', tt('fr.streak', null, 'Streak'), tt('fr.streakHint', null, 'Your weekly streak'), p.streak, !on) +
      toggle('prs', '🏆', tt('fr.prs', null, 'PRs'), tt('fr.prsHint', null, 'Recent personal records'), p.prs, !on) +
      toggle('prWeights', '🏋️', tt('fr.prWeights', null, 'Show weights on PRs'), tt('fr.prWeightsHint', null, 'When off, friends see reps only'), p.prWeights, !on || !p.prs) +
      toggle('plan', '📋', tt('fr.currentPlan', null, 'Current plan'), tt('fr.planHint', null, 'Lets friends copy your plan'), p.plan, !on) + '</div>' +
      '<div class="card fr-namerow"><div class="tt"><b>' + esc(tt('fr.displayName', null, 'Display name')) + '</b><small>' + esc(d.profile.name) + '</small></div><button type="button" class="btn" data-act="frRename">' + esc(tt('fr.change', null, 'Change')) + '</button></div>' +
      '<button type="button" class="btn full fr-blocked" data-act="frBlockedList">' + esc(tt('fr.blockedList', null, 'Blocked people')) + '</button>';
  }

  // ---- actions ----
  async function saveName() {
    const inp = document.getElementById('frName'), err = document.getElementById('frNameErr');
    const name = String(inp && inp.value || '').trim(); S.nameDraft = name;
    if ([...name].length < 2) { if (err) err.textContent = tt('fr.nameShort', null, 'Use at least 2 characters'); return; }
    try { const d = await call('POST', '/friends/profile', { name, tz: tz() }); setData(d); S.nameDraft = ''; rerender(); if (S.pendingInvite) openInvite(S.pendingInvite); }
    catch (e) { if (err) err.textContent = isOffline(e) ? tt('fr.offline', null, "You're offline. Friends need a connection.") : e.message; }
  }
  async function sendCode() {
    const inp = document.getElementById('frCodeIn'), err = document.getElementById('frCodeErr');
    const c = normCode(inp && inp.value); if (err) err.textContent = '';
    if (c.length !== 4) { if (err) err.textContent = tt('fr.codeLen', null, 'Enter the 4 characters after SL-'); return; }
    try {
      const j = await call('POST', '/friends/request', { code: 'SL-' + c });
      S.prefill = ''; if (inp) inp.value = '';
      toast(j.status === 'accepted' || j.status === 'friends' ? tt('fr.nowFriends', { name: j.name }, 'You and ' + j.name + ' are now friends') : tt('fr.requestSent', { name: j.name }, 'Request sent to ' + j.name));
      await load(true);
    } catch (e) {
      const m = e.code === 'code_not_found' ? tt('fr.notFound', null, 'No one has that friend code') : e.code === 'own_code' ? tt('fr.ownCode', null, "That's your own friend code") : e.code === 'bad_code' ? tt('fr.badCode', null, 'Friend codes look like SL-7K4Q') : isOffline(e) ? tt('fr.offline', null, "You're offline. Friends need a connection.") : e.status === 429 ? tt('fr.tooMany', null, 'Too many requests. Try again later.') : e.message;
      if (err) err.textContent = m;
    }
  }
  async function respond(kind, id) {
    try { const d = await call('POST', '/friends/' + kind, { id }); setData(d); rerender(); }
    catch (e) { toast(isOffline(e) ? tt('fr.offline', null, "You're offline. Friends need a connection.") : e.message, 'err'); }
  }
  function patchBumpBtn(id, on, count) {
    const btns = document.querySelectorAll('button.fr-bump[data-id]');
    for (const b of btns) {
      if (b.dataset.id !== id) continue;
      b.classList.toggle('on', !!on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.innerHTML = '<i aria-hidden="true">👊</i>' + esc(n(count || 0));
    }
  }
  async function bump(id) {
    const it = S.data && (S.data.feed || []).find(x => x.id === id); if (!it) return;
    const was = !!it.bumped, wasN = it.bumps || 0;
    it.bumped = !was; it.bumps = Math.max(0, wasN + (was ? -1 : 1));
    patchBumpBtn(id, it.bumped, it.bumps);
    try { const j = await call('POST', '/friends/bump', { event: id }); it.bumped = !!j.bumped; it.bumps = j.bumps | 0; writeCache(S.data); }
    catch (e) { it.bumped = was; it.bumps = wasN; toast(isOffline(e) ? tt('fr.offline', null, "You're offline. Friends need a connection.") : e.message, 'err'); }
    patchBumpBtn(id, it.bumped, it.bumps);
  }
  async function loadProfile(id) {
    S.profErr[id] = '';
    try { S.prof[id] = await call('GET', '/friends/user/' + encodeURIComponent(id)); }
    catch (e) { S.profErr[id] = e.status === 404 ? tt('fr.notFriend', null, 'This person is not your friend anymore.') : isOffline(e) ? tt('fr.offline', null, "You're offline. Friends need a connection.") : e.message; }
    if (route.v === 'frProfile') render();
  }
  function openProfile(id) { S.menu = false; go('frProfile', { id }); loadProfile(id); }
  async function togglePrivacy(k) {
    const d = S.data; if (!d || !d.profile) return;
    const cur = !!d.profile.privacy[k]; d.profile.privacy[k] = !cur; rerender();
    try { const j = await call('POST', '/friends/privacy', { [k]: !cur }); if (j && j.privacy) d.profile.privacy = j.privacy; writeCache(d); S.at = 0; }
    catch (e) { d.profile.privacy[k] = cur; toast(isOffline(e) ? tt('fr.offline', null, "You're offline. Friends need a connection.") : e.message, 'err'); }
    rerender();
  }
  async function removeOrBlock(id, block) {
    const f = S.prof[id] || {}, name = f.name || '';
    S.menu = false; rerender();
    const ok = block ? await ask(tt('fr.block', null, 'Block'), tt('fr.blockAsk', { name }, 'Block ' + name + "? They'll be removed from your friends and can't send you friend requests."), tt('fr.block', null, 'Block'), 'bad')
      : await ask(tt('fr.remove', null, 'Remove friend'), tt('fr.removeAsk', { name }, 'Remove ' + name + ' from your friends?'), tt('fr.remove', null, 'Remove friend'), 'bad');
    if (!ok) return;
    try { await call('POST', block ? '/friends/block' : '/friends/remove', { id }); delete S.prof[id]; toast(block ? tt('fr.blockedDone', { name }, name + ' is blocked') : tt('fr.removedDone', { name }, name + ' was removed')); stack = []; route = { v: 'friends', p: {} }; afterNav(); load(true); }
    catch (e) { toast(isOffline(e) ? tt('fr.offline', null, "You're offline. Friends need a connection.") : e.message, 'err'); }
  }
  async function report(id) {
    const f = S.prof[id] || {}; S.menu = false; rerender();
    const reasons = [['harassment', tt('fr.rHarassment', null, 'Harassment')], ['inappropriate_name', tt('fr.rName', null, 'Inappropriate name')], ['spam', tt('fr.rSpam', null, 'Spam')], ['other', tt('fr.rOther', null, 'Other')]];
    const html = '<div class="fr-report" id="frReport">' + reasons.map((r, i) => '<label class="fr-rr"><input type="radio" name="frReason" value="' + r[0] + '"' + (i === 0 ? ' checked' : '') + '> ' + esc(r[1]) + '</label>').join('') +
      '<textarea name="frNote" id="frNote" maxlength="500" rows="3" placeholder="' + esc(tt('fr.notePh', null, 'Add details (optional)')) + '"></textarea></div>';
    const v = await sheet({ title: tt('fr.reportTitle', { name: f.name || '' }, 'Report ' + (f.name || '')), html, actions: [{ v: 1, label: tt('fr.sendReport', null, 'Send report'), cls: 'bad' }, { v: 0, label: t('cancel') }] });
    if (v !== 1) return;
    const reason = sheetVals.frReason || 'harassment', note = sheetVals.frNote || '';
    try { await call('POST', '/friends/report', { id, reason, note }); toast(tt('fr.reported', null, "Thanks. We'll review this report.")); }
    catch (e) { toast(isOffline(e) ? tt('fr.offline', null, "You're offline. Friends need a connection.") : e.message, 'err'); }
  }
  async function blockedList() {
    let list = [];
    try { list = (await call('GET', '/friends/blocked')).blocked || []; } catch (e) { toast(isOffline(e) ? tt('fr.offline', null, "You're offline. Friends need a connection.") : e.message, 'err'); return; }
    const html = list.length ? '<div class="fr-blist">' + list.map(b => '<div class="fr-brow2"><b>' + esc(b.name || tt('fr.unknown', null, 'Unknown')) + '</b><button type="button" class="btn" data-unblock="' + esc(b.id) + '">' + esc(tt('fr.unblock', null, 'Unblock')) + '</button></div>').join('') + '</div>'
      : '<div class="sheet-msg">' + esc(tt('fr.noBlocked', null, 'You have not blocked anyone.')) + '</div>';
    const p = sheet({ title: tt('fr.blockedList', null, 'Blocked people'), html, actions: [{ v: 0, label: tt('fr.close', null, 'Close') }] });
    document.querySelectorAll('[data-unblock]').forEach(b => b.onclick = async () => { try { await call('POST', '/friends/unblock', { id: b.dataset.unblock }); b.closest('.fr-brow2').remove(); } catch (e) { toast(e.message, 'err'); } });
    await p;
  }
  async function rename() {
    const d = S.data; if (!d || !d.profile) return;
    const v = await sheet({ title: tt('fr.displayName', null, 'Display name'), html: '<input name="frNewName" id="frNewName" maxlength="24" value="' + esc(d.profile.name) + '">', actions: [{ v: 1, label: tt('fr.save', null, 'Save'), cls: 'acc' }, { v: 0, label: t('cancel') }] });
    if (v !== 1) return;
    try { setData(await call('POST', '/friends/profile', { name: sheetVals.frNewName, tz: tz() })); rerender(); } catch (e) { toast(e.message, 'err'); }
  }
  function copyPlan(id) {
    const f = S.prof[id]; if (!f || !f.plan) return;
    if (typeof Paywall !== 'undefined' && Paywall && Paywall.gateSave()) return; // same paywall rule as saving any new plan
    const p = PlanShare.toStorePlan(f.plan);
    const addPlan = discarded => {
      Store.upsertPlan(p);
      toast(tt('ps.added', { name: p.name }, 'Added "' + p.name + '" to your plans'));
      stack = []; go(discarded ? 'home' : 'plans', {}, false);
    };
    return db().activePlanId ? addPlan(false) : withPlanSwitchConfirm(p.id, addPlan);
  }
  async function shareInvite() {
    const d = S.data; if (!d || !d.profile) return;
    const code = d.profile.code, url = inviteLink(code);
    const opts = { title: 'My Bench Pad', text: tt('fr.inviteMsg', { code }, 'Add me on My Bench Pad. My friend code is ' + code), url };
    const Sh = typeof capPlugin === 'function' ? capPlugin('Share') : null;
    if (Sh && typeof Sh.share === 'function') { try { await Sh.share(Object.assign({ dialogTitle: tt('fr.shareInvite', null, 'Share invite link') }, opts)); return; } catch (e) { if (/cancel/i.test(String(e && e.message || e))) return; } }
    else if (typeof navigator.share === 'function') { try { await navigator.share(opts); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const ok = await copyText(url); toast(ok ? tt('fr.linkCopied', null, 'Invite link copied') : url);
  }
  async function copyCode() { const d = S.data; if (!d || !d.profile) return; const ok = await copyText(d.profile.code); toast(ok ? tt('fr.copied', null, 'Copied') : d.profile.code); }

  // ---- invite links: ?friend=SL-XXXX, #/f/SL-XXXX, or https://<api>/f/SL-XXXX from the Android App Link ----
  function codeFromUrl(u) {
    try { const x = new URL(u, location.href);
      let m = x.pathname.match(/\/f\/([A-Za-z0-9-]{4,12})\/?$/); if (m && normCode(m[1]).length === 4) return normCode(m[1]);
      const q = x.searchParams.get('friend'); if (q && normCode(q).length === 4) return normCode(q);
      m = x.hash.match(/#\/?f\/([A-Za-z0-9-]{4,12})/); if (m && normCode(m[1]).length === 4) return normCode(m[1]);
    } catch (e) {}
    return null;
  }
  function openInvite(code) {
    if (!S.data) { S.pendingInvite = code; load(true); return; }
    if (!S.data.profile) { S.pendingInvite = code; return; }
    S.pendingInvite = null; S.prefill = code;
    stack = [{ v: 'friends', p: {} }]; route = { v: 'frAdd', p: {} }; afterNav();
  }
  function start() {
    const c = codeFromUrl(location.href);
    if (c) { try { history.replaceState(null, '', location.pathname); } catch (e) {} setTimeout(() => openInvite(c), 0); }
    const A = typeof capPlugin === 'function' ? capPlugin('App') : null;
    if (A) {
      try { if (typeof A.getLaunchUrl === 'function') A.getLaunchUrl().then(r => { const i = r && r.url && codeFromUrl(r.url); if (i) openInvite(i); }).catch(() => {}); } catch (e) {}
      try { if (typeof A.addListener === 'function') A.addListener('appUrlOpen', ev => { const i = ev && ev.url && codeFromUrl(ev.url); if (i) openInvite(i); }); } catch (e) {}
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start, 0);

  // header right-side buttons: "＋ Add friend" on the home, "⋯" on a friend profile
  function afterRender() {
    const top = document.getElementById('top'); if (!top) return;
    let b = document.getElementById('frHead');
    const v = route.v;
    if (v === 'friends' && S.data && S.data.profile) {
      if (!b) { b = document.createElement('button'); b.id = 'frHead'; b.type = 'button'; top.appendChild(b); }
      b.className = 'fr-hbtn'; b.textContent = '＋ ' + tt('fr.addFriend', null, 'Add friend'); b.onclick = () => go('frAdd'); b.hidden = false;
    } else if (v === 'frProfile') {
      if (!b) { b = document.createElement('button'); b.id = 'frHead'; b.type = 'button'; top.appendChild(b); }
      b.className = 'fr-hbtn ghost'; b.textContent = '⋯'; b.setAttribute('aria-label', tt('fr.more', null, 'More')); b.onclick = () => { S.menu = !S.menu; render(); }; b.hidden = false;
    } else if (b) b.hidden = true;
    document.body.classList.toggle('fr-head', !!b && !b.hidden);
    if (v === 'friends' || v === 'frAdd' || (v === 'frPrivacy' && !S.data)) load(false);
    if (v === 'frProfile') { const f = S.prof[route.p.id]; if (f) document.getElementById('title').textContent = f.name; }
    if (v === 'frAdd' && S.prefill) { const i = document.getElementById('frCodeIn'); if (i) setTimeout(() => i.focus(), 50); }
    const ni = document.getElementById('frName'); if (ni) ni.onkeydown = e => { if (e.key === 'Enter') saveName(); };
    const ci = document.getElementById('frCodeIn'); if (ci) ci.onkeydown = e => { if (e.key === 'Enter') sendCode(); };
  }

  return { S, home, addView, profileView, privacyView, afterRender, load, loadProfile, openProfile, saveName, sendCode, respond, bump, togglePrivacy, removeOrBlock, report, blockedList, rename, copyPlan, shareInvite, copyCode, codeFromUrl, qrSvg, normCode, openInvite };
})();

VIEWS.friends = () => Friends.home();
VIEWS.frAdd = () => Friends.addView();
VIEWS.frProfile = p => Friends.profileView(p);
VIEWS.frPrivacy = () => Friends.privacyView();
TITLES.friends = 'tab.friends'; TITLES.frAdd = 'fr.addTitle'; TITLES.frPrivacy = 'fr.privacy';
ROOT.friends = 'friends'; ROOT.frAdd = 'friends'; ROOT.frProfile = 'friends'; ROOT.frPrivacy = 'friends';
ACT.frAdd = () => go('frAdd');
ACT.frReload = () => Friends.load(true);
ACT.frSaveName = () => Friends.saveName();
ACT.frSendCode = () => Friends.sendCode();
ACT.frAccept = b => Friends.respond('accept', b.dataset.id);
ACT.frDecline = b => Friends.respond('decline', b.dataset.id);
ACT.frCancel = b => Friends.respond('cancel', b.dataset.id);
ACT.frBump = b => Friends.bump(b.dataset.id);
ACT.frShowOlder = () => { Friends.S.showOlder = true; render(); };
ACT.frHideOlder = () => { Friends.S.showOlder = false; render(); };
ACT.frOpen = b => Friends.openProfile(b.dataset.id);
ACT.frReloadProf = b => Friends.loadProfile(b.dataset.id);
ACT.frPrivacy = () => go('frPrivacy');
ACT.frToggle = b => Friends.togglePrivacy(b.dataset.k);
ACT.frRemove = b => Friends.removeOrBlock(b.dataset.id, false);
ACT.frBlock = b => Friends.removeOrBlock(b.dataset.id, true);
ACT.frReport = b => Friends.report(b.dataset.id);
ACT.frBlockedList = () => Friends.blockedList();
ACT.frRename = () => Friends.rename();
ACT.frCopyPlan = b => Friends.copyPlan(b.dataset.id);
ACT.frShareInvite = () => Friends.shareInvite();
ACT.frCopyCode = () => Friends.copyCode();
