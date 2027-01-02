// MYB-51: evidence-audit wording. No fat-loss label, new strings in all 16 languages, AI prompt bans, shared safety block in step.
import fs from 'fs';
import {fileURLToPath} from 'url';
import path from 'path';
import assert from 'assert';
const R = p => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', p), 'utf8');
const files = ['i18n.js', ...'es fr de pt it nl ru tr pl zh ja ko ar hi id'.split(' ').map(l => `lang-${l}.js`)];
const keys = ['rpe.help', 'cn.fStay', 'o.minutes.start', 'inj.note', 'o.goal.fatloss', 'od.goal.fatloss', 'pc.opt.fatloss', 'g.goal.fatloss'];
for (const f of files) {
  const s = R(f);
  for (const k of keys) assert(s.includes(`"${k}": "`), `${f} missing ${k}`);
}
const en = R('i18n.js');
for (const k of ['o.goal.fatloss', 'od.goal.fatloss', 'pc.opt.fatloss', 'g.goal.fatloss']) assert(!/fat|burn|lose/i.test(en.match(new RegExp('"' + k.replace(/\./g, '\\.') + '": "([^"]*)'))[1]), 'English goal label must not claim fat loss: ' + k);
assert(/"rpe\.help": "RPE 10 = no reps left, RPE 8 = about 2 reps left/.test(en), 'RPE defined');
const block = s => s.slice(s.indexOf('const AS_DISCLAIMER'), s.indexOf('const AS_HEALTH='));
assert.strictEqual(block(R('coach.js')).replace(/\s+/g, ' '), block(R('worker/src/ai-safety.js')).replace(/\s+/g, ' '), 'coach.js and ai-safety.js safety text differ');
const {AS_PROMPT, asUnsafe} = await import('../worker/src/ai-safety.js');
for (const w of ['not enough data', "I don\\'t know", 'deload', 'evidence for it is limited', 'injury prevention', 'spot reduction', 'optimal', 'proven'])
  assert(AS_PROMPT.includes(w) || AS_PROMPT.includes(w.replace("\\'", "'")), 'prompt missing: ' + w);
for (const bad of ['This prevents injury.', 'Burn fat fast', 'the optimal plan', 'a proven method', 'spot reduction works', 'fat loss tip'])
  assert(asUnsafe(bad), 'should be blocked: ' + bad);
assert(!asUnsafe('You hit 3x8 at 100 lb. Nice work.'), 'normal text passes');
console.log('evidence-wording ok');
