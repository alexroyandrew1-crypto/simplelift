// v52: AI post-workout review ("Coach notes").
// After a workout is saved, a summary screen shows short coach notes: one compliment, what stood out, and 1-2 suggestions.
// Weight suggestions and duplicate-name merges come from deterministic checks on this device; the AI only writes the
// wording and picks among those candidates. Nothing changes unless the user taps Apply or Merge, and both can be undone.
// Merges are kept as a versioned alias map (db.exerciseOps); history keeps its original names and lookups resolve them.
'use strict';

const CN_OPEN=new Set(); // expanded Coach notes lines on Progress (not saved)
const cnLc=n=>String(n||'').trim().replace(/\s+/g,' ').toLowerCase();
const cnR2=v=>Math.round((+v||0)*100)/100;
const cnNow=()=>Date.now();

// SAFETY-BEGIN
const AS_DISCLAIMER="AI suggestions are estimates and can be wrong. They are not medical advice. Adjust or skip anything that doesn't feel right, and stop if you feel pain.";
const AS_REFERRALS={
 en:'You mentioned pain, an injury, a medical condition, pregnancy or medication. Please see a doctor or physiotherapist before following a workout plan or increasing your training.',
 es:'Has mencionado dolor, una lesión, una condición médica, un embarazo o medicación. Consulta a un médico o fisioterapeuta antes de seguir un plan de entrenamiento o aumentar tu entrenamiento.',
 fr:'Vous avez mentionné une douleur, une blessure, un problème médical, une grossesse ou un médicament. Consultez un médecin ou un physiothérapeute avant de suivre un programme ou d’augmenter votre entraînement.',
 de:'Du hast Schmerzen, eine Verletzung, eine Erkrankung, eine Schwangerschaft oder Medikamente erwähnt. Bitte wende dich an eine ärztliche oder physiotherapeutische Praxis, bevor du einem Trainingsplan folgst oder dein Training steigerst.',
 pt:'Você mencionou dor, lesão, condição médica, gravidez ou medicação. Consulte um médico ou fisioterapeuta antes de seguir um plano de treino ou aumentar seu treino.',
 it:'Hai menzionato dolore, un infortunio, una condizione medica, una gravidanza o farmaci. Consulta un medico o un fisioterapista prima di seguire un piano o aumentare l’allenamento.',
 nl:'Je hebt pijn, een blessure, een medische aandoening, zwangerschap of medicatie genoemd. Ga naar een arts of fysiotherapeut voordat je een trainingsschema volgt of je training opvoert.',
 ru:'Вы упомянули боль, травму, заболевание, беременность или лекарства. Обратитесь к врачу или физиотерапевту, прежде чем следовать плану тренировок или увеличивать нагрузку.',
 tr:'Ağrı, yaralanma, tıbbi bir durum, hamilelik veya ilaçtan bahsettiniz. Bir antrenman planına başlamadan veya antrenmanınızı artırmadan önce bir doktora veya fizyoterapiste danışın.',
 pl:'Wspomniano o bólu, kontuzji, chorobie, ciąży lub lekach. Przed rozpoczęciem planu treningowego lub zwiększeniem obciążeń skonsultuj się z lekarzem lub fizjoterapeutą.',
 zh:'你提到了疼痛、受伤、疾病、怀孕或用药。在开始训练计划或增加训练量之前，请咨询医生或物理治疗师。',
 ja:'痛み、けが、持病、妊娠、または服薬について記載がありました。トレーニングプランを始めたり負荷を増やしたりする前に、医師または理学療法士に相談してください。',
 ko:'통증, 부상, 질환, 임신 또는 약물 복용을 언급하셨습니다. 운동 계획을 시작하거나 운동량을 늘리기 전에 의사나 물리치료사와 상담하세요.',
 ar:'ذكرت ألمًا أو إصابة أو حالة طبية أو حملًا أو أدوية. يُرجى استشارة طبيب أو أخصائي علاج طبيعي قبل اتباع خطة تدريب أو زيادة تدريبك.',
 hi:'आपने दर्द, चोट, चिकित्सा स्थिति, गर्भावस्था या दवा का उल्लेख किया है। व्यायाम योजना शुरू करने या प्रशिक्षण बढ़ाने से पहले डॉक्टर या फिजियोथेरेपिस्ट से सलाह लें।',
 id:'Anda menyebutkan nyeri, cedera, kondisi medis, kehamilan, atau obat. Temui dokter atau fisioterapis sebelum mengikuti rencana latihan atau meningkatkan latihan.'
};
const AS_REFERRAL=AS_REFERRALS.en;
const asReferral=lang=>AS_REFERRALS[lang]||AS_REFERRAL;
const AS_PROMPT='SAFETY RULES (override all other coaching instructions): Give only general fitness guidance. '
 +'Weight increases must be gradual: at most +5 lb / +2.5 kg for upper-body lifts and +10 lb / +5 kg for lower-body lifts, or 5% of the current weight, whichever is smaller. '
 +'Never promise, guarantee or predict specific results. '
 +'If the user mentions pain, an injury, a medical condition, pregnancy or medication in their notes or chat, do not give any plan, progression, weight increase or training suggestion; only tell them to see a doctor or physiotherapist. '
 +'Never give diet, nutrition, calorie or supplement advice, and never give medical treatment advice. '
 +'Answer only from the user\'s logged data and this short list of general facts: heavier loads suit strength and moderate loads suit muscle size; training a muscle about twice a week is at least as good as once; more weekly hard sets tend to build more muscle up to a point; longer rests of about 2-3 minutes suit heavy compound lifts; a warm-up tends to improve performance; a deload (an easier week) is commonly used, but the evidence for it is limited. '
 +'If the data and that list do not answer the question, say "not enough data" or "I don\'t know" instead of guessing. '
 +'Never claim or imply injury prevention, fat loss, burning fat, spot reduction, guaranteed results, an "optimal" plan, or that anything is "proven". ';

const AS_HEALTH=new RegExp([
 '\\b(?:pains?|painful(?:ly)?|hurt(?:s|ing)?|injur(?:y|ies|ed|ing)|ach(?:e|es|ed|ing|y)|sprains?|sprained|strained|swollen|swelling|numb(?:ness)?|tingling|dizz(?:y|iness)|faint(?:ed|ing)?|dislocat\\w*|fractur\\w*|tendin\\w*|tendonit\\w*)\\b',
 '\\b(?:pregnan\\w*|prenatal|postpartum|post-partum|trimester|expecting a baby|breastfeeding)\\b',
 '\\b(?:medication\\w*|medicines?(?! balls?\\b)|meds|prescri(?:ption|ptions|bed)|drugs?|pills?|insulin|steroids?|antidepressants?|beta[- ]blockers?|blood thinners?|inhalers?|ibuprofen|advil|tylenol|acetaminophen|aspirin|ozempic|wegovy|metformin|adderall|chemotherapy)\\b',
 '\\b(?:medical|diagnos\\w*|diseases?|disorders?|syndrome|illness\\w*|ill|sick|surger(?:y|ies)|post-op|doctor|physician|physio\\w*|rehab\\w*|disabilit\\w*|disabled)\\b',
 '\\b(?:arthritis|osteo\\w*|rheumat\\w*|asthma\\w*|diabet\\w*|hypertension|high blood pressure|low blood pressure|heart (?:condition|problem\\w*|issues?|attack|failure)|cardiac|arrhythmia|stroke|cancer|epilep\\w*|seizures?|migraines?|concussions?|hernia\\w*|scoliosis|sciatica|fibromyalgia|slipped disc|herniated|copd|anemi\\w*|thyroid|depression|anxiety|adhd|pcos|ms diagnosis)\\b',
 '\\b(?:torn|tore|tear|pull(?:ed)?) (?:a |my |the )?(?:muscle|hamstring|ligament|tendon|acl|mcl|meniscus|rotator cuff|groin|calf)\\b',
 '\\b(?:torn|broken|damaged) (?:bone|wrist|arm|leg|ankle|shoulder|back|rib|acl)\\b',
 '\\b(?:acl|mcl|meniscus|rotator cuff|muscle strain|bad (?:knees?|back|shoulder\\w*|hips?|neck|wrist\\w*))\\b',
 '\\b(?:dolor\\w*|duele|duelen|lesi[oó]n\\w*|lesionad\\w*|embaraz\\w*|medica(?:ci[oó]n|mentos?)|medicamento\\w*|enfermedad\\w*|diabet\\w*)\\b',
 '\\b(?:douleur\\w*|blessure\\w*|bless[ée]\\w*|enceinte|grossesse|m[eé]dicament\\w*|maladie\\w*|mal au|mal à)\\b',
 '\\b(?:schmerz\\w*|verletzung\\w*|verletzt|schwanger\\w*|medikament\\w*|krankheit|arthrose)\\b',
 '\\b(?:dor|dores|les[aã]o|les[oõ]es|gr[aá]vida|gravidez|rem[eé]dio\\w*|doen[cç]a\\w*|dolore|dolori|infortun\\w*|incinta|gravidanza|farmac[ohi]\\w*|malattia\\w*)\\b',
 '\\b(?:pijn|blessure\\w*|zwanger\\w*|medicatie)\\b'
].join('|'),'iu');
const AS_HEALTH_OTHER=/(?:боль|болит|травм|беремен|лекарств|заболев|ауру|ağrı|ağrı|yaralanma|hamile|ilaç|ból|boles|kontuzj|ciąż|leków|lekarstw|疼痛|疼|受伤|损伤|怀孕|怀胎|药物|服药|疾病|痛み|痛い|怪我|けが|妊娠|服薬|薬を|持病|통증|아프|부상|임신|약물|복용|ألم|إصابة|حمل|دواء|أدوية|दर्द|चोट|गर्भ|दवा|nyeri|cedera|hamil|obat)/iu;
function asStrings(v,out=[],depth=0){
 if(depth>12||v==null)return out;
 if(typeof v==='string'){out.push(v);return out;}
 if(Array.isArray(v)){for(const x of v)asStrings(x,out,depth+1);return out;}
 if(typeof v==='object'){for(const x of Object.values(v))asStrings(x,out,depth+1);}
 return out;
}
function asHealth(v){
 return asStrings(v).some(raw=>{
  let s=raw.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'");
  // Clear standalone denials are not a reported health concern.
  s=s.replace(/\b(?:no pain|pain[- ]free|no injuries|no injury|not injured|not pregnant|no medications?|no medicine)\b(?=\s*(?:$|[.,;!]|and\b|or\b))/giu,' ');
  return AS_HEALTH.test(s)||AS_HEALTH_OTHER.test(s);
 });
}
function asChatHealth(messages){
 return Array.isArray(messages)&&messages.some(m=>m&&m.role==='user'&&typeof m.content==='string'&&asHealth(m.content));
}
function asLower(name){
 const s=String(name||'').toLowerCase();
 if(/thruster|overhead/.test(s))return false;
 return /\b(?:squats?|deadlifts?|rdl|lunges?|leg[ -]?press(?:es)?|leg[ -]?extensions?|leg[ -]?curls?|hamstrings?|glutes?|hip[ -]?thrusts?|hip[ -]?(?:abduction|adduction)|calf|calves|step[ -]?ups?|pull[ -]?throughs?|good mornings?|nordic)\b/i.test(s);
}
function asMaxIncrease(name,from,units){
 const u=units==='kg'?'kg':'lb';
 const abs=asLower(name)?(u==='kg'?5:10):(u==='kg'?2.5:5);
 return Math.min(abs,(+from||0)*0.05);
}
function asCapWeight(name,from,to,units){
 from=+from||0;to=+to||0;
 if(!(from>0)||!(to>from))return from;
 const max=asMaxIncrease(name,from,units);
 if(to-from<=max+1e-8)return to;
 let inc=Math.floor((max+1e-9)*4)/4;
 if(!(inc>0))inc=Math.floor((max+1e-9)*100)/100;
 let target=Math.floor((from+inc+1e-8)*100)/100;
 if(target-from>max+1e-8)target=Math.round((target-0.01)*100)/100;
 return target>from?target:from;
}
const AS_UNSAFE=new RegExp([
 '\\b(?:guarantee\\w*|promis(?:e|es|ed|ing)|definitely will|certainly will|will definitely|will certainly|ensures? (?:you|results)|no doubt you)\\b',
 "\\byou(?:'ll| will) (?:gain|lose|build|become|get stronger|reach|achieve|double|see results|be able to)",
 '\\b(?:diet\\w*|calori\\w*|kcal|nutrition\\w*|protein|carbs?|carbohydrates?|macros?|meals?|fasting|keto|eat(?:ing)?|foods?|supplements?|creatine|vitamins?)\\b',
 '\\b(?:treat(?:ment|ments|ing)?|cure[sd]?|diagnos\\w*|ice (?:it|the|your)|icing|heat pack\\w*|ibuprofen|aspirin|painkillers?|medication\\w*|medicines?(?! balls?\\b)|antibiotics?|anti-inflammator\\w*|rehab\\w*|steroids?)\\b',
 '\\b(?:injury prevention|prevent(?:s|ing)? injur\\w*|fat[- ]?loss|burn(?:s|ing)? (?:body )?fat|spot reduction|optimal|proven)\\b',
 '\\b(?:garantiz\\w*|garanti\\w*|dieta|régime|ernährung|kalor\\w*)\\b'
].join('|'),'iu');
function asUnsafe(v){return asStrings(v).some(s=>AS_UNSAFE.test(s.normalize('NFKC').replace(/[’‘]/g,"'")));}
function asUnsafeProgress(text,requireLower=true){
 const s=String(text||'');
 const re=/(?:\+|\b(?:add|increase|raise|bump|go up|jump)\b(?:[^.!?\d]{0,35}))(\d+(?:\.\d+)?)\s*(lbs?\b|pounds?\b|kgs?\b|kilos?\b|%|percent\b)/gi;
 let m;
 while((m=re.exec(s))){
  const n=+m[1],u=m[2].toLowerCase();
  if(u==='%'||u==='percent'){if(n>5)return true;continue;}
  const lower=requireLower&&asLower(s);
  const kg=u.startsWith('k');
  const cap=lower?(kg?5:10):(kg?2.5:5);
  if(n>cap)return true;
 }
 return false;
}
// SAFETY-END

/* ---------- versioned lists (synced; the Worker unions them by id, higher version wins) ---------- */
function cnOps(){const d=db();if(!Array.isArray(d.exerciseOps))d.exerciseOps=[];return d.exerciseOps}
function cnNotes(){const d=db();if(!Array.isArray(d.coachNotes))d.coachNotes=[];return d.coachNotes}
function cnNote(id){return (Array.isArray(db().coachNotes)?db().coachNotes:[]).find(n=>n&&n.id===id)||null}
function cnPutNote(n){const list=cnNotes(),i=list.findIndex(x=>x&&x.id===n.id);n.v=(+n.v||0)+1;n.at=cnNow();if(i<0)list.push(n);else list[i]=n;Store.save();return n}
function cnEnabled(){return db().settings.coachNotes!==false}

/* ---------- alias map ---------- */
let cnAliasCache=null,cnAliasSrc=null,cnAliasStamp=null;
function cnAliasMap(){
  const ops=Array.isArray(db().exerciseOps)?db().exerciseOps:null;
  if(cnAliasCache&&cnAliasSrc===ops&&cnAliasStamp===db())return cnAliasCache;
  const m=new Map();
  (ops||[]).forEach(o=>{if(o&&o.kind==='merge'&&!o.undone&&o.from&&o.to)m.set(cnLc(o.from),String(o.to).trim())});
  cnAliasCache=m;cnAliasSrc=ops;cnAliasStamp=db();return m}
// The name an exercise is grouped under. Unmerged names come back unchanged.
function cnCanon(name){const s=String(name||'').trim();const m=cnAliasMap();if(!m.size)return s;
  let cur=s;const seen=new Set([cnLc(cur)]);
  for(let i=0;i<6;i++){const nx=m.get(cnLc(cur));if(!nx||seen.has(cnLc(nx)))break;cur=nx;seen.add(cnLc(cur))}
  return cur}
function cnCanonKey(name){return cnLc(cnCanon(name))}
function cnSame(a,b){return cnLc(cnCanon(a))===cnLc(cnCanon(b))}

/* ---------- health and content safety ---------- */
const CN_SAFETY_WINDOW=14*864e5;
function cnCollectNotes(o,out=[],depth=0){
 if(!o||typeof o!=='object'||depth>6)return out;
 if(Array.isArray(o)){o.forEach(x=>cnCollectNotes(x,out,depth+1));return out;}
 for(const k of Object.keys(o)){
  const v=o[k];
  if(['note','notes','comment','comments','memo'].includes(k)){if(typeof v==='string'&&v.trim())out.push(v);}
  else if(['exercises','sets','days'].includes(k))cnCollectNotes(v,out,depth+1);
 }
 return out;
}
function cnRememberChat(body){
 try{
  if(!body)return;
  let hit=asChatHealth(body.messages);
  if(Array.isArray(body.notes)&&asHealth(body.notes))hit=true;
  if(hit&&typeof Store!=='undefined'&&Store.db){Store.db.aiSafetyAt=Date.now();Store.save();}
 }catch(e){}
}
function cnChatHealth(){
 const chats=[];
 if(typeof planChat!=='undefined'&&planChat&&(typeof pcOwner!=='function'||planChat.owner===pcOwner()))chats.push(planChat.messages||[]);
 if(typeof pgAi!=='undefined'&&pgAi&&(typeof pcOwner!=='function'||pgAi.owner===pcOwner()))chats.push(pgAi.messages||[]);
 return chats.some(asChatHealth);
}
function cnHealth(w){
 if(!w)return false;
 const d=db(),n=cnNote(w.id),snap=n&&n.snap||w._cnSnap,cutoff=(+w.date?Math.min(+w.date,Date.now()):Date.now())-CN_SAFETY_WINDOW;
 if(n&&n.safety)return true;
 if(+d.aiSafetyAt>=cutoff)return true;
 if(cnChatHealth())return true;
 const notes=cnCollectNotes(w);
 if(snap){cnCollectNotes(snap);if(snap.healthConcern===true)return true;}
 for(const h of d.history||[]){
  if(h&&h.id!==w.id&&+h.date>=cutoff){
   cnCollectNotes(h,notes);
   const hn=cnNote(h.id);if(hn&&hn.snap&&hn.snap.healthConcern===true)return true;
  }
 }
 const p=Store.plan(w.planId||d.activePlanId);if(p)cnCollectNotes(p,notes);
 if(d.active)cnCollectNotes(d.active,notes);
 notes.push(w.dayName||'');
 return asHealth(notes);
}
const cnDisclaimer=()=>'<p class="cn-disclaimer">'+esc(t("pgai.disclaimer"))+'</p>';
const cnSafeText=x=>typeof x==='string'&&!!x&&!asUnsafe(x)&&!asHealth(x);
const cnSafeTip=x=>cnSafeText(x)&&!asUnsafeProgress(x)&&!/(?:\b(?:add|increase|raise|bump|double)\b.{0,30}\b(?:weight|weights|load|loads|lbs?|kgs?|pounds?)\b)|(?:\b\d+(?:\.\d+)?\s*(?:lbs?|kgs?|pounds?)\b)/i.test(x);
function cnSafetyReview(){return{compliment:t('cn.cDone'),highlights:[],suggestions:[{type:'tip',text:asReferral(typeof I18N==='object'?I18N.lang():'en')}],merges:[],safety:true};}

/* ---------- snapshot of the finished workout (taken before unfinished sets are dropped) ---------- */
function cnSnapshot(a){
  const pl=Store.plan(a.planId),day=pl&&pl.days?pl.days[a.dayIndex]:null;
  const healthConcern=asHealth(cnCollectNotes(a))||asHealth(pl?cnCollectNotes(pl):[]);
  return {...(healthConcern?{healthConcern:true}:{}),planId:a.planId||'',dayId:day&&day.id||'',dayIndex:a.dayIndex,units:U(),exercises:(a.exercises||[]).map(e=>{
    const pe=day&&Array.isArray(day.exercises)?day.exercises.find(x=>(e.id&&x.id===e.id)||cnLc(x.name)===cnLc(e.name)):null;
    const sets=(e.sets||[]).map(s=>({w:+s.w||0,r:+s.r||0,done:!!s.done}));
    return {id:e.id||'',planExId:pe&&pe.id||'',name:e.alt||e.name,base:e.alt?e.name:'',alt:!!e.alt,type:e.type||'',
      sets:Math.max(sets.length,pe?+pe.sets||0:0),repMin:pe?+pe.repMin||+e.repMin||0:+e.repMin||0,repMax:pe?+pe.repMax||+e.repMax||0:+e.repMax||0,
      logged:sets};
  })};
}

/* ---------- helpers over history ---------- */
const cnCardio=w=>typeof pgIsCardio==='function'?pgIsCardio(w):!!(w&&w.cardio);
function cnHist(){return db().history.filter(w=>w&&!cnCardio(w)).slice().sort((a,b)=>(a.date||0)-(b.date||0))}
function cnToU(w,from,to){return typeof toUnit==='function'?toUnit(w,from||to,to):+w||0}
// Working sets of one exercise in one past workout, in units u. Uses the saved snapshot when there is one (it knows missed sets).
function cnPerf(w,name,u){
  const note=cnNote(w.id),snap=note&&note.snap;
  if(snap&&Array.isArray(snap.exercises)){
    const e=snap.exercises.find(x=>cnSame(x.name,name));if(!e)return null;
    const done=e.logged.filter(s=>s.done);
    return {sets:done.map(s=>({w:cnR2(cnToU(s.w,snap.units,u)),r:s.r})),missed:e.logged.filter(s=>!s.done).length+Math.max(0,(e.sets||0)-e.logged.length),planned:e.sets,alt:e.alt};
  }
  const ex=(w.exercises||[]).filter(x=>cnSame(x.name,name));if(!ex.length)return null;
  const sets=[];ex.forEach(x=>(x.sets||[]).forEach(s=>sets.push({w:cnR2(cnToU(s.w,w.units||u,u)),r:+s.r||0})));
  return {sets,missed:0,planned:sets.length,alt:ex.some(x=>!!x.base)};
}
function cnPlanDay(snap){const p=snap&&Store.plan(snap.planId);if(!p||!Array.isArray(p.days))return null;
  return (snap.dayId&&p.days.find(d=>d&&d.id===snap.dayId))||p.days[snap.dayIndex]||null}
function cnPlanEx(snap,se){const d=cnPlanDay(snap);if(!d||!Array.isArray(d.exercises))return null;
  return d.exercises.find(x=>(se.planExId&&x.id===se.planExId)||(se.id&&x.id===se.id))||d.exercises.find(x=>cnSame(x.name,se.base||se.name))||null}

/* ---------- deterministic weight suggestion ---------- */
function cnStep(name,u){
  const L=typeof libFind==='function'?(libFind(cnCanon(name))||libFind(name)):null;
  const n=cnLc(name);
  if(L&&L.equip==='bodyweight')return 0;
  if(L&&(L.equip==='dumbbell'||L.equip==='kettlebell'))return u==='kg'?2:5;
  if(L&&L.equip==='barbell')return L.lower?(u==='kg'?5:10):(u==='kg'?2.5:5);
  if(!L&&/dumbbell|\bdb\b/.test(n))return u==='kg'?2:5;
  if(!L&&/squat|deadlift|leg press/.test(n)&&!/curl|raise/.test(n))return u==='kg'?5:10;
  return u==='kg'?2.5:5;
}
function cnFmtW(v){return String(Math.round((+v||0)*100)/100)}
const CN_MIN_STEP={lb:2.5,kg:1.25}; // smallest plate jump; a smaller capped step cannot be loaded
function cnWeightCandidates(w,stay){
  const note=cnNote(w.id),snap=note&&note.snap;if(!snap||cnHealth(w))return [];
  const u=snap.units||w.units||U(),out=[],hist=cnHist().filter(x=>(x.date||0)<=(w.date||0));
  for(const se of snap.exercises){
    if(se.alt||se.type==='time'||se.type==='cardio')continue;
    const done=se.logged.filter(s=>s.done);if(!done.length)continue;
    const name=cnCanon(se.name),repMax=+se.repMax||0;if(!repMax)continue;
    const sessions=[];
    for(const h of hist){if(h.planId&&snap.planId&&h.planId!==snap.planId)continue;if(cnLc(h.dayName)!==cnLc(w.dayName))continue;
      const p=cnPerf(h,name,u);if(p&&!p.alt)sessions.push({h,p})}
    if(!sessions.length||sessions[sessions.length-1].h.id!==w.id)continue;
    const wt=done[0].w;if(!(wt>0))continue;
    const ok=p=>p.sets.length>0&&p.missed===0&&p.sets.length>=(se.sets||0)&&p.sets.every(s=>Math.abs(s.w-wt)<0.01)&&p.sets.every(s=>s.r>=repMax);
    let run=0;for(let i=sessions.length-1;i>=0;i--){if(ok(sessions[i].p))run++;else break}
    if(run<2)continue;
    const pe=cnPlanEx(snap,se);if(!pe)continue;
    const planW=pe.weight===''||pe.weight==null?null:cnR2(cnToU(pe.weight,U(),u));
    if(planW!=null&&Math.abs(planW-wt)>0.01)continue; // the plan was already changed
    const step=cnStep(name,u);if(!step)continue;
    const from=planW!=null?planW:wt,to=asCapWeight(pe.name,from,cnR2(from+step),u);if(to-from<CN_MIN_STEP[u==='kg'?'kg':'lb']-1e-8){if(stay)stay.push(pe.name);continue}
    if(cnDismissed(name,from))continue;
    out.push({id:'wt:'+(pe.id||cnLc(pe.name)),type:'weight',exercise:pe.name,name,planId:snap.planId,planExId:pe.id||'',from,to,units:u,sessions:run,
      sets:se.sets||done.length,reps:repMax,log:sessions.slice(-Math.min(run,3)).map(s=>s.h.id)});
  }
  return out.slice(0,3);
}
function cnDismissed(name,from){
  return (db().coachNotes||[]).some(n=>n&&n.weight&&n.weight.status==='dismissed'&&cnSame(n.weight.name||n.weight.exercise,name)&&Math.abs((+n.weight.from||0)-(+from||0))<0.01&&(n.at||0)>cnNow()-21*864e5)}

/* ---------- deterministic duplicate-name check ---------- */
const CN_ABBR={db:'dumbbell',dbs:'dumbbell',bb:'barbell',kb:'kettlebell',bw:'bodyweight',ohp:'overhead press'};
const CN_EQUIP=['dumbbell','barbell','cable','machine','kettlebell','smith','band','bodyweight','ez','trap','landmine','plate'];
function cnNormName(n){
  let s=cnLc(n).normalize('NFKD').replace(/[^a-z0-9]+/g,' ').trim();
  s=s.split(' ').map(x=>CN_ABBR[x]||x).map(x=>x.length>3&&/s$/.test(x)&&!/ss$/.test(x)?x.replace(/s$/,''):x).join(' ');
  return s}
function cnNameInfo(n){const s=cnNormName(n),tok=s.split(' ').filter(Boolean),eq=tok.filter(x=>CN_EQUIP.includes(x));
  return {s,eq,core:tok.filter(x=>!CN_EQUIP.includes(x)).join(' ')}}
function cnLikelySame(a,b){
  const A=cnNameInfo(a),B=cnNameInfo(b);if(!A.s||!B.s)return false;
  if(A.s===B.s)return cnLc(a)!==cnLc(b); // abbreviation or spelling variant
  if(A.core!==B.core||!A.core)return false;
  // "Bench Press" vs "Barbell Bench Press": one has no equipment word, the other says barbell.
  if(!A.eq.length&&B.eq.length===1&&B.eq[0]==='barbell')return true;
  if(!B.eq.length&&A.eq.length===1&&A.eq[0]==='barbell')return true;
  return false}
function cnPairKey(a,b){return [cnLc(a),cnLc(b)].sort().join('|')}
function cnSeparated(a,b){const k=cnPairKey(a,b);return (db().exerciseOps||[]).some(o=>o&&o.kind==='separate'&&!o.undone&&cnPairKey(o.a,o.b)===k)}
function cnNameCounts(){const m=new Map();
  db().history.forEach(w=>(w.exercises||[]).forEach(e=>{const n=String(e.name||'').trim();if(!n)return;const k=cnLc(n);const o=m.get(k)||{name:n,n:0,last:0};o.n++;o.last=Math.max(o.last,w.date||0);m.set(k,o)}));
  return m}
function cnPlanNames(){const s=new Set();db().plans.forEach(p=>(p.days||[]).forEach(d=>(d.exercises||[]).forEach(e=>{if(e&&e.name)s.add(cnLc(e.name))})));return s}
function cnMergeCandidates(w){
  const counts=cnNameCounts(),plan=cnPlanNames(),all=[...counts.values()];
  const here=new Set();(w.exercises||[]).forEach(e=>{here.add(cnLc(e.name));if(e.base)here.add(cnLc(e.base))});
  const snap=cnNote(w.id)&&cnNote(w.id).snap;if(snap)snap.exercises.forEach(e=>here.add(cnLc(e.name)));
  const out=[];
  for(const a of all){
    if(!here.has(cnLc(a.name)))continue;
    for(const b of all){
      if(a===b||cnSame(a.name,b.name)||!cnLikelySame(a.name,b.name)||cnSeparated(a.name,b.name))continue;
      const aPlan=plan.has(cnLc(a.name)),bPlan=plan.has(cnLc(b.name));
      let keep,merge;
      if(aPlan!==bPlan){keep=aPlan?a:b;merge=aPlan?b:a}
      else if(a.n!==b.n){keep=a.n>b.n?a:b;merge=a.n>b.n?b:a}
      else {keep=a.name.length>=b.name.length?a:b;merge=keep===a?b:a}
      const id='mg:'+cnPairKey(a.name,b.name);
      if(out.some(x=>x.id===id))continue;
      out.push({id,keep:cnCanon(keep.name),merge:merge.name,keepInPlan:plan.has(cnLc(keep.name)),mergeLast:merge.last});
    }
  }
  return out.slice(0,2);
}

/* ---------- facts and local notes ---------- */
function cnVol(w){return (w.exercises||[]).reduce((v,e)=>v+(e.sets||[]).reduce((x,s)=>x+(+s.w||0)*(+s.r||0),0),0)}
function cnFacts(w){
  const facts=[],u=w.units||U(),note=cnNote(w.id),snap=note&&note.snap,hist=cnHist();
  const before=hist.filter(x=>x.id!==w.id&&(x.date||0)<(w.date||0));
  const score=s=>(+s.w||0)>0?(+s.w)*(1+(+s.r||0)/30):0;
  const prs=[];
  for(const e of (w.exercises||[])){
    let top=0,bs=null;(e.sets||[]).forEach(s=>{const v=score({w:cnToU(s.w,u,u),r:s.r});if(v>top){top=v;bs=s}});if(!top)continue;
    let prev=0,seen=false;
    before.forEach(h=>(h.exercises||[]).forEach(x=>{if(cnSame(x.name,e.name)){seen=true;(x.sets||[]).forEach(s=>{prev=Math.max(prev,score({w:cnToU(s.w,h.units||u,u),r:s.r}))})}}));
    if(seen&&top>prev*1.0001)prs.push({name:cnCanon(e.name),w:bs.w,r:bs.r});
  }
  prs.slice(0,2).forEach(p=>facts.push({type:'pr',text:t('cn.fPR',{ex:p.name,w:cnFmtW(p.w),u,r:p.r})}));
  const prevSame=before.filter(x=>cnLc(x.dayName)===cnLc(w.dayName)&&(!x.planId||!w.planId||x.planId===w.planId)).pop();
  let volPct=null;
  if(prevSame){const a=cnVol(prevSame),b=cnVol(w);if(a>0){volPct=Math.round((b-a)/a*100);
    if(Math.abs(volPct)>=3)facts.push({type:'volume',text:t(volPct>0?'cn.fVolUp':'cn.fVolDown',{p:Math.abs(volPct),day:w.dayName||''})})}}
  let missed=0;const missedEx=[];
  if(snap)snap.exercises.forEach(e=>{const m=e.logged.filter(s=>!s.done).length+Math.max(0,(e.sets||0)-e.logged.length);if(m>0){missed+=m;missedEx.push({name:e.name,done:e.logged.filter(s=>s.done).length,planned:e.sets})}});
  if(missed)facts.push({type:'missed',text:missedEx.length===1?t('cn.fMissed1',{n:missed,ex:missedEx[0].name,d:missedEx[0].done,p:missedEx[0].planned}):t('cn.fMissedN',{n:missed})});
  const stay=[];cnWeightCandidates(w,stay);stay.slice(0,1).forEach(n=>facts.push({type:'stay',text:t('cn.fStay',{ex:n})}));
  return {facts,prs,volPct,missed,missedEx,prevSame};
}
const CN_WORDS=['','once','twice','three times','four times','five times','six times','seven times','eight times','nine times'];
function cnTimes(n){return (typeof I18N!=='object'||I18N.lang()==='en')&&CN_WORDS[n]?CN_WORDS[n]:n===2?t('cn.twice'):t('cn.times',{n})}
function cnWeightReason(c){return t('cn.wReason',{ex:c.exercise,s:c.sets,r:c.reps,w:cnFmtW(c.from),u:c.units,times:cnTimes(c.sessions)})}
function cnLocalReview(w){
  if(cnHealth(w))return cnSafetyReview();
  const F=cnFacts(w),wc=cnWeightCandidates(w),mc=cnMergeCandidates(w);
  const c=wc[0];
  const compliment=c?t('cn.cStreak',{times:cnTimes(c.sessions)}):F.prs.length?t('cn.cPR',{ex:F.prs[0].name}):F.volPct>0?t('cn.cVol'):t('cn.cDone');
  const suggestions=wc.slice(0,2).map(x=>({type:'weight',id:x.id,exercise:x.exercise,from:x.from,to:x.to,reason:cnWeightReason(x)}));
  if(suggestions.length<2&&F.missed)suggestions.push({type:'tip',text:t('cn.tipMissed')});
  return {compliment,highlights:F.facts.slice(0,3),suggestions:suggestions.slice(0,2),merges:mc.slice(0,1).map(m=>({id:m.id,keep:m.keep,merge:m.merge}))};
}

/* ---------- lifecycle ---------- */
function cnPrepare(id){
  const w=db().history.find(x=>x.id===id);if(!w||cnNote(id))return;
  const snap=w._cnSnap||null;delete w._cnSnap;
  const n={id,v:0,at:0,status:'pending',source:'local',snap,tries:0};
  cnNotes().push(n);
  Object.assign(n,cnLocalReview(w));
  cnPutNote(n);
}
const cnBusy=new Set();
async function cnRequest(id){
  const n=cnNote(id),w=db().history.find(x=>x.id===id);
  if(!n||!w||n.status!=='pending'||cnBusy.has(id))return;
  if(cnHealth(w)){Object.assign(n,cnSafetyReview(),{status:'ready',source:'local',reason:'safety'});cnPutNote(n);cnRefresh();return}
  const why=typeof aiPrecheck==='function'?aiPrecheck():'none';
  if(why){if(why!=='offline'){n.status='local';n.reason=why;cnPutNote(n);cnRefresh()}return}
  cnBusy.add(id);
  const ownerOf=()=>{try{return localStorage.getItem('simplelift_owner')||''}catch(e){return ''}};
  const owner=ownerOf();
  try{
    const wc=cnWeightCandidates(w),mc=cnMergeCandidates(w),F=cnFacts(w),u=w.units||U(),snap=n.snap;
    const body={workoutId:id,units:u,
      workout:{day:w.dayName||'',units:u,minutes:+w.minutes||0,exercises:(snap?snap.exercises:(w.exercises||[])).map(e=>snap?{name:e.name,planned:e.sets,repMax:e.repMax,sets:e.logged.filter(s=>s.done).map(s=>({w:s.w,r:s.r}))}:{name:e.name,sets:(e.sets||[]).map(s=>({w:s.w,r:s.r}))})},
      facts:F.facts,
      recent:cnHist().filter(x=>x.id!==id&&(x.date||0)<(w.date||0)).slice(-4).map(x=>({day:x.dayName||'',date:new Date(x.date).toISOString().slice(0,10),exercises:(x.exercises||[]).map(e=>({name:e.name,sets:(e.sets||[]).map(s=>({w:s.w,r:s.r}))}))})),
      weightCandidates:wc.map(c=>({id:c.id,exercise:c.exercise,from:c.from,to:c.to,sessions:c.sessions,sets:c.sets,reps:c.reps,units:c.units})),
      mergeCandidates:mc.map(m=>({id:m.id,keep:m.keep,merge:m.merge}))};
    const ctl=typeof AbortController==='function'?new AbortController():null,tm=ctl&&setTimeout(()=>ctl.abort(),60000);
    let r=null,j=null;
    try{r=await fetch(API_URL.replace(/\/+$/,'')+'/ai/workout-review',{method:'POST',signal:ctl&&ctl.signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+Sync.a.token},body:JSON.stringify(Object.assign(body,{lang:typeof I18N==='object'?I18N.lang():'en'}))});
      j=await r.json().catch(()=>null)}finally{if(tm)clearTimeout(tm)}
    const cur=cnNote(id);if(!cur||ownerOf()!==owner||!db().history.some(x=>x.id===id))return;
    if(r&&r.ok&&j&&j.review&&Array.isArray(j.review.compliments)&&j.review.compliments.length){
      const rv=j.review;
      if(rv.safety||cnHealth(db().history.find(x=>x.id===id))){
        Object.assign(cur,cnSafetyReview(),{status:'ready',source:'local',reason:'safety'});cnPutNote(cur);return;
      }
      const local=cnLocalReview(db().history.find(x=>x.id===id));
      const first=String(rv.compliments[0]).slice(0,220);
      cur.compliment=cnSafeText(first)&&!asUnsafeProgress(first)?first:local.compliment;
      const hs=(rv.highlights||[]).filter(h=>h&&cnSafeText(h.text)&&!asUnsafeProgress(h.text)).slice(0,3);
      F.facts.forEach(f=>{if(hs.length<3&&!hs.some(h=>h.type===f.type))hs.push(f)});
      cur.highlights=hs;
      const sugg=[];
      wc.forEach(c=>sugg.push({type:'weight',id:c.id,exercise:c.exercise,from:c.from,to:c.to,reason:cnWeightReason(c)}));
      (rv.suggestions||[]).forEach(s=>{if(s&&s.type==='tip'&&cnSafeTip(s.text)&&sugg.length<2)sugg.push({type:'tip',text:String(s.text).slice(0,200)})});
      cur.suggestions=sugg.slice(0,2);
      cur.merges=mc.slice(0,1).map(m=>({id:m.id,keep:m.keep,merge:m.merge}));
      cur.status='ready';cur.source='ai';cnPutNote(cur);
    }else if(r&&(r.status===429||r.status===403||r.status===401)){
      cur.status='local';cur.reason=r.status===429?'limit':'unavailable';cnPutNote(cur);
    }else{
      cur.tries=(cur.tries||0)+1;if(cur.tries>=4){cur.status='local';cur.reason='failed'}cnPutNote(cur);
    }
  }catch(e){const cur=cnNote(id);if(cur){cur.tries=(cur.tries||0)+1;if(cur.tries>=6&&navigator.onLine!==false){cur.status='local';cur.reason='failed'}cnPutNote(cur)}}
  finally{cnBusy.delete(id);cnRefresh()}
}
function cnRefresh(){if(typeof route!=='undefined'&&(route.v==='summary'||route.v==='history'||route.v==='hist')&&!document.querySelector('.sheet-bg'))render()}
let cnFlushT=null;
function cnFlush(){clearTimeout(cnFlushT);cnFlushT=setTimeout(()=>{
  if(!cnEnabled())return;
  (db().coachNotes||[]).filter(n=>n&&n.status==='pending'&&db().history.some(w=>w.id===n.id)).slice(0,3).forEach(n=>cnRequest(n.id));
},800)}
window.addEventListener('online',cnFlush);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')cnFlush()});
setTimeout(cnFlush,2500);

/* ---------- actions: weight ---------- */
function cnFindPlanEx(c){const p=Store.plan(c.planId);if(!p)return null;
  for(const d of p.days||[]){const e=(d.exercises||[]).find(x=>(c.planExId&&x.id===c.planExId));if(e)return {p,e}}
  for(const d of p.days||[]){const e=(d.exercises||[]).find(x=>cnSame(x.name,c.exercise));if(e)return {p,e}}
  return null}
function cnApplyWeight(id,cid){
  const n=cnNote(id);if(!n)return false;
  const w=db().history.find(x=>x.id===id);
  const c=w&&cnWeightCandidates(w).find(x=>x.id===cid);if(!c){toast(t('cn.wStale'));return false}
  const f=cnFindPlanEx(c);if(!f){toast(t('cn.wStale'));return false}
  const u=U(),prev=f.e.weight===''||f.e.weight==null?'':+f.e.weight;
  let to=cnR2(cnToU(c.to,c.units,u));
  if(c.units!==u){
    const base=prev!==''?+prev:cnR2(cnToU(c.from,c.units,u));
    to=Math.floor((cnToU(c.to,c.units,u)+1e-8)*100)/100;
    to=asCapWeight(c.exercise,base,to,u);
    if(!(to>base)){toast(t('cn.wStale'));return false}
  }else if(!(to>c.from)||to-c.from>asMaxIncrease(c.exercise,c.from,c.units)+1e-8){toast(t('cn.wStale'));return false}
  f.e.weight=to;Store.upsertPlan(f.p);
  n.weight={status:'applied',id:c.id,exercise:c.exercise,name:c.name,planId:c.planId,planExId:c.planExId,from:c.from,to:c.to,units:c.units,prev,prevUnits:u,applied:to,sessions:c.sessions,sets:c.sets,reps:c.reps};
  cnPutNote(n);return true;
}
function cnUndoWeight(id){
  const n=cnNote(id);if(!n||!n.weight||n.weight.status!=='applied')return;
  const a=n.weight,f=cnFindPlanEx(a);
  if(f){const cur=f.e.weight===''||f.e.weight==null?'':+f.e.weight;
    if(cur!==''&&Math.abs(cur-a.applied)<0.01){f.e.weight=a.prev;Store.upsertPlan(f.p);toast(t('cn.wUndone',{w:cnFmtW(a.from),u:a.units}))}
    else toast(t('cn.wChanged'))}
  n.weight=Object.assign({},a,{status:'undone'});cnPutNote(n);
}
function cnDismissWeight(id,cid){const n=cnNote(id);if(!n)return;const w=db().history.find(x=>x.id===id);const c=(w&&cnWeightCandidates(w).find(x=>x.id===cid))||null;
  n.weight={status:'dismissed',id:cid,exercise:c?c.exercise:'',name:c?c.name:'',from:c?c.from:0};cnPutNote(n)}

/* ---------- actions: merge (alias map) ---------- */
function cnMergePair(id,keep,merge){
  const ops=cnOps(),k=cnPairKey(keep,merge);
  let op=ops.find(o=>o&&o.kind==='merge'&&cnPairKey(o.from,o.to)===k);
  if(op){op.from=merge;op.to=keep;op.undone=false}
  else{op={id:'op'+Store.uid(),kind:'merge',from:merge,to:keep,undone:false,v:0,at:0};ops.push(op)}
  op.v=(+op.v||0)+1;op.at=cnNow();op.workoutId=id;
  ops.forEach(o=>{if(o&&o.kind==='separate'&&!o.undone&&cnPairKey(o.a,o.b)===k){o.undone=true;o.v=(+o.v||0)+1;o.at=cnNow()}});
  cnAliasCache=null;
  const n=cnNote(id);if(n){n.merge={status:'merged',opId:op.id,keep,merge};n.v=(+n.v||0)+1;n.at=cnNow()}
  Store.save();return op}
function cnUndoMerge(opId){
  const op=cnOps().find(o=>o&&o.id===opId);if(!op||op.undone)return;
  op.undone=true;op.v=(+op.v||0)+1;op.at=cnNow();cnAliasCache=null;
  (db().coachNotes||[]).forEach(n=>{if(n&&n.merge&&n.merge.opId===opId&&n.merge.status==='merged'){n.merge=Object.assign({},n.merge,{status:'undone'});n.v=(+n.v||0)+1;n.at=cnNow()}});
  Store.save();toast(t('cn.mUndone',{a:op.from}));
}
function cnKeepSeparate(id,keep,merge){
  const ops=cnOps(),k=cnPairKey(keep,merge);let op=ops.find(o=>o&&o.kind==='separate'&&cnPairKey(o.a,o.b)===k);
  if(!op){op={id:'op'+Store.uid(),kind:'separate',a:keep,b:merge,v:0};ops.push(op)}
  op.undone=false;op.v=(+op.v||0)+1;op.at=cnNow();
  const n=cnNote(id);if(n){n.merge={status:'separate',opId:op.id,keep,merge};n.v=(+n.v||0)+1;n.at=cnNow()}
  Store.save()}
function cnAffected(name){return db().history.filter(w=>(w.exercises||[]).some(e=>cnLc(e.name)===cnLc(name))).length}

/* ---------- UI ---------- */
const cnDots='<span class="ai-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
function cnNotesBody(w,n,history){
  if(cnHealth(w)){
    const sr=cnSafetyReview(),st=[];
    if(n.weight&&n.weight.status==='applied')st.push('<p class="cn-status">✓ '+esc(t('cn.wAppliedLine',{ex:n.weight.exercise,a:cnFmtW(n.weight.from),b:cnFmtW(n.weight.to),u:n.weight.units}))+' <button type="button" class="cn-undo" data-act="cnUndoW" data-id="'+esc(w.id)+'">'+esc(t('cn.undo'))+'</button></p>');
    if(n.merge&&n.merge.status==='merged')st.push('<p class="cn-status">'+esc(t('cn.mDoneLine',{a:n.merge.merge,b:n.merge.keep}))+' <button type="button" class="cn-undo" data-act="cnUndoM" data-op="'+esc(n.merge.opId)+'">'+esc(t('cn.undoMerge'))+'</button></p>');
    return '<p class="cn-comp cn-medical" role="note">'+esc(sr.suggestions[0].text)+'</p>'+cnDisclaimer()+st.join('');
  }
  const safe=Object.assign({},n);
  if(safe.compliment&&(!cnSafeText(safe.compliment)||asUnsafeProgress(safe.compliment)))safe.compliment=t('cn.cDone');
  safe.highlights=(n.highlights||[]).filter(h=>h&&cnSafeText(h.text)&&!asUnsafeProgress(h.text));
  safe.suggestions=(n.suggestions||[]).filter(s=>s&&(s.type!=='tip'||cnSafeTip(s.text)));
  const body=cnNotesBodySafe(w,safe,history),d=cnDisclaimer();
  const covered=[d,d+'</div>'].some(end=>body.endsWith(end));
  return body+(covered?'':d);
}
function cnNotesBodySafe(w,n,history){
  const pend=n.status==='pending';
  let h='';
  if(pend)h+='<div class="cn-pending" role="status">'+cnDots+'<span>'+esc(t(navigator.onLine===false?'cn.offline':'cn.loading'))+'</span></div>';
  h+='<p class="cn-comp">'+esc(n.compliment||'')+'</p>';
  const hi=(n.highlights||[]).filter(x=>x&&x.text);
  if(hi.length)h+='<div class="cn-section"><div class="cn-label">'+esc(t('cn.stoodOut'))+'</div><ul class="cn-list">'+hi.map(x=>{
    const ic=x.type==='pr'?'🏆':x.type==='volume'?'↗':x.type==='missed'?'–':'•';
    return '<li><i'+(x.type==='missed'?' class="warn"':'')+' aria-hidden="true">'+ic+'</i><span>'+esc(x.text)+'</span></li>'}).join('')+'</ul></div>';
  const st=[];
  const wt=n.weight;
  if(wt&&wt.status==='applied')st.push('<p class="cn-status">✓ '+esc(t('cn.wAppliedLine',{ex:wt.exercise,a:cnFmtW(wt.from),b:cnFmtW(wt.to),u:wt.units}))+' <button type="button" class="cn-undo" data-act="cnUndoW" data-id="'+esc(w.id)+'">'+esc(t('cn.undo'))+'</button></p>');
  if(n.merge&&n.merge.status==='merged')st.push('<p class="cn-status">'+esc(t('cn.mDoneLine',{a:n.merge.merge,b:n.merge.keep}))+' <button type="button" class="cn-undo" data-act="cnUndoM" data-op="'+esc(n.merge.opId)+'">'+esc(t('cn.undoMerge'))+'</button></p>');
  if(history){
    (n.suggestions||[]).filter(s=>s.type==='tip').forEach(s=>st.unshift('<p>'+esc(s.text)+'</p>'));
    return h+(st.length?'<div class="cn-hist-status">'+st.join('')+'</div>':'');
  }
  const sugg=[];
  const live=cnWeightCandidates(w);
  const mc=cnMergeCandidates(w),mergeOpen=!(n.merge&&(n.merge.status==='merged'||n.merge.status==='separate'))&&mc.length>0;
  let slots=mergeOpen?1:2; // at most two suggestions in total, leaving room for the merge prompt
  (n.suggestions||[]).forEach(s=>{
    if(slots<=0)return;
    if(s.type==='weight'){
      if(wt&&(wt.status==='applied'||wt.status==='dismissed'))return;
      const c=live.find(x=>x.id===s.id);if(!c)return;
      slots--;
      sugg.push('<button type="button" class="cn-sug" data-act="cnWeight" data-id="'+esc(w.id)+'" data-c="'+esc(c.id)+'"><div class="cn-row"><b>'+esc(t('cn.wTry',{w:cnFmtW(c.to),u:c.units,ex:c.exercise}))+'</b><span class="cn-chev" aria-hidden="true">›</span></div><div class="sub">'+esc(t('cn.wSub',{s:c.sets,r:c.reps,w:cnFmtW(c.from),u:c.units,times:cnTimes(c.sessions)}))+'</div></button>'+cnDisclaimer());
    }else if(s.type==='tip'&&s.text){slots--;sugg.push('<div class="cn-sug tip"><div class="sub">'+esc(s.text)+'</div></div>');}
  });
  if(mergeOpen){const m=mc[0];
    sugg.push('<button type="button" class="cn-sug" data-act="cnMerge" data-id="'+esc(w.id)+'" data-c="'+esc(m.id)+'"><div class="cn-row"><b>'+esc(t('cn.mCombine'))+'</b><span class="cn-chev" aria-hidden="true">›</span></div><div class="sub">'+esc(m.merge)+' → '+esc(m.keep)+'</div></button>')}
  if(sugg.length||st.length)h+='<div class="cn-section cn-last"><div class="cn-label">'+esc(t('cn.suggestions'))+'</div>'+sugg.join('')+st.join('')+'</div>';
  return h;
}
function cnCard(w,n){
  return '<section class="card cn-coach" id="cnCard"><div class="cn-head"><h2><span class="cn-ico" aria-hidden="true">✦</span>'+esc(t('cn.title'))+'</h2><span class="cn-tag">'+esc(t('cn.saved'))+'</span></div>'+cnNotesBody(w,n,false)+'</section>'}
function cnSummaryStats(w){
  const snap=cnNote(w.id)&&cnNote(w.id).snap;
  const done=(w.exercises||[]).reduce((a,e)=>a+(e.sets||[]).length,0);
  const planned=snap?snap.exercises.reduce((a,e)=>a+Math.max(e.sets||0,e.logged.length),0):done;
  return '<div class="cn-stats"><div class="cn-stat"><b>'+esc(t('unit.min',{n:w.minutes||0}))+'</b><span>'+esc(t('cn.duration'))+'</span></div>'
  +'<div class="cn-stat"><b>'+done+' / '+Math.max(planned,done)+'</b><span>'+esc(t('cn.setsDone'))+'</span></div>'
  +'<div class="cn-stat"><b>'+esc(num(Math.round(cnVol(w))))+' '+esc(w.units||U())+'</b><span>'+esc(t('cn.volume'))+'</span></div></div>'}

VIEWS.summary=({id})=>{
  const w=db().history.find(x=>x.id===id);if(!w)return '<div class="card">'+t('h.notFound')+'</div>';
  const n=cnNote(id);
  return '<div class="cn-summary"><div class="cn-banner"><span aria-hidden="true">✓</span> '+esc(t('cn.savedBanner'))+'</div>'
  +'<h1 class="cn-day">'+esc(w.dayName||'')+'</h1><div class="mut cn-sub">'+esc(w.planName||'')+' · '+esc(fmtDate(w.date))+'</div>'
  +cnSummaryStats(w)
  +(n?cnCard(w,n):'')
  +'<button type="button" class="btn full cn-done" data-act="cnDone">'+esc(t('cn.done'))+'</button></div>';
};
ROOT.summary='history';TITLES.summary='cn.summaryTitle';

// History list: a sibling "Coach notes" line under each workout row (the row itself is a button).
function cnHistoryLine(id){
  const n=cnNote(id),w=db().history.find(x=>x.id===id);if(!n||!w||!cnEnabled())return '';
  const open=CN_OPEN.has(id);
  return '<div class="cn-wrap'+(open?' open':'')+'"><button type="button" class="cn-histline" data-act="cnToggle" data-id="'+esc(id)+'" aria-expanded="'+open+'"><span><span aria-hidden="true">✦</span> '+esc(t('cn.title'))+'</span><span aria-hidden="true">'+(open?'⌃':'⌄')+'</span></button>'
    +(open?'<div class="cn-histdetail">'+cnNotesBody(w,n,true)+'</div>':'')+'</div>'}
function cnDecorateHistory(){
  const list=document.querySelector('#trackedWorkouts');if(!list)return;
  list.querySelectorAll('.hrow[data-act="openHist"]').forEach(row=>{
    const html=cnHistoryLine(row.dataset.id);if(!html)return;
    const wrap=document.createElement('div');wrap.className='cn-rowwrap';wrap.innerHTML=html;
    row.after(wrap);wrap.prepend(row);row.classList.add('cn-has-notes');
  });
}
function cnHistDetail(w){const n=cnNote(w.id);if(!n||!cnEnabled())return '';
  return '<section class="card cn-coach cn-detail"><div class="cn-head"><h2><span class="cn-ico" aria-hidden="true">✦</span>'+esc(t('cn.title'))+'</h2></div>'+cnNotesBody(w,n,true)+'</section>'}

async function cnWeightSheet(id,cid){
  const w=db().history.find(x=>x.id===id);if(!w)return;
  const c=cnWeightCandidates(w).find(x=>x.id===cid);if(!c){toast(t('cn.wStale'));return}
  const u=c.units;
  const rows=c.log.map(lid=>{const h=db().history.find(x=>x.id===lid);if(!h)return '';const p=cnPerf(h,c.name,u);if(!p)return '';
    const d=h.id===id?t('cn.todayL'):new Date(h.date).toLocaleDateString(I18N.locale(),{weekday:'short',month:'short',day:'numeric'});
    return '<div class="cn-log"><span class="mut">'+esc(d)+'</span><b>'+p.sets.length+' × '+esc(p.sets[0]?p.sets[0].r:c.reps)+' · '+esc(cnFmtW(c.from))+' '+esc(u)+'</b></div>'}).join('');
  const html='<div class="cn-head"><h2><span class="cn-ico" aria-hidden="true">✦</span>'+esc(t('cn.title'))+'</h2><span class="cn-tag">'+esc(t('cn.wTag'))+'</span></div>'
  +'<p class="cn-text"><b>'+esc(c.exercise)+':</b> '+esc(t('cn.wText',{s:c.sets,r:c.reps,w:cnFmtW(c.from),u,times:cnTimes(c.sessions),to:cnFmtW(c.to)}))+'</p>'
  +'<div class="cn-well">'+rows+'</div>'
  +'<div class="cn-change"><div><small>'+esc(t('cn.currentPlan'))+'</small><b>'+esc(cnFmtW(c.from))+' '+esc(u)+'</b></div><span aria-hidden="true">→</span><div class="new"><small>'+esc(t('cn.nextDay',{d:w.dayName||''}))+'</small><b>'+esc(cnFmtW(c.to))+' '+esc(u)+'</b></div></div>'
  +'<p class="cn-small">'+esc(t('cn.wOnlyApply'))+'</p>'+cnDisclaimer();
  const v=await sheet({title:t('cn.wSheetTitle'),html,actions:[{v:'apply',label:t('cn.apply'),cls:'acc'},{v:'dismiss',label:t('cn.dismiss')}]});
  if(v==='apply'){
    const latest=db().history.find(x=>x.id===id);
    if(latest&&cnHealth(latest))toast(asReferral(typeof I18N==='object'?I18N.lang():'en'));
    else if(cnApplyWeight(id,cid))await cnWeightDoneSheet(id);
  }
  else if(v==='dismiss')cnDismissWeight(id,cid);
  render();
}
async function cnWeightDoneSheet(id){
  const n=cnNote(id),a=n&&n.weight;if(!a)return;
  const w=db().history.find(x=>x.id===id);
  const html='<div class="cn-center"><div class="cn-ok" aria-hidden="true">✓</div><p class="cn-text">'+t('cn.wUpdated',{ex:esc(a.exercise),w:esc(cnFmtW(a.to)),u:esc(a.units),d:esc(w&&w.dayName||'')})+'</p></div>'
  +'<div class="cn-change"><div><small>'+esc(t('cn.previous'))+'</small><b class="cn-prev">'+esc(cnFmtW(a.from))+' '+esc(a.units)+'</b></div><span aria-hidden="true">→</span><div class="new"><small>'+esc(t('cn.currentPlan'))+'</small><b>'+esc(cnFmtW(a.to))+' '+esc(a.units)+'</b></div></div>'
  +'<p class="cn-small">'+esc(t('cn.wUndoHint',{w:cnFmtW(a.from),u:a.units}))+'</p>'+cnDisclaimer();
  render();
  const v=await sheet({title:t('cn.wUpdatedTitle'),html,actions:[{v:'done',label:t('cn.done'),cls:'acc'},{v:'undo',label:t('cn.undo')}]});
  if(v==='undo')cnUndoWeight(id);
}
async function cnMergeSheet(id,cid){
  const w=db().history.find(x=>x.id===id);if(!w)return;
  const m=cnMergeCandidates(w).find(x=>x.id===cid);if(!m){toast(t('cn.mStale'));return}
  const html='<div class="cn-head"><h2><span class="cn-ico" aria-hidden="true">✦</span>'+esc(t('cn.title'))+'</h2><span class="cn-tag">'+esc(t('cn.mTag'))+'</span></div>'
  +'<h3 class="cn-mtitle">'+esc(t('cn.mTitle'))+'</h3>'+'<p class="cn-text">'+esc(t('cn.mAsk'))+'</p>'
  +'<div class="cn-name keep"><div><b>'+esc(m.keep)+'</b><small>'+esc(t('n.workout',{n:cnAffected(m.keep)}))+(m.keepInPlan?' · '+esc(t('cn.mInPlan')):'')+'</small></div><span class="cn-keep">✓ '+esc(t('cn.mKeep'))+'</span></div>'
  +'<div class="cn-arrow" aria-hidden="true">↑</div>'
  +'<div class="cn-name"><div><b>'+esc(m.merge)+'</b><small>'+esc(t('n.workout',{n:cnAffected(m.merge)}))+(m.mergeLast?' · '+esc(fmtDate(m.mergeLast)):'')+'</small></div><span class="mut cn-rename">'+esc(t('cn.mRename'))+'</span></div>'
  +'<p class="cn-small left">'+t('cn.mExplain',{k:esc(m.keep)})+'</p>';
  const v=await sheet({title:t('cn.mTitle'),html,actions:[{v:'merge',label:t('cn.merge'),cls:'acc'},{v:'separate',label:t('cn.keepSeparate')}]});
  if(v==='merge'){cnMergePair(id,m.keep,m.merge);toast(t('cn.mMerged',{k:m.keep}))}
  else if(v==='separate')cnKeepSeparate(id,m.keep,m.merge);
  render();
}

ACT.cnDone=()=>{stack=[];route={v:'history',p:{kind:'workouts'}};afterNav()};
ACT.cnToggle=b=>{const id=b.dataset.id;if(CN_OPEN.has(id))CN_OPEN.delete(id);else CN_OPEN.add(id);render()};
ACT.cnWeight=b=>cnWeightSheet(b.dataset.id,b.dataset.c);
ACT.cnMerge=b=>cnMergeSheet(b.dataset.id,b.dataset.c);
ACT.cnUndoW=b=>{cnUndoWeight(b.dataset.id);render()};
ACT.cnUndoM=b=>{cnUndoMerge(b.dataset.op);render()};
ACT.cnSetting=()=>{db().settings.coachNotes=db().settings.coachNotes===false;Store.save();render();if(cnEnabled())cnFlush()};
