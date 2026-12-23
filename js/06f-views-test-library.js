// ==================== DEDICATED STUDY -> TEST (QUIZ & MATCH) & SELF-CONTAINED LIBRARY DEPOSIT ====================
function renderTestView(v){
  const allMods=allTestModules();
  const uniq=a=>[...new Set(a)].sort((x,y)=>x.localeCompare(y));
  const progs=uniq(allMods.map(d=>d.program));
  const years=uniq(allMods.filter(d=>fProg==='All'||d.program===fProg).map(d=>d.year));
  const crs=uniq(allMods.filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)).map(d=>d.course));
  const units=uniq(allMods.filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)&&(fCourse==='All'||d.course===fCourse)).map(d=>d.unit));
  qmSelectedDeckKeys=qmSelectedDeckKeys.filter(k=>allMods.some(d=>d.key===k));
  const selMods=allMods.filter(d=>qmSelectedDeckKeys.includes(d.key));
  const selItemCount=selMods.reduce((n,d)=>n+(d.items||[]).length,0);
  const hasFilter=(fProg!=='All'||fYear!=='All'||fCourse!=='All');
  const filteredMods=hasFilter?allMods.filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)&&(fCourse==='All'||d.course===fCourse)):[];
  const visibleMods=[...selMods,...filteredMods.filter(d=>!qmSelectedDeckKeys.includes(d.key))];

  if(!qmActive){
    v.innerHTML=`<div class="study-flat-lobby">
      <div class="pillbar" style="margin-bottom:14px">
        <h2 style="margin:0">${esc(tr('qm'))}</h2>
        <div class="sf-actions-tight">
          <button class="b sm${qmTab=='quiz'?' pri':''}" style="margin:0" data-a="qmtab" data-v="quiz">Quiz</button>
          <button class="b sm${qmTab=='match'?' pri':''}" style="margin:0" data-a="qmtab" data-v="match">Match</button>
          ${(()=>{const ec=(window.SFBehavior&&SFBehavior.getErrorQueueItems)?SFBehavior.getErrorQueueItems().length:0;return ec?`<button class="b sm" style="margin:0" data-a="qmerrorstart">Error Queue (${ec})</button>`:''})()}
          <button class="b pri" style="margin:0" data-a="qmstart"${!selItemCount?' disabled':''}>Start ${esc(tr('qm'))}</button>
        </div>
      </div>
      <div class="study-flat-bar" aria-label="Select test hierarchy">
        <select data-qmfilt="prog" aria-label="Program">
          <option value="All"${fProg==='All'?' selected':''}>Program: All</option>
          ${progs.map(x=>`<option value="${esc(x)}"${x===fProg?' selected':''}>${esc(x)}</option>`).join('')}
        </select>
        <select data-qmfilt="year" aria-label="Year">
          <option value="All"${fYear==='All'?' selected':''}>Year: All</option>
          ${years.map(x=>`<option value="${esc(x)}"${x===fYear?' selected':''}>${esc(x)}</option>`).join('')}
        </select>
        <select data-qmfilt="course" aria-label="Class">
          <option value="All"${fCourse==='All'?' selected':''}>Class: All</option>
          ${crs.map(x=>`<option value="${esc(x)}"${x===fCourse?' selected':''}>${esc(x)}</option>`).join('')}
        </select>
        <select data-qmfilt="unit" aria-label="Unit or Module">
          <option value="All" selected>Unit / Module: Select…</option>
          ${units.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}
        </select>
        <button class="b sm" style="margin:0" data-a="openqminterleave">${esc(tr('interleave'))}</button>
      </div>
      ${visibleMods.length?`<div class="sq-preview-grid">${visibleMods.map(dkObj=>{
        const isSel=qmSelectedDeckKeys.includes(dkObj.key);
        const cnt=(dkObj.items||[]).length;
        return `<div class="study-flat-tile deck-row${isSel?' is-sel':''}" data-a="qmpreviewdeck" data-dk="${esc(dkObj.key)}">
          <button type="button" class="deck-check${isSel?' on':''}" data-a="qmtogdeck" data-dk="${esc(dkObj.key)}" aria-label="Select module">${isSel?'✓':''}</button>
          <div class="deck-row-body">
            <div class="sq-preview-front">${esc(dkObj.course)} · ${esc(dkObj.unit)}</div>
            <div class="m" style="font-size:12px">${esc(dkObj.program)} › ${esc(dkObj.year)}</div>
          </div>
          <div class="sq-preview-meta">${cnt} item${cnt===1?'':'s'}</div>
        </div>`;
      }).join('')}</div>`:''}
    </div>`;
    return;
  }

  const qmTitle=(activeSession&&activeSession.title)||tr('qm');
  let qmStage='', qmBot='', qmStat='', hideTopFinish=false;
  if(qmTab=='quiz'){
    if(!qz)nextQ();
    if(!qz){
      qmStage=`<div class="rv-card al-center"><h2>No items in selection</h2></div>`;
      qmBot=`<div class="study-review-fs-bot"><button class="b pri rv-show" data-a="qmfinish">Finish ${esc(tr('qm'))}</button></div>`;
      hideTopFinish=true;
    }else{
      const q=qz;
      qmStat=`Score ${q.ok}/${q.n}`;
      qmStage=`<div class="rv-card al-center sf-study-card">
        <div class="rv-q">${esc(q.c.front)}</div>
        <div class="qm-opt-list">${q.o.map((x,i)=>`<button class="b opt${q.pick!=null?(x==q.c.back?' ok':i==q.pick?' no':''):''}" data-a="pick" data-i="${i}">${esc(x)}</button>`).join('')}</div>
        ${q.pick!=null&&q.c.detail?`<div class="sq-tile sf-pre" style="max-width:680px;margin:14px auto 0;text-align:left">${esc(q.c.detail)}</div>`:''}
      </div>`;
      if(q.pick!=null){
        qmBot=`<div class="study-review-fs-bot"><button class="b pri rv-show" data-a="nq">Next</button></div>`;
      }
    }
  }else{
    if(!mt)matchStart();
    if(!mt){
      qmStage=`<div class="rv-card al-center"><h2>No items in selection</h2></div>`;
      qmBot=`<div class="study-review-fs-bot"><button class="b pri rv-show" data-a="qmfinish">Finish ${esc(tr('qm'))}</button></div>`;
      hideTopFinish=true;
    }else if(mt.end){
      const secs=((mt.end-mt.t0)/1e3).toFixed(1);
      qmStat=`Done in ${secs}s`;
      qmStage=`<div class="rv-card al-center sf-study-card"><h2>Matched in ${secs}s</h2></div>`;
      qmBot=`<div class="study-review-fs-bot"><div class="sf-actions-tight"><button class="b" style="margin:0" data-a="mn2">Play Again</button><button class="b pri" style="margin:0" data-a="qmfinish">Finish ${esc(tr('qm'))}</button></div></div>`;
      hideTopFinish=true;
    }else{
      qmStat=`${mt.done.size}/${mt.t.length/2} pairs`;
      qmStage=`<div class="qm-match-stage"><div class="match-grid">${mt.t.map((x,i)=>`<button class="b match-tile${mt.sel===i?' pri':''}"${mt.done.has(x.k)?' style="visibility:hidden"':''} data-a="mp" data-i="${i}">${esc(x.x)}</button>`).join('')}</div></div>`;
    }
  }

  v.innerHTML=`<div class="study-review-fs">
    <div class="study-review-fs-top">
      <div class="sf-actions-tight">
        <b>${esc(qmTitle)}</b>
        ${qmStat?`<span class="m">${esc(qmStat)}</span>`:''}
      </div>
      <div class="sf-actions-tight">
        <button class="b sm${qmTab=='quiz'?' pri':''}" style="margin:0" data-a="qmtab" data-v="quiz">Quiz</button>
        <button class="b sm${qmTab=='match'?' pri':''}" style="margin:0" data-a="qmtab" data-v="match">Match</button>
        <button class="b sm" style="margin:0" data-a="rnatfs">${esc(tr('fullscreen'))}</button>
        ${hideTopFinish?'':`<button class="b sm pri" style="margin:0" data-a="qmfinish">Finish</button>`}
      </div>
    </div>
    <div class="study-review-fs-stage">${qmStage}</div>
    ${qmBot}
  </div>`;
}

// Self-contained viewable deposit of QCards and Notes — NEVER links or redirects to other pages
function renderLibraryView(v){
  renderLibraryBody(v);
  v.insertAdjacentHTML('afterbegin','<div style="margin-bottom:8px"><button class="b sm" data-a="libimport">+ Import</button></div>');
}
function renderLibraryBody(v){
  const all=libraryDecks();
  if(libDepositKey){
    const d=all.find(x=>x.key===libDepositKey);
    if(d){
      const cardsHtml=d.cards.length?`<div style="margin-bottom:18px">
        <h3 style="margin-bottom:8px">QCards (${d.cards.length})</h3>
        <div class="sq-preview-grid">${d.cards.map(c=>`<div class="study-flat-tile" style="cursor:default;align-items:flex-start">
          <div class="deck-row-body">
            <div style="font-weight:600;margin-bottom:4px;white-space:pre-wrap">${esc(c.front)}</div>
            <div class="m" style="white-space:pre-wrap">${esc(c.back)}</div>
            ${c.genAngle?`<div class="sf-actions-tight" style="margin-top:6px"><span class="badge info">Matrix generated</span>${c.matrixRating?`<span class="badge ${c.matrixRating==='good'?'ok':'warn'}">${c.matrixRating==='good'?'Rated good':'Needs correction'}</span>`:`<button class="b sm" data-a="genrate" data-id="${esc(c.id)}" data-rating="good">Useful</button><button class="b sm" data-a="genrate" data-id="${esc(c.id)}" data-rating="bad">Needs correction</button>`}</div>`:''}
          </div>
          <button class="b sm" style="margin:0;flex-shrink:0" data-a="del" data-id="${c.id}" aria-label="Delete card">✕</button>
        </div>`).join('')}</div>
      </div>`:'';

      const notesHtml=d.notes.length?`<div>
        <h3 style="margin-bottom:8px">Notes (${d.notes.length})</h3>
        <div class="sq-preview-grid">${d.notes.map(n=>{
          const doc=n.doc;
          const isOpen=libViewingNoteId===doc.id;
          const isLib=n.kind==='lib';
          const inlineBody=isOpen?(()=>{
            if(isLib){
              const pgs=Array.isArray(libViewingNotePages)?libViewingNotePages:[];
              const imgs=Array.isArray(libViewingNoteImgs)?libViewingNoteImgs:[];
              if(pgs.length||imgs.length){
                const count=Math.max(pgs.length,imgs.length);
                return `<div class="lib-note-inline">${Array.from({length:count},(_,i)=>{
                  const imgPart=imgs[i]?`<img src="${imgs[i]}" alt="Page ${i+1}" style="display:block;max-width:100%;height:auto;border-radius:var(--r-sm);margin-bottom:8px">`:'';
                  const txtPart=pgs[i]?`<div style="margin-bottom:14px">${esc(pgs[i])}</div>`:'';
                  return `<div class="m" style="font-size:11px;font-weight:600;margin:${i?'12px':'0'} 0 4px">Page ${i+1}</div>${imgPart}${txtPart}`;
                }).join('')}</div>`;
              }
              return `<div class="lib-note-inline m">Empty note.</div>`;
            }
            return `<div class="lib-note-inline">${esc(doc.body||'Empty note.')}</div>`;
          })():'';
          return `<div class="study-flat-panel">
            <div class="pillbar" style="gap:10px">
              <div class="deck-row-body">
                <div class="sq-preview-front">${esc(doc.title||'Untitled Note')}</div>
                <div class="m" style="font-size:12px">${isLib?`${esc(doc.ext||(doc.isPdf?'PDF':'TXT'))} · ${doc.n||1} page${(doc.n||1)===1?'':'s'}`:'Text Note'}</div>
              </div>
              <div class="sf-actions-tight">
                <button class="b sm${isOpen?' pri':''}" style="margin:0" data-a="libtogglenote" data-kind="${esc(n.kind)}" data-id="${esc(doc.id)}">${isOpen?'Hide Note':'View Note'}</button>
                <button class="b sm" style="margin:0" data-a="${isLib?'rdel':'ndel'}" data-id="${esc(doc.id)}" aria-label="Delete note">✕</button>
              </div>
            </div>
            ${inlineBody}
          </div>`;
        }).join('')}</div>
      </div>`:'';

      v.innerHTML=`<div class="study-flat-lobby">
        <div class="pillbar" style="margin-bottom:14px">
          <div>
            <button class="b sm" style="margin:0 0 8px" data-a="libclosedeposit">← Back to Library</button>
            <h2 style="margin:0">${esc(d.title)}</h2>
            <div class="m">${esc(d.sub)} · ${d.cards.length} card${d.cards.length===1?'':'s'} · ${d.notes.length} note${d.notes.length===1?'':'s'}</div>
          </div>
        </div>
        ${(cardsHtml||notesHtml)?(cardsHtml+notesHtml):'<div class="m">Empty</div>'}
      </div>`;
      return;
    }
    libDepositKey='';
  }

  const q=libQuery.trim().toLowerCase();
  const uniq=a=>[...new Set(a)].sort((x,y)=>x.localeCompare(y));
  const progs=uniq(all.map(d=>d.program));
  const years=uniq(all.filter(d=>fProg==='All'||d.program===fProg).map(d=>d.year));
  const crs=uniq(all.filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)).map(d=>d.course));
  const units=uniq(all.filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)&&(fCourse==='All'||d.course===fCourse)).map(d=>d.unit));

  let rows=all.filter(d=>(d.cards.length>0||d.notes.length>0));
  if(fProg!=='All')rows=rows.filter(d=>d.program===fProg);
  if(fYear!=='All')rows=rows.filter(d=>d.year===fYear);
  if(fCourse!=='All')rows=rows.filter(d=>d.course===fCourse);
  if(q){
    rows=rows.filter(d=>
      `${d.title} ${d.sub}`.toLowerCase().includes(q)||
      d.cards.some(c=>`${c.front} ${c.back}`.toLowerCase().includes(q))||
      d.notes.some(n=>String(n.doc.title||'').toLowerCase().includes(q)||String(n.doc.body||'').toLowerCase().includes(q))
    );
  }

  v.innerHTML=`<div class="study-flat-lobby">
    <div class="pillbar" style="margin-bottom:14px"><h2 style="margin:0">Library</h2></div>
    <div class="study-flat-bar lib-bar">
      <select data-libfilt="prog" aria-label="Program"><option value="All">Program: All</option>${progs.map(x=>`<option value="${esc(x)}"${x===fProg?' selected':''}>${esc(x)}</option>`).join('')}</select>
      <select data-libfilt="year" aria-label="Year"><option value="All">Year: All</option>${years.map(x=>`<option value="${esc(x)}"${x===fYear?' selected':''}>${esc(x)}</option>`).join('')}</select>
      <select data-libfilt="course" aria-label="Class"><option value="All">Class: All</option>${crs.map(x=>`<option value="${esc(x)}"${x===fCourse?' selected':''}>${esc(x)}</option>`).join('')}</select>
      <select data-libfilt="unit" aria-label="Unit or Module"><option value="All" selected>Unit: All</option>${units.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select>
      <input id="libSearch" placeholder="Search" value="${esc(libQuery)}" style="margin:0">
    </div>
    ${rows.length?`<div class="sq-preview-grid">${rows.map(d=>`<div class="study-flat-tile" data-a="libopendeposit" data-dk="${esc(d.key)}">
      <div class="deck-row-body"><div class="sq-preview-front">${esc(d.title)}</div><div class="m" style="font-size:12px">${esc(d.sub)}</div></div>
      <div class="sq-preview-meta">${d.cards.length} card${d.cards.length===1?'':'s'} · ${d.notes.length} note${d.notes.length===1?'':'s'}</div>
    </div>`).join('')}</div>`:`<div class="m">No saved QCards or Notes yet.</div>`}
  </div>`;
}
