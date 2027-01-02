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
// MYB-78: Lawyer wording, 'Higher reps' only
for (const k of ['o.goal.fatloss','pc.opt.fatloss','g.goal.fatloss','od.goal.fatloss']) for (const f of files) assert(!/lean|schlank|tonique|definido|definito|slank|lean|рельеф|fit\b|ramping|引き締め|탄탄|精瘦|رشيق|लीन|szczupła|burn|fat\b/i.test(R(f).match(new RegExp('"' + k.replace(/\./g, '\\.') + '": "([^"]*)'))[1]), f + ' ' + k + ' must not use lean/fat wording');
assert(/"o\.goal\.fatloss": "Higher reps"/.test(en) && /"od\.goal\.fatloss": "More reps per set with lighter weights\. Builds muscular endurance\."/.test(en), 'Higher reps title and subtitle');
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
// MYB-76: exercise notes from the AI are dropped unless they are a vetted cue for that exercise.
const {normPlan, vettedCue} = await import('../worker/src/ai.js');
const day = exs => normPlan({days: [{name: 'A', rest: false, estMinutes: 40, exercises: exs}]}).days[0].exercises;
const mk = (name, note) => ({name, sets: 3, repMin: 8, repMax: 10, rest: 90, note});
const out = day([mk('Goblet Squat', 'Squat to a depth you can control.'), mk('Front Squat', 'Keep your chest up'), mk('Barbell Bench Press', 'Squat to a depth you can control.'),
  mk('Incline Dumbbell Press', 'A steeper bench shifts more work to the upper chest and shoulders.'), mk('Plank', 'Ribs down, flat back')]);
assert.deepStrictEqual(out.map(e => e.note), ['Squat to a depth you can control.', '', '', 'A steeper bench shifts more work to the upper chest and shoulders.', '']);
assert.strictEqual(vettedCue('Pull-Up', 'A chin-up (palms facing you) works the biceps and chest more than a pull-up.'), '', 'unconfirmed cue stays out');
assert(/note: always ""/.test(R('worker/src/ai.js')), 'prompt must forbid model-written cues');
console.log('vetted cues ok');
// MYB-79: the AI disclaimer shown in the UI is the translated pgai.disclaimer and matches coach.js in English.
{
  const get = f => R(f).match(/^"pgai\.disclaimer": (".*"),$/m);
  const enD = JSON.parse(get('i18n.js')[1]);
  assert.strictEqual(enD, R('coach.js').match(/const AS_DISCLAIMER="(.*)";/)[1].replace(/\\'/g, "'"), 'pgai.disclaimer must match AS_DISCLAIMER');
  assert(!/AS_DISCLAIMER/.test(R('app-views.js')) && !/esc\(AS_DISCLAIMER\)/.test(R('coach.js')), 'UI must use t("pgai.disclaimer")');
  for (const l of ['es','fr','de','pt','it','nl','ru','tr','pl','zh','ja','ko','ar','hi','id']) {
    const m = get(`lang-${l}.js`); assert(m && JSON.parse(m[1]) !== enD, `lang-${l} pgai.disclaimer not translated`);
    assert(JSON.parse(m[1]).length > 40, `lang-${l} pgai.disclaimer too short (old wording?)`);
  }
  console.log('disclaimer i18n ok');
}
