// In-app AI content reporting (Google Play AI-generated content policy): every AI output has a small "Report" action that opens
// an in-app sheet (reason chips, optional note, Send). The report goes to POST /ai/report on the My Bench Pad server, which stores it.
// No email app. Offline or server trouble: the report is queued on the phone and retried later.
'use strict';
const AIReport = (() => {
  const QKEY = 'simplelift_ai_reports';
  const REASONS = [['offensive', 'Offensive or inappropriate'], ['unsafe', 'Unsafe exercise or advice'], ['wrong', 'Wrong or broken plan'], ['other', 'Other']];
  const tt = (k, fb) => { try { if (typeof t === 'function') { const s = t(k); if (s && s !== k) return s; } } catch (e) {} return fb; };
  const api = () => (typeof API_URL === 'string' ? API_URL : '').replace(/\/+$/, '');
  const FLAG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>';
  const clip = (v, n) => { if (v == null) return ''; let s = typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch (e) { return ''; } })(); return s.slice(0, n); };
  const planSnap = p => p ? { name: p.name, days: (p.days || []).map(d => ({ name: d.name, rest: !!d.rest, exercises: d.rest ? [] : (d.exercises || []).map(e => ({ name: e.name, sets: e.sets, reps: e.repMin === e.repMax ? e.repMin : e.repMin + '-' + e.repMax, note: e.note || undefined })) })) } : null;

  // Small inline "Report" button. kind picks which AI output is snapshotted when tapped.
  const btn = kind => '<button type="button" class="aireport linkbtn" data-act="aiReport" data-kind="' + esc(kind) + '">' + FLAG + ' ' + esc(kind === 'planChat' ? tt('pc.report', 'Report AI') : tt('ai.report', 'Report')) + '</button>';

  function snapshot(kind) {
    const s = { source: 'other', input: '', output: '' };
    try {
      if ((kind === 'planChat' || kind === 'planChatPreview' || kind === 'planChatEdit') && typeof pcState === 'function') {
        const c = pcState();
        s.source = kind === 'planChatEdit' ? 'ai_edit_preview' : 'ai_builder';
        if (kind === 'planChatEdit' && c.edit) {
          s.input = { instruction: c.edit.text, plan: planSnap({ name: c.plan.name, days: c.edit.before }) };
          s.output = planSnap(c.edit.plan);
        } else {
          s.input = c.messages.filter(m => m.role === 'user').map(m => m.content).join('\n');
          s.output = kind === 'planChatPreview' ? planSnap(c.plan) : c.messages.filter(m => m.role === 'assistant').map(m => m.content).join('\n') || tt('pc.welcome', '');
        }
      } else if (kind === 'editor' && typeof draft !== 'undefined' && draft && draft._planChat && typeof pcState === 'function') {
        s.source = 'ai_builder';
        s.input = pcState().messages.filter(m => m.role === 'user').map(m => m.content).join('\n');
        s.output = planSnap(draft);
      } else if (kind === 'editor' && typeof draft !== 'undefined' && draft) {
        const A = draft._ai || {};
        s.source = draft._flow === 'ai' ? 'ai_builder' : A.photo ? 'ai_photo' : 'ai_paste';
        s.output = planSnap(draft);
        if (s.source === 'ai_builder') { const fl0 = typeof flowGet === 'function' ? flowGet() : null; s.input = (typeof ai !== 'undefined' && ai && ai.a) || (fl0 && fl0.ai && fl0.ai.a) || ''; }
        else { const fl = typeof flowGet === 'function' ? flowGet() : null; if (fl && fl.paste) s.input = fl.paste; }
      } else if ((kind === 'pbPreview' || kind === 'pbApplied') && typeof PB !== 'undefined') {
        s.source = kind === 'pbPreview' ? 'ai_edit_preview' : 'ai_edit_applied';
        const plan = PB.currentPlanForEdit ? PB.currentPlanForEdit() : null;
        const A = PB.S.ai;
        const U = PB.S.undo || {};
        s.input = { instruction: (kind === 'pbPreview' && A && A.text) || U.text || PB.S.lastAiText || PB.S.aiText || '', plan: planSnap(kind === 'pbPreview' && A ? { name: plan && plan.name, days: A.before } : plan) };
        s.output = kind === 'pbPreview' && A ? { plan: planSnap(A.plan), changes: (A.lines || []).map(l => String(l).replace(/<[^>]*>/g, '')), note: A.note || '' } : planSnap(plan);
      }
    } catch (e) {}
    return s;
  }

  // ---- queue ----
  const load = () => { try { const q = JSON.parse(localStorage.getItem(QKEY)); return Array.isArray(q) ? q : []; } catch (e) { return []; } };
  const save = q => { try { localStorage.setItem(QKEY, JSON.stringify(q.slice(-20))); } catch (e) {} };
  async function post(rep) {
    if (!api() || typeof fetch !== 'function') return 'retry';
    const ctl = typeof AbortController === 'function' ? new AbortController() : null; const to = ctl && setTimeout(() => ctl.abort(), 12000);
    const tok = (() => { try { return typeof Sync !== 'undefined' && Sync.a && Sync.a.token; } catch (e) { return null; } })();
    try {
      const r = await fetch(api() + '/ai/report', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: JSON.stringify(rep), signal: ctl && ctl.signal });
      if (r.ok) return 'sent';
      if (r.status === 400 || r.status === 413) return 'drop';
      return 'retry';
    } catch (e) { return 'retry'; }
    finally { if (to) clearTimeout(to); }
  }
  let flushing = null;
  function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      let q = load();
      while (q.length) {
        const res = await post(q[0]);
        if (res === 'retry') break;
        q = load(); q.shift(); save(q);
      }
    })().finally(() => { flushing = null; });
    return flushing;
  }
  async function submit(rep) {
    const res = load().length ? 'retry' : await post(rep); // keep order
    if (res === 'retry') { const q = load(); q.push(rep); save(q); }
    return res;
  }

  // ---- sheet ----
  function open(kind) {
    const snap = snapshot(kind);
    document.querySelectorAll('.sheet-bg').forEach(x => x.remove());
    const o = document.createElement('div'); o.className = 'sheet-bg'; o.id = 'aiReportSheet';
    o.innerHTML = '<div class="sheet air-sheet" role="dialog" aria-modal="true" aria-labelledby="airT"><h3 id="airT">' + FLAG + ' ' + esc(tt('air.title', 'Report AI content')) + '</h3>' +
      '<div class="sheet-msg">' + esc(tt('air.msg', 'Tell us what was wrong with this AI result.')) + '</div>' +
      '<div class="chips air-chips" role="radiogroup" aria-label="' + esc(tt('air.title', 'Report AI content')) + '">' + REASONS.map(([v, l]) => '<button type="button" class="chip" role="radio" aria-checked="false" data-reason="' + v + '">' + esc(tt('air.r.' + v, l)) + '</button>').join('') + '</div>' +
      '<label for="airNote">' + esc(tt('air.note', 'Note')) + ' <span class="mut">· ' + esc(tt('optionalLc', 'optional')) + '</span></label><textarea id="airNote" rows="3" maxlength="1000" placeholder="' + esc(tt('air.notePh', 'Add details (optional)')) + '"></textarea>' +
      '<div class="mut air-priv">' + esc(tt('air.priv', 'The AI result and what you asked for are sent with your report so we can review it.')) + '</div>' +
      '<div class="sheet-err" role="alert"></div>' +
      '<div class="sheet-acts"><button type="button" class="btn full acc" id="airSend" disabled>' + esc(tt('air.send', 'Send')) + '</button><button type="button" class="btn full" id="airCancel">' + esc(tt('cancel', 'Cancel')) + '</button></div></div>';
    let reason = null;
    const close = () => { o.remove(); document.removeEventListener('keydown', kd); };
    const kd = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', kd);
    o.addEventListener('click', async e => {
      if (e.target === o || e.target.closest('#airCancel')) { close(); return; }
      const c = e.target.closest('[data-reason]');
      if (c) { reason = c.dataset.reason; o.querySelectorAll('[data-reason]').forEach(x => { const on = x === c; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); }); o.querySelector('#airSend').disabled = false; return; }
      const s = e.target.closest('#airSend');
      if (!s || s.disabled || !reason) return;
      s.disabled = true; s.textContent = tt('working', 'Working…');
      const rep = { source: snap.source, reason, note: clip(o.querySelector('#airNote').value, 1000), input: clip(snap.input, 6000), output: clip(snap.output, 6000),
        appVersion: typeof APP_VERSION === 'string' ? APP_VERSION : '', lang: (() => { try { return I18N.lang(); } catch (e) { return ''; } })(), platform: typeof isIOSApp === 'function' && isIOSApp() ? 'ios' : typeof isNativeApp === 'function' && isNativeApp() ? 'android' : 'web', at: Date.now() };
      const res = await submit(rep);
      if (res === 'drop') { s.disabled = false; s.textContent = tt('air.send', 'Send'); o.querySelector('.sheet-err').textContent = tt('err.generic', 'Something went wrong. Try again.'); return; }
      try { if (typeof toast === 'function') toast(tt('air.thanks', "Thanks, we'll review it")); } catch (e) {}
      o.querySelector('.sheet').innerHTML = '<div class="air-done center" role="status"><div class="air-done-ico" aria-hidden="true">✓</div><h3>' + esc(tt('air.thanks', "Thanks, we'll review it")) + '</h3>' +
        (res === 'retry' ? '<div class="mut">' + esc(tt('air.queued', "You're offline. Your report will be sent when you're back online.")) + '</div>' : '') +
        '<div class="sheet-acts"><button type="button" class="btn full acc" id="airCancel">' + esc(tt('done', 'Done')) + '</button></div></div>';
    });
    document.body.appendChild(o);
  }

  window.addEventListener('online', () => flush());
  setTimeout(() => { if (load().length) flush(); }, 3000);
  return { btn, open, flush, snapshot, queued: load };
})();
ACT.aiReport = b => AIReport.open(b.dataset.kind || 'editor');
