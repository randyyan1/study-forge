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
  // Protect live real-time canvases, timers & Apple Pencil ink strokes from background innerHTML rebuilds
  if(preserveAll&&((sec=='mind'&&sub=='eye'&&eyeRunning)||(sec=='mind'&&sub=='wordhunt'&&wh&&!wh.over&&wdrag)||(sec=='study'&&sub=='anat'&&(t3&&t3.ren||window.SFBodyView&&SFBodyView.live||window.SFReal&&SFReal.live))||(window.SFInk&&SFInk.isDrawing()))){
    return;
  }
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
  const isFsRead=((sec=='read'||(sec=='study'&&sub=='notes'))&&!!cd&&readerFs);
  document.documentElement.classList.toggle('reader-lock',isFsRead);
  document.documentElement.classList.toggle('journal-chat-lock',!!(chat&&sec=='journal'));
  document.documentElement.classList.toggle('wordhunt-lock',!!(sec=='mind'&&sub=='wordhunt'&&wh&&!wh.over));
  document.documentElement.classList.toggle('focus-lock',!!(sec=='mind'&&sub=='focus'&&ft));
  v.classList.toggle('wide-read',sec=='read'&&!cd);
  if(sec=='brief')renderBriefing(v);
  else if(sec=='journal')renderJournal(v);
  else if(sec=='mind')renderMind(v);
  else if(sec=='read')renderReading(v);
  else if(sec=='study')renderStudy(v);
  else if(sec=='finance'){if(typeof renderFinance==='function')renderFinance(v)}
  else if(sec=='tracking'){setRoute('plan', sub==='screentime'?'screentime':sub==='goals'?'goals':'cal');return}
  else if(sec=='plan'){if(window.sfRenderHub)sfRenderHub(v);else renderPlan(v)}
  else renderSettings(v);
  if(window.SFShift)SFShift.place(v,`${sec}/${sub}`);
  const routeKey=`${sec}/${sub}/${typeof settingsTab!=='undefined'?settingsTab:''}`;
  if(window._sfLastRouteKey!==routeKey){window._sfLastRouteKey=routeKey;v.classList.remove('sf-view-in');void v.offsetWidth;v.classList.add('sf-view-in');}
  if(window.SFOcclusion)SFOcclusion.afterRender(v);
  if(window.SFInk)SFInk.afterRender(v);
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
  if(typeof bindAppViewport==='function')bindAppViewport();
  if(typeof fitAppViewport==='function')fitAppViewport();
  else if(typeof fitJournalChat==='function'){if(typeof bindJournalChatViewport==='function')bindJournalChatViewport();fitJournalChat()}
  if(typeof sfSizeSelects==='function')sfSizeSelects();
}
window.renderBg=()=>render(true);


// ==================== JOURNAL STUDY (weekly / monthly, shown only when warranted) ====================
const JOURNAL_STOP=new Set('a an the and or but i me my we our you your it this that to of in on for with at from as is was were be been being am are do did have has had will would can could should just really very so if then than too also not no yes about into over after before more most some any all today felt keep kept also want left wondering moving toward towards keep'.split(' '));
const JOURNAL_THEMES=[
  {id:'study',en:'study',fr:'études',words:['study','exam','exams','class','clinical','placement','lecture','quiz','homework','school','nursing','unit','revision','examen','clinique','cours']},
  {id:'work',en:'work',fr:'travail',words:['job','jobs','shift','work','boss','pay','interview','resume','apply','posting','emploi','quart','travail']},
  {id:'rest',en:'rest',fr:'repos',words:['sleep','tired','rest','exhausted','insomnia','nap','sommeil','fatigue','repos']},
  {id:'body',en:'body',fr:'corps',words:['run','walk','gym','eat','food','sick','pain','health','marche','santé']},
  {id:'people',en:'people',fr:'proches',words:['mom','dad','friend','friends','partner','family','roommate','colleague','ami','famille']},
  {id:'money',en:'money',fr:'argent',words:['rent','bill','budget','money','debt','loyer','argent']},
  {id:'calm',en:'calm',fr:'calme',words:['calm','anxious','anxiety','stress','stressed','overwhelm','overwhelmed','panic','calme','stress','anxieux']}
];
function journalL(en,fr){return (typeof S!=='undefined'&&S&&S.uiLang==='fr')?fr:en}
function journalPlain(j){return String((j&&j.txt)||'').replace(/\s+/g,' ').trim()}
function journalTokens(txt){return String(txt||'').toLowerCase().match(/[a-zà-ÿ0-9']+/g)||[]}
function journalWordCount(entries){return (entries||[]).reduce((a,j)=>a+journalTokens(journalPlain(j)).length,0)}
function journalInDays(days){
  const end=(typeof logicalDay==='function')?logicalDay():((typeof today==='function')?today():new Date().toISOString().slice(0,10));
  const start=(typeof addDays==='function')?addDays(end,-(Math.max(1,days)-1)):end;
  const list=(typeof S!=='undefined'&&S&&S.mind&&Array.isArray(S.mind.journal))?S.mind.journal:[];
  return list.filter(j=>j&&j.d&&j.d>=start&&j.d<=end);
}
function journalCrisis(txt){const t=String(txt||'').replace(/’/g,"'");return /\b(don't|do not) (want|wanna) (to )?(live(?!\s+(?:anymore\s+)?(?:in|at|with|on|like|through|here|there|alone)\b)(?:\s+anymore)?|be alive)\b|\b(kill myself|suicide|end my life|want to die|self[- ]harm|unsafe inside|don't want to be alone with this|do not want to be alone with this|dark thought|me tuer|en finir avec (la|ma) vie)\b/i.test(t)||/\b(ne\s+veux\s+(?:plus|pas)\s+(?:de\s+)?vivre(?!\s+(?:(?:ici|l[àa]|avec|seule?s?|dans|chez)\b|(?:à|a)(?=\s|$|[^\wà-ÿ])))|n'ai\s+plus\s+(?:envie|le goût)\s+de\s+vivre(?!\s+(?:(?:ici|l[àa]|avec|seule?s?|dans|chez)\b|(?:à|a)(?=\s|$|[^\wà-ÿ]))))\b/i.test(t)}
function journalShouldShow(span){
  const month=span==='month';
  const entries=journalInDays(month?30:7);
  const words=journalWordCount(entries);
  const days=new Set(entries.map(j=>j.d)).size;
  if(month)return (entries.length>=4&&days>=3)||(entries.length>=3&&words>=240);
  return entries.length>=2||(entries.length>=1&&words>=80);
}
function journalThemeHits(entries){
  const counts={};
  (entries||[]).forEach(j=>{
    const toks=new Set(journalTokens(journalPlain(j)));
    JOURNAL_THEMES.forEach(th=>{if(th.words.some(w=>toks.has(w)))counts[th.id]=(counts[th.id]||0)+1});
  });
  return JOURNAL_THEMES.filter(th=>counts[th.id]).map(th=>({id:th.id,label:journalL(th.en,th.fr),n:counts[th.id]})).sort((a,b)=>b.n-a.n);
}
function journalGoalHit(text){
  const goals=(typeof S!=='undefined'&&S&&S.plan&&Array.isArray(S.plan.goals))?S.plan.goals:[];
  const words=new Set(journalTokens(text).filter(w=>w.length>=4&&!JOURNAL_STOP.has(w)));
  for(const g of goals){
    const gw=journalTokens(g&&g.title).filter(w=>w.length>=4&&!JOURNAL_STOP.has(w));
    if(gw.some(w=>words.has(w)))return g;
  }
  return null;
}
function journalStudy(days){
  const entries=journalInDays(days);
  const text=entries.map(journalPlain).join(' ');
  const themes=journalThemeHits(entries);
  const goal=journalGoalHit(text);
  const top=themes[0];
  const repeat=themes.find(th=>th.n>=2)||top;
  const crisis=entries.some(j=>journalCrisis(journalPlain(j)));
  let help='';
  if(crisis)help=journalL('If any of this feels unsafe, reach a trusted person or a local crisis line.','Si quelque chose te semble dangereux, contacte une personne de confiance ou une ligne de crise locale.');
  else if(goal&&repeat)help=journalL(`Your writing keeps returning to ${repeat.label}, and it already touches your goal “${goal.title}”. A small next step that matches what you wrote is enough.` ,`Ton écriture revient souvent sur ${repeat.label}, et cela touche déjà ton objectif « ${goal.title} ». Un petit pas qui correspond à ce que tu as écrit suffit.`);
  else if(goal)help=journalL(`What you wrote this period sits next to your goal “${goal.title}”. Notice one concrete moment that moved you toward it.` ,`Ce que tu as écrit touche ton objectif « ${goal.title} ». Remarque un moment concret qui t’en a rapproché.`);
  else if(repeat&&repeat.id==='rest')help=journalL('Rest keeps showing up in what you wrote. Protecting a quieter evening would match the concern already on the page.','Le repos revient dans ce que tu as écrit. Protéger une soirée plus calme correspond déjà à cette préoccupation.');
  else if(repeat&&repeat.id==='calm')help=journalL('You are already naming the pressure. One slower pause before the next demand would follow what you wrote.','Tu nommes déjà la pression. Une pause plus lente avant la prochaine exigence suivrait ce que tu as écrit.');
  else if(repeat)help=journalL(`A quieter thread in your writing is ${repeat.label}. Stay with that, without forcing a conclusion.` ,`Un fil plus discret dans ton écriture est ${repeat.label}. Reste avec cela, sans forcer une conclusion.`);
  else help=journalL('Your pages are gathering a picture of this period. Keep writing in the same plain way.','Tes pages dessinent déjà cette période. Continue d’écrire de la même façon simple.');
  if(days>=30&&!crisis){
    const spanHelp=repeat?journalL(`Across this month, ${repeat.label} stayed with you.` ,`Sur ce mois, ${repeat.label} est resté avec toi.`):'';
    help=[spanHelp,help].filter(Boolean).join(' ');
  }
  const lead=journalL(
    `You wrote ${entries.length} ${entries.length===1?'time':'times'} across ${new Set(entries.map(j=>j.d)).size} ${new Set(entries.map(j=>j.d)).size===1?'day':'days'}.`,
    `Tu as écrit ${entries.length} fois sur ${new Set(entries.map(j=>j.d)).size} jour${new Set(entries.map(j=>j.d)).size===1?'':'s'}.`
  );
  const themeLine=themes.length?journalL('Coming up: '+themes.slice(0,3).map(th=>th.label).join(', ')+'.','Revient souvent : '+themes.slice(0,3).map(th=>th.label).join(', ')+'.'):'';
  return {entries,themes,goal,help,lead,themeLine,crisis,words:journalWordCount(entries)};
}
function journalAnalysisHTML(span){
  if(!journalShouldShow(span))return '';
  const study=journalStudy(span==='month'?30:7);
  const title=span==='month'?journalL('Monthly','Mensuel'):journalL('Weekly','Hebdomadaire');
  return `<section class="journal-analysis">
    <div class="sf-kicker">${esc(title)}</div>
    <p class="journal-analysis-lead">${esc(study.lead)}</p>
    ${study.themeLine?`<p>${esc(study.themeLine)}</p>`:''}
    <p>${esc(study.help)}</p>
  </section>`;
}
function journalSparkPrompt(){
  const last=(S.mind.journal||[]).slice(-1)[0];
  if(last){
    const toks=journalTokens(journalPlain(last)).filter(w=>w.length>4&&!JOURNAL_STOP.has(w));
    const focus=toks[0]||journalL('that','cela');
    return journalL(`You wrote about ${focus}. What is still unfinished there?`,`Tu as écrit sur ${focus}. Qu’est-ce qui reste ouvert là-dedans ?`);
  }
  return journalL('What felt unfinished today?','Qu’est-ce qui est resté ouvert aujourd’hui ?');
}
function journalLocalReply(latest,deeper,hist){
  const fr=journalL('en','fr')==='fr'||/\b(je|tu|nous|vous|avec|dans|pour|pas|oui|suis)\b/i.test(latest);
  if(journalCrisis(latest))return fr?'Je suis là avec toi. Si tu te sens en danger, contacte une personne de confiance ou une ligne de crise locale. Comment tu te sens dans cette prochaine heure ?':'I am here with you. If you feel unsafe, contact a trusted person or a local crisis line now. How are you feeling in this next hour?';
  const prior=(String(hist||'').match(/Companion:/g)||[]).length;
  const q=deeper
    ?(fr?'Qu’est-ce qui, dans ce que tu viens d’écrire, reste avec toi ?':'What from what you just wrote is still with you?')
    :prior
      ?(fr?'Qu’est-ce qui est encore ouvert dans ce que tu viens d’écrire ?':'What is still open in what you just wrote?')
      :(fr?'Qu’est-ce qui est encore ouvert là-dedans ?':'What is still open there?');
  return fr?`Je suis avec toi dans ce que tu viens d’écrire. ${q}`:`I am here with what you just wrote. ${q}`;
}
function journalQuietStudy(){
  if(typeof S==='undefined'||!S)return;
  S.mind=S.mind||{};
  const span=journalShouldShow('month')?'month':(journalShouldShow('week')?'week':'');
  if(!span){S.mind.journalHelp='';return}
  const study=journalStudy(span==='month'?30:7);
  if(S.mind.journalHelp===study.help)return;
  S.mind.journalHelp=study.help;
  if(study.help&&window.SFBrain&&SFBrain.recordMilestone)SFBrain.recordMilestone('journal',study.help,{span});
}
function journalLocalSummary(txt){
  const plain=String(txt||'').replace(/\s+/g,' ').trim();
  if(!plain)return '';
  const first=(plain.match(/^[^.!?]+[.!?]?/)||[plain])[0].trim();
  const clip=first.length>160?first.slice(0,157).trim()+'…':first;
  return clip||plain.slice(0,160);
}
async function journalFillSummary(en){
  if(!en)return;
  if(!en.summary)en.summary=journalLocalSummary(en.txt);
  if(typeof hasAI==='function'&&hasAI()&&typeof askGemini==='function'){
    try{
      const r=await askGemini(`Write a 1-2 sentence summary of this journal entry. Keep the writer's meaning. Do not add advice. Return only the summary.\n\n${String(en.txt||'').slice(0,1800)}`,{maxOut:120,bg:true});
      const t=String(r&&r.text||'').replace(/\s+/g,' ').trim();
      if(t)en.summary=t.slice(0,280);
    }catch(_){}
  }
  if(typeof save==='function')save();
  if(typeof renderBg==='function')renderBg();
}
window.SFJournal={journalShouldShow,journalStudy,journalLocalReply,journalCrisis,journalQuietStudy,journalSparkPrompt,journalLocalSummary,journalFillSummary};

// ==================== RENDER: JOURNAL (CONNECTED GROWTH HUB) ====================
function renderJournal(v){
  if(sub=='tracking'){
    setRoute('plan','cal');
    return;
  }
  if(sub=='daily'){
    const dKey=logicalDay();
    const q=S.mind.qai;
    const bank=window.SFContentBank?SFContentBank.forDay(dKey):null;
    const passTxt=(S.hub&&S.hub.pass&&S.hub.pass[dKey])||'';
    const fallbackPass=bank?bank.passage:{title:'Today’s Read',body:''};
    if(window.SFLit)SFLit.ensure();
    const picks=window.SFLit?SFLit.picks(bank,6):(S.mind.brec&&S.mind.brec.items)||(bank?bank.literature:[]);
    const rBusy=(window.SFResearch&&SFResearch.isBusy())||(window.SFLit&&SFLit.isBusy());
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
            ${hasAI()||window.SFLit?`<button class="b sm" style="margin:0" data-a="litsearch"${rBusy?' disabled':''}>${rBusy?'Searching…':'Curate Papers'}</button>`:''}
          </div>
          ${picks.map((it,i)=>{
            const kind=it.type||'Book';
            const isBook=/^book$/i.test(kind);
            const safeUrl=window.isOpenLiteratureUrl&&isOpenLiteratureUrl(it.url)?it.url:'';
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
                ${safeUrl?`<button class="b sm" data-a="litopen" data-url="${esc(safeUrl)}" data-title="${esc(it.title)}">Open ↗</button>`:''}
                <button class="b sm pri" data-a="bradd" data-i="${i}" data-title="${esc(it.title)}" data-author="${esc(it.author||'')}" data-type="${esc(kind)}" data-url="${esc(it.url||'')}" data-why="${esc(it.why||'')}">${isBook?'+ Book Log':'+ Save Note'}</button>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    return;
  }
  if(sub=='recaps'){
    const tStr=logicalDay();
    const dueEchoes=S.mind.echoes.filter(e=>!e.seen&&e.resurfaceDate<=tStr);
    const rev7=Object.entries(S.mind.rev).filter(([d])=>d>=addDays(tStr,-7)).reduce((a,[,n])=>a+n,0);
    const foc7=Object.entries(S.mind.focus).filter(([d])=>d>=addDays(tStr,-7)).reduce((a,[,n])=>a+n,0);
    const masteredW=S.words.filter(w=>w.lvl==4).length;
    const photos=Array.isArray(S.mind.photos)?S.mind.photos:[];
    const driveUrl=(S.mind&&S.mind.drivePhotoUrl)||'';
    v.innerHTML=`
        <div class="c sq-card">
          <div class="pillbar"><h2>Weekly &amp; Monthly Recaps</h2>${dueEchoes.length?`<button type="button" class="b sm peek-bulb" data-a="echoopen" title="Remember when" aria-label="Remember when">💡</button>`:''}</div>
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
          ${recapTxt?`<div class="sq-tile sf-pre sf-note-body" style="margin-top:10px">${esc(recapTxt)}</div>${recapBar()}`:''}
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
  // Sub: Journal (split into Entry vs Live Chat — physical paper upload lives in Settings → Import)
  if(chat){
    v.innerHTML=`<div id="chatBox">${chatHTML()}</div>`;
    const log=$('chatLog');if(log)log.scrollTop=log.scrollHeight;
    return;
  }
  const resume=S.mind.chat&&S.mind.chat.length;
  v.innerHTML=`<div class="journal-home">
    <div class="settings-tabs journal-tabs" role="tablist">
      <button class="b sm pri" data-a="jtab" data-v="paper">${journalL('Journal Entry','Entrée')}</button>
      <button class="b sm" data-a="jtab" data-v="chat">${resume?journalL('Resume live chat','Reprendre le chat'):journalL('Live Chat','Chat en direct')}</button>
      ${(S.mind.echoes||[]).some(e=>!e.seen&&e.resurfaceDate<=logicalDay())?`<button type="button" class="b sm peek-bulb" data-a="echoopen" title="Remember when" aria-label="Remember when">💡</button>`:''}
    </div>
    ${journalAnalysisHTML('week')}
    ${journalAnalysisHTML('month')}
    ${typeof trackingRemindersHTML==='function'?trackingRemindersHTML():''}
    <div class="c journal-write">
      <div class="pillbar"><h2>${journalL('Entry','Entrée')}</h2>
        <button class="b sm" data-a="jspark" style="margin:0">${jSparkOpen?journalL('Hide Spark','Masquer'):'Spark'}</button>
      </div>
      ${jSparkOpen?`<div class="sf-meta journal-spark"><i>${esc(jSpark||journalSparkPrompt())}</i></div>`:''}
      <textarea id="jt" placeholder="${journalL('Write freely…','Écris librement…')}">${esc(jDraft)}</textarea>
      <label class="row journal-echo"><input type="checkbox" id="jEchoChk"${jEchoOn?' checked':''}><span><b>Remember when…</b></span></label>
      ${jEchoOn?`<input id="jEchoTitle" placeholder="${journalL('Title','Titre')}">`:''}
      <button class="b pri" data-a="jsave">${journalL('Save','Enregistrer')}</button>
    </div>
    <div class="journal-recent">
      <div class="pillbar">
        <h2>${journalL('Recent Entries','Entrées récentes')} (${S.mind.journal.length})</h2>
        ${S.mind.journal.length?`<button class="b sm" data-a="jrecenttog" style="margin:0">${window._jRecentOpen?journalL('Hide','Masquer'):journalL('Show','Afficher')}</button>`:''}
      </div>
      ${!S.mind.journal.length?`<div class="m journal-empty">${journalL('No journal entries yet.','Aucune entrée pour le moment.')}</div>`
        :!window._jRecentOpen?`<div class="journal-recent-mini">${S.mind.journal.slice().sort((a,b)=>String(b.d||'').localeCompare(String(a.d||''))).slice(0,8).map(j=>`<button type="button" class="journal-recent-row" data-a="jrecentopen" data-id="${esc(j.id||'')}">
          <span class="journal-entry-meta"><b>${esc(j.d)}</b>${j.tag?` · ${esc(j.tag)}`:''}</span>
          <span class="journal-recent-sum">${esc(j.summary||journalLocalSummary(j.txt))}</span>
        </button>`).join('')}</div>`
        :S.mind.journal.slice().sort((a,b)=>String(b.d||'').localeCompare(String(a.d||''))).slice(0,12).map(j=>`<article class="journal-entry">
        <div class="journal-entry-meta"><b>${esc(j.d)}</b>${j.tag?`<span class="m"> · ${esc(j.tag)}</span>`:''}</div>
        ${j.summary||journalLocalSummary(j.txt)?`<div class="m journal-entry-sum">${esc(j.summary||journalLocalSummary(j.txt))}</div>`:''}
        <div class="sf-pre">${esc(j.txt)}</div>
        ${j.ai?`<div class="notice info sf-note-body">${esc(j.ai)}</div>`:''}
        <button class="b sm" data-a="jsummary" data-id="${esc(j.id||'')}">${journalL('Refresh summary','Actualiser le résumé')}</button>
      </article>`).join('')}
    </div>
  </div>`;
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
    if(wh&&!wh.over){
      v.innerHTML=`<div class="wordhunt-fs" role="dialog" aria-modal="true" aria-label="Word Hunt">
        <div class="pillbar">
          <span>Words <b>${wh.got.length}</b> · <b>${pts}</b> pts</span>
          <span class="badge ${wStreak>=2?'warn':'info'}">🔥 ${wStreak}</span>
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
        <div class="wh-got">${wh.got.slice().reverse().map(w=>`<span class="wchip ${wh.twSet.has(w)?'tw':'ok'}">${w}${wh.twSet.has(w)?' ★':''}</span>`).join('')}</div>
      </div>`;
      return;
    }
    v.innerHTML=`<div class="c sf-compact">
      <div class="pillbar"><h2>Word Hunt</h2>
        <select id="wlang" class="compact-sel"><option value="both"${S.mind.wlang=='both'?' selected':''}>EN + FR</option><option value="en"${S.mind.wlang=='en'?' selected':''}>English</option><option value="fr"${S.mind.wlang=='fr'?' selected':''}>Français</option></select>
      </div>
      ${!wh?`<p class="m">Swipe adjacent letters, including diagonals.</p><button class="b pri" data-a="ws">Start 3:00 Round</button>`
      :`<div class="notice ok">Round Over! ${wh.got.length} words · ${pts} pts · Best: <b>${S.mind.wb||0} words · ${S.mind.ws||0} pts</b> · Best Streak 🔥 ${wBestStreak}</div>
        <div class="wh-end-list">${wh.all.slice(0,90).map(w=>`<span class="wchip ${wh.got.includes(w)?'ok':wh.twSet.has(w)?'tw':''}">${w}${wh.twSet.has(w)?' ★':''}</span>`).join('')}</div>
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
      ${rcManual?`<textarea id="rcManTxt" placeholder="Transcript">${esc(rcLive)}</textarea><button class="b pri" data-a="rcgrademan">Grade</button>`:''}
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
        <b>Unity WebGL Build</b>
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
  if(ft){
    v.innerHTML=`<div class="focus-fs" role="dialog" aria-modal="true" aria-label="Focus timer">
      <div class="m">${S.mind.focus[logicalDay()]||0} min today</div>
      <div class="q sf-big-val" id="ftc"></div>
      <button class="b" data-a="fx">Cancel</button>
    </div>`;
    return;
  }
  v.innerHTML=`<div class="grid-2">
    <div class="c"><h2>Focus Timer</h2><div class="m">${S.mind.focus[logicalDay()]||0} min today</div>
      ${ft?'<div class="q sf-big-val" id="ftc"></div><button class="b" data-a="fx">Cancel</button>':`<div class="sf-actions"><button class="b pri" data-a="fs" data-m="${(S.brain&&S.brain.policy&&S.brain.policy.defaultFocusMin)||25}">${(S.brain&&S.brain.policy&&S.brain.policy.defaultFocusMin)||25} min</button><button class="b" data-a="fs" data-m="50">50 min</button><button class="b" data-a="fs" data-m="10">10 min</button></div>`}
    </div>
    <div class="c"><h2>Adaptive Digit Span</h2><div class="m">Current: ${S.mind.span||3} · Best: ${S.mind.best||0}</div>
      ${!dr?'<div class="sf-actions"><button class="b pri" data-a="ds">Start Drill</button></div>':dr.ph=='show'?`<div class="q sf-big-val" style="letter-spacing:6px">${dr.s}</div>`:dr.ph=='ask'?'<input id="da" inputmode="numeric" placeholder="Type digits"><button class="b pri" data-a="dc">Check</button>':`<div class="notice ${dr.ok?'ok':'err'}">${dr.ok?'Correct!':'It was '+dr.s}</div><button class="b pri" data-a="ds">Next</button>`}
    </div>
  </div>`;
}
// Reading & Book Log live in js/05c-views-reader.js
