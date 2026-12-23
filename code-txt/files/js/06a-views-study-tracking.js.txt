// ==================== UNIFIED IMPORT PANEL (SETTINGS -> IMPORT) ====================
function importPanelHTML(){
  const progOpts=progList();
  const yearOpts=[...new Set(['Year 1','Year 2','Year 3','Year 4',...yearList()])];
  const crsOpts=courseList();
  const unitOpts=unitList();
  const defProg=prefillProg||(fProg!=='All'?fProg:'');
  const defYear=prefillYear||(fYear!=='All'?fYear:'Year 1');
  const defCrs=prefillCourse||(fCourse!=='All'?fCourse:'');
  const defUnit=prefillUnit||(fUnit!=='All'?fUnit:'');
  return `<div class="sf-narrow">
    <div class="c sq-card">
      <div class="pillbar" style="margin-bottom:8px">
        <h2>Import Notes &amp; Slides</h2>
        <button class="b sm" style="margin:0" data-a="navgo" data-g="study" data-s="notes">Open Notes Reader →</button>
      </div>
      <div class="grid-2 sf-gap-6" style="margin-bottom:6px">
        <input id="impNoteProg" list="impProgList" placeholder="Program" value="${esc(defProg)}">
        <input id="impNoteYear" list="impYearList" placeholder="Year" value="${esc(defYear)}">
        <input id="impNoteCrs" list="impCrsList" placeholder="Class" value="${esc(defCrs)}">
        <input id="impNoteUnit" list="impUnitList" placeholder="Unit / Module" value="${esc(defUnit)}">
      </div>
      <input id="impNoteTitle" placeholder="Note title (optional, for multi-picture notes)" style="margin-bottom:6px">
      <div class="sf-actions">
        <label class="b pri sm" style="cursor:pointer">+ Import Note / Slide Deck<input type="file" id="noteReaderFile" accept=".pdf,.pptx,.docx,.txt,.md,image/*" style="display:none"></label>
        <label class="b sm" style="cursor:pointer">+ Picture(s) to Note (OCR)<input type="file" id="notePicFile" accept="image/*" multiple style="display:none"></label>
      </div>
      ${rMsg?`<div class="m" style="margin-top:8px">${esc(rMsg)}</div>`:''}
      ${(S.lib||[]).length?`<div style="margin-top:10px">${(S.lib||[]).slice(-4).reverse().map(d=>`<div class="row">
        <div class="row-body">
          <b>${esc(d.title)}</b> <span class="m">· ${esc(d.ext||(d.isPdf?'PDF':'TXT'))} · ${d.n} page${d.n===1?'':'s'}</span>
          ${(d.program||d.course||d.unit)?`<div class="m">${esc(d.program||'General')} › ${esc(d.year||'Year 1')} › ${esc(d.course||'General')}${d.unit?' › '+esc(d.unit):''}</div>`:''}
        </div>
        <button class="b sm pri" data-a="libopenote" data-id="${esc(d.id)}">Open in Reader</button>
      </div>`).join('')}</div>`:''}
    </div>
    <div class="c sq-card">
      <h2>Add &amp; Import Flashcards</h2>
      <div class="grid-2 sf-gap-6">
        <input id="progIn" list="impProgList" placeholder="Program" value="${esc(defProg)}">
        <input id="yearIn" list="impYearList" placeholder="Year" value="${esc(defYear)}">
        <input id="crsIn" list="impCrsList" placeholder="Class" value="${esc(defCrs)}">
        <input id="unitIn" list="impUnitList" placeholder="Unit / Module" value="${esc(defUnit)}">
      </div>
      <input id="d" list="impCrsList" placeholder="Deck" value="${esc(defCrs||(deck!=='All'?deck:''))}">
      <div style="margin-top:8px">
        <div class="pillbar" style="margin-bottom:2px">
          <span class="m"><b>Front</b></span>
          <button class="b sm" type="button" style="margin:0;min-height:28px;padding:2px 9px;font-size:12px" data-a="clozewrap">[...] Cloze</button>
        </div>
        <textarea id="f" style="min-height:76px" placeholder="Front"></textarea>
        <label class="m"><b>Back</b>
          <textarea id="b" style="min-height:72px" placeholder="Back"></textarea>
        </label>
        <div class="sf-actions-tight" style="margin-top:4px">
          <select id="fAlign" class="compact-sel" aria-label="Alignment"><option value="center">Center</option><option value="left">Left</option></select>
          <button class="b pri" data-a="add">Add Card</button>
        </div>
      </div>
      <div style="border-top:1px solid var(--bd);margin:16px 0 12px;padding-top:12px">
        <h3 style="margin-bottom:6px">Note to Cards</h3>
        <div class="grid-2 sf-gap-6" style="margin-bottom:8px">
          <select id="ntcNoteSel" style="margin:0">
            <option value="">Choose a note</option>
            ${(S.lib||[]).map(d=>`<option value="lib:${esc(d.id)}"${ntcNoteId==='lib:'+d.id?' selected':''}>${esc(d.title)} (${esc(d.ext||'TXT')})</option>`).join('')}
            ${(S.docs||[]).filter(d=>d.body).map(d=>`<option value="doc:${esc(d.id)}"${ntcNoteId==='doc:'+d.id?' selected':''}>${esc(d.title)}</option>`).join('')}
          </select>
          <button class="b pri sm" style="width:100%;margin:0" data-a="ntcgen"${genBusy?' disabled':''}>${genBusy?'Generating Cards…':'Generate Cards from Note'}</button>
        </div>
        <textarea id="ntcText" style="min-height:80px" placeholder="Note text">${esc(ntcTextDraft)}</textarea>
      </div>
      <div style="border-top:1px solid var(--bd);margin:16px 0 12px;padding-top:12px">
        <h3 style="margin-bottom:6px">Bulk Import (.csv / .tsv / .txt)</h3>
        <div class="sf-actions" style="margin-bottom:8px">
          <label class="b sm">Choose .csv / .tsv / .txt File<input type="file" id="impFile" accept=".csv,.tsv,.txt" style="display:none"></label>
        </div>
        <textarea id="impTxt" style="min-height:110px" placeholder="Front, Back"></textarea>
        <button class="b pri" data-a="impcsv">Import Cards</button>
        ${addMsg?`<div class="m" style="margin-top:8px">${esc(addMsg)}</div>`:''}
      </div>
    </div>
    ${window.SFOcclusion?SFOcclusion.editorHTML():''}
    <div class="c sq-card">
      <div class="pillbar" style="margin-bottom:8px">
        <h2>Reader Books</h2>
        <button class="b sm" style="margin:0" data-a="navgo" data-g="read" data-s="reader">Open Reader Shelf →</button>
      </div>
      <input type="file" id="rf" accept=".pdf,.txt,.md">
      ${rMsg?`<div class="m" style="margin-top:8px">${esc(rMsg)}</div>`:''}
    </div>
    <div class="c sq-card">
      <h2>Import Custom 3D Models (.glb / .gltf)</h2>
      <input id="v3Name" placeholder="Model name">
      <input type="file" id="v3File" accept=".glb,.gltf">
      <div id="v3Msg" class="m"></div>
      ${(S.models3d||[]).length?`<div style="margin-top:8px">${S.models3d.map(m=>`<div class="row"><div class="row-body"><b>${esc(m.name)}</b></div><div class="sf-actions-tight"><button class="b sm pri" data-a="v3open" data-v="custom:${esc(m.id)}">Open in Models</button><button class="b sm" data-a="v3del" data-id="${esc(m.id)}">✕</button></div></div>`).join('')}</div>`:''}
    </div>
    <div class="c sq-card">
      <div class="pillbar" style="margin-bottom:8px">
        <h2>Finance Statements</h2>
        <button class="b sm" style="margin:0" data-a="navgo" data-g="finance" data-s="budget">Open Budget &amp; Cash →</button>
      </div>
      <div class="sf-actions">
        <label class="b sm" style="cursor:pointer">Import CSV<input type="file" id="finCsv" accept=".csv,.txt" style="display:none"></label>
      </div>
    </div>
    <div class="c sq-card">
      <div class="pillbar" style="margin-bottom:8px">
        <h2>Lab Patient Charts</h2>
        <button class="b sm" style="margin:0" data-a="navgo" data-g="study" data-s="labs">Open Labs →</button>
      </div>
      <div class="sf-actions">
        <label class="b sm" style="cursor:pointer">Upload Patient Chart<input type="file" id="labChartIn" accept=".json,.txt,.md,.pdf,image/*" style="display:none"></label>
      </div>
    </div>
    <datalist id="impProgList">${progOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="impYearList">${yearOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="impCrsList">${crsOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    <datalist id="impUnitList">${unitOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
  </div>`;
}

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
            <button class="b sm" data-a="libimport">Import in Settings →</button>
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
        <input id="lcPatient" placeholder="Patient Name / Age / Sex">
        <textarea id="lcScen" placeholder="Clinical Scenario / HPI"></textarea>
        <textarea id="lcSteps" placeholder="Ordered Kinetic Steps (one per line)"></textarea>
        <textarea id="lcVerb" placeholder="Required Verbalizations (one per line)"></textarea>
        <button class="b pri" data-a="lcsave">Save Case</button>
      </div>`:''}
    </div>`;
    return;
  }
  if(sub=='qm'){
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
    return;
  }
  if(sub=='problems'){
    if(window.SFProblems){SFProblems.render(v);return}
  }
  if(sub=='import'){
    settingsTab='import';
    setRoute('settings','');
    return;
  }
  if(sub=='library'||sub=='lib'){
    const all=libraryDecks();
    const q=libQuery.trim().toLowerCase();
    const uniq=a=>[...new Set(a)].sort((x,y)=>x.localeCompare(y));
    const progs=uniq(all.map(d=>d.program));
    const years=uniq(all.filter(d=>fProg==='All'||d.program===fProg).map(d=>d.year));
    const crs=uniq(all.filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)).map(d=>d.course));
    const units=uniq(all.filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)&&(fCourse==='All'||d.course===fCourse)).map(d=>d.unit));
    const hasF=fProg!=='All'||fYear!=='All'||fCourse!=='All';
    let rows=hasF?all.filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)&&(fCourse==='All'||d.course===fCourse)):[];
    if(q)rows=(hasF?rows:all).filter(d=>`${d.title} ${d.sub}`.toLowerCase().includes(q)||d.cards.some(c=>`${c.front} ${c.back}`.toLowerCase().includes(q))||d.notes.some(n=>String(n.doc.title||'').toLowerCase().includes(q)));
    v.innerHTML=`<div class="study-flat-lobby">
      <div class="pillbar" style="margin-bottom:14px"><h2 style="margin:0">Library</h2></div>
      <div class="study-flat-bar lib-bar">
        <select data-libfilt="prog" aria-label="Program"><option value="All">Program: All</option>${progs.map(x=>`<option value="${esc(x)}"${x===fProg?' selected':''}>${esc(x)}</option>`).join('')}</select>
        <select data-libfilt="year" aria-label="Year"><option value="All">Year: All</option>${years.map(x=>`<option value="${esc(x)}"${x===fYear?' selected':''}>${esc(x)}</option>`).join('')}</select>
        <select data-libfilt="course" aria-label="Class"><option value="All">Class: All</option>${crs.map(x=>`<option value="${esc(x)}"${x===fCourse?' selected':''}>${esc(x)}</option>`).join('')}</select>
        <select data-libfilt="unit" aria-label="Unit or Module"><option value="All" selected>Unit / Module: Select…</option>${units.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select>
        <input id="libSearch" placeholder="Search" value="${esc(libQuery)}" style="margin:0">
      </div>
      ${rows.length?`<div class="sq-preview-grid">${rows.map(d=>`<div class="study-flat-tile" data-a="libpreviewdeck" data-dk="${esc(d.key)}">
        <div class="deck-row-body"><div class="sq-preview-front">${esc(d.title)}</div><div class="m" style="font-size:12px">${esc(d.sub)}</div></div>
        <div class="sq-preview-meta">${d.cards.length} card${d.cards.length===1?'':'s'} · ${d.notes.length} note${d.notes.length===1?'':'s'}</div>
      </div>`).join('')}</div>`:''}
    </div>`;
    return;
  }
  // Default Study: Multi-deck selector lobby + Scrollable deck preview + Interleave modal
  const selProgOpts=progList();
  const selYearOpts=yearList();
  const selCrsOpts=courseList();
  const selUnitOpts=unitList();
  const allDecks=allDeckModules();
  selectedDeckKeys=selectedDeckKeys.filter(k=>allDecks.some(d=>d.key===k));
  const selDecks=allDecks.filter(d=>selectedDeckKeys.includes(d.key));
  const selectedCardCount=selDecks.reduce((n,d)=>n+d.cards.length,0);
  const hasFilter=(fProg!=='All'||fYear!=='All'||fCourse!=='All');
  const filteredDecks=hasFilter?allDecks.filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)&&(fCourse==='All'||d.course===fCourse)):[];
  const visibleDecks=[...selDecks,...filteredDecks.filter(d=>!selectedDeckKeys.includes(d.key))];
  const focused=focusCardId?S.cards.find(c=>c.id==focusCardId):null;

  if(!reviewActive&&!focused){
    v.innerHTML=`<div class="study-flat-lobby">
      <div class="pillbar" style="margin-bottom:14px">
        <h2 style="margin:0">Flashcard Review</h2>
        <button class="b pri" style="margin:0" data-a="revstart"${!selectedCardCount?' disabled':''}>Start Review</button>
      </div>

      <div class="study-flat-bar" aria-label="Select study hierarchy">
        <select data-revfilt="prog" aria-label="Program">
          <option value="All"${fProg==='All'?' selected':''}>Program: All</option>
          ${selProgOpts.map(x=>`<option value="${esc(x)}"${x===fProg?' selected':''}>${esc(x)}</option>`).join('')}
        </select>
        <select data-revfilt="year" aria-label="Year">
          <option value="All"${fYear==='All'?' selected':''}>Year: All</option>
          ${selYearOpts.map(x=>`<option value="${esc(x)}"${x===fYear?' selected':''}>${esc(x)}</option>`).join('')}
        </select>
        <select data-revfilt="course" aria-label="Class">
          <option value="All"${fCourse==='All'?' selected':''}>Class: All</option>
          ${selCrsOpts.map(x=>`<option value="${esc(x)}"${x===fCourse?' selected':''}>${esc(x)}</option>`).join('')}
        </select>
        <select data-revfilt="unit" aria-label="Unit or Module">
          <option value="All" selected>Unit / Module: Select…</option>
          ${selUnitOpts.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}
        </select>
        <button class="b sm" style="margin:0" data-a="openinterleave">${esc(tr('interleave'))}</button>
      </div>

      ${visibleDecks.length?`<div class="sq-preview-grid">${visibleDecks.map(dkObj=>{
        const isSel=selectedDeckKeys.includes(dkObj.key);
        return `<div class="study-flat-tile deck-row${isSel?' is-sel':''}" data-a="revpreviewdeck" data-dk="${esc(dkObj.key)}">
          <button type="button" class="deck-check${isSel?' on':''}" data-a="revtogdeck" data-dk="${esc(dkObj.key)}" aria-label="Select deck">${isSel?'✓':''}</button>
          <div class="deck-row-body">
            <div class="sq-preview-front">${esc(dkObj.course)} · ${esc(dkObj.unit)}</div>
            <div class="m" style="font-size:12px">${esc(dkObj.program)} › ${esc(dkObj.year)}</div>
          </div>
          <div class="sq-preview-meta">${dkObj.cards.length} card${dkObj.cards.length===1?'':'s'}</div>
        </div>`;
      }).join('')}</div>`:''}
    </div>`;
    return;
  }

  const d=reviewQueue.map(id=>(S.cards||[]).find(c=>c.id===id)).filter(Boolean);
  if(focused){curCard=focused}
  else{focusCardId=null;if(!curCard||!d.includes(curCard)){curCard=d[0]||null;curConf='';whyNote='';cardEditOpen=false;cardStartedTs=Date.now()}}
  if(curCard&&!cardStartedTs)cardStartedTs=Date.now();
  const isLeech=curCard&&((curCard.lapses||0)>=4||curCard.leech);
  const al=(curCard&&curCard.align==='left')?'al-left':'al-center';
  const animCls=(curCard&&window._sfAnimCard!==curCard.id)?' sf-study-card':'';
  if(curCard)window._sfAnimCard=curCard.id;
  const revCls=(curCard&&cardShown&&window._sfRevealCard!==curCard.id)?' sf-study-reveal':'';
  if(curCard&&cardShown)window._sfRevealCard=curCard.id;
  const whyQ=curCard?(curCard.aiWhyQ||(window.SFBrain&&SFBrain.buildOfflineCardWhyQ?SFBrain.buildOfflineCardWhyQ(curCard):'')):'';
  const isIo=!!(curCard&&curCard.io&&curCard.io.img);
  const title=(activeSession&&activeSession.title)||'Flashcard Review';

  let stageHtml='';
  if(!curCard){
    stageHtml=`<div class="rv-card al-center"><h2>All caught up!</h2></div>`;
  }else if(cardEditOpen){
    stageHtml=`<div class="rv-card al-left" style="justify-content:flex-start"><div class="card-edit-box" style="max-width:760px;width:100%;margin:0 auto">
      <div class="grid-2 sf-gap-6">
        <input id="ceProg" value="${esc(curCard.program||'General')}" placeholder="Program">
        <input id="ceYear" value="${esc(curCard.year||'Year 1')}" placeholder="Year">
        <input id="ceCrs" value="${esc(curCard.course||curCard.deck||'General')}" placeholder="Class">
        <input id="ceUnit" value="${esc(curCard.unit||'Unit 1')}" placeholder="Unit / Module">
      </div>
      <input id="ceDeck" value="${esc(curCard.deck||'General')}" placeholder="Deck">
      <textarea id="ceFront" style="min-height:68px" placeholder="Front">${esc(curCard.front)}</textarea>
      <textarea id="ceBack" style="min-height:68px" placeholder="Back">${esc(curCard.back)}</textarea>
      <div class="sf-actions">
        <select id="ceAlign" class="compact-sel" aria-label="Alignment"><option value="center"${al==='al-center'?' selected':''}>Center</option><option value="left"${al==='al-left'?' selected':''}>Left</option></select>
        <button class="b pri sm" data-a="csave">${esc(tr('save'))}</button>
        <button class="b sm" data-a="cedit">${esc(tr('cancel'))}</button>
      </div>
    </div></div>`;
  }else{
    stageHtml=`
      ${isLeech?`<div class="sq-tile" style="max-width:760px;width:100%;margin:0 auto 12px"><div class="pillbar"><span><b>Tricky card (${curCard.lapses||0} lapses)</b></span><button class="b sm" style="margin:0" data-a="leechreset" data-id="${curCard.id}">${esc(tr('resetLeech'))}</button></div></div>`:''}
      ${!cardShown?`<div class="rv-conf-wrap"><div class="rv-conf-lbl">${esc(tr('confMeter'))}</div><div class="rv-conf">${[['low','low'],['med','med'],['high','high']].map(([k,lbl])=>`<button class="b sm conf-btn${curConf==k?' sel':''}" data-a="conf" data-v="${k}">${esc(tr(lbl))}</button>`).join('')}</div></div>`:''}
      <div class="rv-card ${al}${animCls}">
        ${isIo?`<canvas class="io-canvas io-review" data-io-card="${esc(curCard.id)}" data-io-shown="${cardShown?1:0}"></canvas>`:`<div class="rv-q">${typeof renderClozeHTML==='function'?renderClozeHTML(curCard.front,cardShown):esc(curCard.front)}</div>`}
        ${!cardShown&&!isIo?`<textarea id="ans" class="rv-ans" placeholder="Type answer">${esc(cardAns)}</textarea>`:''}
        ${cardShown?`<div class="${revCls.trim()}">
          ${cardAns&&cardAns.trim()?`<div class="rv-your-ans"><div class="rv-your-lbl">${esc(tr('yourAns'))}</div><div>${esc(cardAns.trim())}</div></div>`:''}
          ${(isIo||!hasCloze(curCard.front)||(curCard.back&&curCard.back!==extractClozeAnswers(curCard.front)))?`<div class="rv-a">${esc(curCard.back)}</div>`:''}
          ${curCard.whyNote?`<div class="sq-tile sf-note-body" style="max-width:640px;margin:14px auto 0">${esc(curCard.whyNote)}</div>`:''}
          <div class="rv-why">
            <div class="rv-why-q">${esc(whyQ)}</div>
            <input id="whyIn" value="${esc(whyNote||curCard.whyNote||'')}">
          </div>
        </div>`:''}
      </div>
      <div class="rv-opts">
        <button class="b sm" data-a="gr">Check Answer</button>
        <button class="b sm" data-a="ex">Explain</button>
        <button class="b sm" data-a="mn">Mnemonic</button>
      </div>
      ${cardFb?`<div class="sq-tile rv-fb sf-pre">${esc(cardFb)}</div>`:''}`;
  }

  let botHtml='';
  if(curCard&&!cardEditOpen){
    botHtml=`<div class="study-review-fs-bot">${!cardShown
      ?`<button class="b pri rv-show" data-a="show">${esc(tr('showAns'))}</button>`
      :`<div class="r4"><button class="b err" data-a="rate" data-q="0">Again</button><button class="b" data-a="rate" data-q="1">Hard</button><button class="b pri" data-a="rate" data-q="2">Good</button><button class="b" data-a="rate" data-q="3">Easy</button></div>`}</div>`;
  }else if(!curCard){
    botHtml=`<div class="study-review-fs-bot"><button class="b pri rv-show" data-a="sfinish">Finish Review</button></div>`;
  }

  v.innerHTML=`<div class="study-review-fs">
    <div class="study-review-fs-top">
      <div class="sf-actions-tight">
        <b>${esc(title)}</b>
        ${focused?'':`<span class="m">${d.length} remaining</span>`}
      </div>
      <div class="sf-actions-tight">
        ${curCard&&!cardEditOpen?`<button class="b sm" style="margin:0" data-a="cedit">${esc(tr('editCard'))}</button>`:''}
        ${focused
          ?`<button class="b sm pri" style="margin:0" data-a="exitfocus">${esc(tr('close'))}</button>`
          :curCard?`<button class="b sm pri" style="margin:0" data-a="sfinish">Finish</button>`:''}
      </div>
    </div>
    <div class="study-review-fs-stage">${stageHtml}</div>
    ${botHtml}
  </div>`;
  return;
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
