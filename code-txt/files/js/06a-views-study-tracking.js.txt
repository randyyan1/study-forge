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
      <div class="sf-meta">Import <code>.pdf</code>, <code>.pptx</code>, <code>.docx</code>, <code>.txt</code>, or <code>.md</code> files to read in Study → Notes (with Original Layout &amp; Continuous Scroll) and organize in Library.</div>
      <div class="grid-2 sf-gap-6" style="margin-bottom:6px">
        <input id="impNoteProg" list="impProgList" placeholder="Program (optional, e.g. BScN)" value="${esc(defProg)}">
        <input id="impNoteYear" list="impYearList" placeholder="Year (optional, e.g. Year 1)" value="${esc(defYear)}">
        <input id="impNoteCrs" list="impCrsList" placeholder="Class (optional)" value="${esc(defCrs)}">
        <input id="impNoteUnit" list="impUnitList" placeholder="Unit / Module (optional)" value="${esc(defUnit)}">
      </div>
      <div class="sf-actions">
        <label class="b pri sm" style="cursor:pointer">+ Import Note / Slide Deck<input type="file" id="noteReaderFile" accept=".pdf,.pptx,.docx,.txt,.md" style="display:none"></label>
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
      <h2>Import Flashcards</h2>
      <div class="sf-meta">Paste lines as <code>Front, Back</code> or tab-separated Anki/Quizlet exports, or load a <code>.csv</code> / <code>.tsv</code> / <code>.txt</code> file.</div>
      <div class="grid-2 sf-gap-6">
        <input id="progIn" list="impProgList" placeholder="Program (e.g. BScN)" value="${esc(defProg)}">
        <input id="yearIn" list="impYearList" placeholder="Year (e.g. Year 1)" value="${esc(defYear)}">
        <input id="crsIn" list="impCrsList" placeholder="Class (e.g. Pharmacology)" value="${esc(defCrs)}">
        <input id="unitIn" list="impUnitList" placeholder="Unit / Module (e.g. Unit 1)" value="${esc(defUnit)}">
      </div>
      <input id="d" list="impCrsList" placeholder="Deck label (defaults to Class)" value="${esc(defCrs||(deck!=='All'?deck:''))}">
      <div class="sf-actions" style="margin-bottom:8px">
        <label class="b sm">Choose .csv / .tsv / .txt File<input type="file" id="impFile" accept=".csv,.tsv,.txt" style="display:none"></label>
      </div>
      <textarea id="impTxt" style="min-height:110px" placeholder="Term [tab or comma] Definition"></textarea>
      <button class="b pri" data-a="impcsv">Import Cards</button>
      ${addMsg?`<div class="m" style="margin-top:8px">${esc(addMsg)}</div>`:''}
    </div>
    <div class="c sq-card">
      <div class="pillbar" style="margin-bottom:8px">
        <h2>Reader Books</h2>
        <button class="b sm" style="margin:0" data-a="navgo" data-g="read" data-s="reader">Open Reader Shelf →</button>
      </div>
      <div class="sf-meta">Import PDF (Original Layout + Dyslexic Reflow) or .txt/.md files. Stored offline in IndexedDB.</div>
      <input type="file" id="rf" accept=".pdf,.txt,.md">
      ${rMsg?`<div class="m" style="margin-top:8px">${esc(rMsg)}</div>`:''}
    </div>
    <div class="c sq-card">
      <h2>Import Custom 3D Models (.glb / .gltf)</h2>
      <input id="v3Name" placeholder="Model name (e.g. Realistic Heart)">
      <input type="file" id="v3File" accept=".glb,.gltf">
      <div id="v3Msg" class="m"></div>
      ${(S.models3d||[]).length?`<div style="margin-top:8px">${S.models3d.map(m=>`<div class="row"><div class="row-body"><b>${esc(m.name)}</b></div><div class="sf-actions-tight"><button class="b sm pri" data-a="v3open" data-v="custom:${esc(m.id)}">Open in Models</button><button class="b sm" data-a="v3del" data-id="${esc(m.id)}">✕</button></div></div>`).join('')}</div>`:''}
    </div>
    <div class="c sq-card">
      <div class="pillbar" style="margin-bottom:8px">
        <h2>Finance Statements</h2>
        <button class="b sm" style="margin:0" data-a="navgo" data-g="finance" data-s="budget">Open Budget &amp; Cash →</button>
      </div>
      <div class="sf-meta">Import bank or card CSV/TXT statements to categorize spend in Finance.</div>
      <div class="sf-actions">
        <label class="b sm" style="cursor:pointer">Import CSV<input type="file" id="finCsv" accept=".csv,.txt" style="display:none"></label>
      </div>
    </div>
    <div class="c sq-card">
      <div class="pillbar" style="margin-bottom:8px">
        <h2>Lab Patient Charts</h2>
        <button class="b sm" style="margin:0" data-a="navgo" data-g="study" data-s="labs">Open Labs →</button>
      </div>
      <div class="sf-meta">Import a patient chart (.json, .txt, .md, .pdf, or image) to create a custom Blind OSCE case.</div>
      <div class="sf-actions">
        <label class="b sm" style="cursor:pointer">Upload Patient Chart<input type="file" id="labChartIn" accept=".json,.txt,.md,.pdf,image/*" style="display:none"></label>
      </div>
    </div>
    <div class="m" style="text-align:center;margin-top:6px">Restore a full backup in Sync &amp; Backup.</div>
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
        <input id="lcPatient" placeholder="Patient Name / Age / Sex (optional)">
        <textarea id="lcScen" placeholder="Clinical Scenario / HPI"></textarea>
        <textarea id="lcSteps" placeholder="Ordered Kinetic Steps (one per line)"></textarea>
        <textarea id="lcVerb" placeholder="Required Verbalizations (one per line)"></textarea>
        <button class="b pri" data-a="lcsave">Save Case</button>
      </div>`:'<div class="c sq-card"><h3>Blind OSCE Practice</h3><div class="m">Each lab opens a structured patient chart. Import your own patient chart in Settings → Import (.json, .txt, .md, .pdf, or image) to build a custom case.</div></div>'}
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
  if(sub=='import'){
    settingsTab='import';
    setRoute('settings','');
    return;
  }
  if(sub=='library'||sub=='lib'){
    const progOpts=progList();
    const yearOpts=[...new Set(['Year 1','Year 2','Year 3','Year 4',...yearList()])];
    const crsOpts=courseList();
    const unitOpts=unitList();
    const defProg=prefillProg||(fProg!=='All'?fProg:'');
    const defYear=prefillYear||(fYear!=='All'?fYear:'Year 1');
    const defCrs=prefillCourse||(fCourse!=='All'?fCourse:'');
    const defUnit=prefillUnit||(fUnit!=='All'?fUnit:'');
    const q=libQuery.trim().toLowerCase();

    // Build Program -> Year -> Class -> Unit/Module tree from cards, empty Anki-style units, and classified notes
    const tree={};
    const ensureNode=(pr,yr,cr,un)=>{
      const P=String(pr||'General').trim()||'General';
      const Y=String(yr||'Year 1').trim()||'Year 1';
      const C=String(cr||'General').trim()||'General';
      const U=String(un||'Unit 1').trim()||'Unit 1';
      tree[P]=tree[P]||{};
      tree[P][Y]=tree[P][Y]||{};
      tree[P][Y][C]=tree[P][Y][C]||{units:{},notes:[]};
      if(U){
        tree[P][Y][C].units[U]=tree[P][Y][C].units[U]||{cards:[],notes:[],unitId:''};
      }
      return tree[P][Y][C];
    };

    (S.studyUnits||[]).forEach(u=>{
      const cls=ensureNode(u.program,u.year,u.course,u.unit);
      const un=String(u.unit||'Unit 1').trim()||'Unit 1';
      cls.units[un].unitId=u.id;
    });

    const filtCards=(S.cards||[]).filter(c=>{
      if(!q)return true;
      return `${c.front||''} ${c.back||''} ${c.program||''} ${c.year||''} ${c.course||c.deck||''} ${c.unit||''}`.toLowerCase().includes(q);
    });
    filtCards.forEach(c=>{
      const un=String(c.unit||'Unit 1').trim()||'Unit 1';
      const cls=ensureNode(c.program,c.year,c.course||c.deck,un);
      cls.units[un].cards.push(c);
    });

    const unassignedNotes=[];
    (S.lib||[]).forEach(d=>{
      const matchQ=!q||`${d.title||''} ${d.program||''} ${d.year||''} ${d.course||''} ${d.unit||''}`.toLowerCase().includes(q);
      if(!matchQ)return;
      if(d.program||d.course||d.unit){
        const un=String(d.unit||'General Notes').trim()||'General Notes';
        const cls=ensureNode(d.program||'General',d.year||'Year 1',d.course||'General',un);
        cls.units[un].notes.push(d);
      }else{
        unassignedNotes.push(d);
      }
    });

    const progNames=Object.keys(tree).sort((a,b)=>a.localeCompare(b));
    const countClass=(clsObj)=>Object.values(clsObj.units).reduce((a,u)=>({cards:a.cards+u.cards.length,notes:a.notes+u.notes.length}),{cards:0,notes:0});
    const countYear=(yrObj)=>Object.values(yrObj).reduce((a,c)=>{const cc=countClass(c);return{cards:a.cards+cc.cards,notes:a.notes+cc.notes}},{cards:0,notes:0});
    const countProg=(prObj)=>Object.values(prObj).reduce((a,y)=>{const yc=countYear(y);return{cards:a.cards+yc.cards,notes:a.notes+yc.notes}},{cards:0,notes:0});

    v.innerHTML=`<div class="sf-wide-panel">
      <div class="sf-toolbar">
        <div>
          <h2 style="margin:0">Library</h2>
          <div class="m">${S.cards.length} card${S.cards.length===1?'':'s'} · ${(S.lib||[]).length} note${(S.lib||[]).length===1?'':'s'} · ${(S.studyUnits||[]).length} created unit${(S.studyUnits||[]).length===1?'':'s'}</div>
        </div>
        <div class="sf-actions-tight">
          <button class="b sm${newUnitOpen?' pri':''}" data-a="tognewunit">+ New Unit / Module</button>
          <button class="b sm" data-a="libimport">Import →</button>
        </div>
      </div>

      ${newUnitOpen?`<div class="c sq-card" style="margin-bottom:12px">
        <div class="pillbar" style="margin-bottom:8px">
          <h3 style="margin:0">Create Unit / Module (Anki-style)</h3>
          <button class="b sm" style="margin:0" data-a="tognewunit">Close</button>
        </div>
        <div class="grid-2 sf-gap-6">
          <input id="nuProg" list="libProgList" placeholder="Program (e.g. BScN)" value="${esc(defProg)}">
          <input id="nuYear" list="libYearList" placeholder="Year (e.g. Year 1)" value="${esc(defYear)}">
          <input id="nuCrs" list="libCrsList" placeholder="Class (e.g. Pharmacology)" value="${esc(defCrs)}">
          <input id="nuUnit" list="libUnitList" placeholder="Unit / Module (e.g. Autonomic Drugs)">
        </div>
        <div class="sf-actions">
          <button class="b pri sm" data-a="createunit" data-ctx="library">Create Unit / Module</button>
        </div>
      </div>`:''}

      <div class="lib-collapse${noteToCardsOpen?' is-open':''}">
        <button type="button" class="lib-collapse-head" data-a="tognotecards" aria-expanded="${noteToCardsOpen?'true':'false'}">
          <span><b>Note to Cards</b> <span class="m">· Generate cards from notes &amp; add new classified cards</span></span>
          <span class="m">${noteToCardsOpen?'▴':'▾'}</span>
        </button>
        ${noteToCardsOpen?`<div class="lib-collapse-body">
          <div class="m" style="margin-bottom:6px"><b>Target Classification</b> (applied to generated &amp; new cards)</div>
          <div class="grid-2 sf-gap-6" style="margin-bottom:8px">
            <input id="progIn" list="libProgList" placeholder="Program (e.g. BScN)" value="${esc(defProg)}">
            <input id="yearIn" list="libYearList" placeholder="Year (e.g. Year 1)" value="${esc(defYear)}">
            <input id="crsIn" list="libCrsList" placeholder="Class (e.g. Pharmacology)" value="${esc(defCrs)}">
            <input id="unitIn" list="libUnitList" placeholder="Unit / Module (e.g. Unit 1)" value="${esc(defUnit)}">
          </div>
          <div class="grid-2 sf-gap-6" style="margin-bottom:8px">
            <label class="m" style="margin:0"><b>Pick an imported note (optional)</b>
              <select id="ntcNoteSel" style="margin-top:4px">
                <option value="">— Paste text below or choose a note —</option>
                ${(S.lib||[]).map(d=>`<option value="lib:${esc(d.id)}"${ntcNoteId==='lib:'+d.id?' selected':''}>${esc(d.title)} (${esc(d.ext||'TXT')})</option>`).join('')}
                ${(S.docs||[]).filter(d=>d.body).map(d=>`<option value="doc:${esc(d.id)}"${ntcNoteId==='doc:'+d.id?' selected':''}>${esc(d.title)} (Note)</option>`).join('')}
              </select>
            </label>
            <div style="display:flex;align-items:flex-end">
              <button class="b pri sm" style="width:100%;margin-bottom:10px" data-a="ntcgen"${genBusy?' disabled':''}>${genBusy?'Generating Cards…':'Generate Cards from Note'}</button>
            </div>
          </div>
          <textarea id="ntcText" style="min-height:80px" placeholder="Paste lecture notes or textbook excerpts here to turn them into flashcards…">${esc(ntcTextDraft)}</textarea>
          ${addMsg?`<div class="m" style="margin:4px 0 8px">${esc(addMsg)}</div>`:''}

          <div class="lib-collapse lib-collapse-sub${newCardOpen?' is-open':''}">
            <button type="button" class="lib-collapse-head" data-a="tognewcard" aria-expanded="${newCardOpen?'true':'false'}">
              <span><b>New Card</b> <span class="m">· Create a card using the classification above</span></span>
              <span class="m">${newCardOpen?'▴':'▾'}</span>
            </button>
            ${newCardOpen?`<div class="lib-collapse-body">
              <input id="d" list="libCrsList" placeholder="Deck label (defaults to Class)" value="${esc(defCrs)}">
              <div class="pillbar" style="margin-bottom:2px">
                <span class="m"><b>Front</b></span>
                <button class="b sm" type="button" style="margin:0;min-height:28px;padding:2px 9px;font-size:12px" data-a="clozewrap" title="Wrap selection as {{c1::...}} (Ctrl+Shift+C)">[...] Cloze</button>
              </div>
              <textarea id="f" style="min-height:76px" placeholder="Question, prompt, or {{c1::cloze blank}}…"></textarea>
              <label class="m"><b>Back / Rationale</b> <span style="font-weight:400">(optional for Cloze cards)</span>
                <textarea id="b" style="min-height:72px" placeholder="Answer, mechanism, or extra notes…"></textarea>
              </label>
              <div class="pillbar" style="margin-top:6px">
                <div class="sf-actions-tight">
                  <button class="b pri" data-a="add">Add Card</button>
                  <span class="m" style="font-size:12px">⌘/Ctrl + Enter</span>
                </div>
              </div>
            </div>`:''}
          </div>
        </div>`:''}
      </div>

      <div class="sf-toolbar" style="margin-top:12px">
        <input id="libSearch" placeholder="Filter cards or notes by text, class, year, program…" value="${esc(libQuery)}" style="margin:0;flex:1;min-width:200px">
      </div>

      <div class="lib-tree-wrap">
        ${progNames.length?progNames.map(pr=>{
          const pc=countProg(tree[pr]);
          const yrNames=Object.keys(tree[pr]).sort((a,b)=>a.localeCompare(b));
          return `<details class="lib-tree-node lib-tree-prog" open>
            <summary class="lib-tree-sum">
              <b>${esc(pr)}</b>
              <span class="m">${pc.cards} card${pc.cards===1?'':'s'}${pc.notes?' · '+pc.notes+' note'+(pc.notes===1?'':'s'):''}</span>
            </summary>
            <div class="lib-tree-children">
              ${yrNames.map(yr=>{
                const yc=countYear(tree[pr][yr]);
                const crsNames=Object.keys(tree[pr][yr]).sort((a,b)=>a.localeCompare(b));
                return `<details class="lib-tree-node lib-tree-year" open>
                  <summary class="lib-tree-sum">
                    <b>${esc(yr)}</b>
                    <span class="m">${yc.cards} card${yc.cards===1?'':'s'}${yc.notes?' · '+yc.notes+' note'+(yc.notes===1?'':'s'):''}</span>
                  </summary>
                  <div class="lib-tree-children">
                    ${crsNames.map(cr=>{
                      const clsObj=tree[pr][yr][cr];
                      const cc=countClass(clsObj);
                      const unNames=Object.keys(clsObj.units).sort((a,b)=>a.localeCompare(b));
                      return `<details class="lib-tree-node lib-tree-class">
                        <summary class="lib-tree-sum">
                          <b>${esc(cr)}</b>
                          <span class="m">${cc.cards} card${cc.cards===1?'':'s'}${cc.notes?' · '+cc.notes+' note'+(cc.notes===1?'':'s'):''}</span>
                        </summary>
                        <div class="lib-tree-children">
                          ${unNames.map(un=>{
                            const uObj=clsObj.units[un];
                            return `<details class="lib-tree-node lib-tree-unit">
                              <summary class="lib-tree-sum">
                                <span><b>${esc(un)}</b> <span class="m">(${uObj.cards.length} card${uObj.cards.length===1?'':'s'}${uObj.notes.length?' · '+uObj.notes.length+' note'+(uObj.notes.length===1?'':'s'):''})</span></span>
                                <span class="sf-actions-tight" onclick="event.stopPropagation()">
                                  <button class="b sm" style="margin:0;min-height:26px;padding:2px 8px;font-size:12px" data-a="libstudyunit" data-prog="${esc(pr)}" data-year="${esc(yr)}" data-crs="${esc(cr)}" data-unit="${esc(un)}">Review</button>
                                  <button class="b sm" style="margin:0;min-height:26px;padding:2px 8px;font-size:12px" data-a="libprefillcard" data-prog="${esc(pr)}" data-year="${esc(yr)}" data-crs="${esc(cr)}" data-unit="${esc(un)}">+ Card</button>
                                  ${uObj.unitId&&!uObj.cards.length&&!uObj.notes.length?`<button class="b sm" style="margin:0;min-height:26px;padding:2px 7px;font-size:12px" data-a="delunit" data-id="${esc(uObj.unitId)}">✕</button>`:''}
                                </span>
                              </summary>
                              <div class="lib-tree-children">
                                ${uObj.notes.map(d=>`<div class="lib-item-row">
                                  <div class="row-body"><b>[Note · ${esc(d.ext||'TXT')}]</b> ${esc(d.title)} <span class="m">· ${d.n}p</span></div>
                                  <div class="sf-actions-tight">
                                    <button class="b sm" data-a="libopenote" data-id="${esc(d.id)}">Read</button>
                                    <button class="b sm" data-a="libdocgen" data-id="${esc(d.id)}">→ Cards</button>
                                    <button class="b sm" data-a="rdel" data-id="${esc(d.id)}">✕</button>
                                  </div>
                                </div>`).join('')}
                                ${uObj.cards.map(c=>`<div class="lib-item-row">
                                  <div class="row-body">
                                    <b>${esc(c.front)}</b>${(c.leech||(c.lapses||0)>=4)?' <span class="m">[Tricky]</span>':''}
                                    <div class="m">${esc(c.back)}</div>
                                  </div>
                                  <div class="sf-actions-tight">
                                    <button class="b sm" data-a="libedit" data-id="${c.id}">${esc(tr('editCard'))}</button>
                                    <button class="b sm" data-a="del" data-id="${c.id}">✕</button>
                                  </div>
                                </div>`).join('')||(!uObj.notes.length?'<div class="m" style="padding:4px 2px">Empty unit — click + Card to add flashcards here.</div>':'')}
                              </div>
                            </details>`;
                          }).join('')}
                        </div>
                      </details>`;
                    }).join('')}
                  </div>
                </details>`;
              }).join('')}
            </div>
          </details>`;
        }).join(''):'<div class="m" style="padding:12px 0">No cards or units yet. Expand <b>Note to Cards</b> above or click <b>+ New Unit / Module</b> to create your first Anki-style deck hierarchy.</div>'}

        ${unassignedNotes.length?`<details class="lib-tree-node lib-tree-prog" style="margin-top:8px">
          <summary class="lib-tree-sum">
            <b>Notes &amp; Slides (Unclassified)</b>
            <span class="m">${unassignedNotes.length} note${unassignedNotes.length===1?'':'s'}</span>
          </summary>
          <div class="lib-tree-children">
            ${unassignedNotes.map(d=>`<div class="lib-item-row">
              <div class="row-body"><b>[${esc(d.ext||(d.isPdf?'PDF':'TXT'))}]</b> ${esc(d.title)} <span class="m">· Page ${(d.pos||0)+1}/${d.n}</span></div>
              <div class="sf-actions-tight">
                <button class="b sm pri" data-a="libopenote" data-id="${esc(d.id)}">Open in Study Reader</button>
                <button class="b sm" data-a="libdocgen" data-id="${esc(d.id)}">→ Cards</button>
                <button class="b sm" data-a="rdel" data-id="${esc(d.id)}">✕</button>
              </div>
            </div>`).join('')}
          </div>
        </details>`:''}

        ${(S.docs||[]).length?`<details class="lib-tree-node lib-tree-prog" style="margin-top:8px">
          <summary class="lib-tree-sum">
            <b>Saved Quick Notes &amp; Links</b>
            <span class="m">${S.docs.length} item${S.docs.length===1?'':'s'}</span>
          </summary>
          <div class="lib-tree-children">
            ${S.docs.map(d=>`<div class="lib-item-row">
              <div class="row-body">
                <b>${esc(d.title)}</b>
                ${d.body?`<div class="m">${esc(String(d.body).slice(0,110))}${String(d.body).length>110?'…':''}</div>`:''}
                ${/^https?:\/\//.test(d.url||'')?`<div class="m"><a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">Open Link ↗</a></div>`:''}
              </div>
              <div class="sf-actions-tight">
                ${d.body?`<button class="b sm" data-a="notetxtread" data-id="${esc(d.id)}">Read</button>`:''}
                <button class="b sm" data-a="ndel" data-id="${esc(d.id)}">✕</button>
              </div>
            </div>`).join('')}
          </div>
        </details>`:''}
      </div>

      <datalist id="libProgList">${progOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
      <datalist id="libYearList">${yearOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
      <datalist id="libCrsList">${crsOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
      <datalist id="libUnitList">${unitOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
    </div>`;
    return;
  }
  // Default Study: Uniform contour-free lobby with Selectable Bar (Program -> Year -> Class -> Unit/Module) + Anki-style + New Unit/Module
  const selProgOpts=progList();
  const selYearOpts=yearList();
  const selCrsOpts=courseList();
  const selUnitOpts=unitList();
  const allYearSuggestions=[...new Set(['Year 1','Year 2','Year 3','Year 4',...selYearOpts])];
  const hasScope=revScopeChosen||(fProg!=='All'||fYear!=='All'||fCourse!=='All'||fUnit!=='All'||interleaveMode);
  const matchingCards=hasScope?(S.cards||[]).filter(c=>matchHier(c)):[];
  const duePool=matchingCards.filter(c=>(c.due||0)<=Date.now());
  const basePool=(revPracticeAll&&!duePool.length)?matchingCards:duePool;
  const focused=focusCardId?S.cards.find(c=>c.id==focusCardId):null;

  if(!reviewActive&&!focused){
    const scopeLabel=[fProg,fYear,fCourse,fUnit].filter(x=>x&&x!=='All').join(' › ')||(interleaveMode?'Interleaved All Due':revScopeChosen?'All Cards':'');
    v.innerHTML=`<div class="study-flat-lobby">
      <div class="pillbar" style="margin-bottom:14px">
        <h2 style="margin:0">Flashcard Review</h2>
        <div class="sf-actions-tight">
          <button class="b sm${newUnitOpen?' pri':''}" data-a="tognewunit">+ New Unit / Module</button>
          <button class="b sm" data-a="libaddopen">+ Add Card</button>
          <button class="b pri" data-a="revstart"${!duePool.length?' disabled':''}>Start Review (${duePool.length} due)</button>
        </div>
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
          <option value="All"${fUnit==='All'?' selected':''}>Unit / Module: All</option>
          ${selUnitOpts.map(x=>`<option value="${esc(x)}"${x===fUnit?' selected':''}>${esc(x)}</option>`).join('')}
        </select>
        <button class="b sm${interleaveMode?' pri':''}" style="margin:0" data-a="toginterleave">${tr('interleave')}</button>
      </div>

      ${newUnitOpen?`<div class="study-flat-panel" style="margin-bottom:16px">
        <div class="pillbar" style="margin-bottom:8px">
          <h3 style="margin:0">New Unit / Module</h3>
          <button class="b sm" style="margin:0" data-a="tognewunit">Close</button>
        </div>
        <div class="grid-2 sf-gap-6">
          <input id="nuProg" list="nuProgList" placeholder="Program (e.g. BScN)" value="${esc(fProg!=='All'?fProg:'')}">
          <input id="nuYear" list="nuYearList" placeholder="Year (e.g. Year 1)" value="${esc(fYear!=='All'?fYear:'Year 1')}">
          <input id="nuCrs" list="nuCrsList" placeholder="Class (e.g. Pharmacology)" value="${esc(fCourse!=='All'?fCourse:'')}">
          <input id="nuUnit" list="nuUnitList" placeholder="Unit / Module (e.g. Unit 1)">
        </div>
        <div class="sf-actions" style="margin-top:6px">
          <button class="b pri sm" data-a="createunit" data-ctx="review">Create Unit / Module</button>
        </div>
        <datalist id="nuProgList">${selProgOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
        <datalist id="nuYearList">${allYearSuggestions.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
        <datalist id="nuCrsList">${selCrsOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
        <datalist id="nuUnitList">${selUnitOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
      </div>`:''}

      ${hasScope?`<div class="pillbar" style="margin:12px 0 10px">
        <div>
          <b>${esc(scopeLabel||'Selected Cards')}</b>
          <span class="m"> · ${matchingCards.length} card${matchingCards.length===1?'':'s'} · ${duePool.length} due</span>
        </div>
        ${!duePool.length&&matchingCards.length?`<button class="b sm" style="margin:0" data-a="revpracticeall">Practice All (${matchingCards.length})</button>`:''}
      </div>
      ${matchingCards.length?`<div class="sq-preview-grid">${matchingCards.slice(0,60).map(c=>`<button type="button" class="study-flat-tile" data-a="revfocuscard" data-id="${c.id}">
        <div class="sq-preview-front">${esc(c.front)}</div>
        <div class="sq-preview-meta">${esc(c.course||c.deck||'General')} · ${esc(c.unit||'Unit 1')}</div>
      </button>`).join('')}</div>`:`<div class="m" style="padding:14px 0">No cards in this unit yet. Click <b>+ Add Card</b> to add cards to ${esc(scopeLabel||'this unit')}.</div>`}`:''}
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
        <span class="m">${esc(curCard.program||'General')} › ${esc(curCard.year||'Year 1')} › ${esc(curCard.course||curCard.deck)} › ${esc(curCard.unit||'Unit 1')}</span>
        <div class="sf-actions-tight">
          <span class="m">${focused?'Focused':d.length+' due'}</span>
          <button class="b sm" data-a="cedit">${esc(tr('editCard'))}</button>
        </div>
      </div>
      ${isLeech?`<div class="sq-tile" style="margin:8px 0"><div class="pillbar"><span><b>Tricky card (${curCard.lapses||0} lapses):</b> ${esc(tr('leechWarn'))}</span><button class="b sm" style="margin:0" data-a="leechreset" data-id="${curCard.id}">${esc(tr('resetLeech'))}</button></div></div>`:''}
      ${cardEditOpen?`<div class="card-edit-box">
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
