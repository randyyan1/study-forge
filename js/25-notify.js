(()=>{
  const data=()=>{
    S.notify=S.notify&&typeof S.notify==='object'?S.notify:{};
    S.notify.weights=S.notify.weights&&typeof S.notify.weights==='object'?S.notify.weights:{};
    S.notify.log=Array.isArray(S.notify.log)?S.notify.log:[];
    if(!S.notify.firstAt)S.notify.firstAt=Date.now();
    if(S.notify.inApp==null)S.notify.inApp=true;
    return S.notify;
  };
  const studyDay=()=>typeof logicalDay==='function'?logicalDay():new Date().toLocaleDateString('en-CA');
  const quotedName=title=>{
    const m=String(title||'').match(/[“"'](.+)[”"']/);
    return m?m[1]:'';
  };
  const routeOf=action=>{
    if(action&&action.type==='route')return [action.g,action.s||''];
    if(action&&action.type==='examPrep'){
      const ev=((S.plan&&S.plan.events)||[]).find(x=>x&&x.id===action.id);
      if(ev&&typeof matchCardsForEvent==='function'&&matchCardsForEvent(ev).length)return ['study','review'];
      return ['plan','cal'];
    }
    if(action&&action.type==='leechFix')return ['study','review'];
    if(action&&action.type==='problemPractice')return ['study','problems'];
    return ['plan','cal'];
  };
  const docIdFromTitle=title=>{
    const named=quotedName(title);
    if(!named)return '';
    const doc=(S.lib||[]).find(d=>d&&d.title===named);
    return doc&&doc.id?doc.id:'';
  };
  const skipNotify=act=>{
    const id=String(act&&act.id||'');
    const title=String(act&&act.title||'');
    if(!act||!title||/all clear/i.test(title))return true;
    if(id==='auto-daily'||id==='auto-st'||/^auto-transcript/.test(id))return true;
    if(id==='auto-words'||id==='auto-prob-daily'||id==='auto-prob-qa'||id==='auto-focus')return true;
    return false;
  };
  const alreadyThere=item=>{
    if(typeof sec==='undefined')return false;
    if(item&&item.action&&(item.action.type==='examPrep'||item.action.type==='leechFix'))return false;
    const route=item&&item.route||[];
    if(!route[0]||sec!==route[0])return false;
    if(route[1]&&typeof sub!=='undefined'&&sub!==route[1])return false;
    if(route[0]==='read'&&item.docId&&typeof cd!=='undefined'&&cd&&cd.id===item.docId)return true;
    return !item.docId;
  };
  const inquiryFrom=act=>{
    const action=act.action||{type:'route',g:'plan',s:'cal'};
    const route=routeOf(action);
    let docId=action.docId||'';
    if(!docId&&route[0]==='read'&&(!route[1]||route[1]==='reader'))docId=docIdFromTitle(act.title);
    const id=String(act.id||'');
    const name=quotedName(act.title);
    let title=String(act.title||'Study Forge');
    let body=String(act.detail||'');
    let kind='matrix';
    if(id==='auto-echo'||/memory echo/i.test(title)){
      kind='echo';
      const echo=(window.SFBrain&&SFBrain.pickPertinentEcho)?SFBrain.pickPertinentEcho({kind:'notify'}):null;
      const due=((S.mind&&S.mind.echoes)||[]).find(e=>e&&!e.seen);
      const moment=echo||due;
      title='Remember when…';
      body=moment&&moment.txt?String(moment.txt).slice(0,120):(act.detail||'A saved moment is ready when you want it.');
    }else if(/^auto-book-/.test(id)||/^Continue /.test(title)){
      kind='book';
      title=name?('You could read a little of “'+name+'”'):'You could read a little today';
      body=act.detail?act.detail+'. A short stretch keeps the thread.':'A few pages is enough.';
    }else if(/^auto-doc-/.test(id)||/^Resume /.test(title)){
      kind='resume';
      title=name?('Pick up “'+name+'” where you left off?'):'Pick up where you left off?';
      body=act.detail||'Your place is saved.';
    }else if(id==='auto-due'||/due flashcard/i.test(title)){
      kind='review';
      const n=(S.cards||[]).filter(c=>(c.due||0)<=Date.now()).length;
      title=n<=1?'One card is ready when you are':n+' cards are ready when you are';
      body=act.detail||'A short review keeps the rhythm.';
    }else if(/^auto-exam-/.test(id)){
      kind='event';
      title=String(act.title||'Coming up');
      body=act.detail||'A little prep now makes the day lighter.';
    }else if(id==='auto-journal'){
      kind='journal';
      title='A one-minute check-in?';
      body='One clear line is enough.';
    }else if(id==='auto-fatigue'){
      kind='pause';
      title='A short pause could help';
      body='You have already put in the work. Ten quiet minutes still count.';
    }else if(id==='auto-leech'){
      kind='review';
      title='One sticky card is worth another look';
      body=act.detail||'A slower pass often makes it click.';
    }else if(/^auto-goal-/.test(id)){
      kind='goal';
      title='You can move '+String(act.title||'this goal').replace(/^Advance:\s*/,'')+' forward';
      body=act.detail||'A small step still counts.';
    }else if(/^auto-gpa-/.test(id)){
      kind='grades';
      title='A little work here could lift the grade';
      body=act.detail||String(act.title||'');
    }else if(/^auto-prob-weak-/.test(id)){
      kind='problems';
      title='A short practice set could help';
      body=act.detail||String(act.title||'');
    }
    return {kind,title,body,route,action,docId,matrixId:id};
  };
  const matrixPick=()=>{
    try{
      if(!(window.SFBrain&&SFBrain.topAction))return null;
      const act=SFBrain.topAction({skip:skipNotify});
      if(skipNotify(act))return null;
      return inquiryFrom(act);
    }catch(_){return null}
  };
  const permState=()=>{
    if(typeof Notification==='undefined')return 'unsupported';
    return Notification.permission||'default';
  };
  const canSystemNotify=()=>permState()==='granted';
  const inAppOn=()=>data().inApp!==false;
  const fingerprint=item=>[item.kind||'',item.title||'',item.body||'',item.docId||'',(item.route||[]).join('/')].join('|');
  const appLocked=()=>{
    try{
      if(typeof locked!=='undefined'&&locked)return true;
      if(S.sec&&S.sec.lockdown&&S.sec.fullFreeze)return true;
    }catch(_){}
    return false;
  };
  const pageHidden=()=>typeof document!=='undefined'&&!!document.hidden;
  const canDeliver=()=>{
    if(appLocked())return false;
    if(pageHidden())return canSystemNotify();
    return inAppOn();
  };
  const queryParam=key=>{
    const q=typeof location!=='undefined'?String(location.search||''):'';
    const m=q.match(new RegExp('[?&]'+key+'=([^&]*)'));
    if(!m)return '';
    try{return decodeURIComponent(m[1])}catch(_){return m[1]}
  };
  const clearNotifyQuery=()=>{
    try{
      if(typeof history==='undefined'||!history.replaceState||typeof location==='undefined')return;
      const hash=location.hash||'';
      history.replaceState(history.state||{sf:1},'',(location.pathname||'./')+hash);
    }catch(_){}
  };
  const payloadFromQuery=()=>{
    const raw=queryParam('n');
    if(!raw)return null;
    try{
      const parsed=JSON.parse(raw);
      return parsed&&typeof parsed==='object'?parsed:null;
    }catch(_){return null}
  };
  const overlayOpen=()=>{
    try{
      if(typeof document==='undefined')return false;
      if(document.getElementById&&document.getElementById('pGo'))return true;
      return !!(document.querySelector&&document.querySelector('.overlay,.cmd-overlay'));
    }catch(_){return false}
  };
  const holdClick=payload=>{
    heldClick=payload||null;
    if(!payload)return;
    const n=data();
    n.pending=payload;
    n.openAfterUnlock=true;
    save();
  };
  const takeHeldClick=()=>{
    const n=data();
    const payload=heldClick||(n.openAfterUnlock?n.pending:null);
    heldClick=null;
    if(n.openAfterUnlock){n.openAfterUnlock=false;save()}
    return payload;
  };
  let bannerTimer=0,showing=null,host=null,waitTimer=0,heldClick=null,wasLocked=false,sending=false,skippedAt='';

  const ensureHost=()=>{
    if(host&&host.isConnected)return host;
    host=document.getElementById('sfNotifyHost');
    if(!host){
      host=document.createElement('div');
      host.id='sfNotifyHost';
      document.body.appendChild(host);
    }
    host.className='sf-ios-notify-host';
    host.setAttribute('aria-live','polite');
    return host;
  };
  const hideBanner=()=>{
    clearTimeout(bannerTimer);
    bannerTimer=0;
    const root=ensureHost();
    root.innerHTML='';
    root.hidden=true;
    showing=null;
  };
  // The click that follows a swipe would otherwise land on whatever is under the banner.
  const swallowNextClick=()=>{
    const stop=e=>{e.preventDefault();e.stopImmediatePropagation();done()};
    const done=()=>document.removeEventListener('click',stop,true);
    document.addEventListener('click',stop,true);
    setTimeout(done,350);
  };
  const bindBanner=el=>{
    let startY=0,dy=0,dragging=false;
    const onDown=e=>{
      dragging=true;dy=0;startY=e.clientY||(e.touches&&e.touches[0]&&e.touches[0].clientY)||0;
      el.classList.add('is-drag');
      // Keep receiving moves after the pointer leaves the banner.
      try{el.setPointerCapture(e.pointerId)}catch(_){}
    };
    const onMove=e=>{
      if(!dragging)return;
      const y=e.clientY||(e.touches&&e.touches[0]&&e.touches[0].clientY)||startY;
      dy=Math.min(0,y-startY);
      el.style.transform='translateY('+dy+'px)';
    };
    const onUp=()=>{
      if(!dragging)return;
      dragging=false;
      el.classList.remove('is-drag');
      if(dy<-36){swallowNextClick();hideBanner();return}
      el.style.transform='';
    };
    el.addEventListener('pointerdown',onDown);
    el.addEventListener('pointermove',onMove);
    el.addEventListener('pointerup',onUp);
    el.addEventListener('pointercancel',onUp);
  };
  const showBanner=payload=>{
    if(!payload||!inAppOn()||appLocked())return;
    const root=ensureHost();
    const title=esc(payload.title||'Study Forge');
    const body=payload.body?`<div class="sf-ios-notify-text">${esc(payload.body)}</div>`:'';
    root.hidden=false;
    root.innerHTML=`<button type="button" class="sf-ios-notify" data-a="notifyopen" aria-label="${title}">
      <img class="sf-ios-notify-icon" src="icons/icon-192.png" alt="">
      <span class="sf-ios-notify-copy">
        <span class="sf-ios-notify-meta"><span>Study Forge</span><span>now</span></span>
        <span class="sf-ios-notify-title">${title}</span>
        ${body}
      </span>
    </button>`;
    const el=root.querySelector('.sf-ios-notify');
    if(el){
      bindBanner(el);
      requestAnimationFrame(()=>el.classList.add('is-in'));
    }
    showing=payload;
    clearTimeout(bannerTimer);
    bannerTimer=setTimeout(hideBanner,5200);
  };

  const isReaderDest=p=>{
    const action=p&&p.action;
    const route=p&&Array.isArray(p.route)?p.route:null;
    const g=(action&&action.g)||(route&&route[0])||'';
    const s=(action&&action.s)||(route&&route[1])||'';
    return g==='read'&&(!s||s==='reader');
  };
  const knownDoc=id=>id?(S.lib||[]).find(d=>d&&d.id===id)||null:null;
  const clearReaderIfNeeded=()=>{
    try{if(typeof cd!=='undefined')cd=null}catch(_){}
  };
  const openReaderDoc=async id=>{
    const doc=knownDoc(id);
    if(!doc){
      clearReaderIfNeeded();
      if(typeof setRoute==='function')setRoute('read','reader');
      return false;
    }
    if(window.SFLink&&SFLink.openDocInReader){
      await SFLink.openDocInReader(doc.id,{fromSec:'plan'});
      return true;
    }
    try{
      cd=doc;
      const getPgs=(window.SFStorage&&SFStorage.tgetPages)?SFStorage.tgetPages:tget;
      rtx=(await getPgs(doc.id))||[];
      pdfDocObj=null;readerFs=false;readerChrome=true;
      if(typeof setRoute==='function')setRoute('read','reader');
      return true;
    }catch(_){
      clearReaderIfNeeded();
      if(typeof setRoute==='function')setRoute('read','reader');
      return false;
    }
  };
  // Opening or skipping the daily suggestion is what teaches the decision matrix.
  const noteOpened=p=>{
    const n=data();
    if(!p.matrixId||!p.at||n.openedAt===p.at)return;
    n.openedAt=p.at;
    try{if(window.SFBrain&&SFBrain.startDecision)SFBrain.startDecision(p.matrixId)}catch(_){}
  };
  const noteSkipped=()=>{
    const n=data(),p=n.pending;
    if(!p||!p.matrixId||!p.at||n.openedAt===p.at)return;
    try{if(window.SFBrain&&SFBrain.skipDecision)SFBrain.skipDecision(p.matrixId)}catch(_){}
  };
  const openPending=async payload=>{
    if(appLocked()){holdClick(payload||data().pending||heldClick);return}
    const p=payload||data().pending||{};
    noteOpened(p);
    hideBanner();
    if(isReaderDest(p)){
      let id=p.docId||(p.action&&p.action.docId)||'';
      if(!id)id=docIdFromTitle(p.title);
      if(typeof cd!=='undefined'&&cd&&(!id||cd.id!==id))clearReaderIfNeeded();
      await openReaderDoc(id);
      return;
    }
    const action=p.action||null;
    const route=Array.isArray(p.route)?p.route:null;
    try{
      if(action&&window.SFBrain&&SFBrain.executeAction)SFBrain.executeAction(action);
      else if(route&&route[0]&&typeof setRoute==='function')setRoute(route[0],route[1]||'');
    }catch(_){}
  };

  // Resolves true only once the browser has accepted the alert.
  const showSystem=async payload=>{
    if(!canSystemNotify()||!pageHidden())return false;
    const title=payload.title||'Study Forge';
    const opts={body:payload.body||'',tag:'sf-'+(payload.kind||'alert'),data:payload,icon:'icons/icon-192.png'};
    const sw=navigator.serviceWorker;
    if(sw&&sw.ready){
      try{
        // ready never settles when no worker is registered, so stop waiting after 4 seconds.
        const reg=await Promise.race([sw.ready,new Promise(res=>setTimeout(()=>res(null),4000))]);
        if(reg){await reg.showNotification(title,opts);return true}
      }catch(_){}
    }
    try{new Notification(title,opts);return true}catch(_){return false}
  };
  const sentToday=()=>{const n=data();return !!n.lastAt&&n.lastDay===studyDay()};
  const show=item=>{
    if(!item||!canDeliver()||sending)return false;
    const payload={
      kind:item.kind,title:item.title,body:item.body||'',at:Date.now(),
      route:item.route,action:item.action||null,docId:item.docId||'',eventId:item.eventId||'',matrixId:item.matrixId||''
    };
    const markSent=()=>{
      noteSkipped();
      const n=data();
      n.pending=payload;
      n.lastAt=Date.now();
      n.lastFp=fingerprint(item);
      n.lastDay=studyDay();
      save();
    };
    if(!pageHidden()){showBanner(payload);markSent();return true}
    sending=true;
    showSystem(payload).then(shown=>{
      sending=false;
      if(shown)markSent();
      else if(!pageHidden())maybeSend();
    });
    return true;
  };
  const hereKey=()=>(typeof sec!=='undefined'?sec:'')+'/'+(typeof sub!=='undefined'?sub:'');
  const maybeSend=()=>{
    if(!canDeliver()||sending||sentToday())return;
    // An open overlay only covers in-app banners, not background alerts.
    if(!pageHidden()&&overlayOpen()){
      if(!waitTimer)waitTimer=setTimeout(()=>{waitTimer=0;maybeSend()},600);
      return;
    }
    const item=matrixPick();
    if(!item)return;
    if(alreadyThere(item)){skippedAt=hereKey();return}
    skippedAt='';
    show(item);
  };
  const askFeedback=()=>{
    const n=data();
    if(!n.pending||appLocked())return;
    if(showing&&showing.at===n.pending.at)return;
    if(!document.hidden)showBanner(n.pending);
  };
  const notifySettingsHTML=()=>{
    const perm=permState();
    const inApp=inAppOn();
    let status='Once a day, Study Forge can ask about the next useful step, like a book or a saved moment. Tap a banner to open it.';
    let sysBtn='';
    if(perm==='unsupported')status='This browser cannot show alerts while Study Forge is in the background. In-app banners still work.';
    else if(perm==='denied')status='Background alerts are blocked in this browser. In-app banners still appear while Study Forge is open.';
    else if(perm==='granted')status='In-app banners are on. Background alerts can appear when Study Forge is closed.';
    else sysBtn='<button class="b sm" data-a="notifyallow">Allow background alerts</button>';
    return `<h2>Notifications</h2>
      <p class="m">${esc(status)}</p>
      <div class="sf-actions" style="margin-top:8px">
        <button class="b sm${inApp?' pri':''}" data-a="notifyinapp">${inApp?'In-app banners on':'In-app banners off'}</button>
        ${sysBtn}
      </div>`;
  };

  window.SFNotify={maybeSend,askFeedback,matrixPick,openPending,openReaderDoc,notifySettingsHTML,showBanner,hideBanner};
  Object.assign(ACTIONS,{
    notifyallow:async()=>{
      if(typeof Notification==='undefined'){toast('This browser cannot show background alerts');render();return}
      if(Notification.permission==='denied'){toast('Background alerts are blocked in this browser');render();return}
      const perm=await Notification.requestPermission();
      if(perm==='granted'){toast('Background alerts on');maybeSend()}
      else if(perm==='denied')toast('Background alerts blocked');
      else toast('Background alerts off');
      render();
    },
    notifyinapp:()=>{
      data().inApp=!inAppOn();
      save();
      toast(inAppOn()?'In-app banners on':'In-app banners off');
      if(!inAppOn())hideBanner();
      render();
      if(inAppOn())maybeSend();
    },
    notifyopen:()=>{
      if(appLocked())return;
      openPending(data().pending||showing);
    }
  });
  if(typeof navigator!=='undefined'&&navigator.serviceWorker){
    navigator.serviceWorker.addEventListener('message',e=>{
      if(e.data&&e.data.sfNotifyClick){
        if(e.ports&&e.ports[0])e.ports[0].postMessage({sfNotifyAck:true});
        const clicked=Object.assign({},e.data.sfNotifyClick);
        data().pending=clicked;
        save();
        if(appLocked()){holdClick(clicked);return}
        openPending(clicked);
      }
    });
  }
  const _render=window.render;
  if(typeof _render==='function'){
    window.render=function(preserveAll){
      _render(preserveAll);
      const btn=$('clarifyBtn');
      if(btn&&window.SFBrain){
        const due=SFBrain.clarifyDue&&SFBrain.clarifyDue();
        const urgent=due&&SFBrain.clarifyUrgent&&SFBrain.clarifyUrgent();
        btn.hidden=!due;
        btn.classList.toggle('flash',!!due&&!urgent);
        btn.classList.toggle('urgent',!!urgent);
        btn.textContent=urgent?'!':'💡';
        btn.setAttribute('aria-label',urgent?'Urgent questions':'Questions');
      }
      const nowLocked=appLocked();
      if(nowLocked)hideBanner();
      else if(wasLocked){
        const pendingClick=takeHeldClick();
        if(pendingClick)openPending(pendingClick);
        else setTimeout(maybeSend,400);
      }
      // The banner was held back because its screen was already open. Try again after leaving it.
      else if(skippedAt&&skippedAt!==hereKey()){skippedAt='';setTimeout(maybeSend,400)}
      wasLocked=nowLocked;
    };
    window.renderBg=()=>window.render(true);
  }
  function bootNotify(){
    try{
      const q=typeof location!=='undefined'?(location.search||''):'';
      if(/[?&]sfNotify=1\b/.test(q)){
        const clicked=payloadFromQuery();
        clearNotifyQuery();
        if(clicked){
          data().pending=clicked;
          save();
          if(appLocked()){holdClick(clicked);return}
          openPending(clicked);
          return;
        }
      }
      if(!appLocked()&&data().openAfterUnlock&&data().pending){
        openPending(takeHeldClick());
        return;
      }
      maybeSend();
    }catch(_){}
  }
  window.SFNotify.bootNotify=bootNotify;
  wasLocked=appLocked();
  try{
    if(typeof sec!=='undefined'&&sec==='settings'&&typeof render==='function')render();
  }catch(_){}
  setTimeout(bootNotify,900);
  document.addEventListener('visibilitychange',()=>{
    // Visible: today's banner. Hidden: today's background alert, if nothing was shown yet.
    try{maybeSend()}catch(_){}
  });
})();
