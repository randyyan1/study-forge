// ==================== NAVIGATION STRUCTURE ====================
const NAV=[
  {id:'plan',labelKey:'hub',subs:[['cal','today'],['grades','grades']]},
  {id:'study',labelKey:'study',noteKey:'study',subs:[
    ['review','review'],['notes','notes'],['library','library'],['import','importSub'],
    ['problems','problems'],['qm','qm'],['anat','anat'],['labs','labs']
  ]},
  {id:'read',labelKey:'read',subs:[['reader','reader'],['books','books']]},
  {id:'journal',labelKey:'journal',subs:[
    ['write','write'],['daily','daily'],['recaps','recaps'],['tracking','tracking']
  ]},
  {id:'mind',labelKey:'mind',subs:[
    ['words','words'],['wordhunt','wordhunt'],['coach','coach'],
    ['eye','eye'],['focus','focus']
  ]},
  {id:'finance',labelKey:'finance',subs:[['budget','finBudget'],['invest','finInvest'],['research','finResearch'],['auto','finAuto']]},
  {id:'settings',labelKey:'settings',subs:[]}
];
let sec='plan', sub='cal', drawerOpen=false, openNavGrp='plan';

function exitNativeFs(){try{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})}catch(e){}}
function toggleNativeFs(){
  try{
    if(document.fullscreenElement){document.exitFullscreen().catch(()=>{});return}
    const el=document.documentElement;
    if(el.requestFullscreen)el.requestFullscreen().catch(()=>{toast(tr('fsFallback'))});
    else if(el.webkitRequestFullscreen)el.webkitRequestFullscreen();
    else toast(tr('fsFallback'));
  }catch(e){toast(tr('fsFallback'))}
}
function setRoute(g,s){
  stopEye();stopTTS();stopAllRec();
  if(wti){clearInterval(wti);wti=null}
  const ht=$('hTip');if(ht)ht.remove();
  if(sec=='read'&&g!='read'){exitNativeFs();rToolsOpen=false}
  if(sec=='study'&&sub=='anat')unmount3D();
  if(g!='study'||(s&&s!='review')){focusCardId=null;cardEditOpen=false;reviewActive=false;reviewFs=false;cardStartedTs=0}
  if(g!='study')studyPregameDone=false;
  if(g=='plan'&&s=='goals'){g='journal';s='tracking';journalTrackTab='goals'}
  if(g=='plan'&&s=='agenda'){g='journal';s='tracking';journalTrackTab='calendar'}
  if(g=='tracking'&&s=='finance'){g='finance';s='budget'}
  else if(g=='tracking'){journalTrackTab=s||'goals';g='journal';s='tracking'}
  if(g=='plan'&&s=='matrix'){s='cal'}
  if(g=='study'&&s=='add'){noteToCardsOpen=true;newCardOpen=true;s='library'}
  if(g=='study'&&s=='lib'){s='library'}
  if(sec!=g)openNavGrp=g;
  sec=g; sub=s||''; drawerOpen=false;
  try{if(history&&history.replaceState)history.replaceState(null,'',`#${sec}${sub?'/'+sub:''}`)}catch(e){}
  if(window.SFBus)SFBus.emit('route:changed',{sec,sub});
  renderDrawer(); render(); scrollTo(0,0);
}
function activeTitle(){
  const g=NAV.find(x=>x.id==sec);
  if(!g)return '';
  return tr(g.labelKey);
}
function renderDrawer(){
  $('activeSecLabel').textContent=activeTitle();
  $('drawerBg').classList.toggle('open',drawerOpen);
  $('drawer').classList.toggle('open',drawerOpen);
  $('drawer').innerHTML=`
    <div class="drawer-head">
      <span class="drawer-title">Menu</span>
      <button class="b sm drawer-close" data-a="closedrawer" aria-label="Close menu">✕</button>
    </div>
    ${NAV.map(g=>{
      if(!g.subs.length){
        return `<div class="nav-grp"><button class="nav-grp-btn${sec==g.id?' active':''}" data-a="navgo" data-g="${g.id}" data-s=""><span>${tr(g.labelKey)}</span></button></div>`;
      }
      const isOpen=openNavGrp==g.id;
      return `<div class="nav-grp">
        <button class="nav-grp-btn${sec==g.id?' active':''}" data-a="navgrp" data-g="${g.id}">
          <span>${tr(g.labelKey)}</span>
          <span class="nav-chev">${isOpen?'▴':'▾'}</span>
        </button>
        ${isOpen?`<div class="nav-sub-list">${g.subs.map(([k,lbl])=>`<button class="nav-sub${sec==g.id&&sub==k?' on':''}" data-a="navgo" data-g="${g.id}" data-s="${k}">${tr(lbl)}</button>`).join('')}</div>`:''}
      </div>`;
    }).join('')}
  `;
}


// ==================== VIEW & SESSION STATE ====================
let deck='All', curCard=null, cardShown=false, cardAns='', cardFb='', cardOptOpen=false, cardEditOpen=false, focusCardId=null, studyFilterOpen=false, studyPregameDone=false, reviewActive=false, reviewFs=false, reviewQuery='', cardStartedTs=0, selectedClasses=[], journalTrackTab='goals', noteActiveId='', noteReaderActive=false, probMode='practice', calColor='#145343';
let addTagsOpen=false, addAiOpen=false, libTab='cards', libQuery='';
let newUnitOpen=false, noteToCardsOpen=false, newCardOpen=false, revScopeChosen=false;
let prefillProg='', prefillYear='', prefillCourse='', prefillUnit='', ntcTextDraft='', ntcNoteId='', revPracticeAll=false;
let qmTab='quiz', qz=null, mt=null, addMsg='', genBusy=false;
let jSparkOpen=false, jSpark='', jEchoOn=false, jPaperBusy=false, jPaperRes='', jQuickId='', jQuickMode='', jQuickTitle='', jQuickDate='', lastJournalId='', demoEcho=null, recapBusy=false, recapTxt='';
let wFilter='all', wAiBusy=false, wDrill=null;
let wh=null, wti=null, wdrag=false, wStreak=0, wBestStreak=0, wFloat={text:'',cls:''};
let coachTab='spell', spCur=null, spLang=S.uiLang||'en', spListening=false, spStep='say', spRec=null, spRes='';
let rcSrc='builtin:0', rcText='', rcLang='en', rcRunning=false, rcT0=0, rcLive='', rcReport=null, rcManual=false, rcRec=null;
let eyeMode='pursuit', eyeRunning=false, eyeRaf=null, eyeDur=30, eyeSpeed=+(S.brain&&S.brain.policy&&S.brain.policy.eyeSpeed)||1.0, eyeSize=20;
let eyeElapsed=0, eyeLast=0, eyeFlashes=0, eyeHits=0, eyeFlashUntil=0, eyeFlashHit=false, eyeNextFlash=0, eyeNextJump=0, eyeSweepIdx=0, eyeSweepWord='FOCUS', eyeTgt={x:.5,y:.5,z:.5}, eyeTrail=[], eyeCombo=0, eyeUnityOpen=false;
let ft=null, fti=null, dr=null;
let cd=null, rtx=[], pdfDocObj=null, readerFs=false, readerChrome=true, rsOpen=false, rHlOpen=false, rToolsOpen=false, rQuickMode='', rQuickText='', rQuickBack='', rQuickNote='', rQuickDeck='', rLastDocKey='', rSpk=false, lastSel='', pageActiveMs=0, pageStartTs=0, pageLastActTs=0, rMsg='', bookGenBusyId='';
let settingsTab='app';
let anatModel='body', anatSubject='anat', anatPathSys='cardio', anatPathId='none', anatMol='H2O', anatAtom='Na', anatChemMode='mol', anatPhysSim='pendulum', engSubModel='rocket', anatSelected=null, anatPlaying=true, anatSpeed=1.0, anatArr='nsr', anatLayerVis={skeletal:true,cardio:true,resp:true,endo:true,nervous:true,visceral:true}, anatUnityOpen=false, anatFs=false, anatMorph=0, anatScale=1.0, anatWire=false, anatTint='', anatSpecOpen=false, anatAddSubOpen=false;
let labIdx=0, labVerifyOpen=false, labSubmitted=false, labFrames=[], labSpoken='', labPaperB64='', labTyped='', labGradeRes='', labAudit={}, labDebrief=[], labBusy=false, labListening=false, labVRec=null, labCamOn=false, labCamInt=null, labStream=null, labCreateOpen=false, labDebriefBusy=false, labStartedTs=0;
let labKinetic={sterile:true,cadence:true,overlay:true,lastZone:'sterile',steers:0,pauses:0,breaches:0,samples:0,steadyPct:100,lastMoveTs:0,prevGray:null};
let goalFilter='all', calSel=today(), calYear=+today().slice(0,4), calMonth=+today().slice(5,7)-1;
let tipState={w:'',t:'',lang:'en'};
let pendingGoal=null, pendingReflect=null, activeSession=null;

function renderModal(){
  const mr=$('modalRoot');if(!mr)return;
  if(pendingGoal){
    const echoHtml=pendingGoal.echo?`<div class="notice info sf-note-body" style="margin-bottom:10px">
      <div class="m"><b>Remember when…</b> (${esc(pendingGoal.echo.created||'')})</div>
      <div class="echo-calligraphy" style="font-size:19px;margin:4px 0">“${esc(pendingGoal.echo.txt)}”</div>
    </div>`:'';
    mr.innerHTML=`<div class="overlay"><div class="modal">
      <h2>${pendingGoal.kind==='Study'?'Pregame Reflection':'Start '+esc(pendingGoal.kind)+' Session'}</h2>
      <div class="m" style="margin-bottom:10px">${esc(pendingGoal.title)}</div>
      ${echoHtml}
      <label class="m"><b>${pendingGoal.kind==='Study'?'Intention / focus before reviewing (optional)':'Intention / goal (optional)'}</b><input id="gGoal" placeholder="e.g. Slow down on mechanisms and recall why"></label>
      <label class="m"><b>Target minutes</b><input id="gMin" type="number" min="5" max="180" value="25"></label>
      <div class="modal-actions">
        <button class="b pri" data-a="gstart">Start</button>
        <button class="b" data-a="gskip">Skip</button>
      </div>
    </div></div>`;
    return;
  }
  if(pendingReflect){
    const echoHtml=pendingReflect.echo?`<div class="notice info sf-note-body" style="margin-bottom:10px">
      <div class="m"><b>Remember when…</b> (${esc(pendingReflect.echo.created||'')})</div>
      <div class="echo-calligraphy" style="font-size:19px;margin:4px 0">“${esc(pendingReflect.echo.txt)}”</div>
    </div>`:'';
    mr.innerHTML=`<div class="overlay"><div class="modal">
      <h2>Session Complete · ${esc(pendingReflect.kind)}</h2>
      <div class="m" style="margin-bottom:10px">${esc(pendingReflect.title)} · ${pendingReflect.mins} min${pendingReflect.wpm?' · '+pendingReflect.wpm+' WPM':''}</div>
      ${echoHtml}
      <label class="m"><b>Quick reflection (optional, saved to Journal)</b><textarea id="rTxt" placeholder="One takeaway or question to carry forward…"></textarea></label>
      <div class="modal-actions">
        <button class="b pri" data-a="rsave">Save &amp; Finish</button>
        <button class="b" data-a="rskip">Skip</button>
      </div>
    </div></div>`;
    return;
  }
  mr.innerHTML='';
}
function openGoalGate(kind,title,onStart){
  const echo=(window.SFBrain&&SFBrain.pickPertinentEcho)?SFBrain.pickPertinentEcho({kind:kind==='Study'?'study_pre':'session_pre',query:title}):null;
  pendingGoal={kind,title,echo,onStart};
  renderModal();
}
function openPostReflect(){
  const s=activeSession||{kind:'Study',title:deck||'Session',t0:Date.now()-600000};
  const mins=Math.max(1,Math.round((Date.now()-(s.t0||Date.now()))/60000));
  const echo=(window.SFBrain&&SFBrain.pickPertinentEcho)?SFBrain.pickPertinentEcho({kind:'study_post',sessionMinutes:mins,query:s.title}):null;
  pendingReflect={kind:s.kind,title:s.title,mins,wpm:s.wpm||0,echo};
  activeSession=null;
  renderModal();
}
function stopAllRec(){
  [spRec,rcRec,labVRec].forEach(r=>{if(r){try{r.abort()}catch(e){}}});
  spRec=null;rcRec=null;labVRec=null;
  spListening=false;rcRunning=false;labListening=false;
  if(typeof hdRec!=='undefined'&&hdRec){try{hdRec.stop()}catch(e){}}
  if(typeof hdStream!=='undefined'&&hdStream){try{hdStream.getTracks().forEach(t=>t.stop())}catch(e){}hdStream=null}
  if(typeof stopLabCam==='function')stopLabCam();
}
function bumpRev(){const d=today();S.mind.rev[d]=(S.mind.rev[d]||0)+1}

document.addEventListener('selectionchange',()=>{
  if(sec=='read'&&cd){
    const s=String(window.getSelection?getSelection():'').trim();
    if(s)lastSel=s;
  }
});
document.addEventListener('visibilitychange',()=>{
  if(!(sec=='read'&&cd))return;
  if(document.hidden){if(typeof pauseReaderClock==='function')pauseReaderClock();else if(pageStartTs){pageActiveMs+=Date.now()-pageStartTs;pageStartTs=0}}
  else{if(typeof resumeReaderClock==='function')resumeReaderClock();else pageStartTs=Date.now()}
});


// ==================== STUDY HELPERS & ANKI CLOZE ====================
const hasCloze=s=>/\{\{c\d+::/i.test(String(s||''));
function extractClozeAnswers(s){
  const out=[];
  String(s||'').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi,(_,ans)=>{out.push(ans.trim())});
  return out.join(', ');
}
function renderClozeHTML(front,revealed){
  const raw=String(front||'');
  if(!hasCloze(raw))return esc(raw);
  let res='',last=0;
  const re=/\{\{c\d+::([^:}]+)(?:::([^}]+))?\}\}/gi;
  let m;
  while((m=re.exec(raw))!==null){
    res+=esc(raw.slice(last,m.index));
    const ans=m[1]||'', hint=m[2]||'…';
    res+=revealed
      ?`<span class="cloze-ans">${esc(ans)}</span>`
      :`<span class="cloze-blank">[${esc(hint)}]</span>`;
    last=re.lastIndex;
  }
  res+=esc(raw.slice(last));
  return res;
}
const decks=()=>[...new Set(S.cards.map(c=>c.deck))];
const dueCards=()=>{const list=S.cards.filter(c=>c.due<=Date.now()&&matchHier(c)&&(interleaveMode||deck=='All'||c.deck==deck));if(!interleaveMode)return list;const byU={};list.forEach(c=>{const k=c.unit||'Unit 1';(byU[k]=byU[k]||[]).push(c)});const keys=shuf(Object.keys(byU)),out=[];while(keys.some(k=>byU[k].length)){keys.forEach(k=>{if(byU[k].length)out.push(byU[k].shift())})}return out};
const addCard=(f,b,d)=>S.cards.push({id:rid(),front:f,back:b,deck:d||'General',ease:2.5,int:0,reps:0,due:0});
function rateCard(c,q,conf,secSpent){const now=Date.now(),D=864e5;c.confHist=c.confHist||[];if(conf)c.confHist.push({d:today(),conf,q});const latency=Number(secSpent)>0?Math.min(180,Math.round(Number(secSpent)*10)/10):0;if(latency>0){c.timeHist=Array.isArray(c.timeHist)?c.timeHist:[];c.timeHist.push({d:today(),sec:latency,q});if(c.timeHist.length>12)c.timeHist=c.timeHist.slice(-12);c.avgSec=Math.round((c.timeHist.reduce((a,x)=>a+(+x.sec||0),0)/c.timeHist.length)*10)/10}if(q==0){c.lapses=(c.lapses||0)+1;if(c.lapses>=4)c.leech=true;c.reps=0;c.int=0;c.ease=Math.max(1.3,c.ease-.2);c.due=now+6e5;return}const smod=Math.max(0.7,Math.min(1.4,+(S.brain&&S.brain.policy&&S.brain.policy.spacingMod)||1));const latMod=latency<=0?1:latency<=6&&q>=2?1.1:latency>=20?0.85:1.0;c.reps++;c.int=c.reps==1?(q==3?4:1):c.reps==2?(q==1?3:q==3?8:6):Math.max(1,Math.round(c.int*c.ease*smod*latMod*(q==1?.8:q==3?1.3:1)));c.ease=Math.max(1.3,c.ease+(q==3?.15:q==1?-.15:0));c.due=now+c.int*D}
const deckSel=()=>`<select class="deck-sel" data-a="deck">${['All',...decks()].map(x=>`<option${x==deck?' selected':''}>${esc(x)}</option>`).join('')}</select>`;
const poolCards=()=>S.cards.filter(c=>matchHier(c)&&(interleaveMode||deck=='All'||c.deck==deck));
function matchCardsForEvent(ev){
  const q=String((ev&&ev.title)||'').toLowerCase().trim();
  if(!q)return [];
  const toks=q.split(/[^a-z0-9à-ÿ]+/i).filter(x=>x.length>=3&&!['exam','test','quiz','midterm','final','deadline','due','paper','lab','review','study','class','course'].includes(x));
  if(!toks.length)return [];
  return S.cards.filter(c=>{
    const hay=`${c.deck||''} ${c.course||''} ${c.unit||''} ${c.program||''}`.toLowerCase();
    return toks.some(t=>hay.includes(t));
  });
}
function upcomingExamAlerts(){
  const t0=today(), t7=addDays(t0,7), now=Date.now();
  return (S.plan.events||[]).filter(ev=>ev.date>=t0&&ev.date<=t7&&/^(Exam|Deadline)$/i.test(ev.cat||'')).sort((a,b)=>a.date.localeCompare(b.date)).map(ev=>{
    const matched=matchCardsForEvent(ev);
    const due=matched.filter(c=>(c.due||0)<=now).length;
    return {ev,matched,due};
  });
}
function nextQ(){const p=poolCards();if(p.length<4){qz=null;return false}const c=p[Math.random()*p.length|0],o=[...new Set(shuf(p.filter(x=>x!==c&&x.back!==c.back)).map(x=>x.back))].slice(0,3);if(o.length<3){qz=null;return false}o.push(c.back);qz={c,o:shuf(o),pick:null,n:qz?qz.n:0,ok:qz?qz.ok:0};return true}
function matchStart(){const p=poolCards();if(p.length<4){mt=null;return}const s=shuf(p.slice()).slice(0,6);mt={t:shuf([...s.map(c=>({k:c.id,x:c.front,s:0})),...s.map(c=>({k:c.id,x:c.back,s:1}))]),sel:null,done:new Set(),t0:Date.now(),end:0}}


// ==================== GRADES & GPA HELPERS ====================
function courseStats(c){
  const items=c.items||[];
  const wSum=items.reduce((a,x)=>a+(+x.weight||0),0);
  const earned=items.reduce((a,x)=>a+((+x.score||0)*(+x.weight||0)/100),0);
  const curAvg=wSum>0?(earned/wSum)*100:null;
  const remW=Math.max(0,100-wSum);
  const needed=remW>0?((c.target-earned)/remW)*100:null;
  return {wSum,curAvg,remW,needed};
}


// ==================== LIVE CHAT JOURNAL (starts only when the button is pressed) ====================
// Idle by default: no timers, no API calls and no extra work until "Start live chat" is tapped. Uses askGemini()
// (see the NOTE above it for adding other models). The Background detail from Settings is added to every AI call there.
let jDraft='',chat=null;
function chatHTML(){
  const chatEcho=(window.SFBrain&&SFBrain.pickPertinentEcho)?SFBrain.pickPertinentEcho({kind:'chat',query:chat&&chat.m?chat.m.map(x=>x.t).join(' '):''}):null;
  const echoBanner=chatEcho?`<div class="notice info sf-note-body" style="margin-bottom:10px">
    <div class="m"><b>Remember when…</b> (${esc(chatEcho.created||'')})</div>
    <div class="echo-calligraphy" style="font-size:19px;margin:4px 0">“${esc(chatEcho.txt)}”</div>
  </div>`:'';
  if(!chat)return `${echoBanner}<div class="sf-actions">
      <button class="b pri" data-a="chaton"${hasAI()?'':' disabled'}>${S.mind.chat&&S.mind.chat.length?'Resume live chat':'Start live chat'}</button>
      <button class="b sm" data-a="navgo" data-g="settings" data-s="">${S.me.bg?'Edit background':'Add background'}</button>
    </div>
    ${hasAI()?'':'<div class="m" style="margin-top:8px">Configure Gemini or Ollama in Settings → AI &amp; Voice.</div>'}`;
  return `${echoBanner}<div class="chat-log" id="chatLog">${chat.m.map(x=>`<div class="msg ${x.r}">${esc(x.t)}</div>`).join('')||'<div class="m">Start whenever ready.</div>'}${chat.busy?'<div class="msg a m">Thinking…</div>':''}</div>
    ${chat.err?`<div class="notice err">${esc(chat.err)}</div>`:''}
    <textarea id="chatIn" class="chat-input" placeholder="Write here (⌘/Ctrl+Enter sends)">${esc(chat.draft||'')}</textarea>
    <div class="sf-actions">
      <button class="b pri" data-a="chatsend"${chat.busy?' disabled':''}>Send</button>
      <button class="b" data-a="chatend"${chat.m.length?'':' disabled'}>End &amp; Save</button>
      <button class="b sm" data-a="chatx">Discard</button>
    </div>`;
}
function chatPaint(){const b=$('chatBox');if(!b)return;b.innerHTML=chatHTML();const l=$('chatLog');if(l)l.scrollTop=l.scrollHeight}
async function chatSend(){
  const c=chat,i=$('chatIn'),x=(i?i.value:c&&c.draft||'').trim();if(!c||!x||c.busy)return;
  c.m.push({r:'u',t:x});c.draft='';c.busy=true;c.err='';S.mind.chat=c.m;save();
  if(window.SFBrain&&SFBrain.observeWriting)SFBrain.observeWriting(x,'Live Chat');
  chatPaint();
  const hist=c.m.slice(-12).map(m=>(m.r=='u'?'Student: ':'Companion: ')+m.t).join('\n');
  const chatEcho=(window.SFBrain&&SFBrain.pickPertinentEcho)?SFBrain.pickPertinentEcho({kind:'chat',query:hist}):null;
  const echoCtx=chatEcho?`\n[Saved "Remember when" moment from ${chatEcho.created} — gently weave in only if genuinely supportive: "${chatEcho.txt}"]\n`:'';
  try{
    const r=await askGemini(`You are a warm, concise journaling companion for a student. Reply in the language they write in. First reflect back what you heard in one short sentence, then ask ONE gentle question that helps them notice what matters. Under 60 words, no lists, no diagnosing, no medical advice. If they sound unsafe or in crisis, encourage them to contact a trusted person or a local crisis line.\n${echoCtx}\nConversation so far:\n${hist}\nCompanion:`);
    if(chat!==c)return;
    c.m.push({r:'a',t:r.text||'I am here. Tell me more?'});
  }catch(e){if(chat!==c)return;c.err=e.message=='NO_KEY'?'Add your Gemini key in Settings.':e.message=='OFFLINE'?'You are offline. Your messages are kept; send again when you are back online.':'No reply ('+e.message+'). Your message is kept; send again.'}
  c.busy=false;S.mind.chat=c.m;save();chatPaint();
}
function chatEnd(){
  if(!chat||!chat.m.length)return;
  const en={id:rid(),d:today(),tag:'Live chat',txt:chat.m.map(m=>(m.r=='u'?'Me: ':'Companion: ')+m.t).join('\n')};
  S.mind.journal.push(en);
  lastJournalId=en.id;
  chat=null;S.mind.chat=null;save();
  if(window.SFBus)SFBus.emit('journal:saved',{d:today(),tag:'Live chat'});
  render();toast('Saved to your Journal');
}
document.addEventListener('input',e=>{const i=e.target.id;if(i=='jt')jDraft=e.target.value;else if(i=='chatIn'&&chat)chat.draft=e.target.value;else if(i=='bgTxt'){S.me.bg=e.target.value.slice(0,1200);save()}},{passive:true});
document.addEventListener('keydown',e=>{if(e.target.id=='chatIn'&&e.key=='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();chatSend()}});
