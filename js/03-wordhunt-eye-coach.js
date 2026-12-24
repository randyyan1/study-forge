// ==================== WORD HUNT (1 PRESET + MATRIX PERTINENT WORDS + CACHED DICTS) ====================
const WBASE=('ACID,ATOM,AXIS,BASE,BOND,CARD,CELL,CHIN,CLOT,CODE,CORE,CURE,DATA,DOSE,DRUG,DUCT,EASE,ECHO,EDIT,EXAM,FACT,FLOW,FORM,GENE,GERM,GRID,GROW,HEAL,HEAT,HOST,IDEA,IONIC,ITEM,LACE,LENS,LIFE,LOBE,LUNG,MASS,MATH,MIND,MODE,MOLE,NERF,NERVE,NODE,NORM,NOTE,PACE,PAGE,PAIN,PART,PATH,PEAK,PLAN,POEM,PORE,POUR,PURE,QUIZ,RATE,READ,REAL,RELY,REST,RISK,ROLE,ROOT,RULE,SAFE,SCAN,SEED,SELF,SIGN,SOIN,SOUL,STEP,TERM,TEST,TEXT,TIME,TONE,TOOL,TRUE,TUBE,UNIT,VEIN,VENT,VERB,VIEW,VOLT,WAVE,WEAK,WIDE,WORD,WORK,ZERO,ZONE').split(',');
const WDICTS={en:'https://cdn.jsdelivr.net/gh/kamilmielnik/scrabble-dictionaries@master/english/sowpods.txt',fr:'https://cdn.jsdelivr.net/gh/kamilmielnik/scrabble-dictionaries@master/french/ods8.txt'};
// ---- Dictionary as ONE compact trie (typed arrays, first-child/next-sibling) ----
// 1) a tiny starter trie makes the game playable instantly  2) cached EN/FR lists are turned into the full trie in idle
// slices  3) in the background the lists are re-checked (at most every 14 days, skipped on data-saver) and the trie is
// rebuilt and swapped in for the NEXT board. Old code re-filtered ~670k words for every board; now a board is a pruned walk.
const DAY=864e5;
function Trie(cap){this.c=new Uint8Array(cap);this.f=new Int32Array(cap);this.s=new Int32Array(cap);this.e=new Uint8Array(cap);this.n=1}
Trie.prototype.add=function(w,bit){
  let k=0;
  for(let i=0;i<w.length;i++){
    const ch=w.charCodeAt(i);if(ch<65||ch>90)return;
    let x=this.f[k];while(x&&this.c[x]!==ch)x=this.s[x];
    if(!x){if(this.n>=this.c.length)this.grow();x=this.n++;this.c[x]=ch;this.s[x]=this.f[k];this.f[k]=x}
    k=x;
  }
  this.e[k]|=bit; // 1=EN 2=FR 4=starter
};
Trie.prototype.grow=function(){const m=this.c.length*2,g=(A,T)=>{const B=new T(m);B.set(A);return B};this.c=g(this.c,Uint8Array);this.f=g(this.f,Int32Array);this.s=g(this.s,Int32Array);this.e=g(this.e,Uint8Array)};
Trie.prototype.kid=function(k,ch){let x=this.f[k];while(x&&this.c[x]!==ch)x=this.s[x];return x};
const DICT={t:null,full:false,have:0,n:0,busy:false,done:false,msg:'Starter words ready · loading full dictionary…'};
function wStarter(){const T=new Trie(8192);WBASE.forEach(w=>T.add(w,4));DICT.t=T;return T}
const wMask=()=>{const m=S.mind.wlang||'both';return (m!='fr'?1:0)|(m!='en'?2:0)};
async function buildTrie(L,raw){ // raw[l]=true: normalise A-Z, 3-16 letters while inserting
  const T=new Trie(1<<20),out={};
  for(const [l,bit] of [['en',1],['fr',2]]){
    const a=L[l];if(!a)continue;const keep=raw&&raw[l]?[]:null;
    for(let i=0;i<a.length;){
      await new Promise(ok=>idle(()=>{
        const t0=performance.now();
        while(i<a.length&&performance.now()-t0<8){
          let w=a[i++];
          if(keep){w=normWord(w).toUpperCase();if(w.length<3||w.length>16)continue;keep.push(w)}
          T.add(w,bit);
        }
        ok();
      }));
    }
    if(keep)out[l]=keep;
  }
  WBASE.forEach(w=>T.add(w,4));
  return {T,out};
}
function dictMsg(meta){
  DICT.msg=DICT.full?`Full dictionary (${DICT.n.toLocaleString()} EN+FR words · cached offline${meta&&meta.ts?' · checked '+new Date(meta.ts).toLocaleDateString():''})`
    :navigator.onLine?'Starter dictionary · full list could not download, will retry next launch':'Starter dictionary (offline) · full list downloads once you are online';
  const e=$('wdm');if(e)e.textContent=DICT.msg;
}
function dictSwap(T,L,meta){
  DICT.t=T;DICT.full=true;DICT.have=(L.en?1:0)|(L.fr?2:0);DICT.n=(L.en?L.en.length:0)+(L.fr?L.fr.length:0);dictMsg(meta);
  if(wh&&!wh.over){wh.all=wSolve(wh.g,wh.planted);wh.allSet=new Set(wh.all)}
}
async function ensureDicts(boot){
  if(DICT.busy||DICT.done)return;
  DICT.busy=true;
  try{
    let meta=(await tget('__dict_meta'))||{};
    const stale=!meta.ts||Date.now()-meta.ts>14*DAY;
    if(boot&&(!meta.ts||!stale))return; // boot check: only for returning players with an old cache
    const load=async raw=>{const L={};for(const l of ['en','fr']){if(raw&&raw[l])L[l]=raw[l];else{const c=await tget('__dict_'+l);if(c&&c.length>10000)L[l]=c.split('\n')}}return L};
    if(!DICT.full){const L=await load();if(L.en||L.fr)dictSwap((await buildTrie(L)).T,L,meta)}
    const saver=navigator.connection&&navigator.connection.saveData;
    if(navigator.onLine&&!saver&&(stale||!DICT.full)){
      const raw={},sig=Object.assign({},meta.sig);
      for(const l of ['en','fr']){
        try{
          const r=await fetch(WDICTS[l],{cache:'no-cache'}); // browser revalidates (ETag); unchanged = no re-download
          if(!r.ok)continue;
          const t=await r.text(),s=t.length+'|'+t.slice(0,48)+t.slice(-48);
          if(s!==sig[l]||!(DICT.have&(l=='en'?1:2))){raw[l]=t.split(/\r?\n/);sig[l]=s}
        }catch(e){}
      }
      if(raw.en||raw.fr){
        const L=await load(raw),{T,out}=await buildTrie(L,{en:!!raw.en,fr:!!raw.fr});
        for(const l in out){L[l]=out[l];await tput('__dict_'+l,out[l].join('\n'))}
        meta={ts:Date.now(),sig};await tput('__dict_meta',meta);dictSwap(T,L,meta);
      }else if(DICT.full){meta={ts:Date.now(),sig};await tput('__dict_meta',meta);dictMsg(meta)}
    }
    if(!DICT.full)dictMsg();
    DICT.done=DICT.full||navigator.onLine;
  }catch(e){}finally{DICT.busy=false}
}
function wAdj(a,b){const r1=a>>2,c1=a&3,r2=b>>2,c2=b&3;return a!=b&&Math.abs(r1-r2)<=1&&Math.abs(c1-c2)<=1}
function plantWord(grid,word){
  const w=word.toUpperCase(),starts=shuf([...Array(16).keys()]);
  for(const st of starts){
    const used=new Uint8Array(16),path=[];
    function bt(pos,idx){
      if(grid[pos]&&grid[pos]!==w[idx])return false;
      used[pos]=1;path.push(pos);
      if(idx===w.length-1)return true;
      const r=pos>>2,c=pos&3,nbrs=[];
      for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
        if(!dr&&!dc)continue;
        const nr=r+dr,nc=c+dc;
        if(nr>=0&&nr<4&&nc>=0&&nc<4){const ni=(nr<<2)|nc;if(!used[ni])nbrs.push(ni)}
      }
      shuf(nbrs);
      for(const ni of nbrs)if(bt(ni,idx+1))return true;
      used[pos]=0;path.pop();return false;
    }
    if(bt(st,0)){path.forEach((p,k)=>grid[p]=w[k]);return true}
  }
  return false;
}
function wSolve(g,extra=[]){
  const T=DICT.t||wStarter(),mask=DICT.full?(wMask()&DICT.have||4):4,cc=g.map(ch=>ch.charCodeAt(0)),found=new Set(),vis=new Uint8Array(16);
  const dfs=(i,k,s)=>{
    const x=T.kid(k,cc[i]);if(!x)return;
    const ns=s+g[i];if(ns.length>2&&(T.e[x]&mask))found.add(ns);
    vis[i]=1;const r=i>>2,c=i&3;
    for(let dr=-1;dr<=1;dr++){const nr=r+dr;if(nr<0||nr>3)continue;for(let dc=-1;dc<=1;dc++){const nc=c+dc;if(nc<0||nc>3||(!dr&&!dc))continue;const ni=nr<<2|nc;if(!vis[ni])dfs(ni,x,ns)}}
    vis[i]=0;
  };
  for(let i=0;i<16;i++)dfs(i,0,'');
  extra.forEach(w=>found.add(w)); // planted study words always count
  return [...found].sort((a,b)=>b.length-a.length||a.localeCompare(b));
}
const WDICE=['AAEEGN','ABBJOO','ACHOPS','AFFKPS','AOOTTW','CIMOTU','DEILRX','DELRVY','DISTTY','EEGHNW','EEINSU','EHRTVW','EIOSST','ELRTTY','HIMNQU','HLNNRZ'];
const wPts=(w,isTw)=>((w.length<=3?100:w.length==4?400:w.length==5?800:1400+(w.length-6)*400)+(isTw?350:0));
function wordStart(){
  const pool=sortedWords();
  const matrixPool=(window.SFBrain&&SFBrain.pertinentWords)?SFBrain.pertinentWords(14):[];
  const merged=pool.map(x=>normWord(x.word).toUpperCase()).concat(matrixPool.map(x=>x.norm));
  const twPool=shuf([...new Set(merged.filter(x=>x.length>=3&&x.length<=12))]);
  let g=[],all=[],planted=[];
  for(let k=0;k<5;k++){
    g=Array(16).fill('');planted=[];
    const maxPlant=Math.max(2,Math.min(5,Math.round((S.brain&&S.brain.policy&&S.brain.policy.wordHuntPlant)||3)));
    for(const tw of twPool){if(planted.length>=maxPlant)break;if(plantWord(g,tw))planted.push(tw)}
    const dice=shuf(WDICE.slice());
    for(let i=0;i<16;i++)if(!g[i])g[i]=dice[i][Math.random()*6|0];
    all=wSolve(g,planted);if(all.length>=16)break;
  }
  wStreak=0;wFloat={text:'Swipe letters',cls:''};
  wh={g,all,allSet:new Set(all),planted,twSet:new Set(twPool),got:[],path:[],end:Date.now()+180e3,over:false};
  _whTileCenters=null;_whLastTimerTxt='';
  if(wti){clearInterval(wti);wti=null}
  if(whTimerRaf){cancelAnimationFrame(whTimerRaf);whTimerRaf=null}
  const tickWh=()=>{
    if(!wh||wh.over){whTimerRaf=null;return}
    const r=Math.max(0,wh.end-Date.now());
    const txt=Math.floor(r/6e4)+':'+String(Math.floor(r/1e3)%60).padStart(2,'0');
    if(txt!==_whLastTimerTxt){_whLastTimerTxt=txt;const e=$('wtc');if(e)e.textContent=txt}
    if(!r){whTimerRaf=null;wordEnd();return}
    whTimerRaf=requestAnimationFrame(tickWh);
  };
  whTimerRaf=requestAnimationFrame(tickWh);
  render();
}
let whTimerRaf=null, _whLastTimerTxt='', _whTileCenters=null, _whWrapSig='', _whRibbonRaf=null;
window.addEventListener('resize',()=>{_whTileCenters=null;_whWrapSig=''},{passive:true});
function wordEnd(){
  if(!wh||wh.over)return;
  if(typeof flushWordHuntCommit==='function')flushWordHuntCommit();
  if(wh.over)return;
  wh.over=true;wh.path=[];if(wti){clearInterval(wti);wti=null}if(whTimerRaf){cancelAnimationFrame(whTimerRaf);whTimerRaf=null}
  const pts=wh.got.reduce((a,w)=>a+wPts(w,wh.twSet.has(w)),0);
  wh.planted.forEach(pw=>{if(!wh.got.includes(pw))updateWordMetric(pw,'w',25)});
  if(pts>(S.mind.ws||0)||(pts===(S.mind.ws||0)&&wh.got.length>(S.mind.wb||0))){S.mind.wb=wh.got.length;S.mind.ws=pts}
  save();render();
}
function getWhTileCenters(wrap){
  const wr=wrap.getBoundingClientRect();
  const sig=`${Math.round(wr.width)}x${Math.round(wr.height)}:${Math.round(wr.left)}x${Math.round(wr.top)}`;
  if(_whTileCenters&&_whWrapSig===sig)return _whTileCenters;
  const map=new Array(16);
  wrap.querySelectorAll('.wt[data-wi]').forEach(el=>{
    const idx=+el.dataset.wi;
    const r=el.getBoundingClientRect();
    map[idx]=`${(r.left-wr.left+r.width/2).toFixed(1)},${(r.top-wr.top+r.height/2).toFixed(1)}`;
  });
  _whTileCenters=map;_whWrapSig=sig;
  return map;
}
function drawSwipeRibbon(){
  if(_whRibbonRaf)return;
  _whRibbonRaf=requestAnimationFrame(()=>{
    _whRibbonRaf=null;
    const svg=$('whSvg'),wrap=$('whWrap');if(!svg||!wrap||!wh)return;
    const centers=getWhTileCenters(wrap);
    const pts=wh.path.map(i=>centers[i]).filter(Boolean);
    svg.innerHTML=pts.length>1?`<polyline points="${pts.join(' ')}" fill="none" stroke="var(--ac)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" opacity="0.58"/>`:'';
  });
}
function wSync(){
  if(!wh)return;
  document.querySelectorAll('.wt').forEach(el=>el.classList.toggle('on',wh.path.includes(+el.dataset.wi)));
  const p=$('whPill');if(p){p.textContent=wh.path.map(i=>wh.g[i]).join('')||'Swipe letters';p.className='wh-word-pill'}
  drawSwipeRibbon();
}
function wordCommit(){
  if(!wh||wh.over||!wh.path.length)return;
  const w=wh.path.map(i=>wh.g[i]).join('');wh.path=[];
  if(w.length<3){wFloat={text:'3+ letters',cls:'bad'};wStreak=0;render();return}
  if(wh.got.includes(w)){wFloat={text:w+' (already found)',cls:'dup'};render();return}
  if(wh.allSet.has(w)){
    const isTw=wh.twSet.has(w);
    wh.got.push(w);wStreak++;wBestStreak=Math.max(wBestStreak,wStreak);
    if(isTw)updateWordMetric(w,'w',95);
    wFloat={text:`+${wPts(w,isTw)} · ${w}${isTw?' ★':''}`,cls:isTw?'tw':'ok'};
  }else{wStreak=0;wFloat={text:w+' ✕',cls:'bad'}}
  render();
}


// ==================== EYE TRAINING (3D PERSPECTIVE VISION WORKOUT + UNITY BRIDGE) ====================
function stopEye(){eyeRunning=false;if(eyeRaf){cancelAnimationFrame(eyeRaf);eyeRaf=null}}
let _eyeSweepPool=[], _eyeBgGradKey='', _eyeBgGrad=null;
function startEye(){
  stopEye();eyeRunning=true;eyeElapsed=0;eyeLast=performance.now();
  eyeFlashes=0;eyeHits=0;eyeCombo=0;eyeTrail=[];eyeFlashUntil=0;eyeNextFlash=eyeLast+1900;eyeNextJump=eyeLast;eyeSweepIdx=0;
  eyeTgt={x:.5,y:.5,z:.5};
  _eyeSweepPool=sortedWords();eyeSweepWord=_eyeSweepPool.length?_eyeSweepPool[0].word:'FOCUS';
  _eyeBgGradKey='';_eyeBgGrad=null;
  render();requestAnimationFrame(eyeLoop);
}
function eyeLoop(now){
  if(!eyeRunning)return;
  const c=$('eyeCanvas');if(!c){stopEye();return}
  const dt=Math.min(0.05,(now-eyeLast)/1000);eyeLast=now;eyeElapsed+=dt;
  if(eyeElapsed>=eyeDur){
    stopEye();S.mind.eyeBest.sessions=(S.mind.eyeBest.sessions||0)+1;
    const sessionAcc=eyeFlashes>0?Math.round(eyeHits/eyeFlashes*100):null;
    if(sessionAcc!=null)S.mind.eyeBest.acc=Math.max(S.mind.eyeBest.acc||0,sessionAcc);
    save();
    if(window.SFBus)SFBus.emit('eye:completed',{acc:sessionAcc,mode:eyeMode,sec:Math.round(eyeElapsed),hits:eyeHits,flashes:eyeFlashes});
    const diff=(sessionAcc!=null&&window.SFBrain&&SFBrain.decideEyeDifficulty)?SFBrain.decideEyeDifficulty({acc:sessionAcc}):null;
    render();
    if(diff&&diff.confirm&&window.ACTIONS&&ACTIONS.clarifyopen)ACTIONS.clarifyopen();
    else if(diff&&diff.applied&&typeof toast==='function')toast('Eye training difficulty increased slightly');
    return;
  }
  const rect=c.getBoundingClientRect(),dpr=window.devicePixelRatio||1,W=Math.max(260,Math.floor(rect.width)),H=360;
  if(c.width!==W*dpr||c.height!==H*dpr){c.width=W*dpr;c.height=H*dpr}
  const ctx=c.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);

  // 3D Perspective Tunnel Backdrop (cached gradient per canvas size)
  const cx=W/2, cy=H/2;
  const gKey=`${W}x${H}`;
  if(_eyeBgGradKey!==gKey||!_eyeBgGrad){
    _eyeBgGrad=ctx.createRadialGradient(cx,cy,10,cx,cy,Math.max(W,H)*0.75);
    _eyeBgGrad.addColorStop(0,'#13222b');_eyeBgGrad.addColorStop(0.6,'#0b1117');_eyeBgGrad.addColorStop(1,'#05080b');
    _eyeBgGradKey=gKey;
  }
  ctx.fillStyle=_eyeBgGrad;ctx.fillRect(0,0,W,H);

  const flow=(eyeElapsed*eyeSpeed*0.55)%1;
  ctx.strokeStyle='rgba(94,196,166,0.16)';
  ctx.lineWidth=1;
  for(let k=0;k<8;k++){
    const f=((k/8)+flow)%1;
    const sc=0.14+Math.pow(f,1.7)*0.92;
    const rw=W*sc, rh=H*sc;
    ctx.globalAlpha=0.15+0.45*f;
    ctx.strokeRect(cx-rw/2,cy-rh/2,rw,rh);
  }
  ctx.globalAlpha=0.22;
  [[0,0],[W,0],[W,H],[0,H]].forEach(([vx,vy])=>{
    ctx.beginPath();ctx.moveTo(cx+(vx-cx)*0.12,cy+(vy-cy)*0.12);ctx.lineTo(vx,vy);ctx.stroke();
  });
  ctx.globalAlpha=1;

  const t=eyeElapsed*eyeSpeed,pad=40;
  if(eyeMode=='pursuit'){eyeTgt.x=.5+.39*Math.sin(t*1.2);eyeTgt.y=.5+.34*Math.sin(t*2.4);eyeTgt.z=.5+.35*Math.cos(t*0.9)}
  else if(eyeMode=='vergence'){
    eyeTgt.x=.5+.24*Math.sin(t*0.8);eyeTgt.y=.5+.18*Math.cos(t*1.1);
    eyeTgt.z=.5+.46*Math.sin(t*1.45);
    if(now>=eyeNextFlash){eyeFlashes++;eyeFlashHit=false;eyeFlashUntil=now+1050;eyeNextFlash=now+1700+Math.random()*1200}
  }
  else if(eyeMode=='saccade'){if(now>=eyeNextJump){eyeNextJump=now+1100/eyeSpeed;const z=[[.15,.2],[.85,.2],[.15,.8],[.85,.8],[.5,.18],[.5,.82]];const p=z[Math.random()*z.length|0];eyeTgt.x=p[0];eyeTgt.y=p[1];eyeTgt.z=0.35+Math.random()*0.55}}
  else if(eyeMode=='peripheral'){
    eyeTgt.x=.5+.35*Math.cos(t*1.1);eyeTgt.y=.5+.33*Math.sin(t*1.55);eyeTgt.z=.65;
    if(now>=eyeNextFlash){eyeFlashes++;eyeFlashHit=false;eyeFlashUntil=now+950;eyeNextFlash=now+1800+Math.random()*1500}
  }else if(eyeMode=='sweep'){
    const ld=2.4/eyeSpeed,ln=Math.floor(eyeElapsed/ld),fr=(eyeElapsed%ld)/ld;
    eyeTgt.x=.1+.8*fr;eyeTgt.y=.24+(ln%4)*.18;eyeTgt.z=.7;
    if(ln!==eyeSweepIdx){eyeSweepIdx=ln;eyeSweepWord=_eyeSweepPool.length?_eyeSweepPool[ln%_eyeSweepPool.length].word:['FOCUS','STEADY','BREATHE','CLARITY'][ln%4]}
    ctx.fillStyle='#f6f5f0';ctx.font='700 24px "Lexend",sans-serif';ctx.textAlign='center';ctx.fillText(eyeSweepWord,W/2,34);
  }
  const bx=pad+eyeTgt.x*(W-2*pad),by=pad+eyeTgt.y*(H-2*pad);
  const depthScale=0.65+(eyeTgt.z??0.6)*0.78;
  const r=Math.max(10,eyeSize*depthScale);
  eyeTrail.push({x:bx,y:by,r});
  if(eyeTrail.length>10)eyeTrail.shift();
  eyeTrail.forEach((pt,idx)=>{
    ctx.beginPath();ctx.arc(pt.x,pt.y,pt.r*(0.35+0.5*(idx/eyeTrail.length)),0,Math.PI*2);
    ctx.fillStyle=`rgba(94,196,166,${(idx/eyeTrail.length)*0.22})`;ctx.fill();
  });

  const flash=(eyeMode=='peripheral'||eyeMode=='vergence')&&now<=eyeFlashUntil&&!eyeFlashHit;
  const spGrad=ctx.createRadialGradient(bx-r*0.32,by-r*0.32,r*0.12,bx,by,r);
  if(flash){
    spGrad.addColorStop(0,'#fef3c7');spGrad.addColorStop(0.45,'#f59e0b');spGrad.addColorStop(1,'#92400e');
  }else{
    spGrad.addColorStop(0,'#d1fae5');spGrad.addColorStop(0.45,'#34d399');spGrad.addColorStop(1,'#065f46');
  }
  ctx.beginPath();ctx.arc(bx,by,r,0,Math.PI*2);ctx.fillStyle=spGrad;ctx.fill();
  ctx.lineWidth=2.5;ctx.strokeStyle=flash?'#fde68a':'rgba(255,255,255,0.85)';ctx.stroke();
  if(flash){
    ctx.beginPath();ctx.arc(bx,by,r+7,0,Math.PI*2);ctx.strokeStyle='rgba(245,158,11,0.55)';ctx.lineWidth=2;ctx.stroke();
  }
  const hud=$('eyeHud');if(hud)hud.textContent=`${Math.max(0,Math.ceil(eyeDur-eyeElapsed))}s${(eyeMode=='peripheral'||eyeMode=='vergence')?` · Hits ${eyeHits}/${eyeFlashes} · Combo ${eyeCombo}`:''}`;
  eyeRaf=requestAnimationFrame(eyeLoop);
}
window.addEventListener('message',e=>{
  if(e.data&&e.data.type==='STUDYFORGE_EYE_SCORE'){
    S.mind.eyeBest.sessions=(S.mind.eyeBest.sessions||0)+1;
    const unityAcc=Number(e.data.acc);
    const sessionAcc=Number.isFinite(unityAcc)?unityAcc:null;
    if(sessionAcc!=null)S.mind.eyeBest.acc=Math.max(S.mind.eyeBest.acc||0,Math.round(sessionAcc));
    save();
    if(window.SFBus)SFBus.emit('eye:completed',{acc:sessionAcc,mode:'unity',sec:+e.data.sec||0});
    const diff=(sessionAcc!=null&&window.SFBrain&&SFBrain.decideEyeDifficulty)?SFBrain.decideEyeDifficulty({acc:sessionAcc}):null;
    if(sec=='mind'&&sub=='eye')render();
    if(diff&&diff.confirm&&window.ACTIONS&&ACTIONS.clarifyopen)ACTIONS.clarifyopen();
  }
});


// ==================== SPEAK & READ COACH ====================
const EVERYDAY={en:['auscultation','dyspnea','hemorrhage','rhythm','necessary','thrombus','pericardium','catheter'],fr:['auscultation','dyspnée','rythme','chaleur','santé','pouls','fièvre','médecin']};
const BUILTIN_PASS=[
  {title:'Nursing — Vital Signs (EN)',lang:'en',text:'Accurate vital signs give clinicians an early picture of patient stability. Before measuring blood pressure, allow the patient to rest quietly for five minutes with both feet flat on the floor. Observe respiratory rhythm and depth without drawing attention, then document every reading clearly.'},
  {title:'Soins infirmiers — Signes vitaux (FR)',lang:'fr',text:'La prise des signes vitaux permet d’évaluer rapidement l’état général du patient. Avant de mesurer la tension artérielle, invitez la personne à se reposer calmement pendant quelques minutes. Observez la fréquence respiratoire avec attention et notez chaque mesure avec précision.'}
];
function pickSpellWord(){
  const dueW=sortedWords().filter(w=>w.lvl<=2);
  const list=dueW.length?dueW:sortedWords();
  if(list.length){const w=list[Math.random()*Math.min(6,list.length)|0];spCur={word:w.word,lang:w.lang||spLang,src:w.src}}
  else{const arr=EVERYDAY[spLang]||EVERYDAY.en;spCur={word:arr[Math.random()*arr.length|0],lang:spLang,src:'Starter'}}
  spStep='say';spRes='';
}
function gradeReading(spoken,secTaken){
  const exp=rcText.trim().split(/\s+/).filter(Boolean),spkA=String(spoken||'').trim().split(/\s+/).filter(Boolean);
  const E=exp.map(normWord),H=spkA.map(normWord),m=E.length,n=H.length;
  const dp=Array.from({length:m+1},()=>new Int32Array(n+1));
  for(let i=0;i<=m;i++)dp[i][0]=i;for(let j=0;j<=n;j++)dp[0][j]=j;
  for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)dp[i][j]=Math.min(dp[i-1][j]+1,dp[i][j-1]+1,dp[i-1][j-1]+(E[i-1]==H[j-1]?0:1));
  const aligned=[],missed=[];let i=m,j=n,ok=0,subC=0,omi=0,ins=0;
  while(i>0||j>0){
    if(i>0&&j>0&&dp[i][j]==dp[i-1][j-1]+(E[i-1]==H[j-1]?0:1)){
      if(E[i-1]==H[j-1]){aligned.push({t:'ok',w:exp[i-1]});ok++}
      else{aligned.push({t:'sub',w:exp[i-1],heard:spkA[j-1]});subC++;missed.push(exp[i-1])}
      i--;j--;
    }else if(i>0&&dp[i][j]==dp[i-1][j]+1){aligned.push({t:'omi',w:exp[i-1]});omi++;missed.push(exp[i-1]);i--}
    else{aligned.push({t:'ins',w:spkA[j-1]});ins++;j--}
  }
  aligned.reverse();
  const mins=Math.max(secTaken/60,1/60),acc=m?Math.round(ok/m*100):0,wpm=Math.round(n/mins),cwpm=Math.round(ok/mins);
  const uniq=[...new Set(missed.map(w=>w.replace(/^[^a-zA-ZÀ-ÿ]+|[^a-zA-ZÀ-ÿ'-]+$/g,'')).filter(w=>w.length>=3))];
  uniq.forEach(w=>addWord(w,rcLang,'Coach'));
  rcReport={acc,wpm,cwpm,ok,sub:subC,omi,ins,aligned,missed:uniq};
  S.mind.readScores.push({d:today(),acc,wpm,cwpm});save();
  if(window.SFBus)SFBus.emit('coach:graded',{acc,wpm,cwpm});
  render();
}
