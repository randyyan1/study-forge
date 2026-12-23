// ==================== BRIEFING, JOB LINKS & PROFILES ====================
(()=>{
  const data=()=>{
    const b=S.briefing=S.briefing||{};
    b.links=b.links||{};b.jobs=Array.isArray(b.jobs)?b.jobs:[];
    b.accounts=b.accounts&&typeof b.accounts==='object'?b.accounts:{};
    b.query=b.query||'personal support worker';b.place=b.place||'Ottawa, ON';
    b.preferences=b.preferences||{};
    ['skills','schedule','minPay','remote','resume','resumeDraft'].forEach(k=>{b.preferences[k]=b.preferences[k]||''});
    b.results=Array.isArray(b.results)?b.results:[];
    b.resumeHistory=Array.isArray(b.resumeHistory)?b.resumeHistory:[];
    return b;
  };
  const SITES={linkedin:'LinkedIn',indeed:'Indeed',instagram:'Instagram'};
  const LOGIN={linkedin:'https://www.linkedin.com/login',indeed:'https://secure.indeed.com/auth',instagram:'https://www.instagram.com/accounts/login/'};
  const CRIT=[['fit','Fit',3],['schedule','Works with school',3],['pay','Pay',2],['commute','Commute',1]];
  const EMPLOYERS=[
    {org:'Hôpital Montfort',location:'Ottawa, ON',need:['nursing','french','hospital'],why:'Montfort hires bilingual hospital staff. A nursing or care resume with French is a strong fit.'},
    {org:'The Ottawa Hospital',location:'Ottawa, ON',need:['nursing','hospital'],why:'TOH is a major Ottawa hospital employer for nursing, clinical support, and patient care.'},
    {org:'CHEO',location:'Ottawa, ON',need:['nursing','hospital'],why:'CHEO fits a care resume aimed at hospital or pediatric support roles.'},
    {org:'Bruyère Health',location:'Ottawa, ON',need:['nursing','care'],why:'Bruyère fits continuing care, rehab, and support-work experience.'},
    {org:'Perley Health',location:'Ottawa, ON',need:['care','psw'],why:'Perley fits personal support and long-term care experience.'}
  ];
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
    return {
      resume:p.resume||'',
      skills:p.skills||'',
      background:(S.me&&S.me.bg)||'',
      courses,programs,weak,events,shared,
      gpa:latest&&latest.gpa!=null?latest.gpa:null,
      program:latest?(latest.programName||latest.programCode||''):'',
      query:b.query||'',
      place:b.place||''
    };
  };
  const profileText=()=>{
    const c=collectJobContext();
    return [c.resume,c.skills,c.background,c.program,c.programs.join(', '),c.courses.join(', '),c.weak.join(', '),c.events.join(', '),c.shared.join('\n'),c.gpa!=null?('GPA '+c.gpa):''].join('\n');
  };
  const resumeSignals=text=>{
    const t=String(text||'').toLowerCase();
    return {
      nursing:/nurs|infirm|clinical|patient care|soins/.test(t),
      psw:/psw|personal support|prepos|support worker/.test(t),
      french:/french|français|francais|bilingual|bilingue/.test(t),
      ottawa:/ottawa|gatineau|ontario|montfort|toh/.test(t),
      hospital:/hospital|hôpital|hopital|montfort|clinical/.test(t),
      care:/care|soins|aide|resident|long-term|long term/.test(t)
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
  const scoreOpportunity=job=>{
    const ctx=collectJobContext();
    const sig=resumeSignals(profileText());
    const need=job.need||[];
    const hits=need.filter(k=>sig[k]).length;
    const fit=need.length?hits/need.length:0.4;
    const local=sig.ottawa||/ottawa/i.test(job.location||ctx.place||'')?1:0.4;
    const courseFit=ctx.courses.some(c=>/nurs|infirm|clinical|patho|anatomy|pharma/i.test(c))?8:0;
    const gpaFit=ctx.gpa!=null&&ctx.gpa>=3?4:0;
    const nn=window.SFNeuralNet&&SFNeuralNet.getSummary?Math.round((SFNeuralNet.getSummary().expectedRecall||0.7)*8):4;
    return Math.max(1,Math.min(100,Math.round(fit*62+local*18+nn+matrixBoost()+courseFit+gpaFit)));
  };
  const localOpportunities=()=>{
    const sig=resumeSignals(profileText());
    if(!sig.nursing&&!sig.psw&&!sig.care&&!sig.hospital)return [];
    return EMPLOYERS.map(job=>Object.assign({},job,{
      id:'local_'+job.org.replace(/\W+/g,'').toLowerCase(),
      title:sig.nursing?'Nursing or clinical support':'Care or support role',
      score:scoreOpportunity(job),
      url:''
    })).filter(job=>job.score>=55).sort((a,b)=>b.score-a.score);
  };
  const score=j=>{
    if(j&&j.need)return scoreOpportunity(j);
    const p=data().preferences, weights={fit:4,schedule:3,pay:2,commute:1};
    if(p.resume)weights.fit+=1;
    if(p.schedule)weights.schedule+=1;
    return Math.round(CRIT.reduce((n,[k,,w])=>n+(weights[k]||w)*(+j[k]||3),0)/CRIT.reduce((n,[k,,w])=>n+(weights[k]||w),0)*20);
  };
  const ranked=()=>data().jobs.slice().sort((a,b)=>score(b)-score(a));
  const connected=()=>Object.keys(SITES).filter(k=>data().accounts[k]&&data().accounts[k].connected);


  const PAY_FLOOR=26;
  const hourlyPay=job=>{
    const raw=job&& (job.payHour!=null?job.payHour:job.pay);
    const n=parseFloat(String(raw==null?'':raw).replace(/[^0-9.]/g,''));
    if(!Number.isFinite(n)||n<=0)return null;
    if(/year|annual|yr/i.test(String(job.payUnit||job.pay||''))||n>200)return Math.round((n/2080)*100)/100;
    return n;
  };
  const todayKey=()=>typeof logicalDay==='function'?logicalDay():new Date().toISOString().slice(0,10);
  const dailyJobs=()=>{
    const b=data();
    const day=todayKey();
    if(!b.daily||b.daily.d!==day)return [];
    return (b.daily.items||[]).filter(j=>hourlyPay(j)>PAY_FLOOR).sort((a,c)=>scoreOpportunity(c)-scoreOpportunity(a));
  };
  let seekBusy=false;
  const seekDailyJobs=async()=>{
    const b=data(),day=todayKey();
    if(seekBusy)return;
    if(b.daily&&b.daily.d===day&&(b.daily.items||[]).length>=5)return;
    if(typeof hasAI!=='function'||!hasAI()||!window.SFResearch)return;
    seekBusy=true;
    try{
      const ctx=collectJobContext();
      const r=await SFResearch.search(`Find at least 5 current job openings in ${ctx.place||'Ottawa, ON'} that pay more than ${PAY_FLOOR} dollars per hour. Use the candidate profile and app context. Prefer hospital and care roles such as Montfort or The Ottawa Hospital only when the profile supports that fit. Each item needs a direct posting URL, employer, title, location, hourly pay as a number, and a one-sentence reason. Drop any job that does not clearly pay more than ${PAY_FLOOR}/hour. Return ONLY JSON array [{"title":"","org":"","location":"","url":"https://","payHour":0,"reason":""}]. Profile and app context: ${JSON.stringify(ctx).slice(0,3500)}`,{topic:'jobs',json:true,search:true,maxOut:1800});
      let a=Array.isArray(r.data)?r.data:[];
      if(!a.length&&r.text){const m=r.text.match(/\[[\s\S]*\]/);if(m)a=JSON.parse(m[0])}
      const items=a.filter(x=>x&&x.title&&/^https:\/\//i.test(x.url||'')&&hourlyPay(x)>PAY_FLOOR).map((x,i)=>({id:'opp_'+day+'_'+i,title:String(x.title),org:String(x.org||''),location:String(x.location||ctx.place||''),url:String(x.url),payHour:hourlyPay(x),reason:String(x.reason||''),need:[]}));
      b.daily={d:day,items,at:Date.now()};
      if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('plan',items.length>=5?0.95:0.4,undefined,{source:'job-seek',recallY:items.length>=5?0.85:0.3});
      save();
      if(typeof renderBg==='function')renderBg();
    }catch(_){}
    seekBusy=false;
  };
  window.SFJobs={resumeSignals,localOpportunities,scoreOpportunity,profileText,collectJobContext,hourlyPay,PAY_FLOOR};
  window.briefingHomeHTML=()=>{
    const jobs=dailyJobs(),live=connected();
    if((!data().daily||data().daily.d!==todayKey())&&!seekBusy)setTimeout(seekDailyJobs,30);
    return `<section class="c sq-card home-briefing">
      <div class="pillbar"><h2>Briefing</h2><span class="badge info">Today</span></div>
      <div class="home-briefing-block"><b>Opportunities</b>
        <div class="m">Found for you. Only roles paying more than $${PAY_FLOOR}/hour. Ranked by the decision matrix.</div>
        ${jobs.length?jobs.map(j=>`<div class="m" style="margin-top:8px"><b>${esc(j.title)}</b> · ${esc(j.org)}<div>${esc(j.location)} · $${j.payHour}/hour · matrix ${scoreOpportunity(j)}/100</div><div>${esc(j.reason||'')}</div>${safe(j.url)?link(j.url,'Open posting'):''}</div>`).join(''):`<div class="m" style="margin-top:8px">${seekBusy|| (typeof hasAI==='function'&&hasAI())?'Looking for today’s openings…':'Connect AI in settings so the app can research today’s openings.'}</div>`}
      </div>
      <div class="m" style="margin-top:8px">${live.length?live.map(k=>SITES[k]+' connected').join(' · '):'No job accounts connected'}</div>
    </section>`;
  };

  window.renderBriefing=v=>{
    const b=data(),q=encodeURIComponent(b.query),l=encodeURIComponent(b.place),fits=localOpportunities();
    if(sub!=='jobs'){
      v.innerHTML=(typeof hubTabsHTML==='function'?hubTabsHTML():'')+window.briefingHomeHTML();
      return;
    }
    v.innerHTML=(typeof hubTabsHTML==='function'?hubTabsHTML():'')+`<div class="pillbar" style="margin-bottom:8px"><button class="b sm" data-a="navgo" data-g="plan" data-s="cal">← Home</button><h2 style="margin:0">Opportunities</h2></div>`+window.briefingHomeHTML();
  };

  const oauthCfg=()=>{try{return JSON.parse(localStorage.getItem('sf-oauth')||'{}')}catch(_){return {}}};
  const redirectUri=()=>new URL('oauth-callback.html',location.href).href;
  window.jobSettingsHTML=()=>{
    const b=data(),p=b.preferences,cfg=oauthCfg();
    return `<h2>Job Search</h2>
    <div class="c"><b>Connected services</b>
      <div class="m">Developer sign-in opens a small window. This page stays here. Add each provider’s client ID and secret once. Instagram uses the Meta app ID.</div>
      ${Object.keys(SITES).map(k=>{const acc=b.accounts[k]||{},c=cfg[k]||{};return `<div class="row"><div class="row-body"><b>${SITES[k]}</b><div class="m">${acc.connected?('Connected'+(acc.name?' as '+esc(acc.name):'')):'Not connected'}</div></div>
        ${acc.connected?`<button class="b sm" data-a="briefdisconnect" data-site="${k}">Disconnect</button>`:`<button class="b sm pri" data-a="briefconnect" data-site="${k}">Sign in</button>`}</div>
        <label class="m">${SITES[k]} client ID<input id="oa_id_${k}" value="${esc(c.id||'')}" autocomplete="off"></label>
        <label class="m">${SITES[k]} client secret<input id="oa_sec_${k}" type="password" value="${esc(c.secret||'')}" autocomplete="off"></label>`;}).join('')}
      <button class="b sm" data-a="briefoauthsave">Save developer login</button>
    </div>
    <div class="c"><b>Resume</b>
      <label class="m">Upload resume (.txt or .md)<input type="file" id="bresume" accept=".txt,.md,text/plain"></label>
      <div class="m">${p.resume?`Resume is updated in the background (${p.resume.length.toLocaleString()} characters).`:'No resume uploaded yet.'}</div>
    </div>
    <div class="c"><b>Search defaults</b>
      <label class="m">Role<input id="bq" value="${esc(b.query)}"></label>
      <label class="m">Location<input id="bp" value="${esc(b.place)}"></label>
      <button class="b sm pri" data-a="briefsettings">Save</button>
    </div>`;
  };

  const proposeResume=text=>{
    const sig=resumeSignals(text);
    const lines=String(text||'').split(/\n/).map(l=>l.replace(/^\s*(responsible for|duties included)\s+/i,'').replace(/\s+/g,' ').trim()).filter(Boolean);
    const head=[];
    if(sig.nursing||sig.psw||sig.care)head.push('Target roles: hospital and care positions in Ottawa, including Montfort and The Ottawa Hospital when the resume supports that fit.');
    if(sig.french)head.push('Languages: French and English, if the current resume already shows both.');
    return head.concat(lines).join('\n').slice(0,20000);
  };

  const done=()=>{save();render()};
  Object.assign(ACTIONS,{
    briefsettings:()=>{const b=data();b.query=val('bq').trim()||b.query;b.place=val('bp').trim()||b.place;done()},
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
      if(!c.id){toast('Save the '+SITES[site]+' developer client ID first');return}
      const state=site+'.'+Math.random().toString(36).slice(2);
      sessionStorage.setItem('sf-oauth-state',state);
      const redir=encodeURIComponent(redirectUri());
      const auth=site==='linkedin'
        ?`https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${encodeURIComponent(c.id)}&redirect_uri=${redir}&state=${encodeURIComponent(state)}&scope=${encodeURIComponent('openid profile email')}`
        :site==='instagram'
        ?`https://www.facebook.com/v19.0/dialog/oauth?client_id=${encodeURIComponent(c.id)}&redirect_uri=${redir}&state=${encodeURIComponent(state)}&scope=${encodeURIComponent('public_profile')}&response_type=code`
        :`https://secure.indeed.com/oauth/v2/authorize?client_id=${encodeURIComponent(c.id)}&redirect_uri=${redir}&response_type=code&state=${encodeURIComponent(state)}`;
      window.open(auth,'sf-signin-'+site,'popup=yes,width=520,height=740');
    },
    briefdisconnect:t=>{const site=t.dataset.site,b=data();if(b.accounts[site])b.accounts[site]={connected:false};done()},
    briefdeep:async()=>{
      const b=data(),p=b.preferences;b.query=($('bq')&&val('bq').trim())||b.query;b.place=($('bp')&&val('bp').trim())||b.place;
      const fits=localOpportunities().slice(0,4).map(j=>`${j.org} (${j.score}/100): ${j.why}`).join('\n');
      const resume=profileText().slice(0,8000);
      const appCtx=JSON.stringify(collectJobContext()).slice(0,2500);
      try{
        const r=await SFResearch.search(`Find up to 8 current job opportunities in ${b.place} for ${b.query}. Use this candidate profile and prefer employers where the resume shows a realistic chance of success, including Ottawa hospitals such as Montfort and The Ottawa Hospital when the profile supports nursing, bilingual, or clinical care work.\nProfile:\n${resume||'none'}\nApp context:\n${appCtx}\nLocal matrix fits:\n${fits||'none'}\nReturn ONLY JSON array with title, org, location, url, reason, fit, schedule, pay, commute. Ratings are 1 to 5. Prefer verified current postings with direct URLs.`,{topic:'jobs',json:true,search:true,maxOut:1800});
        let a=Array.isArray(r.data)?r.data:[];
        if(!a.length&&r.text){const m=r.text.match(/\[[\s\S]*\]/);if(m)a=JSON.parse(m[0])}
        b.results=a.filter(x=>x&&x.title).map((x,i)=>({id:'job_'+Date.now().toString(36)+'_'+i,title:String(x.title),org:String(x.org||''),location:String(x.location||b.place),url:safe(x.url),reason:String(x.reason||''),fit:+x.fit||3,schedule:+x.schedule||3,pay:+x.pay||3,commute:+x.commute||3}));
        b.results.sort((x,y)=>score(y)-score(x));
        if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('plan',0.85,undefined,{source:'job-search'});
        done();
      }catch(e){toast(e.message||'Job search failed')}
    },
    briefsavefound:t=>{const b=data(),j=b.results.find(x=>x.id===t.dataset.id);if(j){b.jobs.push({...j,id:Date.now().toString(36)});done()}},
    briefapply:t=>{const j=data().results.find(x=>x.id===t.dataset.id);if(j&&safe(j.url)){j.applied=true;window.open(j.url,'_blank','noopener');done()}},
    briefadd:()=>{const title=val('jt').trim();if(!title)return toast('Add a job title first');const j={id:Date.now().toString(36),title,url:safe(val('ju').trim())};CRIT.forEach(([k])=>{j[k]=+val('j_'+k)});data().jobs.push(j);done()},
    briefapplied:t=>{const j=data().jobs.find(x=>x.id===t.dataset.id);if(j){j.applied=!j.applied;if(j.applied&&window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('plan',1,undefined,{source:'job-applied'});done()}},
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
    if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('plan',0.75,undefined,{source:'resume-background'});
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
      if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('plan',0.9,undefined,{source:'job-account'});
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
