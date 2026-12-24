// ==================== NATURAL NEURAL TTS (GEMINI PCM->WAV + BROWSER FALLBACK) ====================
const TTS_CACHE_MAX=20;
const ttsCache=new Map();
const ttsPcmCache=new Map();
const activeTtsAborts=new Set();
const failedTtsModels=new Set();
const langDetectCache=new Map();
const voicePickCache=new Map();
let curAudio=null, curAudioUrl='', curTtsSource=null, ttsAudioCtx=null, ttsKeepAlive=null, ttsSeq=0, _lastVoiceSig='', ttsUtter=null, ttsCancelAt=0;
function cacheTtsUrl(key,url){
  if(ttsCache.has(key))ttsCache.delete(key);
  ttsCache.set(key,url);
  while(ttsCache.size>TTS_CACHE_MAX){
    const oldestKey=ttsCache.keys().next().value;
    const oldestUrl=ttsCache.get(oldestKey);
    ttsCache.delete(oldestKey);
    if(oldestUrl&&oldestUrl!==curAudioUrl){try{URL.revokeObjectURL(oldestUrl)}catch(_){}}
  }
}
function cacheTtsPcm(key,entry){
  if(ttsPcmCache.has(key))ttsPcmCache.delete(key);
  ttsPcmCache.set(key,entry);
  while(ttsPcmCache.size>TTS_CACHE_MAX){
    ttsPcmCache.delete(ttsPcmCache.keys().next().value);
  }
}
function pcmToFloat32(b64Pcm){
  const bin=atob(b64Pcm), samples=Math.floor(bin.length/2);
  const f32=new Float32Array(samples);
  for(let i=0;i<samples;i++){
    const lo=bin.charCodeAt(i*2), hi=bin.charCodeAt(i*2+1);
    let val=(hi<<8)|lo;
    if(val&0x8000)val-=0x10000;
    f32[i]=val/32768;
  }
  return f32;
}
function chunkSpeechText(text,maxLen=165,firstMaxLen=85){
  const raw=String(text||'').replace(/\s+/g,' ').trim();
  if(!raw)return [];
  const sents=raw.match(/[^.!?]+[.!?]*\s*/g)||[raw];
  const out=[];
  sents.forEach(s=>{
    const clean=s.trim();
    if(!clean)return;
    const cap=out.length===0?firstMaxLen:maxLen;
    if(clean.length<=cap){out.push(clean);return}
    // Break first & long sentences at clause boundaries for near-zero first-syllable latency
    let buf='';
    clean.split(/(?<=[,;:])\s+|\s+(?=(?:and|but|or|which|that|avec|mais|pour|dans)\b)/i).forEach(part=>{
      const curCap=out.length===0?firstMaxLen:maxLen;
      if((buf+' '+part).trim().length>curCap&&buf){out.push(buf.trim());buf=part}
      else buf=(buf+' '+part).trim();
    });
    if(buf)out.push(buf);
  });
  return out;
}
function detectLang(text){
  if(!S.tts.autoLang)return S.uiLang||'en';
  const sample=String(text||'').slice(0,320);
  if(langDetectCache.has(sample))return langDetectCache.get(sample);
  const t=sample.toLowerCase();
  let lang='en';
  if(/[éèêëàâùûçôîïœ]/.test(t))lang='fr';
  else{
    const frHits=(t.match(/\b(le|la|les|des|une|est|sont|pour|dans|avec|sur|pas|plus|mais|vous|nous|cette|chez|soins|santé)\b/g)||[]).length;
    lang=frHits>=2?'fr':'en';
  }
  if(langDetectCache.size>=64)langDetectCache.delete(langDetectCache.keys().next().value);
  langDetectCache.set(sample,lang);
  return lang;
}
function pcmToWavBlob(b64Pcm,sampleRate=24000){
  const bin=atob(b64Pcm),len=bin.length;
  const buf=new ArrayBuffer(44+len),v=new DataView(buf);
  const ws=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};
  ws(0,'RIFF'); v.setUint32(4,36+len,true); ws(8,'WAVE');
  ws(12,'fmt '); v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,1,true);
  v.setUint32(24,sampleRate,true); v.setUint32(28,sampleRate*2,true);
  v.setUint16(32,2,true); v.setUint16(34,16,true);
  ws(36,'data'); v.setUint32(40,len,true);
  const u8=new Uint8Array(buf,44);
  for(let i=0;i<len;i++)u8[i]=bin.charCodeAt(i);
  return new Blob([buf],{type:'audio/wav'});
}
function stopTTS(){
  ttsSeq++;
  ttsUtter=null;
  if(activeTtsAborts.size){
    activeTtsAborts.forEach(ac=>{try{ac.abort()}catch(_){}});
    activeTtsAborts.clear();
  }
  if(ttsKeepAlive){clearInterval(ttsKeepAlive);ttsKeepAlive=null}
  if(curTtsSource){
    try{curTtsSource.onended=null;curTtsSource.stop();curTtsSource.disconnect()}catch(_){}
    curTtsSource=null;
  }
  if(curAudio){try{curAudio.pause();curAudio.currentTime=0}catch(e){}curAudio=null}
  curAudioUrl='';
  try{
    if(window.speechSynthesis&&(speechSynthesis.speaking||speechSynthesis.pending||speechSynthesis.paused)){
      speechSynthesis.cancel();
      ttsCancelAt=Date.now();
    }
  }catch(e){}
}
function unlockTTS(){
  try{
    if(window.speechSynthesis){
      if(speechSynthesis.paused)speechSynthesis.resume();
      speechSynthesis.getVoices();
    }
  }catch(_){}
  try{
    const AudioCtx=window.AudioContext||window.webkitAudioContext;
    if(AudioCtx){
      if(!ttsAudioCtx)ttsAudioCtx=new AudioCtx();
      if(ttsAudioCtx.state==='suspended')ttsAudioCtx.resume();
    }
  }catch(_){}
}
if(typeof document!=='undefined'){
  const unlock=()=>unlockTTS();
  document.addEventListener('pointerdown',unlock,{capture:true,passive:true});
  document.addEventListener('keydown',unlock,{capture:true,passive:true});
}
function pickBrowserVoice(lang){
  const pref=lang.startsWith('fr')?'fr':'en';
  const saved=pref=='fr'?S.tts.frVoice:S.tts.enVoice;
  const cacheKey=`${pref}|${saved||''}`;
  if(voicePickCache.has(cacheKey))return voicePickCache.get(cacheKey);
  const vs=window.speechSynthesis?(speechSynthesis.getVoices()||[]):[];
  if(saved){const f=vs.find(v=>v.name==saved);if(f){voicePickCache.set(cacheKey,f);return f}}
  const noveltyRe=/^(fred|albert|zarvox|trinoids|bells|boing|bubbles|cellos|deranged|good news|bad news|hysterical|jester|junior|organ|superstar|whisper|wobble|kathy|bahh|ralph|eddy|reed|rocko|sandy|shelley|flo|grandma|grandpa)\b/i;
  const rank=v=>{
    let s=0;
    const n=String(v.name||'');
    const l=String(v.lang||'').toLowerCase();
    if(noveltyRe.test(n))s-=50;
    if(/google|microsoft/i.test(n)&&!v.localService)s+=28;
    if(/siri/i.test(n))s+=22;
    if(/premium|natural|neural|online/i.test(n))s+=20;
    if(/enhanced/i.test(n))s+=14;
    if(v.localService&&!/premium|natural|neural|enhanced|siri/i.test(n))s-=8;
    if(/ava|zoe|samantha|daniel|karen|moira|tessa|david|zira|mark|hazel|george|am[eé]lie|thomas|audrey|aurelie|chantal|nicolas|hortense|paul|julie/i.test(n))s+=12;
    if(pref==='fr'&&/fr-ca|fr_ca/.test(l))s+=6;
    if(pref==='en'&&/en-ca|en-us|en-gb/.test(l))s+=4;
    if(v.default)s+=4;
    return s;
  };
  const best=vs.filter(v=>v.lang.toLowerCase().startsWith(pref)).sort((a,b)=>rank(b)-rank(a))[0]||null;
  if(vs.length)voicePickCache.set(cacheKey,best);
  return best;
}
function speakBrowser(text,lang,onEnd,seq=ttsSeq){
  if(seq!==ttsSeq)return;
  if(!window.speechSynthesis||!text){if(onEnd)onEnd();return}
  unlockTTS();
  const lNorm=String(lang||'en').toLowerCase();
  const chunks=chunkSpeechText(String(text),165,85);
  if(!chunks.length){if(onEnd)onEnd();return}
  let idx=0;
  const ua=String((navigator&&navigator.userAgent)||'');
  const needsKeepAlive=/Chrome\//.test(ua)&&!/Mobile|Android|iPhone|iPad|Electron/i.test(ua);
  if(needsKeepAlive){
    ttsKeepAlive=setInterval(()=>{try{if(speechSynthesis.speaking&&!speechSynthesis.paused){speechSynthesis.pause();speechSynthesis.resume()}}catch(e){}},12000);
  }
  const clearKa=()=>{if(ttsKeepAlive){clearInterval(ttsKeepAlive);ttsKeepAlive=null}};
  const startQueue=()=>{
    if(seq!==ttsSeq){clearKa();return}
    const voice=pickBrowserVoice(lNorm);
    function next(){
      if(seq!==ttsSeq){clearKa();return}
      if(idx>=chunks.length){clearKa();ttsUtter=null;if(onEnd)onEnd();return}
      const u=new SpeechSynthesisUtterance(chunks[idx++]);
      ttsUtter=u;
      u.rate=Math.max(0.7,Math.min(2.0,S.tts.rate||1.05));
      u.volume=1;
      u.lang=voice?voice.lang:(lNorm.startsWith('fr')?'fr-CA':'en-US');
      if(voice)u.voice=voice;
      u.onend=()=>{if(seq===ttsSeq)next();else clearKa()};
      u.onerror=ev=>{
        const err=String((ev&&ev.error)||'');
        if(seq!==ttsSeq){clearKa();return}
        clearKa();
        ttsUtter=null;
        if(onEnd)onEnd();
        if(err!=='interrupted'&&err!=='canceled'&&(err==='synthesis-failed'||err==='synthesis-unavailable'||err==='not-allowed')){
          if(typeof toast==='function')toast('Speech is unavailable on this browser right now');
        }
      };
      try{speechSynthesis.speak(u)}catch(_){clearKa();if(onEnd)onEnd()}
    }
    next();
  };
  const waitVoices=()=>{
    const vs=speechSynthesis.getVoices()||[];
    if(vs.length){startQueue();return}
    let done=false;
    const go=()=>{if(done)return;done=true;startQueue()};
    try{speechSynthesis.addEventListener('voiceschanged',go,{once:true})}catch(_){speechSynthesis.onvoiceschanged=go}
    setTimeout(go,350);
  };
  const gap=Math.max(0,90-(Date.now()-ttsCancelAt));
  if(gap)setTimeout(waitVoices,gap);
  else waitVoices();
}
async function fetchGeminiTtsAudio(chunkText,voiceName,isPrefetch=false){
  const cKey=`${voiceName}|${chunkText}`;
  const cachedPcm=ttsPcmCache.get(cKey);
  if(cachedPcm){cacheTtsPcm(cKey,cachedPcm);return cachedPcm}
  const primary=(S.tts.ttsModel||'gemini-3.8-flash-lite-tts').trim();
  const dedup=[...new Set([primary,'gemini-3.8-flash-lite-tts','gemini-2.5-flash-preview-tts'].filter(Boolean))];
  const models=dedup.filter(m=>!failedTtsModels.has(m));
  if(!models.length)models.push(primary);
  const timeoutMs=isPrefetch?4800:7500;
  for(const m of models){
    const ac=typeof AbortController!=='undefined'?new AbortController():null;
    if(ac)activeTtsAborts.add(ac);
    const tid=ac?setTimeout(()=>ac.abort(),timeoutMs):null;
    try{
      const endpoint=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(cfg.key.trim())}`;
      const res=await fetch(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},
        signal:ac?ac.signal:undefined,
        body:JSON.stringify({
          contents:[{parts:[{text:chunkText}]}],
          generationConfig:{
            responseModalities:['AUDIO'],
            speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName}}}
          }
        })
      });
      if(!res.ok){
        if(res.status===404||res.status===400)failedTtsModels.add(m);
        continue;
      }
      const j=await res.json();
      const b64=j?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if(!b64)continue;
      const entry={f32:pcmToFloat32(b64),sampleRate:24000,b64,cKey};
      cacheTtsPcm(cKey,entry);
      return entry;
    }catch(err){
      if(ac&&ac.signal.aborted&&window.sfLogBgError)sfLogBgError('tts-abort',err);
    }
    finally{
      if(tid)clearTimeout(tid);
      if(ac)activeTtsAborts.delete(ac);
    }
  }
  throw new Error('TTS_FAST_FALLBACK');
}
async function playTtsEntryGapless(entry,rate,seq){
  const AudioCtx=window.AudioContext||window.webkitAudioContext;
  if(AudioCtx&&entry&&entry.f32&&entry.f32.length){
    try{
      if(!ttsAudioCtx)ttsAudioCtx=new AudioCtx();
      if(ttsAudioCtx.state==='suspended')await ttsAudioCtx.resume();
      if(seq!==ttsSeq)return;
      const buf=ttsAudioCtx.createBuffer(1,entry.f32.length,entry.sampleRate||24000);
      buf.copyToChannel(entry.f32,0);
      await new Promise(resolve=>{
        const src=ttsAudioCtx.createBufferSource();
        src.buffer=buf;
        src.playbackRate.value=rate;
        src.connect(ttsAudioCtx.destination);
        curTtsSource=src;
        src.onended=()=>{if(curTtsSource===src)curTtsSource=null;try{src.disconnect()}catch(_){}resolve()};
        src.start(0);
      });
      return;
    }catch(_){}
  }
  // Fallback to HTMLAudioElement if WebAudio unavailable
  let url=ttsCache.get(entry.cKey);
  if(!url){url=URL.createObjectURL(pcmToWavBlob(entry.b64,entry.sampleRate||24000));cacheTtsUrl(entry.cKey,url)}
  await new Promise((resolve,reject)=>{
    curAudioUrl=url;
    curAudio=new Audio(url);
    curAudio.playbackRate=rate;
    curAudio.onended=()=>{curAudio=null;curAudioUrl='';resolve()};
    curAudio.onerror=err=>{curAudio=null;curAudioUrl='';reject(err)};
    curAudio.play().catch(reject);
  });
}
let lastTtsExport=null;
async function exportSpokenAudio(text,langHint){
  const sample=String(text||'Accurate vital signs give clinicians an early picture of patient stability.').slice(0,400);
  const lang=langHint||detectLang(sample);
  if(hasGeminiKey()){
    const voiceName=lang.startsWith('fr')?(S.tts.gemFr||'Kore'):(S.tts.gemEn||'Aoede');
    const entry=await fetchGeminiTtsAudio(sample,voiceName,false);
    const blob=pcmToWavBlob(entry.b64,entry.sampleRate||24000);
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;a.download='study-forge-voice.wav';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),4000);
    lastTtsExport={engine:'gemini',voice:voiceName};
    return lastTtsExport;
  }
  await speakText(sample,lang);
  lastTtsExport={engine:'browser',voice:(pickBrowserVoice(lang)||{}).name||'best available'};
  return lastTtsExport;
}
async function speakText(text,langHint,onEnd){
  if(!text){if(onEnd)onEnd();return}
  unlockTTS();
  stopTTS();
  const seq=ttsSeq;
  const lang=langHint||detectLang(text);
  const rate=Math.max(0.7,Math.min(2.0,S.tts.rate||1.05));
  const useGemini=(S.tts.engine==='gemini'||(!S.tts.engine&&hasGeminiKey()))&&hasGeminiKey();
  if(useGemini){
    const voiceName=lang.startsWith('fr')?(S.tts.gemFr||'Kore'):(S.tts.gemEn||'Aoede');
    const chunks=chunkSpeechText(String(text).slice(0,1200),220,95);
    if(chunks.length){
      try{
        let nextPromise=fetchGeminiTtsAudio(chunks[0],voiceName,false);
        for(let i=0;i<chunks.length;i++){
          const entry=await nextPromise;
          if(seq!==ttsSeq)return;
          if(i+1<chunks.length)nextPromise=fetchGeminiTtsAudio(chunks[i+1],voiceName,true).catch(()=>null);
          if(!entry)throw new Error('NO_CHUNK');
          await playTtsEntryGapless(entry,rate,seq);
          if(seq!==ttsSeq)return;
        }
        if(onEnd)onEnd();
        return;
      }catch(e){
        if(seq!==ttsSeq)return;
      }
    }
  }
  if(seq===ttsSeq)speakBrowser(text,lang,onEnd,seq);
}
if(window.speechSynthesis){
  try{speechSynthesis.getVoices()}catch(_){}
  speechSynthesis.onvoiceschanged=()=>{
    voicePickCache.clear();
    const vs=speechSynthesis.getVoices()||[];
    const sig=vs.length+':'+(vs[0]?vs[0].name:'');
    if(sig===_lastVoiceSig)return;
    _lastVoiceSig=sig;
    if(typeof sec!=='undefined'&&sec=='settings'&&typeof renderBg==='function')renderBg();
  };
}

// ==================== AI HD EAR (MEDIARECORDER -> GEMINI AUDIO) ====================
let hdRec=null, hdChunks=[], hdStream=null;
async function startHDEar(){
  hdStream=await navigator.mediaDevices.getUserMedia({audio:true});
  hdChunks=[];
  hdRec=new MediaRecorder(hdStream);
  hdRec.ondataavailable=e=>{if(e.data.size)hdChunks.push(e.data)};
  hdRec.start();
}
function stopHDEar(){
  return new Promise(resolve=>{
    if(!hdRec){resolve(null);return}
    hdRec.onstop=async()=>{
      const mime=hdRec.mimeType||'audio/webm';
      const blob=new Blob(hdChunks,{type:mime});
      if(hdStream){hdStream.getTracks().forEach(t=>t.stop());hdStream=null}
      hdRec=null;hdChunks=[];
      const b64=await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(blob)});
      resolve({mime,data:b64});
    };
    hdRec.stop();
  });
}
function abortHDEar(){
  if(hdRec){try{hdRec.onstop=null;hdRec.ondataavailable=null;if(hdRec.state!=='inactive')hdRec.stop()}catch(_){}hdRec=null}
  hdChunks=[];
  if(hdStream){try{hdStream.getTracks().forEach(t=>t.stop())}catch(_){}hdStream=null}
}

// ==================== SECURITY: PIN & AES-GCM ====================
let locked=!!S.sec.pinHash, pinErr='';
async function sha256(str){
  const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function encryptBackup(jsonStr,pass){
  const enc=new TextEncoder(),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const km=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:100000,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['encrypt']);
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(jsonStr)));
  const b64=u=>{let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)};
  return JSON.stringify({sfenc:1,salt:b64(salt),iv:b64(iv),ct:b64(ct)});
}
async function decryptBackup(raw,pass){
  const o=JSON.parse(raw),ub=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const km=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:ub(o.salt),iterations:100000,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['decrypt']);
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:ub(o.iv)},key,ub(o.ct));
  return new TextDecoder().decode(pt);
}

// ==================== UNIFIED ANKI WORD DATABASE ====================
const LVL_LBL={1:'L1 · Learning',2:'L2 · Developing',3:'L3 · Familiar',4:'L4 · Mastered'};
const LVL_CLS={1:'err',2:'warn',3:'info',4:'ok'};
function addWord(word,lang='en',src='Own Entry',note=''){
  const clean=String(word||'').trim().replace(/^[^a-zA-ZÀ-ÿ]+|[^a-zA-ZÀ-ÿ'-]+$/g,'');
  if(clean.length<2)return null;
  const k=normWord(clean);
  let ex=S.words.find(x=>normWord(x.word)==k);
  if(ex){
    if(src=='Own Entry')ex.src='Own Entry';
    if(note&&!ex.note)ex.note=note;
    ex.lastSeen=Date.now();save();
    if(window.SFBus)SFBus.emit('words:changed',{word:ex.word});
    return ex;
  }
  ex={id:rid(),word:clean,lang:lang||detectLang(clean),note:String(note||'').trim(),src,r:35,w:35,c:40,lvl:1,ease:2.5,int:0,reps:0,due:0,misses:src=='Coach'?1:0,lastSeen:Date.now()};
  ex.lvl=computeWordLvl(ex);
  S.words.push(ex);save();
  if(window.SFBus)SFBus.emit('words:changed',{word:ex.word});
  return ex;
}
function rateWordSpaced(w,q){
  // q: 1=Again, 2=Hard, 3=Good, 4=Easy
  const now=Date.now(),D=864e5;
  const target=q==1?20:q==2?50:q==3?80:98;
  w.r=Math.round(w.r*0.6+target*0.4);
  w.w=Math.round(w.w*0.6+target*0.4);
  w.c=Math.round(w.c*0.6+target*0.4);
  if(q==1){w.reps=0;w.int=0;w.misses=(w.misses||0)+1;w.ease=Math.max(1.3,w.ease-.2);w.due=now+6e5}
  else{
    w.reps++;
    w.int=w.reps==1?(q==4?4:1):w.reps==2?(q==2?3:q==4?8:6):Math.max(1,Math.round(w.int*w.ease*(q==2?.8:q==4?1.3:1)));
    w.ease=Math.max(1.3,w.ease+(q==4?.15:q==2?-.15:0));
    w.due=now+w.int*D;
  }
  w.lvl=computeWordLvl(w);w.lastSeen=now;save();
  if(window.SFBus)SFBus.emit('words:changed',{word:w.word,q});
}
function updateWordMetric(word,metric,score){
  const k=normWord(word);
  let ex=S.words.find(x=>normWord(x.word)==k)||addWord(word,detectLang(word),'Coach');
  if(!ex)return;
  ex[metric]=Math.round((ex[metric]||40)*0.6+score*0.4);
  if(score<50){ex.misses=(ex.misses||0)+1;ex.due=0}
  ex.lvl=computeWordLvl(ex);ex.lastSeen=Date.now();save();
  if(window.SFBus)SFBus.emit('words:changed',{word:ex.word});
}
function sortedWords(lvlFilter='all'){
  const now=Date.now();
  let list=S.words.slice().sort((a,b)=>{
    const ad=a.due<=now?0:1, bd=b.due<=now?0:1;
    if(ad!=bd)return ad-bd;
    if(a.lvl!=b.lvl)return a.lvl-b.lvl;
    return (a.src=='Own Entry'?0:1)-(b.src=='Own Entry'?0:1);
  });
  if(lvlFilter!='all')list=list.filter(w=>w.lvl==+lvlFilter);
  return list;
}

// ==================== BILINGUAL I18N (EN / FR) ====================
const I18N={
  en:{
    hub:'Home',today:'Today',matrix:'Decision Matrix',calendar:'Calendar',
    study:'Study',tracking:'Tracking',read:'Reading',journal:'Journal',mind:'Mind',plan:'Plan & Goals',settings:'Settings',
    briefing:'Briefing',briefToday:'Today',briefJobs:'Jobs',review:'Flashcard Review',notes:'Notes',problems:'Problems',qm:'Test',add:'Add Card',anat:'Models',labs:'Labs',lib:'Library',cardsOnly:'Library',library:'Library',importSub:'Import',
    goals:'Goals',wins:'Deliberate Record',screentime:'Screen Time',finance:'Finance',finBudget:'Budget & Cash',finInvest:'Investments & Market',finResearch:'Research & Recommendations',finAuto:'Autonomous Fund & Security',consistency:'Consistency & Streaks',
    reader:'Reader',books:'Book Log',write:'Journal',daily:'Literature',recaps:'Recaps & Remember When',
    words:'Database',wordhunt:'Word Hunt',coach:'Speak & Read Coach',eye:'Eye Training',focus:'Focus & Memory',
    cal:'Calendar',grades:'Grades & GPA',
    program:'Program',yearLbl:'Year',classLbl:'Class',course:'Class',unitModLbl:'Unit / Module',unit:'Unit / Module',all:'All',
    confPrompt:'How confident are you before flipping?',confMeter:'Confidence Meter',yourAns:'Your Answer',low:'Low',med:'Medium',high:'High',
    showAns:'Show Answer',interleave:'Interleave',
    whyPrompt:'Elaborative interrogation: Why is this true or how does it apply clinically?',
    leechWarn:'Leech detected (4+ lapses). Rewrite it, add a mnemonic, or split into two smaller cards.',
    fullscreen:'Full Screen',exitFullscreen:'Exit Full Screen',osFullscreen:'Browser Full Screen',
    hideControls:'Hide UI',showControls:'Options',options:'Aa / Options',
    highlights:'Highlights',listen:'Listen',stop:'Stop',addHighlight:'+ Highlight',
    addWordDb:'+ Word DB',toJournal:'→ Journal',toFlashcard:'→ Card',
    shelf:'Shelf',finishSession:'Finish',reflow:'Reflow',origPdf:'Original Layout',origLayout:'Original Layout',contScroll:'Continuous Scroll',singlePage:'Single Page',
    font:'Font',tint:'Tint',size:'Size',lineHeight:'Line Height',letterSpace:'Letter Spacing',
    wordSpace:'Word Spacing',pageWidth:'Width',pdfZoom:'PDF Zoom',voiceSpeed:'Voice Speed',
    narrow:'Narrow',comfort:'Comfort',wide:'Wide',full:'Full',
    paper:'Paper',cream:'Cream',softBlue:'Soft Blue',dark:'Dark',
    fsFallback:'Viewport full screen active (native browser fullscreen unavailable on this device).',
    resetLeech:'Reset Leech',editCard:'Edit',save:'Save',cancel:'Cancel',
    focusedLeech:'Focused Leech Review',exitFocus:'Exit Focus',
    examPrep:'Upcoming Exam Prep',filterStudy:'Filter & Study',
    calibration:'Confidence Calibration',autoDetectLang:'Auto-detect TTS language from text',
    viewWins:'Open Deliberate Record →',toGoal:'→ Goal',toCal:'→ Calendar',
    addToDb:'+ Word DB',toCard:'→ Card',close:'Close'
  },
  fr:{
    hub:'Accueil',today:'Aujourd’hui',matrix:'Matrice',calendar:'Calendrier',
    study:'Études',tracking:'Suivi',read:'Lecture',journal:'Journal',mind:'Esprit',plan:'Plan et objectifs',settings:'Paramètres',
    briefing:'Briefing',briefToday:'Aujourd’hui',briefJobs:'Emplois',review:'Révision',notes:'Notes',problems:'Problèmes',qm:'Test',add:'Ajouter',anat:'Modèles',labs:'Labos',lib:'Bibliothèque',cardsOnly:'Bibliothèque',library:'Bibliothèque',importSub:'Importer',
    goals:'Objectifs',wins:'Carnet de progrès',screentime:'Temps d’écran',finance:'Finances',finBudget:'Budget et liquidités',finInvest:'Investissements et marché',finResearch:'Recherche et recommandations',finAuto:'Fonds autonome & Sécurité',consistency:'Régularité et séries',
    reader:'Lecteur',books:'Carnet de lecture',write:'Journal',daily:'Littérature',recaps:'Bilans et souvenirs',
    words:'Base de mots',wordhunt:'Chasse aux mots',coach:'Coach oral et lecture',eye:'Entraînement visuel',focus:'Focus et mémoire',
    cal:'Calendrier',grades:'Notes et GPA',
    program:'Programme',yearLbl:'Année',classLbl:'Cours',course:'Cours',unitModLbl:'Unité / Module',unit:'Unité / Module',all:'Tous',
    confPrompt:'Quel est votre niveau de confiance avant de retourner ?',confMeter:'Indice de confiance',yourAns:'Votre réponse',low:'Faible',med:'Moyen',high:'Élevé',
    showAns:'Afficher la réponse',interleave:'Mélanger',
    whyPrompt:'Interrogation élaborative : pourquoi est-ce vrai ou comment l’appliquer en clinique ?',
    leechWarn:'Carte « sangsue » détectée (4+ oublis). Reformulez-la, ajoutez un moyen mnémotechnique ou divisez-la.',
    fullscreen:'Plein écran',exitFullscreen:'Quitter plein écran',osFullscreen:'Plein écran navigateur',
    hideControls:'Masquer UI',showControls:'Options',options:'Aa / Options',
    highlights:'Surlignages',listen:'Écouter',stop:'Arrêter',addHighlight:'+ Surligner',
    addWordDb:'+ Base de mots',toJournal:'→ Journal',toFlashcard:'→ Carte',
    shelf:'Étagère',finishSession:'Terminer',reflow:'Reflow',origPdf:'Mise en page originale',origLayout:'Mise en page originale',contScroll:'Défilement continu',singlePage:'Page unique',
    font:'Police',tint:'Teinte',size:'Taille',lineHeight:'Interligne',letterSpace:'Esp. lettres',
    wordSpace:'Esp. mots',pageWidth:'Largeur',pdfZoom:'Zoom PDF',voiceSpeed:'Vitesse voix',
    narrow:'Étroite',comfort:'Confort',wide:'Large',full:'Pleine',
    paper:'Papier',cream:'Crème',softBlue:'Bleu doux',dark:'Sombre',
    fsFallback:'Mode plein écran intégré actif (plein écran navigateur indisponible sur cet appareil).',
    resetLeech:'Réinitialiser',editCard:'Modifier',save:'Enregistrer',cancel:'Annuler',
    focusedLeech:'Révision ciblée (sangsue)',exitFocus:'Quitter le focus',
    examPrep:'Préparation d’examen à venir',filterStudy:'Filtrer et étudier',
    calibration:'Calibration de confiance',autoDetectLang:'Détecter automatiquement la langue TTS',
    viewWins:'Ouvrir le carnet de progrès →',toGoal:'→ Objectif',toCal:'→ Calendrier',
    addToDb:'+ Base de mots',toCard:'→ Carte',close:'Fermer'
  }
};
const tr=k=>(I18N[S.uiLang||'en']&&I18N[S.uiLang||'en'][k])||I18N.en[k]||k;
function applyLangAttr(){document.documentElement.lang=(S.uiLang=='fr'?'fr':'en')}

let fProg='All', fYear='All', fCourse='All', fUnit='All', interleaveMode=false, curConf='', whyNote='';
function allStudyHierEntries(){
  const out=[];
  (S.cards||[]).forEach(c=>out.push({program:c.program||'General',year:c.year||'Year 1',course:c.course||c.deck||'General',unit:c.unit||'Unit 1'}));
  (S.studyUnits||[]).forEach(u=>out.push({program:u.program||'General',year:u.year||'Year 1',course:u.course||'General',unit:u.unit||'Unit 1'}));
  (S.lib||[]).forEach(d=>{if(d&&(d.program||d.year||d.course||d.unit))out.push({program:d.program||'General',year:d.year||'Year 1',course:d.course||'General',unit:d.unit||'Unit 1'})});
  return out;
}
const progList=()=>[...new Set(allStudyHierEntries().map(c=>c.program))].sort();
const yearList=()=>[...new Set(allStudyHierEntries().filter(c=>fProg=='All'||c.program==fProg).map(c=>c.year))].sort();
const courseList=()=>[...new Set([
  ...allStudyHierEntries().filter(c=>(fProg=='All'||c.program==fProg)&&(fYear=='All'||c.year==fYear)).map(c=>c.course),
  ...((S.plan&&S.plan.courses)||[]).map(x=>x.name).filter(Boolean)
])].sort();
const unitList=()=>[...new Set(allStudyHierEntries().filter(c=>(fProg=='All'||c.program==fProg)&&(fYear=='All'||c.year==fYear)&&(fCourse=='All'||c.course==fCourse)).map(c=>c.unit))].sort();
function matchHier(c){
  if(interleaveMode)return true;
  if(fProg!='All'&&(c.program||'General')!=fProg)return false;
  if(fYear!='All'&&(c.year||'Year 1')!=fYear)return false;
  if(fCourse!='All'&&(c.course||c.deck||'General')!=fCourse)return false;
  if(fUnit!='All'&&(c.unit||'Unit 1')!=fUnit)return false;
  return true;
}
function hierBarHTML(){
  const picked=v=>v&&v!=='All';
  return `<div class="hier-bar">
    <select data-hfilt="prog"><option value="All">${tr('program')}: ${tr('all')}</option>${progList().map(x=>`<option${x==fProg?' selected':''}>${esc(x)}</option>`).join('')}</select>
    ${picked(fProg)?`<select data-hfilt="year"><option value="All">${tr('yearLbl')}: ${tr('all')}</option>${yearList().map(x=>`<option${x==fYear?' selected':''}>${esc(x)}</option>`).join('')}</select>`:''}
    ${picked(fProg)&&picked(fYear)?`<select data-hfilt="course"><option value="All">${tr('classLbl')}: ${tr('all')}</option>${courseList().map(x=>`<option${x==fCourse?' selected':''}>${esc(x)}</option>`).join('')}</select>`:''}
    ${picked(fProg)&&picked(fYear)&&picked(fCourse)?`<select data-hfilt="unit"><option value="All">${tr('unitModLbl')}: ${tr('all')}</option>${unitList().map(x=>`<option${x==fUnit?' selected':''}>${esc(x)}</option>`).join('')}</select>`:''}
  </div>`;
}

// ==================== BOOK STATS & ACCOMPLISHMENTS ====================
function bookStats(){
  const L=b=>b.log||[],fin=S.books.filter(b=>b.st=='done');
  const days=new Set([...S.books.flatMap(b=>L(b).map(x=>x.d)),...S.sessions.filter(s=>s.kind=='Reading').map(s=>s.d)]);
  let streak=0,d=today();if(!days.has(d))d=addDays(d,-1);while(days.has(d)){streak++;d=addDays(d,-1)}
  return {n:fin.length,pages:S.books.reduce((a,b)=>a+(+b.page||0),0),min:S.books.reduce((a,b)=>a+L(b).reduce((s,x)=>s+(x.m||0),0),0),streak};
}
function ACH(){
  const B=bookStats(),mw=S.words.filter(w=>w.lvl==4).length,rv=Object.values(S.mind.rev).reduce((a,n)=>a+n,0),je=S.mind.journal.length;
  const R=(id,ic,t,d,v,goal,unit)=>({id,ic,t,d,done:v>=goal,p:`${Math.min(v,goal)}/${goal} ${unit}`});
  return [
    R('b1','📖','First book finished','Finish one physical book',B.n,1,'book'),
    R('b5','📚','Bookworm','Finish 5 books',B.n,5,'books'),
    R('b12','🏛️','Shelf builder','Finish 12 books',B.n,12,'books'),
    R('p500','📄','500 pages','Read 500 pages',B.pages,500,'pages'),
    R('p2500','🗻','2,500 pages','Read 2,500 pages',B.pages,2500,'pages'),
    R('m600','⏱️','Ten hours','Log 10 hours of reading',B.min,600,'min'),
    R('s3','🔥','3-day streak','Read 3 days in a row',B.streak,3,'days'),
    R('s7','⚡','7-day streak','Read 7 days in a row',B.streak,7,'days'),
    R('j7','✍️','Journal habit','Save 7 journal entries',je,7,'entries'),
    R('j30','🪶','Thirty entries','Save 30 journal entries',je,30,'entries'),
    R('w25','🔤','25 words mastered','Reach level 4 on 25 words',mw,25,'words'),
    R('r100','🧠','100 reviews','Review 100 cards',rv,100,'reviews')
  ];
}
function checkAch(inFlush){ // Silent milestones: quietly logged without gamified popups
  let n=0;ACH().forEach(x=>{if(x.done&&!S.mind.badges[x.id]){S.mind.badges[x.id]=today();n++}});
  if(n&&!inFlush)save();
}
function toast(m,dest){
  let o=$('toast');
  if(!o){o=document.createElement('div');o.id='toast';o.className='notice ok';document.body.appendChild(o)}
  o.textContent=m;
  o.onclick=null;
  o.style.cursor='';
  o.removeAttribute('role');
  o.removeAttribute('tabindex');
  const go=dest&&typeof dest==='object'?dest:null;
  if(go&&(go.g||go.action||go.openId)){
    o.style.cursor='pointer';
    o.setAttribute('role','button');
    o.setAttribute('tabindex','0');
    o.onclick=()=>{
      o.remove();
      try{
        if(go.action&&window.SFBrain&&SFBrain.executeAction){SFBrain.executeAction(go.action);return}
        if(go.openId&&typeof ACTIONS!=='undefined'&&ACTIONS.libopenote){
          ACTIONS.libopenote({dataset:{id:go.openId}});
          return;
        }
        if(go.g&&typeof setRoute==='function')setRoute(go.g,go.s||'');
      }catch(_){}
    };
  }
  clearTimeout(o._t);
  o._t=setTimeout(()=>o.remove(),go?5500:3500);
}
