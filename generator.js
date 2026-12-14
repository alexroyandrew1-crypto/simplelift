// ===== AI HOOK =====
// generatePlan(answers) returns a plan object. Today it uses rules/templates.
// To plug in a real AI backend later, replace the body with e.g.
//   const r = await fetch('/api/generate-plan',{method:'POST',body:JSON.stringify(answers)}); return await r.json();
// (the caller already awaits it). Keep the returned shape identical to Store plans.
// answers: {goal, experience, days:2-7 (lifting days), minutes:20..120,
//           equipment:['full'|'barbell'|'dumbbells'|'machines'|'bodyweight',...] (a single legacy string still works),
//           injuries:'free text', focus:['chest',...],
//           v48: split:'full'|'upper'|'ppl'|'bro'|'arnold'|'auto', cardioDays:0-4 (4 = 4+), cardioType, cardioMin,
//                schedule:'week'|'rotate', weekdays:[0..6] (Mon=0, used when schedule is 'week' and it has `days` entries),
//                intensity:'auto'|'strength'|'muscle'|'endurance', alternates:true|false}
// v17: AI first (signed-in + verified accounts, server -> xAI Grok API; see parser.js aiRequest), rule-based fallback on ANY failure.
async function generatePlan(answers,opts){
  const a=answers||{};
  const r=await aiRequest('/ai/plan',{answers:aiAnswers(a)},opts&&opts.signal);
  if(r.ok){const plan=fixCardioDays(aiToPlan(r.j.plan,{avoid:parseInjuries(a.injuries).codes,schedule:a.schedule==='rotate'?'rotate':'week'}),a);if(plan.days.some(d=>d.exercises.length))return plan;lastAI=aiNote(null,'bad')}
  return rulePlan(answers)}
// v50: the wizard asked for N cardio days. If the AI left some of them as rest days, turn evenly spaced rest days into cardio until N is met
// (same rule as worker/src/ai.js fixCardio). Rest days beyond N stay rest; cardio is never turned into rest.
function fixCardioDays(plan,a){
  const rot=a.schedule==='rotate',want=Math.max(0,Math.min(rot?4:7-(+a.days||3),Math.round(+a.cardioDays||0))),days=plan.days;
  const rests=days.map((d,i)=>d.rest?i:-1).filter(i=>i>=0),n=Math.min(want-days.filter(d=>d.cardio).length,rests.length);
  for(let k=0;k<n;k++){const d=days[rests[Math.floor((k+0.5)*rests.length/n)]];
    d.rest=false;d.cardio=true;d.exercises=[];d.name=/rest|recovery|\boff\b/i.test(d.name)?d.name.replace(/rest( day)?|recovery|\boff\b/i,t('g.cardio')):t('g.cardio')}
  days.forEach(d=>{if(!d.cardio)return;if(a.cardioType&&!d.cardioType)d.cardioType=String(a.cardioType);if(+a.cardioMin&&!d.cardioMin)d.cardioMin=Math.min(180,+a.cardioMin)});
  return plan}
// What the server gets (worker/src/ai.js normAnswers re-checks every field).
function aiAnswers(a){
  return{goal:a.goal,experience:a.experience,days:+a.days||3,minutes:+a.minutes||45,equipment:equipKeys(a.equipment),injuries:String(a.injuries||'').slice(0,500),
    focus:a.focus||[],changes:String(a.changes||'').slice(0,500),split:a.split||'auto',cardioDays:+a.cardioDays||0,cardioType:a.cardioType||'',cardioMin:+a.cardioMin||0,
    schedule:a.schedule==='rotate'?'rotate':'week',weekdays:Array.isArray(a.weekdays)?a.weekdays.slice():[],intensity:a.intensity||'auto',alternates:a.alternates===true||a.alternates==='yes'}}

const EQUIP={full:['barbell','dumbbell','machine','cable','bodyweight'],barbell:['barbell','bodyweight'],machines:['machine','cable','bodyweight'],dumbbells:['dumbbell','bodyweight'],bodyweight:['bodyweight']};
const EQUIP_KEYS=['full','barbell','dumbbells','machines','bodyweight'];
const equipKeys=e=>{const l=(Array.isArray(e)?e:[e]).filter(k=>EQUIP_KEYS.includes(k));return l.length?[...new Set(l)]:['full']};
// union of every picked kit; bodyweight is always allowed
const equipOf=e=>[...new Set(equipKeys(e).flatMap(k=>EQUIP[k]))];
const T={
  full:['quads','chest','back','hamstrings','shoulders','back','biceps','triceps','core','glutes','calves'],
  upper:['chest','back','shoulders','back','chest','triceps','biceps','shoulders','triceps','biceps','core'],
  lower:['quads','hamstrings','glutes','quads','calves','core','hamstrings','glutes','core','calves'],
  push:['chest','shoulders','chest','triceps','shoulders','triceps','chest','shoulders','triceps','core'],
  // v48: pull days use rear delts (Face Pull, Rear Delt Fly, Reverse Pec Deck), never overhead press — the library
  // tags those as shoulders, so slot 'rear_delts' means "the pulling shoulder work" (see slotFit).
  pull:['back','back','rear_delts','biceps','back','biceps','core','rear_delts','back','biceps'],
  legs:['quads','hamstrings','glutes','calves','quads','core','hamstrings','glutes','core','calves'],
  recovery:['core','glutes','core','calves'],
  // v48 bro / Arnold splits. Bro shoulders: presses, laterals and rear delts — not rows (the old 'back' slots).
  chest:['chest','chest','chest','triceps','chest','core','chest','triceps','core','chest'],
  back:['back','back','back','biceps','back','core','back','biceps','core','back'],
  shoulders:['shoulders','shoulders','shoulders','rear_delts','shoulders','core','shoulders','core','shoulders','rear_delts'],
  arms:['biceps','triceps','biceps','triceps','biceps','triceps','core','biceps','triceps','core'],
  chestback:['chest','back','chest','back','chest','back','core','chest','back','core'],
  shoulderarms:['shoulders','biceps','triceps','shoulders','biceps','triceps','core','shoulders','biceps','triceps']
};
const SPLITS={
  2:[['Full Body A','full'],['Full Body B','full']],
  3:[['Full Body A','full'],['Full Body B','full'],['Full Body C','full']],
  3.1:[['Push','push'],['Pull','pull'],['Legs','legs']],
  4:[['Upper A','upper'],['Lower A','lower'],['Upper B','upper'],['Lower B','lower']],
  5:[['Upper','upper'],['Lower','lower'],['Push','push'],['Pull','pull'],['Legs','legs']],
  6:[['Push A','push'],['Pull A','pull'],['Legs A','legs'],['Push B','push'],['Pull B','pull'],['Legs B','legs']],
  7:[['Push A','push'],['Pull A','pull'],['Legs A','legs'],['Push B','push'],['Pull B','pull'],['Legs B','legs']]
};
// v48: a picked split repeats its rotation over the lifting days (A, B, ... once it wraps; full body always lettered)
const SPLIT_ROT={full:['full'],upper:['upper','lower'],ppl:['push','pull','legs'],bro:['chest','back','shoulders','legs','arms'],arnold:['chestback','shoulderarms','legs']};
const SPLIT_KEYS=['full','upper','ppl','bro','arnold','auto'];
const TPL_NAME={full:'g.fullbody',upper:'g.upper',lower:'g.lower',push:'g.push',pull:'g.pull',legs:'g.legs',chest:'g.chest',back:'g.back',shoulders:'g.shoulders',arms:'g.arms',chestback:'g.chestback',shoulderarms:'g.shoulderarms'};
function splitDays(split,days,experience){
  const rot=SPLIT_ROT[split];
  if(!rot){const sp=SPLITS[days===3&&experience!=='beginner'?3.1:days];return sp.map(([n,tpl])=>[gName(n),tpl])}
  const wraps=split==='full'||days>rot.length;
  return Array.from({length:days},(_,i)=>{const tpl=rot[i%rot.length];return[t(TPL_NAME[tpl])+(wraps?' '+String.fromCharCode(65+Math.floor(i/rot.length)):''),tpl]})}
// W=workout, R=rest, A=active recovery (light core/mobility day), C=cardio (v48)
const WEEK={2:'WRRWRRR',3:'WRWRWRR',4:'WWRWWRR',5:'WWWRWWR',6:'WWWWWWR',7:'WWWAWWW'};
// v48: a 7-day pattern of W/C/R for the week. Lifting days go on `weekdays` (when it has exactly `days` entries) or the
// default pattern; cardio goes on the free days, spread out. 'A' (active recovery) only for the old auto 7-day plan.
function weekLayout(days,cardio,weekdays,auto){
  const pat=[...WEEK[days]].map(c=>c==='A'&&!auto?'W':c);
  const wd=Array.isArray(weekdays)?[...new Set(weekdays.map(Number).filter(i=>i>=0&&i<7))]:[];
  if(wd.length===days)for(let i=0;i<7;i++)pat[i]=wd.includes(i)?'W':'R';
  const free=pat.map((c,i)=>c==='R'?i:-1).filter(i=>i>=0),n=Math.min(cardio,free.length);
  for(let k=0;k<n;k++)pat[free[Math.floor((k+0.5)*free.length/n)]]='C';
  return pat}
// rotation: lifting days with cardio spread between them, then one rest day (if the cycle is under 8 days)
function rotateLayout(days,cardio){
  const pat=Array(days).fill('W');
  for(let k=0;k<cardio;k++)pat.splice(Math.round((k+1)*days/(cardio+1))+k,0,'C');
  pat.push('R');return pat}
const WD=i=>I18N.weekday(i); // Mon..Sun in the UI language
// split names are translated when the plan is built (stored plans keep the language they were made in)
const gName=s=>s.replace(/^(Full Body|Upper|Lower|Push|Pull|Legs)/,m=>t('g.'+m.replace(' ','').toLowerCase()));
// exercises per session length; sets multiplier
const SIZE={20:[3,2],30:[4,3],45:[5,3],60:[6,3],75:[7,3],90:[8,4],105:[9,4],120:[10,4]};
// v48 rep style: overrides the goal's rep scheme (endurance = the high-rep, short-rest "lean" scheme)
const STYLE={strength:'strength',muscle:'muscle',endurance:'fatloss'};
// v48: a day's movement pattern. Rear delts are pull even though the library lists them under shoulders
// (that's why Pull A used to get Barbell Overhead Press — 'shoulders' prefers compounds). Core is 'other' and is allowed on any day.
const REAR_DELT=/rear delt|face pull|reverse pec deck|reverse fly/i;
function exMove(x){
  const name=typeof x==='string'?x:(x&&x.name)||'';
  const mus=(x&&x.muscle)||((typeof libFind==='function'&&(libFind(name)||(typeof libFuzzy==='function'&&libFuzzy(name))))||{}).muscle;
  if(REAR_DELT.test(name))return 'pull';
  if(mus==='chest'||mus==='triceps'||mus==='shoulders')return 'push';
  if(mus==='back'||mus==='biceps')return 'pull';
  if(mus==='quads'||mus==='hamstrings'||mus==='glutes'||mus==='calves')return 'legs';
  return 'other'}
// Templates that are one pattern only. Mixed days (full, upper, chestback, shoulderarms, arms, recovery, shoulders) are not filtered this way;
// 'shoulders' still uses rear_delts slots so it can pick Face Pull, but never rows.
const TPL_MOVE={push:'push',pull:'pull',legs:'legs',chest:'push',back:'pull',lower:'legs'};
const slotMuscle=m=>m==='rear_delts'?'shoulders':m;
function slotFit(tpl,m,x){
  if(x.muscle!==slotMuscle(m))return false;
  if(m==='rear_delts'&&exMove(x)!=='pull')return false;
  const want=TPL_MOVE[tpl],got=exMove(x);
  return !want||got==='other'||got===want}
function rulePlan(a){
  a=a||{};
  const days=Math.min(7,Math.max(2,+a.days||3));
  const split=SPLIT_KEYS.includes(a.split)?a.split:'auto',auto=split==='auto';
  const rotate=a.schedule==='rotate';
  const cardio=Math.max(0,Math.min(rotate?4:7-days,Math.round(+a.cardioDays||0)));
  const plan=splitDays(split,days,a.experience);
  const eq=equipOf(a.equipment);
  const st=STYLE[a.intensity]||a.goal;
  const alts=a.alternates===true||a.alternates==='yes';
  const inj=parseInjuries(a.injuries);const av=inj.codes;
  const mins=+a.minutes||45;const[count,baseSets]=SIZE[mins]||SIZE[45];
  const ok=LIBRARY.filter(x=>eq.includes(x.equip)&&!av.some(c=>x.avoid.includes(c)));
  const scheme=(c)=>{
    let r;if(st==='strength')r=c?[4,4,6,180]:[3,8,10,90];
    else if(st==='muscle')r=c?[3,6,10,120]:[3,10,15,60];
    else if(st==='fatloss')r=c?[3,10,12,75]:[3,12,15,45];
    else r=c?[3,8,12,90]:[3,10,15,60];
    r[0]=Math.max(2,r[0]+(baseSets-3));if(mins<=30)r[3]=Math.min(r[3],60);return r};
  const mk=(x,i)=>{let[s,lo,hi,r]=scheme(x.compound);
    // Per-exercise library default; strength never shortens it, fat-loss/endurance never lengthens it, short sessions cap at 60s.
    const bank=restFor(x.name);r=st==='strength'?Math.max(r,bank):st==='fatloss'?Math.min(r,bank):bank;if(mins<=30)r=Math.min(r,60);
    if(a.experience==='beginner')s=Math.max(2,s-1);if(a.experience==='advanced'&&x.compound)s++;
    if(x.equip==='bodyweight'&&x.muscle!=='core'){lo=Math.max(lo,8);hi=Math.max(hi,15)}
    if(x.name==='Plank'){lo=30;hi=60}
    return{id:Store.uid(),name:x.name,sets:s,repMin:lo,repMax:hi,weight:'',rest:r,note:x.name==='Plank'?t('g.plank'):''}};
  const layout=rotate?rotateLayout(days,cardio):weekLayout(days,cardio,a.weekdays,auto);
  const cardioMin=Math.max(0,Math.min(180,+a.cardioMin||0));
  const out=[];let wi=0,ci=0;const variant={},altUsed=new Set();
  layout.forEach((ch,di)=>{
    const pre=rotate?'':WD(di)+' · ';
    if(ch==='R'){out.push({id:Store.uid(),name:pre+t('g.rest'),rest:true,exercises:[]});return}
    if(ch==='C'){ci++;const d={id:Store.uid(),name:pre+t('g.cardio')+(rotate&&cardio>1?' '+ci:''),rest:false,cardio:true,exercises:[]};
      if(a.cardioType)d.cardioType=String(a.cardioType);if(cardioMin)d.cardioMin=cardioMin;out.push(d);return}
    let name,tpl;if(ch==='A'){name=t('g.recovery');tpl='recovery'}else{[name,tpl]=plan[wi++]}
    let slots=T[tpl].slice();
    const n=ch==='A'?Math.min(4,count):count;
    if(ch!=='A'){const focus=(a.focus||[]).filter(f=>slots.includes(f)||tpl==='full');slots=[...slots.slice(0,2),...focus,...slots.slice(2)]}
    slots=slots.slice(0,n);
    const used=new Set();const ex=[];
    slots.forEach((m,i)=>{
      const cands=ok.filter(x=>slotFit(tpl,m,x)&&!used.has(x.name)&&(ch!=='A'||x.equip==='bodyweight'||x.equip==='cable')).sort((p,q)=>(q.compound-p.compound)*(i<3?1:-1));
      if(!cands.length)return;
      const v=variant[tpl+m+i]=(variant[tpl+m+i]??-1)+1;
      const pick=cands[(v*2)%cands.length]||cands[0];used.add(pick.name);const e=mk(pick,i);
      // v48 alternates: one swap for the same muscle with the same kit, saved as "A or B" (alts.js shows it as a chip)
      if(alts&&pick.name!=='Plank'){const alt=cands.find(x=>x!==pick&&!altUsed.has(x.name)&&x.compound===pick.compound)||cands.find(x=>x!==pick);
        if(alt){altUsed.add(alt.name);e.name=pick.name+' or '+alt.name}}
      ex.push(e);
    });
    // fallback: if filters left the day thin, fill with any allowed exercise for this day's muscles
    for(const x of ok){if(ex.length>=n)break;if(!used.has(x.name)&&T[tpl].some(m=>slotFit(tpl,m,x))){used.add(x.name);ex.push(mk(x))}}
    if(ch==='A')ex.forEach(e=>{e.sets=2;e.rest=45;e.note=(e.note?e.note+' · ':'')+t('g.easy')});
    // short sessions: pair accessories as supersets
    if(mins<=30&&ch!=='A')for(let i=ex.length%2?1:0;i+1<ex.length;i+=2){ex[i].note=(ex[i].note?ex[i].note+' · ':'')+t('g.superset');ex[i].rest=0}
    out.push({id:Store.uid(),name:pre+name,rest:false,exercises:ex});
  });
  const gl=t('g.goal.'+({strength:1,muscle:1,general:1,fatloss:1}[a.goal]?a.goal:'general'));
  const notes=[t('g.notes',{days,mins})];
  if(cardio)notes.push(t('g.cardioNote',{n:cardio}));
  if(a.injuries&&a.injuries.trim())notes.push(t(inj.words.length?'g.inj':'g.injNone',{x:a.injuries.trim(),list:inj.words.join(', ')}));
  return{id:Store.uid(),name:t('g.name',{gl,days}),created:Date.now(),next:0,schedule:rotate?'rotate':'week',notes:notes.join('\n'),avoid:inj.codes,days:out};
}
