// Builds www/ for the Capacitor iOS app from the web app files in the repo root.
// The repo root is the web app itself (no bundler), so only the files the app loads are copied:
// everything referenced by index.html, everything in the service worker's FILES list, the OCR assets,
// the language packs, and photos.js. Run: node scripts/build-ios-www.mjs   (then: npx cap sync ios)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'www');
const names = new Set();

const clean = ref => ref.split('?')[0].split('#')[0].replace(/^\.\//, '');
const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
for (const m of index.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
  const ref = clean(m[1]);
  if (!/^(https?:|data:|mailto:)/.test(ref) && fs.existsSync(path.join(ROOT, ref)) && fs.statSync(path.join(ROOT, ref)).isFile()) names.add(ref);
}
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const list = /const FILES=\[(.*?)\];/s.exec(sw);
if (list) for (const m of list[1].matchAll(/['"]([^'"]+)['"]/g)) { const ref = clean(m[1]); if (ref && fs.existsSync(path.join(ROOT, ref)) && fs.statSync(path.join(ROOT, ref)).isFile()) names.add(ref); }
for (const f of fs.readdirSync(ROOT)) if (/^lang-[a-z]{2}\.js$/.test(f) || f === 'photos.js' || f === 'sw.js') names.add(f);
const ocr = path.join(ROOT, 'ocr');
if (fs.existsSync(ocr)) for (const f of fs.readdirSync(ocr)) if (fs.statSync(path.join(ocr, f)).isFile()) names.add('ocr/' + f);

// The native app must never be the sideloaded Android test build.
const cfg = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8');
if (!cfg.includes('const TEST_BUILD=false;')) { console.error('config.js: TEST_BUILD is not false; refusing to build www/'); process.exit(1); }

fs.rmSync(OUT, { recursive: true, force: true });
for (const name of [...names].sort()) {
  const dest = path.join(OUT, name);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(ROOT, name), dest);
}
console.log(`www/: ${names.size} files`);
