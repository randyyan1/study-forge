// ==================== HUB HELPERS, CLOUD SYNC, DESKTOP BACKUP & BOOT ====================
(()=>{
const h=()=>S.hub=Object.assign({roll:4,wotd:{},st:{},defs:{},pass:{},last:''},S.hub||{});
const ld=()=>logicalDay();
let pend=h().last!==ld(),tw={},ct=0,sm='',lastSync=0,busy=0;
const ai=(p,json,opts)=>askGemini(p,Object.assign({json:!!json},opts||{}));
const gpw=()=>localStorage.getItem('sf-gpw')||'',surl=()=>{const raw=localStorage.getItem('sf-surl')||'';if(window.SFCloud&&SFCloud.isAppsScriptUrl(raw))return '';return raw},stk=()=>{let t=localStorage.getItem('sf-stok');if(!t){t=Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(36)).join('').slice(0,24);localStorage.setItem('sf-stok',t)}return t};

// Expose clean config accessor so Tabbed Settings reads Cloud Sync fields without monkey-patching renderSettings
window.SFHub={
  roll:()=>h().roll,
  stk,
  surl,
  gpw,
  driveSort:()=>h().driveSortNotes!==false,
  buildDriveScaleManifest:()=>buildDriveScaleManifest(),
  merge:(a,b)=>merge(a,b),
  syncNow:()=>sync(1),
  status:()=>sm||(window.SFBrain?SFBrain.getStatus():'')
};

// ---- First open of the logical day: Today's Read popup (keeps current route) ----
async function passage(forceLive){
  const H=h(), d=ld();
  H.last=d; save();
  const bank=window.SFContentBank?SFContentBank.forDay(d):null;
  const passBody=H.pass[d]||(bank?`${bank.passage.title}\n\n${bank.passage.body}`:'');
  const picks=window.SFLit?SFLit.picks(bank,6):(S.mind&&S.mind.brec&&Array.isArray(S.mind.brec.items)&&S.mind.brec.items)|| (bank?bank.literature:[]);
  const paper=picks.find(x=>/paper|research|article/i.test(x.type||''))||(bank?bank.paper:null);
  const wotdToday=H.wotd&&H.wotd[d];
  const o=document.createElement('div'); o.className='overlay';
  o.innerHTML=`<div class="modal">
    <div class="pillbar" style="margin-bottom:6px">
      <h2>Today’s Read</h2>
      <span class="m">${esc(d)}</span>
    </div>
    <div class="sf-pre" id="pTx">${esc(passBody||'Preparing today’s read…')}</div>
    ${paper?`<div class="notice info sf-note-body" style="margin-top:10px">
      <div class="sf-actions-tight"><span class="badge info">${esc(paper.field||paper.source||'Research')}</span><b>${esc(paper.title)}</b></div>
      <div class="m" style="margin-top:4px">${esc(paper.why||'')}</div>
      ${paper.url&&/^https?:\/\//.test(paper.url)?`<a class="b sm" style="margin-top:6px" href="${esc(paper.url)}" target="_blank" rel="noopener noreferrer">Read Paper ↗</a>`:''}
    </div>`:''}
    ${wotdToday?`<div class="m" style="margin-top:8px"><b>Word of the Day:</b> ${esc(wotdToday.w)} — ${esc(wotdToday.def||'')}</div>`:''}
    <div class="modal-actions">
      <button class="b" id="pLit">Open Literature</button>
      <button class="b pri" id="pGo">Continue</button>
    </div>
  </div>`;
  document.body.appendChild(o);
  const close=()=>{
    o.remove();
    try{if(window.SFNotify&&SFNotify.maybeSend)SFNotify.maybeSend()}catch(_){}
  };
  o.addEventListener('click',e=>{if(e.target===o)close()});
  $('pGo').onclick=close;
  $('pLit').onclick=()=>{close();setRoute('journal','daily')};
  if(!H.pass[d]&&hasAI()){
    await SFBrain.ensureSectionIAuto();
    if(H.pass[d]&&$('pTx'))$('pTx').textContent=H.pass[d];
  }
}

// ---- Word of the Day, Dictionary Tooltip & Screen Time Helpers ----
async function wotd(manual){
  const H=h(),d=ld();if(H.wotd[d]||tw[d]||!hasAI())return;tw[d]=1;
  if(manual)toast('Loading word of the day…');
  const used=Object.values(H.wotd).map(x=>x.w).slice(-40).join(', ');
  try{
    const r=(await ai(`Pick one useful, uncommon English word for a nursing student, not in: ${used}. JSON: {"w":"","def":"","ex":""}`,1,{bg:false,maxOut:240})).data;
    H.wotd[d]={w:r.w,def:r.def,ex:r.ex,fav:0};addWord(r.w,'en','Word of the Day',r.def);save();
    if(sec=='plan'&&typeof renderBg==='function')renderBg();
  }catch(e){tw[d]=0;if(manual)toast('Word of the day failed: '+(e.message||e))}
}

async function quiz(){
  const H=h(),d=ld();
  const hist=Object.keys(H.wotd).filter(k=>k>=addDays(d,-7)&&k<d).sort().map(k=>({date:k,word:H.wotd[k].w,fav:H.wotd[k].fav}));
  H.qz=[{q:'Writing questions…',a:''}];render();
  try{H.qz=(await ai(`Write 4 short review questions with brief answers using ONLY this word history (yesterday: ${addDays(d,-1)}). Include "What was yesterday’s word?", "Name 5 words from last week" and one about favorites (fav=1). JSON [{"q":"","a":""}]. History: ${JSON.stringify(hist)}`,1,{bg:false,maxOut:420})).data}
  catch(e){H.qz=[{q:'Could not build quiz ('+(e.message||e)+').',a:'—'}]}
  save();render();
}

async function def(w){
  const H=h(),wantFr=(S.mind.wlang==='fr'||(S.mind.wlang!=='en'&&S.uiLang==='fr'));
  const ck=(wantFr?'fr:':'en:')+w;if(H.defs[ck])return H.defs[ck];if(!wantFr&&H.defs[w])return H.defs[w];
  if(navigator.onLine){
    const tryFr=async()=>{const r=await fetch('https://fr.wiktionary.org/api/rest_v1/page/definition/'+encodeURIComponent(w));if(r.ok){const j=await r.json();const d=j?.fr?.[0]?.definitions?.[0]?.definition;if(d)return d.replace(/<[^>]+>/g,'').trim()}return ''};
    const tryEn=async()=>{try{const r=await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/'+encodeURIComponent(w));if(r.ok){const j=await r.json();const m=j?.[0]?.meanings?.[0];const d=m?.definitions?.[0]?.definition;if(d)return `(${m.partOfSpeech}) ${d}`}}catch(_){}try{const r=await fetch('https://en.wiktionary.org/api/rest_v1/page/definition/'+encodeURIComponent(w));if(r.ok){const j=await r.json();const d=j?.en?.[0]?.definitions?.[0]?.definition;if(d)return d.replace(/<[^>]+>/g,'').trim()}}catch(_){}return ''};
    try{const t=wantFr?(await tryFr()||await tryEn()):(await tryEn()||await tryFr());if(t){H.defs[ck]=t;H.defs[w]=t;save();return t}}catch(_){}
  }
  try{const t=(await ai(`Define "${w}" in one clear sentence in ${wantFr?'French':'English'}.`,0,{bg:false,maxOut:120})).text;H.defs[ck]=t;save();return t}catch(e){return 'Definition unavailable right now.'}
}

function tip(w,t){
  tipState={w,t,lang:(S.mind.wlang==='fr'||(S.mind.wlang!=='en'&&S.uiLang==='fr'))?'fr':'en'};
  let o=$('hTip');if(!o){o=document.createElement('div');o.id='hTip';o.className='c';document.body.appendChild(o)}
  o.innerHTML=`<div class="pillbar"><b>${esc(w)}</b><button class="b sm" style="margin:0" data-h="tipclose">✕</button></div><div class="m" style="margin-top:4px">${esc(t)}</div>${t!=='…'?`<div class="h-tip-actions"><button class="b sm pri" style="margin:0" data-h="tipword">${esc(tr('addToDb'))}</button></div>`:''}`;
}

async function autoCat(manual){
  if(ct||!hasAI())return;const u=S.words.filter(x=>!x.cat).slice(0,20);
  if(!u.length){if(manual)toast('All words already categorized');return}
  ct=1;if(manual)toast('Categorizing '+u.length+' words…');
  try{
    const r=(await ai(`Put each word in ONE short category (e.g. Medical, Everyday, Academic, Tricky spelling, French, Mind & Emotion). Use how it came up (src), its spelling, and acc (accuracy %). JSON {"word":"Category"}. Words: ${JSON.stringify(u.map(x=>({w:x.word,src:x.src,acc:Math.round((x.r+x.w+x.c)/3)})))}`,1,{bg:false,maxOut:400})).data;
    u.forEach(x=>x.cat=r[x.word]||'Everyday');save();if(manual)toast('Words categorized');
    if(((sec=='mind'&&sub=='words')||sec=='plan')&&typeof renderBg==='function')renderBg();
  }catch(e){if(manual)toast('Categorize failed: '+(e.message||e))}
  ct=0;
}

async function stg(){
  const H=h(),d=ld(),u={};
  for(let i=0;i<7;i++)(H.st[addDays(d,-i)]||[]).forEach(x=>u[x.a]=(u[x.a]||0)+x.m);
  if(!Object.keys(u).length)H.sg='Log a few days of app usage first.';
  else try{H.sg=(await ai(`Weekly screen time by app (minutes): ${JSON.stringify(u)}. Suggest ONE realistic, specific goal to reduce it, under 20 words. Return only the goal.`,0,{bg:false,maxOut:100})).text}catch(e){H.sg='Could not suggest goal ('+(e.message||e)+').'}
  save();if(sec=='plan'&&typeof renderBg==='function')renderBg();
}

document.addEventListener('click',async e=>{
  const c=e.target.closest('.wchip');
  if(c&&wh){const w=c.textContent.replace('★','').trim().toLowerCase();tip(w,'…');tip(w,await def(w));return}
  const t=e.target.closest('[data-h]');if(!t)return;
  const a=t.dataset.h,H=h(),d=ld();
  if(a=='tipclose'){const o=$('hTip');if(o)o.remove();return}
  else if(a=='tipword'){addWord(tipState.w,tipState.lang,'Word Hunt',tipState.t);toast('Saved “'+tipState.w+'” to Word DB');const o=$('hTip');if(o)o.remove();return}
  else if(a=='tipcard'){addCard(tipState.w,tipState.t||'Definition','Vocabulary');const nc=S.cards[S.cards.length-1];nc.program='General';nc.course='Vocabulary';nc.unit='Word Hunt';save();if(window.SFBus)SFBus.emit('cards:changed',{source:'wordhunt'});toast('Added “'+tipState.w+'” to Study → Vocabulary');const o=$('hTip');if(o)o.remove();return}
  else if(a=='add'){const ti=val('hTitle').trim();if(!ti)return;const rawT=val('hTime').trim();const normT=typeof normalizeTimeHHMM==='function'?normalizeTimeHHMM(rawT):rawT;const col=val('hColor')||(typeof calColor!=='undefined'?calColor:'#145343')||'#145343';S.plan.events.push({id:rid(),title:ti,cat:val('hCat')||'Personal',date:calSel,time:normT,color:col});save();if(window.SFBus)SFBus.emit('event:added',{title:ti});render()}
  else if(a=='fav'){const w=H.wotd[d];if(w){w.fav=w.fav?0:1;save();render()}}
  else if(a=='quiz')quiz();
  else if(a=='wotd')wotd(1);
  else if(a=='autocat')autoCat(1);
  else if(a=='st'){const x=val('sA').trim(),m=+val('sM');if(x&&m>0){(H.st[d]=H.st[d]||[]).push({a:x,m});save();if(window.SFBus)SFBus.emit('screentime:logged',{app:x,m});render()}}
  else if(a=='stx'){if(Array.isArray(H.st[d]))H.st[d].splice(+t.dataset.i,1);save();render()}
  else if(a=='stg')stg();
  else if(a=='sga'){const goal={id:rid(),title:H.sg,cat:'Personal',date:'',prog:0};if(typeof placeGoalOnCalendar==='function')placeGoalOnCalendar(goal);else{goal.date=addDays(d,7);S.plan.events=S.plan.events||[];S.plan.events.push({id:rid(),date:goal.date,title:goal.title,cat:'Personal',goalId:goal.id})}S.plan.goals.push(goal);H.sg='';save();if(window.SFBus)SFBus.emit('goal:updated',{});render()}
  else if(a=='cptok'){const x=$('hStk');x.select();x.setSelectionRange(0,99999);try{navigator.clipboard.writeText(x.value)}catch(_){}try{document.execCommand('copy')}catch(_){}t.textContent='Copied ✓';toast('Secret token copied')}
  else if(a=='sync'){H.roll=Math.min(11,Math.max(0,+val('hRoll')||0));if($('hDriveSort'))H.driveSortNotes=!!$('hDriveSort').checked;const link=val('hUrl').trim();if(window.SFCloud&&SFCloud.isAppsScriptUrl(link)){sm='Paste a Google Drive folder link.';return render()}localStorage.setItem('sf-surl',link);localStorage.setItem('sf-stok',val('hStk').trim());localStorage.setItem('sf-gpw',val('hGpw'));if($('hDriveCid'))localStorage.setItem('sf-drive-cid',val('hDriveCid').trim());save();sync(1)}
});

function merge(a,b){
  const n=a.t>=b.t?a:b,o=n===a?b:a,m=JSON.parse(JSON.stringify(n)),k=i=>i.id||JSON.stringify(i);
  const U=(x,y)=>{x=x||[];const s=new Set(x.map(k));return x.concat((y||[]).filter(i=>!s.has(k(i))))};
  const MMax=(x,y)=>{const r=Object.assign({},y||{});Object.entries(x||{}).forEach(([dk,v])=>{r[dk]=Math.max(+r[dk]||0,+v||0)});return r};
  ['cards','studyUnits','words','books','docs','lib','labs','sessions','models3d'].forEach(f=>m[f]=U(m[f],o[f]));
  m.plan=m.plan||{};['events','goals','courses','transcripts'].forEach(f=>m.plan[f]=U(m.plan[f],(o.plan||{})[f]));
  m.mind=m.mind||{};const om=o.mind||{};
  ['journal','wins','echoes','milestones','milestoneLedger','reminders'].forEach(f=>m.mind[f]=U(m.mind[f],om[f]));
  if(om.drivePhotoUrl&&!m.mind.drivePhotoUrl)m.mind.drivePhotoUrl=om.drivePhotoUrl;
  if(Array.isArray(om.photos)||Array.isArray(m.mind.photos))m.mind.photos=U(m.mind.photos,om.photos);
  if(om.finance||m.finance){
    const of=o.finance||{}, mf=m.finance||{};
    m.finance=Object.assign({},of,mf);
    if(of.autoFund||mf.autoFund){
      const oaf=of.autoFund||{}, maf=mf.autoFund||{};
      m.finance.autoFund=Object.assign({},oaf,maf,{
        fundingTransfers:U(maf.fundingTransfers,oaf.fundingTransfers),
        stagedOrders:U(maf.stagedOrders,oaf.stagedOrders),
        orderHistory:U(maf.orderHistory,oaf.orderHistory)
      });
    }
  }
  const rsKey=r=>`${r.d}|${r.acc}|${r.wpm}|${r.cwpm}`;
  const rsSeen=new Set((m.mind.readScores||[]).map(rsKey));
  m.mind.readScores=(m.mind.readScores||[]).concat((om.readScores||[]).filter(r=>!rsSeen.has(rsKey(r))));
  m.mind.badges=Object.assign({},om.badges,m.mind.badges);
  m.mind.rev=MMax(m.mind.rev,om.rev);
  m.mind.focus=MMax(m.mind.focus,om.focus);
  m.brain=Object.assign({},o.brain||{},m.brain||{});
  m.brain.policy=Object.assign({},(o.brain&&o.brain.policy)||{},(m.brain&&m.brain.policy)||{});
  const mNn=m.brain&&m.brain.neuralNet, oNn=o.brain&&o.brain.neuralNet;
  if(mNn||oNn){
    if(window.SFNeuralNet&&SFNeuralNet.mergeRemote){
      m.brain.neuralNet=SFNeuralNet.mergeRemote(mNn,oNn);
    }else{
      const mScore=(+(mNn&&mNn.modelVer)||0)*1e6+(+(mNn&&mNn.steps)||0);
      const oScore=(+(oNn&&oNn.modelVer)||0)*1e6+(+(oNn&&oNn.steps)||0);
      m.brain.neuralNet=mScore>=oScore?(mNn||oNn):(oNn||mNn);
    }
  }
  if(window.SFShift)m.mind.shift=SFShift.merge(m.mind.shift,om.shift);
  if(window.SFFeedback)m.brain.answerFeedback=SFFeedback.merge(m.brain.answerFeedback,o.brain&&o.brain.answerFeedback);
  if(window.SFLearner)m.brain.choiceModel=SFLearner.merge(m.brain.choiceModel,o.brain&&o.brain.choiceModel);
  const mBh=m.brain&&m.brain.behavior, oBh=o.brain&&o.brain.behavior;
  if((mBh||oBh)&&window.SFBehavior&&SFBehavior.mergeRemote){
    m.brain.behavior=SFBehavior.mergeRemote(mBh,oBh);
  }
  const mGm=m.brain&&m.brain.cardGenMatrix, oGm=o.brain&&o.brain.cardGenMatrix;
  if(mGm&&oGm&&mGm.angleWeights&&oGm.angleWeights){
    const wa=Math.max(1,+mGm.samples||1), wb=Math.max(1,+oGm.samples||1), tt=wb/(wa+wb);
    Object.keys(oGm.angleWeights).forEach(k=>{
      if(Number.isFinite(+oGm.angleWeights[k]))mGm.angleWeights[k]=Math.round(((+mGm.angleWeights[k]||1)*(1-tt)+(+oGm.angleWeights[k]||1)*tt)*100)/100;
    });
    mGm.samples=Math.max(+mGm.samples||0,+oGm.samples||0);
  }
  m.brain.proposals=U(m.brain.proposals,o.brain&&o.brain.proposals);
  m.brain.appliedEvo=U(m.brain.appliedEvo,o.brain&&o.brain.appliedEvo);
  m.brain.decisionLedger=U(m.brain.decisionLedger,o.brain&&o.brain.decisionLedger).slice(-500);
  if(o.brain&&o.brain.searchPriors&&m.brain.searchPriors){
    Object.keys(o.brain.searchPriors).forEach(sk=>{
      if(Number.isFinite(+o.brain.searchPriors[sk])){
        m.brain.searchPriors[sk]=Math.round((((+m.brain.searchPriors[sk]||1)+(+o.brain.searchPriors[sk]||1))/2)*100)/100;
      }
    });
  }
  const np=m.problems||{}, op=o.problems||{};
  m.problems=Object.assign({activeTrack:'math',activeUnit:'all',intertwine:false,tracks:{},daily:{},customQueue:[],seenIds:[],hist:[]},op,np);
  m.problems.daily=MMax(np.daily,op.daily);
  m.problems.customQueue=U(np.customQueue,op.customQueue);
  m.problems.savedConcepts=U(np.savedConcepts,op.savedConcepts);
  m.problems.qaDb=U(np.qaDb,op.qaDb).slice(0,300);
  // An answer rated on the other device keeps its rating and the version picked there.
  const qaRated=new Map((op.qaDb||[]).filter(q=>q&&q.id&&q.rate!==undefined).map(q=>[q.id,q]));
  m.problems.qaDb.forEach(q=>{const r=q&&q.rate===undefined&&qaRated.get(q.id);if(r)Object.assign(q,{a:r.a,f:r.f,rate:r.rate})});
  m.problems.roadmapProgress=Object.assign({},op.roadmapProgress||{},np.roadmapProgress||{});
  if(o.sec||m.sec){
    const os=o.sec||{}, ms=m.sec||{};
    m.sec=Object.assign({},os,ms);
    if(!ms.vault&&os.vault)m.sec.vault=os.vault;
    if(os.lockdown&&!ms.lockdown){m.sec.lockdown=true;m.sec.fullFreeze=!!os.fullFreeze;m.sec.lockdownReason=os.lockdownReason||ms.lockdownReason||''}
    m.sec.auditChain=U(ms.auditChain,os.auditChain).slice(-250);
  }
  m.problems.seenIds=[...new Set((np.seenIds||[]).concat(op.seenIds||[]))].slice(-120);
  const phKey=x=>`${x.ts||0}|${x.id||''}|${x.ok?1:0}`;
  const phSeen=new Set((np.hist||[]).map(phKey));
  m.problems.hist=(np.hist||[]).concat((op.hist||[]).filter(x=>x&&!phSeen.has(phKey(x))));
  m.problems.tracks={};
  ['math','chem','phys','eng','mcat','code'].forEach(tk=>{
    const a1=(np.tracks&&np.tracks[tk])||{lvl:1,rating:1000,streak:0,solved:0,attempted:0,weakUnits:[]};
    const b1=(op.tracks&&op.tracks[tk])||{lvl:1,rating:1000,streak:0,solved:0,attempted:0,weakUnits:[]};
    const pickTop=(+a1.rating||1000)>=(+b1.rating||1000)?a1:b1;
    m.problems.tracks[tk]={
      lvl:Math.max(+a1.lvl||1,+b1.lvl||1),
      rating:Math.max(+a1.rating||1000,+b1.rating||1000),
      streak:Math.max(+a1.streak||0,+b1.streak||0),
      solved:Math.max(+a1.solved||0,+b1.solved||0),
      attempted:Math.max(+a1.attempted||0,+b1.attempted||0),
      weakUnits:Array.isArray(pickTop.weakUnits)?pickTop.weakUnits.slice(0,8):[]
    };
  });
  const nh=m.hub||{},oh=o.hub||{};
  m.hub=Object.assign({},oh,nh);
  m.hub.defs=Object.assign({},oh.defs,nh.defs);
  m.hub.pass=Object.assign({},oh.pass,nh.pass);
  m.hub.matrixGoals=U(nh.matrixGoals,oh.matrixGoals);
  if(nh.matrixCriteria&&oh.matrixCriteria&&oh.matrixCriteria.empirical){
    m.hub.matrixCriteria=Object.assign({},oh.matrixCriteria,nh.matrixCriteria);
    const me=Object.assign({},nh.matrixCriteria.empirical||{});
    ['impact','urgency','effort','risk'].forEach(ck=>{
      if(Number.isFinite(+oh.matrixCriteria.empirical[ck])){
        me[ck]=Math.round((((+me[ck]||0.25)+(+oh.matrixCriteria.empirical[ck]||0.25))/2)*1000)/1000;
      }
    });
    m.hub.matrixCriteria.empirical=me;
  }
  m.hub.wotd=Object.assign({},oh.wotd);
  Object.entries(nh.wotd||{}).forEach(([dk,v])=>{const prev=m.hub.wotd[dk];m.hub.wotd[dk]=Object.assign({},prev,v,{fav:(prev&&prev.fav)||(v&&v.fav)?1:0})});
  const mst=Object.assign({},oh.st||{});
  Object.entries(nh.st||{}).forEach(([dk,arr])=>{const prev=Array.isArray(mst[dk])?mst[dk]:[];const seen=new Set(prev.map(x=>`${x.a}|${x.m}`));mst[dk]=prev.concat((Array.isArray(arr)?arr:[]).filter(x=>!seen.has(`${x.a}|${x.m}`)))});
  m.hub.st=mst;
  return m;
}

async function rl(put,digest,driveNotes,driveShards){
  const payload={k:stk(),dev:(window.SFSecurity&&SFSecurity.getDeviceId)?SFSecurity.getDeviceId():''};
  if(put)payload.put=put;
  if(digest)payload.digest=digest;
  if(Array.isArray(driveNotes)&&driveNotes.length)payload.driveNotes=driveNotes;
  if(Array.isArray(driveShards)&&driveShards.length)payload.driveShards=driveShards;
  if(!window.SFCloud)throw new Error('Cloud module missing');
  const j=await SFCloud.request(payload);
  if(window.SFSecurity&&SFSecurity.applyRemoteSyncSecurityFlags)SFSecurity.applyRemoteSyncSecurityFlags(j);
  if(j.err)throw new Error(j.err);
  return j;
}

function buildDriveScaleManifest(){
  const cards=Array.isArray(S.cards)?S.cards:[];
  const books=Array.isArray(S.books)?S.books:[];
  const libs=Array.isArray(S.lib)?S.lib:[];
  const cardShardSize=(window.SFStorage&&SFStorage.CARD_SHARD_SIZE)||2500;
  const pageChunkSize=(window.SFStorage&&SFStorage.PAGE_CHUNK_SIZE)||100;
  const cardShards=Math.max(1,Math.ceil(cards.length/cardShardSize));
  const notePages=libs.reduce((s,d)=>s+Math.max(1,+d.n||1),0);
  const noteChunks=libs.reduce((s,d)=>s+Math.max(1,Math.ceil(Math.max(1,+d.n||1)/pageChunkSize)),0);
  const bookPages=books.reduce((s,b)=>s+Math.max(0,+b.pages||0),0);
  const bookChunks=books.reduce((s,b)=>s+Math.ceil(Math.max(0,+b.pages||0)/pageChunkSize),0);
  const estDriveMb=(((cards.length*540)+(notePages*1850)+(bookPages*1750))/(1024*1024));
  return {
    cards:cards.length,
    cardShards,
    notes:libs.length,
    notePages,
    noteChunks,
    books:books.length,
    bookPages,
    bookChunks,
    totalShards:cardShards+noteChunks+bookChunks,
    estDriveMb:Math.round(estDriveMb*10)/10
  };
}

async function buildDriveShardPayload(){
  const cards=Array.isArray(S.cards)?S.cards:[];
  const books=Array.isArray(S.books)?S.books:[];
  const cardShardSize=(window.SFStorage&&SFStorage.CARD_SHARD_SIZE)||2500;
  const sigs=h().driveShardSigs=h().driveShardSigs||{};
  const out=[];
  if(cards.length>cardShardSize&&gpw()){
    const num=Math.ceil(cards.length/cardShardSize);
    for(let si=0;si<num&&out.length<4;si++){
      const slice=cards.slice(si*cardShardSize,(si+1)*cardShardSize);
      const last=slice[slice.length-1]||{};
      const sig=`c:${si}:${slice.length}:${last.id||''}:${last.due||0}:${last.reps||0}`;
      const id=`cardshard_${si}`;
      if(sigs[id]===sig)continue;
      const enc=await encryptBackup(JSON.stringify(slice),gpw());
      out.push({id,title:`cards-shard-${String(si).padStart(3,'0')}.sfenc`,ext:'SFENC',path:['StudyForge','Cards'],moveOnly:false,content:enc,sig});
    }
  }
  if(books.length>80&&gpw()){
    const sig=`b:${books.length}:${(books[books.length-1]||{}).id||''}`;
    if(sigs.books_catalog!==sig){
      const enc=await encryptBackup(JSON.stringify(books),gpw());
      out.push({id:'books_catalog',title:'books-catalog.sfenc',ext:'SFENC',path:['StudyForge','Books'],moveOnly:false,content:enc,sig});
    }
  }
  return out;
}

async function buildDriveSyncPayload(){
  if(h().driveSortNotes===false||typeof buildDriveLibraryPlan!=='function')return [];
  const plan=buildDriveLibraryPlan();
  const sigs=h().driveNoteSigs=h().driveNoteSigs||{};
  const getPgs=(window.SFStorage&&SFStorage.tgetPages)?SFStorage.tgetPages:tget;
  const out=[];
  let contentSent=0;
  for(let i=0;i<plan.items.length;i++){
    const it=plan.items[i];
    const sig=`${it.pathStr}|${it.title}|${it.ext}|${it.n}`;
    if(sigs[it.id]===sig)continue;
    let content='';
    const prevSig=sigs[it.id]||'';
    const prevTail=prevSig?prevSig.split('|').slice(1).join('|'):'';
    const curTail=`${it.title}|${it.ext}|${it.n}`;
    const moveOnly=!!(prevSig&&prevTail===curTail);
    if(!moveOnly&&contentSent<8){
      if(it.kind==='doc')content=String(it.body||'').slice(0,60000);
      else if(typeof getPgs==='function'){
        const pgs=await getPgs(it.id);
        if(Array.isArray(pgs))content=pgs.join('\n\n--- Page ---\n\n').slice(0,60000);
      }
      contentSent++;
    }
    out.push({id:it.id,title:it.title,ext:it.ext,path:it.path,moveOnly,content,sig});
  }
  return out;
}

/** Joins the copy shared by all of the person's devices (js/35-shared-sync.js) with this one. */
async function sharedSync(manual){
  // Closing or switching away leaves only a moment, so send the main data at once and skip the files.
  const leaving=document.hidden;
  const restoring=()=>typeof _restorePending!=='undefined'&&_restorePending;
  busy=1;let changed=false;
  try{
    sm='Syncing…';
    const r=await SFShared.round({
      force:!!manual||!!leaving,
      mergeState:(theirs,was)=>{
        if(restoring())throw new Error('a backup is being restored');
        const heavy=theirs._neuralHeavy,mine=S,sec=S.sec;
        delete theirs._neuralHeavy;delete theirs.sec;
        S=SFShared.mergeInto(merge(mine,theirs),mine,theirs,was);
        S.sec=sec;normState();
        if(heavy&&window.SFNeuralNet&&SFNeuralNet.mergeHeavyState)SFNeuralNet.mergeHeavyState(heavy);
      },
      exportState:()=>{
        if(restoring())throw new Error('a backup is being restored');
        const out=Object.assign({},S);delete out.sec;
        const heavy=window.SFNeuralNet&&SFNeuralNet.exportHeavyState?SFNeuralNet.exportHeavyState():null;
        if(heavy)out._neuralHeavy=heavy;
        return out;
      }
    });
    changed=r.changed;
    if(changed){
      if(window.SFStorage&&SFStorage.markCardsDirty)SFStorage.markCardsDirty();
      if(typeof persistHeavyToIdb==='function')await persistHeavyToIdb();
      try{localStorage.setItem(K,buildCompactLsPayload())}catch(_){}
    }
    const left=leaving?0:await SFShared.syncFiles();
    if(!r.waiting)lastSync=S.t;
    sm=left?`Synced, ${left} file${left===1?'':'s'} still to go`:'Synced '+new Date().toLocaleTimeString();
    if(left)setTimeout(()=>{if(!document.hidden)sync()},4000);
  }catch(e){sm='Sync failed ('+(e.message||e)+')'}
  busy=0;
  if(manual)render();
  else if(changed&&typeof renderBg==='function')renderBg();
}
async function sync(manual){
  if(busy)return;
  // Do not merge or upload until IndexedDB hydration finished successfully.
  // A failed read leaves memory partial, and that copy must not replace remote history.
  if(typeof _idbHydrated!=='undefined'&&(!_idbHydrated||_idbHydrateFailed)){
    sm='Sync paused until local study history finishes loading.';
    if(manual&&typeof render==='function')render();
    return;
  }
  // Restore holds the backup in memory before it is durable. Sync must not upload,
  // merge, or persist that unrestored copy, including auto-sync and visibility sync.
  if(typeof _restorePending!=='undefined'&&_restorePending){
    sm='Sync paused until backup restore finishes.';
    if(manual&&typeof render==='function')render();
    return;
  }
  if(window.SFShared&&SFShared.on())return sharedSync(manual);
  if(!gpw()){sm='Add the passphrase first.';if(manual)render();return}
  const restoreBlocksSync=()=>{
    // Recheck after every await. Restore can start while sync is waiting on the network.
    if(typeof _restorePending==='undefined'||!_restorePending)return false;
    sm='Sync paused until backup restore finishes.';
    return true;
  };
  const can=window.SFCloud?await SFCloud.canSync():false;
  if(restoreBlocksSync()){if(manual&&typeof render==='function')render();return}
  if(!can){sm=surl()?'Connect Google Drive, or open the local Study Forge server.':'Add a Drive folder link or open the local Study Forge server.';if(manual)render();return}
  let dirty=0;busy=1;let paused=false;
  try{
    sm='Syncing…';
    const res=await rl();
    if(restoreBlocksSync())paused=true;
    const raw=paused?'':(res.data||res.raw||'');
    if(!paused&&raw&&raw.length>2){
      const rm=JSON.parse(await decryptBackup(raw,gpw()));
      if(restoreBlocksSync())paused=true;
      if(!paused){
        const rmHeavy=rm&&rm._neuralHeavy;
        if(rm){delete rm._neuralHeavy;delete rm._backupBundle}
        dirty=rm.t>S.t;S=merge(S,rm);normState();
        if(rmHeavy&&window.SFNeuralNet&&SFNeuralNet.mergeHeavyState)SFNeuralNet.mergeHeavyState(rmHeavy);
        if(typeof persistHeavyToIdb==='function')await persistHeavyToIdb();
        if(restoreBlocksSync())paused=true;
        if(!paused){try{localStorage.setItem(K,buildCompactLsPayload())}catch(_){}}
      }
    }
    if(!paused&&res.brief){SFBrain.applyBrief(res.brief);dirty=1;if(pend&&h().pass[ld()]){pend=false;setTimeout(()=>passage(),300)}}
    if(!paused){
      const dNotes=await buildDriveSyncPayload();
      if(restoreBlocksSync())paused=true;
      const dShards=paused?[]:await buildDriveShardPayload();
      if(!paused&&restoreBlocksSync())paused=true;
      if(!paused){
        const nnHeavy=(window.SFNeuralNet&&SFNeuralNet.exportHeavyState)?SFNeuralNet.exportHeavyState():null;
        const syncBase=(S.cards&&S.cards.length>2500)?JSON.parse(buildCompactLsPayload()):Object.assign({},S);
        if(nnHeavy)syncBase._neuralHeavy=nnHeavy;
        const syncSnap=JSON.stringify(syncBase);
        const sealed=await encryptBackup(syncSnap,gpw());
        if(restoreBlocksSync())paused=true;
        if(!paused){
          // Restore can start and finish while encryptBackup is awaiting PBKDF2.
          // Recheck the live snapshot so a sealed pre-restore copy is not uploaded.
          const nnHeavyNow=(window.SFNeuralNet&&SFNeuralNet.exportHeavyState)?SFNeuralNet.exportHeavyState():null;
          const syncNow=(S.cards&&S.cards.length>2500)?JSON.parse(buildCompactLsPayload()):Object.assign({},S);
          if(nnHeavyNow)syncNow._neuralHeavy=nnHeavyNow;
          if(JSON.stringify(syncNow)!==syncSnap){
            paused=true;
            sm='Sync paused because local study history changed.';
          }
        }
        if(!paused){
          const putRes=await rl(sealed,SFBrain.buildDigest(),dNotes,dShards);
          if(restoreBlocksSync())paused=true;
          if(!paused&&putRes&&!putRes.err){
            if(dNotes.length){
              const sigs=h().driveNoteSigs=h().driveNoteSigs||{};
              dNotes.forEach(n=>{sigs[n.id]=n.sig});
            }
            if(dShards.length){
              const ss=h().driveShardSigs=h().driveShardSigs||{};
              dShards.forEach(sh=>{ss[sh.id]=sh.sig});
            }
            if(dNotes.length||dShards.length)save();
          }
          if(!paused){lastSync=S.t;sm='Synced '+new Date().toLocaleTimeString()+(putRes&&putRes.driveSynced?` · Drive: ${putRes.driveSynced}`:'');}
        }
      }
    }
  }catch(e){if(!paused){lastSync=S.t;sm='Sync failed ('+(e.message||e)+')'}}
  busy=0;
  if(manual)render();
  else if(!paused&&dirty&&typeof renderBg==='function')renderBg();
}

// ---- Desktop Electron Auto-Backup Bridge (Typed IPC via preload.js) ----
window.SFDesktopStatus=null;
let _sfAutoSkipNotified=false;
function applyDesktopBackupResult(j,fromEvent){
  if(!j||typeof j!=='object')return;
  if(!window.SFDesktopStatus)window.SFDesktopStatus={desktop:true};
  window.SFDesktopStatus.lastMode=j.mode||'auto';
  window.SFDesktopStatus.lastStatus=!j.ok&&j.ok!==undefined?'failed':j.saved?'saved':j.skipped?'skipped':'unknown';
  window.SFDesktopStatus.lastError=j.error||'';
  if(j.file)window.SFDesktopStatus.lastBackupFile=j.file;
  if(j.ts)window.SFDesktopStatus.lastBackupTs=j.ts;
  if(j.sha256)window.SFDesktopStatus.lastSha256=j.sha256;
  if(j.dir)window.SFDesktopStatus.backupDir=j.dir;
  if(window.SFBus)window.SFBus.emit('desktop:backup-result',j);
  if(j.ok===false){
    toast('Desktop backup failed: '+(j.error||'Unknown error'));
  }else if(j.saved){
    toast((j.mode==='auto'?'Weekly auto-backup saved: ':'Saved backup: ')+(j.file||''));
  }else if(j.skipped&&(j.mode==='manual'||!_sfAutoSkipNotified)){
    if(j.mode!=='manual')_sfAutoSkipNotified=true;
    toast('Weekly auto-backup skipped (recent backup: '+(j.file||'up to date')+')');
  }
  if(!fromEvent||j.ok===false||j.saved||j.skipped){
    if(sec==='settings'&&typeof renderBg==='function')renderBg();
  }
}
window.SFDesktopBackup=async function(force=false){
  if(!window.SFDesktopBridge||!window.SFDesktopBridge.isDesktop)return null;
  if(typeof _idbHydrated!=='undefined'&&(!_idbHydrated||_idbHydrateFailed)){
    const fail={ok:false,mode:force?'manual':'auto',saved:false,skipped:true,error:'Local study history is not fully loaded yet.',ts:Date.now()};
    applyDesktopBackupResult(fail,false);
    return fail;
  }
  try{
    const obj=(window.SFStorage&&SFStorage.exportBackupObject)?await SFStorage.exportBackupObject():null;
    if(!obj)throw new Error('Local study history is not fully loaded yet.');
    const j=await window.SFDesktopBridge.writeBackup(JSON.stringify(obj),!!force);
    if(!j)return null;
    if(typeof window.SFDesktopBridge.onBackupResult!=='function'){
      applyDesktopBackupResult(j,false);
    }
    return j;
  }catch(err){
    const fail={ok:false,mode:force?'manual':'auto',saved:false,skipped:false,error:(err&&err.message)||'IPC error',ts:Date.now()};
    applyDesktopBackupResult(fail,false);
    return fail;
  }
};
if(window.SFDesktopBridge&&window.SFDesktopBridge.isDesktop){
  window.SFDesktopBridge.getStatus().then(st=>{
    if(st&&st.desktop){
      window.SFDesktopStatus=Object.assign(window.SFDesktopStatus||{},st);
      if(sec==='settings'&&typeof renderBg==='function')renderBg();
    }
  }).catch(()=>{});
  if(typeof window.SFDesktopBridge.onBackupResult==='function'){
    window.SFDesktopBridge.onBackupResult(res=>applyDesktopBackupResult(res,true));
  }
  if(typeof window.SFDesktopBridge.onCommand==='function'){
    window.SFDesktopBridge.onCommand(cmd=>{
      if(cmd==='backup:now')window.SFDesktopBackup(true);
      else if(cmd==='backup:auto')window.SFDesktopBackup(false);
      else if(cmd==='palette'&&window.SFPalette)window.SFPalette.toggle();
      else if(cmd==='quickcapture'&&window.SFQuickCapture)window.SFQuickCapture.open('card');
      else if(typeof cmd==='string'&&cmd.startsWith('route:')){
        const parts=cmd.split(':');
        if(typeof setRoute==='function')setRoute(parts[1]||'plan',parts[2]||'');
      }
    });
  }
}

// ---- PWA Install & Service Worker Manager ----
let deferredPrompt=null;
const isStandalone=()=>window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
window.SFApp={
  isStandalone,
  canPrompt:()=>!!deferredPrompt,
  async install(){
    if(!deferredPrompt)return false;
    deferredPrompt.prompt();
    const res=await deferredPrompt.userChoice;
    deferredPrompt=null;
    render();
    return res&&res.outcome==='accepted';
  }
};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredPrompt=e;if(sec==='plan'||sec==='settings')renderBg()});
window.addEventListener('appinstalled',()=>{deferredPrompt=null;toast('StudyForge installed as an app ✓');renderBg()});
document.addEventListener('click',e=>{const b=e.target.closest('[data-app="install"]');if(b)window.SFApp.install()});
if('serviceWorker' in navigator&&/^https?:/.test(location.protocol)){
  window.addEventListener('load',()=>{navigator.serviceWorker.register('./sw.js').catch(()=>{})});
}

// ---- Boot & Hash Routing ----
const _r=render;
render=function(preserveAll){_r(preserveAll);if(locked)return;if(pend){pend=false;setTimeout(()=>passage(),220)}else if(sec=='journal'&&sub=='daily'){SFBrain.ensureSectionIAuto()}};
window.renderBg=()=>render(true);

calSel=ld();calYear=+calSel.slice(0,4);calMonth=+calSel.slice(5,7)-1;
const hash=(location.hash||'').replace(/^#/,'').split('/');
const validG=NAV.find(x=>x.id===hash[0]);
if(hash[0]==='brief'&&hash[1]==='jobs'){sec='brief';sub='jobs';openNavGrp='plan'}
else if(hash[0]==='brief'){sec='plan';sub='cal';openNavGrp='plan'}
else if(hash[0]==='plan'||hash[0]==='tracking'||(hash[0]==='journal'&&hash[1]==='tracking')){const canon=canonicalRoute(hash[0],hash[1]||'');sec=canon.g;sub=canon.s;openNavGrp=sec}
else if(hash[0]==='finance'){sec='finance';sub=['budget','invest','research','auto'].includes(hash[1])?hash[1]:'budget';openNavGrp='finance'}
else if(hash[0]==='study'&&(hash[1]==='import'||hash[1]==='add'||hash[1]==='lib')){const canon=canonicalRoute('study',hash[1]);sec=canon.g;sub=canon.s;openNavGrp=sec}
else if(validG){sec=validG.id;sub=(validG.subs.some(x=>x[0]===hash[1])?hash[1]:(validG.subs[0]?validG.subs[0][0]:''));openNavGrp=sec}
else{sec='plan';sub='cal';openNavGrp='plan'}
try{if(history&&history.replaceState){const keepNotify=/[?&]sfNotify=1\b/.test(location.search||'');history.replaceState({sf:1,sec,sub,settingsTab:typeof settingsTab!=='undefined'?settingsTab:'app',n:0},'',(keepNotify?(location.search||''):'')+`#${sec}${sub?'/'+sub:''}`)}}catch(e){}
SFBrain.seedDefaultMatrixGoals();
render();
if(typeof hydrateHeavyFromIdb==='function')hydrateHeavyFromIdb();
if(window.SFGameLink)SFGameLink.start();
if(window.SFGameCloud)SFGameCloud.start();

document.addEventListener('click',function(ev){
  const el=ev.target.closest('[data-act]');
  if(!el)return;
  if(el.getAttribute('data-act')==='goHome'){ev.preventDefault();setRoute('plan','cal')}
},true);

window.addEventListener('DOMContentLoaded',function(){SFBrain.ensureSectionIAuto()});
const canAutoSync=()=>!!gpw()||!!(window.SFShared&&SFShared.on());
setInterval(()=>{if(canAutoSync()&&S.t>lastSync&&!document.hidden)sync()},45000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&canAutoSync())sync()});
// The next device to open should find what was just done here.
document.addEventListener('visibilitychange',()=>{if(document.hidden&&window.SFShared&&SFShared.on()&&S.t>lastSync)sync()});
setTimeout(()=>{if(canAutoSync())sync()},2500);
if(window.SFCloud&&SFCloud.resumeOauthFromQuery)SFCloud.resumeOauthFromQuery().then(ok=>{if(ok&&typeof toast==='function')toast('Google Drive connected')}).catch(err=>{if(typeof toast==='function')toast(err.message||'Drive sign-in failed')});
setTimeout(()=>{if(window.SFSecurity&&SFSecurity.pollRemoteKillSwitch)SFSecurity.pollRemoteKillSwitch()},1800);
setInterval(()=>{if(window.SFSecurity&&SFSecurity.pollRemoteKillSwitch)SFSecurity.pollRemoteKillSwitch()},60000);
})();
