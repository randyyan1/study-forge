// ==================== BRIEFING, JOB LINKS & PROFILES ====================
(()=>{
  const data=()=>{
    const b=S.briefing=S.briefing||{};
    b.links=b.links||{};b.jobs=Array.isArray(b.jobs)?b.jobs:[];
    b.accounts=b.accounts&&typeof b.accounts==='object'?b.accounts:{};
    b.query=b.query||'';b.place=b.place||'';
    b.radiusKm=Math.max(10,Math.min(120,+b.radiusKm||40));
    b.preferences=b.preferences||{};
    ['skills','schedule','minPay','remote','resume','resumeDraft','currentJob','currentPay'].forEach(k=>{b.preferences[k]=b.preferences[k]||''});
    b.results=Array.isArray(b.results)?b.results:[];
    b.resumeHistory=Array.isArray(b.resumeHistory)?b.resumeHistory:[];
    return b;
  };
  const SITES={linkedin:'LinkedIn',indeed:'Indeed',instagram:'Instagram'};
  const LOGIN={linkedin:'https://www.linkedin.com/login',indeed:'https://secure.indeed.com/auth',instagram:'https://www.instagram.com/accounts/login/'};
  const CRIT=[['fit','Fit',3],['schedule','Works with school',3],['pay','Pay',2],['commute','Commute',1]];
  const kmBetween=(a,b,c,d)=>{
    const toR=x=>x*Math.PI/180,R=6371;
    const dLat=toR(c-a),dLon=toR(d-b);
    const s=Math.sin(dLat/2)**2+Math.cos(toR(a))*Math.cos(toR(c))*Math.sin(dLon/2)**2;
    return 2*R*Math.asin(Math.min(1,Math.sqrt(s)));
  };
  const jsonp=(url,cbName='cb')=>new Promise((resolve,reject)=>{
    if(typeof document==='undefined'){reject(new Error('no document'));return}
    const name='sfjb_'+Math.random().toString(36).slice(2);
    const s=document.createElement('script');
    const timer=setTimeout(()=>{cleanup();reject(new Error('timeout'))},8000);
    const cleanup=()=>{clearTimeout(timer);try{delete window[name]}catch(_){window[name]=undefined}if(s.parentNode)s.parentNode.removeChild(s)};
    window[name]=data=>{cleanup();resolve(data)};
    s.onerror=()=>{cleanup();reject(new Error('jsonp'))};
    s.src=url+(url.includes('?')?'&':'?')+'json.wrf='+name;
    document.head.appendChild(s);
  });
  const fetchText=async url=>{
    const local=(location.protocol!=='file:'&&location.origin)?[location.origin+'/job-proxy?url='+encodeURIComponent(url)]:[];
    const token=(typeof localStorage!=='undefined'&&localStorage.getItem('sf-stok'))||'';
    const relay=(location.protocol!=='file:'&&location.origin)?[location.origin+'/sf-cloud?mode=jobproxy&t='+encodeURIComponent(token)+'&url='+encodeURIComponent(url)]:[];
    // Public relays are not used: they were unreliable and would see every search.
    const tries=[...local,...relay,url];
    for(const href of tries){
      const stop=typeof AbortController!=='undefined'?new AbortController():null;
      const timer=stop?setTimeout(()=>stop.abort(),12000):0;
      try{
        const r=await fetch(href,Object.assign({credentials:'omit'},stop?{signal:stop.signal}:{}));
        if(!r.ok)continue;
        let t=await r.text();
        if(t&&t.trim().startsWith('{')&&/"contents"\s*:/.test(t.slice(0,80))){
          try{const wrapped=JSON.parse(t); if(wrapped&&wrapped.contents)t=String(wrapped.contents)}catch(_){}
        }
        if(t&&/^\s*\{/.test(t)&&/"err"\s*:/.test(t.slice(0,120)))continue;
        if(t&&t.length>80&&!/error code:|Internal Server Error|Request Timeout|keyless_legacy|Oops/i.test(t.slice(0,180)))return t;
      }catch(_){}finally{clearTimeout(timer)}
    }
    return '';
  };
  const PROV={ontario:'ON',quebec:'QC','british columbia':'BC',alberta:'AB',manitoba:'MB',saskatchewan:'SK','nova scotia':'NS','new brunswick':'NB','newfoundland and labrador':'NL','prince edward island':'PE',yukon:'YT','northwest territories':'NT',nunavut:'NU'};
  const provCode=raw=>{
    const s=String(raw||'').trim();
    if(/^[A-Z]{2}$/i.test(s))return s.toUpperCase();
    return PROV[s.toLowerCase()]||s;
  };
  const parseJobSearchHtml=html=>{
    const out=[],src=String(html||'');
    const re=/<article id="article-(\d+)"[\s\S]*?<\/article>/gi;
    let m;
    while((m=re.exec(src))){
      const block=m[0];
      const plain=s=>String(s||'').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
      const title=plain((block.match(/class="noctitle">([\s\S]*?)<\/span>/i)||[])[1]||'');
      const org=plain((block.match(/<li class="business">([\s\S]*?)<\/li>/i)||[])[1]||'');
      const loc=((block.match(/<li class="location">([\s\S]*?)<\/li>/i)||[])[1]||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().replace(/^Location\s*/i,'').trim();
      const sal=((block.match(/<li class="salary">([\s\S]*?)<\/li>/i)||[])[1]||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').replace(/^Salary\s*/i,'').trim();
      const path=((block.match(/href="(\/jobsearch\/jobposting\/\d+)/i)||[])[1]||'');
      if(!title||!path)continue;
      out.push({title,org,location:loc,pay:sal,url:'https://www.jobbank.gc.ca'+path,source:'radius'});
    }
    return out;
  };
  const dayKey=()=>typeof today==='function'?today():new Date().toISOString().slice(0,10);
  const lifeSignals=()=>{
    const blend=(window.SFJournalChat&&SFJournalChat.model&&SFJournalChat.model().jobBlend)||{windowDays:90,minDays:5,minMentions:8};
    const start=typeof addDays==='function'?addDays(dayKey(), -((blend.windowDays||90)-1)):dayKey();
    const entries=((S.mind&&S.mind.journal)||[]).filter(j=>j&&j.d&&j.d>=start);
    const themes=[
      {id:'driving',query:'driver',hobby:/\b(driv(?:e|ing)|behind the wheel|the road)\b/i,work:/\b((driving|driver|delivery) (job|work|shift)|paid to drive|looking for driving)\b/i,job:/\bdriver|driving|delivery|courier|chauffeur\b/i},
      {id:'kitchen',query:'cook',hobby:/\b(cook|cooking|kitchen)\b/i,work:/\b((cook|chef|kitchen) (job|work|shift))\b/i,job:/\bcook|chef|kitchen\b/i}
    ];
    const out={themes:[],work:null,hobby:null};
    themes.forEach(th=>{
      let mentions=0, workMentions=0; const days=new Set(), workDays=new Set();
      entries.forEach(j=>{
        const txt=String(j.txt||'');
        if(th.hobby.test(txt)||th.work.test(txt)){mentions++; days.add(j.d)}
        if(th.work.test(txt)){workMentions++; workDays.add(j.d)}
      });
      const row={id:th.id,query:th.query,job:th.job,mentions,days:days.size,workMentions,workDays:workDays.size,ready:days.size>=(blend.minDays||5)&&mentions>=(blend.minMentions||8),workReady:workDays.size>=(blend.minDays||5)&&workMentions>=(blend.minMentions||8)};
      out.themes.push(row);
      if(row.workReady&&!out.work)out.work=row;
      if(row.ready&&!out.hobby)out.hobby=row;
    });
    const nn=window.SFNeuralNet&&SFNeuralNet.getSummary?SFNeuralNet.getSummary():null;
    const matrix=!window.__sfMatrixBuilding&&window.SFBrain&&SFBrain.getMatrix?SFBrain.getMatrix():null;
    out.blendScore=((nn&&nn.expectedRecall)||0.55)+((matrix&&matrix.quads&&matrix.quads.do&&matrix.quads.do.length)?0.08:0);
    return out;
  };
  const jobDomain=()=>{
    const text=profileText().toLowerCase();
    const job=String((data().preferences&&data().preferences.currentJob)||'').toLowerCase();
    const sig=resumeSignals(text+' '+job);
    if(sig.nursing||sig.psw||sig.care||sig.hospital)return 'care';
    if(/student|year\s*\d|program|course/.test(text) || /student/.test(job))return 'student';
    if(job && !/student/.test(job))return job.split(/\s+/)[0];
    return '';
  };
  // A nursing student cannot apply to RN/RPN posts. Keep the catalog pay floor unless the user sets a minimum.
  const LICENSED=/\b(rn|rpn|lpn|registered (practical )?nurse|licensed practical nurse|staff nurse|clinic nurse|nurse practitioner|charge nurse|nurse manager|clinical nurse educator|licensed nursing assistant|nursing supervisor|director of nursing|infirmi[eè]re? (autoris[ée]e?|auxiliaire|praticienne?))\b/i;
  const NEEDS_LICENCE=/\b(registered (practical )?nurse|licensed practical nurse|rn|rpn|lpn|nurse practitioner|staff nurse|charge nurse|clinic nurse|nurse manager|clinical nurse educator|licensed nursing assistant|nursing supervisor|director of nursing|nursing|nurses?|infirmi[eè]re?s?)\b/i;
  const STUDENT_OK=/personal support|\bpsw\b|care aide|health ?care aide|nurs(?:e'?s?|ing) aide|orderly|\bporters?\b|patient (care|transport|attendant)|\battendants?\b|nursing student|student nurse|[ée]tudiante?\s+infirmi[eè]re?|\bextern(?:ships?|ats?|e?s?)?\b|pr[ée]pos[ée]e?|aide[- ]soignant|\bcaregivers?\b|\b(?:home|community|residential|disability|mental health) support worker|\bmental health worker|\b(?:laboratory|lab|pharmacy|research|rehabilitation|physiotherapy|medical office|medical administrative|dietary) (?:assistant|aide)|\b(?:ward|unit|medical) clerk/i;
  const STUDENT_AIDE=/nurs(?:e'?s?|ing) aides?/i;
  // RN/RPN/LPN in a student title can name supervision or a pathway, not the posting's own licence.
  const licenceAsContext=title=>String(title||'').replace(/\b(?:rn|rpn|lpn)\b[\s,;:/\-–—]*supervis(?:ion|ed|or)\b|\b(?:pathway|path)\s+to\s+(?:an?\s+)?(?:rn|rpn|lpn)\b|\b(?:under|supervised by|reports? to)\s+(?:an?\s+)?(?:rn|rpn|lpn)\b/gi,' ');
  const STUDENT_JOB=/\b(student|[ée]tudiante?)\b/i;
  const nursingProgram=()=>{
    const ctx=collectJobContext();
    return /\bnursing\b|sciences infirmi/i.test([ctx.program].concat(ctx.programs||[]).join(' '));
  };
  const isStudentNurse=()=>{
    const p=data().preferences;
    const job=String(p.currentJob||'');
    // Bare rn/lpn/rpn must not clear student mode when the current job is labeled student.
    if(!STUDENT_JOB.test(job)&&LICENSED.test(job))return false;
    const t=[p.resume,p.skills,job,(S.me&&S.me.bg)||''].join(' ');
    if(/nursing student|student nurse|(student|[ée]tudiante?)[^.\n]{0,40}(nurs|infirm|\b(?:rn|rpn|lpn)\b)|(?:nurs|infirm|\b(?:rn|rpn|lpn)\b)[^.\n]{0,40}(student|[ée]tudiante?)/i.test(t))return true;
    return !String(p.resume||'').trim()&&nursingProgram();
  };
  // Field of study to a role a student can hold, with the titles that count as a match.
  const FIELD_ROLES=[
    {study:/\bchemi|\bbiolog|\bbiochem|microbio|\blaborator|\bgenetic/i,query:'laboratory assistant',title:/\blab(?:oratory)?\b|\bchemi|\bbiolog|\bresearch (?:assistant|technician)/i},
    {study:/computer science|software|programming|\bpython\b|javascript|data structure|\balgorithm/i,query:'software developer',title:/software|\bprogrammer|\bdeveloper|\bweb\b|\bdata (?:analyst|entry)|\bIT\b|help ?desk|technical support/i},
    {study:/accounting|\bfinance|econom|\bbusiness|commerce|marketing/i,query:'administrative assistant',title:/account|bookkeep|\bfinanc|\bbank|\badministrative|\boffice\b|marketing|payroll/i},
    {study:/psycholog|social work|sociolog|criminolog/i,query:'community support worker',title:/support worker|social service|\bcommunity|\bcase worker|crisis|mental health/i},
    {study:/education|teaching|pedagog|early childhood/i,query:'tutor',title:/\btutor|\bteach|\beducat|child ?care|\bcamp\b/i},
    {study:/engineer|\bphysics\b|mechanic|electrical/i,query:'engineering technician',title:/engineer|technician|technologist|drafting|\bCAD\b/i},
    {study:/kinesiolog|exercise science|physiotherap|rehabilitat/i,query:'physiotherapy assistant',title:/physio|rehab|kinesiolog|fitness|recreation/i},
    {study:/pharmac/i,query:'pharmacy assistant',title:/pharmac/i},
    {study:/anatomy|physiology|health science|sciences de la sant/i,query:'health care aide',title:/health|\bcare aide|personal support|hospital|\bclinic/i}
  ];
  const fieldRoles=()=>{
    const c=collectJobContext();
    const named=[c.program,(c.programs||[]).join(' '),(c.courses||[]).join(' '),c.background,c.resume,c.skills].join(' ');
    const rank=FIELD_ROLES.map((f,i)=>({f,i,n:(named.match(new RegExp(f.study.source,'gi'))||[]).length})).filter(x=>x.n);
    if(!rank.length&&window.SFTopics)FIELD_ROLES.forEach((f,i)=>{const m=SFTopics.match(f.study);if(m&&m.weight>=0.4)rank.push({f,i,n:m.weight})});
    return rank.sort((a,b)=>b.n-a.n||a.i-b.i).slice(0,2).map(x=>x.f);
  };
  // Postings say "elderly" or "take blood pressure", notes say "dementia" or "preload". Each row joins the two.
  const CONCEPTS=[
    {id:'older',en:'older adults',fr:'personnes âgées',care:1,query:'home support worker',study:/dementia|alzheimer|geront|geriatr|delirium|older adult|\baging\b|\bfalls?\b|frail|mortal|démence/i,post:/elderly|dementia|alzheimer|senior|older adult|long[- ]term care|retirement|personnes âgées|aînés/i},
    {id:'mental',en:'mental health',fr:'santé mentale',care:1,query:'mental health worker',study:/mental health|psychiatr|psycholog|depress|schizophren|bipolar|addiction|substance|anxiety disorder|santé mentale/i,post:/mental health|psychiatr|addiction|crisis intervention|behaviou?ral|santé mentale/i},
    {id:'child',en:'children and families',fr:'enfants et familles',care:1,query:'',study:/pediatr|paediatr|newborn|neonat|infant|matern|obstet|child development|pédiatr/i,post:/\bchild|infant|newborn|pediatric|maternity|famil(?:y|ies) with|enfants/i},
    {id:'vitals',en:'vital signs',fr:'signes vitaux',care:1,query:'',study:/heart|cardi|blood pressure|hypertens|hypotens|vital|preload|afterload|h[ae]modynam|perfusion|arrhythm|\becg\b/i,post:/blood pressure|temperature and pulse|vital signs|cardiac|signes vitaux/i},
    {id:'resp',en:'breathing care',fr:'soins respiratoires',care:1,query:'',study:/respirat|\bcopd\b|asthma|airway|oxygen|pneumon|ventilat|dyspnea/i,post:/oxygen|respirat|ventilator|tracheo/i},
    {id:'skin',en:'skin and mobility',fr:'peau et mobilité',care:1,query:'',study:/wound|pressure (?:injury|ulcer)|skin integrity|mobility|transfer|positioning|\bplaie/i,post:/wound|turn and position|dressings?\b|\blift, turn|pressure (?:injur|ulcer|sore)|mobility/i},
    {id:'meds',en:'medication',fr:'médicaments',care:1,query:'pharmacy assistant',study:/pharmac|medication|\bdrug|\bdose|antibiotic|diuretic|insulin|opioid|anticoag|médicament/i,post:/medication|pharmac|prescription|insulin|médicament/i},
    {id:'infection',en:'infection control',fr:'prévention des infections',care:1,query:'',study:/infection|microbio|steril|aseptic|sepsis|isolation precaution/i,post:/infection|steriliz|disinfect|aseptic/i},
    {id:'neuro',en:'stroke and rehabilitation',fr:'AVC et réadaptation',care:1,query:'',study:/stroke|rehabilitat|spinal cord|brain injury|parkinson|multiple sclerosis|aphasia/i,post:/stroke|rehabilitat|brain injury|physiotherap|parkinson|disabilit/i},
    {id:'palliative',en:'palliative care',fr:'soins palliatifs',care:1,query:'',study:/palliat|hospice|end[- ]of[- ]life|mortal|\bdying\b/i,post:/palliat|hospice|end[- ]of[- ]life|terminally ill/i},
    {id:'nutrition',en:'nutrition',fr:'nutrition',care:1,query:'',study:/nutrition|diabet|dysphagia|enteral|malnutrition/i,post:/special diets?|nutritious|diabet|tube feed|dysphagia/i},
    {id:'lab',en:'laboratory work',fr:'travail de laboratoire',care:0,query:'laboratory assistant',study:/titrat|spectro|chromatograph|assay|specimen|chemical|organic chem|microscop/i,post:/laborator|specimen|samples|reagent|chemical/i},
    {id:'code',en:'programming',fr:'programmation',care:0,query:'software developer',study:/python|javascript|algorithm|data structure|programming|software/i,post:/python|javascript|software|programming|sql\b/i}
  ];
  const studyConcepts=()=>{
    if(!window.SFTopics||!SFTopics.match)return [];
    return CONCEPTS.map(c=>{const m=SFTopics.match(c.study);return m?Object.assign({},c,{weight:m.weight,term:m.term,sources:m.sources}):null}).filter(c=>c&&c.weight>=0.1).sort((a,b)=>b.weight-a.weight);
  };
  // How a posting's own title and duties line up with the current study topics.
  const studyMatch=job=>{
    if(!window.SFTopics)return null;
    const title=String((job&&job.title)||''),text=title+' '+String((job&&job.about)||'');
    const hits=studyConcepts().filter(c=>c.post.test(text));
    const direct=SFTopics.score(title);
    const total=hits.reduce((n,c)=>n+c.weight,0);
    return {score:Math.min(1,(1-Math.exp(-total*0.9))*0.85+direct.score*0.35),hits};
  };
  const matchLine=job=>{
    const m=studyMatch(job);
    if(!m||!m.hits.length)return '';
    const c=m.hits[0],fr=S.uiLang==='fr';
    const more=m.hits.slice(1,3).map(x=>fr?x.fr:x.en);
    return (fr?'Lié à : ':'Involves ')+[fr?c.fr:c.en,...more].join(', ')+'. '+SFTopics.reason(c)+'.';
  };
  const GENERIC_JOB_WORD=/^(?:student|study|course|program|level|service|services|general|public|canada|ottawa|ontario|toronto|montreal|quebec|english|french|working|worker|experience|years?|company|group|centre|center|university|college|school|manager|assistant|support)$/;
  const jobQueries=()=>{
    if(data().query)return [data().query];
    if(!isStudentNurse()){
      const lead=deriveJobQuery();
      return [...new Set([lead,...(lead?fieldRoles().map(f=>f.query):[])].filter(Boolean))].slice(0,3);
    }
    const list=['personal support worker','health care aide','nursing student','porter'];
    if(resumeSignals(profileText()).french)list.push('préposé aux bénéficiaires');
    // What is being studied right now can add up to two more roles.
    studyConcepts().filter(c=>c.query&&c.care).slice(0,2).forEach(c=>{if(!list.includes(c.query))list.push(c.query)});
    return list;
  };
  const payFloor=()=>{
    let s=String(data().preferences.minPay||'').replace(/[^0-9.,]/g,'');
    const comma=s.lastIndexOf(','),dot=s.lastIndexOf('.');
    if(comma>=0&&dot>=0)s=comma>dot?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');
    else if(comma>=0){
      s=s.replace(/,/g,'.');
      const parts=s.split('.');
      if(parts.length>2)s=parts.slice(0,-1).join('')+'.'+parts[parts.length-1];
    }
    const own=parseFloat(s);
    return own>0?{min:own,own:true}:{min:PAY_FLOOR,own:false};
  };
  const deriveJobQuery=()=>{
    const b=data(),sig=resumeSignals(profileText());
    if(b.query)return b.query;
    if(isStudentNurse())return 'personal support worker';
    if(sig.nursing)return 'nurse';
    if(sig.psw)return 'personal support worker';
    if(sig.care||sig.hospital)return 'care aide';
    const current=String((b.preferences&&b.preferences.currentJob)||'').trim();
    if(current&&!STUDENT_JOB.test(current))return current.split(/\s+/).slice(0,3).join(' ');
    // A course or book title is not a job title, so the field of study is turned into a role.
    const field=fieldRoles()[0];
    if(field)return field.query;
    const life=lifeSignals();
    if(life.work&&life.work.workReady&&life.blendScore>=0.5)return life.work.query;
    return '';
  };
  const currentPayHour=()=>{
    const p=data().preferences;
    const raw=p.currentPay||(S.clarify&&S.clarify.pay)||'';
    const typed=parseFloat(String(raw).replace(/[^0-9.]/g,''));
    if(Number.isFinite(typed)&&typed>0)return typed>200?Math.round((typed/2080)*100)/100:typed;
    return 0;
  };
  const jobFitsProfile=job=>{
    const ctx=collectJobContext();
    const text=(profileText()+' '+(ctx.shared||[]).join(' ')+' '+(ctx.connected||[]).join(' ')).toLowerCase();
    const hay=String((job&&job.title)||'')+' '+String((job&&job.org)||'');
    const role=String(data().query||'').trim().toLowerCase();
    if(!role&&isStudentNurse()){
      const title=String((job&&job.title)||'');
      if(STUDENT_AIDE.test(title))return true;
      if(STUDENT_OK.test(title))return !LICENSED.test(licenceAsContext(title));
      return false;
    }
    if(role){
      const hayLow=hay.toLowerCase();
      const words=role.replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>=2);
      const roleWordHits=word=>{
        if(/^(nurse|nurses|nursing)$/.test(word))return /\b(nurse|nurses|nursing|rn|rpn)\b/.test(hayLow);
        const forms=[word];
        if(word.length>3&&/s$/.test(word)&&!/ss$/.test(word))forms.push(word.slice(0,-1));
        else if(word.length>2)forms.push(word+'s');
        return forms.some(form=>new RegExp('\\b'+form.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b').test(hayLow));
      };
      if(words.length&&words.every(roleWordHits))return true;
    }
    const sig=resumeSignals(text);
    if(fieldRoles().some(f=>f.title.test(String((job&&job.title)||''))))return true;
    if(/\b(?:nursery|day ?care|child ?care|lawn care|pet care|car care|skin care|customer care)\b/i.test(hay)&&!/\bnurs(?:e|es|ing)\b|patient|health/i.test(hay))return false;
    if(sig.nursing&&/\bnurs(?:e|es|ing)\b|infirm|\bclinical\b|\bpatients?\b|hospital|\bcare\b|\bcaregivers?\b|\brn\b|\brpn\b/i.test(hay))return true;
    if(sig.psw&&/\b(?:personal|home|community|residential) support\b|\bpsw\b|\baides?\b|\bcare\b|\bcaregivers?\b/i.test(hay))return true;
    if((sig.care||sig.hospital)&&/\bcare\b|\baides?\b|hospital|\bclinic|\bhealth|\bpatients?\b|\bnurs(?:e|es|ing)\b/i.test(hay))return true;
    const domain=jobDomain();
    if(domain==='care'&&/\bnurs(?:e|es|ing)\b|infirm|\bclinical\b|\bpatients?\b|hospital|\bcare\b|\baides?\b|\bpsw\b|\brn\b|\brpn\b/i.test(hay))return true;
    const life=lifeSignals();
    if(life.work&&life.work.workReady&&life.work.job.test(hay)){
      if(!domain)return true;
      if(domain!=='care'&&domain!=='student')return life.work.job.test(domain)||life.work.query===domain;
    }
    if(text.replace(/\s+/g,'').length<8)return !!(life.work&&life.work.workReady&&life.work.job.test(hay));
    const tokens=text.replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>4).slice(0,24);
    const words=new Set(jobTokens(hay));
    return tokens.some(w=>words.has(w)&&!GENERIC_JOB_WORD.test(w));
  };
  const keepStrongJobs=items=>{
    const list=(items||[]).filter(j=>j&&j.title);
    const floor=payFloor();
    const paid=list.filter(j=>{const p=hourlyPay(j);return p==null||(floor.own?p>=floor.min:(p>floor.min||j.belowFloor===true))});
    const fit=paid.filter(jobFitsProfile);
    return fit;
  };
  // With no minimum pay typed in, nearby matches under the usual floor are kept and labelled instead of hidden.
  const withNearbyBelowFloor=items=>{
    const floor=payFloor();
    if(floor.own)return keepStrongJobs(items);
    return keepStrongJobs((items||[]).map(j=>{const p=hourlyPay(j);return p!=null&&p<=floor.min?Object.assign({},j,{belowFloor:true}):j}));
  };
  const urgencyForJob=job=>{
    const pay=hourlyPay(job);
    const cur=currentPayHour();
    const fit=jobFitsProfile(job);
    const high=fit&&pay&&pay>=Math.max(30,cur?cur*1.12:30);
    if(high)return {level:'high',label:'',why:''};
    return {level:'low',label:'',why:''};
  };
  const postingLooksReal=html=>{
    const t=String(html||'');
    return t.length>400&&/jobposting|job posting|job-posting/i.test(t)&&!/page not found|no longer available|404/i.test(t.slice(0,600));
  };
  // The duties, setting and audience of a posting, without page chrome, so it can be compared with study topics.
  const postingAbout=html=>{
    const src=String(html||'').replace(/<(script|style)[\s\S]*?<\/\1>/gi,' ');
    const main=(src.match(/<main[\s\S]*?<\/main>/i)||[src])[0];
    const text=main.replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/\s+/g,' ');
    const from=text.search(/\b(?:Work setting|Responsibilities|Tasks|Milieu de travail|Responsabilités|Tâches)\b/);
    const body=from>=0?text.slice(from):text;
    const to=body.search(/\b(?:How to apply|Who can apply|What applicants think|Similar jobs|Comment postuler|Qui peut postuler)\b/);
    return (to>200?body.slice(0,to):body).slice(0,1200).trim();
  };
  const verifyPostings=async items=>{
    const list=(items||[]).filter(j=>safe(j.url)).slice(0,16),out=[];
    for(let i=0;i<list.length;i+=4){
      const pages=await Promise.all(list.slice(i,i+4).map(j=>fetchText(j.url)));
      pages.forEach((html,n)=>{if(postingLooksReal(html))out.push(Object.assign({},list[i+n],{verified:true,about:postingAbout(html)}))});
    }
    return out.sort((a,c)=>scoreOpportunity(c)-scoreOpportunity(a)).slice(0,12);
  };
  const safe=u=>/^https:\/\//i.test(u||'')?u:'';
  const link=(u,label)=>`<a class="b sm" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
  const collectJobContext=()=>{
    const b=data(),p=b.preferences;
    const units=Array.isArray(S.studyUnits)?S.studyUnits:[];
    const transcripts=(S.plan&&Array.isArray(S.plan.transcripts))?S.plan.transcripts:[];
    const latest=transcripts[transcripts.length-1]||null;
    const courses=[...new Set([
      ...units.map(u=>u&&u.course),
      ...((S.plan&&S.plan.courses)||[]).map(c=>c&&c.name),
      ...transcripts.flatMap(t=>(t.courses||[]).map(c=>c&&(c.name||c.code)))
    ].filter(Boolean))].slice(0,30);
    const programs=[...new Set([
      ...units.map(u=>u&&u.program),
      ...transcripts.map(t=>t&&(t.programName||t.programCode))
    ].filter(Boolean))];
    const weak=((S.problems&&S.problems.matrixPointers)||[]).slice(-8).map(x=>x&&(x.unit||x.track)).filter(Boolean);
    const events=((S.plan&&S.plan.events)||[]).slice(0,8).map(e=>e&&(e.title||e.name)).filter(Boolean);
    const shared=Object.values(b.accounts).map(a=>a&&a.summary||'').filter(Boolean);
    const connected=['instagram','linkedin','indeed'].filter(k=>b.accounts[k]&&b.accounts[k].connected);
    return {
      resume:p.resume||'',
      skills:p.skills||'',
      background:(S.me&&S.me.bg)||'',
      courses,programs,weak,events,shared,connected,
      gpa:latest&&latest.gpa!=null?latest.gpa:null,
      program:latest?(latest.programName||latest.programCode||''):'',
      query:b.query||'',
      place:b.place||'',
      radiusKm:b.radiusKm||40,
      currentJob:p.currentJob||'',
      currentPay:currentPayHour()
    };
  };
  const profileText=()=>{
    const c=collectJobContext();
    return [c.resume,c.skills,c.background,c.program,c.programs.join(', '),c.courses.join(', '),c.weak.join(', '),c.events.join(', '),c.shared.join('\n'),c.gpa!=null?('GPA '+c.gpa):''].join('\n');
  };
  const resumeSignals=text=>{
    const t=String(text||'').toLowerCase();
    return {
      nursing:/\bnurs(?:e|es|ing)\b|infirm|\bclinical\b|patient care|\bsoins\b/.test(t),
      psw:/psw|personal support|prepos|support worker/.test(t),
      french:/french|français|francais|bilingual|bilingue/.test(t),
      ottawa:/ottawa|gatineau|ontario|montfort|toh/.test(t),
      hospital:/hospital|hôpital|hopital|montfort|clinical/.test(t),
      care:/\bcare\b|\bsoins\b|\baides?\b|\bresidents?\b|long-term|long term/.test(t)
    };
  };
  const matrixBoost=()=>{
    if(!(window.SFBrain&&SFBrain.getMatrix))return 0;
    try{
      const m=SFBrain.getMatrix();
      const top=m&&m.quads&&m.quads.do&&m.quads.do[0];
      return top&&/job|hospital|apply|resume|montfort|toh/i.test(String(top.title||'')+' '+String(top.detail||''))?6:0;
    }catch(_){return 0}
  };
  const grownJobText=()=>{
    const ctx=collectJobContext();
    const journal=((S.mind&&S.mind.journal)||[]).slice(-16).map(j=>j&&j.txt).filter(Boolean).join(' ');
    const units=(Array.isArray(S.studyUnits)?S.studyUnits:[]).map(u=>[u&&u.program,u&&u.course,u&&u.unit].filter(Boolean).join(' ')).join(' ');
    return [profileText(),ctx.currentJob,journal,units,(ctx.courses||[]).join(' '),(ctx.shared||[]).join(' ')].join('\n').toLowerCase();
  };
  const jobTokens=text=>[...new Set(String(text||'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>3))];
  const jobFactors=job=>{
    const hay=(String((job&&job.title)||'')+' '+String((job&&job.org)||'')).toLowerCase();
    const pay=hourlyPay(job);
    const cur=currentPayHour();
    const floor=payFloor().min;
    let income=0.28;
    if(pay){
      const span=Math.max(14,(cur||floor)*0.6);
      income=Math.max(0,Math.min(1,(pay-floor+4)/span));
    }
    const ctx=collectJobContext();
    const journal=((S.mind&&S.mind.journal)||[]).slice(-16).map(j=>j&&j.txt).filter(Boolean).join(' ');
    const units=(Array.isArray(S.studyUnits)?S.studyUnits:[]).map(u=>[u&&u.program,u&&u.course,u&&u.unit].filter(Boolean).join(' ')).join(' ');
    const studyToks=jobTokens([journal,units,(ctx.courses||[]).join(' '),(ctx.shared||[]).join(' ')].join(' '));
    const profileToks=jobTokens([profileText(),ctx.currentJob].join(' ')).filter(w=>!studyToks.includes(w)).slice(0,48);
    const tokens=[...studyToks,...profileToks];
    const hits=tokens.filter(w=>hay.includes(w)).length;
    const role=String(data().query||'').trim().toLowerCase();
    const roleHit=role&&jobFitsProfile(job)?1:0;
    const grownFit=tokens.length?Math.min(1,hits/Math.min(5,tokens.length)):0;
    const study=studyMatch(job);
    const relevance=study
      ?Math.min(1,study.score*0.7+(jobFitsProfile(job)?0.2:0)+roleHit*0.1)
      :Math.min(1,grownFit*0.72+roleHit*0.28);
    const radius=Math.max(20,data().radiusKm||40);
    const location=job&&job.distanceKm!=null?Math.max(0,1-(job.distanceKm/radius)):(/remote/i.test((job&&job.location)||'')?0.4:0.55);
    return {income,relevance,location};
  };
  const scoreOpportunity=job=>{
    const f=jobFactors(job);
    return Math.max(1,Math.min(100,Math.round(f.income*40+f.relevance*40+f.location*20)));
  };
  const localOpportunities=()=>dailyJobs().map(job=>Object.assign({},job,{score:scoreOpportunity(job)})).sort((a,b)=>b.score-a.score);
  const score=j=>{
    if(j&&j.need)return scoreOpportunity(j);
    const p=data().preferences, weights={fit:4,schedule:3,pay:2,commute:1};
    if(p.resume)weights.fit+=1;
    if(p.schedule)weights.schedule+=1;
    return Math.round(CRIT.reduce((n,[k,,w])=>n+(weights[k]||w)*(+j[k]||3),0)/CRIT.reduce((n,[k,,w])=>n+(weights[k]||w),0)*20);
  };
  const ranked=()=>data().jobs.slice().sort((a,b)=>score(b)-score(a));
  const connected=()=>Object.keys(SITES).filter(k=>data().accounts[k]&&data().accounts[k].connected);


  const PAY_FLOOR=(typeof window!=='undefined'&&window.SFCatalog&&SFCatalog.PAY_FLOOR)||26;
  const hourlyPay=job=>{
    const raw=job&& (job.payHour!=null?job.payHour:job.pay);
    const nums=[...String(raw==null?'':raw).replace(/,/g,'').matchAll(/(\d+(?:\.\d+)?)/g)].map(m=>+m[1]).filter(n=>n>0);
    const n=nums.length?Math.min(...nums):NaN;
    if(!Number.isFinite(n)||n<=0)return null;
    if(/year|annual|yr/i.test(String(job.payUnit||job.pay||''))||n>200)return Math.round((n/2080)*100)/100;
    return n;
  };
  const todayKey=()=>typeof logicalDay==='function'?logicalDay():new Date().toISOString().slice(0,10);
  const dailyJobs=()=>{
    const b=data();
    const day=todayKey();
    if(!b.daily||b.daily.d!==day)return [];
    const items=keepStrongJobs((b.daily.items||[]).filter(j=>j&&j.verified)).slice();
    if(!window.__sfMatrixBuilding&&window.SFBrain&&SFBrain.getMatrix){
      const mat=SFBrain.getMatrix();
      const rank={};
      ['do','schedule','quick','reflect'].forEach(k=>((mat&&mat.quads&&mat.quads[k])||[]).forEach(it=>{
        if(it&&it.jobUrl)rank[it.jobUrl]=it.activeScore||0;
      }));
      if(Object.keys(rank).length)return items.filter(j=>rank[j.url]!=null).sort((a,c)=>(rank[c.url]||0)-(rank[a.url]||0)).slice(0,4);
    }
    return items.sort((a,c)=>scoreOpportunity(c)-scoreOpportunity(a));
  };
  const detectArea=async(force)=>{
    const b=data();
    if(!force)return {place:b.place||'',lat:b.lat!=null&&b.lat!==''?+b.lat:null,lon:b.lon!=null&&b.lon!==''?+b.lon:null,country:b.country||''};
    if(b.lat&&b.lon&&b.place)return {place:b.place,lat:+b.lat,lon:+b.lon,country:b.country||''};
    const fromGeo=()=>new Promise(resolve=>{
      if(!navigator.geolocation){resolve(null);return}
      navigator.geolocation.getCurrentPosition(pos=>resolve({lat:pos.coords.latitude,lon:pos.coords.longitude}),()=>resolve(null),{timeout:6000,maximumAge:600000});
    });
    let lat=null,lon=null,place='',country='';
    const geo=await fromGeo();
    if(geo){lat=geo.lat;lon=geo.lon}
    if(lat==null){
      try{
        const geo=await fetch('https://get.geojs.io/v1/ip/geo.json').then(r=>r.json());
        if(geo&&geo.latitude){lat=+geo.latitude;lon=+geo.longitude;place=[geo.city,provCode(geo.region)].filter(Boolean).join(', ');country=geo.country_code||''}
      }catch(_){}
    }
    if(lat==null){
      try{
        const ip=await fetch('https://ipwho.is/').then(r=>r.json());
        if(ip&&ip.success!==false){lat=+ip.latitude;lon=+ip.longitude;place=[ip.city,ip.region_code||provCode(ip.region)].filter(Boolean).join(', ');country=ip.country_code||''}
      }catch(_){}
    }
    if(lat!=null&&lon!=null&&!place){
      try{
        const rev=await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`,{headers:{Accept:'application/json'}}).then(r=>r.json());
        const a=rev&&rev.address||{};
        place=[a.city||a.town||a.village||a.municipality,a.state].filter(Boolean).join(', ');
        country=(a.country_code||'').toUpperCase();
      }catch(_){}
    }
    if(!place)place=b.place||'your area';
    b.lat=lat;b.lon=lon;b.place=place;b.country=country||b.country||'';
    return {place,lat,lon,country:b.country};
  };
  const cityPts={};
  let cityReached=false;
  const lookupCity=async place=>{
    const q=String(place||'').split(',')[0].trim();
    if(!q)return null;
    try{
      const raw=await fetchText('https://www.jobbank.gc.ca/core/ta-cityprovsuggest_en/select?wt=json&rows=5&q='+encodeURIComponent(q));
      cityReached=!!raw;
      const data=JSON.parse(raw);
      return data&&data.response&&data.response.docs&&data.response.docs[0]||null;
    }catch(_){return null}
  };
  const filterByRadius=async(items,lat,lon,km,homePlace)=>{
    if(lat==null||lon==null)return items;
    const home=String(homePlace||'').split(',')[0].trim().toLowerCase();
    const out=[];
    for(const job of items){
      const city=String(job.location||'').replace(/\s*\([A-Z]{2}\)\s*/i,'').split(',')[0].trim();
      if(!city){if(home&&String(job.location||'').toLowerCase().includes(home))out.push(job);continue}
      const key=city.toLowerCase();
      if(!cityPts[key]){
        const doc=await lookupCity(city);
        cityPts[key]=doc&&doc.latitude?{lat:+doc.latitude,lon:+doc.longitude}:null;
      }
      const pt=cityPts[key];
      if(!pt){if(key===home)out.push(job);continue}
      const distanceKm=Math.round(kmBetween(+lat,+lon,pt.lat,pt.lon));
      if(distanceKm<=km)out.push(Object.assign({},job,{lat:pt.lat,lon:pt.lon,distanceKm}));
    }
    return out;
  };
  // An installed web app cannot read Job Bank itself, so it uses a file of public postings collected daily.
  // The whole file is downloaded and filtered here, so the saved city and study topics stay on the device.
  const COLLECTED='https://raw.githubusercontent.com/randyyan1/study-forge/job-data/jobs.json';
  const loadCollected=async()=>{
    try{
      const r=await fetch(COLLECTED,{credentials:'omit'});
      if(!r.ok)return null;
      const d=await r.json();
      if(!d||!Array.isArray(d.jobs)||Date.now()-(+d.at||0)>10*864e5)return null;
      return d;
    }catch(_){return null}
  };
  const plainPlace=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[(),]/g,' ').replace(/\s+/g,' ').trim();
  const placePoint=async(place,points)=>{
    const b=data();
    if(b.lat&&b.lon)return {lat:+b.lat,lon:+b.lon};
    const want=plainPlace(place),keys=Object.keys(points||{});
    const key=keys.find(k=>plainPlace(k)===want)||(/,/.test(place)?null:keys.find(k=>plainPlace(k).replace(/ [a-z]{2}$/,'')===want));
    if(key)return points[key];
    try{
      const found=await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ca&q='+encodeURIComponent(place),{headers:{Accept:'application/json'}}).then(r=>r.json());
      return found&&found[0]?{lat:+found[0].lat,lon:+found[0].lon}:null;
    }catch(_){return null}
  };
  const seekCollected=async place=>{
    const file=await loadCollected();
    if(!file)return {status:'unreachable',items:[]};
    const pt=await placePoint(place,file.points);
    if(!pt)return {status:'nocity',items:[]};
    const b=data();
    b.lat=pt.lat;b.lon=pt.lon;
    const near=file.jobs.filter(j=>j&&j.url&&j.lat&&j.lon).map(j=>Object.assign({},j,{distanceKm:Math.round(kmBetween(pt.lat,pt.lon,j.lat,j.lon))}));
    if(!near.some(j=>j.distanceKm<=120))return {status:'uncovered',items:[]};
    for(const km of [b.radiusKm,Math.min(120,b.radiusKm*2),120]){
      const about={};
      const found=withNearbyBelowFloor(near.filter(j=>j.distanceKm<=km));
      found.forEach(j=>{about[j.url]=j.about||''});
      const items=rankFound(found).map(j=>Object.assign(j,{verified:true,about:about[j.url]})).sort((a,c)=>scoreOpportunity(c)-scoreOpportunity(a)).slice(0,12);
      if(items.length)return {status:'ok',items,km,at:file.at};
    }
    return {status:'none',items:[],km:120};
  };
  const rankFound=items=>{
    const b=data();
    return items.filter(j=>j&&j.title&&safe(j.url)).map((j,i)=>{
      const payHour=hourlyPay(j);
      const urg=urgencyForJob(Object.assign({},j,{payHour}));
      let distanceKm=null;
      if(b.lat&&j.lat&&j.lon)distanceKm=Math.round(kmBetween(+b.lat,+b.lon,+j.lat,+j.lon));
      return {id:j.id||('opp_'+todayKey()+'_'+i),title:String(j.title),org:String(j.org||''),location:String(j.location||b.place||''),url:String(j.url),payHour,pay:j.pay||'',reason:j.reason||urg.why,urgency:urg.level,urgencyLabel:urg.label,distanceKm,belowFloor:j.belowFloor===true,need:[]};
    }).sort((a,c)=>scoreOpportunity(c)-scoreOpportunity(a));
  };
  let seekBusy=false;
  const seekDailyJobs=async(force)=>{
    const b=data(),day=todayKey();
    if(seekBusy)return;
    const stale=(b.daily&&b.daily.items||[]).some(j=>/remotive\.com/i.test(j&&j.url||''));
    const unscoped=b.daily&&b.daily.v!==2;
    const emptyRetry=b.daily&&b.daily.d===day&&b.daily.v===2&&!(b.daily.items||[]).length&&(!b.daily.at||Date.now()-b.daily.at>15*60*1000);
    // New study topics can change the search, so a list built from an older one is refreshed after an hour.
    const moved=b.daily&&b.daily.queries&&b.daily.queries!==jobQueries().join('|')&&Date.now()-(b.daily.at||0)>60*60*1000;
    if(!force&&!stale&&!unscoped&&b.daily&&b.daily.d===day&&!emptyRetry&&!moved)return;
    seekBusy=true;
    try{
      const area=await detectArea(false);
      const query=deriveJobQuery();
      const queries=jobQueries();
      let found=[];
      const stamp=(items,status,km)=>{b.daily={d:day,items,at:Date.now(),place:area.place||'',query,queries:queries.join('|'),status,v:2,radiusKm:km||b.radiusKm};save()};
      if(!area.place||!query){stamp([],area.place?'norole':'noplace');seekBusy=false;if(typeof renderBg==='function')renderBg();return}
      let reached=false;
      let searchedKm=b.radiusKm;
      cityReached=false;
      const city=await lookupCity(area.place);
      const noCity=!city&&cityReached;
      if(!city&&!cityReached){
        const got=await seekCollected(area.place);
        const kept=got.status!=='ok'&&b.daily?keepStrongJobs((b.daily.items||[]).filter(j=>j&&j.verified)):[];
        if(kept.length)stamp(kept,'ok');else stamp(got.items,got.status,got.km);
        seekBusy=false;
        if(typeof renderBg==='function')renderBg();
        return;
      }
      if(city&&city.city_id){
        b.cityId=city.city_id;
        if(city.latitude&&city.longitude){b.lat=+city.latitude;b.lon=+city.longitude}
        const radii=[b.radiusKm,Math.min(120,b.radiusKm*2),120];
        for(const km of radii){
          const byUrl=new Map();
          const pages=await Promise.all(queries.map(q=>fetchText(`https://www.jobbank.gc.ca/jobsearch/jobsearch?searchstring=${encodeURIComponent(q)}&locationstring=${encodeURIComponent(area.place)}&mid=${encodeURIComponent(city.city_id)}&d=${km}&sort=D`)));
          reached=reached||pages.some(Boolean);
          pages.forEach(html=>parseJobSearchHtml(html).forEach(job=>byUrl.set(job.url,job)));
          found=[...byUrl.values()];
          const prov=((area.place||'').match(/\b(ON|QC|BC|AB|MB|SK|NS|NB|NL|PE|YT|NT|NU)\b/i)||[])[1];
          if(prov)found=found.filter(j=>!/\b(ON|QC|BC|AB|MB|SK|NS|NB|NL|PE|YT|NT|NU)\b/i.test(j.location||'')||new RegExp('\\b'+prov+'\\b','i').test(j.location||''));
          found=await filterByRadius(found,b.lat,b.lon,km,area.place);
          found=withNearbyBelowFloor(found);
          if(found.length){searchedKm=km;break}
        }
        if(!found.length){
          const html=await fetchText(`https://www.jobbank.gc.ca/jobsearch/jobsearch?locationstring=${encodeURIComponent(area.place)}&mid=${encodeURIComponent(city.city_id)}&d=${Math.min(120,b.radiusKm*2)}&sort=D`);
          found=withNearbyBelowFloor(await filterByRadius(parseJobSearchHtml(html),b.lat,b.lon,Math.min(120,b.radiusKm*2),area.place));
        }
      }
      if(!found.length&&reached&&typeof hasAI==='function'&&hasAI()&&window.SFResearch){
        const ctx=collectJobContext();
        const r=await SFResearch.search(`Find current job openings within ${b.radiusKm} km of ${area.place||'the user area'}. Use the candidate profile. Each item needs a direct posting URL, employer, title, location, and hourly pay as a number when listed. Return ONLY JSON array [{"title":"","org":"","location":"","url":"https://","payHour":0,"reason":""}]. Profile: ${JSON.stringify(ctx).slice(0,2800)}`,{topic:'jobs',json:true,search:true,maxOut:1600});
        let a=Array.isArray(r.data)?r.data:[];
        if(!a.length&&r.text){const m=r.text.match(/\[[\s\S]*\]/);if(m)a=JSON.parse(m[0])}
        found=a.filter(x=>x&&x.title&&/^https:\/\//i.test(x.url||''));
      }
      let items=rankFound(found).sort((a,c)=>{
        const ap=a.payHour!=null?1:0,cp=c.payHour!=null?1:0;
        if(ap!==cp)return cp-ap;
        return 0;
      });
      if(items.length)items=await verifyPostings(items);
      if(!items.length&&b.daily&&(b.daily.items||[]).some(j=>j&&j.verified))items=keepStrongJobs((b.daily.items||[]).filter(j=>j&&j.verified));
      stamp(items,items.length?'ok':(noCity?'nocity':(reached?'none':'unreachable')),searchedKm);
    }catch(e){
      b.daily=Object.assign({d:day,items:[],v:2},b.daily||{},{at:Date.now(),status:'unreachable'});
      if(window.sfLogBgError)sfLogBgError('jobs',e);
    }
    seekBusy=false;
    if(typeof renderBg==='function')renderBg();
  };
  window.SFJobs={studyConcepts,studyMatch,matchLine,fieldRoles,postingAbout,withNearbyBelowFloor,seekCollected,resumeSignals,localOpportunities,scoreOpportunity,jobFactors,profileText,collectJobContext,hourlyPay,PAY_FLOOR,parseJobSearchHtml,kmBetween,urgencyForJob,deriveJobQuery,jobQueries,isStudentNurse,currentPayHour,keepStrongJobs,postingLooksReal,seekDailyJobs,lifeSignals,jobDomain,jobFitsProfile};
  const jobsEmptyHTML=()=>{
    const b=data(),fr=S.uiLang==='fr',L=(en,f)=>fr?f:en;
    const status=(b.daily&&b.daily.status)||'';
    const line=t=>`<div class="m" style="margin-top:8px">${t}</div>`;
    const city=L('City, province','Ville, province');
    if(!b.place||(status==='nocity'&&!seekBusy))return line(b.place?L('That city was not found. Check the spelling and add the province.','Ville introuvable. Vérifiez l’orthographe et ajoutez la province.'):L('Add your city to see jobs near you.','Ajoutez votre ville pour voir les emplois près de chez vous.'))+
      `<div class="sf-actions-tight" style="margin-top:8px"><input id="jobcity" aria-label="${city}" placeholder="${city}"><button class="b sm pri" data-a="briefcity">${L('Find jobs','Chercher')}</button><button class="b sm" data-a="briefloc">${L('Detect area','Détecter')}</button></div>`;
    if(seekBusy)return line(L('Looking…','Recherche…'));
    const query=deriveJobQuery();
    if(!query)return line(L('Add the role you want, or your program and courses, so the search has something to match.','Ajoutez le poste recherché, ou votre programme et vos cours, pour orienter la recherche.'))+
      `<button class="b sm" style="margin-top:8px" data-a="briefsettingsgo">${L('Set role','Choisir le poste')}</button>`;
    if(!b.daily||!status)return line(L('Looking…','Recherche…'));
    const search='https://www.jobbank.gc.ca/jobsearch/jobsearch?searchstring='+encodeURIComponent(query)+'&locationstring='+encodeURIComponent(b.place);
    const km=+b.daily.radiusKm||b.radiusKm;
    const text=status==='unreachable'
      ?L('Postings could not be loaded right now. Check your connection, or open the same search.','Les offres n’ont pas pu être chargées. Vérifiez votre connexion ou ouvrez la même recherche.')
      :status==='uncovered'
      ?L('Postings are not collected for your area yet, but you can open the same search.','Les offres de votre région ne sont pas encore recueillies, mais vous pouvez ouvrir la même recherche.')
      :L(`No matching postings within ${km} km today.`,`Aucune offre correspondante à moins de ${km} km aujourd’hui.`);
    return line(text)+`<div class="sf-actions-tight" style="margin-top:8px"><button class="b sm" data-a="briefretry">${L('Try again','Réessayer')}</button>${link(search,L('Open search','Ouvrir la recherche'))}</div>`;
  };
  window.briefingHomeHTML=()=>{
    const b=data(),jobs=dailyJobs(),min=!!b.minimized;
    const emptyDue=b.daily&&b.daily.d===todayKey()&&b.daily.v===2&&!(b.daily.items||[]).length&&(!b.daily.at||Date.now()-b.daily.at>15*60*1000);
    if((!b.daily||b.daily.d!==todayKey()||b.daily.v!==2||emptyDue)&&!seekBusy&&b.place)setTimeout(()=>seekDailyJobs(false),30);
    const canMin=jobs.length>0;
    if(min&&canMin){
      const top=jobs[0];
      return `<section class="c sq-card home-briefing job-min">
        <div class="pillbar"><h2>Briefing</h2><button class="b sm" data-a="briefmin">Show</button></div>
        <div class="m">${top?esc(top.title):''}</div>
      </section>`;
    }
    return `<section class="c sq-card home-briefing">
      <div class="pillbar"><h2>Briefing</h2>${canMin?`<button class="b sm" data-a="briefmin">Minimize</button>`:''}</div>
      <div class="home-briefing-block">
        ${jobs.length?jobs.slice(0,4).map(j=>{
          const pay=j.payHour?`$${Number(j.payHour).toFixed(2).replace(/\.00$/,'')}/hour`:(j.pay||'');
          const dist=j.distanceKm>0?` · ${j.distanceKm} km`:'';
          const why=[j.belowFloor?(S.uiLang==='fr'?`Sous ${PAY_FLOOR} $/h.`:`Under $${PAY_FLOOR}/hour.`):'',matchLine(j)].filter(Boolean).join(' ');
          return `<div class="job-card"><div class="pillbar"><b>${esc(j.title)}</b></div><div class="m">${esc(j.org)} · ${esc(j.location)}${dist}${pay?' · '+esc(pay):''}</div>${why?`<div class="m job-why">${esc(why)}</div>`:''}${safe(j.url)?link(j.url,'Open posting'):''}</div>`;
        }).join(''):jobsEmptyHTML()}
      </div>
    </section>`;
  };

  window.renderBriefing=v=>{
    const b=data(),q=encodeURIComponent(b.query),l=encodeURIComponent(b.place),fits=localOpportunities();
    if(sub!=='jobs'){
      v.innerHTML=(typeof hubTabsHTML==='function'?hubTabsHTML():'')+window.briefingHomeHTML();
      return;
    }
    v.innerHTML=(typeof hubTabsHTML==='function'?hubTabsHTML():'')+window.briefingHomeHTML();
  };

  const oauthCfg=()=>{try{return JSON.parse(localStorage.getItem('sf-oauth')||'{}')}catch(_){return {}}};
  const redirectUri=()=>new URL('oauth-callback.html',location.href).href;
  window.jobSettingsHTML=()=>{
    const b=data(),p=b.preferences;
    return `<div class="c job-settings">
      <div class="pillbar"><h2>Area</h2><button class="b sm" data-a="briefloc">Detect area</button></div>
      <div class="grid-2 sf-gap-8">
        <label class="m">Area<input id="bp" value="${esc(b.place)}" placeholder="City, province"></label>
        <label class="m">Radius (km)<input id="brad" type="number" min="10" max="120" value="${esc(b.radiusKm)}"></label>
        <label class="m">Current job<input id="bjob" value="${esc(p.currentJob)}"></label>
        <label class="m">Current pay ($/hour)<input id="bpay" value="${esc(p.currentPay)}"></label>
        <label class="m">Minimum pay ($/hour)<input id="bmin" value="${esc(p.minPay)}"></label>
      </div>
      <label class="m">Role<input id="bq" value="${esc(b.query)}"></label>
      <button class="b sm pri" data-a="briefsettings">Save</button>
    </div>
    <div class="c"><h2>Resume</h2>
      <label class="m">Upload<input type="file" id="bresume" accept=".txt,.md,text/plain"></label>
    </div>
    <div class="c">
      ${['instagram','linkedin','indeed'].map(k=>{const acc=b.accounts[k]||{};return `<div class="row"><div class="row-body"><b>${SITES[k]}</b><div class="m">${acc.connected?('Connected'+(acc.name?' as '+esc(acc.name):'')):'Not connected'}</div></div>
        ${acc.connected?`<button class="b sm" data-a="briefdisconnect" data-site="${k}">Disconnect</button>`:`<button class="b sm pri" data-a="briefconnect" data-site="${k}">Sign in</button>`}</div>`}).join('')}
    </div>`;
  };

  const proposeResume=text=>{
    const sig=resumeSignals(text);
    const lines=String(text||'').split(/\n/).map(l=>l.replace(/^\s*(responsible for|duties included)\s+/i,'').replace(/\s+/g,' ').trim()).filter(Boolean);
    const head=[];
    if(sig.nursing||sig.psw||sig.care)head.push('Target roles: care and clinical positions within commuting distance of the saved home area.');
    if(sig.french)head.push('Languages: French and English, if the current resume already shows both.');
    return head.concat(lines).join('\n').slice(0,20000);
  };

  const done=()=>{save();render()};
  Object.assign(ACTIONS,{
    briefsettings:()=>{const b=data(),p=b.preferences;const nextPlace=($('bp')&&val('bp').trim())||b.place;if(nextPlace!==b.place){b.lat=null;b.lon=null;b.cityId=null}b.query=($('bq')&&val('bq').trim())||'';b.place=nextPlace;b.radiusKm=Math.max(10,Math.min(120,+(($('brad')&&val('brad'))||b.radiusKm)||40));p.currentJob=($('bjob')&&val('bjob').trim())||'';p.currentPay=($('bpay')&&val('bpay').trim())||'';p.minPay=($('bmin')&&val('bmin').trim())||'';b.daily=null;done();seekDailyJobs(true)},
    briefmin:()=>{const b=data();b.minimized=!b.minimized;done()},
    briefloc:async()=>{const b=data();b.lat=null;b.lon=null;b.place='';b.cityId=null;await detectArea(true);b.daily=null;await seekDailyJobs(true);done()},
    briefcity:()=>{const place=($('jobcity')&&val('jobcity').trim())||'';if(!place)return toast('Type a city first');const b=data();b.place=place;b.lat=null;b.lon=null;b.cityId=null;b.daily=null;const run=seekDailyJobs(true);done();return run},
    briefretry:()=>{const run=seekDailyJobs(true);render();return run},
    briefsearch:()=>{const b=data();b.query=val('bq').trim();b.place=val('bp').trim();done()},
    briefsettingsgo:()=>{settingsTab='jobs';setRoute('settings','')},
    briefoauthsave:()=>{
      const cfg=oauthCfg();
      Object.keys(SITES).forEach(k=>{cfg[k]={id:val('oa_id_'+k).trim(),secret:val('oa_sec_'+k).trim()}});
      localStorage.setItem('sf-oauth',JSON.stringify(cfg));
      toast('Developer login saved on this device');
      render();
    },
    briefconnect:t=>{
      const site=t.dataset.site;if(!SITES[site])return;
      const c=oauthCfg()[site]||{};
      const state=site+'.'+Math.random().toString(36).slice(2);
      sessionStorage.setItem('sf-oauth-state',state);
      const redir=encodeURIComponent(redirectUri());
      const auth=c.id?(site==='linkedin'
        ?`https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${encodeURIComponent(c.id)}&redirect_uri=${redir}&state=${encodeURIComponent(state)}&scope=${encodeURIComponent('openid profile email')}`
        :site==='instagram'
        ?`https://www.facebook.com/v19.0/dialog/oauth?client_id=${encodeURIComponent(c.id)}&redirect_uri=${redir}&state=${encodeURIComponent(state)}&scope=${encodeURIComponent('public_profile')}&response_type=code`
        :`https://secure.indeed.com/oauth/v2/authorize?client_id=${encodeURIComponent(c.id)}&redirect_uri=${redir}&response_type=code&state=${encodeURIComponent(state)}`):LOGIN[site];
      window.open(auth,'sf-signin-'+site,'popup=yes,width=520,height=740');
      if(!c.id&&typeof toast==='function'){
        toast(SITES[site]+' sign-in cannot finish until developer credentials (client ID and secret) are added for this app.');
      }
    },
    briefdisconnect:t=>{const site=t.dataset.site,b=data();if(b.accounts[site])b.accounts[site]={connected:false};done()},
    briefdeep:async()=>{
      const b=data(),p=b.preferences;b.query=($('bq')&&val('bq').trim())||b.query;b.place=($('bp')&&val('bp').trim())||b.place;
      const fits=localOpportunities().slice(0,4).map(j=>`${j.org} (${j.score}/100): ${j.reason||j.title}`).join('\n');
      const resume=profileText().slice(0,8000);
      const appCtx=JSON.stringify(collectJobContext()).slice(0,2500);
      try{
        const r=await SFResearch.search(`Find up to 8 current job opportunities within ${b.radiusKm||40} km of ${b.place||'the user area'} for ${b.query||deriveJobQuery()}. Use this candidate profile and prefer employers where the resume shows a realistic chance of success.\nProfile:\n${resume||'none'}\nApp context:\n${appCtx}\nLocal matrix fits:\n${fits||'none'}\nReturn ONLY JSON array with title, org, location, url, reason, fit, schedule, pay, commute. Ratings are 1 to 5. Prefer verified current postings with direct URLs.`,{topic:'jobs',json:true,search:true,maxOut:1800});
        let a=Array.isArray(r.data)?r.data:[];
        if(!a.length&&r.text){const m=r.text.match(/\[[\s\S]*\]/);if(m)a=JSON.parse(m[0])}
        b.results=a.filter(x=>x&&x.title).map((x,i)=>({id:'job_'+Date.now().toString(36)+'_'+i,title:String(x.title),org:String(x.org||''),location:String(x.location||b.place),url:safe(x.url),reason:String(x.reason||''),fit:+x.fit||3,schedule:+x.schedule||3,pay:+x.pay||3,commute:+x.commute||3}));
        b.results.sort((x,y)=>score(y)-score(x));
        done();
      }catch(e){toast(e.message||'Job search failed')}
    },
    briefsavefound:t=>{const b=data(),j=b.results.find(x=>x.id===t.dataset.id);if(j){b.jobs.push({...j,id:Date.now().toString(36)});done()}},
    briefapply:t=>{const j=data().results.find(x=>x.id===t.dataset.id);if(j&&safe(j.url)){j.applied=true;window.open(j.url,'_blank','noopener');done()}},
    briefadd:()=>{const title=val('jt').trim();if(!title)return toast('Add a job title first');const j={id:Date.now().toString(36),title,url:safe(val('ju').trim())};CRIT.forEach(([k])=>{j[k]=+val('j_'+k)});data().jobs.push(j);done()},
    briefapplied:t=>{const j=data().jobs.find(x=>x.id===t.dataset.id);if(j){j.applied=!j.applied;done()}},
    briefdel:t=>{const b=data();b.jobs=b.jobs.filter(x=>x.id!==t.dataset.id);done()}
  });
  document.addEventListener('change',async e=>{
    if(e.target.id!=='bresume'||!e.target.files?.[0])return;
    const f=e.target.files[0];
    if(f.size>2*1024*1024){toast('Resume file must be under 2 MB');return}
    if(!/\.(txt|md)$/i.test(f.name)){toast('Upload a plain text (.txt or .md) resume');return}
    try{
      const p=data().preferences;
      p.resumeSource=(await f.text()).slice(0,100000);
      p.resume=p.resumeSource;
      improveResumeBackground();
      save();render();toast('Resume saved and updated in the background');
    }catch(_){toast('Could not read resume file')}
  });
  const improveResumeBackground=()=>{
    const p=data().preferences;
    const source=p.resumeSource||p.resume;
    if(!source)return;
    const next=proposeResume(source);
    const stamp=String(next.length)+':'+next.slice(0,48);
    if(p.resumeStamp===stamp)return;
    p.resumeSource=source;
    p.resume=next;
    p.resumeDraft='';
    p.resumeStamp=stamp;
    data().resumeHistory.push({at:Date.now(),choice:'background'});
  };
  const finishOauth=async(site,code)=>{
    const c=oauthCfg()[site]||{};
    if(!c.id||!c.secret||!code){toast('Developer login is missing the client secret or code');return}
    const body=new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:redirectUri(),client_id:c.id,client_secret:c.secret});
    const tokenUrl=site==='linkedin'?'https://www.linkedin.com/oauth/v2/accessToken':site==='instagram'?'https://graph.facebook.com/v19.0/oauth/access_token':'https://apis.indeed.com/oauth/v2/tokens';
    try{
      const tok=await fetch(tokenUrl,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body}).then(r=>r.json());
      if(!tok.access_token)throw new Error(tok.error_description||tok.error||'No access token');
      let name='',summary='';
      if(site==='linkedin'){
        const me=await fetch('https://api.linkedin.com/v2/userinfo',{headers:{Authorization:'Bearer '+tok.access_token}}).then(r=>r.json());
        name=me.name||'';summary=[me.name,me.email,me.locale].filter(Boolean).join(' · ');
      }else if(site==='instagram'){
        const me=await fetch('https://graph.facebook.com/me?fields=id,name&access_token='+encodeURIComponent(tok.access_token)).then(r=>r.json());
        name=me.name||'';summary=name;
      }else{
        name='Indeed';summary='Indeed account connected';
      }
      data().accounts[site]={connected:true,name,summary,connectedAt:Date.now()};
      save();render();toast(SITES[site]+' connected');
    }catch(e){toast((SITES[site]||'Provider')+' sign-in could not finish: '+(e.message||e))}
  };
  if(typeof window.addEventListener==='function')window.addEventListener('message',e=>{
    if(e.origin!==location.origin||!e.data||!e.data.sfOauth)return;
    const expect=sessionStorage.getItem('sf-oauth-state')||'';
    if(!e.data.state||e.data.state!==expect)return;
    const site=String(e.data.state).split('.')[0];
    if(e.data.error){toast(e.data.error);return}
    finishOauth(site,e.data.code);
  });
  setTimeout(()=>{try{improveResumeBackground();if(data().preferences.resumeStamp)save()}catch(_){}},0);
})();
