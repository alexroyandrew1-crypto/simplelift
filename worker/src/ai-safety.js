// Shared safety rules for AI coaching. The browser copy is in coach.js; tests check that they stay the same.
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
export { AS_DISCLAIMER, AS_REFERRAL, asReferral, AS_PROMPT, AS_HEALTH, AS_HEALTH_OTHER, asStrings, asHealth, asChatHealth, asLower, asMaxIncrease, asCapWeight, asUnsafe, asUnsafeProgress };
