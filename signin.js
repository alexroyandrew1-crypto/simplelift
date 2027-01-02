// Required sign-in (after the legal acceptance, before the plan questions).
// Two ways in: "Continue with Google" (Android: Credential Manager bottom sheet through the GoogleSignIn Capacitor plugin;
// website: Google Identity Services button) and email + password with a 6-digit emailed code for new accounts.
// Reuses the existing account routes and Sync (sync.js). Existing signed-in users stay signed in.
'use strict';
const SignIn = (() => {
  const tt = (k, v, fb) => { try { const s = t(k, v); if (s !== k) return s; } catch (e) {} return fb == null ? k : String(fb).replace(/\{(\w+)\}/g, (m, x) => v && v[x] != null ? v[x] : m); };
  const S = { step: 'home', email: '', note: '', err: '', busy: false, cfg: null, cfgTried: false, gisReady: false };
  const apiOn = () => typeof API_URL === 'string' && !!API_URL;
  const required = () => apiOn() && (typeof SIGNIN_REQUIRED === 'undefined' || SIGNIN_REQUIRED !== false);
  // Signed in = a session token whose email is verified (accounts from before email verification have no flag).
  function signedIn() { try { const a = Sync.a; return !!(a && a.token && a.verified !== false); } catch (e) { return false; } }
  function pendingVerify() { try { const a = Sync.a; return !!(a && a.token && a.verified === false); } catch (e) { return false; } }
  function needed() { if (!required()) return false; try { if (!legalOK()) return false; } catch (e) {} return !signedIn(); }
  const native = () => { try { return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); } catch (e) { return false; } };
  const plugin = () => { try { return window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.GoogleSignIn; } catch (e) { return null; } };

  async function loadCfg() {
    if (S.cfg || S.cfgTried) return S.cfg;
    S.cfgTried = true; // one try per app start: a failure must not re-render and retry in a loop
    try { S.cfg = await Sync.req('GET', '/auth/config'); } catch (e) { S.cfg = { google: false, googleClientId: null, failed: true }; }
    return S.cfg;
  }
  const clientId = () => (typeof GOOGLE_WEB_CLIENT_ID === 'string' && GOOGLE_WEB_CLIENT_ID) || (S.cfg && S.cfg.googleClientId) || '';
  // Always offered (the screen has two options). If the server has no Google client id yet, tapping explains and email still works.
  // iOS: "Continue with Google" is hidden until the iOS Google Sign-In client and Sign in with Apple exist.
  // App Store Guideline 4.8: an app that offers Google sign-in must also offer Sign in with Apple (or an equivalent
  // privacy-focused login). TODO(ios): add Sign in with Apple + Google Sign-In for iOS, then show both here (docs/IOS-SETUP.md).
  // Email + password with the 6-digit emailed code works on iOS unchanged.
  const iosApp = () => typeof isIOSApp === 'function' && isIOSApp();
  const googleOn = () => !iosApp();

  function done() {
    S.step = 'home'; S.note = ''; S.err = ''; S.busy = false;
    stack = []; route = { v: 'home', p: {} };
    render();
    try { if (typeof Paywall !== 'undefined' && Paywall) Paywall.sync(); } catch (e) {}
    try { Sync.soon(300); } catch (e) {}
  }

  const G_LOGO = '<svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.4 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.7 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.3 0 11.6-2.1 15.5-5.7l-7.7-6c-2.1 1.4-4.8 2.3-7.8 2.3-6.3 0-11.6-3.9-13.5-9.4l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
  const MAIL_ICO = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>';

  const msg = () => (S.err ? '<div class="auth-err si-msg" id="siMsg" role="alert">' + esc(S.err) + '</div>' : '<div class="mut si-msg" id="siMsg" role="status">' + esc(S.note || '') + '</div>');
  const emailIn = () => '<label for="siEmail">' + esc(tt('ac.email', null, 'Email')) + '</label><input id="siEmail" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com" value="' + esc(S.email) + '">';
  const codeIn = () => '<label for="siCode">' + esc(tt('si.code', null, '6-digit code')) + '</label><input id="siCode" class="codein si-code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456">';
  const back = to => '<button type="button" class="btn full" data-act="siGo" data-step="' + to + '">' + esc(tt('back', null, 'Back')) + '</button>';

  function home() {
    const g = googleOn();
    return '<section class="signin" id="signInGate"><div class="si-hero"><img class="logo" src="bench-mark.png" width="72" height="72" alt=""><h2>' + esc(tt('si.title', null, 'Sign in to My Bench Pad')) + '</h2>' +
      '<p class="mut">' + esc(tt('si.sub', null, 'Your plans and workouts are saved to your account, so they stay safe if you change phones.')) + '</p></div>' +
      '<div class="si-opts">' +
      (g ? '<button type="button" class="si-opt si-google" id="siGoogle" data-act="siGoogle"><span class="si-ico">' + G_LOGO + '</span><span class="pb-opt-t"><b>' + esc(tt('si.google', null, 'Continue with Google')) + '</b><small>' + esc(tt('si.googleH', null, 'One tap. No password.')) + '</small></span></button><div id="siGis" class="si-gis" hidden></div>'
        : '') +
      '<button type="button" class="si-opt" id="siEmailUp" data-act="siGo" data-step="up"><span class="si-ico">' + MAIL_ICO + '</span><span class="pb-opt-t"><b>' + esc(tt('si.emailUp', null, 'Sign up with email')) + '</b><small>' + esc(tt('si.emailUpH', null, 'Email and password, then a 6-digit code')) + '</small></span></button>' +
      '</div>' + msg() +
      '<div class="si-foot"><span class="mut">' + esc(tt('si.haveAcct', null, 'Already have an account?')) + '</span> <button type="button" class="linkbtn" id="siLogin" data-act="siGo" data-step="in">' + esc(tt('si.login', null, 'Log in')) + '</button></div>' +
      '<div class="mut si-legal">' + legalLinks() + '</div></section>';
  }
  function up() {
    return '<section class="signin" id="signInGate"><div class="card"><h3>' + esc(tt('si.emailUp', null, 'Sign up with email')) + '</h3>' + emailIn() +
      '<label for="siPw">' + esc(tt('ac.pw8', null, 'Password (8+ characters)')) + '</label><input id="siPw" type="password" autocomplete="new-password">' + msg() +
      '<button type="button" class="btn acc full" id="siUpBtn" data-act="siUp">' + esc(tt('si.createBtn', null, 'Create account')) + '</button>' + back('home') + '</div>' +
      '<div class="mut">' + esc(tt('lg.signupNote', null, '')) + '</div>' +
      '<div class="si-foot"><span class="mut">' + esc(tt('si.haveAcct', null, 'Already have an account?')) + '</span> <button type="button" class="linkbtn" data-act="siGo" data-step="in">' + esc(tt('si.login', null, 'Log in')) + '</button></div></section>';
  }
  function login() {
    return '<section class="signin" id="signInGate"><div class="card"><h3>' + esc(tt('si.login', null, 'Log in')) + '</h3>' + emailIn() +
      '<label for="siPw">' + esc(tt('ac.pw', null, 'Password')) + '</label><input id="siPw" type="password" autocomplete="current-password">' + msg() +
      '<button type="button" class="btn acc full" id="siInBtn" data-act="siIn">' + esc(tt('si.login', null, 'Log in')) + '</button>' +
      '<div class="right"><button type="button" class="linkbtn" id="siForgot" data-act="siGo" data-step="forgot">' + esc(tt('ac.forgotQ', null, 'Forgot password?')) + '</button></div>' + back('home') + '</div>' +
      '<div class="si-foot"><span class="mut">' + esc(tt('si.noAcct', null, 'New here?')) + '</span> <button type="button" class="linkbtn" data-act="siGo" data-step="up">' + esc(tt('si.emailUp', null, 'Sign up with email')) + '</button></div></section>';
  }
  function verify() {
    const em = (Sync.a && Sync.a.email) || S.email;
    return '<section class="signin" id="signInGate"><div class="card"><h3>' + esc(tt('ac.checkEmail', null, 'Check your email')) + '</h3>' +
      '<div>' + esc(tt('si.enterCode', null, 'Enter the 6-digit code we emailed you.')) + '</div><div class="mut">' + esc(tt('si.sentTo', { email: em }, 'Sent to ' + em + '. It expires in 10 minutes. Check your spam folder too.')) + '</div>' + codeIn() + msg() +
      '<button type="button" class="btn acc full" id="siVerifyBtn" data-act="siVerify">' + esc(tt('si.verify', null, 'Verify')) + '</button>' +
      '<div class="row mt2"><button type="button" class="btn" data-act="siResend">' + esc(tt('ac.resend', null, 'Resend code')) + '</button><button type="button" class="btn" data-act="siOther">' + esc(tt('si.otherEmail', null, 'Use a different email')) + '</button></div></div></section>';
  }
  function forgot() {
    return '<section class="signin" id="signInGate"><div class="card"><h3>' + esc(tt('ac.forgot', null, 'Forgot password')) + '</h3><div class="mut">' + esc(tt('si.forgotHint', null, 'Enter your account email and we will send you a 6-digit code.')) + '</div>' + emailIn() + msg() +
      '<button type="button" class="btn acc full" id="siForgotBtn" data-act="siForgot">' + esc(tt('ac.sendCode', null, 'Send code')) + '</button>' + back('in') + '</div></section>';
  }
  function reset() {
    return '<section class="signin" id="signInGate"><div class="card"><h3>' + esc(tt('ac.setNew', null, 'Set a new password')) + '</h3><div class="mut">' + esc(tt('si.resetSent', { email: S.email }, 'If ' + S.email + ' has an account, we emailed it a 6-digit code. It expires in 10 minutes.')) + '</div>' + codeIn() +
      '<label for="siPw">' + esc(tt('ac.newPw', null, 'New password (8+ characters)')) + '</label><input id="siPw" type="password" autocomplete="new-password">' + msg() +
      '<button type="button" class="btn acc full" id="siResetBtn" data-act="siReset">' + esc(tt('ac.saveNew', null, 'Save new password')) + '</button>' +
      '<div class="row mt2"><button type="button" class="btn" data-act="siForgot">' + esc(tt('ac.resend', null, 'Resend code')) + '</button><button type="button" class="btn" data-act="siGo" data-step="in">' + esc(tt('ac.backSignIn', null, 'Back to sign in')) + '</button></div></div></section>';
  }
  function view() {
    if (pendingVerify() && S.step !== 'reset' && S.step !== 'forgot') S.step = 'verify';
    return ({ home, up, in: login, verify, forgot, reset }[S.step] || home)();
  }

  // After the gate is drawn: fetch Google settings (shows the Google button once configured) and, on the website, draw the GIS button.
  function afterRender() {
    if (!needed() || S.step !== 'home') return;
    if (!S.cfg && !S.cfgTried) loadCfg().then(() => { if (needed() && S.step === 'home' && route.v !== 'legal') render(); });
    if (!native() && googleOn()) mountGis();
  }
  function loadGis() {
    return new Promise((res, rej) => {
      if (window.google && google.accounts && google.accounts.id) return res();
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => window.google ? res() : rej(new Error('gis')); s.onerror = () => rej(new Error('gis')); document.head.appendChild(s);
    });
  }
  async function mountGis() {
    const box = document.getElementById('siGis'); if (!box || S.gisReady) return;
    try {
      await Promise.all([loadGis(), loadCfg()]);
      if (!clientId() || (S.cfg && !S.cfg.failed && S.cfg.google === false)) return;
      if (document.getElementById('siGis') !== box || S.gisReady) return;
      google.accounts.id.initialize({ client_id: clientId(), callback: r => { if (r && r.credential) finishGoogle(r.credential); } });
      box.hidden = false; box.innerHTML = '';
      google.accounts.id.renderButton(box, { theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'pill', width: 300 });
      const b = document.getElementById('siGoogle'); if (b) b.hidden = true;
      S.gisReady = true;
    } catch (e) { /* offline: the custom button stays and reports the error on tap */ }
  }

  async function finishGoogle(idToken) {
    S.busy = true; S.err = '';
    try { await Sync.google(idToken); toast(tt('ac.signedIn', null, 'Signed in')); done(); }
    catch (e) { S.err = errMsg(e); S.busy = false; if (needed()) render(); }
  }

  const val = id => { const e = document.getElementById(id); return e ? e.value : ''; };
  const fail = m => { S.err = m; S.note = ''; const n = document.getElementById('siMsg'); if (n) { n.textContent = m; n.className = 'auth-err si-msg'; } };
  const digits = s => String(s || '').replace(/\D/g, '');
  const stagingNote = j => (typeof TEST_BUILD === 'boolean' && TEST_BUILD === true && j && j.stagingCode) ? ('TEST BUILD — Staging code: ' + j.stagingCode) : '';

  Object.assign(ACT, {
    siGo: b => { const st = b.dataset.step || 'home'; const em = document.getElementById('siEmail'); if (em) S.email = em.value.trim(); S.step = st; S.err = ''; S.note = ''; S.gisReady = false; render(); },
    siGoogle: async b => {
      S.err = '';
      const P = plugin();
      await loadCfg();
      if (S.cfg && !S.cfg.failed && S.cfg.google === false) { fail(tt('sy.google_not_configured', null, 'Google sign-in is not set up yet. Use email for now.')); return; }
      if (!clientId() && !(native() && P && !(S.cfg && S.cfg.failed))) { fail(tt('sy.google_not_configured', null, 'Google sign-in is not set up yet. Use email for now.')); return; }
      if (native()) {
        if (!P) { fail(tt('si.googleUpdate', null, 'Google sign-in needs the latest app version. Use email for now.')); return; }
        b.disabled = true;
        try {
          await loadCfg();
          const r = await P.signIn({ serverClientId: clientId() });
          if (r && r.cancelled) { b.disabled = false; return; }
          if (!r || !r.idToken) throw new Error(tt('si.googleFail', null, 'Google sign-in did not finish. Try again.'));
          await finishGoogle(r.idToken);
        } catch (e) { b.disabled = false; fail((e && e.message) || tt('si.googleFail', null, 'Google sign-in did not finish. Try again.')); }
        return;
      }
      try { await mountGis(); const g = document.querySelector('#siGis div[role=button]'); if (g) g.click(); else fail(tt('si.googleFail', null, 'Google sign-in did not finish. Try again.')); }
      catch (e) { fail(tt('si.googleFail', null, 'Google sign-in did not finish. Try again.')); }
    },
    siUp: async b => {
      const e = val('siEmail').trim(), p = val('siPw'); S.email = e;
      if (!e || !p) return fail(tt('ac.needBoth', null, 'Enter your email and password'));
      if (p.length < 8) return fail(tt('ac.pwShort', null, 'Password must be at least 8 characters'));
      b.disabled = true;
      try { const j = await Sync.signIn('up', e, p); S.err = ''; S.note = stagingNote(j) || (j.mailError ? Sync.msg({ error: j.mailError }) : ''); S.step = 'verify'; render(); }
      catch (x) {
        b.disabled = false;
        if (x.status === 409) { S.step = 'in'; S.err = ''; S.note = tt('si.exists', null, 'An account with that email already exists. Log in instead.'); render(); return; }
        fail(errMsg(x));
      }
    },
    siIn: async b => {
      const e = val('siEmail').trim(), p = val('siPw'); S.email = e;
      if (!e || !p) return fail(tt('ac.needBoth', null, 'Enter your email and password'));
      b.disabled = true;
      try {
        const j = await Sync.signIn('in', e, p);
        if (j.verified === false) { S.err = ''; S.note = ''; S.step = 'verify'; try { const r = await Sync.resend(); S.note = stagingNote(r); } catch (x) {} render(); return; }
        toast(tt('ac.signedIn', null, 'Signed in')); done();
      } catch (x) { b.disabled = false; fail(errMsg(x)); }
    },
    siVerify: async b => {
      const c = digits(val('siCode'));
      if (c.length !== 6) return fail(tt('ac.need6', null, 'Enter the 6-digit code'));
      b.disabled = true;
      try { await Sync.verify(c); toast(tt('ac.verified', null, 'Email verified')); done(); }
      catch (x) { b.disabled = false; fail(errMsg(x)); }
    },
    siResend: async b => { b.disabled = true; try { const r = await Sync.resend(); S.err = ''; const sn = stagingNote(r); if (sn) S.note = sn; const n = document.getElementById('siMsg'); if (n) { n.textContent = sn || tt('ac.newCode', null, 'New code sent'); n.className = 'mut si-msg'; } } catch (x) { fail(x.status === 429 ? tt('ac.wait5', null, 'Wait a minute before asking for another code') : errMsg(x)); } setTimeout(() => { b.disabled = false; }, 60000); },
    siOther: async () => {
      // Leave the unverified sign-up without wiping the phone's data: drop the session and the owner tag so the data is guest data again.
      const tok = Sync.a.token; Sync.invalidate();
      try { if (tok) await Sync.req('POST', '/logout', {}, tok); } catch (e) {}
      try { localStorage.removeItem(AUTH_KEY); localStorage.removeItem(OWNER_KEY); } catch (e) {}
      S.step = 'up'; S.err = ''; S.note = ''; render(); },
    siForgot: async b => {
      const el = document.getElementById('siEmail'); const e = (el ? el.value : S.email).trim(); if (e) S.email = e;
      if (!S.email) return fail(tt('ac.needEmail', null, 'Enter your email'));
      b.disabled = true;
      try { const r = await Sync.forgot(S.email); S.err = ''; S.note = stagingNote(r); S.step = 'reset'; render(); }
      catch (x) { b.disabled = false; fail(x.status === 429 ? tt('ac.wait', null, 'Too many tries. Wait a bit and try again.') : errMsg(x)); }
    },
    siReset: async b => {
      const c = digits(val('siCode')), p = val('siPw');
      if (c.length !== 6) return fail(tt('ac.need6', null, 'Enter the 6-digit code'));
      if (p.length < 8) return fail(tt('ac.pwShort', null, 'Password must be at least 8 characters'));
      b.disabled = true;
      try { await Sync.reset(S.email, c, p); toast(tt('ac.pwChanged', null, 'Password changed')); done(); }
      catch (x) { b.disabled = false; fail(errMsg(x)); }
    }
  });

  return { needed, signedIn, view, afterRender, state: S, required };
})();
