// ==================== RENDER: STUDY ====================
function renderStudy(v){
  if(sub=='anat'){
    if(typeof renderModelsView==='function'){renderModelsView(v);return}
  }
  if(sub=='notes'){
    if(typeof renderStudyNotes==='function'){renderStudyNotes(v);return}
  }
  if(sub=='labs'){
    const labs=allLabs(), L=labs[labIdx]||labs[0];
    const renderPatientChart=(lab)=>{
      const ch=lab&&lab.chart;
      if(!ch){
        return `<div class="sq-tile" style="margin-bottom:10px"><b>Clinical Brief</b><div class="m" style="margin-top:4px">${esc((lab&&lab.scenario)||'Review patient findings before proceeding.')}</div></div>`;
      }
      return `<table class="chart-table" aria-label="Patient Chart">
        <tbody>
          <tr><th>Patient</th><td><b>${esc(ch.patientName||'—')}</b> · ${esc(ch.ageSex||'—')} · MRN ${esc(ch.mrn||'—')}</td></tr>
          <tr><th>Allergies</th><td>${esc(ch.allergies||'NKDA')}</td></tr>
          <tr><th>Diagnosis</th><td>${esc(ch.dx||'—')}</td></tr>
          <tr><th>Vitals</th><td>${esc(ch.vitals||'—')}</td></tr>
          <tr><th>Orders</th><td>${esc(ch.orders||'—')}</td></tr>
          <tr><th>HPI / Notes</th><td>${esc(ch.hpi||lab.scenario||'—')}</td></tr>
        </tbody>
      </table>`;
    };
    if(labVerifyOpen){
      const missedCount=L.steps.filter((_,i)=>labAudit[i]=='miss'||labAudit[i]=='sterile').length;
      const typedCount=String(labTyped||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean).length;
      v.innerHTML=`<div class="c sq-card sf-wide-panel">
        <div class="pillbar" style="border-bottom:1px solid var(--bd);padding-bottom:8px;margin-bottom:10px">
          <h2>Blind OSCE: ${esc(L.title)}</h2>
          <div class="sf-actions-tight">
            <span class="m">${L.steps.length} rubric steps</span>
            <button class="b sm" style="margin:0" data-a="labexit">← Exit</button>
          </div>
        </div>
        ${renderPatientChart(L)}
        <div class="m" style="margin-bottom:10px">Blind Mode Active — rubric steps and verbal script stay hidden until submission.</div>
        ${!labSubmitted?`
          <div class="grid-2">
            <div class="c sq-card">
              <h3>1. Voice Talk-Through &amp; Step Recall</h3>
              <div class="sf-actions-tight" style="margin-bottom:6px">
                <button class="b pri" data-a="lvrec">${labListening?'■ Stop Speaking':'Start Talk-Through'}</button>
                <button class="b sm" data-a="labaddstep">+ Step Line</button>
              </div>
              <div id="labSpokenLive" class="sq-tile sf-note-body" style="margin:6px 0;display:${labSpoken?'block':'none'}">${esc(labSpoken)}</div>
              <textarea id="labTypeIn" placeholder="Type each action or verbal line as you perform it (Ctrl+Enter submits)" style="min-height:110px;margin-top:4px">${esc(labTyped)}</textarea>
              <div class="m" style="margin-top:4px">${typedCount} line${typedCount===1?'':'s'} logged${labSpoken?' · Voice transcript active':''}</div>
            </div>
            <div class="c sq-card">
              <h3>2. Camera &amp; Kinetic Observer</h3>
              <div class="sf-actions-tight">
                <button class="b sm${labCamOn?' err':''}" data-a="labcam">${labCamOn?'■ Stop Camera':'Start Camera'}</button>
                <label class="b sm">Photo / Paper<input type="file" id="labPaperIn" accept="image/*" capture="environment" style="display:none"></label>
              </div>
              ${labCamOn?`<div class="lab-cam-wrap"><video id="labCamVid" class="cam-preview" autoplay playsinline muted></video><canvas id="labKineticCanvas" class="lab-kinetic-canvas"></canvas></div><div id="labFrameCnt" class="m">${labFrames.length} snapshots captured</div><div id="labKineticStat" class="m">Steadiness ${labKinetic.steadyPct}% · Sterile breaches: ${labKinetic.breaches} · Pauses: ${labKinetic.pauses}</div>`:''}
              ${labFrames.length&&!labCamOn?`<div class="frame-strip">${labFrames.map(f=>`<img src="data:image/jpeg;base64,${f.data||f}">`).join('')}</div>`:''}
              ${labPaperB64?'<div class="m" style="margin-top:6px">Photo attached.</div>':''}
              <details style="margin-top:10px" open>
                <summary class="m" style="cursor:pointer"><b>Kinetic Movement Feedback</b></summary>
                <div class="m" style="margin-top:6px;display:flex;flex-direction:column;gap:6px">
                  <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-kinetic="sterile"${labKinetic.sterile?' checked':''}> Sterile boundary awareness (hands above waist)</label>
                  <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-kinetic="cadence"${labKinetic.cadence?' checked':''}> Step sequence timing &amp; pause detection</label>
                  <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-kinetic="overlay"${labKinetic.overlay?' checked':''}> Live sterile-zone overlay on camera</label>
                </div>
              </details>
            </div>
          </div>
          <button class="b pri" style="width:100%;min-height:48px;font-size:16.5px;margin:0" data-a="labsubmit"${labBusy?' disabled':''}>${labBusy?'Preparing Post-Session Debrief…':'Finish & Start Post-Debrief'}</button>
        `:`
          <div class="sq-tile sf-pre sf-note-body" style="margin-bottom:12px">${esc(labGradeRes)}</div>
          ${labFrames.length?`<div class="c sq-card"><h3>Captured Checkpoints</h3><div class="frame-strip">${labFrames.map(f=>`<div><img src="data:image/jpeg;base64,${f.data||f}"><div class="m" style="font-size:11px;text-align:center">${esc(f.ts||'')}</div></div>`).join('')}</div></div>`:''}
          <div class="grid-2" style="margin-top:12px">
            <div class="c sq-card">
              <div class="pillbar"><h3>Post-Blind Self-Audit (Kinetic Steps)</h3>${missedCount?`<button class="b sm pri" data-a="labcards" style="margin:0">+ ${missedCount} Missed → Cards</button>`:''}</div>
              ${L.steps.map((s,i)=>{const st=labAudit[i]||'';return `<div class="audit-row">
                <div class="row-body"><b>${i+1}.</b> ${esc(s)}</div>
                <div class="audit-btns">
                  <button class="audit-btn${st=='ok'?' ok':''}" data-a="labaudit" data-i="${i}" data-v="ok">Done</button>
                  <button class="audit-btn${st=='miss'?' no':''}" data-a="labaudit" data-i="${i}" data-v="miss">Missed</button>
                  <button class="audit-btn${st=='sterile'?' st':''}" data-a="labaudit" data-i="${i}" data-v="sterile">Sterility</button>
                </div>
              </div>`}).join('')}
            </div>
            <div class="c sq-card">
              <h3>Required Verbal Script Rubric</h3>
              ${L.verbal.map((s,i)=>`<div class="row"><b>${i+1}.</b><span class="row-body">${esc(s)}</span></div>`).join('')}
              <h3 style="margin-top:14px">Guided Debrief Q&amp;A</h3>
              ${labDebrief.map(m=>`<div class="sq-tile sf-note-body" style="margin:4px 0"><b>${m.r=='u'?'You':'Preceptor'}:</b> ${esc(m.t)}</div>`).join('')}
              <div class="sf-inline-pair" style="margin-top:6px">
                <input id="labDebIn" placeholder="Ask a debrief question">
                <button class="b pri sm" data-a="labdeb"${labDebriefBusy?' disabled':''}>${labDebriefBusy?'…':'Ask'}</button>
              </div>
            </div>
          </div>
          <button class="b pri" data-a="labretry">Practice Blind Again</button>
        `}
      </div>`;
      return;
    }
    v.innerHTML=`<div class="grid-asym">
      <div class="c sq-card">
        <div class="pillbar" style="margin-bottom:8px">
          <h2>Labs &amp; Patient Charts</h2>
          <div class="sf-actions-tight">
            <label class="b sm" style="margin:0;cursor:pointer">Upload Patient Chart<input type="file" id="labChartIn" accept=".json,.txt,.md,.pdf,image/*" style="display:none"></label>
            <button class="b sm pri" style="margin:0" data-a="labnew">+ Custom Case</button>
          </div>
        </div>
        ${labs.map((x,i)=>{
          const ch=x.chart;
          return `<div class="sq-tile" style="margin-bottom:8px">
            <div class="pillbar">
              <b>${esc(x.title)}</b>
              <button class="b sm pri" style="margin:0;flex-shrink:0" data-a="labstart" data-i="${i}">Blind Practice</button>
            </div>
            ${ch?`<div class="m" style="margin-top:4px">${esc(ch.patientName||'Patient')} · ${esc(ch.ageSex||'')} · ${esc(ch.dx||'')}</div>`:`<div class="m" style="margin-top:4px">${esc(x.scenario||'')}</div>`}
          </div>`;
        }).join('')}
      </div>
      ${labCreateOpen?`<div class="c sq-card"><h3>Create Custom Case &amp; Chart</h3>
        <input id="lcTitle" placeholder="Technique / Case Title">
        <input id="lcPatient" placeholder="Patient Name / Age / Sex (optional)">
        <textarea id="lcScen" placeholder="Clinical Scenario / HPI"></textarea>
        <textarea id="lcSteps" placeholder="Ordered Kinetic Steps (one per line)"></textarea>
        <textarea id="lcVerb" placeholder="Required Verbalizations (one per line)"></textarea>
        <button class="b pri" data-a="lcsave">Save Case</button>
      </div>`:'<div class="c sq-card"><h3>Blind OSCE Practice</h3><div class="m">Each lab opens a structured patient chart. Upload your own patient chart (.json, .txt, .md, .pdf, or image) to build a custom case.</div></div>'}
    </div>`;
    return;
  }
  if(sub=='qm'){
    v.innerHTML=`${hierBarHTML()}<div class="sf-toolbar">${deckSel()}<div class="sf-actions-tight"><button class="b sm${qmTab=='quiz'?' pri':''}" data-a="qmtab" data-v="quiz">Quiz</button><button class="b sm${qmTab=='match'?' pri':''}" data-a="qmtab" data-v="match">Match</button></div></div>`;
    if(qmTab=='quiz'){
      if(!qz&&!nextQ()){v.innerHTML+='<div class="c">Quiz needs at least 4 cards in this deck.</div>';return}
      const q=qz;v.innerHTML+=`<div class="c"><div class="m"><b>Score ${q.ok}/${q.n}</b></div><div class="q">${esc(q.c.front)}</div>${q.o.map((x,i)=>`<button class="b opt${q.pick!=null?(x==q.c.back?' ok':i==q.pick?' no':''):''}" data-a="pick" data-i="${i}">${esc(x)}</button>`).join('')}${q.pick!=null?'<button class="b pri" data-a="nq">Next</button>':''}</div>`;
    }else{
      if(!mt)matchStart();
      if(!mt){v.innerHTML+='<div class="c">Match needs at least 4 cards.</div>';return}
      v.innerHTML+=`<div class="c"><div class="m"><b>${mt.end?'Done in '+((mt.end-mt.t0)/1e3).toFixed(1)+'s':'Match pairs'}</b></div><div class="match-grid">${mt.t.map((x,i)=>`<button class="b match-tile${mt.sel===i?' pri':''}"${mt.done.has(x.k)?' style="visibility:hidden"':''} data-a="mp" data-i="${i}">${esc(x.x)}</button>`).join('')}</div>${mt.end?'<div class="sf-actions"><button class="b pri" data-a="mn2">Play Again</button></div>':''}</div>`;
    }
    return;
  }
  if(sub=='problems'){
    if(window.SFProblems){SFProblems.render(v);return}
  }
  if(sub=='lib'){
    const crsOpts=[...new Set([...(S.plan.courses||[]).map(c=>c.name).filter(Boolean),...courseList()])];
    const deckOpts=[...new Set([...decks(),...(S.plan.courses||[]).map(c=>c.name).filter(Boolean)])];
    const tabsBar=`<div class="settings-tabs" role="tablist">
      <button class="b sm${libTab==='cards'?' pri':''}" role="tab" data-a="libtab" data-v="cards">Browse (${S.cards.length})</button>
      <button class="b sm${libTab==='add'?' pri':''}" role="tab" data-a="libtab" data-v="add">Add Card</button>
      <button class="b sm${libTab==='import'?' pri':''}" role="tab" data-a="libtab" data-v="import">Import</button>
    </div>`;

    if(libTab==='add'){
      const defDeck=deck!=='All'?deck:(fCourse!=='All'?fCourse:'');
      v.innerHTML=`<div class="sf-compact">${tabsBar}
        <div class="c">
          <div class="pillbar" style="margin-bottom:12px">
            <h2>Add Card</h2>
            <div class="sf-actions-tight">
              <button class="b sm${addTagsOpen?' pri':''}" data-a="togaddtags">Tags ${addTagsOpen?'▴':'▾'}</button>
              <button class="b sm${addAiOpen?' pri':''}" data-a="togaddai">From Passage ${addAiOpen?'▴':'▾'}</button>
            </div>
          </div>
          <label class="m"><b>Deck</b>
            <input id="d" list="deckList" placeholder="General (or type a new deck name)" value="${esc(defDeck)}">
            <datalist id="deckList">${deckOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
          </label>
          ${addTagsOpen?`<div class="grid-3 sf-gap-6" style="margin-bottom:4px">
            <input id="progIn" placeholder="Program (e.g. BScN)" value="${esc(fProg!='All'?fProg:'')}">
            <input id="crsIn" list="crsList" placeholder="Course / Year" value="${esc(fCourse!='All'?fCourse:'')}">
            <datalist id="crsList">${crsOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
            <input id="unitIn" placeholder="Week / Unit" value="${esc(fUnit!='All'?fUnit:'')}">
          </div>`:''}
          ${addAiOpen?`<div class="card-edit-box" style="margin:6px 0 12px">
            <label class="m"><b>Paste a passage to generate 5 flashcards</b>
              <textarea id="p" style="min-height:76px" placeholder="Paste lecture notes or textbook text…"></textarea>
            </label>
            <button class="b pri sm" data-a="gen"${!hasAI()||genBusy?' disabled':''}>${genBusy?'Generating…':'Generate 5 Cards'}</button>
          </div>`:''}
          <div class="pillbar" style="margin-bottom:2px">
            <span class="m"><b>Front</b></span>
            <button class="b sm" type="button" style="margin:0;min-height:28px;padding:2px 9px;font-size:12px" data-a="clozewrap" title="Wrap selection as {{c1::...}} (Ctrl+Shift+C)">[...] Cloze</button>
          </div>
          <textarea id="f" style="min-height:84px" placeholder="Question, prompt, or {{c1::cloze blank}}…"></textarea>
          <label class="m"><b>Back / Rationale</b> <span style="font-weight:400">(optional for Cloze cards)</span>
            <textarea id="b" style="min-height:80px" placeholder="Answer, mechanism, or extra notes…"></textarea>
          </label>
          <div class="pillbar" style="margin-top:8px">
            <div class="sf-actions-tight">
              <button class="b pri" data-a="add">Add Card</button>
              <span class="m" style="font-size:12.5px">⌘/Ctrl + Enter</span>
            </div>
            <button class="b sm" style="margin:0" data-a="libtab" data-v="import">Import CSV →</button>
          </div>
          ${addMsg?`<div class="m" style="margin-top:10px">${esc(addMsg)}</div>`:''}
        </div>
      </div>`;
      return;
    }

    if(libTab==='import'){
      v.innerHTML=`<div class="sf-narrow">${tabsBar}
        <div class="c sq-card">
          <h2>Import Flashcards</h2>
          <div class="sf-meta">Paste lines as <code>Front, Back</code> or tab-separated Anki/Quizlet exports, or load a <code>.csv</code> / <code>.tsv</code> / <code>.txt</code> file.</div>
          <label class="m"><b>Target Deck</b>
            <input id="d" list="deckList" placeholder="Imported" value="${esc(deck!=='All'?deck:(fCourse!=='All'?fCourse:''))}">
            <datalist id="deckList">${deckOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
          </label>
          <div class="grid-3 sf-gap-6">
            <input id="progIn" placeholder="Program (optional)" value="${esc(fProg!='All'?fProg:'')}">
            <input id="crsIn" list="crsList" placeholder="Course (optional)" value="${esc(fCourse!='All'?fCourse:'')}">
            <datalist id="crsList">${crsOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
            <input id="unitIn" placeholder="Unit (optional)" value="${esc(fUnit!='All'?fUnit:'')}">
          </div>
          <div class="sf-actions" style="margin-bottom:8px">
            <label class="b sm">Choose .csv / .tsv / .txt File<input type="file" id="impFile" accept=".csv,.tsv,.txt" style="display:none"></label>
          </div>
          <textarea id="impTxt" style="min-height:110px" placeholder="Term [tab or comma] Definition"></textarea>
          <button class="b pri" data-a="impcsv">Import Cards</button>
          ${addMsg?`<div class="m" style="margin-top:8px">${esc(addMsg)}</div>`:''}
        </div>
        <div class="c sq-card">
          <h2>Import Custom 3D Models (.glb / .gltf)</h2>
          <input id="v3Name" placeholder="Model name (e.g. Realistic Heart)">
          <input type="file" id="v3File" accept=".glb,.gltf">
          <div id="v3Msg" class="m"></div>
          ${(S.models3d||[]).length?`<div style="margin-top:8px">${S.models3d.map(m=>`<div class="row"><div class="row-body"><b>${esc(m.name)}</b></div><div class="sf-actions-tight"><button class="b sm pri" data-a="v3open" data-v="custom:${esc(m.id)}">Open in Models</button><button class="b sm" data-a="v3del" data-id="${esc(m.id)}">✕</button></div></div>`).join('')}</div>`:''}
        </div>
      </div>`;
      return;
    }

    if(libTab==='notes'){
      const libDocs=S.lib||[];
      v.innerHTML=`<div class="sf-wide-panel">${tabsBar}
        <div class="c">
          <div class="pillbar" style="margin-bottom:10px">
            <h2>Notes &amp; Slides (Reader Shelf)</h2>
            <div class="sf-actions-tight">
              <label class="b sm" style="margin:0">+ Import .pdf / .pptx / .txt<input type="file" id="noteReaderFile" accept=".pdf,.pptx,.docx,.txt,.md" style="display:none"></label>
              <button class="b sm pri" style="margin:0" data-a="libtab" data-v="import">Import Tab →</button>
            </div>
          </div>
          ${rMsg?`<div class="m" style="margin-bottom:8px">${esc(rMsg)}</div>`:''}
          ${libDocs.length?`<div class="grid-3">${libDocs.map(d=>{
            const badge=d.ext||(d.isPdf?'PDF':'TXT');
            return `<div class="c" style="margin:0">
              <div class="pillbar"><b>${esc(d.title)}</b><span class="badge info">${esc(badge)}</span></div>
              <div class="m" style="margin:6px 0">Page ${(d.pos||0)+1}/${d.n} · ~${estMinutesLeft(d)} min left</div>
              <div class="sf-actions-tight">
                <button class="b pri sm" data-a="ropen" data-id="${d.id}">Open in Reader</button>
                <button class="b sm" data-a="libdocgen" data-id="${d.id}"${bookGenBusyId==='n:'+d.id?' disabled':''}>${bookGenBusyId==='n:'+d.id?'…':'→ Cards'}</button>
                <button class="b sm" data-a="rdel" data-id="${d.id}">✕</button>
              </div>
            </div>`;
          }).join('')}</div>`:'<div class="m">No imported slides or notes yet. Use Import to add .pptx, .pdf, .docx, or .txt files to read here.</div>'}
        </div>
        ${S.docs.length?`<div class="c">
          <h3>Saved Quick Notes &amp; Links (${S.docs.length})</h3>
          <div class="sf-scroll-q">
            ${S.docs.map(d=>`<div class="row">
              <div class="row-body">
                <b>${esc(d.title)}</b>
                ${d.body?`<div class="m" style="margin-top:2px">${esc(String(d.body).slice(0,110))}${String(d.body).length>110?'…':''}</div>`:''}
                ${/^https?:\/\//.test(d.url||'')?`<div class="m"><a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">Open Link ↗</a></div>`:''}
              </div>
              <div class="sf-actions-tight">
                ${d.body?`<button class="b sm" data-a="docread" data-id="${d.id}">Open in Reader</button>`:''}
                <button class="b sm" data-a="ndel" data-id="${d.id}">✕</button>
              </div>
            </div>`).join('')}
          </div>
        </div>`:''}
      </div>`;
      return;
    }

    const q=libQuery.trim().toLowerCase();
    const hasActiveFilter=(fProg!=='All'||fCourse!=='All'||fUnit!=='All');
    const filt=S.cards.filter(c=>{
      if(!matchHier(c))return false;
      if(!q)return true;
      return `${c.front||''} ${c.back||''} ${c.deck||''} ${c.course||''} ${c.unit||''}`.toLowerCase().includes(q);
    });
    v.innerHTML=`<div class="sf-wide-panel">${tabsBar}
      <div class="sf-toolbar">
        <div class="sf-actions-tight" style="flex:1;min-width:220px">
          <input id="libSearch" placeholder="Search front, back, or deck…" value="${esc(libQuery)}" style="margin:0;flex:1;min-width:160px">
          <button class="b sm${studyFilterOpen||hasActiveFilter?' pri':''}" data-a="togstudyfilt">Filter${hasActiveFilter?' ●':''} ${studyFilterOpen?'▴':'▾'}</button>
        </div>
        <button class="b pri sm" style="margin:0" data-a="libtab" data-v="add">+ Add Card</button>
      </div>
      ${studyFilterOpen?hierBarHTML():''}
      <div class="c sq-card">
        <div class="pillbar" style="margin-bottom:6px">
          <h3>Card Library</h3>
          <span class="m">${filt.length} of ${S.cards.length}</span>
        </div>
        <div class="sf-scroll-q">
          ${filt.map(c=>`<div class="sq-tile" style="margin-bottom:6px;display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
            <div class="row-body">
              <b>${esc(c.front)}</b>${(c.leech||(c.lapses||0)>=4)?' <span class="m">[Tricky]</span>':''}${c.testSeed?' <span class="m">[Test]</span>':''}
              <div class="m">${esc(c.deck||c.course||'General')}${c.unit?' · '+esc(c.unit):''} — ${esc(c.back)}</div>
            </div>
            <div class="sf-actions-tight">
              <button class="b sm" data-a="libedit" data-id="${c.id}">${esc(tr('editCard'))}</button>
              <button class="b sm" data-a="del" data-id="${c.id}">✕</button>
            </div>
          </div>`).join('')||'<div class="m">No cards match this search or filter.</div>'}
        </div>
      </div>
    </div>`;
    return;
  }
  // Default Study: Class-filtered square Card Preview (no bubbles, no visible timer) -> Full-Screen Review
  const qRev=String(reviewQuery||'').trim().toLowerCase();
  const availClasses=[...new Set((S.cards||[]).map(c=>c.course||c.deck||'General').filter(Boolean))].sort();
  if(!Array.isArray(selectedClasses))selectedClasses=[];
  // Only show cards from selected class(es); default to first class when none chosen
  if(!selectedClasses.length&&availClasses.length)selectedClasses=[availClasses[0]];
  const selSet=new Set(selectedClasses.filter(cl=>availClasses.includes(cl)));
  if(!selSet.size&&availClasses.length){selSet.add(availClasses[0]);selectedClasses=[availClasses[0]]}

  const classCards=(S.cards||[]).filter(c=>{
    const cn=c.course||c.deck||'General';
    if(selSet.size&&!selSet.has(cn))return false;
    if(!matchHier(c))return false;
    if(qRev&&!`${c.front||''} ${c.back||''} ${c.deck||''} ${c.course||''} ${c.unit||''} ${c.program||''}`.toLowerCase().includes(qRev))return false;
    return true;
  });
  const basePool=classCards.filter(c=>(c.due||0)<=Date.now());
  const focused=focusCardId?S.cards.find(c=>c.id==focusCardId):null;
  const alerts=upcomingExamAlerts();

  if(!reviewActive&&!focused){
    // [FEATURE_FLAG: DECK_CONFIRM_GRID] Potential future feature: multi-deck grid confirmation matrix
    const hasTestDecks=(S.cards||[]).some(c=>c.testSeed);
    v.innerHTML=`<div class="sf-wide-panel" style="max-width:980px;margin:0 auto">
      ${alerts.length?alerts.slice(0,2).map(al=>{
        const pace=window.SFBrain&&SFBrain.examPaceFor?SFBrain.examPaceFor(al):null;
        return `<div class="sq-tile" style="margin-bottom:10px"><div class="pillbar">
          <div><b>${esc(tr('examPrep'))}:</b> ${esc(pace?pace.summary:al.ev.title)} <span class="m">· ${esc(al.ev.date)}</span></div>
          ${al.matched.length?`<button class="b sm pri" style="margin:0" data-a="examprep" data-id="${al.ev.id}">${esc(tr('filterStudy'))}</button>`:''}
        </div></div>`;
      }).join(''):''}
      <div class="c sq-card">
        <div class="pillbar" style="margin-bottom:10px">
          <h2>Flashcard Review</h2>
          <div class="sf-actions-tight">
            ${hasTestDecks?'<button class="b sm" data-a="cleartestdecks">Remove Test Decks</button>':'<button class="b sm" data-a="loadtestdecks">Load 5 Test Decks</button>'}
            <button class="b sm" data-a="libaddopen">+ Add Card</button>
            <button class="b pri" data-a="revstart"${!basePool.length?' disabled':''}>Start Review (${basePool.length} due)</button>
          </div>
        </div>
        <div class="sf-toolbar" style="margin-bottom:10px">
          <input id="revSearch" placeholder="Search cards in selected classes…" value="${esc(reviewQuery)}" style="margin:0;flex:1;min-width:180px">
          <button class="b sm${interleaveMode?' pri':''}" data-a="toginterleave">${tr('interleave')}</button>
        </div>
        <div class="m" style="margin-bottom:6px"><b>Classes</b> (select one or more)</div>
        <div class="sq-class-strip" style="margin-bottom:14px">
          ${availClasses.map(cl=>{
            const cnt=(S.cards||[]).filter(c=>(c.course||c.deck||'General')===cl).length;
            const on=selSet.has(cl);
            return `<button class="b sm sq-class-btn${on?' pri':''}" data-a="revclass" data-v="${esc(cl)}">${esc(cl)} (${cnt})</button>`;
          }).join('')||'<span class="m">No classes yet. Add cards in Study → Cards.</span>'}
        </div>
        <div class="pillbar" style="margin-bottom:8px">
          <h3 style="margin:0">Card Preview (${classCards.length})</h3>
          <span class="m">${basePool.length} due now</span>
        </div>
        ${classCards.length?`<div class="sq-preview-grid">${classCards.slice(0,60).map(c=>`<button type="button" class="sq-preview-card" data-a="revfocuscard" data-id="${c.id}">
          <div class="sq-preview-front">${esc(c.front)}</div>
          <div class="m" style="font-size:11.5px;margin-top:6px">${esc(c.course||c.deck||'General')}</div>
        </button>`).join('')}</div>`:`<div class="m">No cards in the selected classes.</div>`}
      </div>
    </div>`;
    return;
  }

  const d=basePool;
  if(focused){curCard=focused}
  else{focusCardId=null;if(!curCard||!d.includes(curCard)){curCard=d[0]||null;curConf='';whyNote='';cardEditOpen=false;cardStartedTs=Date.now()}}
  if(curCard&&!cardStartedTs)cardStartedTs=Date.now();
  const isLeech=curCard&&((curCard.lapses||0)>=4||curCard.leech);

  const reviewInner=`
    ${focused?`<div class="sq-tile" style="max-width:760px;width:100%;margin:0 auto 10px"><div class="pillbar"><span><b>${esc(tr('focusedLeech'))}</b></span><button class="b sm" style="margin:0" data-a="exitfocus">${esc(tr('exitFocus'))}</button></div></div>`:''}
    ${curCard?`<div class="c sq-card sf-study-card" style="max-width:760px;width:100%;margin:0 auto">
      <div class="pillbar">
        <span class="m">${esc(curCard.program||'General')} › ${esc(curCard.course||curCard.deck)} › ${esc(curCard.unit||'Unit 1')}</span>
        <div class="sf-actions-tight">
          <span class="m">${focused?'Focused':d.length+' due'}</span>
          <button class="b sm" data-a="cedit">${esc(tr('editCard'))}</button>
        </div>
      </div>
      ${isLeech?`<div class="sq-tile" style="margin:8px 0"><div class="pillbar"><span><b>Tricky card (${curCard.lapses||0} lapses):</b> ${esc(tr('leechWarn'))}</span><button class="b sm" style="margin:0" data-a="leechreset" data-id="${curCard.id}">${esc(tr('resetLeech'))}</button></div></div>`:''}
      ${cardEditOpen?`<div class="card-edit-box">
        <div class="grid-3 sf-gap-6">
          <input id="ceProg" value="${esc(curCard.program||'General')}" placeholder="Program">
          <input id="ceCrs" value="${esc(curCard.course||curCard.deck||'General')}" placeholder="Course">
          <input id="ceUnit" value="${esc(curCard.unit||'Unit 1')}" placeholder="Unit">
        </div>
        <input id="ceDeck" value="${esc(curCard.deck||'General')}" placeholder="Deck">
        <textarea id="ceFront" style="min-height:68px" placeholder="Front">${esc(curCard.front)}</textarea>
        <textarea id="ceBack" style="min-height:68px" placeholder="Back">${esc(curCard.back)}</textarea>
        <div class="sf-actions">
          <button class="b pri sm" data-a="csave">${esc(tr('save'))}</button>
          <button class="b sm" data-a="cedit">${esc(tr('cancel'))}</button>
        </div>
      </div>`:`
      <div class="q">${typeof renderClozeHTML==='function'?renderClozeHTML(curCard.front,cardShown):esc(curCard.front)}</div>
      <textarea id="ans" placeholder="Type answer (optional)">${esc(cardAns)}</textarea>
      ${!cardShown?`
        <div class="m"><b>${esc(tr('confPrompt'))}</b></div>
        <div class="conf-row">
          ${[['low','low'],['med','med'],['high','high']].map(([k,lbl])=>`<button class="b sm conf-btn${curConf==k?' sel':''}" data-a="conf" data-v="${k}">${esc(tr(lbl))}</button>`).join('')}
        </div>
        <button class="b pri" data-a="show">${esc(tr('showAns'))}</button>
      `:`
        <div class="sf-study-reveal">
          ${(!hasCloze(curCard.front)||(curCard.back&&curCard.back!==extractClozeAnswers(curCard.front)))?`<div class="q" style="border-top:1px solid var(--bd)">${esc(curCard.back)}</div>`:''}
          ${curCard.whyNote?`<div class="sq-tile sf-note-body"><b>Saved Rationale:</b> ${esc(curCard.whyNote)}</div>`:''}
          <label class="m" style="display:block;margin-top:6px"><b>${esc(tr('whyPrompt'))}</b>
            <input id="whyIn" placeholder="1-line rationale / mechanism…" value="${esc(whyNote||curCard.whyNote||'')}">
          </label>
          <div class="r4"><button class="b err" data-a="rate" data-q="0">Again</button><button class="b" data-a="rate" data-q="1">Hard</button><button class="b pri" data-a="rate" data-q="2">Good</button><button class="b" data-a="rate" data-q="3">Easy</button></div>
        </div>
      `}`}
      <div style="margin-top:10px" class="pillbar">
        <button class="b sm" style="margin:0" data-a="togCardOpt">Card Options ${cardOptOpen?'▴':'▾'}</button>
        <span class="m" style="font-size:12px">Keys: Space flip · 1–4 rate · Esc finish</span>
      </div>
      ${cardOptOpen?`<div class="sf-actions-tight" style="margin-top:6px"><button class="b sm" data-a="gr">Check Answer</button><button class="b sm" data-a="ex">Explain</button><button class="b sm" data-a="mn">Mnemonic</button></div>`:''}
      ${cardFb?`<div class="sq-tile sf-note-body" style="margin-top:8px">${esc(cardFb)}</div>`:''}
    </div>`:`<div class="c sq-card" style="max-width:600px;margin:0 auto;text-align:center"><h2>All caught up!</h2><button class="b pri" style="margin-top:10px" data-a="sfinish">Finish Review</button></div>`}`;

  if(reviewFs){
    v.innerHTML=`<div class="study-review-fs">
      <div class="study-review-fs-top">
        <div class="sf-actions-tight">
          <b>${esc(deck==='All'?'Flashcard Review':deck)}</b>
          <span class="m">${d.length} remaining</span>
        </div>
        <button class="b sm pri" style="margin:0" data-a="sfinish">Finish</button>
      </div>
      <div class="study-review-fs-stage">${reviewInner}</div>
    </div>`;
    return;
  }
  v.innerHTML=`<div class="sf-narrow">${reviewInner}</div>`;
}

// ==================== RENDER: TRACKING ====================
function renderTracking(v){
  const tStr=today();
  const rev7=Object.entries(S.mind.rev).filter(([d])=>d>=addDays(tStr,-7)).reduce((a,[,n])=>a+n,0);
  const foc7=Object.entries(S.mind.focus).filter(([d])=>d>=addDays(tStr,-7)).reduce((a,[,n])=>a+n,0);
  const B=bookStats(), rows=ACH();
  const leeches=S.cards.filter(c=>c.leech||(c.lapses||0)>=4);
  if(sub=='wins'){
    const earned=rows.filter(x=>x.done), upcoming=rows.filter(x=>!x.done);
    v.innerHTML=`<div class="grid-2">
      <div class="c">
        <h2>${tr('wins')}</h2>
        <input id="winTxt" placeholder="e.g. Completed first IV check-off calmly">
        <button class="b pri sm" data-a="winadd">+ Record Entry</button>
        ${S.mind.wins.slice().reverse().map(w=>`<div class="row"><div style="flex:1"><b>${esc(w.txt)}</b> <span class="badge info">${esc(w.d)}</span></div><button class="b sm" data-a="windel" data-id="${w.id}">✕</button></div>`).join('')||'<div class="m" style="margin-top:8px">Nothing recorded yet.</div>'}
      </div>
      <div class="c">
        <div class="pillbar"><h2>Silent Milestones</h2><span class="badge ok">${earned.length} reached</span></div>
        ${earned.map(x=>`<div class="row"><div style="flex:1"><b>${esc(x.t)}</b><div class="m">${esc(x.d)}</div></div><span class="badge ok">${esc(S.mind.badges[x.id]||'Reached')}</span></div>`).join('')||'<div class="m">No milestones reached yet.</div>'}
        ${upcoming.length?`<details style="margin-top:10px"><summary class="m"><b>View remaining milestones (${upcoming.length})</b></summary>
          <div style="margin-top:6px">${upcoming.map(x=>`<div class="row"><div style="flex:1"><span>${esc(x.t)}</span> <span class="m">(${esc(x.p)})</span></div></div>`).join('')}</div>
        </details>`:''}
      </div>
    </div>`;
    return;
  }
  if(sub=='screentime'){
    const H=(S.hub&&S.hub.st)||{}, dKey=logicalDay();
    const sx=H[dKey]||[];
    const avg=Math.round([...Array(7)].reduce((s,_,i)=>s+(H[addDays(dKey,-i)]||[]).reduce((a,x)=>a+x.m,0),0)/7);
    v.innerHTML=`${typeof hubTabsHTML==='function'?hubTabsHTML():''}<div class="c sf-narrow">
      <div class="pillbar"><h2>${tr('screentime')}</h2><button class="b sm" style="margin:0" data-a="navgo" data-g="plan" data-s="cal">${esc(tr('today'))} →</button></div>
      <div class="m">Logical day: <b>${esc(dKey)}</b> (rolls over at ${S.hub.roll??4}:00)</div>
      <div class="st-form"><input id="sA" list="sApps" placeholder="App"><datalist id="sApps">${['Instagram','TikTok','YouTube','Safari','Messages','Reddit','Netflix','Games'].map(a=>`<option>${a}`).join('')}</datalist><input id="sM" type="number" inputmode="numeric" placeholder="min"><button class="b pri sm" data-h="st">+</button></div>
      <div class="m" style="margin-top:8px">${sx.map((x,i)=>`${esc(x.a)} ${x.m}m <button class="b sm" data-h="stx" data-i="${i}">✕</button>`).join(' ')||'—'}</div>
      <div class="m" style="margin:8px 0">7-day avg: <b>${avg} min/day</b></div>
      <button class="b sm" data-h="stg">AI Goal</button>
      ${S.hub&&S.hub.sg?`<div class="notice info">${esc(S.hub.sg)} <button class="b sm" data-h="sga">+ Goals</button></div>`:''}
    </div>`;
    return;
  }
  if(sub=='finance'){
    if(typeof renderFinance==='function'){renderFinance(v);return}
  }
  if(sub=='consistency'){
    const confAll=S.cards.flatMap(c=>c.confHist||[]);
    const hi=confAll.filter(x=>x.conf=='high'), md=confAll.filter(x=>x.conf=='med'), lo=confAll.filter(x=>x.conf=='low');
    const acc=arr=>arr.length?Math.round(arr.filter(x=>x.q>=2).length/arr.length*100)+'%':'—';
    const highWrong=hi.filter(x=>x.q==0).length;
    const overconf=hi.length?Math.round(highWrong/hi.length*100)+'%':'—';
    const timedC=S.cards.filter(c=>+c.avgSec>0);
    const avgPace=timedC.length?(timedC.reduce((a,c)=>a+(+c.avgSec||0),0)/timedC.length).toFixed(1)+'s':'—';
    v.innerHTML=`<div class="grid-2">
      <div class="c"><h2>${tr('consistency')}</h2>
        <div class="mgrid m4">
          <div class="mbox"><b>${rev7}</b><span>7d Reviews</span></div>
          <div class="mbox"><b>${foc7}m</b><span>7d Focus</span></div>
          <div class="mbox"><b>${B.streak}d</b><span>Read Streak</span></div>
          <div class="mbox"><b>${avgPace}</b><span>Avg Card Pace</span></div>
        </div>
        <h3 style="margin-top:12px">${esc(tr('calibration'))}</h3>
        <div class="mgrid m4">
          <div class="mbox"><b>${acc(hi)}</b><span>High-Conf Acc (${hi.length})</span></div>
          <div class="mbox"><b>${overconf}</b><span>Overconfidence (${highWrong})</span></div>
          <div class="mbox"><b>${acc(md)}</b><span>Med-Conf Acc (${md.length})</span></div>
          <div class="mbox"><b>${acc(lo)}</b><span>Low-Conf Acc (${lo.length})</span></div>
        </div>
        <div class="m">Mastered words: <b>${S.words.filter(w=>w.lvl==4).length}/${S.words.length}</b></div>
      </div>
      <div class="c"><h2>Leeches (${leeches.length})</h2>
        ${leeches.map(c=>`<div class="row"><div class="row-body"><b>${esc(c.front)}</b><div class="m">${esc(c.program||'General')} › ${esc(c.course||c.deck)} › ${esc(c.unit||'Unit 1')} · Lapses: ${c.lapses||0}</div></div><div class="sf-actions-tight"><button class="b sm pri" data-a="leechfix" data-id="${c.id}">Review</button><button class="b sm" data-a="leechreset" data-id="${c.id}">${esc(tr('resetLeech'))}</button></div></div>`).join('')||'<div class="m">No leeches detected.</div>'}
      </div>
    </div>`;
    return;
  }
  const list=S.plan.goals.filter(g=>goalFilter=='all'||g.cat==goalFilter);
  v.innerHTML=`${typeof hubTabsHTML==='function'?hubTabsHTML():''}<div class="grid-asym">
    <div class="c"><h2>${tr('goals')}</h2>
      <input id="glTitle" placeholder="Goal title">
      <div class="grid-2" style="gap:8px"><select id="glCat"><option value="Academic">Academic</option><option value="Personal">Personal</option></select><input id="glDate" type="date" value="${addDays(tStr,30)}"></div>
      <button class="b pri" data-a="gladd">+ ${tr('goals')}</button>
    </div>
    <div>
      <div style="margin-bottom:10px">${['all','Academic','Personal'].map(f=>`<button class="b sm${goalFilter==f?' pri':''}" data-a="glfilt" data-v="${f}">${f=='all'?tr('all'):f}</button>`).join('')}</div>
      ${list.map(g=>`<div class="c"><div class="pillbar"><b>${esc(g.title)}</b><span class="badge info">${esc(g.cat)}</span></div><div class="m">${esc(g.date||'—')} · <b>${g.prog}%</b></div><input type="range" data-glprog="${g.id}" min="0" max="100" step="5" value="${g.prog}"><button class="b sm" data-a="gldel" data-id="${g.id}">✕</button></div>`).join('')||'<div class="c m">—</div>'}
    </div>
  </div>`;
}
