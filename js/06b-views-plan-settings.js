// ==================== RENDER: PLAN (COURSES & WEIGHTED GPA) ====================
function renderPlan(v){
  const courses=(S.plan&&S.plan.courses)||[];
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
    ['import','Import'],
    ['classes','Classes'],
    ['ai','AI & Voice'],
    ['sync','Sync & Backup'],
    ['brain','Brain'],
    ['training','Training'],
    ['stats','Stats']
  ];
  const activeTab=tabs.some(t=>t[0]===settingsTab)?settingsTab:'app';
  const tabsBar=`<div class="settings-tabs" role="tablist">
    ${tabs.map(([k,lbl])=>`<button class="b sm${activeTab===k?' pri':''}" role="tab" aria-selected="${activeTab===k}" data-a="settab" data-v="${k}">${lbl}</button>`).join('')}
  </div>`;

  let body='';
  if(activeTab==='app'){
    body=`<div class="grid-2">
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
    </div>`;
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
            <option value="browser"${S.tts.engine=='browser'?' selected':''}>Device / Browser Voices (Instant &amp; Offline)</option>
            <option value="gemini"${S.tts.engine=='gemini'?' selected':''}>Gemini Neural Voices (Cloud PCM)</option>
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
        ${SFBrain.getStatus()?`<div class="m" style="margin-top:4px">Nightly Run: ${esc(SFBrain.getStatus())}</div>`:''}
      </div>
    </div>`;
  }else if(activeTab==='stats'){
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
    const testOpen=!!(window._sfTestToolsOpen||/[?&]test=1/.test(location.search||''));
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

    body=`<div class="grid-2">
      <div class="c sq-card">
        <div class="pillbar" style="margin-bottom:8px">
          <h2>Review &amp; Timing</h2>
        </div>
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
        <div style="border-top:1px solid var(--bd);margin-top:14px;padding-top:10px">
          <button class="b sm sq-btn" data-a="togtesttools">${testOpen?'Hide Diagnostics ▴':'TESTING ONLY · Stress Test &amp; Bottlenecks ▾'}</button>
          ${testOpen?`<div class="sq-tile" style="margin-top:8px">
            <div class="sf-actions">
              <button class="b pri sm sq-btn" data-a="runsim10y">Run 10-Year Stress &amp; Bottleneck Test</button>
            </div>
            <div id="sim10yOut">${simHtml}</div>
          </div>`:''}
        </div>
      </div>
    </div>`;
  }else if(activeTab==='training'){
    const nn=window.SFNeuralNet&&SFNeuralNet.getSummary?SFNeuralNet.getSummary():null;
    const gm=window.SFNoteEngine&&SFNoteEngine.ensureMatrix?SFNoteEngine.ensureMatrix():null;
    const wl=window.SFWorkload&&SFWorkload.stats?SFWorkload.stats():null;
    const pPct=v=>Math.round(Math.max(0,Math.min(100,((Number(v)||0)+1)*50)));
    const aPct=v=>Math.round(Math.max(0,Math.min(100,(Number(v)||0)*100)));
    const secs=(window.SFNeuralNet&&SFNeuralNet.SECTIONS)||[];
    const secLabels=(window.SFNeuralNet&&SFNeuralNet.SECTION_LABELS)||{};
    const secNeurons=(window.SFNeuralNet&&SFNeuralNet.SECTION_NEURONS)||{};
    const gmCh=(window.SFNeuralNet&&SFNeuralNet.GEN_CHANNELS)||[];
    const gmLabels=(window.SFNeuralNet&&SFNeuralNet.GEN_LABELS)||{};
    const topo=nn&&nn.layerSizes?nn.layerSizes.join('→'):'32→24→16→6→8';
    const la=(nn&&nn.layerActivations)||{l0:0,l1:0,l2:0,l3:0,l4:0};
    const hy=(nn&&nn.hyper)||{lr:0.028,l2:0.0004,momentum:0.9,ewcLambda:0.35,maxGradNorm:1.0,replayRatio:0.5,maxForgettingGap:0.08,genCoupling:0.65,autoTrain:true,autoUpgrade:true};
    const tm=(nn&&nn.telemetry)||{lossDelta:0,replayRatio:0,replaySize:0,forgettingGap:0,gradNorm:0,calibError:0,driftScore:0,rollbacks:0,staleDrops:0,upgradesApplied:0,queueSize:0};
    const P=(S.brain&&S.brain.policy)||{};
    const affMap={};
    ((nn&&nn.ranked)||[]).forEach(r=>{affMap[r.section]=Math.round((r.score||0)*100)});

    body=nn?`<div class="sf-narrow" style="max-width:1040px">
      <div class="c sq-card">
        <div class="pillbar" style="margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <h2 style="margin:0">Neural &amp; Generation Matrix Training</h2>
          <div class="sf-actions-tight">
            <button class="b sm${nn.enabled?' pri':''}" style="margin:0" data-a="nntog">${nn.enabled?'Active ✓':'Paused'}</button>
            <button class="b sm" style="margin:0" data-a="nnconsolidate">Consolidate Now</button>
            <button class="b sm pri" style="margin:0" data-a="nnepoch">Run 25-Step Epoch</button>
            <button class="b sm" style="margin:0" data-a="nnreset">Reset Network</button>
          </div>
        </div>
        <div class="mgrid m4">
          <div class="mbox"><b style="font-size:15px">v${nn.modelVer||0} · ${esc(topo)}</b><span>Model (${nn.totalNeurons||88}n)</span></div>
          <div class="mbox"><b style="font-size:15px">${Math.round((nn.expectedRecall||0)*100)}% · ${nn.expectedLatencySec||6}s</b><span>Recall / Latency</span></div>
          <div class="mbox"><b style="font-size:15px">${nn.lossEma} · Δ${tm.forgettingGap||0}</b><span>Loss / Forgetting</span></div>
          <div class="mbox"><b style="font-size:15px">${tm.replaySize||0}/96</b><span>Replay · ${esc(wl?wl.label:'Std')}</span></div>
        </div>
        <div class="m" style="font-size:12px;margin-top:8px;display:flex;flex-wrap:wrap;gap:10px">
          <span>Samples: <b>${nn.steps}</b></span>
          <span>Grad Norm: <b>${tm.gradNorm||0}</b></span>
          <span>Loss Δ: <b>${tm.lossDelta||0}</b></span>
          <span>Replay: <b>${Math.round((tm.replayRatio||0)*100)}%</b></span>
          <span>Calib Err: <b>${tm.calibError||0}</b></span>
          <span>Drift: <b>${tm.driftScore||0}</b></span>
          <span>Rollbacks: <b>${tm.rollbacks||0}</b></span>
          <span>Stale Drops: <b>${tm.staleDrops||0}</b></span>
          <span>Queue: <b>${tm.queueSize||0}</b></span>
        </div>
        <div style="margin-top:12px">
          <div class="m" style="font-size:12px"><b>L0 · Section Neurons</b> (8×4 = 32) · ${(la.l0||0).toFixed(2)}</div>
          <div class="bar" style="margin:3px 0 7px"><i style="width:${Math.min(100,aPct(la.l0))}%"></i></div>
          <div class="m" style="font-size:12px"><b>L1 · Feature Cortex</b> (24 tanh) · ${(la.l1||0).toFixed(2)}</div>
          <div class="bar" style="margin:3px 0 7px"><i style="width:${Math.min(100,aPct(la.l1))}%"></i></div>
          <div class="m" style="font-size:12px"><b>L2 · Cross-Section Synthesis</b> (16 LeakyReLU) · ${(la.l2||0).toFixed(2)}</div>
          <div class="bar" style="margin:3px 0 7px"><i style="width:${Math.min(100,aPct(la.l2))}%"></i></div>
          <div class="m" style="font-size:12px"><b>L3 · Generation Matrix Gate</b> (6 channels) · ${(la.l3||0).toFixed(2)}</div>
          <div class="bar" style="margin:3px 0 7px"><i style="width:${Math.min(100,aPct(la.l3))}%"></i></div>
          <div class="m" style="font-size:12px"><b>L4 · 3 Task Heads</b> (8 softmax · Recall · Latency · Top: ${esc(nn.topLabel)}) · ${(la.l4||0).toFixed(2)}</div>
          <div class="bar" style="margin:3px 0 0"><i style="width:${Math.min(100,aPct((nn.ranked&&nn.ranked[0]&&nn.ranked[0].score)||0))}%"></i></div>
        </div>
      </div>

      <div class="c sq-card">
        <div class="pillbar" style="margin-bottom:8px">
          <h2 style="margin:0">Section Neurons (8 × 4 = 32)</h2>
          <span class="m">Peak: ${esc(nn.peakWindow)} · Focus: ${nn.recommendedFocusMin}m</span>
        </div>
        <div class="grid-2 sf-gap-8">
          ${secs.map(sec=>{
            const vals=(nn.sectionActivations&&nn.sectionActivations[sec])||[0,0,0,0];
            const names=secNeurons[sec]||['N1','N2','N3','N4'];
            const gain=(nn.sectionGains&&nn.sectionGains[sec])||1.0;
            return `<div class="sq-tile">
              <div class="pillbar" style="margin-bottom:6px">
                <div><b>${esc(secLabels[sec]||sec)}</b> <span class="m">· ${affMap[sec]||0}%</span></div>
                <div class="sf-actions-tight">
                  <input type="number" step="0.1" min="0.2" max="2.5" data-nngain="${esc(sec)}" value="${gain}" aria-label="${esc(sec)} gain" style="width:66px;min-height:28px;padding:3px 6px;margin:0;font-size:12px">
                  <button class="b sm" style="margin:0;min-height:28px;padding:2px 8px;font-size:12px" data-a="nntrainsec" data-sec="${esc(sec)}">+ Reinforce</button>
                </div>
              </div>
              ${vals.map((v,i)=>`<div style="margin-bottom:4px">
                <div class="m" style="font-size:11px;display:flex;justify-content:space-between"><span>${esc(names[i])}</span><span>${Math.round(v*100)}%</span></div>
                <div class="bar" style="margin:2px 0 0;height:5px"><i style="width:${Math.min(100,Math.max(0,Math.round(v*100)))}%"></i></div>
              </div>`).join('')}
            </div>`;
          }).join('')}
        </div>
      </div>

      <div class="grid-2 sf-gap-8">
        <div class="c sq-card">
          <div class="pillbar" style="margin-bottom:8px">
            <h2 style="margin:0">Generation Matrix (L3 Gate)</h2>
            <span class="m">${gm?gm.samples||0:0} samples</span>
          </div>
          ${gmCh.map(ch=>{
            const base=gm&&gm.angleWeights&&gm.angleWeights[ch]!=null?gm.angleWeights[ch]:1.0;
            const bn=nn.genBottleneck&&nn.genBottleneck[ch];
            const eff=bn?(base*bn.multiplier).toFixed(2):base.toFixed(2);
            return `<div style="margin-bottom:8px">
              <div class="m" style="font-size:12px;display:flex;justify-content:space-between"><b>${esc(gmLabels[ch]||ch)}</b><span>Base ${Number(base).toFixed(2)} → Eff ${eff}</span></div>
              <input type="number" step="0.05" min="0.4" max="2.0" id="gm_${esc(ch)}" value="${Number(base).toFixed(2)}" style="margin:3px 0 0;min-height:32px">
            </div>`;
          }).join('')}
          <div class="grid-2 sf-gap-6" style="margin-top:8px">
            <label class="m"><b>Cloze Ratio (%)</b><input id="gmCloze" type="number" min="5" max="85" value="${Math.round(((gm&&gm.clozeRatio)||0.25)*100)}"></label>
            <label class="m"><b>Alignment</b><select id="gmAlign"><option value="center"${(!gm||gm.preferredAlign!=='left')?' selected':''}>Center</option><option value="left"${(gm&&gm.preferredAlign==='left')?' selected':''}>Left</option></select></label>
            <label class="m"><b>Target Front Words</b><input id="gmFrontW" type="number" min="3" max="40" value="${(gm&&gm.avgFrontWords)||11}"></label>
            <label class="m"><b>Target Back Words</b><input id="gmBackW" type="number" min="3" max="50" value="${(gm&&gm.avgBackWords)||14}"></label>
          </div>
          <div class="sf-actions" style="margin-top:8px">
            <button class="b pri sm" data-a="gmsave">Save Matrix</button>
            <button class="b sm" data-a="gmreset">Reset Matrix</button>
          </div>
        </div>

        <div class="c sq-card">
          <h2>Anti-Forgetting &amp; Hyperparameters</h2>
          <div class="grid-2 sf-gap-6">
            <label class="m"><b>Learning Rate</b><input id="nnLr" type="number" step="0.002" min="0.002" max="0.12" value="${hy.lr}"></label>
            <label class="m"><b>L2 Decay</b><input id="nnL2" type="number" step="0.0001" min="0" max="0.01" value="${hy.l2}"></label>
            <label class="m"><b>Adam Beta1</b><input id="nnMom" type="number" step="0.05" min="0" max="0.95" value="${hy.momentum}"></label>
            <label class="m"><b>Matrix Coupling</b><input id="nnCouple" type="number" step="0.05" min="0" max="1" value="${hy.genCoupling}"></label>
            <label class="m"><b>EWC Anchor λ</b><input id="nnEwc" type="number" step="0.05" min="0" max="5" value="${hy.ewcLambda}"></label>
            <label class="m"><b>Max Grad Norm</b><input id="nnClip" type="number" step="0.1" min="0.1" max="5" value="${hy.maxGradNorm}"></label>
            <label class="m"><b>Replay Ratio</b><input id="nnReplay" type="number" step="0.05" min="0" max="0.9" value="${hy.replayRatio}"></label>
            <label class="m"><b>Max Forget Gap</b><input id="nnForget" type="number" step="0.01" min="0.01" max="0.5" value="${hy.maxForgettingGap}"></label>
          </div>
          <label class="m" style="display:flex;align-items:center;gap:8px;margin:8px 0;cursor:pointer">
            <input type="checkbox" id="nnAuto"${hy.autoTrain!==false?' checked':''}>
            <span>Auto-train in background</span>
          </label>
          <div style="margin-top:8px">
            <label class="m"><b>Verbal ↔ Visual (${pPct(nn.persona.visualVsVerbal)}%)</b><input id="nnPVis" type="range" min="-1" max="1" step="0.05" value="${nn.persona.visualVsVerbal}"></label>
            <label class="m"><b>Sprint ↔ Deep (${pPct(nn.persona.deepVsSprint)}%)</b><input id="nnPDeep" type="range" min="-1" max="1" step="0.05" value="${nn.persona.deepVsSprint}"></label>
            <label class="m"><b>Reflective ↔ Active (${pPct(nn.persona.activeVsReflective)}%)</b><input id="nnPAct" type="range" min="-1" max="1" step="0.05" value="${nn.persona.activeVsReflective}"></label>
            <label class="m"><b>Challenge Appetite (${pPct(nn.persona.challengeAppetite)}%)</b><input id="nnPChal" type="range" min="-1" max="1" step="0.05" value="${nn.persona.challengeAppetite}"></label>
          </div>
          <div class="sf-actions" style="margin-top:10px">
            <button class="b pri sm" data-a="nnsavecfg">Save Training Config</button>
          </div>
          ${wl?`<div class="m" style="font-size:12px;margin-top:10px">Workload: ${wl.cores} cores · Budget ${wl.frameBudgetMs}ms · Flush ${wl.busFlushMs}ms (${wl.busCoalesceScale||1}x) · Worker ${wl.heavyWorkerRuns} · Cache ${wl.cacheHitPct}%</div>`:''}
        </div>
      </div>

      <div class="c sq-card">
        <div class="pillbar" style="margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <h2 style="margin:0">Bounded Self-Upgrade &amp; App Wiring</h2>
          <div class="sf-actions-tight">
            <button class="b sm${hy.autoUpgrade!==false?' pri':''}" style="margin:0" data-a="nnautotog">${hy.autoUpgrade!==false?'Auto-Upgrade ✓':'Manual'}</button>
            <button class="b sm pri" style="margin:0" data-a="nnupgrade">Run Upgrade Check</button>
            <button class="b sm" style="margin:0" data-a="nnrollback"${nn.canRollbackUpgrade?'':' disabled'}>Rollback Last</button>
          </div>
        </div>
        <div class="mgrid m4">
          <div class="mbox"><b style="font-size:15px">${P.spacingMod??1.0}x</b><span>Spacing (0.78–1.32)</span></div>
          <div class="mbox"><b style="font-size:15px">${P.defaultFocusMin??25}m</b><span>Focus (15–55m)</span></div>
          <div class="mbox"><b style="font-size:15px">${P.dailyProblemGoal??3}/d</b><span>Problems (2–10)</span></div>
          <div class="mbox"><b style="font-size:15px">${P.eyeSpeed??1.0}x</b><span>Eye Speed (0.7–1.8)</span></div>
        </div>
        ${(nn.upgradeLog||[]).length?`<div style="margin-top:10px">${nn.upgradeLog.map(u=>`<div class="row" style="padding:4px 0"><div class="row-body" style="font-size:12px"><b>v${u.ver}</b> · ${esc((u.changes||[]).join(', '))}</div></div>`).join('')}</div>`:`<div class="m" style="margin-top:8px;font-size:12px">No wiring upgrades applied yet.</div>`}
      </div>
    </div>`:'<div class="c m">Neural training engine unavailable.</div>';
  }else{
    body=`<div class="grid-2">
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
  }

  v.innerHTML=`<div class="sf-wide-panel">
    <div style="margin-bottom:4px">
      <h2>${esc(tr('settings'))}</h2>
    </div>
    ${tabsBar}
    ${body}
  </div>`;
}
