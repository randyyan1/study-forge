(()=>{
  const data=()=>{
    S.notify=S.notify&&typeof S.notify==='object'?S.notify:{};
    S.notify.weights=S.notify.weights&&typeof S.notify.weights==='object'?S.notify.weights:{};
    S.notify.log=Array.isArray(S.notify.log)?S.notify.log:[];
    if(!S.notify.firstAt)S.notify.firstAt=Date.now();
    return S.notify;
  };
  const weightOf=kind=>Math.max(0.25,Math.min(2.4,+(data().weights[kind]||1)));
  const dueGap=()=>{
    const age=Date.now()-data().firstAt;
    return age<14*864e5?8*3600e3:7*864e5;
  };
  const matrixPick=()=>{
    const cands=[];
    const now=Date.now();
    const due=(S.cards||[]).filter(c=>(c.due||0)<=now).length;
    if(due)cands.push({kind:'review',title:'Review',body:due+' cards due',score:due*weightOf('review'),route:['study','review']});
    const events=((S.plan&&S.plan.events)||[]).slice(0,12);
    events.forEach(ev=>{
      const d=ev&&(ev.date||ev.d||ev.due);
      const ms=d?new Date(d).getTime()-now:NaN;
      if(ms>=0&&ms<3*864e5)cands.push({kind:'event',title:ev.title||ev.name||'Event',body:String(d),score:80*weightOf('event'),route:['plan','agenda']});
    });
    const jobs=(window.SFJobs&&SFJobs.localOpportunities)?SFJobs.localOpportunities():[];
    const top=jobs.find(j=>j&&window.SFJobs.urgencyForJob&&SFJobs.urgencyForJob(j).level==='high');
    if(top)cands.push({kind:'job',title:top.title,body:'Apply now',score:90*weightOf('job'),route:['plan','cal']});
    const spent=+(S.finance&&S.finance.spent)||0,bud=+(S.finance&&S.finance.monthlyBudget)||0;
    if(bud>0&&spent>bud)cands.push({kind:'budget',title:'Budget',body:'Over this month',score:70*weightOf('budget'),route:['finance','budget']});
    try{
      if(window.SFBrain&&SFBrain.topAction){
        const act=SFBrain.topAction();
        if(act&&act.title&&!/all clear/i.test(act.title)){
          const action=act.action||{type:'route',g:'plan',s:'cal'};
          const route=action.type==='route'?[action.g,action.s||'']:['plan','cal'];
          cands.push({kind:'matrix',title:String(act.title),body:String(act.detail||''),score:60*weightOf('matrix'),route,action,docId:action.docId||''});
        }
      }
    }catch(_){}
    cands.sort((a,b)=>b.score-a.score);
    return cands[0]||null;
  };
  const canNotify=()=>typeof Notification!=='undefined'&&Notification.permission==='granted';
  const show=item=>{
    if(!item||!canNotify())return;
    const payload={kind:item.kind,title:item.title,body:item.body,at:Date.now(),route:item.route,action:item.action||null,docId:item.docId||''};
    data().pending=payload;
    data().lastAt=Date.now();
    save();
    const opts={body:item.body||'',tag:'sf-'+item.kind,data:payload};
    if(navigator.serviceWorker&&navigator.serviceWorker.ready){
      navigator.serviceWorker.ready.then(reg=>reg.showNotification(item.title||'Study Forge',opts)).catch(()=>{try{new Notification(item.title||'Study Forge',opts)}catch(_){}});
    }else{
      try{new Notification(item.title||'Study Forge',opts)}catch(_){}
    }
  };
  const maybeSend=()=>{
    if(!canNotify())return;
    const n=data();
    if(n.lastAt&&Date.now()-n.lastAt<dueGap())return;
    const item=matrixPick();
    if(item)show(item);
  };
  const askFeedback=()=>{
    const n=data();
    if(!n.pending||n.pending.asked)return;
    const root=$('modalRoot');
    if(!root||root.innerHTML)return;
    n.pending.asked=true;
    save();
    root.innerHTML=`<div class="overlay"><div class="modal sq-card" onclick="event.stopPropagation()">
      <div class="pillbar"><h2>${esc(n.pending.title||'Notification')}</h2></div>
      <div class="sf-actions"><button class="b pri" data-a="notifyresume">Resume</button><button class="b" data-a="notifyyes">Useful</button><button class="b" data-a="notifyno">Not useful</button></div>
    </div></div>`;
  };
  const openPending=()=>{
    const p=(data().pending)||{};
    const action=p.action||null;
    const route=Array.isArray(p.route)?p.route:null;
    try{
      if(action&&window.SFBrain&&SFBrain.executeAction)SFBrain.executeAction(action);
      else if(route&&route[0]&&typeof setRoute==='function')setRoute(route[0],route[1]||'');
    }catch(_){}
    const readerDest=(action&&action.g==='read'&&(!action.s||action.s==='reader'))||(route&&route[0]==='read'&&(!route[1]||route[1]==='reader'));
    if(readerDest){
      const docs=S.lib||[];
      const id=p.docId||(action&&action.docId)||'';
      const doc=id?docs.find(d=>d.id===id):null;
      if(doc&&typeof ACTIONS!=='undefined'&&ACTIONS.ropen)setTimeout(()=>ACTIONS.ropen({dataset:{id:doc.id}}),40);
    }
  };
  const applyFeedback=useful=>{
    const n=data();
    const p=n.pending||{};
    const kind=p.kind||'matrix';
    const ctx={
      kind,
      due:(S.cards||[]).filter(c=>(c.due||0)<=Date.now()).length,
      place:(S.briefing&&S.briefing.place)||'',
      hour:new Date().getHours()
    };
    const mult=useful?1.15:0.72;
    n.weights[kind]=Math.max(0.25,Math.min(2.4,weightOf(kind)*mult));
    n.log.push({at:Date.now(),useful:!!useful,ctx,weight:n.weights[kind]});
    if(n.log.length>80)n.log=n.log.slice(-80);
    n.pending=null;
    save();
    const reward=(useful?0.92:0.28)*Math.min(1.2,0.7+0.1*ctx.due);
    if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep(kind==='review'?'study':'plan',reward,undefined,{source:'notify-feedback',kind,useful:!!useful,ctx});
    const root=$('modalRoot');if(root)root.innerHTML='';
    render();
  };
  window.SFNotify={maybeSend,askFeedback,matrixPick};
  Object.assign(ACTIONS,{
    notifyallow:async()=>{
      if(typeof Notification==='undefined'){toast('Notifications are not available on this browser');return}
      const perm=await Notification.requestPermission();
      if(perm==='granted'){toast('Notifications on');maybeSend()}
      else toast('Notifications off');
      render();
    },
    notifyresume:()=>{
      const pending=Object.assign({},data().pending||{});
      applyFeedback(true);
      data().pending=pending;
      openPending();
      data().pending=null;
      save();
    },
    notifyyes:()=>applyFeedback(true),
    notifyno:()=>applyFeedback(false)
  });
  if(typeof navigator!=='undefined'&&navigator.serviceWorker){
    navigator.serviceWorker.addEventListener('message',e=>{
      if(e.data&&e.data.sfNotifyClick){data().pending=Object.assign({},e.data.sfNotifyClick,{asked:false});save();askFeedback()}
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
      if(S.notify&&S.notify.pending&&!S.notify.pending.asked)setTimeout(askFeedback,400);
    };
    window.renderBg=()=>window.render(true);
  }
  setTimeout(()=>{try{maybeSend();if(typeof render==='function')render(true)}catch(_){}},80);
  setTimeout(()=>{try{maybeSend()}catch(_){}},1200);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){try{maybeSend();askFeedback()}catch(_){}}});
})();
