// ==================== NAVIGATION STRUCTURE ====================
const NAV=[
  {id:'plan',labelKey:'hub',subs:[]},
  {id:'study',labelKey:'study',noteKey:'study',subs:[
    ['review','review'],['notes','notes'],
    ['problems','problems'],['qm','qm'],['anat','anat'],['labs','labs'],['library','library']
  ]},
  {id:'read',labelKey:'read',subs:[['reader','reader'],['books','books']]},
  {id:'journal',labelKey:'journal',subs:[
    ['write','write'],['daily','daily'],['recaps','recaps']
  ]},
  {id:'mind',labelKey:'mind',subs:[
    ['words','words'],['wordhunt','wordhunt'],['coach','coach'],
    ['eye','eye'],['focus','focus']
  ]},
  {id:'finance',labelKey:'finance',subs:[]},
  {id:'settings',labelKey:'settings',subs:[]}
];
let sec='plan', sub='cal', drawerOpen=false, openNavGrp='plan';
let routeHist=[];
function pushRouteHist(snap){
  const cur=snap||{sec,sub,settingsTab:typeof settingsTab!=='undefined'?settingsTab:'app'};
  const top=routeHist[routeHist.length-1];
  if(!top||top.sec!==cur.sec||top.sub!==cur.sub||(cur.sec==='settings'&&top.settingsTab!==cur.settingsTab)){
    routeHist.push(cur);
    if(routeHist.length>50)routeHist.shift();
  }
}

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
const PLAN_PAGES=['cal','agenda','goals','grades','screentime'];
const FINANCE_PAGES=['budget','invest','research','auto'];
function canonicalRoute(g,s){
  g=g||'plan';
  s=s||'';
  if(g==='plan'&&(s==='matrix'||s==='hub'||!s))s='cal';
  if(g==='plan'&&s==='calendar')s='agenda';
  if(g==='tracking'&&s==='finance'){g='finance';s='budget'}
  else if(g==='tracking'){
    if(s==='goals'){g='plan';s='goals'}
    else if(s==='screentime'){g='plan';s='screentime'}
    else if(s==='calendar'||s==='agenda'){g='plan';s='agenda'}
    else {g='plan';s='cal'}
  }
  if(g==='journal'&&s==='tracking'){g='plan';s='cal'}
  if(g==='study'&&(s==='add'||s==='import')){
    if(typeof settingsTab!=='undefined')settingsTab='import';
    g='settings';s='';
  }
  if(g==='study'&&s==='lib')s='library';
  if(g==='finance'){
    if(!s)s=(typeof S!=='undefined'&&S.finance&&FINANCE_PAGES.includes(S.finance.tab))?S.finance.tab:'budget';
    if(!FINANCE_PAGES.includes(s))s='budget';
  }
  if(g==='plan'&&!PLAN_PAGES.includes(s))s='cal';
  return {g,s};
}
function setRoute(g,s,isBack){
  const prevSnap={sec,sub,settingsTab:typeof settingsTab!=='undefined'?settingsTab:'app'};
  stopEye();stopTTS();stopAllRec();
  if(wti){clearInterval(wti);wti=null}
  if(typeof whTimerRaf!=='undefined'&&whTimerRaf){cancelAnimationFrame(whTimerRaf);whTimerRaf=null}
  const ht=$('hTip');if(ht)ht.remove();
  if((sec=='read'||(sec=='study'&&sub=='notes'))&&(g!=sec||s!=sub)){exitNativeFs();readerFs=false;rToolsOpen=false}
  if(sec=='study'&&sub=='anat')unmount3D();
  const canon=canonicalRoute(g,s);
  g=canon.g;s=canon.s;
  if(g!='study'||(s&&s!='review')){focusCardId=null;cardEditOpen=false;reviewActive=false;reviewFs=false;cardStartedTs=0;reviewQueue=[];reviewSessionTotal=0;reviewAnsweredCount=0;if(previewMode==='review')previewDeckKey='';if(interleaveTarget==='review')interleaveModalOpen=false;}
  if(g!='study'||s!='qm'){qmActive=false;qz=null;mt=null;if(previewMode==='qm')previewDeckKey='';if(interleaveTarget==='qm')interleaveModalOpen=false;}
  if(g!='study'||s!='problems'){if(window.SFProblems&&SFProblems.exitSession)SFProblems.exitSession();}
  if(g=='study'&&s=='problems'&&!(prevSnap.sec==='study'&&prevSnap.sub==='problems')&&!window._sfKeepProbMode){probMode='';}
  if(g!='study'||s!='library'){libDepositKey='';libViewingNoteId='';libViewingNotePages=[];libViewingNoteImgs=[];}
  window._sfKeepProbMode=false;
  if(g!='study')studyPregameDone=false;
  if(g==='plan'&&s==='goals')journalTrackTab='goals';
  if(g==='plan'&&s==='agenda')journalTrackTab='calendar';
  if(g==='plan'&&s==='screentime')journalTrackTab='screentime';
  if(g=='settings'&&settingsTab==='import'){s=''}
  if(!isBack&&(prevSnap.sec!==g||prevSnap.sub!==(s||'')||(g==='settings'&&prevSnap.settingsTab!==settingsTab))){
    pushRouteHist(prevSnap);
    var pushNav=true;
  }
  if(sec!=g)openNavGrp=g;
  sec=g; sub=s||''; drawerOpen=false;
  try{if(history&&history.replaceState)history[pushNav?'pushState':'replaceState']({sf:1,sec,sub,settingsTab,n:routeHist.length},'',`#${sec}${sub?'/'+sub:''}`)}catch(e){}
  if(window.SFBus)SFBus.emit('route:changed',{sec,sub});
  renderDrawer(); render(); scrollTo(0,0);
}
function activeTitle(){
  const g=NAV.find(x=>x.id==sec);
  if(!g)return '';
  return tr(g.labelKey);
}
function renderDrawer(){
  if($('activeSecLabel'))$('activeSecLabel').textContent=activeTitle();
  $('drawerBg').classList.toggle('open',drawerOpen);
  $('drawer').classList.toggle('open',drawerOpen);
  $('drawer').innerHTML=`
    <div class="drawer-head">
      <span class="drawer-title">Menu</span>
      <button class="b sm drawer-close" data-a="closedrawer" aria-label="Close menu">✕</button>
    </div>
    ${NAV.map(g=>{
      if(!g.subs.length||g.id==='plan'){
        return `<div class="nav-grp"><button class="nav-grp-btn${sec==g.id?' active':''}" data-a="navgo" data-g="${g.id}" data-s="${g.id==='plan'?'cal':g.id==='finance'?'budget':''}"><span>${tr(g.labelKey)}</span></button></div>`;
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
let deck='All', curCard=null, cardShown=false, cardAns='', cardFb='', cardFbKind='', cardOptOpen=false, cardEditOpen=false, focusCardId=null, studyFilterOpen=false, studyPregameDone=false, reviewActive=false, reviewFs=false, reviewQuery='', cardStartedTs=0, selectedClasses=[], journalTrackTab='goals', noteActiveId='', noteReaderActive=false, probMode='', calColor='#145343';
let addTagsOpen=false, addAiOpen=false, libTab='cards', libQuery='';
let newUnitOpen=false, noteToCardsOpen=false, newCardOpen=false, revScopeChosen=false;
let prefillProg='', prefillYear='', prefillCourse='', prefillUnit='', ntcTextDraft='', ntcNoteId='', revPracticeAll=false;
function importFolderChoice(){
  const units=Array.isArray(S&&S.studyUnits)?S.studyUnits:[];
  const chosen={
    program:prefillProg||(typeof fProg!=='undefined'&&fProg!=='All'?fProg:''),
    year:prefillYear||(typeof fYear!=='undefined'&&fYear!=='All'?fYear:''),
    course:prefillCourse||(typeof fCourse!=='undefined'&&fCourse!=='All'?fCourse:''),
    unit:prefillUnit||(typeof fUnit!=='undefined'&&fUnit!=='All'?fUnit:'')
  };
  const complete=chosen.program&&chosen.year&&chosen.course&&chosen.unit;
  if(complete)return chosen;
  const matches=u=>u&&(!chosen.program||u.program===chosen.program)&&(!chosen.year||u.year===chosen.year)&&(!chosen.course||u.course===chosen.course)&&(!chosen.unit||u.unit===chosen.unit)&&(u.course||u.unit||u.program);
  let found=null;
  for(let i=units.length-1;i>=0;i--){if(matches(units[i])){found=units[i];break}}
  if(!found&&!(chosen.program||chosen.year||chosen.course||chosen.unit)){
    for(let i=units.length-1;i>=0;i--){const u=units[i];if(u&&(u.course||u.unit||u.program)){found=u;break}}
  }
  if(found)return {program:found.program||chosen.program||'',year:found.year||chosen.year||'Year 1',course:found.course||chosen.course||'',unit:found.unit||chosen.unit||''};
  return {program:chosen.program||'',year:chosen.year||'Year 1',course:chosen.course||'',unit:chosen.unit||''};
}
let impCardMode='quick', impDestOpen=false, impOtherOpen=false, impRecentOpen=false;
let selectedDeckKeys=[], previewDeckKey='', previewMode='review', interleaveModalOpen=false, interleaveScope='all', interleaveDeckKeys=[], reviewQueue=[], reviewSessionTotal=0, reviewAnsweredCount=0;
let cardCheckOpen=false, cardCheckResult=null, bookStatsPeek=false, echoPeekOpen=false;
let qmSelectedDeckKeys=[], qmActive=false, qmPool=[], qmIdx=0, interleaveTarget='review', lastSelPage=1, noteImgsCache={}, rBmOpen=false;
let libDepositKey='', libViewingNoteId='', libViewingNotePages=[], libViewingNoteImgs=[];
let qmTab='quiz', qz=null, mt=null, addMsg='', genBusy=false;
let jSparkOpen=false, jSpark='', jEchoOn=false, jPaperBusy=false, jPaperRes='', jQuickId='', jQuickMode='', jQuickTitle='', jQuickDate='', lastJournalId='', demoEcho=null, recapBusy=false, recapTxt='', recapTask='';
let wFilter='all', wAiBusy=false, wDrill=null;
let wh=null, wti=null, wdrag=false, wStreak=0, wBestStreak=0, wFloat={text:'',cls:''};
let coachTab='spell', spCur=null, spLang=S.uiLang||'en', spListening=false, spStep='say', spRec=null, spRes='';
let rcSrc='builtin:0', rcText='', rcLang='en', rcRunning=false, rcT0=0, rcLive='', rcReport=null, rcManual=false, rcRec=null;
let eyeMode='pursuit', eyeRunning=false, eyeRaf=null, eyeDur=30, eyeSpeed=+(S.brain&&S.brain.policy&&S.brain.policy.eyeSpeed)||1.0, eyeSize=+(S.brain&&S.brain.policy&&S.brain.policy.eyeSize)||20;
let eyeElapsed=0, eyeLast=0, eyeFlashes=0, eyeHits=0, eyeFlashUntil=0, eyeFlashHit=false, eyeNextFlash=0, eyeNextJump=0, eyeSweepIdx=0, eyeSweepWord='FOCUS', eyeTgt={x:.5,y:.5,z:.5}, eyeTrail=[], eyeCombo=0, eyeUnityOpen=false;
let ft=null, fti=null, dr=null;
let cd=null, rtx=[], pdfDocObj=null, readerFs=false, readerChrome=true, rsOpen=false, rHlOpen=false, rToolsOpen=false, rQuickMode='', rQuickText='', rQuickBack='', rQuickNote='', rQuickDeck='', rLastDocKey='', rSpk=false, lastSel='', pageActiveMs=0, pageStartTs=0, pageLastActTs=0, rMsg='', bookGenBusyId='';
let settingsTab='app', devSubTab='stats';
let anatModel='body', anatSubject='anat', anatPathSys='cardio', anatPathId='none', anatMol='H2O', anatAtom='Na', anatChemMode='mol', anatPhysSim='pendulum', engSubModel='rocket', anatSelected=null, anatPlaying=true, anatSpeed=1.0, anatArr='nsr', anatLayerVis={skeletal:true,musculo:true,cardio:true,resp:true,endo:true,nervous:true,visceral:true,digestive:true,urogenital:true,lymphatic:true,sensory:true}, anatUnityOpen=false, anatFs=false, anatMorph=0, anatScale=1.0, anatWire=false, anatTint='', anatSpecOpen=false, anatAddSubOpen=false;
let labIdx=0, labVerifyOpen=false, labSubmitted=false, labFrames=[], labSpoken='', labPaperB64='', labTyped='', labGradeRes='', labGradeTask='', labAudit={}, labDebrief=[], labBusy=false, labListening=false, labVRec=null, labCamOn=false, labCamInt=null, labStream=null, labCreateOpen=false, labDebriefBusy=false, labStartedTs=0;
let labKinetic={sterile:true,cadence:true,overlay:true,lastZone:'sterile',steers:0,pauses:0,breaches:0,samples:0,steadyPct:100,lastMoveTs:0,prevGray:null};
let goalFilter='all', calSel=logicalDay(), calYear=+logicalDay().slice(0,4), calMonth=+logicalDay().slice(5,7)-1;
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
      <label class="m"><b>Intention</b><input id="gGoal" placeholder=""></label>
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
      <label class="m"><b>Reflection</b><textarea id="rTxt" placeholder=""></textarea></label>
      <div class="modal-actions">
        <button class="b pri" data-a="rsave">Save &amp; Finish</button>
        <button class="b" data-a="rskip">Skip</button>
      </div>
    </div></div>`;
    return;
  }
  if(cardCheckOpen&&cardCheckResult){
    const r=cardCheckResult;
    mr.innerHTML=`<div class="overlay" data-a="cardcheckclose"><div class="modal sq-card clarify-modal peek-modal" onclick="event.stopPropagation()">
      <div class="pillbar"><h2>Check answer</h2><button class="b sm" data-a="cardcheckclose">Close</button></div>
      <div class="m">${esc(r.verdict||'')}</div>
      ${r.mine?`<div class="sq-tile" style="margin-top:8px"><div class="m">Your answer</div>${esc(r.mine)}</div>`:`<div class="m" style="margin-top:8px">Type an answer, then check it.</div>`}
      <div class="sq-tile" style="margin-top:8px"><div class="m">Saved answer</div>${esc(r.saved||'No saved answer on this card.')}</div>
      ${r.note?`<div class="m" style="margin-top:8px">${esc(r.note)}</div>`:''}
    </div></div>`;
    return;
  }
  if(bookStatsPeek){
    const B=typeof bookStats==='function'?bookStats():{n:0,pages:0,min:0,streak:0};
    mr.innerHTML=`<div class="overlay" data-a="bookstatsclose"><div class="modal sq-card clarify-modal peek-modal" onclick="event.stopPropagation()">
      <div class="pillbar"><h2>Book stats</h2><button class="b sm" data-a="bookstatsclose">Close</button></div>
      <div class="mgrid m4">
        <div class="mbox"><b>${B.n}</b><span>Books finished</span></div>
        <div class="mbox"><b>${Number(B.pages||0).toLocaleString()}</b><span>Pages read</span></div>
        <div class="mbox"><b>${B.min}</b><span>Minutes logged</span></div>
        <div class="mbox"><b>${B.streak}</b><span>Day streak</span></div>
      </div>
    </div></div>`;
    return;
  }
  if(echoPeekOpen){
    const tStr=logicalDay();
    const due=(S.mind&&S.mind.echoes||[]).filter(e=>!e.seen&&e.resurfaceDate<=tStr);
    mr.innerHTML=`<div class="overlay" data-a="echoclose"><div class="modal sq-card clarify-modal peek-modal" onclick="event.stopPropagation()">
      <div class="pillbar"><h2>Remember when…</h2><button class="b sm" data-a="echoclose">Close</button></div>
      ${due.map(e=>`<div class="sq-tile" style="margin-top:8px">
        <b>${esc(e.title||'Saved Moment')}</b> <span class="m">${esc(e.created||'')}</span>
        <div class="echo-calligraphy" style="margin:6px 0">“${esc(e.txt)}”</div>
        <button class="b sm pri" data-a="echoseen" data-id="${e.id}">Keep</button>
      </div>`).join('')||'<div class="m">No memory is waiting right now.</div>'}
    </div></div>`;
    return;
  }
  if(previewDeckKey){
    const isLib=previewMode==='library', isQm=previewMode==='qm';
    const src=isLib?libraryDecks():isQm?allTestModules():allDeckModules();
    const d=src.find(x=>x.key===previewDeckKey);
    if(d){
      const isSel=isQm?qmSelectedDeckKeys.includes(d.key):selectedDeckKeys.includes(d.key);
      const itemList=isQm?(d.items||[]):d.cards;
      const countLine=isQm
        ?`${itemList.length} item${itemList.length===1?'':'s'}`
        :`${d.cards.length} card${d.cards.length===1?'':'s'}`+(isLib?` · ${d.notes.length} note${d.notes.length===1?'':'s'}`:'');
      let bodyHtml='';
      if(isLib){
        const both=d.cards.length&&d.notes.length;
        const cardsHtml=d.cards.length?`${both?'<div class="m"><b>Cards</b></div>':''}${d.cards.map(c=>`<div class="lib-item-row">
          <div class="row-body"><b>${esc(c.front)}</b><div class="m">${esc(c.back)}</div></div>
          <div class="sf-actions-tight">
            <button class="b sm" data-a="libedit" data-id="${c.id}" data-closepv="1">${esc(tr('editCard'))}</button>
            <button class="b sm" data-a="del" data-id="${c.id}">✕</button>
          </div>
        </div>`).join('')}`:'';
        const notesHtml=d.notes.length?`${both?'<div class="m" style="margin-top:8px"><b>Notes</b></div>':''}${d.notes.map(n=>{
          const doc=n.doc;
          if(n.kind==='lib'){
            return `<div class="lib-item-row">
              <div class="row-body"><b>${esc(doc.title)}</b> <span class="m">· ${esc(doc.ext||(doc.isPdf?'PDF':'TXT'))} · ${doc.n||1}p</span></div>
              <div class="sf-actions-tight">
                <button class="b sm" data-a="libopenote" data-id="${esc(doc.id)}" data-closepv="1">Read</button>
                <button class="b sm" data-a="rdel" data-id="${esc(doc.id)}">✕</button>
              </div>
            </div>`;
          }
          return `<div class="lib-item-row">
            <div class="row-body"><b>${esc(doc.title)}</b></div>
            <div class="sf-actions-tight">
              ${doc.body?`<button class="b sm" data-a="notetxtread" data-id="${esc(doc.id)}" data-closepv="1">Read</button>`:''}
              <button class="b sm" data-a="ndel" data-id="${esc(doc.id)}">✕</button>
            </div>
          </div>`;
        }).join('')}`:'';
        bodyHtml=(cardsHtml||notesHtml)?(cardsHtml+notesHtml):'<div class="m">Empty</div>';
      }else{
        bodyHtml=itemList.length?itemList.map(c=>`<div class="sq-tile"><div style="font-weight:600;margin-bottom:4px">${esc(c.front)}</div><div class="m">${esc(c.back)}</div></div>`).join(''):'<div class="m">Empty</div>';
      }
      mr.innerHTML=`<div class="overlay" data-a="closepreview"><div class="modal sq-card clarify-modal peek-modal" onclick="event.stopPropagation()">
        <div class="pillbar">
          <div>
            <h2>${esc(d.title)}</h2>
            <div class="m">${esc(d.sub)} · ${countLine}</div>
          </div>
          <button class="b sm" data-a="closepreview">${esc(tr('close'))}</button>
        </div>
        <div class="deck-preview-scroll">${bodyHtml}</div>
        <div class="modal-actions" style="justify-content:${isLib?'flex-end':'space-between'}">
          ${isLib?'':`<button class="b${isSel?' pri':''}" data-a="${isQm?'qmtogdeck':'revtogdeck'}" data-dk="${esc(d.key)}">${isSel?'✓ Selected':'Select'}</button>`}
        </div>
      </div></div>`;
      return;
    }
    previewDeckKey='';
  }
  if(interleaveModalOpen){
    const isQm=interleaveTarget==='qm';
    const decks=isQm?allTestModules():allDeckModules();
    const allPool=isQm?decks.flatMap(d=>d.items||[]):(S.cards||[]).filter(c=>(c.due||0)<=Date.now());
    const activeDeckCount=decks.filter(d=>isQm?(d.items&&d.items.length>0):d.dueCards.length>0).length;
    const pickedDecks=decks.filter(d=>interleaveDeckKeys.includes(d.key));
    const specCount=pickedDecks.reduce((n,d)=>n+(isQm?(d.items||[]).length:d.dueCards.length),0);
    const canStart=interleaveScope==='all'?allPool.length>0:specCount>0;
    mr.innerHTML=`<div class="overlay"><div class="modal modal-wide">
      <div class="pillbar" style="margin-bottom:10px">
        <h2>${esc(tr('interleave'))}</h2>
      </div>
      <div class="sf-actions-tight" style="margin-bottom:12px">
        <button class="b sm${interleaveScope==='all'?' pri':''}" data-a="ilscope" data-v="all">${isQm?`All (${allPool.length})`:`All Due (${allPool.length})`}</button>
        <button class="b sm${interleaveScope==='specific'?' pri':''}" data-a="ilscope" data-v="specific">Specific Decks</button>
      </div>
      ${interleaveScope==='all'
        ?`<div class="sq-tile">${allPool.length} ${isQm?'items':'due'} · ${activeDeckCount} deck${activeDeckCount===1?'':'s'}</div>`
        :`<div class="m" style="margin-bottom:6px">${pickedDecks.length} selected · ${specCount} ${isQm?'items':'due'}</div>
          <div class="deck-preview-scroll">${decks.length?decks.slice().sort((a,b)=>((isQm?b.items.length:b.dueCards.length)-(isQm?a.items.length:a.dueCards.length))||a.title.localeCompare(b.title)).map(d=>{const on=interleaveDeckKeys.includes(d.key);const cnt=isQm?(d.items||[]).length:d.dueCards.length;return `<button type="button" class="study-flat-tile${on?' is-sel':''}" data-a="iltogdeck" data-dk="${esc(d.key)}"><div class="sq-preview-front">${on?'✓ ':''}${esc(d.title)}<div class="m" style="font-size:12px;font-weight:400">${esc(d.sub)}</div></div><div class="sq-preview-meta">${cnt} ${isQm?'items':'due'}</div></button>`}).join(''):'<div class="m">Empty</div>'}</div>`}
      <div class="modal-actions">
        <button class="b pri" data-a="ilstart"${!canStart?' disabled':''}>${isQm?'Start Test':'Start Review'}</button>
        <button class="b" data-a="closeinterleave">${esc(tr('close'))}</button>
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
  if(typeof abortHDEar==='function')abortHDEar();
  if(typeof stopLabCam==='function')stopLabCam();
}
function bumpRev(){const d=logicalDay();S.mind.rev[d]=(S.mind.rev[d]||0)+1}

document.addEventListener('selectionchange',()=>{
  if((sec=='read'||(sec=='study'&&sub=='notes'))&&cd){
    const selObj=window.getSelection?getSelection():null;
    const s=String(selObj||'').trim();
    if(s){
      lastSel=s;
      const node=selObj&&selObj.anchorNode?(selObj.anchorNode.nodeType===1?selObj.anchorNode:selObj.anchorNode.parentElement):null;
      const pgEl=node&&node.closest?node.closest('[data-page]'):null;
      lastSelPage=pgEl?(+pgEl.dataset.page||(cd.pos||0)+1):((cd.pos||0)+1);
    }
  }
});
document.addEventListener('mousedown',e=>{
  if(e.target&&e.target.closest&&e.target.closest('[data-a="rhl"]')){
    e.preventDefault();
  }
});
function renderHighlightedHTML(rawText,hlList){
  const src=String(rawText==null?'':rawText);
  const terms=(Array.isArray(hlList)?hlList:[]).map(h=>String(h&&h.txt||'').trim()).filter(t=>t.length>=2);
  if(!terms.length)return esc(src);
  const uniq=[...new Set(terms)].sort((a,b)=>b.length-a.length).slice(0,60);
  const escRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const re=new RegExp('('+uniq.map(escRe).join('|')+')','gi');
  let out='',last=0,m;
  while((m=re.exec(src))!==null){
    if(m.index>last)out+=esc(src.slice(last,m.index));
    out+=`<mark class="sf-hl">${esc(m[0])}</mark>`;
    last=re.lastIndex;
    if(!m[0].length)re.lastIndex++;
  }
  out+=esc(src.slice(last));
  return out;
}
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
function makeDeckKey(pr,yr,cr,un){
  const P=String(pr||'General').trim()||'General';
  const Y=String(yr||'Year 1').trim()||'Year 1';
  const C=String(cr||'General').trim()||'General';
  const U=String(un||'Unit 1').trim()||'Unit 1';
  return `${P}|||${Y}|||${C}|||${U}`;
}
function cardDeckKey(c){return makeDeckKey(c.program,c.year,c.course||c.deck,c.unit)}
function hierarchyBarHTML(kind,rows){
  const attr=kind==='lib'?'data-libfilt':kind==='qm'?'data-qmfilt':'data-revfilt';
  const uniq=a=>[...new Set(a.filter(Boolean))].sort((x,y)=>String(x).localeCompare(String(y)));
  const list=Array.isArray(rows)?rows:[];
  const progs=uniq(list.map(d=>d.program));
  const years=uniq(list.filter(d=>fProg==='All'||d.program===fProg).map(d=>d.year));
  const courses=uniq(list.filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)).map(d=>d.course));
  const units=uniq(list.filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)&&(fCourse==='All'||d.course===fCourse)).map(d=>d.unit));
  const picked=v=>v&&v!=='All';
  const sel=(name,label,opts,cur)=>`<select ${attr}="${name}" aria-label="${label}"><option value="All"${!picked(cur)?' selected':''}>${label}: All</option>${opts.map(x=>`<option value="${esc(x)}"${cur===x?' selected':''}>${esc(x)}</option>`).join('')}</select>`;
  return `<div class="study-flat-bar" aria-label="Select study hierarchy">
    ${sel('prog','Program',progs,fProg)}
    ${picked(fProg)?sel('year','Year',years,fYear):''}
    ${picked(fProg)&&picked(fYear)?sel('course','Class',courses,fCourse):''}
    ${picked(fProg)&&picked(fYear)&&picked(fCourse)?sel('unit','Unit / Module',units,fUnit):''}
  </div>`;
}
function allDeckModules(){
  const now=Date.now(),map={};
  const ensure=(pr,yr,cr,un)=>{
    const program=String(pr||'General').trim()||'General';
    const year=String(yr||'Year 1').trim()||'Year 1';
    const course=String(cr||'General').trim()||'General';
    const unit=String(un||'Unit 1').trim()||'Unit 1';
    const key=`${program}|||${year}|||${course}|||${unit}`;
    if(!map[key])map[key]={key,program,year,course,unit,title:`${course} · ${unit}`,sub:`${program} › ${year}`,cards:[],dueCards:[]};
    return map[key];
  };
  (S.studyUnits||[]).forEach(u=>ensure(u.program,u.year,u.course,u.unit));
  (S.cards||[]).forEach(c=>{
    const d=ensure(c.program,c.year,c.course||c.deck,c.unit);
    d.cards.push(c);
    if((c.due||0)<=now)d.dueCards.push(c);
  });
  return Object.values(map).sort((a,b)=>a.program.localeCompare(b.program)||a.year.localeCompare(b.year)||a.course.localeCompare(b.course)||a.unit.localeCompare(b.unit));
}
function libraryDecks(){
  const decks=allDeckModules().map(d=>({...d,notes:[]}));
  const byKey={};decks.forEach(d=>{byKey[d.key]=d});
  const ensure=(pr,yr,cr,un)=>{const key=makeDeckKey(pr,yr,cr,un);if(!byKey[key]){const [program,year,course,unit]=key.split('|||');byKey[key]={key,program,year,course,unit,title:`${course} · ${unit}`,sub:`${program} › ${year}`,cards:[],dueCards:[],notes:[]};decks.push(byKey[key])}return byKey[key]};
  (S.lib||[]).forEach(d=>{if(d.program||d.course||d.unit)ensure(d.program||'General',d.year||'Year 1',d.course||'Notes',d.unit||'General Notes').notes.push({kind:'lib',doc:d});else ensure('General','Year 1','Notes','General Notes').notes.push({kind:'lib',doc:d})});
  (S.docs||[]).forEach(d=>ensure('General','Year 1','Notes','Quick Notes').notes.push({kind:'doc',doc:d}));
  return decks;
}
function sanitizeDriveSeg(s){
  return String(s||'General').replace(/[\\/:*?"<>|]+/g,'-').replace(/\s+/g,' ').trim().slice(0,80)||'General';
}
function buildDriveLibraryPlan(){
  const items=[];
  const folderSet=new Set();
  const pushNote=(kind,doc,pr,yr,cr,un)=>{
    const path=['StudyForge',sanitizeDriveSeg(pr),sanitizeDriveSeg(yr),sanitizeDriveSeg(cr),sanitizeDriveSeg(un)];
    const pathStr=path.join(' / ');
    folderSet.add(pathStr);
    items.push({
      id:doc.id,
      kind,
      title:sanitizeDriveSeg(doc.title||'Untitled Note'),
      ext:String(doc.ext||(doc.isPdf?'PDF':'TXT')).toUpperCase(),
      path,
      pathStr,
      n:+(doc.n||1),
      body:kind==='doc'?String(doc.body||''):null
    });
  };
  (S.lib||[]).forEach(d=>{
    if(d&&(d.program||d.course||d.unit))pushNote('lib',d,d.program||'General',d.year||'Year 1',d.course||'General',d.unit||'General Notes');
    else if(d)pushNote('lib',d,'Unclassified','Notes','Notes','Imported');
  });
  (S.docs||[]).forEach(d=>{
    if(d)pushNote('doc',d,'Unclassified','Notes','Notes','Quick Notes');
  });
  return {items,folders:[...folderSet].sort((a,b)=>a.localeCompare(b))};
}
function stepReviewQueue(cardId,q){
  if(!Array.isArray(reviewQueue)||!reviewQueue.length||cardId==null)return;
  const qi=reviewQueue.findIndex(id=>String(id)===String(cardId));
  if(qi>=0)reviewQueue.splice(qi,1);
  if(+q===0)reviewQueue.push(cardId);
}
const decks=()=>[...new Set(S.cards.map(c=>c.deck))];
const dueCards=()=>{const list=S.cards.filter(c=>c.due<=Date.now()&&matchHier(c)&&(interleaveMode||deck=='All'||c.deck==deck));if(!interleaveMode){if(window.SFBehavior&&SFBehavior.getSessionFatigue){const fat=SFBehavior.getSessionFatigue().fatigueIndex;return list.slice().sort((a,b)=>{const da=SFBehavior.getTopicDifficulty(a.course||a.deck,a.unit)+(a.leech?2:0)+(a.important?3:0),db=SFBehavior.getTopicDifficulty(b.course||b.deck,b.unit)+(b.leech?2:0)+(b.important?3:0);const ca=(a.genAngle==='if_cond'||a.genAngle==='if_not')?1:0,cb=(b.genAngle==='if_cond'||b.genAngle==='if_not')?1:0;const sa=da+(fat<0.35?ca:-ca),sb=db+(fat<0.35?cb:-cb);return sb-sa})}return list.slice().sort((a,b)=>(b.important?1:0)-(a.important?1:0))}const byU={};list.forEach(c=>{const k=c.unit||'Unit 1';(byU[k]=byU[k]||[]).push(c)});const keys=shuf(Object.keys(byU)),out=[];while(keys.some(k=>byU[k].length)){keys.forEach(k=>{if(byU[k].length)out.push(byU[k].shift())})}return out.sort((a,b)=>(b.important?1:0)-(a.important?1:0))};
const addCard=(f,b,d)=>{S.cards.push({id:rid(),front:f,back:b,deck:d||'General',ease:2.5,int:0,reps:0,due:0});if(typeof window!=='undefined'&&window.SFStorage&&SFStorage.markCardsDirty)SFStorage.markCardsDirty()};
function rateCard(c,q,conf,secSpent){const now=Date.now(),D=864e5;c.confHist=c.confHist||[];if(conf)c.confHist.push({d:logicalDay(),conf,q});const latency=Number(secSpent)>0?Math.min(180,Math.round(Number(secSpent)*10)/10):0;if(latency>0){c.timeHist=Array.isArray(c.timeHist)?c.timeHist:[];c.timeHist.push({d:logicalDay(),sec:latency,q});if(c.timeHist.length>12)c.timeHist=c.timeHist.slice(-12);c.avgSec=Math.round((c.timeHist.reduce((a,x)=>a+(+x.sec||0),0)/c.timeHist.length)*10)/10}if(window.SFStorage&&SFStorage.markCardsDirty)SFStorage.markCardsDirty();if(window.SFNoteEngine&&SFNoteEngine.observeReviewOutcome)SFNoteEngine.observeReviewOutcome(c,q,latency);if(q==0){c.lapses=(c.lapses||0)+1;if(c.lapses>=4)c.leech=true;c.reps=0;c.int=0;c.ease=Math.max(1.3,c.ease-.2);c.due=now+6e5;stepReviewQueue(c.id,0);return}const smod=Math.max(0.7,Math.min(1.4,+(S.brain&&S.brain.policy&&S.brain.policy.spacingMod)||1));const latMod=latency<=0?1:latency<=6&&q>=2?1.1:latency>=20?0.85:1.0;c.reps++;c.int=c.reps==1?(q==3?4:1):c.reps==2?(q==1?3:q==3?8:6):Math.max(1,Math.round(c.int*c.ease*smod*latMod*(q==1?.8:q==3?1.3:1)));c.ease=Math.max(1.3,c.ease+(q==3?.15:q==1?-.15:0));c.due=now+c.int*D;stepReviewQueue(c.id,q)}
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
function allTestModules(){
  const base=allDeckModules().map(d=>Object.assign({},d,{
    items:d.cards.map(c=>({
      id:c.id,
      front:typeof hasCloze==='function'&&hasCloze(c.front)?c.front.replace(/\{\{c\d+::([^:}]+)(?:::([^}]+))?\}\}/gi,(_,a,h)=>`[${h||'…'}]`):c.front,
      back:c.back,
      detail:c.aiExplain||'',
      kind:'card',
      course:d.course,
      unit:d.unit
    }))
  }));
  const byKey={};
  base.forEach(d=>{byKey[d.key]=d});
  if(window.SFProblems&&SFProblems.render){/* ensures state seeded when problems loaded */}
  const scList=(S.problems&&Array.isArray(S.problems.savedConcepts))?S.problems.savedConcepts:[];
  scList.forEach(sc=>{
    if(!sc||!sc.prompt)return;
    const program=String(sc.program||'Problems').trim()||'Problems';
    const year='Saved Concepts';
    const course=String(sc.label||'Problems').trim()||'Problems';
    const unit=String(sc.unit||'General').trim()||'General';
    const key=makeDeckKey(program,year,course,unit);
    if(!byKey[key]){
      byKey[key]={key,program,year,course,unit,title:`${course} · ${unit}`,sub:`${program} › ${year}`,cards:[],dueCards:[],items:[]};
      base.push(byKey[key]);
    }
    byKey[key].items.push({
      id:sc.id,
      front:sc.prompt,
      back:sc.keyAns||String(sc.sol||'').split(/\.\s+/)[0].slice(0,120)||'See worked solution',
      detail:sc.sol||'',
      kind:'concept',
      course,
      unit
    });
  });
  return base.sort((a,b)=>a.program.localeCompare(b.program)||a.year.localeCompare(b.year)||a.course.localeCompare(b.course)||a.unit.localeCompare(b.unit));
}
function nextQ(){
  const p=Array.isArray(qmPool)&&qmPool.length?qmPool:allTestModules().flatMap(d=>d.items||[]);
  if(!p.length){qz=null;return false}
  const c=p[qmIdx%p.length]||p[0];
  qmIdx=(qmIdx+1)%p.length;
  const allItems=allTestModules().flatMap(d=>d.items||[]);
  let wrong=(window.SFBehavior&&SFBehavior.getSmartDistractors)
    ? SFBehavior.getSmartDistractors(c,p,allItems)
    : [...new Set(shuf(p.filter(x=>x.id!==c.id&&x.back!==c.back)).map(x=>x.back))];
  if(wrong.length<3){
    const extra=shuf(allItems.filter(x=>x.id!==c.id&&x.back!==c.back&&!wrong.includes(x.back))).map(x=>x.back);
    extra.forEach(b=>{if(wrong.length<3&&!wrong.includes(b))wrong.push(b)});
  }
  const fallbacks=['No change / zero net effect','Inverse proportional response','Requires compensatory inhibition'];
  fallbacks.forEach(fb=>{if(wrong.length<3&&fb!==c.back&&!wrong.includes(fb))wrong.push(fb)});
  const o=shuf([c.back,...wrong.slice(0,3)]);
  qz={c,o,pick:null,n:qz?qz.n:0,ok:qz?qz.ok:0};
  return true;
}
function matchStart(){
  const p=Array.isArray(qmPool)&&qmPool.length?qmPool:allTestModules().flatMap(d=>d.items||[]);
  if(!p.length){mt=null;return}
  const s=shuf(p.slice()).slice(0,Math.min(6,p.length));
  mt={
    t:shuf([
      ...s.map(c=>({k:c.id,x:String(c.front||'').slice(0,120)+(String(c.front||'').length>120?'…':''),s:0})),
      ...s.map(c=>({k:c.id,x:String(c.back||'').slice(0,110)+(String(c.back||'').length>110?'…':''),s:1}))
    ]),
    sel:null,
    done:new Set(),
    t0:Date.now(),
    end:0
  };
}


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
  if(!chat)return '';
  const fr=S.uiLang==='fr';
  return `<div class="journal-chat-fs" role="dialog" aria-modal="true" aria-label="${fr?'Chat en direct':'Live Chat'}">
    <div class="journal-chat-top">
      <button class="b sm" data-a="chatleave">${fr?'Quitter':'Leave'}</button>
      <div class="journal-chat-title">${fr?'Chat en direct':'Live Chat'}${chat.deeper?`<span class="m"> · ${fr?'plus loin ensuite':'deeper next'}</span>`:''}</div>
      <button class="b sm pri" data-a="chatend">${fr?'Fin et enregistrer':'End &amp; Save'}</button>
    </div>
    <div class="chat-log" id="chatLog">${chat.m.map((x,i)=>{
      const body=`<div class="msg ${x.r}">${esc(x.t)}</div>`;
      if(x.r!=='a')return body;
      const rated=x.rate?`<div class="m">${x.rate==='good'?(fr?'Noté comme bon':'Marked good'):(fr?'Noté à revoir':'Marked not good')}</div>`
        :`<div class="chat-rate"><span class="m">${fr?'Cette réponse était-elle bonne ?':'Was this response good?'}</span><button class="b sm" data-a="chatrate" data-i="${i}" data-rating="good">${fr?'Bonne':'Good'}</button><button class="b sm" data-a="chatrate" data-i="${i}" data-rating="bad">${fr?'Pas bonne':'Not good'}</button></div>`;
      return body+rated;
    }).join('')||`<div class="m journal-chat-idle">${fr?'Écris quand tu es prêt.':'Write whenever you are ready.'}</div>`}${chat.pair&&!chat.pair.picked?`<div class="chat-pair"><button type="button" class="sq-tile" data-a="chatpair" data-rating="a"><div class="m"><b>${fr?'Réponse A':'Response A'}</b></div><div>${esc(chat.pair.a)}</div></button><button type="button" class="sq-tile" data-a="chatpair" data-rating="b"><div class="m"><b>${fr?'Réponse B':'Response B'}</b></div><div>${esc(chat.pair.b)}</div></button></div><div class="m">${fr?'Laquelle de ces deux réponses est meilleure ?':'Which of these two is better?'}</div>`:''}${chat.busy?`<div class="msg a m">${fr?'…':'…'}</div>`:''}</div>
    ${chat.err?`<div class="notice err">${esc(chat.err)}</div>`:''}
    <textarea id="chatIn" class="chat-input" placeholder="${fr?'Écris ici':'Write here'}">${esc(chat.draft||'')}</textarea>
    <div class="sf-actions journal-chat-actions">
      <button class="b pri" data-a="chatsend"${chat.busy||(chat.pair&&!chat.pair.picked)?' disabled':''}>${fr?'Envoyer':'Send'}</button>
      <button class="b${chat.deeper?' pri':''}" data-a="chatdeep"${chat.busy?' disabled':''}>${chat.deeper?(fr?'Plus loin activé':'Deeper on'):(fr?'Aller plus loin':'Go deeper')}</button>
      <button class="b sm" data-a="chatx">${fr?'Effacer':'Discard'}</button>
    </div>
  </div>`;
}
function fitJournalChat(){
  const el=document.querySelector('.journal-chat-fs');
  const vv=window.visualViewport;
  if(!el||!vv)return;
  el.style.height=Math.round(vv.height)+'px';
  el.style.top=Math.round(vv.offsetTop)+'px';
  el.style.bottom='auto';
}
function fitAppViewport(){
  const vv=window.visualViewport;
  if(!vv)return;
  const h=Math.round(vv.height);
  const top=Math.round(vv.offsetTop);
  const ae=document.activeElement;
  const typing=!!(ae&&(/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)||ae.isContentEditable));
  const kb=typing&&window.innerHeight-h>80;
  const root=document.documentElement;
  root.style.setProperty('--vvh',h+'px');
  root.style.setProperty('--vvt',top+'px');
  root.classList.toggle('kb-open',kb);
  if(kb){
    root.style.height=h+'px';
    document.body.style.height=h+'px';
    document.body.style.top=top+'px';
  }else{
    root.style.height='';
    document.body.style.height='';
    document.body.style.top='';
  }
  const fs=document.querySelector('.journal-chat-fs,.wordhunt-fs,.focus-fs');
  if(fs){
    fs.style.height=h+'px';
    fs.style.top=top+'px';
    fs.style.bottom='auto';
  }else fitJournalChat();
  if(kb&&ae&&(/^(INPUT|TEXTAREA)$/.test(ae.tagName)||ae.isContentEditable)){
    try{ae.scrollIntoView({block:'nearest',inline:'nearest'})}catch(_){}
  }
}
function bindJournalChatViewport(){
  bindAppViewport();
  fitAppViewport();
}
function bindAppViewport(){
  if(window._sfAppVv||!window.visualViewport)return;
  window._sfAppVv=true;
  visualViewport.addEventListener('resize',fitAppViewport);
  visualViewport.addEventListener('scroll',fitAppViewport);
  window.addEventListener('focusin',()=>setTimeout(fitAppViewport,40));
  window.addEventListener('focusout',()=>setTimeout(fitAppViewport,80));
}
function chatPaint(){const b=$('chatBox');if(!b)return;b.innerHTML=chatHTML();const l=$('chatLog');if(l)l.scrollTop=l.scrollHeight;const i=$('chatIn');if(i&&chat&&!chat.busy)i.focus();bindJournalChatViewport();fitJournalChat()}
async function chatReply(c,hist,deeper){
  const last=(c.m.filter(m=>m.r=='u').slice(-1)[0]||{}).t||'';
  if(window.SFJournalChat&&SFJournalChat.reply)return SFJournalChat.reply(last,!!deeper,hist);
  if(window.SFJournal&&SFJournal.journalLocalReply)return SFJournal.journalLocalReply(last,!!deeper,hist);
  return S.uiLang==='fr'?'Je suis là. Dis-m’en plus.':'I am here. Tell me more?';
}
function persistChat(){
  if(!chat)return;
  S.mind.chat=chat.m;
  S.mind.chatPair=chat.pair&&!chat.pair.picked?chat.pair:null;
}
function restoreChat(){
  return {m:S.mind.chat||[],busy:false,err:'',draft:'',deeper:false,pair:S.mind.chatPair||null};
}
async function chatSend(){
  const c=chat,i=$('chatIn'),x=(i?i.value:c&&c.draft||'').trim();
  if(!c||!x||c.busy||(c.pair&&!c.pair.picked))return;
  c.m.push({r:'u',t:x});c.draft='';c.busy=true;c.err='';persistChat();save();
  if(window.SFBrain&&SFBrain.observeWriting)SFBrain.observeWriting(x,'Live Chat');
  chatPaint();
  const hist=c.m.slice(-12).map(m=>(m.r=='u'?'Student: ':'Companion: ')+m.t).join('\n');
  const last=c.m.filter(m=>m.r=='u').slice(-1)[0];
  const userText=last&&last.t||'';
  let reply='',ranked=[];
  if(window.SFJournalChat&&SFJournalChat.choose){
    const picked=SFJournalChat.choose(userText,!!c.deeper,hist);
    reply=picked.chosen.reply;
    ranked=picked.ranked||[];
  }else reply=await chatReply(c,hist,!!c.deeper);
  if(chat!==c)return;
  const intent=window.SFJournalChat&&SFJournalChat.intentOf?SFJournalChat.intentOf(userText):'';
  const companionN=c.m.filter(m=>m.r==='a').length;
  let alt=ranked.find(x=>x&&x.reply&&x.reply!==reply&&x.grade&&x.grade.pct>=55&&!/heaviest|most urgent|checklist|you should just stay positive|tu devrais/i.test(x.reply));
  if(!alt&&reply){
    const fr=S.uiLang==='fr';
    const asks=fr?['Qu’est-ce qui est encore ouvert là-dedans ?','Tu veux en dire un peu plus ?','Où en es-tu avec ça maintenant ?']:['What is still open there?','Do you want to say a little more?','Where are you with that now?','What is still open in what you just wrote?','What from what you just wrote is still on your mind?'];
    const cur=asks.find(q=>reply.includes(q));
    const next=asks.find(q=>q!==cur);
    if(cur&&next)alt={reply:reply.replace(cur,next)};
  }
  if(intent!=='crisis'&&alt&&alt.reply&&alt.reply!==reply&&companionN%2===1){
    c.pair={a:reply,b:alt.reply,user:userText,picked:''};
  }else{
    c.m.push({r:'a',t:reply});
    c.pair=null;
  }
  c.busy=false;persistChat();save();chatPaint();
}
function chatDeep(){
  const c=chat;if(!c||c.busy)return;
  c.deeper=true;
  persistChat();save();chatPaint();
}
function chatLeave(){
  if(chat){persistChat();save()}
  chat=null;window._jTab='paper';render();
}
function chatEnd(){
  if(!chat)return;
  const draft=String(chat.draft||(($('chatIn')&&$('chatIn').value)||'')).trim();
  if(draft)chat.m.push({r:'u',t:draft});
  if(chat.pair&&!chat.pair.picked){
    chat.m.push({r:'a',t:chat.pair.a});
    chat.m.push({r:'a',t:chat.pair.b});
    chat.pair=null;
  }
  const txt=chat.m.map(m=>(m.r=='u'?'Me: ':'Companion: ')+m.t).join('\n').trim();
  const day=logicalDay();
  if(txt){
    const en={id:rid(),d:day,tag:'Live chat',txt,summary:(window.SFJournal&&SFJournal.journalLocalSummary)?SFJournal.journalLocalSummary(txt):txt.replace(/\s+/g,' ').slice(0,160)};
    S.mind.journal.push(en);
    lastJournalId=en.id;
    if(typeof placeJournalOnCalendar==='function')placeJournalOnCalendar(en);
    if(window.SFBrain&&SFBrain.observeWriting)SFBrain.observeWriting(txt,'Journal');
    if(window.SFJournal&&SFJournal.journalQuietStudy)SFJournal.journalQuietStudy();
    if(window.SFJournal&&SFJournal.journalFillSummary)SFJournal.journalFillSummary(en);
    if(window.SFBus)SFBus.emit('journal:saved',{d:day,tag:'Live chat'});
  }
  chat=null;S.mind.chat=null;S.mind.chatPair=null;window._jTab='paper';save();
  render();
  if(txt)toast(S.uiLang==='fr'?'Enregistré dans ton journal':'Saved to your Journal',{g:'journal',s:'write'});
}
document.addEventListener('input',e=>{const i=e.target.id;if(i=='jt')jDraft=e.target.value;else if(i=='chatIn'&&chat)chat.draft=e.target.value;else if(i=='bgTxt'){S.me.bg=e.target.value.slice(0,1200);clearTimeout(window._bgSaveT);window._bgSaveT=setTimeout(save,900)}},{passive:true});
document.addEventListener('keydown',e=>{
  if(e.target.id=='chatIn'&&e.key=='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();chatSend()}
  if(e.key==='Escape'&&chat){e.preventDefault();chatLeave()}
});
