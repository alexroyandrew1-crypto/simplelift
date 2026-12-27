// Pre-built plans: New plan card -> 5 questions -> matches / closest matches -> plan preview (weeks, AI edit) -> start.
// Started pre-built plans are normal plans with plan.pb = {id, week, sig, nudgeOff}; they stay editable in the plan editor.
'use strict';
const AI_EDIT_DAILY_CAP = 10; // "N of 10 AI edits left today" (one place to change the cap)
const PB = (() => {
  const P = Prebuilt;
  const tt = (k, v, fb) => { try { const s = t(k, v); if (s !== k) return s; } catch (e) {} return fb == null ? k : String(fb).replace(/\{(\w+)\}/g, (m, x) => v && v[x] != null ? v[x] : m); };
  const Q = [
    { key: 'goal', q: ['pb.q.goal', 'What is your main goal?'], opts: [
      ['lose', '🔥', ['pb.goal.lose', 'Lose weight'], ['pb.goal.loseH', 'Burn fat, keep muscle']],
      ['muscle', '💪', ['pb.goal.muscle', 'Build muscle'], ['pb.goal.muscleH', 'Add size and shape']],
      ['strength', '🏋️', ['pb.goal.strength', 'Get stronger'], ['pb.goal.strengthH', 'Heavier lifts, lower reps']],
      ['general', '⭐', ['pb.goal.general', 'General fitness'], ['pb.goal.generalH', 'Feel good, stay active']],
      ['endurance', '🏃', ['pb.goal.endurance', 'Endurance'], ['pb.goal.enduranceH', 'Higher reps, shorter rest']]] },
    { key: 'equip', q: ['pb.q.equip', 'What equipment do you have?'], opts: [
      ['full', '🏋️', ['pb.eq.full', 'Full gym'], ['pb.eq.fullH', 'Barbells, machines, cables']],
      ['limited', '🏠', ['pb.eq.limited', 'Limited gym / dumbbells'], ['pb.eq.limitedH', 'Dumbbells and a bench']],
      ['body', '🤸', ['pb.eq.body', 'Bodyweight / home'], ['pb.eq.bodyH', 'No equipment needed']]] },
    { key: 'days', q: ['pb.q.days', 'How many days a week can you train?'], opts: [
      [2, '2', ['pb.days.n', '{n} days'], ['pb.days.2H', "Good if you're busy"]],
      [3, '3', ['pb.days.n', '{n} days'], ['pb.days.3H', 'Most popular']],
      [4, '4', ['pb.days.n', '{n} days'], ['pb.days.4H', 'Faster progress']],
      [5, '5', ['pb.days.n', '{n} days'], ['pb.days.5H', 'Regular gym-goers']],
      [6, '6', ['pb.days.n', '{n} days'], ['pb.days.6H', 'Advanced schedules']]] },
    { key: 'level', q: ['pb.q.level', 'What is your experience level?'], opts: [
      ['beginner', '1', ['pb.lv.beginner', 'Beginner'], ['pb.lv.beginnerH', 'New to lifting or returning']],
      ['intermediate', '2', ['pb.lv.intermediate', 'Intermediate'], ['pb.lv.intermediateH', 'Training for 6+ months']],
      ['advanced', '3', ['pb.lv.advanced', 'Advanced'], ['pb.lv.advancedH', 'Years of steady training']]] },
    { key: 'mins', q: ['pb.q.mins', 'How long can each session be?'], opts: [
      [20, '20', ['pb.min.20', '20 min'], ['pb.min.shortH', 'Quick sessions']],
      [30, '30', ['pb.min.30', '30 min'], ['pb.min.shortH', 'Quick sessions']],
      [45, '45', ['pb.min.45', '45 min'], ['pb.min.midH', 'A solid workout']],
      [60, '60', ['pb.min.60', '1 hr'], ['pb.min.longH', 'Full sessions']],
      [90, '90', ['pb.min.90', '1.5 hr'], ['pb.min.longH', 'Full sessions']]] }
  ];
  const S = { step: 0, a: {}, res: null, id: null, week: 1, day: 0, work: null, ai: null, aiText: '', busy: false, err: '', from: null };
  const KEY = 'simplelift_pb';
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ step: S.step, a: S.a })); } catch (e) {} }
  function load() { try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.a) { S.a = o.a; S.step = Math.max(0, Math.min(4, +o.step || 0)); } } catch (e) {} }

  const goalTxt = g => tt('pb.goal.' + g, null, P.GOAL_LABEL[g]);
  const eqTxt = e => tt('pb.eq.' + e, null, { full: 'Full gym', limited: 'Limited gym', body: 'Bodyweight' }[e]);
  const lvTxt = l => tt('pb.lv.' + l, null, P.LEVEL_LABEL[l]);
  const minTxt = m => tt('pb.min.' + m, null, P.MINS_LABEL[m]);
  const daysTxt = n => tt('pb.days.n', { n }, n + ' days');
  function valTxt(k, v) { return k === 'goal' ? goalTxt(v) : k === 'equip' ? eqTxt(v) : k === 'level' ? lvTxt(v) : k === 'mins' ? minTxt(v) : daysTxt(v); }
  const planTitle = m => String(m.name).replace(/ · [^·]*$/, '');
  const icon = m => m.equip === 'body' ? '🏠' : m.equip === 'limited' ? '🏋️' : P.GOAL_ICON[m.goal];

  // answers up to and including step i (later questions count as Any)
  function partial(i) { const a = {}; P.KEYS.forEach((k, j) => { a[k] = j <= i && S.a[k] != null ? S.a[k] : 'any'; }); return a; }
  const matchCount = i => P.filter(partial(i)).length;

  function chips(a, withX) {
    a = P.normAnswers(a);
    return '<div class="pb-chips">' + P.KEYS.map(k => {
      const any = a[k] === 'any';
      const ic = k === 'goal' ? (any ? '' : P.GOAL_ICON[a[k]] + ' ') : '';
      const txt = any ? tt('pb.any.' + k, null, { goal: 'Any goal', equip: 'Any equipment', days: 'Any days', level: 'Any level', mins: 'Any length' }[k]) : valTxt(k, a[k]);
      return '<span class="pb-chip' + (any ? ' any' : '') + '">' + ic + esc(txt) + '</span>';
    }).join('') + '</div>';
  }

  function question() {
    const i = S.step, q = Q[i], sel = S.a[q.key];
    const bars = '<div class="pb-bars" aria-hidden="true">' + Q.map((_, j) => '<i class="' + (j < i ? 'done' : j === i ? 'on' : '') + '"></i>').join('') + '</div>';
    const prev = i > 0 ? '<div class="pb-chips">' + Q.slice(0, i).filter(x => S.a[x.key] != null).map(x => {
      const v = S.a[x.key], any = v === 'any';
      return '<span class="pb-chip' + (any ? ' any' : '') + '">' + esc(any ? tt('pb.any.' + x.key, null, 'Any') : valTxt(x.key, v)) + '</span>';
    }).join('') + '</div>' : '';
    const opts = q.opts.map(([v, ic, lab, hint]) => {
      const on = sel === v || (sel != null && String(sel) === String(v));
      const label = tt(lab[0], { n: v }, lab[1].replace('{n}', v));
      return '<button type="button" class="pb-opt' + (on ? ' on' : '') + '" data-act="pbPick" data-v="' + esc(v) + '" aria-pressed="' + on + '">' +
        '<span class="pb-ico' + (typeof v === 'number' ? ' num' : '') + '" aria-hidden="true">' + ic + '</span><span class="pb-opt-t"><b>' + esc(label) + '</b><small>' + esc(tt(hint[0], null, hint[1])) + '</small></span></button>';
    });
    const anyOn = sel === 'any';
    opts.push('<button type="button" class="pb-opt' + (anyOn ? ' on' : '') + '" data-act="pbPick" data-v="any" aria-pressed="' + anyOn + '"><span class="pb-ico" aria-hidden="true">✳</span><span class="pb-opt-t"><b>' + esc(tt('pb.any', null, 'Any')) + '</b><small>' +
      esc(tt('pb.anyH.' + q.key, null, { goal: 'Show all goals', equip: 'Show all equipment', days: 'Show all day options', level: 'Show all levels', mins: 'Show all lengths' }[q.key])) + '</small></span></button>');
    const n = matchCount(i), total = P.library().length;
    return '<div class="pb">' + bars + '<div class="mut pb-step">' + esc(tt('pb.step', { i: i + 1, n: 5 }, 'Question ' + (i + 1) + ' of 5')) + ' · ' + esc(tt('pb.stepName.' + q.key, null, { goal: 'Goal', equip: 'Equipment', days: 'Days per week', level: 'Level', mins: 'Session length' }[q.key])) + '</div>' +
      prev + '<h2 class="pb-q">' + esc(tt(q.q[0], null, q.q[1])) + '</h2><div class="pb-grid">' + opts.join('') + '</div>' +
      '<div class="pb-count" role="status"><b>' + esc(tt('pb.nMatch', { n }, n + (n === 1 ? ' plan matches' : ' plans match'))) + '</b> <span class="mut">' + esc(tt('pb.ofTotal', { n: total }, 'of ' + total + ' plans')) + '</span></div>' +
      '<div class="pb-nav"><button type="button" class="btn" data-act="pbBack">‹ ' + esc(tt('back', null, 'Back')) + '</button><button type="button" class="btn acc" data-act="pbNext"' + (sel == null ? ' disabled' : '') + '>' + esc(tt('next', null, 'Next')) + ' ›</button></div></div>';
  }

  function diffTxt(d) {
    if (d.key === 'days') return tt('pb.diff.days', { got: d.got, want: d.want }, d.got + ' days instead of ' + d.want);
    if (d.key === 'mins') return tt('pb.diff.mins', { got: minTxt(d.got), want: minTxt(d.want) }, minTxt(d.got) + ' instead of ' + minTxt(d.want));
    if (d.key === 'level') return tt('pb.diff.level', { got: lvTxt(d.got), want: lvTxt(d.want) }, lvTxt(d.got) + ' instead of ' + lvTxt(d.want));
    if (d.key === 'equip') return tt('pb.diff.equip.' + d.got, null, { full: 'needs a full gym', limited: 'needs dumbbells (limited gym)', body: 'bodyweight only' }[d.got]);
    return tt('pb.diff.goal', { got: goalTxt(d.got) }, 'goal: ' + goalTxt(d.got));
  }
  function planCard(m, a, closest) {
    const dd = closest ? P.diffs(m, a) : [];
    return '<button type="button" class="card pb-plan" data-act="pbOpen" data-id="' + esc(m.id) + '"><div class="pb-plan-h"><span class="pb-pico" aria-hidden="true">' + icon(m) + '</span><b class="grow">' + esc(planTitle(m)) + '</b><span class="pb-chev" aria-hidden="true">›</span></div>' +
      '<div class="pb-tags"><span class="pb-tag goal">' + P.GOAL_ICON[m.goal] + ' ' + esc(goalTxt(m.goal)) + '</span><span class="pb-tag">🔁 ' + esc(tt('pb.ongoing', null, 'Ongoing')) + '</span><span class="pb-tag">' + esc(tt('pb.perWeek', { n: m.days }, m.days + ' days/week')) + '</span>' +
      '<span class="pb-tag">🕐 ' + esc(minTxt(m.mins)) + '</span><span class="pb-tag">' + esc(lvTxt(m.level)) + '</span></div>' +
      (dd.length ? '<div class="pb-diff">' + esc(tt('pb.closestLbl', null, 'Closest:')) + ' ' + dd.map(d => '<b>' + esc(diffTxt(d)) + '</b>').join(', ') + '</div>' : '') + '</button>';
  }
  function results() {
    const a = P.normAnswers(S.a), r = S.res || (S.res = P.search(a)), n = r.plans.length;
    const head = r.exact
      ? '<div class="between"><h2 class="pb-h">' + esc(tt('pb.nMatch', { n }, n + (n === 1 ? ' plan matches' : ' plans match'))) + '</h2><button type="button" class="linkbtn" data-act="pbChange">' + esc(tt('pb.change', null, 'Change answers')) + '</button></div>' + chips(a)
      : '<div class="card pb-none"><span class="pb-pico" aria-hidden="true">🔍</span><div><b>' + esc(tt('pb.noExact', null, 'No exact matches')) + '</b><div class="mut">' + esc(tt('pb.noExactH', null, 'Nothing fits every answer, so here are the closest plans.')) + '</div></div></div>' + chips(a) +
        '<div class="between"><h2 class="pb-h">' + esc(tt('pb.closest', null, 'Closest matches')) + '</h2><button type="button" class="linkbtn" data-act="pbChange">' + esc(tt('pb.change', null, 'Change answers')) + '</button></div>';
    return '<div class="pb">' + head + r.plans.map(m => planCard(m, a, !r.exact)).join('') + '<div class="mut center pb-tip">' + esc(tt('pb.tapPlan', null, 'Tap a plan to see it week by week')) + '</div></div>';
  }

  // ---- preview ----
  function work() {
    if (S.work && S.work.meta.id === S.id) return S.work;
    const meta = P.byId(S.id); if (!meta) return null;
    S.work = { meta, weeks: {}, edits: null };
    return S.work;
  }
  function weekDays(w, week) {
    if (w.edits) return w.edits.days;
    if (!w.weeks[week]) w.weeks[week] = P.buildDays(w.meta, week);
    return w.weeks[week];
  }
  const reps = e => (e.repMin === e.repMax ? '' + e.repMin : e.repMin + '–' + e.repMax) + (e.name === 'Plank' ? ' s' : '');
  function dayName(d) { return d.rest ? tt('rest', null, 'Rest') : d.name; }

  // AI edit box (shared by preview and started plans)
  function aiLeft() {
    const day = new Date().toISOString().slice(0, 10);
    let o = null; try { o = JSON.parse(localStorage.getItem('simplelift_ai_edits')); } catch (e) {}
    const used = o && o.day === day ? +o.n || 0 : 0;
    return Math.max(0, AI_EDIT_DAILY_CAP - used);
  }
  function aiUse() { const day = new Date().toISOString().slice(0, 10); let o = null; try { o = JSON.parse(localStorage.getItem('simplelift_ai_edits')); } catch (e) {} const n = o && o.day === day ? +o.n || 0 : 0; try { localStorage.setItem('simplelift_ai_edits', JSON.stringify({ day, n: n + 1 })); } catch (e) {} }

  function aiBox() {
    const A = S.ai, left = aiLeft();
    const curl = typeof aiCurlIcon === 'function' ? aiCurlIcon('sm') : '…';
    const curlMd = typeof aiCurlIcon === 'function' ? aiCurlIcon('md') : '';
    let h = '<div class="card pb-ai"><div class="between pb-ai-head"><b class="pb-ai-title">✨ ' + esc(tt('pb.ai.title', null, 'Edit with AI')) + '</b><span class="pb-tag pb-ai-cap">' + esc(tt('pb.ai.left', { n: left, cap: AI_EDIT_DAILY_CAP }, left + ' of ' + AI_EDIT_DAILY_CAP + ' AI edits left today')) + '</span></div>' +
      '<div class="pb-ai-row"><input id="pbAiText" type="text" maxlength="300" autocomplete="off" enterkeyhint="send" placeholder="' + esc(tt('pb.ai.ph', null, 'e.g. swap squats for leg press')) + '" value="' + esc(S.aiText) + '"' + (S.busy || left <= 0 ? ' disabled' : '') + '>' +
      '<button type="button" class="pb-send' + (S.busy ? ' busy' : '') + '" data-act="pbAiSend" aria-label="' + esc(tt('pb.ai.send', null, 'Send')) + '"' + (S.busy || left <= 0 ? ' disabled' : '') + '>' + (S.busy ? curl : '➤') + '</button></div>' +
      (S.busy ? '<div class="ai-working" role="status" aria-live="polite">' + curlMd + '<span>' + esc(tt('pb.ai.working', null, 'Updating your plan…')) + '</span></div>' : '');
    if (left <= 0) h += '<div class="mut mt2">' + esc(tt('pb.ai.capHit', null, 'No AI edits left today. You can still edit the plan by hand.')) + '</div>';
    if (S.err) h += '<div class="warn-txt mt2" role="alert">' + esc(S.err) + '</div>';
    if (A) {
      h += '<div class="pb-prev"><div class="between"><b class="acc-txt">' + esc(tt('pb.ai.preview', null, 'Preview of change')) + '</b>' + (A.ai && typeof AIReport !== 'undefined' ? AIReport.btn('pbPreview') : '') + '</div>' +
        (A.note ? '<div class="mut">' + esc(A.note) + '</div>' : '') +
        (A.lines.length ? '<ul class="pb-diff-list">' + A.lines.map(l => '<li>' + l + '</li>').join('') + '</ul>' : '<div class="mut">' + esc(tt('pb.ai.noChange', null, 'Nothing would change.')) + '</div>') +
        '<div class="pb-nav"><button type="button" class="btn acc" data-act="pbAiApply"' + (A.lines.length ? '' : ' disabled') + '>' + esc(tt('pb.ai.apply', null, 'Apply')) + '</button><button type="button" class="btn" data-act="pbAiUndo">' + esc(tt('pb.ai.undo', null, 'Undo')) + '</button></div></div>';
    } else if (S.undo) {
      h += '<div class="between mt2"><span class="mut">' + esc(tt('pb.ai.applied', null, 'Change applied.')) + '</span><span class="pb-aireport">' + (S.undo.ai && typeof AIReport !== 'undefined' ? AIReport.btn('pbApplied') : '') + '<button type="button" class="linkbtn" data-act="pbAiUndo">↶ ' + esc(tt('pb.ai.undo', null, 'Undo')) + '</button></span></div>';
    }
    return h + '</div>';
  }

  function detail() {
    const w = work(); if (!w) return '<div class="card">' + esc(tt('pb.missing', null, 'That plan is not available.')) + '</div>';
    const m = w.meta, days = weekDays(w, S.week);
    if (S.day >= days.length || (days[S.day] && days[S.day].rest && !S.dayPicked)) { const f = days.findIndex(d => !d.rest); S.day = Math.max(0, f); }
    const wk = S.week, from = Math.max(1, wk - 1), tabs = [];
    for (let i = from; i < from + 5; i++) tabs.push('<button type="button" class="pb-wk' + (i === wk ? ' on' : '') + '" data-act="pbWeek" data-w="' + i + '" aria-pressed="' + (i === wk) + '">' + esc(tt('pb.week', { n: i }, 'Week ' + i)) + '</button>');
    const d = days[S.day] || days[0];
    const dayTabs = '<div class="daytabs pb-days" role="tablist">' + days.map((x, j) => '<button type="button" class="daytab' + (j === S.day ? ' on' : '') + (x.rest ? ' rest' : '') + '" data-act="pbDay" data-i="' + j + '" role="tab" aria-selected="' + (j === S.day) + '">' +
      (x.rest ? esc(dayName(x)) : esc(tt('pb.dayN', { n: days.slice(0, j + 1).filter(y => !y.rest).length }, 'Day ' + days.slice(0, j + 1).filter(y => !y.rest).length)) + ' · ' + esc(x.name)) + '</button>').join('') + '</div>';
    const list = d.rest ? '<div class="card center"><div class="empty-ico" aria-hidden="true">💤</div><div class="mut">' + esc(tt('day.rest', null, 'Rest day')) + '</div></div>'
      : '<div class="card pb-ex">' + d.exercises.map(e => '<div class="between lrow"><span>' + esc(I18N.exName(e.name)) + '</span><span class="right mut">' + e.sets + ' × ' + reps(e) + '</span></div>').join('') + '</div>';
    return '<div class="pb"><div class="acc-txt pb-kicker">' + P.GOAL_ICON[m.goal] + ' ' + esc(goalTxt(m.goal)) + ' · ' + esc(tt('pb.prebuilt', null, 'Pre-built plan')) + '</div><h2 class="pb-h">' + esc(planTitle(m)) + '</h2>' +
      '<div class="pb-tags"><span class="pb-tag">🔁 ' + esc(tt('pb.ongoing', null, 'Ongoing')) + '</span><span class="pb-tag">' + esc(tt('pb.perWeek', { n: m.days }, m.days + ' days/week')) + '</span><span class="pb-tag">🕐 ' + esc(minTxt(m.mins)) + '</span><span class="pb-tag">' + esc(lvTxt(m.level)) + '</span><span class="pb-tag">' + esc(eqTxt(m.equip)) + '</span></div>' +
      '<div class="pb-weeks" role="group">' + tabs.join('') + '</div>' +
      '<div class="between mut pb-wkline"><span>' + esc(tt('pb.week', { n: wk }, 'Week ' + wk)) + (w.edits ? ' · ' + esc(tt('pb.edited', null, 'edited')) : '') + '</span><span>' + esc(tt('pb.ownWeights', null, 'Use your own weights')) + '</span></div>' +
      dayTabs + list +
      '<div class="pb-nav"><button type="button" class="btn" data-act="pbRepeat">↻ ' + esc(tt('pb.repeat', null, 'Repeat week')) + '</button><button type="button" class="btn" data-act="pbNextWeek">' + esc(tt('pb.nextWeek', null, 'Next week')) + ' ›</button></div>' +
      aiBox() +
      '<div class="pb-start"><div class="pb-share-row">' + PlanShare.btn('pb') + '</div><button type="button" class="btn acc full" data-act="pbStart">' + esc(tt('pb.start', null, 'Start this plan')) + '</button>' +
      '<button type="button" class="linkbtn" data-act="pbEdit">✎ ' + esc(tt('pb.editHand', null, 'Edit this plan by hand')) + '</button></div></div>';
  }

  // ---- AI edit: existing AI endpoint (/ai/plan) first, built-in change requests as the fallback ----
  function planText(days) {
    return days.map(d => d.rest ? d.name.replace(/^.*· /, '') + ': Rest' : d.name + '\n' + d.exercises.map(e => '- ' + e.name + ' ' + e.sets + 'x' + (e.repMin === e.repMax ? e.repMin : e.repMin + '-' + e.repMax)).join('\n')).join('\n');
  }
  function diffLines(before, after) {
    const out = [];
    const bn = before.filter(d => !d.rest), an = after.filter(d => !d.rest);
    if (bn.length !== an.length) out.push(esc(tt('pb.ai.days', { a: bn.length, b: an.length }, 'Training days: ' + bn.length + ' → ' + an.length)));
    const n = Math.max(before.length, after.length);
    for (let i = 0; i < n; i++) {
      const b = before[i], a = after[i];
      if (!b) { out.push('<b>' + esc(a.name) + '</b>: ' + esc(tt('pb.ai.dayAdded', null, 'day added'))); continue; }
      if (!a) { out.push('<b>' + esc(b.name) + '</b>: ' + esc(tt('pb.ai.dayRemoved', null, 'day removed'))); continue; }
      if (b.name !== a.name && !b.rest && !a.rest) out.push('<b>' + esc(b.name) + '</b> → <b>' + esc(a.name) + '</b>');
      const bx = (b.exercises || []).map(e => e.name), ax = (a.exercises || []).map(e => e.name);
      const removed = bx.filter(x => !ax.includes(x)), added = ax.filter(x => !bx.includes(x));
      const k = Math.min(removed.length, added.length);
      for (let j = 0; j < k; j++) out.push('<span class="mut">' + esc(b.name) + '</span> <s>' + esc(removed[j]) + '</s> → <b>' + esc(added[j]) + '</b>');
      removed.slice(k).forEach(x => out.push('<span class="mut">' + esc(b.name) + '</span> <s>' + esc(x) + '</s> ' + esc(tt('pb.ai.removed', null, 'removed'))));
      added.slice(k).forEach(x => out.push('<span class="mut">' + esc(b.name) + '</span> + <b>' + esc(x) + '</b>'));
      (a.exercises || []).forEach(e => { const o = (b.exercises || []).find(x => x.name === e.name); if (!o) return;
        const srChg = +o.sets !== +e.sets || +o.repMin !== +e.repMin || +o.repMax !== +e.repMax;
        const rChg = +o.rest !== +e.rest && (+o.rest > 0 || +e.rest > 0);
        if (srChg && rChg) out.push('<span class="mut">' + esc(b.name) + '</span> ' + esc(e.name) + ': ' + o.sets + ' × ' + reps(o) + ' (' + o.rest + 's) → <b>' + e.sets + ' × ' + reps(e) + ' (' + e.rest + 's)</b>');
        else if (srChg) out.push('<span class="mut">' + esc(b.name) + '</span> ' + esc(e.name) + ': ' + o.sets + ' × ' + reps(o) + ' → <b>' + e.sets + ' × ' + reps(e) + '</b>');
        else if (rChg) out.push('<span class="mut">' + esc(b.name) + '</span> ' + esc(e.name) + ': rest ' + o.rest + 's → <b>' + e.rest + 's</b>');
      });
    }
    return out.slice(0, 30);
  }
  // Ask the AI plan endpoint to rewrite the plan. Returns a plan or null (caller falls back to the built-in rules).
  async function aiEdit(plan, text) {
    if (typeof aiPrecheck !== 'function' || aiPrecheck() !== '') return { plan: null, why: typeof aiPrecheck === 'function' ? aiPrecheck() : 'none' };
    const r = await aiRequest('/ai/plan', { answers: aiAnswers({ goal: 'general', experience: 'intermediate', days: Math.max(2, plan.days.filter(d => !d.rest).length), minutes: 45, equipment: ['full'],
      changes: ('Edit this existing plan exactly as asked, keep everything else the same: ' + text).slice(0, 500) }),
      edit: { instruction: String(text).slice(0, 500), plan: { name: plan.name, days: plan.days.map(d => ({ name: d.name, rest: !!d.rest, exercises: (d.exercises || []).map(e => ({ name: e.name, sets: +e.sets || 3, repMin: +e.repMin || 8, repMax: +e.repMax || 12, rest: +e.rest || 90 })) })) } } });
    if (!r.ok) return { plan: null, why: lastAI && lastAI.why || 'bad' };
    const np = aiToPlan(r.j.plan);
    // Defense-in-depth: deduplicate exercises per day (case-insensitive) and keep weights blank.
    np.days.forEach(d => {
      const seen = new Set();
      d.exercises = (d.exercises || []).filter(e => {
        const k = String(e.name || '').trim().toLowerCase();
        if (!k || seen.has(k)) return false;
        seen.add(k); e.weight = ''; return true;
      });
    });
    if (!np.days.some(d => !d.rest && d.exercises.length)) return { plan: null, why: 'bad' };
    return { plan: np };
  }
  async function runEdit(plan, text) {
    const ai = await aiEdit(plan, text);
    if (ai.plan) return { plan: ai.plan, note: '', ai: true };
    const r = applyChangeRequest(plan, text);
    const why = ai.why;
    const note = tt('pb.ai.fallback', null, 'AI is unavailable right now, so the built-in editor made this change.') + (r.notUnderstood && r.notUnderstood.length ? ' ' + tt('pb.ai.notUnderstood', null, 'Some of it was not understood.') : '');
    return { plan: r.plan, note, why, changes: r.changes, ai: false };
  }

  function currentPlanForEdit() {
    if (route.v === 'pbPlan') { const w = work(); if (!w) return null; return { name: planTitle(w.meta), days: weekDays(w, S.week) }; }
    const p = Store.plan(S.startedFor); return p || null;
  }

  // ---- started plan card on Today ----
  function startedCard(plan) {
    if (!plan || !plan.pb) return '';
    const wk = plan.pb.week | 0 || 1;
    let h = '<div class="card pb-started"><div class="between"><b>🔁 ' + esc(tt('pb.week', { n: wk }, 'Week ' + wk)) + '</b><span class="mut">' + esc(tt('pb.ownWeights', null, 'Use your own weights')) + '</span></div>' +
      '<div class="pb-nav"><button type="button" class="btn" data-act="pbSRepeat" data-id="' + esc(plan.id) + '">↻ ' + esc(tt('pb.repeat', null, 'Repeat week')) + '</button><button type="button" class="btn" data-act="pbSNext" data-id="' + esc(plan.id) + '">' + esc(tt('pb.nextWeek', null, 'Next week')) + ' ›</button></div>';
    if (P.nudgeDue(plan)) {
      h += '<div class="pb-nudge"><div class="between"><b>' + esc(tt('pb.nudge', null, 'Want to switch things up?')) + '</b><button type="button" class="icon-btn sm" data-act="pbNudgeX" data-id="' + esc(plan.id) + '" aria-label="' + esc(tt('pb.dismiss', null, 'Dismiss')) + '">×</button></div>' +
        '<div class="mut">' + esc(tt('pb.nudgeH', { n: wk }, 'You have been on this plan for ' + wk + ' weeks. Try a fresh variation, or pick a new plan.')) + '</div>' +
        '<div class="pb-nav"><button type="button" class="btn" data-act="pbNudgeVar" data-id="' + esc(plan.id) + '">' + esc(tt('pb.nudgeVar', null, 'Try a variation')) + '</button><button type="button" class="btn" data-act="pbNudgeNew">' + esc(tt('pb.nudgeNew', null, 'See new plans')) + '</button></div></div>';
    }
    return h + '</div>' + (S.startedFor === plan.id ? aiBox() : '<button type="button" class="btn full pb-aiopen" data-act="pbAiOpen" data-id="' + esc(plan.id) + '">✨ ' + esc(tt('pb.ai.title', null, 'Edit with AI')) + '</button>');
  }

  return { S, Q, tt, question, results, detail, startedCard, load, save, matchCount, partial, planTitle, diffLines, runEdit, aiUse, aiLeft, currentPlanForEdit, weekDays, work, chips };
})();

VIEWS.pbQ = () => PB.question();
VIEWS.pbRes = () => PB.results();
VIEWS.pbPlan = () => PB.detail();
Object.assign(TITLES, { pbQ: 'pb.title', pbRes: 'pb.matches', pbPlan: 'pb.preview' });
Object.assign(ROOT, { pbQ: 'plans', pbRes: 'plans', pbPlan: 'plans' });

// ---------- actions ----------
ACT.pbOpenFlow = () => { PB.load(); PB.S.res = null; go('pbQ'); };
ACT.pbPick = b => { const q = PB.Q[PB.S.step]; let v = b.dataset.v; if (q.key === 'days' || q.key === 'mins') v = v === 'any' ? 'any' : +v; PB.S.a[q.key] = v; PB.save(); render(); };
ACT.pbNext = () => { const q = PB.Q[PB.S.step]; if (PB.S.a[q.key] == null) return; if (PB.S.step < 4) { PB.S.step++; PB.save(); render(); scrollTo(0, 0); } else { PB.S.res = null; go('pbRes'); scrollTo(0, 0); } };
ACT.pbBack = () => { if (PB.S.step > 0) { PB.S.step--; PB.save(); render(); scrollTo(0, 0); } else back(); };
ACT.pbChange = () => { PB.S.step = 0; go('pbQ'); };
ACT.pbOpen = b => { PB.S.id = b.dataset.id; PB.S.week = 1; PB.S.day = 0; PB.S.dayPicked = false; PB.S.work = null; PB.S.ai = null; PB.S.undo = null; PB.S.err = ''; PB.S.aiText = ''; go('pbPlan'); scrollTo(0, 0); };
ACT.pbWeek = b => { PB.S.week = Math.max(1, +b.dataset.w || 1); PB.S.ai = null; render(); };
ACT.pbDay = b => { PB.S.day = +b.dataset.i || 0; PB.S.dayPicked = true; render(); };
ACT.pbRepeat = () => { toast(PB.tt('pb.repeatDone', { n: PB.S.week }, 'Week ' + PB.S.week + ' repeated')); };
ACT.pbNextWeek = () => { PB.S.week++; PB.S.ai = null; render(); };

function pbGate() { return typeof Paywall !== 'undefined' && Paywall && Paywall.gateSave(); }
function pbStartPlan(plan) {
  if (pbGate()) return false;
  Store.upsertPlan(plan); Store.setActive(plan.id);
  toast(t('ed.saved')); stack = []; go('home', {}, false); return true;
}
ACT.pbStart = () => {
  const w = PB.work(); if (!w) return;
  const plan = Prebuilt.toPlan(w.meta, PB.S.week);
  if (w.edits) { plan.days = clone(w.edits.days); plan.name = w.edits.name || plan.name; plan.pb.sig = null; plan.pb.custom = true; }
  pbStartPlan(plan);
};
// Edit by hand before starting: open the existing plan editor with this plan as a new draft (saving it goes through the paywall as usual).
ACT.pbEdit = () => {
  const w = PB.work(); if (!w) return;
  const plan = Prebuilt.toPlan(w.meta, PB.S.week);
  if (w.edits) { plan.days = clone(w.edits.days); plan.pb.sig = Prebuilt.sigOf(plan.days); }
  openDraft(plan); draft._new = 1; go('editor');
};

async function pbAiSend() {
  const inp = $('#pbAiText'); const text = (inp ? inp.value : PB.S.aiText).trim();
  PB.S.aiText = text;
  if (!text) { PB.S.err = PB.tt('pb.ai.typeFirst', null, 'Type what you want to change.'); render(); return; }
  if (PB.aiLeft() <= 0) { PB.S.err = PB.tt('pb.ai.capHit', null, 'No AI edits left today.'); render(); return; }
  const plan = PB.currentPlanForEdit(); if (!plan) return;
  PB.S.busy = true; PB.S.err = ''; render();
  try {
    const before = clone(plan.days);
    const r = await PB.runEdit({ name: plan.name, days: clone(plan.days) }, text);
    const lines = PB.diffLines(before, r.plan.days);
    PB.S.ai = { plan: r.plan, lines, note: r.note, before, text, ai: !!r.ai }; PB.S.lastAiText = text;
    if (lines.length) PB.aiUse();
  } catch (e) {
    PB.S.err = PB.tt('pb.ai.error', null, 'Could not make that change. Check your connection and try again, or edit the plan by hand.');
  }
  PB.S.busy = false; render();
}
ACT.pbAiSend = () => pbAiSend();
ACT.pbAiApply = () => {
  const A = PB.S.ai; if (!A) return;
  if (route.v === 'pbPlan') {
    const w = PB.work(); PB.S.undo = { edits: w.edits, ai: !!A.ai, text: A.text };
    w.edits = { days: A.plan.days, name: null };
  } else {
    const p = Store.plan(PB.S.startedFor); if (!p) return;
    PB.S.undo = { id: p.id, days: clone(p.days), sig: p.pb && p.pb.sig, ai: !!A.ai, text: A.text };
    p.days = A.plan.days; if (p.pb) p.pb.sig = null; // edited: later weeks keep the user's version
    Store.save();
  }
  PB.S.ai = null; PB.S.aiText = ''; render();
};
ACT.pbAiUndo = () => {
  if (PB.S.ai) { PB.S.ai = null; render(); return; } // discard the preview
  const u = PB.S.undo; if (!u) return;
  if (route.v === 'pbPlan') { const w = PB.work(); if (w) w.edits = u.edits; }
  else { const p = Store.plan(u.id); if (p) { p.days = u.days; if (p.pb) p.pb.sig = u.sig; Store.save(); } }
  PB.S.undo = null; render();
};

// started plans (Today)
ACT.pbAiOpen = b => { PB.S.startedFor = b.dataset.id; PB.S.ai = null; PB.S.undo = null; PB.S.err = ''; PB.S.aiText = ''; render(); };
ACT.pbSNext = b => { const p = Store.plan(b.dataset.id); if (!p || !p.pb) return; Prebuilt.nextWeek(p); Store.save(); PB.S.ai = null; render(); };
ACT.pbSRepeat = b => { const p = Store.plan(b.dataset.id); if (!p || !p.pb) return; toast(PB.tt('pb.repeatDone', { n: p.pb.week }, 'Week ' + p.pb.week + ' repeated')); };
ACT.pbNudgeX = b => { const p = Store.plan(b.dataset.id); if (!p || !p.pb) return; p.pb.nudgeOff = p.pb.week; Store.save(); render(); };
ACT.pbNudgeVar = b => { const p = Store.plan(b.dataset.id); if (!p || !p.pb) return; Prebuilt.variation(p); p.pb.nudgeOff = p.pb.week; Store.save(); toast(PB.tt('pb.varDone', null, 'Fresh variation loaded')); render(); };
ACT.pbNudgeNew = () => { PB.S.step = 0; PB.S.a = {}; PB.save(); go('pbQ'); };

document.addEventListener('input', e => { if (e.target && e.target.id === 'pbAiText') PB.S.aiText = e.target.value; });
document.addEventListener('keydown', e => { if (e.target && e.target.id === 'pbAiText' && e.key === 'Enter') { e.preventDefault(); pbAiSend(); } });
