// ==================== 3D STAGES: WHICH ONE IS ON THE PAGE ====================
// The body has its own stage (js/40 to js/44). Chemistry, physics, engineering and imported models share the
// real-looking stage in js/45 to js/48. Only one of the two holds the graphics card at a time.
let t3={ren:null};
function unmount3D(){
  if(window.SFBodyView)SFBodyView.unmount();
  if(window.SFReal)SFReal.unmount();
}
function mount3D(box){
  if(!box||!window.SFReal)return;
  if(window.SFBodyView)SFBodyView.unmount();
  SFReal.mount(box);
}

let labKineticInt=null;
function stopLabCam(){
  clearInterval(labCamInt);labCamInt=null;
  clearInterval(labKineticInt);labKineticInt=null;
  labCamOn=false;
  if(labStream){try{labStream.getTracks().forEach(t=>t.stop())}catch(e){}labStream=null}
}
function analyzeLabKinetic(){
  const v=$('labCamVid'), ov=$('labKineticCanvas');
  if(!v||!v.videoWidth||!labCamOn)return;
  const w=96,h=54;
  if(!analyzeLabKinetic._c){analyzeLabKinetic._c=document.createElement('canvas');analyzeLabKinetic._c.width=w;analyzeLabKinetic._c.height=h}
  const ctx=analyzeLabKinetic._c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(v,0,0,w,h);
  const px=ctx.getImageData(0,0,w,h).data;
  const gray=new Uint8Array(w*h);
  for(let i=0,j=0;i<px.length;i+=4,j++)gray[j]=(px[i]*3+px[i+1]*6+px[i+2])/10;
  let upperDiff=0, lowerDiff=0;
  if(labKinetic.prevGray){
    const cut=Math.floor(h*0.72);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const d=Math.abs(gray[y*w+x]-labKinetic.prevGray[y*w+x]);
      if(d>22){if(y<cut)upperDiff++;else lowerDiff++}
    }
  }
  labKinetic.prevGray=gray;
  labKinetic.samples++;
  const now=Date.now();
  const totalMove=upperDiff+lowerDiff;
  if(totalMove>14){labKinetic.lastMoveTs=now}
  else if(labKinetic.cadence&&labKinetic.lastMoveTs&&(now-labKinetic.lastMoveTs)>4500){
    labKinetic.pauses++;labKinetic.lastMoveTs=now;
  }
  const breach=(labKinetic.sterile&&lowerDiff>upperDiff*1.15&&lowerDiff>26);
  if(breach){labKinetic.breaches++;labKinetic.lastZone='breach'}
  else labKinetic.lastZone='sterile';
  const jerky=upperDiff>450?1:0;
  if(jerky)labKinetic.steers++;
  labKinetic.steadyPct=Math.max(40,Math.round(100-(labKinetic.breaches*8+labKinetic.steers*4)/Math.max(1,labKinetic.samples/8)));
  const stEl=$('labKineticStat');
  if(stEl)stEl.textContent=`Steadiness ${labKinetic.steadyPct}% · Sterile breaches: ${labKinetic.breaches} · Pauses: ${labKinetic.pauses}`;
  if(ov&&labKinetic.overlay){
    if(ov.width!==v.clientWidth||ov.height!==v.clientHeight){ov.width=v.clientWidth||320;ov.height=v.clientHeight||180}
    const oc=ov.getContext('2d'), W=ov.width, H=ov.height, cutY=Math.round(H*0.72);
    oc.clearRect(0,0,W,H);
    oc.strokeStyle=breach?'#ef4444':'#34d399';
    oc.lineWidth=2;
    oc.strokeRect(6,6,W-12,cutY-8);
    oc.fillStyle=breach?'rgba(239,68,68,0.22)':'rgba(245,158,11,0.08)';
    oc.fillRect(6,cutY,W-12,H-cutY-6);
    oc.fillStyle='#ffffff';oc.font='600 11px Lexend,sans-serif';
    oc.fillText(breach?'⚠ Motion below sterile zone':'✓ Sterile zone active',14,22);
  }else if(ov){ov.getContext('2d').clearRect(0,0,ov.width,ov.height)}
}
async function startLabCam(){
  stopLabCam();
  labKinetic=Object.assign(labKinetic,{lastZone:'sterile',steers:0,pauses:0,breaches:0,samples:0,steadyPct:100,lastMoveTs:Date.now(),prevGray:null});
  try{
    labStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:640},height:{ideal:360}},audio:false});
    labCamOn=true; render();
    setTimeout(()=>{const v=$('labCamVid');if(v&&labStream){v.srcObject=labStream;v.play().catch(()=>{})}},50);
    const snap=()=>{
      const v=$('labCamVid');if(!v||!v.videoWidth)return;
      const c=document.createElement('canvas');c.width=320;c.height=180;
      c.getContext('2d').drawImage(v,0,0,320,180);
      const ts=new Date().toLocaleTimeString([],{minute:'2-digit',second:'2-digit'});
      labFrames.push({ts,data:c.toDataURL('image/jpeg',0.62).split(',')[1]});
      if(labFrames.length>6)labFrames.shift();
      const fc=$('labFrameCnt');if(fc)fc.textContent=labFrames.length+' snapshots captured';
    };
    setTimeout(snap,1800);
    labCamInt=setInterval(snap,3500);
    labKineticInt=setInterval(analyzeLabKinetic,320);
  }catch(e){
    labCamOn=false; toast('Camera unavailable — continuing with voice talk-through.');
    render();
  }
}

async function hydrateEchoPhotos(){
  const imgs=document.querySelectorAll('img[data-photo-id]');
  for(const img of imgs){
    const pid=img.getAttribute('data-photo-id');
    const b64=await tget('photo_'+pid);
    if(b64&&img.isConnected)img.src='data:image/jpeg;base64,'+b64;
  }
}



async function extractVideoFrames(fileOrBlob,count=4){
  return new Promise(resolve=>{
    const v=document.createElement('video'),url=URL.createObjectURL(fileOrBlob);
    v.src=url;v.muted=true;v.playsInline=true;
    v.onloadedmetadata=async()=>{
      const dur=Math.max(1,v.duration||4),frames=[],c=document.createElement('canvas');
      c.width=320;c.height=180;const ctx=c.getContext('2d');
      for(let i=0;i<count;i++){
        v.currentTime=Math.min(dur-0.1,(dur/(count+1))*(i+1));
        await new Promise(ok=>v.onseeked=ok);
        ctx.drawImage(v,0,0,c.width,c.height);
        frames.push(c.toDataURL('image/jpeg',0.65).split(',')[1]);
      }
      URL.revokeObjectURL(url);resolve(frames);
    };
    v.onerror=()=>{URL.revokeObjectURL(url);resolve([])};
  });
}


// ==================== PDF.JS & READING ====================
async function loadPdfJs(){
  if(window.pdfjsLib)return;
  await loadJS('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',{
    integrity:'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e',
    localFallback:'./vendor/pdf.min.js'
  });
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

// Client-side zero-dependency PPTX (ZIP + XML) & DOCX text extractor so imported slides open cleanly in Reader
async function extractZipSlidePages(buf){
  const u8=new Uint8Array(buf), dv=new DataView(buf);
  const dec=new TextDecoder('utf-8',{fatal:false});
  const slides=[];
  const inflateRaw=async comp=>{
    if(typeof DecompressionStream==='function'){
      const ds=new DecompressionStream('deflate-raw');
      const w=ds.writable.getWriter();w.write(comp);w.close();
      return dec.decode(await new Response(ds.readable).arrayBuffer());
    }
    return '';
  };
  let eocd=-1;
  for(let i=u8.length-22;i>=Math.max(0,u8.length-65558);i--){
    if(dv.getUint32(i,true)===0x06054b50){eocd=i;break}
  }
  if(eocd<0)return [];
  const cdSize=dv.getUint32(eocd+12,true), cdOff=dv.getUint32(eocd+16,true);
  let p=cdOff;
  while(p<cdOff+cdSize&&p+46<=u8.length){
    if(dv.getUint32(p,true)!==0x02014b50)break;
    const compMethod=dv.getUint16(p+10,true), compSz=dv.getUint32(p+20,true), fnLen=dv.getUint16(p+28,true), exLen=dv.getUint16(p+30,true), cmLen=dv.getUint16(p+32,true), locOff=dv.getUint32(p+42,true);
    const fname=dec.decode(u8.subarray(p+46,p+46+fnLen));
    p+=46+fnLen+exLen+cmLen;
    if(!/^ppt\/slides\/slide\d+\.xml$/i.test(fname)&&!/^word\/document\.xml$/i.test(fname))continue;
    if(dv.getUint32(locOff,true)!==0x04034b50)continue;
    const lfn=dv.getUint16(locOff+26,true), lex=dv.getUint16(locOff+28,true), start=locOff+30+lfn+lex;
    const slice=u8.subarray(start,start+compSz);
    let xml='';
    if(compMethod===0)xml=dec.decode(slice);
    else if(compMethod===8)xml=await inflateRaw(slice);
    if(xml){
      const lines=xml.replace(/<\/a:p>/gi,'\n').replace(/<\/w:p>/gi,'\n').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/[ \t]+/g,' ').split(/\n/).map(s=>s.trim()).filter(Boolean);
      const numMatch=fname.match(/slide(\d+)\.xml/i);
      const order=numMatch?+numMatch[1]:1;
      if(lines.length)slides.push({order,txt:(numMatch?`Slide ${order}\n\n`:'')+lines.join('\n\n')});
    }
  }
  slides.sort((a,b)=>a.order-b.order);
  return slides.map(s=>s.txt);
}
let _pdfRenderGen=0;
async function ensureNotePdfLoaded(){
  if(!cd||!cd.isPdf||pdfDocObj)return !!pdfDocObj;
  try{
    const raw=await tget(cd.id+'_raw');
    if(!raw)return false;
    await loadPdfJs();
    pdfDocObj=await pdfjsLib.getDocument({data:new Uint8Array(raw)}).promise;
    return !!pdfDocObj;
  }catch(e){return false}
}
async function renderPdfPageCanvas(){
  const cv=$('pdfCanvas');if(!cv||!cd)return;
  if(!pdfDocObj){const ok=await ensureNotePdfLoaded();if(!ok)return}
  const gen=++_pdfRenderGen;
  try{
    const zoom=Math.max(0.7,Math.min(3.0,+(S.rd.pdfZoom||1.5)));
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const page=await pdfDocObj.getPage(Math.max(1,Math.min(pdfDocObj.numPages,(cd.pos||0)+1)));
    if(gen!==_pdfRenderGen)return;
    const vpCss=page.getViewport({scale:zoom});
    const vp=page.getViewport({scale:zoom*dpr});
    cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
    cv.style.width=Math.round(vpCss.width)+'px';
    cv.style.height=Math.round(vpCss.height)+'px';
    const ctx=cv.getContext('2d');
    ctx.setTransform(1,0,0,1,0,0);
    await page.render({canvasContext:ctx,viewport:vp}).promise;
  }catch(e){}
}
let _pdfIo=null;
async function renderPdfContinuousCanvases(){
  if(!cd||!cd.isPdf)return;
  const stack=$('noteReaderScroll');if(!stack)return;
  if(!pdfDocObj){const ok=await ensureNotePdfLoaded();if(!ok)return}
  const gen=++_pdfRenderGen;
  if(_pdfIo){try{_pdfIo.disconnect()}catch(_){}_pdfIo=null}
  const zoom=Math.max(0.7,Math.min(3.0,+(S.rd.pdfZoom||1.5)));
  const dpr=Math.min(window.devicePixelRatio||1,2);
  const total=pdfDocObj.numPages||cd.n||1;
  const renderOne=async p=>{
    if(gen!==_pdfRenderGen)return;
    const cv=$('pdfPageCanvas_'+p);
    if(!cv||cv.dataset.renderedZoom===String(zoom))return;
    cv.dataset.renderedZoom=String(zoom);
    try{
      const page=await pdfDocObj.getPage(p);
      if(gen!==_pdfRenderGen)return;
      const vpCss=page.getViewport({scale:zoom});
      const vp=page.getViewport({scale:zoom*dpr});
      cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
      cv.style.width=Math.round(vpCss.width)+'px';
      cv.style.height=Math.round(vpCss.height)+'px';
      const ctx=cv.getContext('2d');
      ctx.setTransform(1,0,0,1,0,0);
      await page.render({canvasContext:ctx,viewport:vp}).promise;
    }catch(err){
      delete cv.dataset.renderedZoom;
      if(window.sfLogBgError)sfLogBgError('pdf-page',err);
    }
  };
  const startP=Math.max(1,Math.min(total,(cd.pos||0)+1));
  await renderOne(startP);
  if(startP<total)renderOne(startP+1);
  if(typeof IntersectionObserver==='function'){
    _pdfIo=new IntersectionObserver(entries=>{
      if(gen!==_pdfRenderGen)return;
      entries.forEach(en=>{
        if(!en.isIntersecting)return;
        const p=+(en.target.dataset.pdfPage||0);
        if(p>=1&&p<=total)renderOne(p);
      });
    },{root:stack,rootMargin:'600px 0px'});
    for(let p=1;p<=total;p++){
      const cv=$('pdfPageCanvas_'+p);
      if(cv){cv.dataset.pdfPage=String(p);_pdfIo.observe(cv)}
    }
  }else{
    for(let p=1;p<=total;p++){
      if(gen!==_pdfRenderGen)return;
      await renderOne(p);
    }
  }
}
// ==================== KINDLE-INSPIRED ADAPTIVE READING PACE MODEL ====================
const MAX_IDLE_GAP_MS = 45000;

function touchReaderActivity(){
  if(!(typeof sec!=='undefined'&&sec=='read'&&cd&&!document.hidden))return;
  const now=Date.now();
  if(pageStartTs){
    const dt=Math.max(0,now-(pageLastActTs||pageStartTs));
    pageActiveMs+=Math.min(dt,MAX_IDLE_GAP_MS);
  }else{
    pageStartTs=now;
  }
  pageLastActTs=now;
}
function pauseReaderClock(){
  if(pageStartTs){
    const now=Date.now();
    const dt=Math.max(0,now-(pageLastActTs||pageStartTs));
    pageActiveMs+=Math.min(dt,MAX_IDLE_GAP_MS);
  }
  pageStartTs=0;
  pageLastActTs=0;
}
function resumeReaderClock(){
  pageStartTs=Date.now();
  pageLastActTs=pageStartTs;
}
function getActivePageSec(reset=false){
  if(pageStartTs&&!document.hidden){
    const now=Date.now();
    const dt=Math.max(0,now-(pageLastActTs||pageStartTs));
    pageActiveMs+=Math.min(dt,MAX_IDLE_GAP_MS);
    pageLastActTs=now;
  }
  const elapsed=pageActiveMs/1000;
  if(reset){
    pageActiveMs=0;
    pageStartTs=Date.now();
    pageLastActTs=pageStartTs;
  }
  return elapsed;
}

// Character-normalized word equivalents (5.5 chars/word + complexity bonus for dense clinical terms)
function pageWordEquiv(txt,isPdf){
  const clean=String(txt||'').replace(/\s+/g,' ').trim();
  if(!clean)return isPdf?140:0;
  const charUnits=clean.length/5.5;
  const toks=clean.split(' ');
  const complexBonus=toks.filter(w=>w.length>=9).length*0.35;
  const raw=Math.round(charUnits+complexBonus);
  return isPdf&&raw<35?140:raw;
}

function recordPagePace(doc,pageIdx){
  if(!doc)return;
  const elapsedSec=getActivePageSec(true);
  const effWords=pageWordEquiv(rtx[pageIdx],doc.isPdf);
  if(effWords<28||elapsedSec<5)return;
  const instWpm=effWords/(elapsedSec/60);
  if(instWpm<55||instWpm>620)return;

  doc.paceHist=Array.isArray(doc.paceHist)?doc.paceHist:[];
  doc.paceHist.push(Math.round(instWpm));
  if(doc.paceHist.length>14)doc.paceHist=doc.paceHist.slice(-14);

  const sorted=doc.paceHist.slice().sort((a,b)=>a-b);
  const trim=sorted.length>=9?2:sorted.length>=5?1:0;
  const minKept=sorted[trim];
  const maxKept=sorted[sorted.length-1-trim];
  const kept=doc.paceHist.filter(v=>v>=minKept&&v<=maxKept);

  let wSum=0, wtSum=0;
  kept.forEach((v,i)=>{const w=i+1;wSum+=v*w;wtSum+=w});
  const base=(S.rd&&S.rd.baseWpm)||210;
  const priorW=Math.max(0,3-doc.paceHist.length)*1.5;
  const blended=(wSum+base*priorW)/(wtSum+priorW);

  doc.wpm=Math.max(70,Math.min(520,Math.round(blended)));
  if(S.rd)S.rd.baseWpm=Math.round(((S.rd.baseWpm||210)*0.85)+(doc.wpm*0.15));
  save();
}

function formatDuration(mins){
  if(mins<0.7)return '< 1 min';
  const r=Math.round(mins);
  if(r<60)return `${r} min`;
  const h=Math.floor(r/60), m=r%60;
  return m?`${h}h ${m}m`:`${h}h`;
}

function readerTimeStats(doc){
  const wpm=(doc&&doc.wpm)||(S.rd&&S.rd.baseWpm)||210;
  const n=(doc&&doc.n)||1;
  const pos=(doc&&doc.pos)||0;
  const pct=n>0?Math.round(((pos+1)/n)*100):0;
  const hasDocText=(doc===cd&&Array.isArray(rtx)&&rtx.length>0);

  let remW=0, pageMinLeft=0;
  if(hasDocText){
    const curW=pageWordEquiv(rtx[pos],doc.isPdf)||220;
    const spentSec=getActivePageSec(false);
    const readOnCur=Math.min(curW*0.85,(spentSec/60)*wpm);
    const leftOnCur=Math.max(0,curW-readOnCur);
    pageMinLeft=leftOnCur/wpm;
    remW=leftOnCur;
    for(let i=pos+1;i<n;i++)remW+=pageWordEquiv(rtx[i],doc.isPdf)||220;
  }else{
    const estWordsPerPage=(doc&&doc.avgWords)||260;
    remW=Math.max(1,n-pos)*estWordsPerPage;
    pageMinLeft=estWordsPerPage/wpm;
  }

  const bookMinLeft=Math.max(0,remW/wpm);
  const calibrated=!!(doc&&Array.isArray(doc.paceHist)&&doc.paceHist.length>=2);
  return {
    wpm:Math.round(wpm),
    pct,
    calibrated,
    pageMinLeft,
    bookMinLeft,
    pageLabel:pageMinLeft<0.7?'< 1 min on page':`~${Math.max(1,Math.round(pageMinLeft))} min on page`,
    bookLabel:`${formatDuration(bookMinLeft)} left`
  };
}

function estMinutesLeft(doc){
  const ts=readerTimeStats(doc);
  return Math.max(1,Math.round(ts.bookMinLeft||1));
}
