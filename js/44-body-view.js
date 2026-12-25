// ==================== THE BODY ON SCREEN: SEARCH A CONDITION, PLAY ITS STEPS, PEEL, SLICE AND PULL APART ====================
// One stage is kept alive while the app redraws around it, so the body never reloads in the middle of studying.
(function(){
'use strict';
const h=s=>typeof esc==='function'?esc(s):String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const B=()=>window.SFBody,M=()=>window.SFMech;
const LAYERS=[['skin','Skin'],['muscle','Muscles'],['bone','Bones'],['vessel','Vessels'],['nerve','Nerves and brain'],['organs','Organs'],['resp','Lungs'],['heart','Heart'],['lymph','Lymph']];
const KIND={bone:'Bone',cartilage:'Cartilage',mucosa:'Soft tissue',tooth:'Tooth',brain:'Part of the brain',cord:'Nervous system',csf:'Fluid space of the brain',dura:'Lining of the brain',nerve:'Nerve',white:'White matter of the brain',muscle:'Muscle',tendon:'Tendon or ligament',cornea:'Part of the eye',gland:'Gland',iris:'Part of the eye',lens:'Part of the eye',sclera:'Part of the eye',artery:'Artery',vein:'Vein',bile:'Bile ducts',bladder:'Urinary system',bowel:'Small bowel',colon:'Large bowel',kidney:'Urinary system',liver:'Liver',lymph:'Lymphatic system',mesentery:'Bowel support',pancreas:'Pancreas',repro:'Reproductive system',spleen:'Lymphatic system',stomach:'Upper digestive tract',myocard:'Heart muscle',valve:'Heart valve',airway:'Airway',lung:'Lung',hair:'Hair',lip:'Skin',skin:'Skin'};
const CREDIT='Body: BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International. Female organs: HuBMAP Human Reference Atlas, CC BY 4.0. Light: Poly Haven, CC0. Changed for this app.';
let root=null,el={},raf=0,timer=0,gen=0;
const fresh=()=>({fs:false,mech:null,step:0,play:false,tool:'',cut:null,half:false,pull:false,female:false,picked:null,sys:'',busy:'',err:'',open:true,hits:[],cur:-1,home:true});
let st=fresh();

// ---------- frame ----------
function build(){
  root=document.createElement('div');root.className='sfb';root.id='sfBodyRoot';
  root.innerHTML=`<div class="sfb-stage" id="sfbStage">
    <div class="sfb-canvas" id="sfbCanvas"></div>
    <svg class="sfb-lines" id="sfbLines" aria-hidden="true"></svg><div class="sfb-labels" id="sfbLabels"></div>
    <div class="sfb-fade" id="sfbFade"></div>
    <div class="sfb-top"><div class="sfb-find" role="search"><input id="sfbQ" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="sfbHits" aria-label="Find a condition" placeholder="Type a condition, such as heart attack"><div class="sfb-hits" id="sfbHits" role="listbox" hidden></div></div>
      <button class="b sm sfb-fsbtn" data-b="fs"></button></div>
    <div class="sfb-tools" id="sfbTools"></div>
    <div class="sfb-pop" id="sfbPop" hidden></div>
    <div class="sfb-pick" id="sfbPick" hidden></div>
    <div class="sfb-ecg" id="sfbEcg" hidden><canvas width="520" height="120"></canvas><span></span></div>
  </div><aside class="sfb-side" id="sfbSide" aria-label="Mechanism"></aside>`;
  ['Stage','Canvas','Lines','Labels','Fade','Q','Hits','Tools','Pop','Pick','Ecg','Side'].forEach(k=>el[k]=root.querySelector('#sfb'+k));
  root.addEventListener('click',click);root.addEventListener('input',input);root.addEventListener('keydown',keys);
  el.Q.addEventListener('focus',()=>{if(!st.fs)go(true);else suggest()});
  el.Stage.addEventListener('pointerdown',e=>{if(!el.Hits.hidden&&!e.target.closest('.sfb-find'))closeHits()});
}
function mount(host,fs){
  if(!host)return;if(!root)build();
  if(root.parentNode!==host){host.textContent='';host.appendChild(root)}
  if(fs!=null&&fs!==st.fs){st.fs=fs;if(!fs){st.tool='';stopPlay();closeHits()}}
  root.classList.toggle('fs',st.fs);root.querySelector('.sfb-fsbtn').textContent=st.fs?'Done':'Full screen';
  start();draw();
  if(B().V)B().V.living=st.fs;
}
function start(){
  const V=B().V;if(V.on)return;const g=++gen;
  const why=!window.WebGL2RenderingContext?'This browser cannot show the 3D body.':'';if(why){fail(why);return}
  const need=window.THREE&&THREE.OrbitControls?Promise.resolve():loadThree();
  el.Canvas.innerHTML='<div class="sfb-load" role="status">Preparing the body…</div>';
  Promise.all([need,M().load().catch(()=>null)]).then(()=>{if(g!==gen||!root)return;draw();return B().mount(el.Canvas,{onReady(){if(g!==gen)return;V.onPick=pick;V.living=st.fs;const m=st.mech;if(m)show(true);else if(st.after){const f=st.after;st.after=null;f()}}})}).catch(e=>{if(g!==gen)return;if(window.sfLogBgError)sfLogBgError('3d-body',e);fail(navigator.onLine===false?'The body needs to load once online before it can open offline.':'The 3D body could not start here. The written steps still work.')});
  if(!raf)raf=requestAnimationFrame(tick);
}
function fail(t){el.Canvas.innerHTML=`<div class="sfb-load">${h(t)}</div>`;st.err=t;M().load().then(draw).catch(()=>{})}
function unmount(){gen++;stopPlay();if(raf){cancelAnimationFrame(raf);raf=0}if(B()&&B().V.on){M().stop();B().unmount()}if(root){root.remove();root=null;el={}}const keep=st.mech,i=st.step;st=fresh();st.mech=keep;st.step=i}
function go(fs){if(typeof anatFs!=='undefined')anatFs=fs;const host=root&&root.parentNode;if(typeof render==='function')render();else if(host)mount(host,fs);if(fs)setTimeout(()=>{if(el.Q&&document.activeElement!==el.Q&&!st.mech)el.Q.focus({preventScroll:true})},60)}

// ---------- search ----------
function suggest(){
  const q=el.Q.value.trim();if(!M().all.length){M().load().then(suggest).catch(()=>{});return}
  st.hits=q?M().search(q,st.fs?14:8):[];st.cur=st.hits.length?0:-1;const H=el.Hits;
  if(!q){closeHits();return}
  H.innerHTML=st.hits.length?st.hits.map((x,i)=>`<button class="sfb-hit${i===st.cur?' on':''}" role="option" id="sfbH${i}" aria-selected="${i===st.cur}" data-b="hit" data-i="${i}"><b>${h(x.name)}</b><span>${x.full?h(M().SYS[x.sys]||'')+(x.also?' · '+h(x.also):''):'Source only'}</span></button>`).join(''):`<div class="sfb-none">No known condition matches “${h(q)}”. Check the spelling, or type the organ it affects.</div>`;
  H.hidden=false;el.Q.setAttribute('aria-expanded','true');mark();
}
function mark(){[...el.Hits.querySelectorAll('.sfb-hit')].forEach((b,i)=>{const on=i===st.cur;b.classList.toggle('on',on);b.setAttribute('aria-selected',on);if(on&&b.scrollIntoView)b.scrollIntoView({block:'nearest'})});if(st.cur>=0)el.Q.setAttribute('aria-activedescendant','sfbH'+st.cur);else el.Q.removeAttribute('aria-activedescendant')}
function closeHits(){if(!el.Hits)return;el.Hits.hidden=true;el.Q.setAttribute('aria-expanded','false')}
function choose(x){closeHits();el.Q.value='';el.Q.blur();if(x.full)open(x.m||M().get(x.id));else openRef(x.ref)}

// ---------- a mechanism ----------
function open(m,i){
  if(!m)return;stopPlay();Object.assign(st,{mech:m,step:i||0,busy:'',err:'',picked:null,tool:'',cut:null,half:false,pull:false,home:false,open:true,ref:null});
  if(B().V.on)B().V.pullMode=false;if(!st.fs){go(true);}
  recent(m);show(false);draw();if(el.Side)el.Side.scrollTop=0;
}
function recent(m){if(typeof S==='undefined'||!S)return;const r=[m.id,...((S.bodyRecent||[]).filter(x=>x!==m.id))].slice(0,8);S.bodyRecent=r;
  // what gets looked up here is study too: it feeds the topic list and the next-step suggestions
  S.bodySeen=[...(S.bodySeen||[]).filter(x=>x&&x.t!==m.name),{t:m.name,ts:Date.now()}].slice(-40);if(window.SFBus)SFBus.emit('mechanism:opened',{name:m.name,sys:m.sys});if(typeof save==='function')save()}
async function openRef(ref){
  if(!ref)return;stopPlay();const tok=st.tok=(st.tok||0)+1;Object.assign(st,{mech:null,ref,home:false,busy:'',err:'',picked:null,tool:'',open:true});if(!st.fs)go(true);
  let m=null;try{m=typeof tget==='function'?await tget('mech_'+ref.code):null}catch(_){}
  if(tok!==st.tok)return;if(m&&m.steps&&m.steps.length>1){m.steps.forEach(s=>{delete s.c});open(m);return}
  if(typeof hasAI==='function'&&hasAI()){write(ref);return}
  st.err='NO_AI';draw();
}
async function write(ref){
  const tok=st.tok=(st.tok||0)+1;st.busy='Writing the mechanism of '+ref.t+'…';st.err='';draw();
  try{const m=await M().make(ref);if(tok!==st.tok)return;if(typeof tset==='function'){const keep=JSON.parse(JSON.stringify(m));keep.steps.forEach(s=>delete s.c);tset('mech_'+ref.code,keep)}open(m)}
  catch(e){if(tok!==st.tok)return;st.busy='';st.err=/NO_AI|NO_KEY/.test(e&&e.message)?'NO_AI':/OFFLINE/.test(e&&e.message)?'OFFLINE':'FAILED';draw()}
}
function leave(){stopPlay();st.tok=(st.tok||0)+1;Object.assign(st,{mech:null,ref:null,busy:'',err:'',step:0,home:true,picked:null});if(B().ready){M().stop();B().resetView();B().setPeel(0);B().home()}draw()}
const reduce=()=>window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
let lastKind='';
function show(now){
  const m=st.mech,V=B().V;if(!m||!B().ready)return;B().V.living=st.fs;const s=m.steps[st.step],o=s?(s.c||(s.c=M().compile(s.v))):null,kind=o&&o.scene?o.scene+(o.arg.kind||''):'body',swap=kind!==lastKind&&(kind!=='body'||lastKind!=='body'),g=++V.stepTok||(V.stepTok=1);
  const run=()=>{if(g!==V.stepTok||!B().ready||st.mech!==m)return;st.at=M().step(m,st.step,now);lastKind=kind;place()};
  if(now||!swap||reduce()){run();return}
  // dive: lean in toward the place, then come out inside the tissue
  if(kind!=='body'&&!V.micro){const p=M().state.labels[0];if(p&&V.cam){const c=V.cam.position,d=Math.hypot(c.x-p.p[0],c.y-p.p[1],c.z-p.p[2]);B().flyTo(p.p,Math.max(.1,d*.35),null,.55)}}
  el.Fade.classList.add('on');setTimeout(()=>{run();requestAnimationFrame(()=>requestAnimationFrame(()=>el.Fade&&el.Fade.classList.remove('on')))},kind!=='body'&&!V.micro?420:240);
}
function to(i){const m=st.mech;if(!m)return;const n=M().count(m);st.step=Math.max(0,Math.min(n-1,i));show(false);draw();if(st.play)arm()}
function stopPlay(){st.play=false;clearTimeout(timer)}
function arm(){clearTimeout(timer);const m=st.mech;if(!m)return;const s=m.steps[st.step],len=s?(s.t+s.x).length:m.signs.reduce((a,x)=>a+x.t.length,0);timer=setTimeout(()=>{if(!st.play||!st.mech)return;if(st.step>=M().count(m)-1){stopPlay();draw();return}to(st.step+1)},3200+len*52)}

// ---------- the panel beside the body ----------
const lvl=m=>{const got=new Set(m.steps.map(s=>(s.c||(s.c=M().compile(s.v))).level));if(m.signs.length)got.add('body');return ['body','organ','tissue','cell'].filter(x=>got.has(x))};
const levelAt=(m,i)=>i>=m.steps.length?'body':(m.steps[i].c||(m.steps[i].c=M().compile(m.steps[i].v))).level;
function side(){
  if(st.busy)return `<div class="sfb-head"><h2>${h(st.ref?st.ref.t:'')}</h2><button class="b sm" data-b="leave">Close</button></div><div class="sfb-wait"><i></i>${h(st.busy)}</div>`;
  if(st.mech)return mechHtml(st.mech);
  if(st.ref)return refHtml(st.ref);
  return exploreHtml();
}
function srcLine(m){const u=M().srcUrl(m.src.code),site=/^NBK/.test(m.src.code)?'StatPearls':'MedlinePlus';return `<div class="sfb-src">Source: ${u?`<a href="${h(u)}" target="_blank" rel="noopener noreferrer">${h(m.src.t)}, ${site}</a>`:h(m.src.t)}</div>`}
function mechHtml(m){
  const n=M().count(m),i=st.step,lv=levelAt(m,i),sign=i>=m.steps.length;
  const row=(k,t,body)=>`<li class="${k===i?'on':k<i?'past':''}"><button data-b="step" data-i="${k}"${k===i?' aria-current="step"':''}><i>${k+1}</i><b>${h(t)}</b></button>${k===i?`<div class="sfb-txt" aria-live="polite">${body}</div>`:''}</li>`;
  return `<div class="sfb-head"><div><h2>${h(m.name)}</h2><div class="m">${h(M().SYS[m.sys]||'')}</div></div><button class="b sm" data-b="leave">Close</button></div>
  ${m.ai?`<div class="notice warn sfb-note">Written by your AI, not checked by a person. Compare it with the source below before you study from it.</div>`:''}
  <div class="sfb-lv" aria-label="Level shown">${lvl(m).map(x=>`<button data-b="level" data-v="${x}" class="${x===lv?'on':''}">${M().LEVEL[x]}</button>`).join('')}</div>
  <div class="sfb-play"><button class="b sm" data-b="prev"${i?'':' disabled'}>Back</button><button class="b sm pri" data-b="play">${st.play?'Pause':i>=n-1?'Play again':'Play'}</button><button class="b sm" data-b="next"${i<n-1?'':' disabled'}>Next</button><span class="m">${i+1} of ${n}</span></div>
  <ol class="sfb-steps">${m.steps.map((s,k)=>row(k,s.t,h(s.x))).join('')}${m.signs.length?row(m.steps.length,'What you would see',m.signs.map(s=>`<div class="sfb-sign">${h(s.t)}</div>`).join('')):''}</ol>
  ${m.care?`<div class="sfb-care"><h3>What to do</h3><p>${h(m.care)}</p></div>`:''}
  ${srcLine(m)}
  <div class="sf-actions-tight"><button class="b sm" data-b="card">Save as flashcard</button></div>`;
}
function refHtml(r){
  const near=M().closest(r,4),u=M().srcUrl(r.code);
  const why=st.err==='NO_AI'?'The app has no written mechanism for this one yet. Connect an AI in Settings and it will write one here, or read the source.':st.err==='OFFLINE'?'You are offline, so the mechanism cannot be written right now.':'The mechanism could not be written this time.';
  return `<div class="sfb-head"><h2>${h(r.t)}</h2><button class="b sm" data-b="leave">Close</button></div><p>${h(why)}</p>
  <div class="sf-actions-tight">${st.err!=='NO_AI'?'<button class="b sm pri" data-b="again">Try again</button>':'<button class="b sm" data-b="settings">Open Settings</button>'}<a class="b sm" href="${h(u)}" target="_blank" rel="noopener noreferrer">Read the source</a></div>
  ${near.length?`<h3 style="margin-top:16px">Close to this, ready to play</h3><div class="sfb-list">${near.map(x=>`<button data-b="open" data-id="${h(x.id)}">${h(x.name)}</button>`).join('')}</div>`:''}`;
}
function exploreHtml(){
  const all=M().all;if(!all.length)return '<div class="m">Loading the conditions…</div>';const rec=(typeof S!=='undefined'&&S&&S.bodyRecent||[]).map(id=>M().get(id)).filter(Boolean).slice(0,4);
  const list=st.sys?all.filter(m=>m.sys===st.sys):[];
  return `<div class="sfb-head"><h2>Conditions</h2></div><p class="m">Type any condition above, or pick a system.</p>
  ${rec.length&&!st.sys?`<h3>Recent</h3><div class="sfb-list">${rec.map(m=>`<button data-b="open" data-id="${h(m.id)}">${h(m.name)}</button>`).join('')}</div>`:''}
  <div class="sfb-sys">${Object.entries(M().SYS).map(([k,t])=>`<button data-b="sys" data-v="${k}" class="${st.sys===k?'on':''}" aria-pressed="${st.sys===k}">${h(t)}</button>`).join('')}</div>
  ${list.length?`<div class="sfb-list">${list.map(m=>`<button data-b="open" data-id="${h(m.id)}">${h(m.name)}</button>`).join('')}</div>`:''}
  <div class="sfb-src">${h(CREDIT)}</div>`;
}

// ---------- tools over the body ----------
function tools(){
  const t=(k,l)=>`<button data-b="tool" data-v="${k}" class="${st.tool===k||k==='pull'&&st.pull?'on':''}" aria-pressed="${st.tool===k||k==='pull'&&st.pull}">${l}</button>`;
  return st.mech?'':t('layers','Layers')+t('slice','Slice')+t('pull','Pull apart')+`<button data-b="home">Reset</button>`;
}
function pop(){
  const v=B().view,P=B().PEEL;
  if(st.tool==='layers')return `<label class="sfb-peel"><span>Peel to: <b id="sfbPeelN">${h(P[v.peel])}</b></span><input type="range" min="0" max="${P.length-1}" step="1" value="${v.peel}" data-b="peel" aria-label="How deep to peel" aria-valuetext="${h(P[v.peel])}"></label>
    <div class="sfb-chk">${LAYERS.map(([k,l])=>`<label><input type="checkbox" data-b="lay" data-v="${k}"${v.sys[k]?' checked':''}>${l}</label>`).join('')}</div>
    <div class="sfb-chk"><label><input type="checkbox" data-b="half"${st.half?' checked':''}>Half skin, half muscle</label><label><input type="checkbox" data-b="female"${st.female?' checked':''}>Female organs</label></div>`;
  if(st.tool==='slice'){const c=st.cut||{axis:'y',v:1.2},R=RANGE[c.axis];return `<div class="sfb-seg">${[['y','Across'],['z','Front to back'],['x','Side to side']].map(([k,l])=>`<button data-b="axis" data-v="${k}" class="${c.axis===k?'on':''}">${l}</button>`).join('')}</div><input type="range" min="${R[0]}" max="${R[1]}" step=".002" value="${c.v}" data-b="cut" aria-label="Where to cut">${c.axis==='y'?photoHtml(c.v):''}`}
  return '';
}
const RANGE={y:[.02,1.63],z:[-.02,.20],x:[-.19,.19]};
function photoHtml(){return ''}
function applyCut(){const b=B();if(!b.ready)return;b.setView({cut:st.tool==='slice'?st.cut:null,peel:0,solo:null})}
function setTool(k){
  const b=B();if(!b.ready)return;
  if(k==='pull'){st.pull=!st.pull;b.V.pullMode=st.pull;if(st.pull){st.tool='';if(st.cut){st.cut=null;b.setView({cut:null})}if(b.view.peel<2)b.setPeel(6,true);if(typeof toast==='function')toast('Drag any part to move it. Reset puts everything back.')}draw();return}
  const was=st.tool;st.tool=was===k?'':k;st.pull=false;b.V.pullMode=false;
  if(st.tool==='slice'){st.half=false;b.setView({split:9});st.cut=st.cut||{axis:'y',v:1.2};applyCut();aim()}else if(was==='slice'&&st.cut){st.cut=null;b.setView({cut:null});b.home()}
  draw();
}
function aim(){const c=st.cut;if(!c)return;if(c.axis==='y')B().flyTo([0,c.v,.05],1.25,[.15,1.1,.95],.7);else if(c.axis==='z')B().flyTo([0,1.15,.05],2.4,[.1,.02,1],.7);else B().flyTo([0,1.15,.05],2.4,[1,.03,.12],.7)}
function resetAll(){Object.assign(st,{tool:'',cut:null,half:false,pull:false,female:false,picked:null});const b=B();b.V.pullMode=false;if(b.ready){b.resetView();b.setPeel(0);b.home()}draw()}
let byPart=null;
function related(p){ // conditions whose steps change this part
  if(!byPart){byPart=new Map();M().all.forEach(m=>{const got=new Set();m.steps.forEach(s=>{const o=s.c||(s.c=M().compile(s.v));if(!o.scene)o.fx.forEach(d=>{if(d.op!=='glow'||m.steps.length<4)M().partsOf(d.to).forEach(q=>got.add(q.id))})});got.forEach(id=>{const l=byPart.get(id)||[];l.push(m);byPart.set(id,l)})})}
  return byPart.get(p.id)||[]}
function pick(p){st.picked=p&&p.id>=0?p:null;pickDraw()}
function pickDraw(){
  const p=st.picked,E=el.Pick;if(!E)return;if(!p){E.hidden=true;E.innerHTML='';return}
  const info=typeof ANAT_INFO!=='undefined'&&Object.entries(ANAT_INFO).find(([k])=>k.toLowerCase()===p.key.replace(/^(left|right) /,'').replace(/ \((left|right)\)$/,'')),rel=st.mech||p.tissue==='skin'?[]:related(p).slice(0,4);
  E.hidden=false;E.innerHTML=`<div class="sfb-head"><div><b>${h(p.name)}</b><div class="m">${h(KIND[p.tissue]||'')}${p.modelled?' · modelled by hand, not from a scan':''}</div></div><button class="b sm" data-b="unpick" aria-label="Close">✕</button></div>${info?`<p>${h(info[1])}</p>`:''}
  ${rel.length?`<div class="sfb-list tight">${rel.map(m=>`<button data-b="open" data-id="${h(m.id)}">${h(m.name)}</button>`).join('')}</div>`:''}
  <div class="sf-actions-tight">${p.tissue==='skin'&&!st.mech?'<button class="b sm" data-b="peelone">Take off the skin</button>':`<button class="b sm" data-b="hide">Hide</button><button class="b sm" data-b="solo">Only this</button>`}<button class="b sm" data-b="pcard">Save as flashcard</button></div>`;
}
function draw(){
  if(!root)return;root.classList.toggle('mech',!!st.mech);root.classList.toggle('shut',!st.open);el.Side.innerHTML=`<button class="sfb-grip" data-b="grip" aria-label="${st.open?'Make the panel smaller':'Open the panel'}"></button><div class="sfb-in">${side()}</div>`;
  el.Tools.innerHTML=tools();const P=st.mech?'':pop();el.Pop.hidden=!P;el.Pop.innerHTML=P;pickDraw();
  if(st.mech){const on=el.Side.querySelector('li.on');if(on&&on.scrollIntoView)on.scrollIntoView({block:'nearest'})}
}
function click(e){
  const t=e.target.closest('[data-b]');if(!t||/^(INPUT)$/.test(t.tagName))return;const a=t.dataset.b,b=B(),m=st.mech;e.stopPropagation();
  if(a==='fs')go(!st.fs);
  else if(a==='hit')choose(st.hits[+t.dataset.i]);
  else if(a==='open')open(M().get(t.dataset.id));
  else if(a==='sys'){st.sys=st.sys===t.dataset.v?'':t.dataset.v;draw()}
  else if(a==='leave')leave();
  else if(a==='step'){stopPlay();to(+t.dataset.i)}
  else if(a==='prev'){stopPlay();to(st.step-1)}else if(a==='next'){stopPlay();to(st.step+1)}
  else if(a==='play'){if(st.play){stopPlay();draw()}else{st.play=true;if(st.step>=M().count(m)-1)to(0);else{arm();draw()}}}
  else if(a==='level'){const i=m.steps.concat(m.signs.length?[null]:[]).findIndex((_,k)=>levelAt(m,k)===t.dataset.v);if(i>=0){stopPlay();to(i)}}
  else if(a==='tool')setTool(t.dataset.v);
  else if(a==='home')resetAll();
  else if(a==='axis'){const v=t.dataset.v;st.cut={axis:v,v:v==='y'?1.2:v==='z'?.06:.0};applyCut();aim();draw()}
  else if(a==='unpick'){pick(null);b.select(-1)}
  else if(a==='hide'&&st.picked){b.view.hidden.add(st.picked.id);pick(null);b.select(-1)}
  else if(a==='solo'&&st.picked){const p=st.picked;b.setView({solo:new Set([p.id]),cut:null});b.frameParts([p],null,1.35);b.select(-1)}
  else if(a==='peelone'){pick(null);b.select(-1);b.setPeel(2,true);draw()}
  else if(a==='pcard'&&st.picked){const p=st.picked,i=typeof ANAT_INFO!=='undefined'&&Object.entries(ANAT_INFO).find(([k])=>k.toLowerCase()===p.key.replace(/^(left|right) /,''));card(p.name,(i?i[1]:KIND[p.tissue]||'Structure of the human body'),'Anatomy 3D')}
  else if(a==='card'&&m)card(m.name+': how does it happen, and what do you do?',m.steps.map((s,i)=>(i+1)+'. '+s.t+': '+s.x).join('\n')+(m.signs.length?'\nSigns: '+m.signs.map(s=>s.t).join('; '):'')+(m.care?'\nWhat to do: '+m.care:''),'Physiopathology');
  else if(a==='again')write(st.ref);
  else if(a==='settings'){if(typeof settingsTab!=='undefined')settingsTab='ai';if(typeof anatFs!=='undefined')anatFs=false;if(typeof setRoute==='function')setRoute('settings','')}
  else if(a==='grip'){st.open=!st.open;root.classList.toggle('shut',!st.open)}
}
function card(f,b,d){if(typeof addCard!=='function')return;addCard(f,b,d);if(typeof save==='function')save();if(typeof emitCardChange==='function')emitCardChange({source:'3d',deck:d});if(typeof toast==='function')toast('Saved as a flashcard')}
function input(e){
  const t=e.target,a=t.dataset.b,b=B();if(t===el.Q){suggest();return}if(!a||!b.ready)return;
  if(a==='peel'){const n=+t.value;if(st.half){st.half=false;b.view.split=9}b.setPeel(n,n>b.view.peel&&b.view.peel===0);const N=root.querySelector('#sfbPeelN');if(N)N.textContent=b.PEEL[n];t.setAttribute('aria-valuetext',b.PEEL[n])}
  else if(a==='lay'){b.view.sys[t.dataset.v]=t.checked;b.applyView()}
  else if(a==='half'){st.half=t.checked;b.setView({split:t.checked?0:9,peel:0});if(t.checked)b.flyTo([0,1.05,.05],2.6,[.1,.03,1],.9)}
  else if(a==='female'){st.female=t.checked;b.setView({female:t.checked});if(t.checked&&b.view.peel<4){b.setPeel(6,true);draw()}}
  else if(a==='cut'&&st.cut){st.cut.v=+t.value;b.setView({cut:st.cut});if(st.cut.axis==='y'){const V=b.V,d=st.cut.v-V.ctl.target.y;V.ctl.target.y+=d;V.cam.position.y+=d}photoAt(st.cut.v)}
}
function photoAt(){}
function keys(e){
  if(e.target===el.Q){
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){if(st.hits.length){e.preventDefault();st.cur=(st.cur+(e.key==='ArrowDown'?1:-1)+st.hits.length)%st.hits.length;mark()}}
    else if(e.key==='Enter'){if(st.hits[st.cur]){e.preventDefault();choose(st.hits[st.cur])}}
    else if(e.key==='Escape'){e.stopPropagation();el.Q.value='';closeHits();el.Q.blur()}
    return}
}
function pageKeys(e){
  if(!root||!st.fs||e.metaKey||e.ctrlKey||e.altKey||/^(INPUT|TEXTAREA|SELECT)$/.test((e.target&&e.target.tagName)||''))return;
  if(e.key==='Escape'){e.preventDefault();if(st.picked){pick(null);B().select(-1)}else if(st.mech||st.ref)leave();else go(false)}
  else if(e.key==='/'){e.preventDefault();el.Q.focus()}
  else if(st.mech&&(e.key==='ArrowRight'||e.key==='ArrowLeft')){e.preventDefault();stopPlay();to(st.step+(e.key==='ArrowRight'?1:-1))}
  else if(st.mech&&e.key===' '&&!(e.target&&e.target.tagName==='BUTTON')){e.preventDefault();if(st.play){stopPlay();draw()}else{st.play=true;arm();draw()}}
}
if(typeof document!=='undefined'&&document.addEventListener)document.addEventListener('keydown',pageKeys);

// ---------- names on the picture ----------
let sig='';
function place(){sig=''}
function tick(){
  raf=requestAnimationFrame(tick);if(!root||!B().V.ren)return;const on=st.mech&&B().ready;
  const L=on?M().labels().filter(l=>l.on):[],W=el.Stage.clientWidth,H=el.Stage.clientHeight,key=L.map(l=>l.t+(l.x|0)+','+(l.y|0)).join('|')+W+'x'+H;
  if(key!==sig){sig=key;names(L,W,H)}
  ecg();
}
function names(L,W,H){
  const box=el.Labels;while(box.children.length>L.length)box.lastChild.remove();while(box.children.length<L.length){const d=document.createElement('div');d.className='sfb-lb';box.appendChild(d)}
  const top=st.fs?64:12,bot=H-(st.fs?14:10),put=[];
  L.forEach((l,i)=>{const d=box.children[i];if(d.textContent!==l.t){d.textContent=l.t;d._w=0}if(!d._w){d.style.maxWidth=Math.min(230,W*.46)+'px';d._w=d.offsetWidth;d._h=d.offsetHeight}const w=d._w,k=d._h,right=l.x<W*.55;let x=right?l.x+26:l.x-26-w;x=Math.max(8,Math.min(W-w-8,x));put.push({l,d,w,k,x,y:l.y-k/2-(right?6:10)})});
  put.sort((a,b)=>a.y-b.y);for(let r=0;r<6;r++)for(let i=0;i<put.length;i++)for(let j=i+1;j<put.length;j++){const a=put[i],b=put[j];if(a.x<b.x+b.w+4&&b.x<a.x+a.w+4&&a.y<b.y+b.k+5&&b.y<a.y+a.k+5){const o=(Math.min(a.y+a.k,b.y+b.k)-Math.max(a.y,b.y)+6)/2,s=a.y<=b.y?1:-1;a.y-=o*s;b.y+=o*s}}
  let g='';put.forEach(p=>{p.y=Math.max(top,Math.min(bot-p.k,p.y));p.d.style.transform=`translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;const ex=p.x>p.l.x?p.x:p.x+p.w<p.l.x?p.x+p.w:Math.max(p.x,Math.min(p.x+p.w,p.l.x)),ey=Math.max(p.y,Math.min(p.y+p.k,p.l.y));g+=`<line x1="${p.l.x.toFixed(1)}" y1="${p.l.y.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}"/><circle cx="${p.l.x.toFixed(1)}" cy="${p.l.y.toFixed(1)}" r="3"/>`});
  el.Lines.setAttribute('viewBox',`0 0 ${W} ${H}`);el.Lines.innerHTML=g;
}

// ---------- heart tracing, in step with the beating heart ----------
const trace=[];let et=0,rnd=1;
function rhythm(){
  const m=st.mech,i=st.step;if(!m||m.sys!=='cardio'||B().V.micro&&B().V.micro.kind!=='muscle'||B().V.micro&&(B().V.micro.arg||{}).kind==='skeletal')return null;const s=m.steps[i],o=s&&s.c;
  if(m.id==='vfib'&&i>=1&&i<=3)return ['vf','Ventricular fibrillation'];if(m.id==='heartblock'&&i>=1)return ['chb','Complete heart block'];if(o&&o.irregular||m.id==='arrhythmia'&&i>=2)return ['afib','Atrial fibrillation'];if(m.id==='mi'&&i>=2&&i<=5)return ['st','ST segment raised'];
  const r=Math.round(B().V.hr||72);return ['nsr',(r>100?'Sinus tachycardia':r<60?'Sinus bradycardia':'Sinus rhythm')+', '+r];
}
const bump=(x,c,w)=>Math.exp(-((x-c)/w)*((x-c)/w));
function wave(kind,t,ph,rr){ // seconds, position in the beat, beat length
  if(kind==='vf')return .5*Math.sin(t*27+2*Math.sin(t*5.1))*(.6+.4*Math.sin(t*3.3))+.25*Math.sin(t*41+Math.sin(t*7));
  if(kind==='chb'){const p=(t*1.33)%1,q=(t*.6)%1;return .16*bump(p*.75,.2,.035)-.12*bump(q*1.67,.34,.02)+.8*bump(q*1.67,.42,.035)-.35*bump(q*1.67,.52,.04)-.28*bump(q*1.67,.85,.09)}
  let s=ph*rr-.16;if(s<-.0)s=s;const base=kind==='afib'?.05*Math.sin(t*44)+.04*Math.sin(t*61+1):.15*bump(s,-.0+(-.03),.028);let y=base-.10*bump(s,.075,.010)+1.0*bump(s,.10,.012)-.24*bump(s,.13,.012)+.26*bump(s,.36,.05);
  if(kind==='st')y+=.42*(1/(1+Math.exp(-(s-.13)*90)))*(1/(1+Math.exp((s-.40)*28)))-.12*bump(s,.36,.05);return y;
}
function ecg(){
  const E=el.Ecg,r=st.fs?rhythm():null;if(!r){if(!E.hidden)E.hidden=true;trace.length=0;return}if(E.hidden){E.hidden=false}const now=performance.now(),dt=Math.min(.05,(now-et)/1000);et=now;if(B().V.paused)return;
  const V=B().V,sp=E.querySelector('span');if(sp.textContent!==r[1])sp.textContent=r[1];const t=now/1000,rr=60/(V.hr||72),ph=((V.beatT||0)+.80)%1;trace.push([dt,wave(r[0],t,ph,rr)]);let sum=0;for(let i=trace.length-1;i>=0;i--){sum+=trace[i][0];if(sum>3.4){trace.splice(0,i);break}}
  const c=E.firstElementChild,x=c.getContext('2d'),W=c.width,H=c.height;x.clearRect(0,0,W,H);x.lineWidth=1;x.strokeStyle='rgba(120,200,150,.13)';x.beginPath();for(let i=0;i<=W;i+=26){x.moveTo(i,0);x.lineTo(i,H)}for(let i=8;i<=H;i+=26){x.moveTo(0,i);x.lineTo(W,i)}x.stroke();
  x.strokeStyle='#6ee7a0';x.lineWidth=2.6;x.lineJoin='round';x.beginPath();let px=W;for(let i=trace.length-1;i>=0;i--){const y=H*.70-trace[i][1]*H*.52;i===trace.length-1?x.moveTo(px,y):x.lineTo(px,y);px-=trace[i][0]/3.4*W}x.stroke();
}
window.SFBodyView={mount,unmount,open:id=>{const m=typeof id==='string'?M().get(id):id;if(m)open(m)},find(q){return M().load().then(()=>M().search(q,8))},get live(){return !!(root&&root.isConnected&&B()&&B().V.on)},get state(){return st},reset:resetAll,CREDIT,_wave:wave};
})();
