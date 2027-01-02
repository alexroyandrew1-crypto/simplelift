// My Bench Pad is a paid app (subscription with a 7-day free trial).
// Fails if any UI string, in any language, still calls the app free, asks for donations,
// calls a feature a "paid extra", or says no account is needed. Trial wording on the paywall is allowed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const langFiles = ['i18n.js', ...fs.readdirSync(root).filter(f => /^lang-[a-z]+\.js$/.test(f)).sort()];

const BANNED = [
  // English
  /\bfree\b/i, /\bdonat(e|es|ed|ion|ions)\b/i, /paypal/i, /paid extra/i, /no account (is )?needed/i,
  /without an account/i, /account (is )?optional/i, /optional account/i,
  // other languages: free / donation / no account needed
  /gratis/i, /gratuit/i, /kostenlos/i, /kostenfrei/i, /gratuito/i, /gratuita/i, /grátis/i,
  /darmo/i, /bezpłat/i, /ücretsiz/i, /ucretsiz/i, /percuma/i, /c никаких/i,
  /бесплат/i, /пожертв/i, /無料/, /寄付/, /무료/, /기부/, /免费/, /免費/, /捐赠/, /捐款/,
  /मुफ़्त/, /मुफ्त/, /निःशुल्क/, /दान/, /مجان/, /تبرع/,
  /spende/i, /donaci[oó]n/i, /dona[cç][aã]o/i, /donazione/i, /donatie/i, /darowizn/i, /bağış/i, /donasi/i,
  /ohne konto/i, /sin cuenta/i, /sans compte/i, /senza account/i, /zonder account/i, /bez konta/i, /sem conta/i,
  /hesap olmadan/i, /tanpa akun/i, /без аккаунта/i, /アカウントなし/, /계정 없이/, /没有账户/, /بدون حساب/, /अकाउंट के बिना/,
];
// Trial wording stays ("7-day free trial", "Free for 7 days, then ...", "Start 7-day free trial").
const TRIAL = /trial|essai|prueba|teste|prova|proef|deneme|uji coba|пробн|试用|試用|체험|トライアル|تجرب|ट्रायल|free for /i;

let bad = 0, checked = 0;
function scan(file, key, value) {
  checked++;
  if (!value) return;
  const hit = BANNED.find(re => re.test(value));
  if (!hit) return;
  if (TRIAL.test(value) || /^pw\./.test(key) && TRIAL.test(value)) return;
  bad++;
  console.log('FAIL ' + file + ' ' + key + ' = ' + value);
}

for (const f of langFiles) {
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  const re = /^\s*"((?:[^"\\]|\\.)*)":\s*"((?:[^"\\]|\\.)*)"/gm;
  let m, n = 0;
  while ((m = re.exec(src))) { n++; scan(f, m[1], m[2]); }
  if (n < 100) { bad++; console.log('FAIL ' + f + ': only ' + n + ' strings parsed'); }
}

// Paywall and other UI text written straight into app scripts (English fallbacks).
for (const f of fs.readdirSync(root).filter(f => f.endsWith('.js') && !/^lang-/.test(f) && f !== 'i18n.js' && f !== 'legal.js' && !f.startsWith('ocr'))) {
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  src.split('\n').forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line)) return; // comments are not UI
    const code = line.replace(/\/\/.*$/, '');
    for (const lit of code.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      const v = lit[1] ?? lit[2] ?? lit[3];
      if (/\s/.test(v)) scan(f + ':' + (i + 1), '', v);
    }
    if (/DONATE_URL/.test(code)) { bad++; console.log('FAIL ' + f + ':' + (i + 1) + ' still references DONATE_URL'); }
  });
}
for (const f of ['index.html', 'delete.html', 'config.js']) {
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  if (/DONATE_URL|paypal/i.test(src)) { bad++; console.log('FAIL ' + f + ' still references donations'); }
}

// The strings Alex named must be gone or rewritten.
const en = fs.readFileSync(path.join(root, 'i18n.js'), 'utf8');
const val = k => { const m = en.match(new RegExp('"' + k.replace(/\./g, '\\.') + '": "((?:[^"\\\\]|\\\\.)*)"')); return m ? m[1] : undefined; };
for (const k of ['set.free', 'set.donate', 'acc.free', 'acc.paid']) if (val(k)) { bad++; console.log('FAIL ' + k + ' should be empty: ' + val(k)); }
if (!/^No ads\./.test(val('set.about') || '')) { bad++; console.log('FAIL set.about: ' + val('set.about')); }
if (/\b7\b/.test(val('co.guidedHint') || '')) { bad++; console.log('FAIL co.guidedHint still says 7: ' + val('co.guidedHint')); }

console.log((bad ? 'FAILED' : 'OK') + ': checked ' + checked + ' UI strings in ' + langFiles.length + ' language files, ' + bad + ' leftover free/donation/paid-extra messages');
process.exit(bad ? 1 : 0);
