// ==================== CORE UTILITIES ====================
const $=id=>document.getElementById(id);
const val=id=>{const e=$(id);return e?e.value:''};
const isTyping=()=>{const a=document.activeElement;return !!(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))};
const logicalDay=()=>new Date(Date.now()-((S.hub&&S.hub.roll!=null)?S.hub.roll:4)*36e5).toLocaleDateString('en-CA');
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rid=()=>Math.random().toString(36).slice(2,10);
const today=()=>new Date().toLocaleDateString('en-CA');
const addDays=(dStr,n)=>{const d=new Date(dStr+'T12:00:00');d.setDate(d.getDate()+n);return d.toLocaleDateString('en-CA')};
const normWord=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]/g,'');
const shuf=a=>a.sort(()=>Math.random()-.5);

// ==================== STARTUP HELPERS: idle work, lazy scripts, logo ====================
const idle=f=>window.requestIdleCallback?requestIdleCallback(f,{timeout:2000}):setTimeout(f,12); // Safari has no rIC
const loadJS=u=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=u;s.async=true;s.onload=ok;s.onerror=()=>{s.remove();no(new Error('load failed'))};document.head.appendChild(s)});
let _three=null; // three.js (~700 KB) loads only when 3D Anatomy is opened, not at startup
const loadThree=()=>_three||(_three=(window.THREE&&THREE.OrbitControls?Promise.resolve():loadJS('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js').then(()=>Promise.all(['controls/OrbitControls','loaders/GLTFLoader'].map(p=>loadJS('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/'+p+'.js'))))).catch(e=>{_three=null;throw e}));
// Logo: a smith silhouette hammering glowing iron in the cave (original artwork). One source, used everywhere.
const LOGO='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="512" height="512"><defs><radialGradient id="g" cx="47" cy="45" r="36" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffd98a"/><stop offset=".28" stop-color="#ff8f24"/><stop offset=".66" stop-color="#c2410c" stop-opacity=".5"/><stop offset="1" stop-color="#2a1a10" stop-opacity="0"/></radialGradient><clipPath id="c"><rect width="64" height="64" rx="14"/></clipPath></defs><g clip-path="url(#c)"><rect width="64" height="64" fill="#1c130d"/><path d="M5 70V31Q5 4 32 4t27 27v39Z" fill="#2c1d13"/><rect width="64" height="64" fill="url(#g)"/><g fill="#0b0806"><path d="M31 46h27v4h-8l1 4 4 4v4H34v-4l4-4 1-4h-5q-3-1-3-4Z"/><path d="M18 15l1-5 4-2 4 2 1 5-2 3h-6Z"/><path d="M17 21l9-1 4 4-3 10-2 11H14l1-14Z"/><path d="M10 62l5-17h6l-4 17Zm9 0l5-17h6l-2 17Z"/><path d="M26 22l15 2v4L26 29Z"/><path d="M39.200 24.600l2.400-.9 7.600 14.300-2.400.9Z"/><path d="M41 34l12 3-1.600 6-12-3Z"/></g><g fill="#ffe9b8"><rect x="37" y="43" width="18" height="3.500" rx="1.200"/><circle cx="36" cy="35" r="1.200"/><circle cx="56" cy="33" r="1.300"/><circle cx="50" cy="26" r="1"/><circle cx="60" cy="40" r="1"/><circle cx="32" cy="41" r=".9"/></g><path d="M40 42l-6-7M54 42l5-6M46 33l1-7" stroke="#ffc766" stroke-width="1.300" stroke-linecap="round"/></g></svg>');
$('logoMark').src=LOGO;

// ==================== PERSISTENCE (COMPACT LOCALSTORAGE + INDEXEDDB ARCHIVE) ====================
const K='studyforge-v1';
const SCHEMA_VERSION=9;
let S={_schemaVersion:SCHEMA_VERSION,cards:[],docs:[],books:[],lib:[],t:0};
try{const r=localStorage.getItem(K);if(r)S=JSON.parse(r)}catch(e){}

function computeWordLvl(w){const avg=(w.r+w.w+w.c)/3;return avg<40?1:avg<65?2:avg<85?3:4}

function normState(){
  const prevVer=+S._schemaVersion||1;
  S._schemaVersion=SCHEMA_VERSION;
  if(prevVer<9){S._migratedFrom=prevVer}
  S.cards=Array.isArray(S.cards)?S.cards:[];
  S.docs=Array.isArray(S.docs)?S.docs:[];
  S.books=Array.isArray(S.books)?S.books:[];
  S.lib=Array.isArray(S.lib)?S.lib:[];
  S.rd=Object.assign({f:'Lexend',s:20,l:1.85,ls:.04,ws:.12,th:'cream',pdfMode:'orig',width:'comfort',pdfZoom:1.5,baseWpm:210},S.rd||{});
  S.rd.baseWpm=Math.max(80,Math.min(500,+S.rd.baseWpm||210));
  S.hub=Object.assign({roll:4,wotd:{},st:{},defs:{},pass:{},last:''},S.hub||{});
  S.hub.wotd=S.hub.wotd||{};S.hub.st=S.hub.st||{};S.hub.defs=S.hub.defs||{};S.hub.pass=S.hub.pass||{};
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
  S.me=Object.assign({bg:''},S.me||{});
  S.mind.wins=Array.isArray(S.mind.wins)?S.mind.wins:[];
  S.mind.badges=S.mind.badges||{};
  S.finance=Object.assign({cash:0,invested:0,monthlyBudget:1500,spent:0,savingsGoal:5000,savingsSaved:0,tx:[],cats:{},holdings:[],history:[],researchNote:'',recommendations:null,tab:'budget'},S.finance||{});
  S.finance.holdings=Array.isArray(S.finance.holdings)?S.finance.holdings:[];
  S.finance.tx=Array.isArray(S.finance.tx)?S.finance.tx:[];
  S.finance.history=Array.isArray(S.finance.history)?S.finance.history:[];
  S.finance.cats=S.finance.cats&&typeof S.finance.cats==='object'?S.finance.cats:{};
  S.brain=Object.assign({policy:{},brief:null,proposals:[],appliedEvo:[]},S.brain||{});
  S.brain.policy=Object.assign({spacingMod:1.0,wordHuntPlant:2,defaultFocusMin:25,eyeSpeed:1.0,dailyProblemGoal:3,promptRules:''},S.brain.policy||{});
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
  S.cards.forEach(c=>{c.program=c.program||'General';c.course=c.course||c.deck||'General';c.unit=c.unit||'Unit 1';c.lapses=c.lapses||0;c.leech=!!c.leech;c.confHist=Array.isArray(c.confHist)?c.confHist:[];c.timeHist=Array.isArray(c.timeHist)?c.timeHist:[];c.avgSec=+c.avgSec||0;c.aiExplain=c.aiExplain||'';c.aiMnemonic=c.aiMnemonic||''});
  S.books.forEach(b=>{b.page=+b.page||0;b.pages=+b.pages||0;b.log=Array.isArray(b.log)?b.log:[];b.st=b.st||(b.fin?'done':'read')});
  seedTestDecksIfEmpty();
  applyApprovedEvos();
}
// 5 removable test decks strictly for testing review, class filtering, latency & AI preloading
const TEST_DECK_DEFS=[
  {program:'Nursing',course:'Cardiology & Hemodynamics',unit:'Cardiac Cycle',deck:'Cardiology & Hemodynamics',cards:[
    ['Define Preload','End-diastolic volume (and stretch) of the ventricular myocardium right before systole.'],
    ['Define Afterload','Resistance/pressure the left ventricle must overcome to eject blood into the aorta.'],
    ['Formula for Mean Arterial Pressure (MAP)','MAP = (SBP + 2 × DBP) / 3. Minimum 65 mmHg needed for organ perfusion.'],
    ['Left vs. Right Heart Failure signs','Left: pulmonary congestion (crackles, orthopnea). Right: systemic venous congestion (JVD, edema, hepatomegaly).']
  ]},
  {program:'Nursing',course:'Clinical Pharmacology',unit:'Autonomic & Vasoactive',deck:'Clinical Pharmacology',cards:[
    ['Beta-1 vs Beta-2 adrenergic action','Beta-1: ↑ HR & contractility (heart). Beta-2: bronchodilation (lungs) & uterine relaxation.'],
    ['First-pass hepatic metabolism','Oral drug enters portal circulation and is metabolized by the liver before reaching systemic circulation.'],
    ['Narrow therapeutic index monitoring','Drugs like digoxin, lithium, and warfarin require routine serum/lab level checks to avoid toxicity.'],
    ['Loop diuretic (Furosemide) priority lab','Monitor serum potassium (K⁺) for hypokalemia and daily weights / strict I&O.']
  ]},
  {program:'Sciences',course:'Organic & Buffer Chemistry',unit:'Acid-Base & Kinetics',deck:'Organic & Buffer Chemistry',cards:[
    ['Henderson–Hasselbalch equation','pH = pKa + log₁₀([A⁻] / [HA]). Blood pH ≈ 6.1 + log₁₀([HCO₃⁻] / [0.03 × PaCO₂]).'],
    ['SN1 vs SN2 reaction hallmark','SN1: 3° substrate, polar protic, carbocation intermediate (racemic). SN2: 1° substrate, backside attack (inversion).'],
    ['Michaelis–Menten Km meaning','Substrate concentration [S] at which reaction velocity reaches exactly ½ Vmax.'],
    ['Gibbs Free Energy spontaneity','ΔG = ΔH − TΔS; reaction is spontaneous (exergonic) when ΔG < 0.']
  ]},
  {program:'Engineering',course:'Aerospace & Structural Engineering',unit:'Propulsion & Statics',deck:'Aerospace & Structural Engineering',cards:[
    ['Tsiolkovsky Rocket Equation','Δv = Isp · g₀ · ln(m₀ / mf). Relates stage velocity change to exhaust efficiency and propellant mass ratio.'],
    ['Axial stress formula in truss members','σ = F / A (force per cross-sectional area, commonly measured in MPa = N/mm²).'],
    ['High-bypass turbofan efficiency','Accelerating a large mass of air slightly yields higher propulsive efficiency than a narrow high-velocity jet.'],
    ['BIBO stability criterion (s-plane)','All closed-loop transfer function poles must lie strictly in the open left-half plane (Re(s) < 0).']
  ]},
  {program:'Mathematics',course:'Multivariable & Differential Math',unit:'Vector & ODEs',deck:'Multivariable & Differential Math',cards:[
    ['Gradient vector geometric meaning','∇f points in the direction of steepest ascent, perpendicular to level curves/surfaces.'],
    ['Second-order ODE critically damped roots','Repeated real root r = −b yields y(t) = (C₁ + C₂t)e^(−bt).'],
    ['Eigenvalue trace & determinant relation','For a 2×2 matrix, tr(A) = λ₁ + λ₂ and det(A) = λ₁ · λ₂.'],
    ['Riesz Representation Theorem (Hilbert)','Every bounded linear functional f on Hilbert space H is uniquely written f(x) = ⟨x, y⟩.']
  ]}
];
window.loadTestDecks=function(){
  S.cards=Array.isArray(S.cards)?S.cards:[];
  const existing=new Set(S.cards.map(c=>`${c.course||c.deck||''}|${c.front||''}`));
  let added=0;
  TEST_DECK_DEFS.forEach(d=>{
    d.cards.forEach(([front,back])=>{
      const key=`${d.course}|${front}`;
      if(!existing.has(key)){
        existing.add(key);
        S.cards.push({id:'tst_'+rid(),front,back,deck:d.deck,program:d.program,course:d.course,unit:d.unit,ease:2.5,int:0,reps:0,due:0,lapses:0,leech:false,confHist:[],timeHist:[],avgSec:0,aiExplain:'',aiMnemonic:'',testSeed:true});
        added++;
      }
    });
  });
  S._v9TestSeeded=1;
  return {added,decks:TEST_DECK_DEFS.map(d=>d.course)};
};
function seedTestDecksIfEmpty(){
  if(S._v9TestSeeded)return;
  S._v9TestSeeded=1;
  if(S.cards.length>0)return;
  window.loadTestDecks();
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

// IndexedDB ('sf' / 't')
const idb=()=>new Promise((ok,no)=>{const r=indexedDB.open('sf',1);r.onupgradeneeded=()=>r.result.createObjectStore('t');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const tget=async k=>{try{const d=await idb();return await new Promise(ok=>{const q=d.transaction('t').objectStore('t').get(k);q.onsuccess=()=>ok(q.result);q.onerror=()=>ok(null)})}catch(e){return null}};
const tput=async(k,v)=>{try{const d=await idb();return await new Promise((ok,no)=>{const q=d.transaction('t','readwrite').objectStore('t').put(v,k);q.onsuccess=ok;q.onerror=()=>no(q.error)})}catch(e){}};
const tdel=async k=>{try{const d=await idb();return await new Promise(ok=>{const q=d.transaction('t','readwrite').objectStore('t').delete(k);q.onsuccess=ok;q.onerror=ok})}catch(e){}};

// Saves are coalesced (~400 ms, and always on hide/close).
// Full historical journal, sessions, passages, definitions & old briefs live in IndexedDB ('__sf_heavy')
// so localStorage['studyforge-v1'] stays lean and never approaches browser ~5 MB quotas.
let _sv=0, _idbHydrated=false;

function persistHeavyToIdb(){
  return tput('__sf_heavy',{
    journal:(S.mind&&S.mind.journal)||[],
    sessions:S.sessions||[],
    probHist:(S.problems&&S.problems.hist)||[],
    probQa:(S.problems&&S.problems.qaDb)||[],
    pass:(S.hub&&S.hub.pass)||{},
    defs:(S.hub&&S.hub.defs)||{},
    brief:(S.brain&&S.brain.brief)||null,
    t:S.t||Date.now()
  }).catch(()=>{});
}

const buildCompactLsPayload=()=>{
  const d=logicalDay();
  const clone=Object.assign({},S);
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
  clone.hub=H;
  if(S.mind){
    const M=Object.assign({},S.mind);
    if(Array.isArray(M.journal)&&M.journal.length>25)M.journal=M.journal.slice(-25);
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
    clone.brain=B;
  }
  return JSON.stringify(clone);
};

async function hydrateHeavyFromIdb(){
  const hv=await tget('__sf_heavy');
  let changed=false;
  if(hv&&typeof hv==='object'){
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
  }
  _idbHydrated=true;
  if(navigator.storage&&navigator.storage.persist){navigator.storage.persist().catch(()=>{})}
  if(changed&&typeof renderBg==='function')renderBg();
}

function flush(){
  clearTimeout(_sv);_sv=0;if(typeof checkAch==='function')checkAch(true);
  if(_idbHydrated||(S.mind&&S.mind.journal&&S.mind.journal.length>25)||(S.sessions&&S.sessions.length>60)){
    persistHeavyToIdb();
  }
  const put=()=>localStorage.setItem(K,buildCompactLsPayload());
  try{put()}catch(e){prune();try{put()}catch(e2){if(typeof toast==='function')toast('Storage is full: download a backup in Settings')}}
}
function prune(){
  const H=S.hub||{},trim=(o,n)=>Object.keys(o||{}).sort().slice(0,-n).forEach(k=>delete o[k]);
  H.defs={};H.pass={};trim(H.wotd,60);trim(H.st,60);S.sessions=(S.sessions||[]).slice(-300);
}
const save=()=>{S.t=Date.now();if(!_sv)_sv=setTimeout(flush,400)};
addEventListener('pagehide',()=>{if(_sv)flush()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&_sv)flush()});

// ==================== AI CONFIG (GEMINI CLOUD + LOCAL OLLAMA) ====================
// Isolated in sf-ai (NEVER included in backups)
let cfg={key:'',model:'gemini-3.5-flash-lite',engine:'gemini',ollamaUrl:'http://127.0.0.1:11434',ollamaModel:'llama3.2'};
try{const r=localStorage.getItem('sf-ai');if(r)cfg=Object.assign(cfg,JSON.parse(r))}catch(e){}
if(!cfg.model||cfg.model==='gemini-2.5-flash'||cfg.model==='gemini-2.0-flash'){cfg.model='gemini-3.5-flash-lite';try{localStorage.setItem('sf-ai',JSON.stringify(cfg))}catch(e){}}
const hasGeminiKey=()=>!!(cfg.key&&cfg.key.trim()&&navigator.onLine);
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
window.addEventListener('online',()=>{if(typeof sec!=='undefined'&&sec=='settings'&&typeof renderBg==='function')renderBg()});
window.addEventListener('offline',()=>{if(typeof sec!=='undefined'&&sec=='settings'&&typeof renderBg==='function')renderBg()});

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

async function askOllama(fullPrompt,{json=false,maxOut=900}={}){
  const base=(cfg.ollamaUrl||'http://127.0.0.1:11434').trim().replace(/\/+$/,'');
  const model=(cfg.ollamaModel||'llama3.2').trim();
  const payload={model,prompt:fullPrompt,stream:false,options:{num_predict:maxOut}};
  if(json)payload.format='json';
  let res;
  try{
    res=await fetch(`${base}/api/generate`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  }catch(_){
    const msg=`OLLAMA_UNREACHABLE: Ensure Ollama is running at ${base}`;
    lastAiStatus=msg;
    throw new Error(msg);
  }
  if(!res.ok){
    lastAiStatus=`Ollama HTTP ${res.status} (${model})`;
    throw new Error('OLLAMA_HTTP_'+res.status);
  }
  const j=await res.json();
  const text=String(j.response||'').trim();
  lastAiStatus=`OK (Ollama: ${model}) at ${new Date().toLocaleTimeString()}`;
  if(json){
    const cl=text.replace(/```json|```/gi,'').trim();
    const m=cl.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    return {data:JSON.parse(m?m[1]:cl),text,sources:[]};
  }
  return {text,sources:[]};
}

async function askGemini(prompt,{json=false,search=false,model='',partsExtra=[],bg=true,maxOut=900}={}){
  const pRule=bg&&S.brain&&S.brain.policy&&S.brain.policy.promptRules?`[Adaptive guidance]\n${S.brain.policy.promptRules.slice(0,320)}\n\n`:'';
  const bgx=(bg&&S.me&&S.me.bg?`[Learner background: use only when it truly helps, never quote it back]\n${S.me.bg.slice(0,500)}\n\n`:'')+pRule;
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
    const cl=text.replace(/```json|```/gi,'').trim();
    const m=cl.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    return {data:JSON.parse(m?m[1]:cl),text,sources};
  }
  return {text,sources};
}
