// ==================== RENDER: PLAN (COURSES & WEIGHTED GPA) ====================
function renderPlan(v){
  const gpa=S.plan&&S.plan.transcripts||[];
  const latest=gpa[gpa.length-1];
  const progRef=window.SFProgramReference;
  const programOpts=progRef?progRef.programs:[];
  const courses=(S.plan&&S.plan.courses)||[];
  if(sub==='grades'){
    const showTranscript=window.gpaView==='transcript';
    let wSum=0,wCred=0;
    courses.forEach(c=>{const st=courseStats(c);if(st.curAvg!=null){const cr=+c.credits||3;wSum+=st.curAvg*cr;wCred+=cr}});
    const oldAvg=wCred>0?wSum/wCred:null;
    const oldApprox=oldAvg==null?'—':(oldAvg>=90?'4.0':oldAvg>=85?'3.9':oldAvg>=80?'3.7':oldAvg>=77?'3.3':oldAvg>=73?'3.0':oldAvg>=70?'2.7':oldAvg>=65?'2.3':oldAvg>=60?'2.0':'<2.0');
    const homeGpa=(!showTranscript&&latest&&latest.gpa!=null)?Number(latest.gpa).toFixed(2):oldApprox;
    const homeGpaLabel=(!showTranscript&&latest&&latest.gpa!=null)?'GPA (4.0)':'Est. GPA (4.0)';
    const selectedProgram=window.gpaProgramDraft||(latest&&latest.programCode)||(programOpts[0]&&programOpts[0].code)||'';
    const refProg=(progRef&&progRef.findProgram?progRef.findProgram(selectedProgram):null)||programOpts.find(p=>p.code===selectedProgram)||null;
    const categoryRows=refProg&&refProg.categories?Object.entries(refProg.categories):[];
    const trCards=gpa.slice().reverse().map(tr=>{
      const catCounts={};
      tr.courses.forEach(c=>{const k=c.categoryLabel||c.category||'Other';catCounts[k]=(catCounts[k]||0)+1});
      return `<section class="c" style="margin-top:12px">
        <div class="pillbar">
          <div><h3>${esc(tr.programName||'Program GPA')}</h3><div class="m">${esc(tr.sourceName||'Transcript')} · Imported ${new Date(tr.importedAt||Date.now()).toLocaleDateString()}</div></div>
          <div class="sf-actions-tight">
            <span class="badge info">${tr.gpa==null?'No GPA':'Transcript GPA '+tr.gpa.toFixed(2)}</span>
            ${tr.programCode?`<span class="badge">${esc(tr.programCode)}</span>`:''}
            <button class="b sm" data-a="gpadel" data-ti="${esc(tr.id)}" aria-label="Remove transcript">✕</button>
          </div>
        </div>
        <div class="m">${tr.gradedCredits||0} graded credits · ${tr.courses.length} course rows · ${esc(tr.gpaSource||'Transcript reported GPA')}${tr.excludedCount?` · ${tr.excludedCount} ungraded/pass rows excluded from GPA`:''}</div>
        ${Object.keys(catCounts).length?`<div class="dm-pill-row" style="margin-top:8px">${Object.entries(catCounts).map(([k,n])=>`<span class="dm-pill">${esc(k)} · ${n}</span>`).join('')}</div>`:''}
        <div class="gpa-course-list">${tr.courses.map(c=>`<div class="row"><div class="row-body"><b>${esc(c.code)} · ${esc(c.name)}</b><div class="m">${esc(c.categoryLabel||c.category||'')} · ${c.credits} credits${c.term?' · '+esc(c.term):''}${c.referenceMatch?' · program catalog':''}</div></div><span class="badge">${esc(c.grade||'In progress')}</span></div>`).join('')}</div>
        ${(tr.suggestions||[]).length?`<h3 style="margin-top:12px">Class suggestions waiting for approval (${tr.suggestions.length})</h3><p class="m">Your transcript GPA is already saved. Approve only the classes you want added under Programs &amp; Classes.</p>${tr.suggestions.map((c,i)=>`<div class="row"><div class="row-body"><b>${esc(c.code)} · ${esc(c.name)}</b><div class="m">${esc(c.categoryLabel||c.category||'')} · ${c.credits} credits</div></div><button class="b sm pri" data-a="gpaapproveclass" data-ti="${esc(tr.id)}" data-ci="${i}">Approve class</button><button class="b sm" data-a="gpaskipclass" data-ti="${esc(tr.id)}" data-ci="${i}">Skip</button></div>`).join('')}`:''}
      </section>`;
    }).join('');
    const transcriptPanel=`<div class="c">
      <div class="pillbar"><h2>Program GPA / Transcripts</h2><span class="badge info">${gpa.length} GPA${gpa.length===1?'':'s'}</span></div>
      <p class="m">Importing a transcript adds a new GPA to its program. It does not automatically create or change classes — approve suggested classes below only if you want them added under Programs &amp; Classes.</p>
      <label class="m"><b>Program for this transcript</b>
        <select id="gpaProgramSel">${programOpts.map(p=>`<option value="${esc(p.code)}"${selectedProgram===p.code?' selected':''}>${esc(p.code+' · '+p.name)}</option>`).join('')}</select>
      </label>
      ${categoryRows.length?`<div class="sq-tile" style="margin:8px 0"><div class="m"><b>Program classification reference</b> · ${esc(refProg.name)}</div><div class="dm-pill-row" style="margin-top:6px">${categoryRows.map(([k,v])=>`<span class="dm-pill">${esc(k)} · ${esc(v)}</span>`).join('')}</div><div class="m" style="margin-top:6px">The transcript reference uses these program and category classifications when parsing courses and matching them to the matrix.</div></div>`:''}
      <label class="b pri sm" style="display:inline-flex;align-items:center;gap:8px;cursor:pointer">Import transcript (PDF or TXT)<input type="file" id="gpaTranscriptFile" accept="application/pdf,.pdf,.txt,text/plain" style="max-width:220px"></label>
      <div class="m" style="margin-top:6px">PDF needs selectable text; a plain-text transcript also works. Saved locally and synced with your StudyForge backup.</div>
    </div>`;

    v.innerHTML=`<div class="sf-wide-panel">
      <div class="mgrid">
        <div class="mbox"><b>${courses.length}</b><span>Courses</span></div>
        <div class="mbox"><b>${oldAvg!=null?oldAvg.toFixed(1)+'%':'—'}</b><span>Weighted Average</span></div>
        <div class="mbox"><b>${homeGpa}</b><span>${homeGpaLabel}</span></div>
      </div>
      ${showTranscript?transcriptPanel+(trCards||'<div class="c m" style="margin-top:12px">No transcript GPA imported yet. Choose a program above, then import a transcript to add a new GPA.</div>'):`<div class="m" style="margin:8px 0 0">This is the grade tracker. Import a transcript from a program under Settings → Classes. That adds a GPA for that program and only suggests classes after you approve them.</div>`}
      <div class="grid-asym" style="margin-top:16px">
        <div>
          <h2>Class grade tracker</h2>
          <div class="m" style="margin-bottom:6px">Track assessments for classes already added under Programs &amp; Classes.</div>
          ${courses.map(c=>{
            const st=courseStats(c);
            const avgTxt=st.curAvg!=null?`${st.curAvg.toFixed(1)}%`:'No grades yet';
            const needTxt=st.needed==null?'All 100% graded':st.needed<=0?'Target locked ✓':st.needed>100?`Need ${st.needed.toFixed(1)}% (above 100%)`:`Need ${st.needed.toFixed(1)}% on remaining ${st.remW}%`;
            const gapOk=st.curAvg==null||st.curAvg>=c.target;
            return `<div class="c">
              <div class="pillbar">
                <div>
                  <h3>${esc(c.name)} <span class="badge info">${+c.credits||3} cr</span></h3>
                  <div class="m">Target: ${c.target}% · Graded: ${st.wSum}% · ${esc(needTxt)}</div>
                </div>
                <div class="sf-actions-tight">
                  <span class="badge ${gapOk?'ok':'warn'}">${esc(avgTxt)}</span>
                  <button class="b sm" data-a="crdel" data-id="${c.id}" aria-label="Remove course">✕</button>
                </div>
              </div>
              ${(c.items||[]).length?`<div style="margin-top:8px">${c.items.map((it,idx)=>`<div class="row" style="padding:6px 0">
                <div class="row-body"><b>${esc(it.name)}</b> <span class="m">· ${it.weight}% weight</span></div>
                <div class="sf-actions-tight">
                  <span class="badge">${it.score}%</span>
                  <button class="b sm" data-a="asdel" data-cid="${c.id}" data-i="${idx}" aria-label="Remove item">✕</button>
                </div>
              </div>`).join('')}</div>`:''}
              <div class="grid-3 sf-gap-6" style="margin-top:8px">
                <input id="an${c.id}" placeholder="Assessment (e.g. Midterm)" style="margin:0">
                <input id="aw${c.id}" type="number" min="1" max="100" placeholder="Weight %" style="margin:0">
                <input id="as${c.id}" type="number" min="0" max="120" placeholder="Score %" style="margin:0">
              </div>
              <button class="b pri sm" style="margin-top:8px" data-a="asadd" data-id="${c.id}">+ Add Grade</button>
            </div>`;
          }).join('')||'<div class="c m">No tracked classes yet. Add them in Settings → Classes, or import a transcript above to track its GPA.</div>'}
        </div>
        <div class="c">
          <h2>Add Course</h2>
          <input id="crName" placeholder="Course name (e.g. Pathophysiology)">
          <div class="grid-2 sf-gap-8">
            <input id="crCred" type="number" min="1" max="12" value="3" placeholder="Credits">
            <input id="crTgt" type="number" min="50" max="100" value="85" placeholder="Target %">
          </div>
          <button class="b pri" data-a="cradd">+ Add Course</button>
          <div class="m" style="margin-top:8px">GPA is linked from Programs &amp; Classes (Settings → Classes → GPA / Transcript). Transcript imports add a new GPA instead of silently creating classes.</div>
        </div>
      </div>
    </div>`;return;
  }
  let weightedSum=0, totalCredits=0;
  courses.forEach(c=>{
    const st=courseStats(c);
    if(st.curAvg!=null){
      const cr=+c.credits||3;
      weightedSum+=st.curAvg*cr;
      totalCredits+=cr;
    }
  });
  const cumAvg=totalCredits>0?(weightedSum/totalCredits):null;
  const approxGpa=cumAvg==null?'—':(cumAvg>=90?'4.0':cumAvg>=85?'3.9':cumAvg>=80?'3.7':cumAvg>=77?'3.3':cumAvg>=73?'3.0':cumAvg>=70?'2.7':cumAvg>=65?'2.3':cumAvg>=60?'2.0':'<2.0');

  v.innerHTML=`<div class="mgrid">
      <div class="mbox"><b>${courses.length}</b><span>Courses</span></div>
      <div class="mbox"><b>${cumAvg!=null?cumAvg.toFixed(1)+'%':'—'}</b><span>Weighted Average</span></div>
      <div class="mbox"><b>${approxGpa}</b><span>Est. GPA (4.0)</span></div>
    </div>
    <div class="grid-asym">
      <div>
        ${courses.map(c=>{
          const st=courseStats(c);
          const avgTxt=st.curAvg!=null?`${st.curAvg.toFixed(1)}%`:'No grades yet';
          const needTxt=st.needed==null?'All 100% graded':st.needed<=0?'Target locked ✓':st.needed>100?`Need ${st.needed.toFixed(1)}% (above 100%)`:`Need ${st.needed.toFixed(1)}% on remaining ${st.remW}%`;
          const gapOk=st.curAvg==null||st.curAvg>=c.target;
          return `<div class="c">
            <div class="pillbar">
              <div>
                <h3>${esc(c.name)} <span class="badge info">${+c.credits||3} cr</span></h3>
                <div class="m">Target: ${c.target}% · Graded: ${st.wSum}% · ${esc(needTxt)}</div>
              </div>
              <div class="sf-actions-tight">
                <span class="badge ${gapOk?'ok':'warn'}">${esc(avgTxt)}</span>
                <button class="b sm" data-a="crdel" data-id="${c.id}" aria-label="Remove course">✕</button>
              </div>
            </div>
            ${(c.items||[]).length?`<div style="margin-top:8px">${c.items.map((it,idx)=>`<div class="row" style="padding:6px 0">
              <div class="row-body"><b>${esc(it.name)}</b> <span class="m">· ${it.weight}% weight</span></div>
              <div class="sf-actions-tight">
                <span class="badge">${it.score}%</span>
                <button class="b sm" data-a="asdel" data-cid="${c.id}" data-i="${idx}" aria-label="Remove item">✕</button>
              </div>
            </div>`).join('')}</div>`:''}
            <div class="grid-3 sf-gap-6" style="margin-top:8px">
              <input id="an${c.id}" placeholder="Assessment (e.g. Midterm)" style="margin:0">
              <input id="aw${c.id}" type="number" min="1" max="100" placeholder="Weight %" style="margin:0">
              <input id="as${c.id}" type="number" min="0" max="120" placeholder="Score %" style="margin:0">
            </div>
            <button class="b pri sm" style="margin-top:8px" data-a="asadd" data-id="${c.id}">+ Add Grade</button>
          </div>`;
        }).join('')||'<div class="c m">Add a course on the right to track weighted grades and live exam target pacing.</div>'}
      </div>
      <div class="c">
        <h2>Add Course</h2>
        <input id="crName" placeholder="Course name (e.g. Pathophysiology)">
        <div class="grid-2 sf-gap-8">
          <input id="crCred" type="number" min="1" max="12" value="3" placeholder="Credits">
          <input id="crTgt" type="number" min="50" max="100" value="85" placeholder="Target %">
        </div>
        <button class="b pri" data-a="cradd">+ Add Course</button>
      </div>
    </div>`;
}

// ==================== RENDER: TABBED SETTINGS ====================
function renderSettings(v){
  const vs=window.speechSynthesis?(speechSynthesis.getVoices()||[]):[];
  const enV=vs.filter(x=>x.lang.toLowerCase().startsWith('en'));
  const frV=vs.filter(x=>x.lang.toLowerCase().startsWith('fr'));
  const P=(S.brain&&S.brain.policy)||{};
  const proposals=(S.brain&&S.brain.proposals)||[];
  const applied=(S.brain&&S.brain.appliedEvo)||[];
  const H=window.SFHub||null;
  const dk=window.SFDesktopStatus||null;
  const tabs=[
    ['app','General & App'],
    ['classes','Classes'],
    ['ai','AI & Voice'],
    ['jobs','Job Search'],
    ['sync','Sync & Backup'],
    ['developer','Developer']
  ];
  let activeTab=settingsTab;
  if(activeTab==='stats'||activeTab==='training'){activeTab='developer';if(typeof devSubTab!=='undefined')devSubTab='stats'}
  else if(activeTab==='brain'){activeTab='developer';if(typeof devSubTab!=='undefined')devSubTab='tweaks'}
  if(!tabs.some(t=>t[0]===activeTab))activeTab='app';
  const curDevTab=(typeof devSubTab!=='undefined'&&(devSubTab==='tweaks'||devSubTab==='tools'))?devSubTab:'stats';
  const tabsBar=`<div class="settings-tabs" role="tablist">
    ${tabs.map(([k,lbl])=>`<button class="b sm${activeTab===k?' pri':''}" role="tab" aria-selected="${activeTab===k}" data-a="settab" data-v="${k}">${lbl}</button>`).join('')}
  </div>`;

  let body='';
  if(activeTab==='app'){
    const classProgNames=[...new Set([
      ...(window.SFProgramReference&&window.SFProgramReference.programs?window.SFProgramReference.programs.map(p=>p.name):[]),
      ...(Array.isArray(S.studyUnits)?S.studyUnits.map(u=>u.program).filter(Boolean):[])
    ])].sort((a,b)=>a.localeCompare(b));
    const transcriptByProgram={};
    (S.plan&&Array.isArray(S.plan.transcripts)?S.plan.transcripts:[]).forEach(t=>{const k=String(t.programCode||t.programName||'');if(k)transcriptByProgram[k]=t});
    const gpaShortcutHtml=`<div class="c" style="margin-bottom:12px">
      <div class="pillbar"><div><h3 style="margin:0">Program GPA &amp; Transcripts</h3><div class="m">GPA belongs to a specific program. Open a program to import a transcript or track its classes.</div></div><button class="b sm pri" data-a="classgpa" data-prog="">Open GPA</button></div>
      <div class="sf-actions-tight" style="flex-wrap:wrap;margin-top:8px">
        ${classProgNames.map(name=>{
          const ref=window.SFProgramReference&&window.SFProgramReference.programs.find(p=>p.name===name||p.code===name);
          const tr=transcriptByProgram[name]||(ref&&transcriptByProgram[ref.code]);
          return `<button class="b sm" data-a="classgpa" data-prog="${esc((ref&&ref.name)||name)}">${esc(name)}${tr&&tr.gpa!=null?` · GPA ${tr.gpa.toFixed(2)}`:''}</button>`;
        }).join('')||'<span class="m">Add or import a program to link its GPA.</span>'}
      </div>
    </div>`;
    body=gpaShortcutHtml+`<div class="grid-2">
      <div class="c">
        <h2>Appearance &amp; Typography</h2>
        <label class="m"><b>App Font</b>
          <select id="fontSel">
            <option value="lexend"${appFont=='lexend'?' selected':''}>Lexend — Dyslexia-Friendly &amp; Clean (Default)</option>
            <option value="jakarta"${appFont=='jakarta'?' selected':''}>Plus Jakarta Sans — Executive Editorial</option>
            <option value="atkinson"${appFont=='atkinson'?' selected':''}>Atkinson Hyperlegible — High Disambiguation</option>
            <option value="verdana"${appFont=='verdana'?' selected':''}>Verdana — Wide Screen Sans</option>
          </select>
        </label>
        <label class="m"><b>Color Theme</b>
          <select id="themeSel">
            <option value="auto"${themeMode=='auto'?' selected':''}>Follow System (Auto)</option>
            <option value="light"${themeMode=='light'?' selected':''}>Light Mode</option>
            <option value="dark"${themeMode=='dark'?' selected':''}>Dark Mode</option>
          </select>
        </label>
        <div class="sf-actions" style="margin-top:6px">
          <button class="b sm${S.uiLang=='en'?' pri':''}" data-a="setlang" data-v="en">English (EN)</button>
          <button class="b sm${S.uiLang=='fr'?' pri':''}" data-a="setlang" data-v="fr">Français (FR)</button>
        </div>
        ${(window.SFApp&&window.SFApp.isStandalone())||(dk&&dk.desktop)|| (window.SFApp&&window.SFApp.canPrompt())?`<div class="app-mode-box">
          <b>iPad &amp; MacBook Standalone App</b>
          ${window.SFApp&&window.SFApp.isStandalone()?'<div class="m" style="margin-top:4px">Running in standalone app mode ✓</div>':dk&&dk.desktop?'<div class="m" style="margin-top:4px">Running in StudyForge Desktop (Electron) ✓</div>':''}
          ${window.SFApp&&window.SFApp.canPrompt()?'<button class="b pri sm" style="margin-top:8px" data-app="install">Install StudyForge App</button>':''}
        </div>`:''}
      </div>
      <div class="c">
        <h2>Learner Background</h2>
        <textarea id="bgTxt" style="min-height:140px" placeholder="">${esc((S.me&&S.me.bg)||'')}</textarea>
      </div>
      <div class="c"><h2>Local sample data</h2><div class="m">Add a small practice set of flashcards, a note, and test questions. Items are labeled Sample and stay in your app data.</div><button class="b sm pri" data-a="loadsamplepack">Add sample study set</button></div>
    </div>`;
  }else if(activeTab==='jobs'){
    body=window.jobSettingsHTML?window.jobSettingsHTML():'';
  }else if(activeTab==='import'){
    body=(typeof importPanelHTML==='function')?importPanelHTML():'';
  }else if(activeTab==='classes'){
    const progOpts=progList();
    const yearOpts=[...new Set(['Year 1','Year 2','Year 3','Year 4',...yearList()])];
    const crsOpts=courseList();
    const unitOpts=unitList();
    const allDecks=allDeckModules();
    const grouped={};
    allDecks.forEach(d=>{
      grouped[d.program]=grouped[d.program]||{};
      const ck=`${d.year}|||${d.course}`;
      grouped[d.program][ck]=grouped[d.program][ck]||{year:d.year,course:d.course,units:[]};
      grouped[d.program][ck].units.push(d);
    });
    let n=0;
    const treeHtml=Object.keys(grouped).sort((a,b)=>a.localeCompare(b)).map(P=>{
      const pid=`hr${n++}`;
      const clsRows=Object.values(grouped[P]).sort((a,b)=>a.year.localeCompare(b.year)||a.course.localeCompare(b.course)).map(cg=>{
        const cid=`hr${n++}`;
        const uRows=cg.units.map(u=>{
          const uid=`hr${n++}`;
          return `<div class="cls-row l3">
            <input id="${uid}" value="${esc(u.unit)}">
            <button class="b sm" data-a="hierrename" data-lvl="unit" data-p="${esc(P)}" data-y="${esc(cg.year)}" data-c="${esc(cg.course)}" data-u="${esc(u.unit)}" data-in="${uid}">Rename</button>
            <button class="b sm" data-a="hierdelunit" data-p="${esc(P)}" data-y="${esc(cg.year)}" data-c="${esc(cg.course)}" data-u="${esc(u.unit)}">✕</button>
          </div>`;
        }).join('');
        return `<div class="cls-row l2">
          <span class="m" style="flex-shrink:0">${esc(cg.year)}</span>
          <input id="${cid}" value="${esc(cg.course)}">
          <button class="b sm" data-a="hierrename" data-lvl="course" data-p="${esc(P)}" data-y="${esc(cg.year)}" data-c="${esc(cg.course)}" data-in="${cid}">Rename</button>
        </div>${uRows}`;
      }).join('');
      return `<div style="margin-bottom:10px"><div class="cls-row">
        <input id="${pid}" value="${esc(P)}">
        <button class="b sm" data-a="hierrename" data-lvl="program" data-p="${esc(P)}" data-in="${pid}">Rename</button>
        <button class="b sm pri" data-a="classgpa" data-prog="${esc(P)}">GPA / Transcript</button>
      </div>${clsRows}</div>`;
    }).join('');
    body=`<div class="grid-2">
      <div class="c">
        <h2>New Unit / Module</h2>
        <input id="nuProg" list="clsProgList" placeholder="Program">
        <input id="nuYear" list="clsYearList" placeholder="Year" value="Year 1">
        <input id="nuCrs" list="clsCrsList" placeholder="Class">
        <input id="nuUnit" list="clsUnitList" placeholder="Unit / Module">
        <div class="sf-actions">
          <button class="b pri sm" data-a="createunit" data-ctx="settings">Create</button>
        </div>
        <datalist id="clsProgList">${progOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
        <datalist id="clsYearList">${yearOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
        <datalist id="clsCrsList">${crsOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
        <datalist id="clsUnitList">${unitOpts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist>
      </div>
      <div class="c">
        <h2>Programs &amp; Classes</h2>
        ${treeHtml||'<div class="m">None yet</div>'}
      </div>
    </div>`;
  }else if(activeTab==='ai'){
    const isOllama=(cfg.engine==='ollama');
    if(isOllama&&typeof probeOllamaModels==='function')probeOllamaModels();
    const ollamaOpts=[...new Set([...(typeof ollamaModelsCache!=='undefined'?ollamaModelsCache:[]),'llama3.2','llama3.1:8b','qwen2.5:7b','mistral','gemma3:4b'])];
    body=`<div class="grid-2">
      <div class="c">
        <h2>AI Engine</h2>
        <label class="m"><b>Provider</b>
          <select id="aiEng">
            <option value="gemini"${!isOllama?' selected':''}>Google Gemini (Cloud API)</option>
            <option value="ollama"${isOllama?' selected':''}>Ollama (100% Local Private AI on MacBook)</option>
          </select>
        </label>
        ${isOllama?`
          <label class="m"><b>Ollama Server URL</b>
            <input id="ollamaUrl" value="${esc(cfg.ollamaUrl||'http://127.0.0.1:11434')}" placeholder="http://127.0.0.1:11434">
          </label>
          <label class="m"><b>Local Model Name</b>
            <input id="ollamaModel" list="ollamaModels" value="${esc(cfg.ollamaModel||'llama3.2')}" placeholder="llama3.2">
            <datalist id="ollamaModels">${ollamaOpts.map(m=>`<option value="${esc(m)}">`).join('')}</datalist>
          </label>
          <div class="notice info sf-note-body" style="font-size:13px">${typeof ollamaModelsCache!=='undefined'&&ollamaModelsCache.length?`Detected ${ollamaModelsCache.length} local model${ollamaModelsCache.length===1?'':'s'} via Ollama. `:''}All text/JSON prompts stay 100% local on your MacBook with zero API quota or cloud exposure. Start Ollama with <code>OLLAMA_ORIGINS="*" ollama serve</code> so StudyForge can reach it.</div>
        `:`
          <label class="m"><b>Gemini API Key</b> (stored in <code>sf-ai</code>, never in backups)
            <input id="ck" type="password" value="${esc(cfg.key||'')}" placeholder="AIza…">
          </label>
          <label class="m"><b>Primary Model</b>
            <input id="cm" list="gemModels" value="${esc(cfg.model||'gemini-3.5-flash-lite')}" placeholder="gemini-3.5-flash-lite">
            <datalist id="gemModels"><option value="gemini-3.5-flash-lite"><option value="gemini-3.1-flash-lite"><option value="gemini-helium"><option value="gemini-4-hydrogen"><option value="gemini-3.8-flash"></datalist>
          </label>
        `}
        <div class="sf-actions">
          <button class="b pri sm" data-a="cfg">Save AI Settings</button>
          <button class="b sm" data-a="testai"${hasAI()?'':' disabled'}>Test Connection</button>
        </div>
        <div class="m" style="margin-top:6px">Status: ${esc(lastAiStatus||(hasOllama()?'Ollama local mode active':hasGeminiKey()?'Gemini key ready':'Not configured'))} · Network: ${navigator.onLine?'Online':'Offline'}</div>
      </div>

      <div class="c">
        <h2>Voice, Speech &amp; AI HD Ear</h2>
        <label class="m"><b>TTS Engine</b>
          <select id="ttsEng">
            <option value="gemini"${S.tts.engine=='gemini'?' selected':''}>Neural voice (better than the device default)</option>
            <option value="browser"${S.tts.engine=='browser'?' selected':''}>Best available system voice</option>
          </select>
        </label>
        <div class="grid-2 sf-gap-8">
          <label class="m"><b>English Voice</b>
            <select id="ttsEn"><option value="">Auto best</option>${enV.map(x=>`<option value="${esc(x.name)}"${S.tts.enVoice==x.name?' selected':''}>${esc(x.name)}</option>`).join('')}</select>
          </label>
          <label class="m"><b>French Voice</b>
            <select id="ttsFr"><option value="">Auto best</option>${frV.map(x=>`<option value="${esc(x.name)}"${S.tts.frVoice==x.name?' selected':''}>${esc(x.name)}</option>`).join('')}</select>
          </label>
        </div>
        <div class="grid-2 sf-gap-8">
          <label class="m"><b>Gemini EN Voice</b><input id="gemEn" value="${esc(S.tts.gemEn||'Aoede')}"></label>
          <label class="m"><b>Gemini FR Voice</b><input id="gemFr" value="${esc(S.tts.gemFr||'Kore')}"></label>
        </div>
        <label class="m"><b>Gemini TTS Model</b><input id="ttsMod" value="${esc(S.tts.ttsModel||'gemini-3.8-flash-lite-tts')}"></label>
        <label class="m"><b>Speech Rate: ${Number(S.tts.rate||1.05).toFixed(2)}x</b><input type="range" id="ttsRate" min="0.7" max="2.0" step="0.05" value="${S.tts.rate||1.05}"></label>
        <label class="row" style="border:0;padding:4px 0"><input type="checkbox" id="ttsAutoLang"${S.tts.autoLang!==false?' checked':''}><span>${esc(tr('autoDetectLang'))}</span></label>
        <label class="m"><b>Listening Ear Mode</b>
          <select id="hearMode">
            <option value="live"${S.tts.hearMode=='live'?' selected':''}>Live Browser Speech Recognition</option>
            <option value="hd"${S.tts.hearMode=='hd'?' selected':''}>AI HD Ear (Gemini Audio Transcription)</option>
          </select>
        </label>
        <div class="sf-actions">
          <button class="b sm" data-a="testen">Test EN</button>
          <button class="b sm" data-a="testfr">Test FR</button>
          <button class="b sm" data-a="ttsexport">Export spoken sample</button>
        </div>
      </div>
    </div>`;
  }else if(activeTab==='sync'){
    const backupText=dk&&dk.desktop
      ?`Folder: ${dk.backupDir}${dk.lastBackupFile?' · Last: '+dk.lastBackupFile:''}${dk.lastStatus?' · Status: '+dk.lastStatus.toUpperCase()+(dk.lastSha256?' ('+dk.lastSha256.slice(0,10)+'…)':dk.lastError?' ('+dk.lastError+')':''):''}`
      :'Available automatically inside the StudyForge Desktop app.';
    body=`<div class="grid-2">
      <div class="c">
        <h2>Security &amp; Backups</h2>
        <div class="sf-inline-pair">
          <input id="newPin" type="password" inputmode="numeric" maxlength="4" placeholder="4-digit PIN">
          <button class="b sm pri" data-a="setpin">Set PIN</button>
          ${S.sec.pinHash?'<button class="b sm" data-a="clrpin">Clear</button><button class="b sm" data-a="locknow">Lock Now</button>':''}
        </div>
        <div class="m" style="margin-bottom:10px">PIN status: ${S.sec.pinHash?'Enabled':'Off'}</div>
        <label class="m"><b>Encryption Password (for .sfenc backup/restore)</b>
          <input id="encPass" type="password" placeholder="Passphrase">
        </label>
        <div class="sf-actions">
          <button class="b pri sm" data-a="dlb">Download JSON</button>
          <button class="b sm" data-a="dlenc">Download Encrypted (.sfenc)</button>
          <label class="b sm">Restore File<input type="file" id="bkf" accept=".json,.sfenc" style="display:none"></label>
        </div>
        <div id="bkMsg"></div>
        ${dk&&dk.desktop?`<div class="app-mode-box">
          <b>Weekly Auto-Backup (Mac Desktop)</b>
          <div class="m" style="margin-top:4px">${esc(backupText)}</div>
          <button class="b sm pri" style="margin-top:8px" data-a="macbackup">Back Up to Documents Now</button>
        </div>`:''}
      </div>

      <div class="c">
        <h2>Hub &amp; Cloud Sync (Personal Account)</h2>
        <label class="m"><b>Day rolls over at (hour 0–11)</b><input id="hRoll" type="number" min="0" max="11" value="${H?H.roll():4}"></label>
        <label class="m"><b>Secret code (SF_TOKEN for Apps Script Properties)</b>
          <div class="sf-inline-pair"><input id="hStk" value="${esc(H?H.stk():'')}"><button class="b sm" data-h="cptok">Copy</button></div>
        </label>
        <label class="m"><b>Web app link (/exec)</b><input id="hUrl" value="${esc(H?H.surl():'')}" placeholder="https://script.google.com/macros/s/…/exec"></label>
        <label class="m"><b>Passphrase (encrypts sync file on this device only)</b><input id="hGpw" type="password" value="${esc(H?H.gpw():'')}"></label>
        <div class="sf-actions" style="margin-top:8px">
          <button class="b pri sm" data-h="sync">Save &amp; Sync Now</button>
          <button class="b sm" data-a="copydrivescript">Copy Drive Apps Script</button>
          <button class="b sm" data-a="runsynth"${SFBrain.isBusy()?' disabled':''}>${SFBrain.isBusy()?'Synthesizing…':'Run Overnight Brief Now'}</button>
        </div>
        <label class="m" style="display:flex;align-items:center;gap:8px;margin-top:10px;cursor:pointer">
          <input type="checkbox" id="hDriveSort"${(!H||H.driveSort())?' checked':''}>
          <span>Sort Google Drive notes by Library folders</span>
        </label>
        ${(()=>{
          if(typeof buildDriveLibraryPlan!=='function')return '';
          const dp=buildDriveLibraryPlan();
          if(!dp.folders.length)return '';
          return `<div class="sq-tile" style="margin-top:8px">
            <div class="m"><b>${dp.items.length}</b> note${dp.items.length===1?'':'s'} → <b>${dp.folders.length}</b> folder${dp.folders.length===1?'':'s'}</div>
            ${dp.folders.slice(0,6).map(f=>`<div class="m" style="font-size:12px">${esc(f)}</div>`).join('')}
          </div>`;
        })()}
        <div class="m" style="margin-top:6px">${esc(H?H.status():'')}</div>
        <div class="m" style="margin-top:6px">This origin: <code>${esc(location.origin)}</code> · Local save key: <code>${esc(K)}</code> · Transcript GPAs: <b>${(S.plan&&Array.isArray(S.plan.transcripts)?S.plan.transcripts.length:0)}</b> · Cards: <b>${(S.cards||[]).length}</b></div>
        <div class="m" style="margin-top:6px">On a new device or after clearing browser data: enter the same Apps Script <code>/exec</code> link, matching SF_TOKEN code, and passphrase, then choose <b>Save &amp; Sync Now</b>. It pulls the encrypted sync snapshot from the Drive relay and merges it locally. Data that was never synced cannot be recovered from Drive. Keep a JSON backup as a second copy.</div>
        ${SFBrain.getStatus()?`<div class="m" style="margin-top:4px">Nightly Run: ${esc(SFBrain.getStatus())}</div>`:''}
      </div>
    </div>`;
  }else if(activeTab==='developer'){
    const devTabsBar=`<div class="sf-actions-tight" style="margin-bottom:12px" role="tablist" aria-label="Developer sections">
      <button class="b sm${curDevTab==='stats'?' pri':''}" style="margin:0" role="tab" aria-selected="${curDevTab==='stats'}" data-a="setdevtab" data-v="stats">Stats</button>
      <button class="b sm${curDevTab==='tweaks'?' pri':''}" style="margin:0" role="tab" aria-selected="${curDevTab==='tweaks'}" data-a="setdevtab" data-v="tweaks">Tweaks &amp; Policy</button>
      <button class="b sm${curDevTab==='tools'?' pri':''}" style="margin:0" role="tab" aria-selected="${curDevTab==='tools'}" data-a="setdevtab" data-v="tools">Tools &amp; Diagnostics</button>
    </div>`;

    let devBody='';
    if(curDevTab==='stats'){
      const nn=window.SFNeuralNet&&SFNeuralNet.getSummary?SFNeuralNet.getSummary():null;
      const rt=window.SFNeuralNet&&SFNeuralNet.getRuntimeStatus?SFNeuralNet.getRuntimeStatus():{active:true,label:'Active'};
      const gm=window.SFNoteEngine&&SFNoteEngine.ensureMatrix?SFNoteEngine.ensureMatrix():null;
      const wl=window.SFWorkload&&SFWorkload.stats?SFWorkload.stats():null;
      const tm=(nn&&nn.telemetry)||{lossDelta:0,replayRatio:0,replaySize:0,validationSize:0,forgettingGap:0,gradNorm:0,calibError:0,driftScore:0,rollbacks:0,staleDrops:0,upgradesApplied:0,queueSize:0};
      const src=(nn&&nn.activeSource)||{activity:'hourly-baseline',recall:'avg-baseline',latency:'avg-baseline'};
      const sugCount=(S.brain&&Array.isArray(S.brain.proposals)?S.brain.proposals:[]).filter(x=>x&&x.source==='neural-suggestion').length;
      const ledgerCount=Array.isArray(S.brain&&S.brain.decisionLedger)?S.brain.decisionLedger.length:0;
      const nnHtml=nn?`<div class="c sq-card">
        <div class="pillbar" style="margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <div style="display:flex;align-items:center;gap:8px">
            <h2 style="margin:0">Autonomous Training Stats</h2>
            <span class="badge ${rt.active?'ok':'warn'}">${esc(rt.label)}</span>
          </div>
          <button class="b sm" style="margin:0" data-a="dljsonl">Export JSONL</button>
        </div>
        <div class="mgrid m4">
          <div class="mbox"><b style="font-size:15px">v${nn.modelVer||0}</b><span>Model · ${nn.realSampleCount||0} real · ${tm.validationSize||0} val</span></div>
          <div class="mbox"><b style="font-size:15px">${Math.round((nn.expectedRecall||0)*100)}% · ${Number(nn.expectedLatencySec||6).toFixed(1)}s</b><span>Recall · Pace</span></div>
          <div class="mbox"><b style="font-size:15px">${Number(nn.lossEma||0).toFixed(2)} · Δ${Number(tm.forgettingGap||0).toFixed(3)}</b><span>Loss · Drift</span></div>
          <div class="mbox"><b style="font-size:15px">${tm.replaySize||0}/96</b><span>Replay · ${esc(wl?wl.label:'Auto')}</span></div>
        </div>
        <div style="margin-top:10px">
          <div class="row" style="padding:6px 0"><div class="row-body"><b>Active Predictor</b><div class="m">Activity (${esc(src.activity)}) · Recall (${esc(src.recall)}) · Pace (${esc(src.latency)})</div></div></div>
          <div class="row" style="padding:6px 0"><div class="row-body"><b>Setting Suggestions</b><div class="m">${sugCount} pending suggestion${sugCount===1?'':'s'} in Tweaks &amp; Policy</div></div></div>
          <div class="row" style="padding:6px 0"><div class="row-body"><b>Focus &amp; Rhythm</b><div class="m">Top: ${esc(nn.topLabel)} · Peak: ${esc(nn.peakWindow)} · Focus: ${nn.recommendedFocusMin}m · Spacing: ${Number(P.spacingMod??1.0).toFixed(2)}x</div></div></div>
          <div class="row" style="padding:6px 0"><div class="row-body"><b>Background Card Synthesis</b><div class="m">${gm?gm.samples||0:0} cards observed · Cloze ${Math.round(((gm&&gm.clozeRatio)||0.25)*100)}% · Avg ${Math.round((gm&&gm.avgFrontWords)||11)}w / ${Math.round((gm&&gm.avgBackWords)||14)}w</div></div></div>
          <div class="row" style="padding:6px 0"><div class="row-body"><b>Decision &amp; Search Ledger</b><div class="m">${ledgerCount} logged runs · Calib Err ${Number(tm.calibError||0).toFixed(3)} · Rollbacks ${tm.rollbacks||0}</div></div></div>
        </div>
      </div>`:'';

      const dmHtml=typeof window.sfDecisionMatrixOverviewHTML==='function'?window.sfDecisionMatrixOverviewHTML():'';

      const cards=S.cards||[];
      const timed=cards.filter(c=>+c.avgSec>0);
      const avgCardSec=timed.length?(timed.reduce((a,c)=>a+(+c.avgSec||0),0)/timed.length).toFixed(1)+'s':'—';
      const slowCards=timed.filter(c=>+c.avgSec>=12).length;
      const totalReviews=Object.values((S.mind&&S.mind.rev)||{}).reduce((a,n)=>a+(+n||0),0);
      const pTracks=(S.problems&&S.problems.tracks)||{};
      const ptrs=(S.problems&&S.problems.matrixPointers)||[];
      const mc=window.SFBrain&&SFBrain.milestoneCounts?SFBrain.milestoneCounts():{total:0,byKind:{}};
      const kindRows=Object.entries(mc.byKind||{}).sort((a,b)=>b[1]-a[1]);
      const modCount=(window.SFModules?SFModules.tabs.length+SFModules.models.length+SFModules.problems.length:0);

      devBody=nnHtml+dmHtml+`<div class="grid-2">
        <div class="c sq-card">
          <div class="pillbar" style="margin-bottom:8px"><h2>Review &amp; Timing</h2></div>
          <div class="mgrid m4">
            <div class="mbox"><b>${avgCardSec}</b><span>Avg Card Time</span></div>
            <div class="mbox"><b>${slowCards}</b><span>Slow (&ge;12s)</span></div>
            <div class="mbox"><b>${timed.length}/${cards.length}</b><span>Timed Cards</span></div>
            <div class="mbox"><b>${totalReviews}</b><span>Total Reviews</span></div>
          </div>
          <h3 style="margin-top:12px">Problem Ratings &amp; Pointers</h3>
          <div class="m" style="margin-bottom:6px">Pointers: <b>${ptrs.length}</b> · Q&amp;A: <b>${((S.problems&&S.problems.qaDb)||[]).length}</b> · Hooks: <b>${modCount}</b> · Schema: <b>v${+S._schemaVersion||9}</b></div>
          ${Object.entries(pTracks).map(([tk,t])=>`<div class="row" style="padding:5px 0"><div class="row-body"><b>${esc(tk.toUpperCase())}</b></div><span class="m">Tier ${t.lvl||1} · Rating ${t.rating||1050} · ${t.solved||0}/${t.attempted||0} · ${t.avgSec||0}s avg</span></div>`).join('')}
        </div>
        <div class="c sq-card">
          <h2>Milestone Ledger (${mc.total})</h2>
          ${kindRows.length?kindRows.map(([k,n])=>`<div class="row" style="padding:5px 0"><div class="row-body"><b>${esc(k)}</b></div><span class="m">${n}</span></div>`).join(''):'<div class="m">None yet</div>'}
        </div>
      </div>`;
    }else if(curDevTab==='tweaks'){
      const mt=S.brain&&S.brain.matrixTest||{},ms=SFNoteEngine&&SFNoteEngine.ensureMatrix?SFNoteEngine.ensureMatrix():{},san=S.brain&&S.brain.matrixSanity;
      const pair=S.brain&&S.brain.matrixPair;
      const nnSum=window.SFNeuralNet&&SFNeuralNet.getSummary?SFNeuralNet.getSummary():null;
      const pairHtml=pair&&pair.a&&pair.b?`<div class="matrix-pair">
          <div class="sq-tile"><div class="m"><b>Version A</b> · ${esc(pair.a.angle||pair.a.genAngle||'')}</div><b>${esc(pair.a.front)}</b><div class="m" style="margin-top:6px">${esc(pair.a.back)}</div></div>
          <div class="sq-tile"><div class="m"><b>Version B</b> · ${esc(pair.b.angle||pair.b.genAngle||'')}</div><b>${esc(pair.b.front)}</b><div class="m" style="margin-top:6px">${esc(pair.b.back)}</div></div>
        </div>
        ${pair.choice?`<div class="m" style="margin-top:8px">Saved choice: ${pair.choice==='neither'?'neither version':('Version '+String(pair.choice).toUpperCase())}. The local matrix and grown nodes used that feedback.</div>`:`<div class="sf-actions-tight" style="margin-top:8px"><button class="b sm pri" data-a="matrixpairrate" data-rating="a">A is better</button><button class="b sm pri" data-a="matrixpairrate" data-rating="b">B is better</button><button class="b sm" data-a="matrixpairrate" data-rating="neither">Neither</button></div>`}${(S.brain.matrixPairHistory||[]).length?`<div class="m" style="margin-top:8px">Recent choices: ${(S.brain.matrixPairHistory||[]).slice(-5).reverse().map(h=>h.choice==='neither'?'neither':String(h.choice||'').toUpperCase()).join(' · ')}</div>`:''}`:'';
      const matrixHtml=`<section class="c sq-card" style="margin-bottom:12px"><div class="pillbar"><h2>Decision Matrix Card Test</h2><span class="badge info">Local model feedback</span></div>
        <p class="m">The network suggests two card versions from one sentence. Pick the better version, the way a chat comparison works. That choice trains StudyForge’s local matrix and can grow a node. It is not sent to Google.</p>
        <textarea id="matrixTestSentence" placeholder="Paste a sentence to test card generation" style="min-height:90px">${esc(mt.input||(pair&&pair.sentence)||'')}</textarea>
        <div class="sf-actions"><label class="m">Feedback repetitions <select id="matrixRepeat"><option value="1">1×</option><option value="2">2×</option><option value="3">3×</option></select></label><button class="b pri sm" data-a="matrixtest">Generate two versions</button><button class="b sm" data-a="matrixpair">Suggest a training pair</button><button class="b sm" data-a="matrixsanity">Run sanity check</button></div>
        <div class="m">Last run: ${mt.at?new Date(mt.at).toLocaleString():'Never'}${mt.at?` · ${(mt.cards||[]).length} cards · ${mt.ms} ms · rated ${mt.rated||0} (${mt.good||0} good, ${mt.bad||0} needs work)`:''} · Matrix samples: ${ms.samples||0}${nnSum?` · Grown nodes: ${nnSum.grownNodes||0}${nnSum.lastGrowReason?' · '+esc(nnSum.lastGrowReason):''}`:''}</div>
        ${pairHtml}
        ${san?`<div class="m">Last sanity check: ${new Date(san.at).toLocaleString()} · ${san.passed}/${san.total} passed</div>${san.checks.map(x=>`<div class="m">${x[1]?'✓':'✗'} ${esc(x[0])}: ${esc(x[2])}</div>`).join('')}`:''}
        ${(mt.cards||[]).map((c,i)=>`<div class="sq-tile" style="margin-top:8px"><b>${esc(c.front)}</b><div class="m" style="margin:5px 0">${esc(c.back)}</div><div class="sf-actions-tight"><button class="b sm pri" data-a="matrixrate" data-i="${i}" data-rating="good">Good</button><button class="b sm" data-a="matrixrate" data-i="${i}" data-rating="bad">Needs work</button><span class="badge">${esc(c.angle||'')}</span></div></div>`).join('')}
      </section>`;
      devBody=matrixHtml+`<div class="grid-2">
        <div class="c">
          <div class="pillbar">
            <h2>Adaptive Brain Policy</h2>
            <button class="b sm" data-a="runsynth"${SFBrain.isBusy()?' disabled':''}>${SFBrain.isBusy()?'Synthesizing…':'Run Brief Now'}</button>
          </div>
          <div class="grid-2 sf-gap-8">
            <label class="m"><b>Spacing Modifier (0.7–1.4)</b><input id="bpSpace" type="number" step="0.05" min="0.7" max="1.4" value="${P.spacingMod??1.0}"></label>
            <label class="m"><b>Word Hunt Planted Words (1–4)</b><input id="bpPlant" type="number" min="1" max="4" value="${P.wordHuntPlant??2}"></label>
            <label class="m"><b>Default Focus Sprint (min)</b><input id="bpFocus" type="number" min="5" max="90" value="${P.defaultFocusMin??25}"></label>
            <label class="m"><b>Eye Training Speed (0.5–2.4)</b><input id="bpEye" type="number" step="0.1" min="0.5" max="2.4" value="${P.eyeSpeed??1.0}"></label>
            <label class="m"><b>Daily Problem Target (1–15)</b><input id="bpProb" type="number" min="1" max="15" value="${P.dailyProblemGoal??3}"></label>
          </div>
          <label class="m"><b>Adaptive Prompt Guidance</b><textarea id="bpRules" style="min-height:80px" placeholder="">${esc(P.promptRules||'')}</textarea></label>
          <button class="b pri sm" data-a="bpsave">Save Policy</button>
          <div class="m" style="margin-top:6px">${esc(SFBrain.getStatus()||'Ready.')}</div>
        </div>
        <div class="c">
          <h2>Proposals (${proposals.length}) &amp; Applied (${applied.length})</h2>
          ${proposals.map(p=>`<div class="row">
            <div class="row-body">
              <b>${esc(p.title)}</b> <span class="badge info">${esc(p.kind)}</span>
              <div class="m">${esc(p.rationale||'')}</div>
              ${p.code?`<pre class="evo-code">${esc(p.code)}</pre>`:''}
            </div>
            <div class="sf-actions-tight">
              <button class="b pri sm" data-a="evoapprove" data-id="${p.id}">Approve</button>
              <button class="b sm" data-a="evodismiss" data-id="${p.id}">Dismiss</button>
            </div>
          </div>`).join('')||'<div class="m">No pending proposals right now.</div>'}
          ${applied.length?`<h3 style="margin-top:12px">Applied Evolutions</h3>${applied.map(a=>`<div class="row">
            <div class="row-body"><b>${esc(a.title)}</b> <span class="badge ok">${esc(a.appliedAt||'Applied')}</span></div>
            <button class="b sm" data-a="evorollback" data-id="${a.id}">Rollback</button>
          </div>`).join('')}`:''}
        </div>
      </div>`;
    }else{
      const wl=window.SFWorkload&&SFWorkload.stats?SFWorkload.stats():null;
      const diagErrs=Array.isArray(S.brain&&S.brain.diagErrors)?S.brain.diagErrors.slice(-10).reverse():[];
      let lsKb='—';
      try{lsKb=(buildCompactLsPayload().length/1024).toFixed(1)+' KB'}catch(_){}
      const simRep=window._lastSim10yReport||null;
      const simHtml=simRep?`<div class="sq-tile" style="margin-top:10px">
        <div class="pillbar" style="margin-bottom:6px"><b>${simRep.allPassed?'PASS':'FAIL'} — ${simRep.days.toLocaleString()}-Day Stress Test (${esc(simRep.runtimeMs)} ms)</b><span class="m">${simRep.checksPassed}/${simRep.checksTotal} invariants</span></div>
        <div class="mgrid m4" style="margin:6px 0">
          <div class="mbox"><b>${simRep.cardReviews.toLocaleString()}</b><span>Card Reviews</span></div>
          <div class="mbox"><b>${(simRep.totalCards||0).toLocaleString()}</b><span>Total Cards</span></div>
          <div class="mbox"><b>${(simRep.notesParsed||0).toLocaleString()}</b><span>Notes Parsed</span></div>
          <div class="mbox"><b>${(simRep.compactBytes/1024).toFixed(1)} KB</b><span>Compact / ${simRep.quotaPct||'—'}%</span></div>
        </div>
        <div class="m" style="line-height:1.55">
          Scale Extrapolation: <b>${(simRep.totalCards||0).toLocaleString()}</b> QCards · <b>${(simRep.totalNotePages||0).toLocaleString()}</b> Note Pages (${simRep.notes||0} notes) · <b>${(simRep.totalBooksScaled||simRep.booksDone||0).toLocaleString()}</b> Books &times; 500p = <b>${(simRep.totalBookPages||0).toLocaleString()}</b> Book Pages (${simRep.driveTotalShards||0} IDB/Drive shards, ~${simRep.estDriveMb||0} MB Drive)<br>
          Propositions: ${(simRep.propositionsParsed||0).toLocaleString()} · Generated: ${(simRep.engineCardsGen||0).toLocaleString()} · Drive Folders: ${simRep.driveFolders||0} (${simRep.driveNotes||0} notes) · Full Index JSON: ${((simRep.fullJsonBytes||0)/1024).toFixed(1)} KB<br>
          Journals: ${simRep.journals} · Reminders: ${simRep.remindersDone}/${simRep.remindersTotal} · Events: ${simRep.calEvents} · Goals: ${simRep.goals} · Labs: ${simRep.labsDone} · NW: $${Math.round(simRep.finalNetWorth).toLocaleString()}<br>
          State Restored: <b>${simRep.restoredCleanly?'Yes':'No'}</b> · Errors: <b>${simRep.errors.length}</b>
        </div>
        ${Array.isArray(simRep.stageTimings)&&simRep.stageTimings.length?`<div style="margin-top:8px">
          <div class="m"><b>Stage Timings</b></div>
          ${simRep.stageTimings.map(st=>`<div class="row" style="padding:3px 0"><div class="row-body" style="font-size:12px"><b>${esc(st.name)}</b></div><span class="m" style="font-size:12px">${st.ms.toFixed(1)} ms (${st.pct}%) · ${esc(st.rate||'')}</span></div>`).join('')}
        </div>`:''}
        ${Array.isArray(simRep.bottlenecks)&&simRep.bottlenecks.length?`<div style="margin-top:8px">
          <div class="m"><b>Potential Bottlenecks</b></div>
          ${simRep.bottlenecks.map(bn=>`<div class="m" style="font-size:12px;margin-top:2px">[${esc(bn.sev)}] <b>${esc(bn.area)}</b> — ${esc(bn.detail)}</div>`).join('')}
        </div>`:''}
        ${simRep.checks.map(ck=>`<div class="m" style="font-size:12px;margin-top:3px">${ck.pass?'[PASS]':'[FAIL]'} ${esc(ck.name)} — ${esc(ck.detail)}</div>`).join('')}
      </div>`:'';

      devBody=`<div class="grid-2">
        <div class="c sq-card">
          <div class="pillbar" style="margin-bottom:8px">
            <h2 style="margin:0">Runtime Telemetry</h2>
            <button class="b sm" style="margin:0" data-a="dljsonl">Export JSONL</button>
          </div>
          <div class="mgrid m4">
            <div class="mbox"><b style="font-size:15px">${esc(wl?wl.cores:'—')}</b><span>CPU Cores</span></div>
            <div class="mbox"><b style="font-size:15px">${esc(wl?wl.frameBudgetMs+'ms':'—')}</b><span>Frame Budget</span></div>
            <div class="mbox"><b style="font-size:15px">${esc(wl?(wl.cacheHitPct||0)+'%':'—')}</b><span>Cache Hits</span></div>
            <div class="mbox"><b style="font-size:15px">${esc(lsKb)}</b><span>Compact LS</span></div>
          </div>
          ${wl?`<div class="m" style="margin-top:8px">Tier: <b>${esc(wl.label)}</b> · Bus Flush: <b>${wl.busFlushMs}ms</b> · Worker Runs: <b>${wl.heavyWorkerRuns||0}</b></div>`:''}
          <h3 style="margin-top:12px">Background Diagnostics (${diagErrs.length})</h3>
          ${diagErrs.length?diagErrs.map(de=>`<div class="row" style="padding:4px 0"><div class="row-body" style="font-size:12px"><b>${esc(de.area)}</b> · ${esc(de.msg)}</div></div>`).join(''):'<div class="m">No recent background errors logged.</div>'}
        </div>
        <div class="c sq-card">
          <div class="pillbar" style="margin-bottom:8px">
            <h2 style="margin:0">10-Year Stress Simulator</h2>
            <button class="b pri sm sq-btn" style="margin:0" data-a="runsim10y">Run 10-Year Stress &amp; Bottleneck Test</button>
          </div>
          <div id="sim10yOut">${simHtml||'<div class="m">Run to verify 10k+ cards, 260k book pages, sync merges, and Decision/Search/JSONL loop.</div>'}</div>
        </div>
      </div>`;
    }

    body=devTabsBar+devBody;
  }

  v.innerHTML=`<div class="sf-wide-panel">
    <div style="margin-bottom:4px">
      <h2>${esc(tr('settings'))}</h2>
    </div>
    ${tabsBar}
    ${body}
  </div>`;
}
