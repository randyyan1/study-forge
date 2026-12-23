// ==================== BRIEFING, JOB LINKS & PROFILES ====================
(()=>{
  const data=()=>{
    const b=S.briefing=S.briefing||{};
    b.links=b.links||{};b.jobs=Array.isArray(b.jobs)?b.jobs:[];
    b.query=b.query||'personal support worker';b.place=b.place||'Ottawa, ON';
    b.preferences=b.preferences||{};b.preferences.skills=b.preferences.skills||'';b.preferences.schedule=b.preferences.schedule||'';b.preferences.minPay=b.preferences.minPay||'';b.preferences.remote=b.preferences.remote||'';b.preferences.resume=b.preferences.resume||'';
    return b;
  };
  const SITES={linkedin:'LinkedIn',indeed:'Indeed',instagram:'Instagram'};
  const CRIT=[['fit','Fit',3],['schedule','Works with school',3],['pay','Pay',2],['commute','Commute',1]];
  const score=j=>{const p=data().preferences, weights={fit:4,schedule:3,pay:2,commute:1};const hasResume=!!p.resume;weights.fit+=hasResume?1:0;weights.schedule+=p.schedule?1:0;return Math.round(CRIT.reduce((n,[k,,w])=>n+(weights[k]||w)*(+j[k]||3),0)/CRIT.reduce((n,[k,,w])=>n+(weights[k]||w),0)*20)};
  const safe=u=>/^https:\/\//i.test(u||'')?u:'';
  const link=(u,label)=>`<a class="b sm" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
  const ranked=()=>data().jobs.slice().sort((a,b)=>score(b)-score(a));

  window.briefingHomeHTML=()=>{
    const b=data(),open=ranked().filter(j=>!j.applied),mine=Object.keys(SITES).filter(k=>safe(b.links[k]));
    return `<section class="c sq-card home-briefing">
      <div class="pillbar"><h2>Briefing</h2><span class="badge info">Today</span></div>
      <div class="home-briefing-block"><b>Study</b><div class="sf-actions-tight" style="margin-top:6px">
        <button class="b sm pri" data-a="navgo" data-g="study" data-s="review">Review flashcards</button>
        <button class="b sm" data-a="navgo" data-g="plan" data-s="grades">GPA</button>
      </div></div>
      <div class="home-briefing-block"><b>Jobs</b><div class="m">${open.length?`${open.length} saved to review · Top: ${esc(open[0].title)} (${score(open[0])}/100)`:'No saved jobs waiting.'}</div>
        <button class="b sm" style="margin-top:7px" data-a="navgo" data-g="brief" data-s="jobs">Job briefing</button></div>
      ${mine.length?`<div class="home-briefing-links"><span class="m">Profiles</span> ${mine.map(k=>link(b.links[k],SITES[k])).join(' ')}</div>`:''}
    </section>`;
  };

  window.renderBriefing=v=>{
    const b=data(),q=encodeURIComponent(b.query),l=encodeURIComponent(b.place);
    if(sub!=='jobs'){
      v.innerHTML=window.briefingHomeHTML()+`<div class="card"><b>Job search settings</b><div class="m">Calibrate your search, connect public profile links, and add resume context in Settings.</div><button class="b sm pri" data-a="settab" data-v="jobs">Open job settings</button></div>`;
      return;
    }
    v.innerHTML=`<h2>Recommended job searches</h2>
      <div class="card"><label class="m">Job<input id="bq" value="${esc(b.query)}"></label><label class="m">Where<input id="bp" value="${esc(b.place)}"></label>
      <button class="b sm pri" data-a="briefsearch">Update</button>
      <div>${link(`https://ca.indeed.com/jobs?q=${q}&l=${l}`,'Indeed')} ${link(`https://www.linkedin.com/jobs/search/?keywords=${q}&location=${l}`,'LinkedIn')} ${link(`https://www.jobbank.gc.ca/jobsearch/jobsearch?searchstring=${q}&locationstring=${l}`,'Job Bank')}</div></div>
      <div class="card"><b>Save a posting</b><input id="jt" placeholder="Job title and employer"><input id="ju" placeholder="https:// link to posting">
      ${CRIT.map(([k,n])=>`<label class="m">${n} (1-5)<select id="j_${k}">${[1,2,3,4,5].map(i=>`<option${i===3?' selected':''}>${i}</option>`).join('')}</select></label>`).join('')}
      <button class="b sm pri" data-a="briefadd">Add to decision matrix</button></div>
      ${ranked().map(j=>`<div class="card"><b>${score(j)}/100 · ${esc(j.title)}</b>${j.applied?' <span class="m">Applied</span>':''}<div>
        ${safe(j.url)?link(j.url,'Open posting'):''} <button class="b sm" data-a="briefapplied" data-id="${j.id}">${j.applied?'Undo':'Mark applied'}</button>
        <button class="b sm" data-a="briefdel" data-id="${j.id}">Remove</button></div></div>`).join('')}`;
  };

  window.jobSettingsHTML=()=>{const b=data(),p=b.preferences;return `<h2>Job Search Settings</h2><div class="card"><b>Search profile</b><label class="m">Roles and keywords<input id="bq" value="${esc(b.query)}" placeholder="Role, skills, keywords"></label><label class="m">Location<input id="bp" value="${esc(b.place)}"></label><label class="m">Skills and experience<textarea id="bskills" placeholder="Skills, credentials, experience">${esc(p.skills)}</textarea></label><label class="m">Preferred schedule<input id="bschedule" value="${esc(p.schedule)}" placeholder="Part time, evenings, flexible"></label><label class="m">Minimum pay<input id="bpay" value="${esc(p.minPay)}" placeholder="e.g. $22/hour"></label><label class="m">Work setting<input id="bremote" value="${esc(p.remote)}" placeholder="On-site, hybrid, remote"></label><label class="m">Resume file<input type="file" id="bresume" accept=".txt,.md,.pdf,.doc,.docx"></label><div class="m">${p.resume?`Resume context saved (${p.resume.length.toLocaleString()} characters).`:'Resume text can be added as .txt or .md for local search context.'}</div><button class="b sm pri" data-a="briefsettings">Save search profile</button></div><div class="card"><b>Social and job profiles</b><div class="m">Save profile links to include them with your job brief. Account sign-in and private data access require provider authorization.</div>${Object.keys(SITES).map(k=>`<label class="m">${SITES[k]}<input id="bl_${k}" placeholder="https://..." value="${esc(b.links[k]||'')}"></label>`).join('')}<button class="b sm pri" data-a="brieflinks">Save profile links</button></div><div class="card"><b>Search workflow</b><div class="m">Search links use your role and location. Add promising postings to the matrix; fit and schedule preferences receive more weight in ranking.</div></div>`};

  const done=()=>{save();render()};
  Object.assign(ACTIONS,{
    brieflinks:()=>{const b=data();Object.keys(SITES).forEach(k=>{b.links[k]=safe(val('bl_'+k).trim())});done()},
    briefsettings:()=>{const b=data();b.query=val('bq').trim();b.place=val('bp').trim();b.preferences.skills=val('bskills').trim();b.preferences.schedule=val('bschedule').trim();b.preferences.minPay=val('bpay').trim();b.preferences.remote=val('bremote').trim();done()},
    briefsearch:()=>{const b=data();b.query=val('bq').trim();b.place=val('bp').trim();done()},
    briefadd:()=>{const title=val('jt').trim();if(!title)return toast('Add a job title first');
      const j={id:Date.now().toString(36),title,url:safe(val('ju').trim())};CRIT.forEach(([k])=>{j[k]=+val('j_'+k)});
      data().jobs.push(j);done()},
    briefapplied:t=>{const j=data().jobs.find(x=>x.id===t.dataset.id);if(j){j.applied=!j.applied;done()}},
    briefdel:t=>{const b=data();b.jobs=b.jobs.filter(x=>x.id!==t.dataset.id);done()}
  });
  document.addEventListener('change',async e=>{if(e.target.id!=='bresume'||!e.target.files?.[0])return;const f=e.target.files[0];if(f.size>2*1024*1024){toast('Resume file must be under 2 MB');return}if(!/\.(txt|md)$/i.test(f.name)){toast('For now, upload a plain text (.txt or .md) resume');return}try{data().preferences.resume=(await f.text()).slice(0,100000);save();render();toast('Resume context saved on this device')}catch(_){toast('Could not read resume file')}});
})();
