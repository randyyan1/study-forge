// ==================== BRIEFING, JOB LINKS & PROFILES ====================
(()=>{
  const data=()=>{
    const b=S.briefing=S.briefing||{};
    b.links=b.links||{};b.jobs=Array.isArray(b.jobs)?b.jobs:[];
    b.query=b.query||'personal support worker';b.place=b.place||'Ottawa, ON';
    return b;
  };
  const SITES={linkedin:'LinkedIn',indeed:'Indeed',instagram:'Instagram'};
  const CRIT=[['fit','Fit',3],['schedule','Works with school',3],['pay','Pay',2],['commute','Commute',1]];
  const score=j=>Math.round(CRIT.reduce((n,[k,,w])=>n+w*(+j[k]||3),0)/CRIT.reduce((n,c)=>n+c[2],0)*20);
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
      v.innerHTML=window.briefingHomeHTML()+`<details class="card"><summary>Edit profile links</summary>
        ${Object.keys(SITES).map(k=>`<label class="m">${SITES[k]}<input id="bl_${k}" placeholder="https://..." value="${esc(b.links[k]||'')}"></label>`).join('')}
        <button class="b sm pri" data-a="brieflinks">Save links</button></details>`;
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

  const done=()=>{save();render()};
  Object.assign(ACTIONS,{
    brieflinks:()=>{const b=data();Object.keys(SITES).forEach(k=>{b.links[k]=safe(val('bl_'+k).trim())});done()},
    briefsearch:()=>{const b=data();b.query=val('bq').trim();b.place=val('bp').trim();done()},
    briefadd:()=>{const title=val('jt').trim();if(!title)return toast('Add a job title first');
      const j={id:Date.now().toString(36),title,url:safe(val('ju').trim())};CRIT.forEach(([k])=>{j[k]=+val('j_'+k)});
      data().jobs.push(j);done()},
    briefapplied:t=>{const j=data().jobs.find(x=>x.id===t.dataset.id);if(j){j.applied=!j.applied;done()}},
    briefdel:t=>{const b=data();b.jobs=b.jobs.filter(x=>x.id!==t.dataset.id);done()}
  });
})();
