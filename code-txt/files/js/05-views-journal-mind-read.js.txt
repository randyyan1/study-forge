// ==================== MAIN RENDER ROUTER (INPUT-SAFE) ====================
let _lastRenderKey='';
function render(preserveAll=false){
  if(S&&S.sec&&S.sec.lockdown&&S.sec.fullFreeze){
    const devId=(window.SFSecurity&&SFSecurity.getDeviceId)?SFSecurity.getDeviceId():'—';
    $('pinRoot').innerHTML=`<div class="overlay"><div class="modal sq-card" style="max-width:460px;border:2px solid #dc2626">
      <h2 style="margin-top:0;color:#dc2626">HOST LOCKDOWN ACTIVE</h2>
      <div class="sq-tile" style="margin:10px 0"><b>Reason:</b> ${esc(S.sec.lockdownReason||'Emergency Kill Switch engaged')}</div>
      <div class="m" style="margin-bottom:8px">Device ID: <code>${esc(devId)}</code><br>All trading relays, vaults, and app access are frozen. Enter your out-of-band <b>Host Recovery Code</b> to unlock.</div>
      <input id="hostResetIn" type="password" placeholder="Host Recovery Code">
      ${pinErr?`<div class="m" style="color:#dc2626;margin:4px 0">${esc(pinErr)}</div>`:''}
      <button class="b pri sq-btn" data-a="secunlockhost">Unlock Host &amp; Clear Lockdown</button>
    </div></div>`;
    return;
  }
  if(locked){
    $('pinRoot').innerHTML=`<div class="overlay"><div class="modal"><img class="logo lg" src="${LOGO}" alt=""><h2 style="text-align:center">Study Forge Locked</h2><div class="m">Enter your 4-digit PIN.</div><input id="pinIn" type="password" inputmode="numeric" maxlength="4" placeholder="••••">${pinErr?`<div class="notice err">${esc(pinErr)}</div>`:''}<button class="b pri" data-a="pinunlock">Unlock</button></div></div>`;
    return;
  }
  $('pinRoot').innerHTML='';
  applyLangAttr();
  if($('langEn'))$('langEn').classList.toggle('on',(S.uiLang||'en')=='en');
  if($('langFr'))$('langFr').classList.toggle('on',S.uiLang=='fr');
  renderDrawer();
  const v=$('v');
  const rKey=`${sec}/${sub}/${cd?cd.id:''}/${typeof settingsTab!=='undefined'?settingsTab:''}`;
  const ae=document.activeElement;
  const shouldKeep=preserveAll||(_lastRenderKey===rKey&&isTyping()&&v.contains(ae));
  let snap=[];
  let keepFocus=null;
  if(shouldKeep){
    v.querySelectorAll('input[id]:not([type="file"]),textarea[id],select[id]').forEach(el=>{
      snap.push({id:el.id,type:el.type,value:el.value,checked:el.checked});
    });
    if(ae&&ae.id&&v.contains(ae)&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)){
      keepFocus={id:ae.id,s:ae.selectionStart,e:ae.selectionEnd};
    }
  }
  const isFsRead=(sec=='read'&&!!cd&&readerFs);
  document.documentElement.classList.toggle('reader-lock',isFsRead);
  v.classList.toggle('wide-read',sec=='read'&&!cd);
  if(sec=='journal')renderJournal(v);
  else if(sec=='mind')renderMind(v);
  else if(sec=='read')renderReading(v);
  else if(sec=='study')renderStudy(v);
  else if(sec=='finance'){if(typeof renderFinance==='function')renderFinance(v)}
  else if(sec=='tracking'){if(typeof renderJournalTracking==='function')renderJournalTracking(v);else renderTracking(v)}
  else if(sec=='plan'){if(window.sfRenderHub)sfRenderHub(v);else renderPlan(v)}
  else renderSettings(v);
  _lastRenderKey=rKey;
  if(snap.length){
    snap.forEach(st=>{
      const nel=$(st.id);
      if(!nel||!v.contains(nel))return;
      if(st.type==='checkbox'||st.type==='radio')nel.checked=st.checked;
      else if(st.value!==''&&nel.value!==st.value)nel.value=st.value;
    });
  }
  if(keepFocus){
    const nel=$(keepFocus.id);
    if(nel&&v.contains(nel)){
      try{nel.focus({preventScroll:true});if(keepFocus.s!=null&&typeof nel.setSelectionRange==='function')nel.setSelectionRange(keepFocus.s,keepFocus.e)}catch(_){}
    }
  }
}
window.renderBg=()=>render(true);


// ==================== RENDER: JOURNAL (CONNECTED GROWTH HUB) ====================
function renderJournal(v){
  if(sub=='tracking'){
    if(typeof renderJournalTracking==='function'){renderJournalTracking(v);return}
  }
  if(sub=='daily'){
    const dKey=logicalDay();
    const q=S.mind.qai;
    const bank=window.SFContentBank?SFContentBank.forDay(dKey):null;
    const passTxt=(S.hub&&S.hub.pass&&S.hub.pass[dKey])||'';
    const fallbackPass=bank?bank.passage:{title:'Today’s Read',body:''};
    const picks=(S.mind.brec&&S.mind.brec.items)||(bank?bank.literature:[]);
    const rBusy=window.SFResearch&&SFResearch.isBusy();
    const qDisplay=q||(bank?bank.aphorism:{q:'Small, steady steps outlast frantic sprints.',a:'Study Forge',p:''});
    v.innerHTML=`
      <div class="c">
        <div class="pillbar">
          <h2>Today’s Read</h2>
          <span class="m">${esc(dKey)}</span>
        </div>
        ${passTxt
          ?`<div class="sf-pre">${esc(passTxt)}</div>`
          :`<div class="m" style="font-size:12px;margin-bottom:6px"><b>${esc(fallbackPass.title)}</b>${fallbackPass.field?' · '+esc(fallbackPass.field):''}</div><div class="sf-pre">${esc(fallbackPass.body)}</div>`}
      </div>

      <div class="grid-2">
        <div class="c">
          <div class="qbox echo-calligraphy">“${esc(qDisplay.q)}”</div>
          <div class="m"><b>— ${esc(qDisplay.a)}</b></div>
          ${qDisplay.p?`<p style="margin:10px 0">${esc(qDisplay.p)}</p>`:''}
          <button class="b pri sm" style="margin-top:10px" data-a="qj">Reflect</button>
        </div>

        <div class="c">
          <div class="pillbar">
            <h2>Literature &amp; Research</h2>
            <button class="b sm" style="margin:0" data-a="litsearch"${!hasAI()||rBusy?' disabled':''}>${rBusy?'Searching…':'Curate Papers'}</button>
          </div>
          ${picks.map((it,i)=>{
            const kind=it.type||'Book';
            const isBook=/^book$/i.test(kind);
            const safeUrl=it.url&&/^https?:\/\//.test(it.url)?it.url:'';
            return `<div class="row">
              <div class="row-body">
                <div class="sf-actions-tight">
                  <span class="badge">${esc(it.field||kind)}</span>
                  <b>${esc(it.title)}</b>
                  <span class="m">${it.author?'by '+esc(it.author):''}${it.source&&it.source!=kind?' · '+esc(it.source):''}</span>
                </div>
                <div class="m" style="margin-top:4px">${esc(it.why||'')}</div>
              </div>
              <div class="sf-actions-tight">
                ${safeUrl?`<a class="b sm" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">Open ↗</a>`:''}
                <button class="b sm pri" data-a="bradd" data-i="${i}">${isBook?'+ Book Log':'+ Save Note'}</button>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    return;
  }
  if(sub=='recaps'){
    const tStr=today();
    const dueEchoes=S.mind.echoes.filter(e=>!e.seen&&e.resurfaceDate<=tStr);
    const rev7=Object.entries(S.mind.rev).filter(([d])=>d>=addDays(tStr,-7)).reduce((a,[,n])=>a+n,0);
    const foc7=Object.entries(S.mind.focus).filter(([d])=>d>=addDays(tStr,-7)).reduce((a,[,n])=>a+n,0);
    const masteredW=S.words.filter(w=>w.lvl==4).length;
    const photos=Array.isArray(S.mind.photos)?S.mind.photos:[];
    const driveUrl=(S.mind&&S.mind.drivePhotoUrl)||'';
    v.innerHTML=`
      ${dueEchoes.length?`<div class="c">
        <h2>Remember when…</h2>
        ${dueEchoes.map(e=>`<div class="notice info sf-note-body">
          <b>${esc(e.title||'Saved Moment')}</b> <span class="m">${esc(e.created)}</span>
          <div class="echo-calligraphy">“${esc(e.txt)}”</div>
          <div class="sf-actions">
            <button class="b sm pri" data-a="echoseen" data-id="${e.id}">Keep</button>
          </div>
        </div>`).join('')}
      </div>`:''}
        <div class="c sq-card">
          <h2>Weekly &amp; Monthly Recaps</h2>
          <div class="mgrid">
            <div class="mbox"><b>${rev7}</b><span>7d Reviews</span></div>
            <div class="mbox"><b>${foc7}m</b><span>7d Focus</span></div>
            <div class="mbox"><b>${masteredW}/${S.words.length}</b><span>Mastered Words</span></div>
          </div>
          ${(()=>{
            const mc=window.SFBrain&&SFBrain.milestoneCounts?SFBrain.milestoneCounts():{total:0,byKind:{}};
            const topKinds=Object.entries(mc.byKind||{}).sort((a,b)=>b[1]-a[1]).slice(0,5);
            return mc.total?`<div class="m" style="margin:8px 0 10px">Background milestones woven into recaps: <b>${mc.total}</b>${topKinds.length?' · '+topKinds.map(([k,n])=>`${esc(k)} (${n})`).join(', '):''}</div>`:'';
          })()}
          <div class="sf-actions">
            <button class="b pri" data-a="recap" data-v="week"${recapBusy?' disabled':''}>${recapBusy?'Synthesizing…':'Weekly Recap'}</button>
            <button class="b" data-a="recap" data-v="month"${recapBusy?' disabled':''}>Monthly Recap</button>
          </div>
          ${recapTxt?`<div class="sq-tile sf-pre sf-note-body" style="margin-top:10px">${esc(recapTxt)}</div>`:''}
        </div>
      </div>
      <div class="c">
        <div class="pillbar">
          <h2>Remember when… · Photos &amp; Drive</h2>
          <label class="b pri sm" style="margin:0">+ Add Phone / Drive Photos<input type="file" id="echoPhotoIn" accept="image/*" multiple style="display:none"></label>
        </div>
        <div class="sf-inline-pair" style="margin-top:8px">
          <input id="drivePhotoUrl" placeholder="Google Drive Photos folder / album link (https://drive.google.com/…)" value="${esc(driveUrl)}">
          <button class="b sm" data-a="savephotodrive">Save Link</button>
          ${/^https?:\/\//.test(driveUrl)?`<a class="b sm pri" href="${esc(driveUrl)}" target="_blank" rel="noopener noreferrer">Open Drive ↗</a>`:''}
        </div>
        ${photos.length?`<div class="photo-gallery" id="photoGallery">${photos.slice().reverse().map(p=>`<div class="photo-tile" data-pid="${esc(p.id)}">
          <img class="photo-thumb" data-photo-id="${esc(p.id)}" alt="${esc(p.caption||'Memory')}">
          <div class="pillbar" style="margin-top:4px"><span class="echo-calligraphy" style="font-size:16px;margin:0">${esc(p.caption||p.d)}</span><button class="b sm" style="margin:0" data-a="photodel" data-id="${esc(p.id)}">✕</button></div>
        </div>`).join('')}</div>`:''}
      </div>`;
    if(photos.length&&typeof hydrateEchoPhotos==='function')setTimeout(hydrateEchoPhotos,10);
    return;
  }
  // Sub: Journal (split into Paper+Freeform vs Live Chat)
  const jtMode=window._jTab==='chat'?'chat':'paper';
  v.innerHTML=`<div class="settings-tabs" role="tablist">
    <button class="b sm${jtMode==='paper'?' pri':''}" data-a="jtab" data-v="paper">Paper &amp; Entry</button>
    <button class="b sm${jtMode==='chat'?' pri':''}" data-a="jtab" data-v="chat">Live Chat</button>
  </div>`+(jtMode==='chat'
    ?`<div class="c sf-narrow">
      <div class="pillbar"><h2>Live Chat</h2>${chat?'<span class="m">Active</span>':''}</div>
      <div id="chatBox">${chatHTML()}</div>
    </div>`
    :`<div class="grid-asym">
    <div>
      <div class="c">
        <h2>Physical Paper</h2>
        <label class="b pri" style="margin:0">Upload Page<input type="file" id="jPaperIn" accept="image/*" capture="environment" style="display:none"></label>
        ${jPaperBusy?'<div class="notice info">Reading handwriting…</div>':''}
        ${jPaperRes?`<div class="notice ok sf-pre sf-note-body">${esc(jPaperRes)}</div>`:''}
      </div>
      <div class="c">
        <div class="pillbar"><h2>Entry</h2>
          <button class="b sm" data-a="jspark" style="margin:0">${jSparkOpen?'Hide Spark':'Spark'}</button>
        </div>
        ${jSparkOpen?`<div class="sf-meta"><i>${esc(jSpark||'What single moment today deserves to be remembered a year from now?')}</i></div>`:''}
        <textarea id="jt" style="min-height:132px" placeholder="Write freely…">${esc(jDraft)}</textarea>
        <label class="row" style="border:0;padding:4px 0"><input type="checkbox" id="jEchoChk"${jEchoOn?' checked':''}><span><b>Remember when…</b></span></label>
        ${jEchoOn?`<input id="jEchoTitle" placeholder="Title (optional)">`:''}
        <button class="b pri" data-a="jsave">Save</button>
        ${lastJournalId?`<div class="sf-ctx-bar" style="margin-top:10px;margin-bottom:0"><span>Saved! Turn it into an action?</span><div class="sf-actions-tight"><button class="b sm" data-a="jtocal" data-id="${lastJournalId}">${esc(tr('toCal'))}</button><button class="b sm" data-a="jtogoal" data-id="${lastJournalId}">${esc(tr('toGoal'))}</button></div></div>`:''}
      </div>
    </div>
    <div class="c">
      <h2>Recent Entries (${S.mind.journal.length})</h2>
      <div class="sf-scroll-q">
      ${S.mind.journal.slice(-10).reverse().map(j=>`<div class="row journal-entry">
        <div class="pillbar" style="width:100%">
          <div class="sf-actions-tight"><b>${esc(j.d)}</b>${j.tag?`<span class="m">· ${esc(j.tag)}</span>`:''}</div>
          <div class="sf-actions-tight">
            <button class="b sm" data-a="jtogoal" data-id="${j.id}">${esc(tr('toGoal'))}</button>
            <button class="b sm" data-a="jtocal" data-id="${j.id}">${esc(tr('toCal'))}</button>
          </div>
        </div>
        <div class="sf-pre" style="margin:0">${esc(j.txt)}</div>
        ${j.ai?`<div class="notice info sf-note-body" style="margin:4px 0">${esc(j.ai)}</div>`:''}
        ${jQuickId==j.id&&jQuickMode?`<div class="j-quick-box">
          <div class="m"><b>${jQuickMode=='goal'?'Create Goal in Tracking → Goals':'Schedule Event in Plan → Calendar'}</b></div>
          <input id="jqTitle" value="${esc(jQuickTitle)}" placeholder="${jQuickMode=='goal'?'Goal title…':'Event title…'}">
          <div class="grid-2 sf-gap-6">
            <input id="jqDate" type="date" value="${esc(jQuickDate)}">
            ${jQuickMode=='goal'
              ?`<select id="jqCat"><option value="Personal">Personal</option><option value="Academic">Academic</option></select>`
              :`<select id="jqCat"><option>Personal</option><option>Exam</option><option>Clinical</option><option>Deadline</option></select>`}
          </div>
          <div class="sf-actions">
            <button class="b pri sm" data-a="jqsave">${esc(tr('save'))}</button>
            <button class="b sm" data-a="jqcancel">${esc(tr('cancel'))}</button>
          </div>
        </div>`:''}
      </div>`).join('')||'<div class="m">No journal entries yet.</div>'}
      </div>
    </div>
  </div>`);
}


// ==================== RENDER: MIND ====================
function renderMind(v){
  const ctxBar=window.SFBrain?SFBrain.contextBanner('mind'):'';
  if(sub=='words'){
    const list=sortedWords(wFilter);
    const dueCount=S.words.filter(w=>w.due<=Date.now()).length;
    v.innerHTML=`${ctxBar}<div class="grid-asym">
      <div>
        <div class="c">
          <div class="pillbar"><h2>Database</h2>${dueCount>0?`<span class="due-plain">${dueCount} due</span>`:''}</div>
          <div class="grid-2 sf-gap-8" style="margin-top:8px">
            <input id="wAddIn" placeholder="Words (comma-separated)">
            <select id="wAddLang"><option value="en">English</option><option value="fr">Français</option></select>
          </div>
          <div class="sf-actions">
            <button class="b pri" data-a="wadd">+ Add</button>
            <button class="b" data-a="wai"${!hasAI()||wAiBusy?' disabled':''}>${wAiBusy?'Adding…':'AI Suggest'}</button>
            ${S.words.some(w=>!w.cat)?`<button class="b" data-h="autocat"${!hasAI()?' disabled':''}>Categorize</button>`:''}
            <button class="b" data-a="wdrillstart">▶ Drill</button>
          </div>
        </div>
        ${wDrill?`<div class="c sf-card-ac">
          <div class="pillbar"><h3>Anki Word Drill</h3><button class="b sm" style="margin:0" data-a="wdrillend">Close</button></div>
          <div class="q sf-big-val" style="font-size:clamp(22px,5vw,28px)">${esc(wDrill.word)}</div>
          <div style="text-align:center;margin-bottom:10px"><button class="b pri" data-a="wsay" data-w="${esc(wDrill.word)}" data-l="${esc(wDrill.lang)}">🔊 Hear Natural Pronunciation</button></div>
          <div class="r4">
            <button class="b err" data-a="wrate" data-q="1">1 · Again</button>
            <button class="b" data-a="wrate" data-q="2">2 · Hard</button>
            <button class="b pri" data-a="wrate" data-q="3">3 · Good</button>
            <button class="b" data-a="wrate" data-q="4">4 · Easy</button>
          </div>
        </div>`:''}
      </div>
      <div class="c">
        <h3>Queue</h3>
        <div class="sf-scroll-q">
        ${list.slice(0,80).map(w=>{const defStr=(S.hub&&S.hub.defs&&(S.hub.defs[normWord(w.word)]||S.hub.defs['en:'+normWord(w.word)]))||w.note||'';return `<div class="row">
          <div class="row-body">
            <b>${esc(w.word)}</b> <span class="badge ${LVL_CLS[w.lvl]}">${LVL_LBL[w.lvl]}</span> <span class="badge">${esc(w.src)}</span>
            ${defStr?`<div class="m" style="margin-top:2px">${esc(defStr)}</div>`:''}
            <div class="m">Read ${w.r}% · Write ${w.w}% · Comp ${w.c}% · ${w.due<=Date.now()?'<b>Due now</b>':'Next in '+w.int+'d'}</div>
          </div>
          <div class="sf-actions-tight">
            <button class="b sm${(w.misses||0)>=2?' warn':''}" data-a="wtocard" data-id="${w.id}" title="Send to Study Flashcards">${esc(tr('toCard'))}</button>
            <button class="b sm" data-a="wsay" data-w="${esc(w.word)}" data-l="${esc(w.lang)}">🔊</button>
            <button class="b sm" data-a="wdel" data-id="${w.id}">✕</button>
          </div>
        </div>`}).join('')||'<div class="m">Add words above or let Study Forge learn from your writing.</div>'}
        </div>
      </div>
    </div>`;
    return;
  }
  if(sub=='wordhunt'){
    ensureDicts();
    const pts=wh?wh.got.reduce((a,w)=>a+wPts(w,wh.twSet.has(w)),0):0;
    v.innerHTML=`<div class="c sf-compact">
      <div class="pillbar"><h2>Word Hunt</h2>
        <select id="wlang" class="compact-sel"><option value="both"${S.mind.wlang=='both'?' selected':''}>EN + FR</option><option value="en"${S.mind.wlang=='en'?' selected':''}>English</option><option value="fr"${S.mind.wlang=='fr'?' selected':''}>Français</option></select>
      </div>
      <div class="sf-meta"><span id="wdm">${esc(DICT.msg)}</span> · Best: <b>${S.mind.wb||0} words · ${S.mind.ws||0} pts</b></div>
      ${!wh?`<p>Swipe smoothly across adjacent letters (including diagonals). Zero typing—lifting your finger submits automatically. Due Word Database words are planted for bonus points.</p><button class="b pri" data-a="ws">Start 3:00 Round</button>`
      :!wh.over?`
        <div class="pillbar" style="margin-top:8px">
          <span>Words <b>${wh.got.length}</b>/${wh.all.length} · <b>${pts}</b> pts</span>
          <span class="badge ${wStreak>=2?'warn':'info'}">🔥 Streak ${wStreak}</span>
          <span id="wtc" class="badge ok">3:00</span>
          <button class="b sm" data-a="we" style="margin:0">End</button>
        </div>
        <div class="wh-stage">
          <div class="wh-float"><span id="whPill" class="wh-word-pill ${wFloat.cls}">${esc(wFloat.text||'Swipe letters')}</span></div>
          <div class="wh-board-wrap" id="whWrap">
            <svg class="wh-svg" id="whSvg"></svg>
            <div class="wg">${wh.g.map((ch,idx)=>`<div class="wt${wh.path.includes(idx)?' on':''}" data-wi="${idx}">${ch}</div>`).join('')}</div>
          </div>
        </div>
        <div style="margin-top:8px">${wh.got.slice().reverse().map(w=>`<span class="wchip ${wh.twSet.has(w)?'tw':'ok'}">${w}${wh.twSet.has(w)?' ★':''}</span>`).join('')}</div>`
      :`<div class="notice ok">Round Over! ${wh.got.length}/${wh.all.length} words · ${pts} pts · Best Streak 🔥 ${wBestStreak}</div>
        <div style="max-height:180px;overflow:auto;margin:8px 0">${wh.all.slice(0,90).map(w=>`<span class="wchip ${wh.got.includes(w)?'ok':wh.twSet.has(w)?'tw':''}">${w}${wh.twSet.has(w)?' ★':''}</span>`).join('')}</div>
        <button class="b pri" data-a="ws">Play Again</button>`}
    </div>`;
    return;
  }
  if(sub=='coach'){
    if(!spCur)pickSpellWord();
    if(!rcText&&rcSrc.startsWith('builtin:'))rcText=BUILTIN_PASS[0].text;
    v.innerHTML=`<div class="sf-toolbar">
      <div class="sf-actions-tight">
        <button class="b${coachTab=='spell'?' pri':''}" data-a="ctab" data-v="spell">Speak &amp; Spell</button>
        <button class="b${coachTab=='read'?' pri':''}" data-a="ctab" data-v="read">Reading Aloud Grader</button>
      </div>
      <span class="badge info">Ear: ${S.tts.hearMode=='hd'&&hasAI()?'AI HD Ear':'Live Mic'}</span>
    </div>`+(coachTab=='spell'?`<div class="c sf-compact">
      <div class="pillbar"><h2>Speak &amp; Spell</h2><select id="spLangSel" class="compact-sel"><option value="en"${spLang=='en'?' selected':''}>English</option><option value="fr"${spLang=='fr'?' selected':''}>Français</option></select></div>
      <div class="sf-meta">Source: <span class="badge info">${esc(spCur.src)}</span> · Score: <b>${S.mind.spellStats.ok}/${S.mind.spellStats.tot}</b></div>
      <div class="sf-actions" style="justify-content:center;margin:14px 0">
        <button class="b pri" data-a="sphear">🔊 Hear Word</button>
        <button class="b" data-a="spview">${window._spShowWord?'Hide Word':'Show Word'}</button>
        <button class="b" data-a="spnext">Next ›</button>
      </div>
      ${window._spShowWord?`<div class="q sf-big-val" style="text-align:center;font-size:clamp(22px,5vw,28px);margin:6px 0 12px">${esc(spCur.word)}</div>`:''}
      <div class="sf-actions" style="justify-content:center">
        <button class="b" data-a="spsay">${spListening&&spStep=='say'?'■ Stop & Grade':'🎤 1. Say Word'}</button>
        <button class="b" data-a="spspell">${spListening&&spStep=='spell'?'■ Stop & Grade':'🎤 2. Spell Aloud'}</button>
      </div>
      ${spRes?`<div class="notice info" style="margin-top:10px">${esc(spRes)}</div>`:''}
    </div>`:`<div class="c">
      <div class="pillbar"><h2>Reading Aloud Grader</h2>
        <select id="rcSrcSel" class="compact-sel">${BUILTIN_PASS.map((b,i)=>`<option value="builtin:${i}"${rcSrc=='builtin:'+i?' selected':''}>${esc(b.title)}</option>`).join('')}${S.lib.map(d=>`<option value="lib:${d.id}"${rcSrc=='lib:'+d.id?' selected':''}>Reader: ${esc(d.title)}</option>`).join('')}</select>
      </div>
      <div class="rpass">${esc(rcText)}</div>
      <div class="sf-actions">
        ${!rcRunning?`<button class="b pri" data-a="rcstart">🎤 Start Reading Aloud</button>`:`<button class="b pri" data-a="rcstop">■ Stop &amp; Grade</button>`}
        <button class="b" data-a="rctogman">${rcManual?'Hide Manual Box':'Manual Transcript'}</button>
      </div>
      ${rcRunning?`<div id="rcLiveEl" class="notice info">${esc(rcLive||'Listening…')}</div>`:''}
      ${rcManual?`<textarea id="rcManTxt" placeholder="Paste or type transcript…">${esc(rcLive)}</textarea><button class="b pri" data-a="rcgrademan">Grade</button>`:''}
      ${rcReport?`<div class="mgrid"><div class="mbox"><b>${rcReport.acc}%</b><span>Accuracy</span></div><div class="mbox"><b>${rcReport.wpm}</b><span>WPM</span></div><div class="mbox"><b>${rcReport.cwpm}</b><span>Correct WPM</span></div></div>
        <div class="rpass">${rcReport.aligned.map(w=>w.t=='ok'?`<span class="rw ok">${esc(w.w)}</span>`:w.t=='sub'?`<span class="rw sub" data-a="wsay" data-w="${esc(w.w)}">${esc(w.w)} (${esc(w.heard)})</span>`:w.t=='omi'?`<span class="rw omi" data-a="wsay" data-w="${esc(w.w)}">${esc(w.w)}</span>`:`<span class="rw ins">+${esc(w.w)}</span>`).join(' ')}</div>
        <div class="m">Missed words were automatically added to your Word Database as Level 1.</div>`:''}
    </div>`);
    return;
  }
  if(sub=='eye'){
    v.innerHTML=`<div class="c">
      <div class="pillbar"><h2>Eye Training · Vision Workout</h2><span class="badge ok" id="eyeHud">${S.mind.eyeBest.sessions} sessions · Best ${S.mind.eyeBest.acc}%</span></div>
      <div class="sf-actions-tight" style="margin:8px 0">
        ${[['pursuit','Smooth Pursuit'],['vergence','3D Depth'],['saccade','Saccade Jumps'],['peripheral','Peripheral Catch'],['sweep','Reading Sweep']].map(([k,l])=>`<button class="b sm${eyeMode==k?' pri':''}" data-a="emode" data-v="${k}">${l}</button>`).join('')}
        <button class="b sm" data-a="eyeunity" style="margin-left:auto">Unity 3D ${eyeUnityOpen?'▴':'▾'}</button>
      </div>
      ${eyeUnityOpen?`<div class="notice info sf-note-body">
        <b>Launch Custom Unity Eye-Training Build:</b> Host your Unity WebGL build (e.g. GitHub Pages) and paste its URL below.
        <div class="sf-inline-pair" style="margin-top:6px"><input id="eyeUnityIn" placeholder="https://…/unity-eye/index.html" value="${esc(S.unity.eyeUrl)}"><button class="b pri sm" data-a="saveeyeunity">Load</button></div>
        ${/^https?:\/\//.test(S.unity.eyeUrl)?`<iframe class="unity-frame" src="${esc(S.unity.eyeUrl)}" style="margin-top:8px"></iframe>`:''}
      </div>`:''}
      <div class="eye-wrap"><canvas id="eyeCanvas" class="eye-canvas" data-a="eyetap"></canvas></div>
      <div class="grid-3" style="align-items:center">
        <div>${!eyeRunning?`<button class="b pri" data-a="estart">▶ Start (${eyeDur}s)</button>`:`<button class="b" data-a="estop">■ Stop</button>`}</div>
        <label class="m"><b>Speed: ${eyeSpeed.toFixed(1)}x</b><input type="range" id="eSpdR" min="0.5" max="2.4" step="0.1" value="${eyeSpeed}"></label>
        <label class="m"><b>Ball Size: ${eyeSize}px</b><input type="range" id="eSzR" min="12" max="34" step="2" value="${eyeSize}"></label>
      </div>
    </div>`;
    return;
  }
  // Focus & Memory
  v.innerHTML=`<div class="grid-2">
    <div class="c"><h2>Focus Timer</h2><div class="m">${S.mind.focus[today()]||0} min today</div>
      ${ft?'<div class="q sf-big-val" id="ftc"></div><button class="b" data-a="fx">Cancel</button>':`<div class="sf-actions"><button class="b pri" data-a="fs" data-m="${(S.brain&&S.brain.policy&&S.brain.policy.defaultFocusMin)||25}">${(S.brain&&S.brain.policy&&S.brain.policy.defaultFocusMin)||25} min</button><button class="b" data-a="fs" data-m="50">50 min</button><button class="b" data-a="fs" data-m="10">10 min</button></div>`}
    </div>
    <div class="c"><h2>Adaptive Digit Span</h2><div class="m">Current: ${S.mind.span||3} · Best: ${S.mind.best||0}</div>
      ${!dr?'<div class="sf-actions"><button class="b pri" data-a="ds">Start Drill</button></div>':dr.ph=='show'?`<div class="q sf-big-val" style="letter-spacing:6px">${dr.s}</div>`:dr.ph=='ask'?'<input id="da" inputmode="numeric" placeholder="Type digits"><button class="b pri" data-a="dc">Check</button>':`<div class="notice ${dr.ok?'ok':'err'}">${dr.ok?'Correct!':'It was '+dr.s}</div><button class="b pri" data-a="ds">Next</button>`}
    </div>
  </div>`;
}


// ==================== RENDER: READING ====================
function renderReading(v){
  if(sub=='books'){
    const B=bookStats();
    const cur=S.books.filter(b=>b.st!='done'),fin=S.books.filter(b=>b.st=='done').sort((a,b)=>(b.fin||'').localeCompare(a.fin||''));
    const card=b=>{
      const done=b.st=='done',pc=b.pages?Math.min(100,Math.round(b.page/b.pages*100)):0,mins=(b.log||[]).reduce((a,x)=>a+(x.m||0),0);
      return `<div class="c">
        <div class="pillbar"><b>${esc(b.title)}</b><span class="badge ${done?'ok':'info'}">${done?'Finished '+esc(b.fin||''):pc+'%'}</span></div>
        <div class="m">${esc(b.author)} · p.${b.page}/${b.pages||'?'}${b.rt?' · '+'★'.repeat(b.rt):''}${mins?' · '+mins+' min':''}</div>
        <div class="prog-bar"><div class="prog-fill" style="width:${done?100:pc}%"></div></div>
        ${done?`<div class="sf-actions"><button class="b sm" data-a="breopen" data-id="${b.id}">Read again</button><button class="b sm" data-a="bookgen" data-id="${b.id}"${bookGenBusyId==='c:'+b.id?' disabled':''}>${bookGenBusyId==='c:'+b.id?'Generating…':'Practice Cards'}</button><button class="b sm" data-a="booklab" data-id="${b.id}"${bookGenBusyId==='l:'+b.id?' disabled':''}>${bookGenBusyId==='l:'+b.id?'Building…':'OSCE Case'}</button><button class="b sm" data-a="bdel" data-id="${b.id}">Remove</button></div>`
        :`<div class="grid-2 sf-gap-8" style="margin-top:8px"><input id="pg${b.id}" type="number" inputmode="numeric" placeholder="Current page"><input id="mi${b.id}" type="number" inputmode="numeric" placeholder="Minutes today"></div>
          <div class="sf-actions-tight">
            <button class="b pri sm" data-a="blog" data-id="${b.id}">Log</button>
            <select id="rt${b.id}" class="compact-sel"><option value="0">Rating</option>${[5,4,3,2,1].map(n=>`<option value="${n}">${'★'.repeat(n)}</option>`).join('')}</select>
            <button class="b sm" data-a="bfin" data-id="${b.id}">Mark finished</button>
            <button class="b sm" data-a="bookgen" data-id="${b.id}"${bookGenBusyId==='c:'+b.id?' disabled':''}>${bookGenBusyId==='c:'+b.id?'Generating…':'Practice Cards'}</button>
            <button class="b sm" data-a="booklab" data-id="${b.id}"${bookGenBusyId==='l:'+b.id?' disabled':''}>${bookGenBusyId==='l:'+b.id?'Building…':'OSCE Case'}</button>
            <button class="b sm" data-a="bdel" data-id="${b.id}">Remove</button>
          </div>`}
      </div>`};
    v.innerHTML=`<div class="mgrid m4">
        <div class="mbox"><b>${B.n}</b><span>Books finished</span></div>
        <div class="mbox"><b>${B.pages.toLocaleString()}</b><span>Pages read</span></div>
        <div class="mbox"><b>${B.min}</b><span>Minutes logged</span></div>
        <div class="mbox"><b>${B.streak}</b><span>Day streak</span></div>
      </div>
      <div class="trophy-case">
        <div class="pillbar" style="margin-bottom:10px">
          <h2>Trophy Case</h2>
          <span class="badge ok">${fin.length} Finished</span>
        </div>
        ${fin.length?`<div class="trophy-shelf">${fin.map(b=>`<div class="trophy-plaque">
          <div class="trophy-crest">${b.rt?'★'.repeat(b.rt):'🏆'}</div>
          <div class="trophy-title">${esc(b.title)}</div>
          <div class="m">${esc(b.author||'Independent Read')}</div>
          <div class="m" style="font-size:11.5px;margin-top:4px">${esc(b.fin||'Completed')}${b.pages?' · '+b.pages+'p':''}</div>
          <div class="sf-actions-tight" style="justify-content:center;margin-top:8px">
            <button class="b sm" data-a="breopen" data-id="${b.id}">Re-read</button>
            <button class="b sm" data-a="bookgen" data-id="${b.id}"${bookGenBusyId==='c:'+b.id?' disabled':''}>Cards</button>
            <button class="b sm" data-a="bdel" data-id="${b.id}">✕</button>
          </div>
        </div>`).join('')}</div>`:'<div class="m">Finished books are displayed here as trophies when completed.</div>'}
      </div>
      <div class="grid-asym" style="margin-top:14px"><div>
        <div class="c"><h2>Add Book</h2>
          <input id="bt" placeholder="Book title"><input id="ba" placeholder="Author"><input id="bp" type="number" inputmode="numeric" placeholder="Total pages">
          <button class="b pri" data-a="badd">Add book</button></div>
        ${cur.map(card).join('')||'<div class="c m">No book currently in progress.</div>'}
      </div><div>
        <div class="c">
          <div class="pillbar"><h2>${esc(tr('wins'))}</h2><span class="m">${S.mind.wins.length} logged</span></div>
          ${S.mind.wins.slice(-3).reverse().map(w=>`<div class="row"><div class="row-body"><b>${esc(w.txt)}</b></div><span class="m">${esc(w.d)}</span></div>`).join('')||'<div class="sf-meta">No entries logged yet.</div>'}
          <button class="b sm" style="margin-top:8px" data-a="navgo" data-g="journal" data-s="tracking">${esc(tr('viewWins'))}</button>
        </div>
      </div></div>`;
    return;
  }
  if(cd){
    const R=S.rd, isOrig=cd.isPdf&&R.pdfMode=='orig';
    const docKey=`${cd.id}:${cd.pos}`;
    const prevEl=$('readerScroll');
    const savedScroll=(prevEl&&rLastDocKey===docKey)?prevEl.scrollTop:0;
    rLastDocKey=docKey;
    const pg=(rtx[cd.pos]||'').replace(/-\n/g,'');
    const paras=pg.split(/\n\s*\n/).filter(Boolean);
    const thMap={paper:['#fbfaf7','#111315'],cream:['#f4ecd8','#2a2219'],blue:['#e6eef6','#102136'],dark:['#121417','#f2f0e8']};
    const th=thMap[R.th]||thMap.cream;
    const wMap={narrow:'580px',comfort:'760px',wide:'1020px',full:'100%'};
    const maxW=wMap[R.width||'comfort']||'760px';
    const pct=cd.n>0?Math.round(((cd.pos+1)/cd.n)*100):0;
    const optsPanelHTML=`<div class="${readerFs?'reader-fs-opts':'c'}" style="${readerFs?'':'margin-top:8px;background:var(--surf)'}">
      <div class="pillbar" style="margin-bottom:8px"><b>${esc(tr('options'))}</b><button class="b sm" style="margin:0" data-a="rset">✕ ${esc(tr('close'))}</button></div>
      <div class="opt-grid" style="${readerFs?'':'display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px'}">
        <label class="m">${esc(tr('font'))}<select data-k="f"><option${R.f=='Lexend'?' selected':''}>Lexend</option><option${R.f=='Atkinson'?' selected':''}>Atkinson</option><option${R.f=='Verdana'?' selected':''}>Verdana</option><option${R.f=='Georgia'?' selected':''}>Georgia</option></select></label>
        <label class="m">${esc(tr('tint'))}<select data-k="th"><option value="paper"${R.th=='paper'?' selected':''}>${esc(tr('paper'))}</option><option value="cream"${R.th=='cream'?' selected':''}>${esc(tr('cream'))}</option><option value="blue"${R.th=='blue'?' selected':''}>${esc(tr('softBlue'))}</option><option value="dark"${R.th=='dark'?' selected':''}>${esc(tr('dark'))}</option></select></label>
        <label class="m">${esc(tr('pageWidth'))}<select data-k="width"><option value="narrow"${(R.width||'comfort')=='narrow'?' selected':''}>${esc(tr('narrow'))}</option><option value="comfort"${(R.width||'comfort')=='comfort'?' selected':''}>${esc(tr('comfort'))}</option><option value="wide"${(R.width||'comfort')=='wide'?' selected':''}>${esc(tr('wide'))}</option><option value="full"${(R.width||'comfort')=='full'?' selected':''}>${esc(tr('full'))}</option></select></label>
        <label class="m">${esc(tr('size'))}: <b>${R.s}px</b><input type="range" data-k="s" min="14" max="36" step="1" value="${R.s}"></label>
        <label class="m">${esc(tr('lineHeight'))}: <b>${R.l}</b><input type="range" data-k="l" min="1.3" max="2.6" step="0.05" value="${R.l}"></label>
        <label class="m">${esc(tr('letterSpace'))}: <b>${Number(R.ls||0).toFixed(2)}em</b><input type="range" data-k="ls" min="0" max="0.16" step="0.01" value="${R.ls||0}"></label>
        <label class="m">${esc(tr('wordSpace'))}: <b>${Number(R.ws||0).toFixed(2)}em</b><input type="range" data-k="ws" min="0" max="0.35" step="0.02" value="${R.ws||0}"></label>
        <label class="m">${esc(tr('voiceSpeed'))}: <b>${S.tts.rate.toFixed(2)}x</b><input type="range" id="rTtsRate" min="0.7" max="2.0" step="0.05" value="${S.tts.rate}"></label>
        ${cd.isPdf?`<label class="m">${esc(tr('pdfZoom'))}: <b>${Math.round((R.pdfZoom||1.5)*100)}%</b><input type="range" data-k="pdfZoom" min="0.8" max="2.8" step="0.1" value="${R.pdfZoom||1.5}"></label>`:''}
      </div>
      ${isOrig?`<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px">
        <button class="b sm" data-a="rzoom" data-v="-0.2">− Zoom</button>
        <button class="b sm" data-a="rzoom" data-v="reset">100% Fit</button>
        <button class="b sm" data-a="rzoom" data-v="0.2">+ Zoom</button>
        <span class="m" style="margin-left:6px">Switch to <b>${esc(tr('reflow'))}</b> to select &amp; highlight text.</span>
      </div>`:''}
    </div>`;
    const hlPanelHTML=`<div class="reader-quick-panel">
      <div class="pillbar"><b>${esc(tr('highlights'))} (${cd.hl.length})</b><button class="b sm" style="margin:0" data-a="rhlview">✕ ${esc(tr('close'))}</button></div>
      ${cd.hl.slice().reverse().map((h,ri)=>{const idx=cd.hl.length-1-ri;return `<div class="reader-hl-item">
        <div class="pillbar"><span class="badge info">p.${h.p}</span><div style="display:flex;gap:4px;flex-wrap:wrap">
          <button class="b sm" style="margin:0" data-a="rhlgo" data-p="${h.p-1}">Go</button>
          <button class="b sm" style="margin:0" data-a="rhlj" data-i="${idx}">${esc(tr('toJournal'))}</button>
          <button class="b sm" style="margin:0" data-a="rhlc" data-i="${idx}">${esc(tr('toFlashcard'))}</button>
          <button class="b sm" style="margin:0" data-a="rhldel" data-i="${idx}">✕</button>
        </div></div>
        <div style="margin-top:4px;font-size:15px">${esc(h.txt)}</div>
      </div>`}).join('')||'<div class="m" style="margin-top:6px">Select any text on a page and tap <b>+ Highlight</b>.</div>'}
    </div>`;
    const quickPanelHTML=rQuickMode?`<div class="reader-quick-panel">
      <div class="pillbar"><b>${rQuickMode=='journal'?'Save Takeaway to Journal':'Create Study Flashcard'}</b><button class="b sm" style="margin:0" data-a="rqclose">✕ ${esc(tr('close'))}</button></div>
      ${rQuickMode=='journal'?`
        <textarea id="rqTxt" style="min-height:74px" placeholder="Selected excerpt or takeaway…">${esc(rQuickText)}</textarea>
        <input id="rqNote" placeholder="Optional personal reflection…" value="${esc(rQuickNote)}">
        <button class="b pri sm" data-a="rqsave">${esc(tr('save'))} → Journal</button>
      `:`
        <input id="rqDeck" placeholder="Deck name" value="${esc(rQuickDeck||cd.title)}">
        <textarea id="rqFront" style="min-height:60px" placeholder="Front (term or question)…">${esc(rQuickText)}</textarea>
        <textarea id="rqBack" style="min-height:60px" placeholder="Back (definition or explanation)…">${esc(rQuickBack)}</textarea>
        <button class="b pri sm" data-a="rqsave">${esc(tr('save'))} → Study Card</button>
      `}
    </div>`:'';
    const ts=typeof readerTimeStats==='function'?readerTimeStats(cd):{wpm:cd.wpm||210,pct:cd.n>0?Math.round(((cd.pos+1)/cd.n)*100):0,calibrated:false,pageLabel:'',bookLabel:`~${estMinutesLeft(cd)} min left`};
    const captureTrayHTML=rToolsOpen?`<div class="reader-capture-tray">
      <button class="b sm" data-a="rhl">${esc(tr('addHighlight'))}</button>
      <button class="b sm" data-a="rtw">${esc(tr('addWordDb'))}</button>
      <button class="b sm${rQuickMode=='journal'?' pri':''}" data-a="rjt">${esc(tr('toJournal'))}</button>
      <button class="b sm${rQuickMode=='card'?' pri':''}" data-a="rsc">${esc(tr('toFlashcard'))}</button>
      <button class="b sm" data-a="rdgen"${bookGenBusyId==='c:reader'?' disabled':''}>${bookGenBusyId==='c:reader'?'Generating…':'Page → Cards'}</button>
      <button class="b sm" data-a="rdlab"${bookGenBusyId==='l:reader'?' disabled':''}>${bookGenBusyId==='l:reader'?'Building…':'Page → Lab'}</button>
      <button class="b sm${rHlOpen?' pri':''}" data-a="rhlview">${esc(tr('highlights'))} (${cd.hl.length})</button>
    </div>`:'';
    const headerButtonsHTML=`<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
      ${cd.isPdf?`<button class="b sm" style="margin:0" data-a="rtogpdf">${isOrig?esc(tr('reflow')):esc(tr('origPdf'))}</button>`:''}
      <button class="b sm${rsOpen?' pri':''}" style="margin:0" data-a="rset">Aa</button>
      <button class="b sm${rSpk?' pri':''}" style="margin:0" data-a="rtts">${rSpk?'Stop':esc(tr('listen'))}</button>
      <button class="b sm${rToolsOpen||rHlOpen||rQuickMode?' pri':''}" style="margin:0" data-a="rtools">Study &amp; Capture ${rToolsOpen?'▴':'▾'}</button>
      ${readerFs
        ?`<button class="b sm" style="margin:0" data-a="rchrome">${esc(tr('hideControls'))}</button>`
        :`<button class="b sm" style="margin:0" data-a="rfs">${esc(tr('fullscreen'))}</button>`}
      <button class="b sm pri" style="margin:0" data-a="rfinish">Done</button>
    </div>`;
    const bodyContent=isOrig
      ?`<div class="pdf-wrap${readerFs?' fs-pdf':''}"><canvas id="pdfCanvas" class="pdf-canvas${(R.pdfZoom||1.5)>1.55?' zoomed':''} ${R.th=='cream'?'tint-cream':R.th=='blue'?'tint-blue':R.th=='dark'?'tint-dark':''}"></canvas></div>`
      :`<div class="reader-fs-page" style="max-width:${maxW};background:${th[0]};color:${th[1]};font-family:${R.f=='Atkinson'?"'Atkinson Hyperlegible'":R.f},sans-serif;font-size:${R.s}px;line-height:${R.l};letter-spacing:${R.ls}em;word-spacing:${R.ws}em;${readerFs?'padding:10px 6px 32px':'padding:24px;border-radius:10px;border:1px solid var(--bd);margin:12px auto'}">${paras.length?paras.map(p=>`<p>${esc(p)}</p>`).join(''):'<i>No selectable text on this page.</i>'}</div>`;
    const navBarHTML=`<div class="reader-fs-bot">
      <div style="display:flex;gap:8px;align-items:center">
        <button class="b sm" style="margin:0" data-a="rprev"${cd.pos<=0?' disabled':''}>‹</button>
        <input id="rj" type="range" min="1" max="${cd.n}" value="${cd.pos+1}" style="flex:1">
        <button class="b sm" style="margin:0" data-a="rnext"${cd.pos>=cd.n-1?' disabled':''}>›</button>
      </div>
      <div class="reader-status-bar">
        <span>Page ${cd.pos+1} of ${cd.n} · ${ts.pct}%</span>
        <span>${ts.pageLabel?esc(ts.pageLabel)+' · ':''}${esc(ts.bookLabel)} (${ts.wpm} WPM${ts.calibrated?'':' est.'})</span>
      </div>
    </div>`;

    if(readerFs){
      v.innerHTML=`<div class="reader-fs" data-rtint="${esc(R.th||'cream')}">
        ${readerChrome?`
          <div class="reader-fs-top">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              <button class="b sm" style="margin:0" data-a="rback">‹ ${esc(tr('shelf'))}</button>
              <span class="reader-fs-title" title="${esc(cd.title)}">${esc(cd.title)}</span>
            </div>
            ${headerButtonsHTML}
          </div>
          ${captureTrayHTML}
          ${rsOpen?optsPanelHTML:''}
          ${rHlOpen?hlPanelHTML:''}
          ${quickPanelHTML}
        `:`
          <div class="reader-fs-fab">
            <button class="b sm" data-a="rprev"${cd.pos<=0?' disabled':''}>‹</button>
            <button class="b sm pri" data-a="rchrome">☰ ${esc(tr('showControls'))}</button>
            <button class="b sm" data-a="rnext"${cd.pos>=cd.n-1?' disabled':''}>›</button>
            <button class="b sm" data-a="rfs">${esc(tr('exitFullscreen'))}</button>
          </div>
        `}
        <div class="reader-fs-scroll" id="readerScroll">${bodyContent}</div>
        ${readerChrome?navBarHTML:''}
      </div>`;
      if(savedScroll){const sc=$('readerScroll');if(sc)sc.scrollTop=savedScroll}
    }else{
      v.innerHTML=`<div class="c reader-inline-wrap" style="max-width:1180px;margin:0 auto">
        <div class="pillbar" style="padding-bottom:8px;border-bottom:1px solid var(--bd)">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            <button class="b sm" style="margin:0" data-a="rback">‹ ${esc(tr('shelf'))}</button>
            <span class="reader-fs-title" title="${esc(cd.title)}">${esc(cd.title)}</span>
          </div>
          ${headerButtonsHTML}
        </div>
        ${captureTrayHTML}
        ${rsOpen?optsPanelHTML:''}
        ${rHlOpen?hlPanelHTML:''}
        ${quickPanelHTML}
        ${bodyContent}
        ${navBarHTML}
      </div>`;
    }
    if(isOrig)renderPdfPageCanvas();
    return;
  }
  rLastDocKey='';
  v.innerHTML=`<div class="c">
    <div class="pillbar">
      <h2>Reader Shelf</h2>
      <button class="b sm" style="margin:0" data-a="rnatfs">Full Screen</button>
    </div>
    <div class="m" style="margin-bottom:8px">Import PDF (Original Layout + Dyslexic Reflow) or .txt/.md files. Stored offline in IndexedDB.</div>
    <input type="file" id="rf" accept=".pdf,.txt,.md">${rMsg?`<div class="m">${esc(rMsg)}</div>`:''}
  </div><div class="grid-3">${S.lib.map(d=>`<div class="c">
    <div class="pillbar"><b>${esc(d.title)}</b><span class="m">${d.isPdf?'PDF':'TXT'}</span></div>
    <div class="m" style="margin:6px 0">~${estMinutesLeft(d)} min left · Page ${d.pos+1}/${d.n}${d.hl.length?' · '+d.hl.length+' highlights':''}</div>
    <button class="b pri sm" data-a="ropen" data-id="${d.id}">Open</button>
    <button class="b sm" data-a="rdel" data-id="${d.id}">Remove</button>
  </div>`).join('')}</div>`;
}
