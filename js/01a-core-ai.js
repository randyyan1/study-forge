// ==================== CORE UTILITIES ====================
const $=id=>document.getElementById(id);
const val=id=>{const e=$(id);return e?e.value:''};
const isTyping=()=>{const a=document.activeElement;return !!(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))};
const logicalDay=()=>new Date(Date.now()-((S.hub&&S.hub.roll!=null)?S.hub.roll:4)*36e5).toLocaleDateString('en-CA');
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rid=()=>Math.random().toString(36).slice(2,10);
const today=()=>new Date().toLocaleDateString('en-CA');
const addDays=(dStr,n)=>{const d=new Date(dStr+'T12:00:00');d.setDate(d.getDate()+n);return d.toLocaleDateString('en-CA')};
const CAL_WEEKDAYS={sunday:0,sun:0,dimanche:0,monday:1,mon:1,lundi:1,tuesday:2,tue:2,tues:2,mardi:2,wednesday:3,wed:3,mercredi:3,thursday:4,thu:4,thur:4,thurs:4,jeudi:4,friday:5,fri:5,vendredi:5,saturday:6,sat:6,samedi:6};
function weekdayDate(base,dow,preferNext){
  const cur=new Date(base+'T12:00:00').getDay();
  let delta=(dow-cur+7)%7;
  if(delta===0&&preferNext)delta=7;
  return addDays(base,delta);
}
function namedCalendarDate(text,baseDate){
  const base=baseDate||(typeof logicalDay==='function'?logicalDay():today());
  const raw=String(text||'').trim();
  if(!raw)return '';
  const low=raw.toLowerCase();
  const iso=raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if(iso)return iso[1];
  if(/\b(today|tonight)\b/.test(low)||/\baujourd['’]?hui\b/.test(low))return base;
  if(/\b(tomorrow|demain)\b/.test(low))return addDays(base,1);
  if(/\b(this weekend|ce week-end)\b/.test(low)){
    const dow=new Date(base+'T12:00:00').getDay();
    return addDays(base,(6-dow+7)%7||1);
  }
  if(/\b(next week|semaine prochaine)\b/.test(low))return addDays(base,7);
  if(/\b(end of month|fin du mois)\b/.test(low)){
    const dt=new Date(base+'T12:00:00');
    return new Date(dt.getFullYear(),dt.getMonth()+1,0).toLocaleDateString('en-CA');
  }
  if(/\b(next month|mois prochain)\b/.test(low))return addDays(base,30);
  if(/\b(next year|an prochain|année prochaine)\b/.test(low))return addDays(base,365);
  const mIn=low.match(/(?:in|dans)\s+(\d+)\s*(day|days|jour|jours|week|weeks|semaine|semaines|month|months|mois|year|years|an|ans)/);
  if(mIn){
    const n=+mIn[1]||0,u=mIn[2];
    const mul=/year|an/.test(u)?365:/month|mois/.test(u)?30:/week|semaine/.test(u)?7:1;
    return addDays(base,n*mul);
  }
  const wd=low.match(/\b(?:(next|this|ce|prochain)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat|dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)(?:\s+prochain)?\b/);
  if(wd&&CAL_WEEKDAYS[wd[2]]!=null)return weekdayDate(base,CAL_WEEKDAYS[wd[2]],/next|prochain/.test(wd[1]||'')||/\bprochain\b/.test(wd[0]));
  const monthDate=monthDateFromText(low,base);
  if(monthDate)return monthDate;
  return '';
}
function mayLooksLikeDate(low){
  const s=String(low||'').trim();
  if(/^\s*may\s*$/.test(s))return true;
  if(/\bmay\s+\d{1,2}(?:st|nd|rd|th)?\b/.test(s))return true;
  if(/\b\d{1,2}(?:st|nd|rd|th)?\s+may\b/.test(s))return true;
  if(/\b(?:in|on|by|next|this|early|mid|late)\s+may\b/.test(s))return true;
  if(/\bmay\s+20\d{2}\b/.test(s))return true;
  return false;
}
function dayNearMonth(low,monthName){
  const after=low.match(new RegExp('\\b'+monthName+'\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b'));
  if(after)return +after[1];
  const before=low.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+'+monthName+'\\b'));
  if(before)return +before[1];
  return 1;
}
function clampMonthDay(year,monthIndex,day){
  const last=new Date(year,monthIndex+1,0).getDate();
  return Math.min(last,Math.max(1,day||1));
}
function monthDateFromText(low,base){
  const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
  const mName=months.findIndex(mn=>{
    if(!new RegExp('\\b'+mn+'\\b').test(low))return false;
    if(mn==='may'&&!mayLooksLikeDate(low))return false;
    return true;
  });
  if(mName<0)return '';
  const dt=new Date(base+'T12:00:00');
  let yr=dt.getFullYear();
  const yearM=low.match(/\b(20\d{2})\b/);
  if(yearM)yr=+yearM[1];
  const dy=clampMonthDay(yr,mName,dayNearMonth(low,months[mName]));
  const cand=new Date(yr,mName,dy);
  if(!yearM&&cand.getTime()<dt.getTime()-864e5){
    yr+=1;
    cand.setFullYear(yr);
    cand.setDate(clampMonthDay(yr,mName,dayNearMonth(low,months[mName])));
  }
  return cand.toLocaleDateString('en-CA');
}
function estimateCalendarDate(text,baseDate){
  const base=baseDate||(typeof logicalDay==='function'?logicalDay():today());
  return namedCalendarDate(text,base)||addDays(base,7);
}
function journalLooksLikePlan(text){
  const t=String(text||'');
  if(/\b(goal|goals|i want to|i plan to|plan to|i will|i'll|je veux|je vais|objectif)\b/i.test(t))return true;
  if(/\b(i need to|need to)\b/i.test(t)&&(namedCalendarDate(t)||/\b(finish|review|study|submit|practice|write|read|complete|prepare|call|email|send|exam|quiz|lab|assignment|essay|report)\b/i.test(t)))return true;
  return false;
}
function journalSourceText(entry){
  const txt=String(entry&&entry.txt||'').trim();
  if(!txt)return '';
  if((entry&&entry.tag)==='Live chat'||/^Me:/m.test(txt)){
    return txt.split(/\n/).filter(l=>/^Me:\s*/i.test(l)).map(l=>l.replace(/^Me:\s*/i,'').trim()).filter(Boolean).join(' ');
  }
  return txt;
}
function calendarTitleFromText(text){
  return String(text||'').replace(/\s+/g,' ').trim().slice(0,72);
}
function calendarHasItem(opts){
  const o=opts||{};
  const events=(typeof S!=='undefined'&&S&&S.plan&&Array.isArray(S.plan.events))?S.plan.events:[];
  if(o.goalId&&events.some(e=>e&&e.goalId===o.goalId))return true;
  if(o.journalId&&events.some(e=>e&&e.journalId===o.journalId))return true;
  if(o.reminderId&&events.some(e=>e&&e.reminderId===o.reminderId))return true;
  const title=String(o.title||'').trim().toLowerCase();
  const date=o.date||'';
  return !!(title&&date&&events.some(e=>e&&String(e.title||'').trim().toLowerCase()===title&&e.date===date));
}
function placeOnCalendar(opts){
  const o=opts||{};
  const title=calendarTitleFromText(o.title);
  const date=o.date||'';
  if(!title||!date)return null;
  if(typeof S==='undefined'||!S)return null;
  S.plan=S.plan||{};
  S.plan.events=Array.isArray(S.plan.events)?S.plan.events:[];
  const existing=S.plan.events.find(e=>e&&((o.goalId&&e.goalId===o.goalId)||(o.journalId&&e.journalId===o.journalId)||(o.reminderId&&e.reminderId===o.reminderId)));
  if(existing){
    if(date&&existing.date!==date)existing.date=date;
    if(title)existing.title=title;
    return existing;
  }
  if(calendarHasItem({title,date}))return S.plan.events.find(e=>e&&String(e.title||'').trim().toLowerCase()===title.toLowerCase()&&e.date===date)||null;
  const ev={id:typeof rid==='function'?rid():String(Date.now()),date,title,cat:o.cat||'Personal'};
  if(o.goalId)ev.goalId=o.goalId;
  if(o.journalId)ev.journalId=o.journalId;
  if(o.reminderId)ev.reminderId=o.reminderId;
  S.plan.events.push(ev);
  return ev;
}
function placeGoalOnCalendar(goal,baseDate){
  if(!goal||!goal.title)return null;
  const base=baseDate||(typeof logicalDay==='function'?logicalDay():today());
  const named=namedCalendarDate(goal.temporality||'',base)||namedCalendarDate(goal.title,base);
  let date='';
  if(named)date=named;
  else if(goal.temporality&&/^\d{4}-\d{2}-\d{2}$/.test(goal.temporality))date=goal.temporality;
  else if(goal.date&&/^\d{4}-\d{2}-\d{2}$/.test(goal.date)){
    const blob=String(goal.temporality||'')+' '+String(goal.title||'');
    const falseMay=/\bmay\b/i.test(blob)&&!namedCalendarDate(blob,base)&&/-05-01$/.test(goal.date);
    date=falseMay?addDays(base,7):goal.date;
  }else date=addDays(base,7);
  goal.date=date;
  if(!String(goal.temporality||'').trim())goal.temporality=named?calendarTitleFromText(goal.title):'next week';
  return placeOnCalendar({title:goal.title,date,cat:goal.cat||'Goal',goalId:goal.id});
}
function journalNamedDate(text,baseDate){
  const base=baseDate||(typeof logicalDay==='function'?logicalDay():today());
  if(!journalLooksLikePlan(text))return '';
  return namedCalendarDate(text,base);
}
function placeJournalOnCalendar(entry,baseDate){
  if(!entry)return null;
  const txt=journalSourceText(entry);
  if(!txt||!journalLooksLikePlan(txt))return null;
  const named=journalNamedDate(txt,baseDate);
  const date=named||estimateCalendarDate(txt,baseDate);
  if(!date)return null;
  return placeOnCalendar({title:calendarTitleFromText(txt),date,cat:'Journal',journalId:entry.id});
}
function placeReminderOnCalendar(rem,baseDate){
  if(!rem||rem.done||!rem.text)return null;
  const date=rem.dueDate||estimateCalendarDate(rem.temporality||rem.text,baseDate);
  rem.dueDate=date;
  return placeOnCalendar({title:calendarTitleFromText(rem.text),date,cat:'Reminder',reminderId:rem.id});
}
function syncUndatedToCalendar(baseDate){
  if(typeof S==='undefined'||!S)return 0;
  const base=baseDate||(typeof logicalDay==='function'?logicalDay():today());
  S.plan=S.plan||{};
  S.plan.events=Array.isArray(S.plan.events)?S.plan.events:[];
  S.plan.goals=Array.isArray(S.plan.goals)?S.plan.goals:[];
  S.mind=S.mind||{};
  S.mind.journal=Array.isArray(S.mind.journal)?S.mind.journal:[];
  S.mind.reminders=Array.isArray(S.mind.reminders)?S.mind.reminders:[];
  let n=0;
  S.plan.goals.forEach(g=>{
    if(!g||(+g.prog||0)>=100)return;
    const before=S.plan.events.length;
    placeGoalOnCalendar(g,base);
    if(S.plan.events.length>before)n++;
  });
  S.mind.journal.forEach(j=>{
    const before=S.plan.events.length;
    const placed=placeJournalOnCalendar(j,base);
    if(!placed&&j&&j.id)S.plan.events=S.plan.events.filter(e=>!(e&&e.journalId===j.id));
    if(S.plan.events.length>before)n++;
  });
  S.mind.reminders.forEach(r=>{
    const before=S.plan.events.length;
    placeReminderOnCalendar(r,base);
    if(S.plan.events.length>before)n++;
  });
  return n;
}
const normWord=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]/g,'');
const shuf=a=>{const b=Array.isArray(a)?a.slice():[];for(let i=b.length-1;i>0;i--){const j=(Math.random()*(i+1))|0,t=b[i];b[i]=b[j];b[j]=t}return b};

// ==================== STARTUP HELPERS: idle work, SRI-verified lazy scripts, keyed patch, logo ====================
const idle=f=>window.requestIdleCallback?requestIdleCallback(f,{timeout:2000}):setTimeout(f,12); // Safari has no rIC
window.sfPatch=(id,txt)=>{const el=$(id);if(el&&el.textContent!==String(txt))el.textContent=String(txt)};
const loadJS=(u,opts)=>new Promise((ok,no)=>{
  const o=(opts&&typeof opts==='object')?opts:{};
  const tryLoad=(src,integrity,onFail)=>{
    const s=document.createElement('script');
    s.src=src;s.async=true;
    if(integrity&&/^https?:/.test(src)){s.integrity=integrity;s.crossOrigin='anonymous'}
    s.onload=ok;
    s.onerror=()=>{s.remove();onFail()};
    document.head.appendChild(s);
  };
  if(o.localFallback&&!navigator.onLine){
    tryLoad(o.localFallback,'',()=>tryLoad(u,o.integrity,()=>no(new Error('load failed'))));
    return;
  }
  tryLoad(u,o.integrity,()=>{
    if(o.localFallback)tryLoad(o.localFallback,'',()=>no(new Error('load failed')));
    else no(new Error('load failed'));
  });
});
let _three=null; // three.js (~600 KB) loads only when 3D Anatomy is opened, pinned with SHA-384 SRI
const THREE_SRI={
  core:'sha384-CI3ELBVUz9XQO+97x6nwMDPosPR5XvsxW2ua7N1Xeygeh1IxtgqtCkGfQY9WWdHu',
  orbit:'sha384-wagZhIFgY4hD+7awjQjR4e2E294y6J2HSnd8eTNc15ZubTeQeVRZwhQJ+W6hnBsf',
  gltf:'sha384-fljlqkjWlmSFjkESkQvm77heIZpoWmXEOzlCA7kOpGUH+95Zk0yGfQieWM2q136E'
};
const loadThree=()=>_three||(_three=(window.THREE&&THREE.OrbitControls?Promise.resolve():loadJS('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',{integrity:THREE_SRI.core,localFallback:'./vendor/three.min.js'}).then(()=>Promise.all([
  loadJS('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js',{integrity:THREE_SRI.orbit,localFallback:'./vendor/OrbitControls.js'}),
  loadJS('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js',{integrity:THREE_SRI.gltf,localFallback:'./vendor/GLTFLoader.js'})
]))).catch(e=>{_three=null;throw e}));
// Logo: a smith silhouette hammering glowing iron in the cave (original artwork). One source, used everywhere.
const LOGO='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="512" height="512"><defs><radialGradient id="g" cx="47" cy="45" r="36" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffd98a"/><stop offset=".28" stop-color="#ff8f24"/><stop offset=".66" stop-color="#c2410c" stop-opacity=".5"/><stop offset="1" stop-color="#2a1a10" stop-opacity="0"/></radialGradient><clipPath id="c"><rect width="64" height="64" rx="14"/></clipPath></defs><g clip-path="url(#c)"><rect width="64" height="64" fill="#1c130d"/><path d="M5 70V31Q5 4 32 4t27 27v39Z" fill="#2c1d13"/><rect width="64" height="64" fill="url(#g)"/><g fill="#0b0806"><path d="M31 46h27v4h-8l1 4 4 4v4H34v-4l4-4 1-4h-5q-3-1-3-4Z"/><path d="M18 15l1-5 4-2 4 2 1 5-2 3h-6Z"/><path d="M17 21l9-1 4 4-3 10-2 11H14l1-14Z"/><path d="M10 62l5-17h6l-4 17Zm9 0l5-17h6l-2 17Z"/><path d="M26 22l15 2v4L26 29Z"/><path d="M39.200 24.600l2.400-.9 7.600 14.300-2.400.9Z"/><path d="M41 34l12 3-1.600 6-12-3Z"/></g><g fill="#ffe9b8"><rect x="37" y="43" width="18" height="3.500" rx="1.200"/><circle cx="36" cy="35" r="1.200"/><circle cx="56" cy="33" r="1.300"/><circle cx="50" cy="26" r="1"/><circle cx="60" cy="40" r="1"/><circle cx="32" cy="41" r=".9"/></g><path d="M40 42l-6-7M54 42l5-6M46 33l1-7" stroke="#ffc766" stroke-width="1.300" stroke-linecap="round"/></g></svg>');
$('logoMark').src=LOGO;

// ==================== PERSISTENCE (COMPACT LOCALSTORAGE + INDEXEDDB ARCHIVE) ====================
const K='studyforge-v1';
const SCHEMA_VERSION=9;
let S={_schemaVersion:SCHEMA_VERSION,cards:[],docs:[],books:[],lib:[],t:0};
let _sfHadLocalState=false;
try{const r=localStorage.getItem(K);if(r){S=JSON.parse(r);_sfHadLocalState=true}}catch(e){}

function computeWordLvl(w){const avg=(w.r+w.w+w.c)/3;return avg<40?1:avg<65?2:avg<85?3:4}

function normState(){
  delete S._backupBundle; delete S._neuralHeavy;
  const prevVer=+S._schemaVersion||1;
  S._schemaVersion=SCHEMA_VERSION;
  if(prevVer<9){S._migratedFrom=prevVer}
  S.cards=Array.isArray(S.cards)?S.cards:[];
  S.studyUnits=Array.isArray(S.studyUnits)?S.studyUnits:[];
  S.studyUnits=S.studyUnits.filter(u=>u&&typeof u==='object').map(u=>({
    id:u.id||rid(),
    program:String(u.program||'General').trim()||'General',
    year:String(u.year||'Year 1').trim()||'Year 1',
    course:String(u.course||'General').trim()||'General',
    unit:String(u.unit||'Unit 1').trim()||'Unit 1'
  }));
  S.docs=Array.isArray(S.docs)?S.docs:[];
  S.books=Array.isArray(S.books)?S.books:[];
  S.lib=Array.isArray(S.lib)?S.lib:[];
  S.lib.forEach(d=>{if(!d||typeof d!=='object')return;d.program=d.program||'';d.year=d.year||'';d.course=d.course||'';d.unit=d.unit||''});
  S.rd=Object.assign({f:'Lexend',s:20,l:1.85,ls:.04,ws:.12,th:'cream',pdfMode:'orig',contScroll:true,width:'comfort',pdfZoom:1.5,baseWpm:210},S.rd||{});
  S.rd.contScroll=S.rd.contScroll!==false;
  S.rd.baseWpm=Math.max(80,Math.min(500,+S.rd.baseWpm||210));
  S.hub=Object.assign({roll:4,wotd:{},st:{},defs:{},pass:{},last:'',driveSortNotes:true,driveNoteSigs:{}},S.hub||{});
  S.hub.wotd=S.hub.wotd||{};S.hub.st=S.hub.st||{};S.hub.defs=S.hub.defs||{};S.hub.pass=S.hub.pass||{};
  S.hub.driveSortNotes=S.hub.driveSortNotes!==false;
  S.hub.driveNoteSigs=S.hub.driveNoteSigs&&typeof S.hub.driveNoteSigs==='object'?S.hub.driveNoteSigs:{};
  S.tts=Object.assign({
    engine:'browser', ttsModel:'gemini-3.8-flash-lite-tts',
    gemEn:'Aoede', gemFr:'Kore',
    enVoice:'', frVoice:'', autoLang:true, rate:1.05,
    hearMode:'live', locale:'en-CA'
  },S.tts||{});
  if(!S.tts._v6BrowserDefault){S.tts.engine='browser';S.tts._v6BrowserDefault=1}
  if(!S.tts.ttsModel||S.tts.ttsModel==='gemini-2.5-flash-preview-tts')S.tts.ttsModel='gemini-3.8-flash-lite-tts';
  S.sec=Object.assign({pinHash:'',pinSalt:'',pinAlg:'',autoLockMin:15,vault:null,auditChain:[],auditAnchor:'GENESIS',lockdown:false,fullFreeze:false,lockdownReason:'',resetHash:'',resetSalt:''},S.sec||{});
  S.sec.auditChain=Array.isArray(S.sec.auditChain)?S.sec.auditChain:[];
  S.sessions=Array.isArray(S.sessions)?S.sessions:[];
  S.labs=Array.isArray(S.labs)?S.labs:[];
  S.models3d=Array.isArray(S.models3d)?S.models3d:[];
  S.unity=Object.assign({eyeUrl:'',anatUrl:''},S.unity||{});
  // Unified Anki Word Database (migrate from older S.mind.words if present)
  S.words=Array.isArray(S.words)?S.words:[];
  if(S.mind&&Array.isArray(S.mind.words)&&S.mind.words.length&&!S.words.length){
    S.mind.words.forEach(w=>S.words.push({
      id:w.id||rid(), word:w.w||w.word||'', lang:w.lang||'en', note:w.note||'',
      src:w.src||'Written', r:w.r?.s??40, w:w.wr?.s??40, c:w.c?.s??40,
      lvl:1, ease:2.5, int:0, reps:0, due:0, misses:0, lastSeen:Date.now()
    }));
  }
  S.words.forEach(w=>{
    w.r=Number.isFinite(w.r)?w.r:40; w.w=Number.isFinite(w.w)?w.w:40; w.c=Number.isFinite(w.c)?w.c:40;
    w.ease=w.ease||2.5; w.int=w.int||0; w.reps=w.reps||0; w.due=w.due||0; w.misses=w.misses||0;
    w.lvl=computeWordLvl(w);
  });
  S.mind=S.mind||{};
  S.mind.focus=S.mind.focus||{};
  S.mind.journal=Array.isArray(S.mind.journal)?S.mind.journal:[];
  S.mind.echoes=Array.isArray(S.mind.echoes)?S.mind.echoes:[];
  S.mind.photos=Array.isArray(S.mind.photos)?S.mind.photos:[];
  S.mind.drivePhotoUrl=S.mind.drivePhotoUrl||'';
  S.mind.milestones=Array.isArray(S.mind.milestones)?S.mind.milestones:[];
  S.mind.milestoneLedger=Array.isArray(S.mind.milestoneLedger)?S.mind.milestoneLedger:[];
  S.mind.reminders=Array.isArray(S.mind.reminders)?S.mind.reminders:[];
  S.mind.rev=S.mind.rev||{};
  S.mind.wlang=S.mind.wlang||'both';
  S.mind.spellStats=S.mind.spellStats||{ok:0,tot:0};
  S.mind.readScores=Array.isArray(S.mind.readScores)?S.mind.readScores:[];
  S.mind.eyeBest=S.mind.eyeBest||{sessions:0,hits:0,acc:0};
  // Plan & Goals
  S.plan=S.plan||{};
  S.plan.events=Array.isArray(S.plan.events)?S.plan.events:[];
  S.plan.goals=Array.isArray(S.plan.goals)?S.plan.goals:[];
  S.plan.goals.forEach(g=>{g.temporality=g.temporality||'';g.cat=g.cat||'Academic';g.prog=+g.prog||0});
  S.plan.courses=Array.isArray(S.plan.courses)?S.plan.courses:[];
  S.plan.transcripts=Array.isArray(S.plan.transcripts)?S.plan.transcripts:[];
  S.me=Object.assign({bg:'',companion:(window.SFCatalog&&SFCatalog.companionDefault?SFCatalog.companionDefault():'adhd')},S.me||{});
  if(!/^(adhd|general|study)$/.test(S.me.companion||''))S.me.companion=(window.SFCatalog&&SFCatalog.companionDefault?SFCatalog.companionDefault():'adhd');
  S.mind.wins=Array.isArray(S.mind.wins)?S.mind.wins:[];
  S.mind.badges=S.mind.badges||{};
  S.finance=Object.assign({cash:0,invested:0,monthlyBudget:1500,spent:0,savingsGoal:5000,savingsSaved:0,tx:[],cats:{},holdings:[],history:[],researchNote:'',recommendations:null,tab:'budget'},S.finance||{});
  S.finance.holdings=Array.isArray(S.finance.holdings)?S.finance.holdings:[];
  S.finance.tx=Array.isArray(S.finance.tx)?S.finance.tx:[];
  S.finance.history=Array.isArray(S.finance.history)?S.finance.history:[];
  S.finance.cats=S.finance.cats&&typeof S.finance.cats==='object'?S.finance.cats:{};
  S.brain=Object.assign({policy:{},brief:null,proposals:[],appliedEvo:[],cardGenMatrix:null,neuralNet:null,behavior:null,decisionLedger:[],searchPriors:{},diagErrors:[]},S.brain||{});
  S.cardRules=typeof S.cardRules==='string'?S.cardRules:'';
  S.brain.cardGenMatrix=S.brain.cardGenMatrix&&typeof S.brain.cardGenMatrix==='object'?S.brain.cardGenMatrix:null;
  S.brain.neuralNet=S.brain.neuralNet&&typeof S.brain.neuralNet==='object'?S.brain.neuralNet:null;
  S.brain.behavior=S.brain.behavior&&typeof S.brain.behavior==='object'?S.brain.behavior:null;
  S.brain.decisionLedger=Array.isArray(S.brain.decisionLedger)?S.brain.decisionLedger:[];
  S.brain.searchPriors=Object.assign({counterEvidence:1.0,failureModes:1.0,numericBounds:1.0,prerequisites:1.0},S.brain.searchPriors&&typeof S.brain.searchPriors==='object'?S.brain.searchPriors:{});
  S.brain.diagErrors=Array.isArray(S.brain.diagErrors)?S.brain.diagErrors.slice(-30):[];
  S.brain.policy=Object.assign({spacingMod:1.0,wordHuntPlant:2,defaultFocusMin:25,eyeSpeed:1.0,eyeSize:20,dailyProblemGoal:3,promptRules:''},S.brain.policy||{});
  S.brain.journalFeedback=Array.isArray(S.brain.journalFeedback)?S.brain.journalFeedback:[];
  S.brain.policy.dailyProblemGoal=Math.max(1,Math.min(15,+S.brain.policy.dailyProblemGoal||3));
  S.brain.proposals=Array.isArray(S.brain.proposals)?S.brain.proposals:[];
  S.brain.appliedEvo=Array.isArray(S.brain.appliedEvo)?S.brain.appliedEvo:[];
  // Adaptive multi-source Problems & Code Sandbox state (silent rating + matrix pointers)
  S.problems=Object.assign({activeTrack:'math',activeUnit:'all',intertwine:false,tracks:{},daily:{},customQueue:[],savedConcepts:[],roadmapProgress:{},qaDb:[],matrixPointers:[],seenIds:[],hist:[]},S.problems||{});
  S.problems.roadmapProgress=S.problems.roadmapProgress&&typeof S.problems.roadmapProgress==='object'?S.problems.roadmapProgress:{};
  S.problems.qaDb=Array.isArray(S.problems.qaDb)?S.problems.qaDb:[];
  S.problems.tracks=S.problems.tracks&&typeof S.problems.tracks==='object'?S.problems.tracks:{};
  ['math','chem','phys','eng','mcat','code'].forEach(tk=>{
    const prev=S.problems.tracks[tk]||{};
    S.problems.tracks[tk]=Object.assign({lvl:2,rating:1050,streak:0,solved:0,attempted:0,weakUnits:[],avgSec:0},prev);
    S.problems.tracks[tk].weakUnits=Array.isArray(S.problems.tracks[tk].weakUnits)?S.problems.tracks[tk].weakUnits:[];
  });
  S.problems.daily=S.problems.daily&&typeof S.problems.daily==='object'?S.problems.daily:{};
  S.problems.customQueue=Array.isArray(S.problems.customQueue)?S.problems.customQueue:[];
  S.problems.savedConcepts=Array.isArray(S.problems.savedConcepts)?S.problems.savedConcepts:[];
  S.problems.matrixPointers=Array.isArray(S.problems.matrixPointers)?S.problems.matrixPointers:[];
  S.problems.seenIds=Array.isArray(S.problems.seenIds)?S.problems.seenIds:[];
  S.problems.hist=Array.isArray(S.problems.hist)?S.problems.hist:[];
  S.uiLang=(S.uiLang=='fr')?'fr':'en';
  S.cards.forEach(c=>{c.program=c.program||'General';c.year=c.year||'Year 1';c.course=c.course||c.deck||'General';c.unit=c.unit||'Unit 1';c.lapses=c.lapses||0;c.leech=!!c.leech;c.confHist=Array.isArray(c.confHist)?c.confHist:[];c.timeHist=Array.isArray(c.timeHist)?c.timeHist:[];c.avgSec=+c.avgSec||0;c.aiExplain=c.aiExplain||'';c.aiMnemonic=c.aiMnemonic||''});
  S.books.forEach(b=>{b.page=+b.page||0;b.pages=+b.pages||0;b.log=Array.isArray(b.log)?b.log:[];b.st=b.st||(b.fin?'done':'read')});
  applyApprovedEvos();
  if(typeof syncUndatedToCalendar==='function')syncUndatedToCalendar();
}
// Expansion placeholder registry for external/future tabs, 3D subjects, and problem sources
window.SFModules=window.SFModules||{tabs:[],models:[],problems:[],registerTab(m){if(m&&m.id)this.tabs.push(m)},registerModel(m){if(m&&m.id)this.models.push(m)},registerProblem(m){if(m&&m.track)this.problems.push(m)}};
function applyApprovedEvos(){
  let el=document.getElementById('sfEvoCss');
  const css=(S.brain&&S.brain.appliedEvo||[]).filter(x=>x.kind=='css'&&x.code).map(x=>x.code).join('\n');
  if(css){
    if(!el){el=document.createElement('style');el.id='sfEvoCss';document.head.appendChild(el)}
    el.textContent=css;
  }else if(el)el.remove();
}
normState();

// IndexedDB ('sf' / 't') + cached connection + serialized heavy writes + High-Capacity Sharded Store
window.sfLogBgError=(area,err)=>{try{S.brain=S.brain||{};S.brain.diagErrors=Array.isArray(S.brain.diagErrors)?S.brain.diagErrors:[];S.brain.diagErrors.push({ts:Date.now(),area:String(area||'bg').slice(0,32),msg:String((err&&err.message)||err||'error').slice(0,140)});if(S.brain.diagErrors.length>30)S.brain.diagErrors=S.brain.diagErrors.slice(-30)}catch(_){}};
let _idbConn=null;
const idb=()=>{
  if(_idbConn)return _idbConn;
  _idbConn=new Promise((ok,no)=>{
    try{
      const r=indexedDB.open('sf',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('t');
      r.onsuccess=()=>{
        const db=r.result;
        db.onclose=()=>{_idbConn=null};
        db.onversionchange=()=>{try{db.close()}catch(_){}_idbConn=null};
        ok(db);
      };
      r.onerror=()=>{_idbConn=null;no(r.error)};
    }catch(err){_idbConn=null;no(err)}
  });
  return _idbConn;
};
const tget=async k=>{try{const d=await idb();return await new Promise(ok=>{const q=d.transaction('t').objectStore('t').get(k);q.onsuccess=()=>ok(q.result);q.onerror=()=>ok(null)})}catch(e){return null}};
const tgetChecked=async k=>{try{const d=await idb();return await new Promise(ok=>{const q=d.transaction('t').objectStore('t').get(k);q.onsuccess=()=>ok({ok:true,value:q.result});q.onerror=()=>ok({ok:false,value:null})})}catch(e){return {ok:false,value:null}}};
const tput=async(k,v)=>{try{const d=await idb();return await new Promise((ok,no)=>{const q=d.transaction('t','readwrite').objectStore('t').put(v,k);q.onsuccess=ok;q.onerror=()=>no(q.error)})}catch(e){}};
const tputStrict=async(k,v)=>{const d=await idb();return await new Promise((ok,no)=>{const q=d.transaction('t','readwrite').objectStore('t').put(v,k);q.onsuccess=ok;q.onerror=()=>no(q.error||new Error('write failed'))})};
const tdel=async k=>{try{const d=await idb();return await new Promise(ok=>{const q=d.transaction('t','readwrite').objectStore('t').delete(k);q.onsuccess=ok;q.onerror=ok})}catch(e){}};
const tdelStrict=async k=>{const d=await idb();return await new Promise((ok,no)=>{const q=d.transaction('t','readwrite').objectStore('t').delete(k);q.onsuccess=ok;q.onerror=()=>no(q.error||new Error('write failed'))})};

const PAGE_CHUNK_SIZE=100;
const CARD_SHARD_SIZE=2500;
async function tputPages(docId,pages){
  const arr=Array.isArray(pages)?pages:[String(pages||'')];
  if(arr.length<=PAGE_CHUNK_SIZE)return tput(docId,arr);
  try{
    const d=await idb();
    const chunks=Math.ceil(arr.length/PAGE_CHUNK_SIZE);
    await new Promise((ok,no)=>{
      const tx=d.transaction('t','readwrite'), st=tx.objectStore('t');
      st.put({__chunked:1,totalPages:arr.length,chunks,chunkSize:PAGE_CHUNK_SIZE},docId);
      for(let ci=0;ci<chunks;ci++){
        st.put(arr.slice(ci*PAGE_CHUNK_SIZE,(ci+1)*PAGE_CHUNK_SIZE),`pgchunk_${docId}_${ci}`);
      }
      tx.oncomplete=ok;tx.onerror=()=>no(tx.error);
    });
  }catch(e){}
}
async function tputPagesStrict(docId,pages){
  const arr=Array.isArray(pages)?pages:[String(pages||'')];
  if(arr.length<=PAGE_CHUNK_SIZE)return tputStrict(docId,arr);
  const d=await idb();
  const chunks=Math.ceil(arr.length/PAGE_CHUNK_SIZE);
  await new Promise((ok,no)=>{
    const tx=d.transaction('t','readwrite'), st=tx.objectStore('t');
    st.put({__chunked:1,totalPages:arr.length,chunks,chunkSize:PAGE_CHUNK_SIZE},docId);
    for(let ci=0;ci<chunks;ci++){
      st.put(arr.slice(ci*PAGE_CHUNK_SIZE,(ci+1)*PAGE_CHUNK_SIZE),`pgchunk_${docId}_${ci}`);
    }
    tx.oncomplete=ok;tx.onerror=()=>no(tx.error||new Error('write failed'));
  });
}
async function tgetPages(docId){
  const head=await tget(docId);
  if(!head)return [];
  if(Array.isArray(head))return head;
  if(head&&head.__chunked&&head.chunks>0){
    try{
      const d=await idb();
      return await new Promise(ok=>{
        const tx=d.transaction('t','readonly'), st=tx.objectStore('t');
        const parts=new Array(head.chunks);
        let left=head.chunks;
        for(let ci=0;ci<head.chunks;ci++){
          const req=st.get(`pgchunk_${docId}_${ci}`);
          req.onsuccess=()=>{parts[ci]=Array.isArray(req.result)?req.result:[];if(--left===0)ok([].concat(...parts))};
          req.onerror=()=>{parts[ci]=[];if(--left===0)ok([].concat(...parts))};
        }
      });
    }catch(e){return []}
  }
  return [];
}
async function tgetPageChunk(docId,pageIdx){
  const head=await tget(docId);
  if(!head)return {pages:[],offset:0,total:0};
  if(Array.isArray(head))return {pages:head,offset:0,total:head.length};
  if(head&&head.__chunked){
    const cs=head.chunkSize||PAGE_CHUNK_SIZE;
    const ci=Math.max(0,Math.min(head.chunks-1,Math.floor((+pageIdx||0)/cs)));
    const arr=(await tget(`pgchunk_${docId}_${ci}`))||[];
    return {pages:arr,offset:ci*cs,total:head.totalPages||arr.length};
  }
  return {pages:[],offset:0,total:0};
}
async function tdelPages(docId){
  const head=await tget(docId);
  if(head&&head.__chunked&&head.chunks>0){
    try{
      const d=await idb();
      await new Promise(ok=>{
        const tx=d.transaction('t','readwrite'), st=tx.objectStore('t');
        st.delete(docId);
        for(let ci=0;ci<head.chunks;ci++)st.delete(`pgchunk_${docId}_${ci}`);
        tx.oncomplete=ok;tx.onerror=ok;
      });
      return;
    }catch(e){}
  }
  await tdel(docId);
}
let _cardsDirtySeq=0, _cardsSliceRev='', _cardsHotCache=null;
let _heavyDirtySeq=0, _persistChain=Promise.resolve();
const markCardsDirty=()=>{_cardsDirtySeq++;_heavyDirtySeq++};
const markHeavyDirty=()=>{_heavyDirtySeq++};
async function exportBackupObject(opts){
  // A failed IndexedDB read leaves cards, books, and neural history unloaded.
  // Exporting that partial memory would replace a durable backup with an empty copy.
  if(!_idbHydrated||_idbHydrateFailed)throw new Error('Local study history is not fully loaded yet.');
  const includeMedia=!opts||opts.includeMedia!==false;
  const clone=Object.assign({},S);
  delete clone._backupBundle;delete clone._neuralHeavy;
  const bundle={
    v:1,
    ts:Date.now(),
    neuralHeavy:(window.SFNeuralNet&&SFNeuralNet.exportHeavyState)?SFNeuralNet.exportHeavyState():null,
    docPages:{},docInk:{},docImgs:{},ioImgs:{},photos:{}
  };
  if(includeMedia){
    const libs=Array.isArray(S.lib)?S.lib:[];
    for(let i=0;i<libs.length;i++){
      const id=libs[i]&&libs[i].id;if(!id)continue;
      const pgs=await tgetPages(id);if(Array.isArray(pgs)&&pgs.length)bundle.docPages[id]=pgs;
      const ink=await tget('ink_'+id);if(ink)bundle.docInk[id]=ink;
      const imgs=await tget(id+'_imgs');if(imgs)bundle.docImgs[id]=imgs;
    }
    const seenIo=new Set(),cards=Array.isArray(S.cards)?S.cards:[];
    for(let i=0;i<cards.length;i++){
      const k=cards[i]&&cards[i].io&&cards[i].io.img;
      if(k&&typeof k==='string'&&!seenIo.has(k)){seenIo.add(k);const im=await tget(k);if(im)bundle.ioImgs[k]=im}
    }
    const phs=(S.mind&&Array.isArray(S.mind.photos))?S.mind.photos:[];
    for(let i=0;i<phs.length;i++){
      const pid=phs[i]&&(phs[i].id||phs[i]);
      if(pid&&typeof pid==='string'){const ph=await tget('photo_'+pid);if(ph)bundle.photos[pid]=ph}
    }
  }
  clone._backupBundle=bundle;
  return clone;
}
async function snapshotHeavyStore(){
  const heavyRead=await tgetChecked('__sf_heavy');
  if(!heavyRead.ok)return {ok:false,heavy:null,shards:[]};
  const heavy=heavyRead.value;
  const shards=[];
  const n=heavy&&typeof heavy==='object'?(+heavy.cardShards||0):0;
  for(let si=0;si<n;si++){
    const shRead=await tgetChecked(`__sf_cards_s${si}`);
    if(!shRead.ok)return {ok:false,heavy:null,shards:[]};
    shards.push(shRead.value);
  }
  return {ok:true,heavy,shards};
}
async function rewriteHeavyStore(snap){
  if(!snap||!snap.ok)return;
  const curRead=await tgetChecked('__sf_heavy');
  if(!curRead.ok)throw new Error('Could not read local study history before rollback');
  const cur=curRead.value;
  const extra=Math.max(cur&&(+cur.cardShards||0)||0, snap.shards.length);
  // Card shards and __sf_heavy must land together. Separate writes can leave live
  // cards beside backup books if a later metadata write fails.
  const d=await idb();
  await new Promise((ok,no)=>{
    const tx=d.transaction('t','readwrite'), st=tx.objectStore('t');
    for(let si=0;si<snap.shards.length;si++){
      if(snap.shards[si]!=null)st.put(snap.shards[si],`__sf_cards_s${si}`);
      else st.delete(`__sf_cards_s${si}`);
    }
    for(let si=snap.shards.length;si<extra;si++)st.delete(`__sf_cards_s${si}`);
    if(snap.heavy)st.put(snap.heavy,'__sf_heavy');
    else st.delete('__sf_heavy');
    tx.oncomplete=ok;tx.onerror=()=>no(tx.error||new Error('write failed'));
  });
}
function heavyCardIds(shards){
  const ids=[];
  (Array.isArray(shards)?shards:[]).forEach(sh=>{
    (Array.isArray(sh)?sh:[]).forEach(c=>{if(c&&c.id)ids.push(c.id)});
  });
  return ids;
}
function heavyBookIds(heavy){
  return (heavy&&Array.isArray(heavy.books)?heavy.books:[]).map(b=>b&&b.id).filter(Boolean);
}
async function heavySnapshotRestored(snap){
  if(!snap||!snap.ok)return false;
  const cur=await snapshotHeavyStore();
  if(!cur.ok)return false;
  // persistHeavyToIdb rebuilds __sf_heavy from memory, so S.t or other metadata
  // can drift even when live cards, books, and cardShards were written back.
  const snapShards=snap.heavy&&typeof snap.heavy==='object'?(+snap.heavy.cardShards||snap.shards.length):snap.shards.length;
  const curShards=cur.heavy&&typeof cur.heavy==='object'?(+cur.heavy.cardShards||cur.shards.length):cur.shards.length;
  if(curShards!==snapShards||cur.shards.length!==snap.shards.length)return false;
  if(JSON.stringify(heavyCardIds(cur.shards))!==JSON.stringify(heavyCardIds(snap.shards)))return false;
  if(JSON.stringify(heavyBookIds(cur.heavy))!==JSON.stringify(heavyBookIds(snap.heavy)))return false;
  const extraRead=await tgetChecked(`__sf_cards_s${snap.shards.length}`);
  if(!extraRead.ok||extraRead.value!=null)return false;
  return true;
}
async function restoreHeavySnapshot(snap){
  if(!snap||!snap.ok)return;
  let lastErr=null;
  // A single aborted rewrite can leave IndexedDB on the backup. Retry until the
  // pre-restore cards, books, and cardShards are durable again.
  for(let attempt=0;attempt<8;attempt++){
    try{
      await rewriteHeavyStore(snap);
      if(await heavySnapshotRestored(snap))return;
      lastErr=new Error('Rollback did not restore the pre-restore study history');
    }catch(e){lastErr=e}
    await Promise.resolve();
  }
  throw lastErr||new Error('could not restore previous study history');
}
async function quarantineDurableLiveWritten(quarantine){
  // Matching counts are not enough: leftover backup __sf_heavy can have the same
  // card and book totals as the live snapshot. Clear quarantine only after the
  // durable store actually holds the quarantined live card and book ids.
  const qHeavy=quarantine&&quarantine.heavy;
  if(!qHeavy||typeof qHeavy!=='object')return false;
  const cur=await snapshotHeavyStore();
  if(!cur.ok||!cur.heavy)return false;
  const qShards=Array.isArray(quarantine.shards)?quarantine.shards:[];
  const expectCards=heavyCardIds(qShards);
  const expectBooks=heavyBookIds(qHeavy);
  const gotCards=heavyCardIds(cur.shards);
  const gotBooks=heavyBookIds(cur.heavy);
  if(expectCards.length!==gotCards.length||expectBooks.length!==gotBooks.length)return false;
  const cardSet=new Set(gotCards), bookSet=new Set(gotBooks);
  if(expectCards.some(id=>!cardSet.has(id))||expectBooks.some(id=>!bookSet.has(id)))return false;
  return true;
}
async function liveSnapshotDurable(snap){
  try{return !!(snap&&snap.ok&&await heavySnapshotRestored(snap))}catch(_){return false}
}
async function quarantineUnrestoredBackup(snap){
  // If the live snapshot cannot be written back, hide the leftover backup so the
  // next hydrate cannot reload it as if restore had succeeded.
  const marker={t:Date.now(),heavy:snap&&snap.ok?snap.heavy:null,shards:snap&&snap.ok?snap.shards:[]};
  let marked=false;
  try{await tputStrict('__sf_restore_quarantine',marker);marked=true}catch(_){}
  if(!marked){
    // Live rollback writes may have failed, so leftover __sf_heavy is the backup.
    // Keep that store if the live snapshot is already durable. Otherwise write the
    // live snapshot back, or save it on a fallback key the next boot can reload.
    if(await liveSnapshotDurable(snap))return;
    try{
      if(snap&&snap.ok){
        await rewriteHeavyStore(snap);
        if(await liveSnapshotDurable(snap))return;
      }
    }catch(_){}
    try{
      await persistHeavyToIdb(true);
      if(await liveSnapshotDurable(snap))return;
    }catch(_){}
    try{
      await tputStrict('__sf_restore_live',marker);
    }catch(_){}
    // A failed marker write must not delete __sf_heavy or rewrite shards. Hydrate
    // reloads the fallback live snapshot when that write landed.
    return;
  }
  try{
    const curRead=await tgetChecked('__sf_heavy');
    const cur=curRead.ok?curRead.value:null;
    const extra=Math.max(cur&&(+cur.cardShards||0)||0, snap&&snap.ok?snap.shards.length:0, 1);
    const d=await idb();
    await new Promise((ok,no)=>{
      const tx=d.transaction('t','readwrite'), st=tx.objectStore('t');
      if(snap&&snap.ok){
        for(let si=0;si<snap.shards.length;si++){
          if(snap.shards[si]!=null)st.put(snap.shards[si],`__sf_cards_s${si}`);
          else st.delete(`__sf_cards_s${si}`);
        }
      }
      for(let si=(snap&&snap.ok?snap.shards.length:0);si<extra+2;si++)st.delete(`__sf_cards_s${si}`);
      st.delete('__sf_heavy');
      tx.oncomplete=ok;tx.onerror=()=>no(tx.error||new Error('write failed'));
    });
  }catch(_){}
}
async function rememberMediaKey(prevMedia,key){
  if(prevMedia.has(key))return;
  const read=await tgetChecked(key);
  // tget returns null for both a missing key and a failed read. A failed media
  // read must not look missing, or rollback would delete unread durable media.
  if(!read.ok)throw new Error('Could not read local media before restore');
  prevMedia.set(key,read.value);
}
async function rememberDocPages(prevMedia,id){
  await rememberMediaKey(prevMedia,id);
  const head=prevMedia.get(id);
  if(head&&head.__chunked&&head.chunks>0){
    for(let ci=0;ci<head.chunks;ci++)await rememberMediaKey(prevMedia,`pgchunk_${id}_${ci}`);
  }
}
async function restoreMediaSnapshot(prevMedia){
  for(const [key,value] of prevMedia.entries()){
    if(value==null)await tdelStrict(key);
    else await tputStrict(key,value);
  }
}
async function restoreBackupObject(rawObj){
  const bundle=(rawObj&&rawObj._backupBundle&&typeof rawObj._backupBundle==='object')?rawObj._backupBundle:null;
  const legacyHeavy=(!bundle&&rawObj&&rawObj._neuralHeavy&&typeof rawObj._neuralHeavy==='object')?rawObj._neuralHeavy:null;
  const clean=Object.assign({},rawObj);
  delete clean._backupBundle;delete clean._neuralHeavy;
  const prev=S;
  const prevNeural=(window.SFNeuralNet&&SFNeuralNet.exportHeavyState)?SFNeuralNet.exportHeavyState():null;
  let prevLs=null, hadLs=false;
  try{prevLs=localStorage.getItem(K);hadLs=prevLs!=null}catch(_){}
  const prevHydrated=_idbHydrated, prevHydrateFailed=_idbHydrateFailed;
  const prevRecovery=await tget('__sf_state_backup');
  let heavySnap=null;
  const prevMedia=new Map();
  // Block flush while the backup is only in memory. A pending save during the
  // forced persist must not write that unrestored backup to localStorage.
  _restorePending=true;
  try{
    // Finish any persist that started on the live snapshot before swapping memory.
    try{await _persistChain}catch(_){}
    heavySnap=await snapshotHeavyStore();
    // An unreadable pre-restore snapshot cannot be rewritten later. Do not overwrite
    // IndexedDB, including when restore is recovering a failed hydrate.
    if(!heavySnap.ok)throw new Error('Could not read local study history before restore');
    S=clean;normState();
    const nh=(bundle&&bundle.neuralHeavy)||legacyHeavy;
    if(nh&&window.SFNeuralNet&&SFNeuralNet.hydrateHeavyState){
      SFNeuralNet.hydrateHeavyState(nh,true);
    }
    // Persist the restored snapshot before media writes. A failed forced write must
    // not leave memory on the backup while later saves stay locked.
    await persistHeavyToIdb(true);
    if(bundle){
      for(const [id,pgs] of Object.entries(bundle.docPages||{})){
        if(!Array.isArray(pgs))continue;
        await rememberDocPages(prevMedia,id);
        if(pgs.length>PAGE_CHUNK_SIZE){
          const chunks=Math.ceil(pgs.length/PAGE_CHUNK_SIZE);
          for(let ci=0;ci<chunks;ci++)await rememberMediaKey(prevMedia,`pgchunk_${id}_${ci}`);
        }
        await tputPagesStrict(id,pgs);
      }
      for(const [id,ink] of Object.entries(bundle.docInk||{})){if(ink){await rememberMediaKey(prevMedia,'ink_'+id);await tputStrict('ink_'+id,ink)}}
      for(const [id,imgs] of Object.entries(bundle.docImgs||{})){if(imgs){await rememberMediaKey(prevMedia,id+'_imgs');await tputStrict(id+'_imgs',imgs)}}
      for(const [k,im] of Object.entries(bundle.ioImgs||{})){if(im){await rememberMediaKey(prevMedia,k);await tputStrict(k,im)}}
      for(const [pid,ph] of Object.entries(bundle.photos||{})){if(ph){await rememberMediaKey(prevMedia,'photo_'+pid);await tputStrict('photo_'+pid,ph)}}
    }
    save();
    return {restoredHeavy:!!nh,docPagesCount:bundle?Object.keys(bundle.docPages||{}).length:0};
  }catch(err){
    S=prev;
    if(prevNeural&&window.SFNeuralNet&&SFNeuralNet.hydrateHeavyState)SFNeuralNet.hydrateHeavyState(prevNeural,true);
    _idbHydrated=prevHydrated;
    _idbHydrateFailed=prevHydrateFailed;
    try{if(hadLs)localStorage.setItem(K,prevLs);else localStorage.removeItem(K)}catch(_){}
    // A forced persist or an in-flight write may already have stored the backup.
    // Put the pre-restore heavy state and card shards back before reporting failure.
    try{await _persistChain}catch(_){}
    let rollbackErr=null;
    try{await restoreHeavySnapshot(heavySnap)}catch(e){
      rollbackErr=e;
      try{await persistHeavyToIdb(true)}catch(_){}
      try{
        if(heavySnap&&heavySnap.ok){
          for(let si=heavySnap.shards.length;;si++){
            const extraRead=await tgetChecked(`__sf_cards_s${si}`);
            if(!extraRead.ok||extraRead.value==null)break;
            await tdelStrict(`__sf_cards_s${si}`);
          }
        }
        if(heavySnap&&heavySnap.ok&&await heavySnapshotRestored(heavySnap))rollbackErr=null;
      }catch(_){}
      if(rollbackErr){
        await quarantineUnrestoredBackup(heavySnap);
        try{
          if(heavySnap&&heavySnap.ok&&await heavySnapshotRestored(heavySnap))rollbackErr=null;
        }catch(_){}
      }
    }
    try{await restoreMediaSnapshot(prevMedia)}catch(e){if(!rollbackErr)rollbackErr=e}
    if(prevRecovery)try{await tputStrict('__sf_state_backup',prevRecovery)}catch(e){if(!rollbackErr)rollbackErr=e}
    // A swallowed rollback would report the original restore error while durable
    // cards, books, or media stayed mixed or unrestored.
    if(rollbackErr)throw new Error(((err&&err.message)||'Restore failed')+'; could not restore previous study history');
    throw err;
  }finally{
    _restorePending=false;
  }
}
window.SFStorage={PAGE_CHUNK_SIZE,CARD_SHARD_SIZE,tputPages,tgetPages,tgetPageChunk,tdelPages,markCardsDirty,markHeavyDirty,exportBackupObject,restoreBackupObject,flushPromise:()=>_persistChain};

// Saves are coalesced (~400 ms, and always on hide/close).
// Full 10,000+ cards, 500+ books (250,000+ pages), 10,000+ note pages, journal, sessions & passages live in IndexedDB
// so localStorage['studyforge-v1'] stays well under ~1.8 MB regardless of library size.
let _sv=0, _idbHydrated=false, _idbHydrateFailed=false, _restorePending=false;

function persistHeavyToIdb(force){
  // A failed IndexedDB read leaves durable cards, books, and neural history unloaded.
  // Later saves must not replace that unread store with partial memory.
  if(_idbHydrateFailed&&!force)return _persistChain;
  // A restore holds the backup in memory before it is durable. A non-forced persist
  // that starts now would write that unrestored backup into IndexedDB.
  if(_restorePending&&!force)return _persistChain;
  const doPersist=async()=>{
    try{
      const d=await idb();
      const cards=Array.isArray(S.cards)?S.cards:[];
      const cardShards=Math.ceil(cards.length/CARD_SHARD_SIZE);
      await new Promise((ok,no)=>{
        const tx=d.transaction('t','readwrite'), st=tx.objectStore('t');
        st.put({
          journal:(S.mind&&S.mind.journal)||[],
          sessions:S.sessions||[],
          probHist:(S.problems&&S.problems.hist)||[],
          probQa:(S.problems&&S.problems.qaDb)||[],
          pass:(S.hub&&S.hub.pass)||{},
          defs:(S.hub&&S.hub.defs)||{},
          brief:(S.brain&&S.brain.brief)||null,
          neuralHeavy:(window.SFNeuralNet&&SFNeuralNet.exportHeavyState)?SFNeuralNet.exportHeavyState():null,
          behaviorFull:(S.brain&&S.brain.behavior)||null,
          decisionLedger:(S.brain&&Array.isArray(S.brain.decisionLedger))?S.brain.decisionLedger.slice(-500):[],
          books:Array.isArray(S.books)?S.books:[],
          lib:Array.isArray(S.lib)?S.lib:[],
          cardShards,
          cardCount:cards.length,
          t:S.t||Date.now()
        },'__sf_heavy');
        for(let si=0;si<cardShards;si++){
          st.put(cards.slice(si*CARD_SHARD_SIZE,(si+1)*CARD_SHARD_SIZE),`__sf_cards_s${si}`);
        }
        tx.oncomplete=ok;tx.onerror=()=>no(tx.error);
      });
      // A forced write is the backup-restore path. Once it lands, later saves may persist again.
      if(force){_idbHydrateFailed=false;_idbHydrated=true}
    }catch(err){
      if(window.sfLogBgError)sfLogBgError('idb-persist',err);
      // A swallowed forced write would look like a successful restore while flush stayed locked.
      if(force)throw err;
    }
  };
  _persistChain=_persistChain.then(doPersist,doPersist);
  return _persistChain;
}

const buildCompactLsPayload=()=>{
  const d=logicalDay();
  const clone=Object.assign({},S);
  delete clone._backupBundle;delete clone._neuralHeavy;
  const H=Object.assign({},S.hub||{});
  if(H.pass&&Object.keys(H.pass).length>1){
    const slimPass={};if(H.pass[d])slimPass[d]=H.pass[d];
    H.pass=slimPass;
  }
  if(H.defs){
    const dk=Object.keys(H.defs);
    if(dk.length>30){
      const slimDefs={};
      dk.slice(-30).forEach(k=>{slimDefs[k]=H.defs[k]});
      H.defs=slimDefs;
    }
  }
  if(H.driveNoteSigs&&Object.keys(H.driveNoteSigs).length>200){
    const sk=Object.keys(H.driveNoteSigs), slimSigs={};
    sk.slice(-200).forEach(k=>{slimSigs[k]=H.driveNoteSigs[k]});
    H.driveNoteSigs=slimSigs;
  }
  clone.hub=H;
  if(Array.isArray(S.cards)&&S.cards.length>900){
    const c0=S.cards[0], cL=S.cards[S.cards.length-1];
    const rev=`${S.cards.length}|${_cardsDirtySeq}|${(c0&&c0.id)||''}:${(c0&&c0.due)||0}|${(cL&&cL.id)||''}:${(cL&&cL.due)||0}`;
    if(rev!==_cardsSliceRev||!Array.isArray(_cardsHotCache)){
      const now=Date.now();
      _cardsHotCache=S.cards.slice().sort((a,b)=>((a.due||0)<=now?0:1)-((b.due||0)<=now?0:1)||(+a.due||0)-(+b.due||0)).slice(0,900).map(c=>{
        if(!c.aiExplain&&!c.aiMnemonic&&(!c.confHist||c.confHist.length<=4))return c;
        return Object.assign({},c,{aiExplain:'',aiMnemonic:'',confHist:(c.confHist||[]).slice(-4),timeHist:(c.timeHist||[]).slice(-4)});
      });
      _cardsSliceRev=rev;
    }
    clone.cards=_cardsHotCache;
    clone._cardsTotal=S.cards.length;
  }
  if(Array.isArray(S.books)&&S.books.length>80){
    clone.books=S.books.slice(-80).map(b=>Array.isArray(b.log)&&b.log.length>5?Object.assign({},b,{log:b.log.slice(-5)}):b);
    clone._booksTotal=S.books.length;
  }
  if(Array.isArray(S.lib)&&S.lib.length>120){
    clone.lib=S.lib.slice(-120).map(doc=>Array.isArray(doc.hl)&&doc.hl.length>8?Object.assign({},doc,{hl:doc.hl.slice(-8)}):doc);
    clone._libTotal=S.lib.length;
  }
  if(S.mind){
    const M=Object.assign({},S.mind);
    if(Array.isArray(M.journal)&&M.journal.length>25)M.journal=M.journal.slice(-25);
    if(Array.isArray(M.milestoneLedger)&&M.milestoneLedger.length>60)M.milestoneLedger=M.milestoneLedger.slice(-60);
    clone.mind=M;
  }
  if(Array.isArray(clone.sessions)&&clone.sessions.length>60){
    clone.sessions=clone.sessions.slice(-60);
  }
  if(S.problems&&( (Array.isArray(S.problems.hist)&&S.problems.hist.length>60) || (Array.isArray(S.problems.qaDb)&&S.problems.qaDb.length>25) )){
    clone.problems=Object.assign({},S.problems,{
      hist:Array.isArray(S.problems.hist)&&S.problems.hist.length>60?S.problems.hist.slice(-60):S.problems.hist,
      qaDb:Array.isArray(S.problems.qaDb)&&S.problems.qaDb.length>25?S.problems.qaDb.slice(0,25):S.problems.qaDb
    });
  }
  if(S.sec&&Array.isArray(S.sec.auditChain)&&S.sec.auditChain.length>40){
    const tail=S.sec.auditChain.slice(-40);
    clone.sec=Object.assign({},S.sec,{auditChain:tail,auditAnchor:tail[0].prevHash||'GENESIS'});
  }
  if(S.finance&&S.finance.autoFund){
    const af=S.finance.autoFund;
    if((Array.isArray(af.orderHistory)&&af.orderHistory.length>40)||(Array.isArray(af.fundingTransfers)&&af.fundingTransfers.length>40)){
      clone.finance=Object.assign({},S.finance,{autoFund:Object.assign({},af,{orderHistory:(af.orderHistory||[]).slice(-40),fundingTransfers:(af.fundingTransfers||[]).slice(-40)})});
    }
  }
  if(S.brain){
    const B=Object.assign({},S.brain);
    if(B.brief&&B.brief.d&&B.brief.d!==d)B.brief=null;
    if(B.neuralNet&&typeof B.neuralNet==='object'){
      const nn=Object.assign({},B.neuralNet);
      delete nn.replayBuffer;
      delete nn.validationSet;
      delete nn.anchorWeights;
      delete nn.fisherDiag;
      delete nn.moments;
      delete nn.upgradeLog;
      delete nn.lastWiringSnap;
      B.neuralNet=nn;
    }
    if(B.behavior&&typeof B.behavior==='object'){
      const bh=Object.assign({},B.behavior);
      bh.missedTestIds=Array.isArray(bh.missedTestIds)?bh.missedTestIds.slice(0,40):[];
      if(bh.dwell&&typeof bh.dwell==='object')bh.dwell={totalSec:bh.dwell.totalSec||0,revisits:bh.dwell.revisits||0,densePages:{},pageVisits:{}};
      B.behavior=bh;
    }
    if(Array.isArray(B.decisionLedger)&&B.decisionLedger.length>30){
      B.decisionLedger=B.decisionLedger.slice(-30);
    }
    clone.brain=B;
  }
  return JSON.stringify(clone);
};

async function hydrateHeavyFromIdb(){
  let changed=false;
  // Recovery: a new deploy or a browser eviction can empty localStorage without touching IndexedDB.
  // Restore the latest local snapshot before merging the heavy store.
  if(!_sfHadLocalState){
    try{
      const bkRead=await tgetChecked('__sf_state_backup');
      // tget returns null for both a missing blob and a failed read. A failed read must
      // not look like an empty recovery slot, or a later flush replaces the unread blob.
      if(!bkRead.ok)_idbHydrateFailed=true;
      const bk=bkRead.ok?bkRead.value:null;
      const raw=bk&&typeof bk==='object'?(bk.json||''):(typeof bk==='string'?bk:'');
      if(raw){
        const parsed=JSON.parse(raw);
        if(parsed&&Array.isArray(parsed.cards)){
          S=parsed;normState();changed=true;_sfHadLocalState=true;
          try{localStorage.setItem(K,buildCompactLsPayload())}catch(_){}
          if(typeof toast==='function')toast('Restored your StudyForge data from the local recovery snapshot');
        }
      }
    }catch(_){_idbHydrateFailed=true}
  }
  let qReadOk=true;
  let quarantine=null;
  const qRead=await tgetChecked('__sf_restore_quarantine');
  if(!qRead.ok){qReadOk=false;_idbHydrateFailed=true}
  else if(qRead.value)quarantine=qRead.value;
  if(qReadOk&&!quarantine){
    const liveRead=await tgetChecked('__sf_restore_live');
    if(!liveRead.ok){qReadOk=false;_idbHydrateFailed=true}
    else if(liveRead.value)quarantine=liveRead.value;
  }
  const quarantined=!!quarantine;
  const hvRead=await tgetChecked('__sf_heavy');
  if(!hvRead.ok)_idbHydrateFailed=true;
  let hv=hvRead.ok?hvRead.value:null;
  let quarantineShards=null;
  // A failed quarantine read must not merge leftover backup __sf_heavy. A readable
  // marker, including the fallback live snapshot, must reload cards and books that
  // the compact localStorage copy truncated.
  if(quarantined){
    if(quarantine.heavy&&typeof quarantine.heavy==='object')hv=quarantine.heavy;
    if(Array.isArray(quarantine.shards))quarantineShards=quarantine.shards;
  }
  if(hv&&typeof hv==='object'&&qReadOk){
    if((+hv.cardShards||0)>0){
      const cur=Array.isArray(S.cards)?S.cards:[];
      const byId=new Map();
      for(let si=0;si<hv.cardShards;si++){
        let sh=null;
        if(quarantineShards){
          sh=quarantineShards[si];
        }else{
          const shRead=await tgetChecked(`__sf_cards_s${si}`);
          if(!shRead.ok)_idbHydrateFailed=true;
          sh=shRead.ok?shRead.value:null;
        }
        if(Array.isArray(sh))sh.forEach(c=>{if(c&&c.id)byId.set(c.id,c)});
      }
      cur.forEach(c=>{if(c&&c.id)byId.set(c.id,Object.assign({},byId.get(c.id)||{},c))});
      if(byId.size>cur.length||quarantined){S.cards=[...byId.values()];changed=true}
    }
    if(Array.isArray(hv.books)&&hv.books.length){
      const cur=Array.isArray(S.books)?S.books:[];
      const byId=new Map();
      hv.books.forEach(b=>{if(b&&b.id)byId.set(b.id,b)});
      cur.forEach(b=>{if(b&&b.id)byId.set(b.id,Object.assign({},byId.get(b.id)||{},b))});
      if(byId.size>cur.length||quarantined){S.books=[...byId.values()];changed=true}
    }
    if(Array.isArray(hv.lib)&&hv.lib.length){
      const cur=Array.isArray(S.lib)?S.lib:[];
      const byId=new Map();
      hv.lib.forEach(doc=>{if(doc&&doc.id)byId.set(doc.id,doc)});
      cur.forEach(doc=>{if(doc&&doc.id)byId.set(doc.id,Object.assign({},byId.get(doc.id)||{},doc))});
      if(byId.size>cur.length){S.lib=[...byId.values()];changed=true}
    }
    if(S.hub){
      const prevP=Object.keys(S.hub.pass||{}).length;
      const prevD=Object.keys(S.hub.defs||{}).length;
      S.hub.pass=Object.assign({},hv.pass||{},S.hub.pass||{});
      S.hub.defs=Object.assign({},hv.defs||{},S.hub.defs||{});
      if(Object.keys(S.hub.pass).length!==prevP||Object.keys(S.hub.defs).length!==prevD)changed=true;
    }
    if(Array.isArray(hv.journal)&&hv.journal.length){
      const cur=S.mind.journal||[];
      const seen=new Set(cur.map(j=>j.id));
      const merged=cur.concat(hv.journal.filter(j=>j&&!seen.has(j.id)));
      merged.sort((a,b)=>String(a.d||'').localeCompare(String(b.d||'')));
      if(merged.length!==cur.length){S.mind.journal=merged;changed=true}
    }
    if(Array.isArray(hv.sessions)&&hv.sessions.length){
      const cur=S.sessions||[];
      const sKey=x=>`${x.d}|${x.kind}|${x.title}|${x.min}`;
      const seen=new Set(cur.map(sKey));
      const merged=hv.sessions.filter(x=>x&&!seen.has(sKey(x))).concat(cur);
      if(merged.length!==cur.length){S.sessions=merged;changed=true}
    }
    if(Array.isArray(hv.probHist)&&hv.probHist.length&&S.problems){
      const cur=S.problems.hist||[];
      const pKey=x=>`${x.ts||0}|${x.id||''}|${x.ok?1:0}`;
      const seen=new Set(cur.map(pKey));
      const merged=hv.probHist.filter(x=>x&&!seen.has(pKey(x))).concat(cur);
      merged.sort((a,b)=>(+a.ts||0)-(+b.ts||0));
      if(merged.length!==cur.length){S.problems.hist=merged;changed=true}
    }
    if(Array.isArray(hv.probQa)&&hv.probQa.length&&S.problems){
      const cur=S.problems.qaDb||[];
      const seen=new Set(cur.map(x=>x&&x.id));
      const merged=cur.concat(hv.probQa.filter(x=>x&&!seen.has(x.id)));
      merged.sort((a,b)=>(+b.ts||0)-(+a.ts||0));
      if(merged.length!==cur.length){S.problems.qaDb=merged.slice(0,300);changed=true}
    }
    if(hv.brief&&(!S.brain.brief||String(hv.brief.d||'')>String(S.brain.brief.d||''))){
      S.brain.brief=hv.brief;changed=true;
    }
    if(hv.neuralHeavy&&window.SFNeuralNet&&SFNeuralNet.hydrateHeavyState){
      SFNeuralNet.hydrateHeavyState(hv.neuralHeavy);
    }
    if(hv.behaviorFull&&window.SFBehavior&&SFBehavior.mergeRemote){
      S.brain.behavior=SFBehavior.mergeRemote(S.brain.behavior,hv.behaviorFull);
    }
    if(Array.isArray(hv.decisionLedger)&&hv.decisionLedger.length){
      const cur=Array.isArray(S.brain.decisionLedger)?S.brain.decisionLedger:[];
      const seen=new Set(cur.map(x=>x&&x.id));
      const merged=cur.concat(hv.decisionLedger.filter(x=>x&&x.id&&!seen.has(x.id)));
      merged.sort((a,b)=>(+a.ts||0)-(+b.ts||0));
      if(merged.length!==cur.length){S.brain.decisionLedger=merged.slice(-500);changed=true}
    }
  }
  _idbHydrated=true;
  if(typeof syncUndatedToCalendar==='function'&&syncUndatedToCalendar())changed=true;
  if(navigator.storage&&navigator.storage.persist){navigator.storage.persist().catch(()=>{})}
  // A save before hydration skips IndexedDB and clears the pending flush.
  // Write the merged heavy state now, including any startup neural queue.
  // A failed IndexedDB read must not overwrite unread cards, books, notes, or neural history.
  if(!_idbHydrateFailed)persistHeavyToIdb();
  if(quarantined&&!_idbHydrateFailed){
    Promise.resolve(_persistChain).then(async()=>{
      // persistHeavyToIdb swallows non-forced write failures. Matching in-memory
      // or leftover backup counts must not delete the marker unless durable live
      // cards and books from the quarantine snapshot were actually written.
      if(await quarantineDurableLiveWritten(quarantine)){
        await tdel('__sf_restore_quarantine');
        await tdel('__sf_restore_live');
      }
    }).catch(()=>{});
  }
  if(changed&&typeof save==='function')save();
  if(changed&&typeof renderBg==='function')renderBg();
}

function flush(){
  // A restore in progress has the backup in memory before that write is durable.
  // Keep the pending save, and do not let it land until the restore finishes or rolls back.
  if(_restorePending){
    clearTimeout(_sv);
    _sv=setTimeout(flush,window.SFWorkload?SFWorkload.profile().saveDebounceMs:400);
    return;
  }
  // Keep a save that landed during hydrate. Clearing the timer and returning would
  // drop that write, and a successful hydrate only calls save() when the merge changed state.
  if(!_idbHydrated){
    clearTimeout(_sv);
    _sv=setTimeout(flush,window.SFWorkload?SFWorkload.profile().saveDebounceMs:400);
    return;
  }
  clearTimeout(_sv);_sv=0;if(typeof checkAch==='function')checkAch(true);
  // Heavy neural history lives in IndexedDB. Do not write it until hydration finishes,
  // or an early save replaces replay, validation, anchors, and the ingest queue with empty memory.
  if(_idbHydrated&&!_idbHydrateFailed){
    persistHeavyToIdb();
  }
  // Do not replace localStorage or the recovery blob until hydration finished successfully.
  // A failed hydrate is short of the durable store.
  if(_idbHydrateFailed)return;
  let packed='';
  const put=()=>{packed=buildCompactLsPayload();localStorage.setItem(K,packed)};
  try{put()}catch(e){prune();try{put()}catch(e2){if(typeof toast==='function')toast('Storage is full: download a backup in Settings')}}
  if(packed){try{tput('__sf_state_backup',{t:Date.now(),json:packed}).catch(()=>{})}catch(_){}}
}
function prune(){
  const H=S.hub||{},trim=(o,n)=>Object.keys(o||{}).sort().slice(0,-n).forEach(k=>delete o[k]);
  H.defs={};H.pass={};trim(H.wotd,60);trim(H.st,60);S.sessions=(S.sessions||[]).slice(-300);
}
const save=()=>{S.t=Date.now();if(!_sv)_sv=setTimeout(flush,window.SFWorkload?SFWorkload.profile().saveDebounceMs:400)};
function flushOnHide(){
  if(!_sv)return;
  // Closing the tab during hydrate cannot wait for the rescheduled flush.
  // Write the in-memory edit to localStorage, and leave unread IndexedDB history alone.
  // Do not mark localStorage complete until recovery has loaded. An empty write
  // after localStorage was evicted would make the next boot skip the recovery blob.
  if(!_idbHydrated){
    if(!_sfHadLocalState)return;
    try{localStorage.setItem(K,buildCompactLsPayload())}catch(_){}
    return;
  }
  flush();
}
addEventListener('pagehide',flushOnHide);
addEventListener('beforeunload',flushOnHide);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&_sv)flush()});

// ==================== AI CONFIG (GEMINI CLOUD + LOCAL OLLAMA) ====================
// Isolated in sf-ai (NEVER included in backups)
let cfg={key:'',model:'gemini-3.5-flash-lite',engine:'gemini',ollamaUrl:'http://127.0.0.1:11434',ollamaModel:'llama3.2'};
try{const r=localStorage.getItem('sf-ai');if(r)cfg=Object.assign(cfg,JSON.parse(r))}catch(e){}
if(!cfg.model||cfg.model==='gemini-2.5-flash'||cfg.model==='gemini-2.0-flash'){cfg.model='gemini-3.5-flash-lite';try{localStorage.setItem('sf-ai',JSON.stringify(cfg))}catch(e){}}
const hasGeminiKey=()=>!!(cfg.key&&cfg.key.trim()&&navigator.onLine);
if(S&&S.tts&&!S.tts._v8NeuralDefault){
  S.tts.engine=hasGeminiKey()?'gemini':'browser';
  S.tts._v8NeuralDefault=1;
}
const hasOllama=()=>cfg.engine==='ollama'&&!!(cfg.ollamaUrl&&cfg.ollamaUrl.trim());
const hasAI=()=>hasOllama()||hasGeminiKey();

// ==================== THEME & TYPOGRAPHY ====================
let themeMode='auto';
try{themeMode=localStorage.getItem('sf-theme')||'auto'}catch(e){}
function applyTheme(){
  const r=document.documentElement;
  if(themeMode=='light')r.setAttribute('data-theme','light');
  else if(themeMode=='dark')r.setAttribute('data-theme','dark');
  else r.removeAttribute('data-theme');
}
applyTheme();

let appFont='lexend';
try{appFont=localStorage.getItem('sf-font')||'lexend'}catch(e){}
function applyFont(){
  document.documentElement.setAttribute('data-font',appFont||'lexend');
}
applyFont();
let _lastOnlineFlag=typeof navigator!=='undefined'?!!navigator.onLine:true;
const _onNetChange=()=>{const now=typeof navigator!=='undefined'?!!navigator.onLine:true;if(now===_lastOnlineFlag)return;_lastOnlineFlag=now;if(typeof sec!=='undefined'&&sec=='settings'&&typeof renderBg==='function')renderBg()};
window.addEventListener('online',_onNetChange);
window.addEventListener('offline',_onNetChange);

// ==================== AI PROVIDERS (OLLAMA LOCAL + GEMINI CLOUD) ====================
const MIN_DELAY_MS = 5000; // 5s gap (~12 RPM ceiling, safe for Flash-Lite free tier)
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
const RETRYABLE_HTTP = new Set([429, 500, 502, 503, 504]);
let lastGeminiCall = 0;
let geminiQueue = Promise.resolve();
let lastAiStatus = '';

function spacedGeminiFetch(url, options, { retryOn429 = true } = {}) {
  const run = async () => {
    const wait = Math.max(0, MIN_DELAY_MS - (Date.now() - lastGeminiCall));
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    lastGeminiCall = Date.now();

    let res = await fetch(url, options);
    if (RETRYABLE_HTTP.has(res.status) && retryOn429) {
      let detail = '';
      let retryMs = res.status === 429 ? 15000 : 3500;
      try {
        const errJ = await res.clone().json();
        detail = errJ?.error?.message || '';
        const retryInfo = (errJ?.error?.details || []).find(d => d.retryDelay);
        if (retryInfo?.retryDelay) {
          const s = parseFloat(retryInfo.retryDelay);
          if (!isNaN(s)) retryMs = Math.max(3000, Math.min(45000, Math.ceil(s * 1000) + 1000));
        }
      } catch (_) {}
      if (/per day|PerDay|limit:\s*0/i.test(detail)) return res;
      await new Promise(r => setTimeout(r, retryMs));
      lastGeminiCall = Date.now();
      res = await fetch(url, options);
    }
    return res;
  };
  geminiQueue = geminiQueue.then(run, run);
  return geminiQueue;
}

function parseAiJson(text){
  const cl=String(text||'').replace(/```json|```/gi,'').trim();
  const m=cl.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  const raw=m?m[1]:cl;
  try{return JSON.parse(raw)}catch(_){
    const repaired=raw.replace(/,\s*([}\]])/g,'$1');
    return JSON.parse(repaired);
  }
}

let ollamaModelsCache=[], ollamaProbeTs=0, ollamaProbeBusy=false;
async function probeOllamaModels(force=false){
  if(!hasOllama())return ollamaModelsCache;
  if(!force&&(ollamaProbeBusy||Date.now()-ollamaProbeTs<20000))return ollamaModelsCache;
  ollamaProbeBusy=true;
  const base=(cfg.ollamaUrl||'http://127.0.0.1:11434').trim().replace(/\/+$/,'');
  const ac=typeof AbortController!=='undefined'?new AbortController():null;
  const tid=ac?setTimeout(()=>ac.abort(),2500):null;
  try{
    const res=await fetch(`${base}/api/tags`,ac?{signal:ac.signal}:{});
    if(res.ok){
      const j=await res.json();
      const names=(Array.isArray(j.models)?j.models:[]).map(m=>m&&m.name).filter(Boolean);
      if(names.length){
        ollamaModelsCache=names;
        if(typeof sec!=='undefined'&&sec==='settings'&&typeof settingsTab!=='undefined'&&settingsTab==='ai'&&typeof renderBg==='function')renderBg();
      }
    }
  }catch(_){}
  finally{if(tid)clearTimeout(tid);ollamaProbeTs=Date.now();ollamaProbeBusy=false}
  return ollamaModelsCache;
}

async function askOllama(fullPrompt,{json=false,maxOut=900}={}){
  const base=(cfg.ollamaUrl||'http://127.0.0.1:11434').trim().replace(/\/+$/,'');
  const model=(cfg.ollamaModel||'llama3.2').trim();
  const payload={model,prompt:fullPrompt,stream:false,options:{num_predict:maxOut}};
  if(json)payload.format='json';
  const ac=typeof AbortController!=='undefined'?new AbortController():null;
  const tid=ac?setTimeout(()=>ac.abort(),60000):null;
  let res;
  try{
    res=await fetch(`${base}/api/generate`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:ac?ac.signal:undefined});
  }catch(e){
    const isTimeout=e&&e.name==='AbortError';
    const msg=isTimeout?`OLLAMA_TIMEOUT: ${model} did not respond within 60s`:`OLLAMA_UNREACHABLE: Ensure Ollama is running at ${base}`;
    lastAiStatus=msg;
    throw new Error(msg);
  }finally{if(tid)clearTimeout(tid)}
  if(!res.ok){
    let detail='';
    try{const ej=await res.json();detail=ej&&ej.error?String(ej.error):''}catch(_){}
    lastAiStatus=`Ollama HTTP ${res.status} (${model})${detail?': '+detail.slice(0,120):''}`;
    throw new Error(`OLLAMA_HTTP_${res.status}${detail?': '+detail.slice(0,120):''}`);
  }
  const j=await res.json();
  const text=String(j.response||'').trim();
  lastAiStatus=`OK (Ollama: ${model}) at ${new Date().toLocaleTimeString()}`;
  if(json){
    return {data:parseAiJson(text),text,sources:[]};
  }
  return {text,sources:[]};
}

async function askGemini(prompt,{json=false,search=false,model='',partsExtra=[],bg=true,maxOut=900,surface='',topics=[]}={}){
  const catalogGuide=bg&&window.SFCatalog&&SFCatalog.promptGuidance?SFCatalog.promptGuidance().slice(0,480):'';
  const pRule=catalogGuide?`[Adaptive guidance]\n${catalogGuide}\n\n`:(bg&&S.brain&&S.brain.policy&&S.brain.policy.promptRules?`[Adaptive guidance]\n${S.brain.policy.promptRules.slice(0,320)}\n\n`:'');
  const liked=surface&&window.SFFeedback?SFFeedback.guide(surface,topics):'';
  const style=liked?`[Answer style: a preference, never at the cost of being correct]\n${liked}\n\n`:'';
  const bgx=(bg&&S.me&&S.me.bg?`[Learner background: use only when it truly helps, never quote it back]\n${S.me.bg.slice(0,500)}\n\n`:'')+pRule+style;
  const fullPrompt=bgx+String(prompt||'').slice(0,6000);
  // Strict local-private routing: when Ollama engine is active, ALL text/JSON requests stay local
  // (ignoring search:true) so nothing ever leaks to cloud even if a Gemini key is also configured.
  if(hasOllama()){
    if(!partsExtra.length)return askOllama(fullPrompt,{json,maxOut});
    if(!hasGeminiKey())throw new Error('OLLAMA_TEXT_ONLY');
  }
  if(!hasGeminiKey()){
    throw new Error(navigator.onLine?'NO_KEY':'OFFLINE');
  }
  const primary=(cfg.model||'gemini-3.5-flash-lite').trim();
  const reqModel=String(model||'').trim();
  const candidates=[...new Set([reqModel,primary,...FALLBACK_MODELS].filter(Boolean))];
  const parts=[{text:fullPrompt},...partsExtra];
  let res,usedModel=candidates[0],lastErr='';
  for(const mName of candidates){
    usedModel=mName;
    const url=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mName)}:generateContent?key=${encodeURIComponent(cfg.key.trim())}`;
    const body={contents:[{parts}],generationConfig:{maxOutputTokens:maxOut}};
    if(search)body.tools=[{google_search:{}}];
    res=await spacedGeminiFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(!res.ok&&search&&res.status===400){
      // Some preview/lite models reject google_search grounding tool; retry same model plain
      const plainBody={contents:[{parts}],generationConfig:{maxOutputTokens:maxOut}};
      res=await spacedGeminiFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(plainBody)});
    }
    if(res.ok)break;
    try{const ej=await res.json();lastErr=ej?.error?.message||''}catch(_){}
    // Auth errors (401/403) won't succeed on another model; 400/404/429/5xx fall back cleanly
    if(res.status===401||res.status===403){
      lastAiStatus=`HTTP ${res.status} (${mName}): ${lastErr.slice(0,140)}`;
      throw new Error(`HTTP_${res.status}${lastErr?': '+lastErr.slice(0,120):''}`);
    }
  }
  if(!res||!res.ok){
    lastAiStatus=`HTTP ${res?res.status:503} (${usedModel}): ${lastErr.slice(0,140)}`;
    throw new Error(`HTTP_${res?res.status:503}${lastErr?': '+lastErr.slice(0,120):''}`);
  }
  lastAiStatus=`OK (${usedModel}) at ${new Date().toLocaleTimeString()}`;
  const data=await res.json();
  const cand=(data.candidates||[])[0]||{};
  const text=((cand.content||{}).parts||[]).map(p=>p.text||'').join('').trim();
  const chunks=((cand.groundingMetadata||{}).groundingChunks)||[];
  const sources=chunks.map(c=>c.web?{title:c.web.title||c.web.uri,url:c.web.uri}:null).filter(x=>x&&/^https?:\/\//.test(x.url));
  if(json){
    return {data:parseAiJson(text),text,sources};
  }
  return {text,sources};
}
