// ==================== RENDER: STUDY ====================
function renderStudy(v){
  if(sub=='anat'){
    const isBody=(anatModel=='body'), isChem=(anatModel=='chem'), isCust=anatModel.startsWith('custom:');
    const sysPaths=PATHOLOGIES.filter(p=>p.sys==anatPathSys);
    const activePath=PATHOLOGIES.find(p=>p.id==anatPathId);
    const activeMol=CHEM_MOLS[anatMol]||CHEM_MOLS.H2O;
    const activeAtom=CHEM_ATOMS[anatAtom]||CHEM_ATOMS.Na;
    const custMeta=isCust?(S.models3d||[]).find(m=>m.id==anatModel.slice(7)):null;
    v.innerHTML=`<div class="grid-asym">
      <div class="c">
        <div class="pillbar">
          <h2>3D Models · ${isBody?'Human Body':isChem?'Chemistry & Molecules':esc(custMeta?custMeta.name:'Custom 3D Model')}</h2>
          <div class="sf-actions-tight">
            <button class="b sm" data-a="v3reset">Reset</button>
            <button class="b sm" data-a="v3unity">Unity 3D Bridge ${anatUnityOpen?'▴':'▾'}</button>
          </div>
        </div>
        <div class="model-bar">
          <button class="b sm${isBody?' pri':''}" data-a="v3model" data-v="body">Human Body</button>
          <button class="b sm${isChem?' pri':''}" data-a="v3model" data-v="chem">Chemistry &amp; Molecules</button>
          ${(S.models3d||[]).map(m=>`<button class="b sm${anatModel=='custom:'+m.id?' pri':''}" data-a="v3model" data-v="custom:${esc(m.id)}">${esc(m.name)}</button>`).join('')}
        </div>
        ${anatUnityOpen?`<div class="notice info sf-note-body">
          <b>Unity 3D WebGL Bridge (Optional):</b> When you build a custom Unity scene later, host it and paste its URL below. You do <b>not</b> need Unity to use realistic anatomy—import free <code>.glb</code> models from <b>NIH 3D (3d.nih.gov)</b> or <b>Sketchfab (SGU BioMedical)</b> in the panel on the right and they save offline here.
          <div class="sf-inline-pair" style="margin-top:6px"><input id="anatUnityIn" placeholder="https://…/unity-anatomy/index.html" value="${esc(S.unity.anatUrl)}"><button class="b pri sm" data-a="saveanatunity">Load</button></div>
          ${/^https?:\/\//.test(S.unity.anatUrl)?`<iframe class="unity-frame" src="${esc(S.unity.anatUrl)}" style="margin-top:8px"></iframe>`:''}
        </div>`:''}
        <div class="v3d-wrap"><div id="v3dBox" class="v3d-box"></div></div>
        <div id="anatInfoBox">${anatSelected?`<div class="notice info"><div class="pillbar"><b>${esc(anatSelected.name)}</b><button class="b sm pri" data-a="v3card">+ Flashcard</button></div><div style="font-weight:400;margin-top:4px">${esc(anatSelected.info)}</div></div>`:`<div class="m">${isBody?'Tap any organ or bone to inspect. Drag to rotate, pinch/scroll to zoom.':isChem?'Tap any atom to inspect. Drag to rotate, scroll to zoom.':'Drag to rotate and zoom your saved .glb model.'}</div>`}</div>
        ${isBody?`<div id="simPhase" class="notice warn" style="display:${anatPathId=='dvt'?'block':'none'}"></div>
        <canvas id="ecgCanvas" class="ecg-canvas" style="display:${anatPathId=='arrhythmia'?'block':'none'}"></canvas>`:''}
      </div>
      <div>
        ${isBody?`
        <div class="c">
          <div class="pillbar"><h3>Physiopathology by System</h3>${anatPathId!='none'?'<button class="b sm" data-a="v3path" data-v="none" style="margin:0">Clear</button>':''}</div>
          <div class="path-sys-bar">
            ${PATH_SYSTEMS.map(sy=>`<button class="b sm${anatPathSys==sy.id?' pri':''}" data-a="v3sys" data-v="${sy.id}">${esc(sy.label)}</button>`).join('')}
          </div>
          <div class="sf-actions-tight" style="margin-bottom:6px">
            ${sysPaths.map(p=>`<button class="b sm${anatPathId==p.id?' pri':''}" data-a="v3path" data-v="${p.id}">${esc(p.name)}</button>`).join('')}
          </div>
          ${anatPathId=='arrhythmia'?`<label class="m"><b>Rhythm</b>
            <select id="arrSel"><option value="nsr"${anatArr=='nsr'?' selected':''}>Normal Sinus</option><option value="afib"${anatArr=='afib'?' selected':''}>Atrial Fibrillation</option><option value="vtach"${anatArr=='vtach'?' selected':''}>Ventricular Tachycardia</option><option value="chb"${anatArr=='chb'?' selected':''}>Complete Heart Block</option></select>
          </label>`:''}
          ${activePath?`<div class="path-card">
            <div class="pillbar"><b>${esc(activePath.name)}</b><button class="b sm pri" data-a="v3pathcard" style="margin:0">+ Flashcard</button></div>
            <div class="m" style="margin-top:4px"><b>Organs:</b> ${esc(activePath.organs.join(', '))}</div>
            <div style="font-size:14px;margin-top:6px"><b>Mechanism:</b> ${esc(activePath.mech)}</div>
            <div style="font-size:14px;margin-top:4px"><b>Key Signs:</b> ${esc(activePath.signs)}</div>
            <div style="font-size:14px;margin-top:4px"><b>Nursing Priority:</b> ${esc(activePath.nursing)}</div>
          </div>`:'<div class="m">Select a system and pathology to highlight affected organs in 3D.</div>'}
          <div style="display:flex;gap:8px;align-items:center;margin-top:8px">
            <button class="b sm" data-a="v3play">${anatPlaying?'Pause':'Play'}</button>
            <label class="m" style="flex:1">Speed: ${anatSpeed.toFixed(1)}x<input type="range" id="v3Spd" min="0.2" max="3" step="0.2" value="${anatSpeed}"></label>
          </div>
        </div>
        <div class="c"><h3>Anatomical Layers</h3>
          <div class="sf-actions-tight" style="margin-top:6px">
            ${[['skeletal','Skeletal'],['cardio','Cardiovascular'],['resp','Respiratory'],['endo','Endocrine'],['nervous','Nervous'],['visceral','Visceral']].map(([k,l])=>`<label class="badge" style="cursor:pointer"><input type="checkbox" data-layer="${k}"${anatLayerVis[k]!==false?' checked':''}> ${l}</label>`).join('')}
          </div>
          <h3 style="margin-top:12px">Clipping Planes</h3>
          <label class="m">Sagittal (X)<input type="range" data-clip="0" min="-0.8" max="2" step="0.05" value="2"></label>
          <label class="m">Coronal (Z)<input type="range" data-clip="1" min="-0.8" max="2" step="0.05" value="2"></label>
          <label class="m">Transverse (Y)<input type="range" data-clip="2" min="-1.2" max="2" step="0.05" value="2"></label>
        </div>`:''}

        ${isChem?`
        <div class="c">
          <h3>Chemistry Workspace</h3>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">
            <button class="b sm${anatChemMode=='mol'?' pri':''}" data-a="v3chemmode" data-v="mol">3D Molecules</button>
            <button class="b sm${anatChemMode=='atom'?' pri':''}" data-a="v3chemmode" data-v="atom">Bohr Atoms</button>
          </div>
          ${anatChemMode=='mol'?`
            <label class="m"><b>Select Molecule</b>
              <select id="molSel">${Object.entries(CHEM_MOLS).map(([k,m])=>`<option value="${k}"${anatMol==k?' selected':''}>${esc(m.name)} (${esc(m.formula)})</option>`).join('')}</select>
            </label>
            <div class="path-card">
              <div class="pillbar"><b>${esc(activeMol.name)} · ${esc(activeMol.formula)}</b><button class="b sm pri" data-a="v3chemcard" style="margin:0">+ Flashcard</button></div>
              <div style="font-size:14px;margin-top:6px"><b>Geometry:</b> ${esc(activeMol.geom)}</div>
              <div style="font-size:14px;margin-top:4px"><b>Bonding / Polarity:</b> ${esc(activeMol.polarity)}</div>
              <div style="font-size:14px;margin-top:4px"><b>Clinical / Bio Role:</b> ${esc(activeMol.bio)}</div>
            </div>
          `:`
            <label class="m"><b>Select Element</b>
              <select id="atomSel">${Object.entries(CHEM_ATOMS).map(([k,a])=>`<option value="${k}"${anatAtom==k?' selected':''}>${k} — ${esc(a.name)} (Z=${a.z})</option>`).join('')}</select>
            </label>
            <div class="path-card">
              <div class="pillbar"><b>${esc(activeAtom.name)} (${anatAtom})</b><button class="b sm pri" data-a="v3chemcard" style="margin:0">+ Flashcard</button></div>
              <div style="font-size:14px;margin-top:6px"><b>Atomic Number:</b> ${activeAtom.z} · <b>Shells:</b> ${activeAtom.shells.join(', ')} (Valence: ${activeAtom.shells[activeAtom.shells.length-1]})</div>
              <div style="font-size:14px;margin-top:4px"><b>Role:</b> ${esc(activeAtom.role)}</div>
            </div>
          `}
          <div style="display:flex;gap:8px;align-items:center;margin-top:8px">
            <button class="b sm" data-a="v3play">${anatPlaying?'Pause':'Play'}</button>
            <label class="m" style="flex:1">Rotation / Orbit Speed: ${anatSpeed.toFixed(1)}x<input type="range" id="v3Spd" min="0.2" max="3" step="0.2" value="${anatSpeed}"></label>
          </div>
        </div>`:''}

        <div class="c">
          <h3>Saved Custom .glb / .gltf Library</h3>
          <div class="m" style="margin-bottom:6px">Import realistic anatomy or chemistry <code>.glb</code> models (e.g. from NIH 3D or Sketchfab). Saved offline on this device.</div>
          <input id="v3Name" placeholder="Optional model name (e.g. Realistic Heart)">
          <input type="file" id="v3File" accept=".glb,.gltf">
          <div id="v3Msg" class="m"></div>
          ${(S.models3d||[]).length?`<div style="margin-top:8px">${S.models3d.map(m=>`<div class="row"><div class="row-body"><b>${esc(m.name)}</b></div><div class="sf-actions-tight"><button class="b sm${anatModel=='custom:'+m.id?' pri':''}" data-a="v3model" data-v="custom:${esc(m.id)}">Open</button><button class="b sm" data-a="v3del" data-id="${esc(m.id)}">✕</button></div></div>`).join('')}</div>`:''}
        </div>
      </div>
    </div>`;
    setTimeout(()=>{const box=$('v3dBox');if(box)mount3D(box)},30);
    return;
  }
  if(sub=='labs'){
    const labs=allLabs(), L=labs[labIdx]||labs[0];
    if(labVerifyOpen){
      const missedCount=L.steps.filter((_,i)=>labAudit[i]=='miss'||labAudit[i]=='sterile').length;
      v.innerHTML=`<div class="c sf-wide-panel">
        <div class="pillbar"><h2>Blind Practice &amp; Debrief: ${esc(L.title)}</h2><button class="b sm" style="margin:0" data-a="labexit">← Exit</button></div>
        <div class="notice warn"><b>Scenario:</b> ${esc(L.scenario)}<br><small>Blind Mode Active — Official steps and verbal script stay hidden until you finish.</small></div>
        ${!labSubmitted?`
          <div class="grid-2">
            <div class="c">
              <h3>1. Voice Talk-Through (Primary)</h3>
              <div class="sf-meta">Perform the steps hands-free while speaking every action and patient-teaching line aloud. StudyForge listens quietly until you stop.</div>
              <button class="b pri" data-a="lvrec">${labListening?'■ Stop Speaking':'🎤 Start Talk-Through'}</button>
              ${labSpoken?`<div class="notice info sf-note-body" style="margin-top:8px">${esc(labSpoken)}</div>`:''}
              <textarea id="labTypeIn" placeholder="Optional: type or add steps from memory…" style="min-height:76px;margin-top:8px">${esc(labTyped)}</textarea>
            </div>
            <div class="c">
              <h3>2. Optional Visual Observer / Photo</h3>
              <div class="sf-meta">Optional Phase-1 observer: prop your device to snap periodic local checkpoints during practice, or attach a quick photo of your sterile setup / handwritten notes.</div>
              <div class="sf-actions-tight">
                <button class="b sm${labCamOn?' err':''}" data-a="labcam">${labCamOn?'■ Stop Camera Observer':'📷 Start Camera Observer'}</button>
                <label class="b sm">📎 Photo / Paper<input type="file" id="labPaperIn" accept="image/*" capture="environment" style="display:none"></label>
              </div>
              ${labCamOn?`<video id="labCamVid" class="cam-preview" autoplay playsinline muted></video><div id="labFrameCnt" class="m">${labFrames.length} snapshots captured</div>`:''}
              ${labFrames.length&&!labCamOn?`<div class="frame-strip">${labFrames.map(f=>`<img src="data:image/jpeg;base64,${f.data||f}">`).join('')}</div>`:''}
              ${labPaperB64?'<div class="badge ok" style="margin-top:6px">Photo attached ✓</div>':''}
              <details style="margin-top:10px">
                <summary class="m" style="cursor:pointer"><b>Kinetic Movement Feedback (Phase 2)</b></summary>
                <div class="m" style="margin-top:6px;display:flex;flex-direction:column;gap:6px">
                  <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" checked disabled> Sterile boundary awareness (hands above waist)</label>
                  <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" checked disabled> Step sequence timing &amp; pause detection</label>
                  <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" disabled> Live hand-pose overlay (MediaPipe Hands — coming next)</label>
                </div>
              </details>
            </div>
          </div>
          <button class="b pri" style="width:100%;min-height:48px;font-size:16.5px;margin:0" data-a="labsubmit"${labBusy?' disabled':''}>${labBusy?'Preparing Post-Session Debrief…':'Finish & Start Post-Debrief'}</button>
        `:`
          <div class="notice ok sf-pre sf-note-body">${esc(labGradeRes)}</div>
          ${labFrames.length?`<div class="c"><h3>Captured Checkpoints</h3><div class="frame-strip">${labFrames.map(f=>`<div><img src="data:image/jpeg;base64,${f.data||f}"><div class="m" style="font-size:11px;text-align:center">${esc(f.ts||'')}</div></div>`).join('')}</div></div>`:''}
          <div class="grid-2" style="margin-top:12px">
            <div class="c">
              <div class="pillbar"><h3>Post-Blind Self-Audit (Kinetic Steps)</h3>${missedCount?`<button class="b sm pri" data-a="labcards" style="margin:0">+ ${missedCount} Missed → Cards</button>`:''}</div>
              ${L.steps.map((s,i)=>{const st=labAudit[i]||'';return `<div class="audit-row">
                <div class="row-body"><b>${i+1}.</b> ${esc(s)}</div>
                <div class="audit-btns">
                  <button class="audit-btn${st=='ok'?' ok':''}" data-a="labaudit" data-i="${i}" data-v="ok">✓ Done</button>
                  <button class="audit-btn${st=='miss'?' no':''}" data-a="labaudit" data-i="${i}" data-v="miss">✕ Missed</button>
                  <button class="audit-btn${st=='sterile'?' st':''}" data-a="labaudit" data-i="${i}" data-v="sterile">⚠ Sterility</button>
                </div>
              </div>`}).join('')}
            </div>
            <div class="c">
              <h3>Required Verbal Script Rubric</h3>
              ${L.verbal.map((s,i)=>`<div class="row"><b>${i+1}.</b><span class="row-body">${esc(s)}</span></div>`).join('')}
              <h3 style="margin-top:14px">Guided Debrief Q&amp;A</h3>
              <div class="sf-meta">Ask about recovery steps, sterility boundaries, or rationale.</div>
              ${labDebrief.map(m=>`<div class="notice ${m.r=='u'?'info':'ok'} sf-note-body" style="margin:4px 0"><b>${m.r=='u'?'You':'Preceptor'}:</b> ${esc(m.t)}</div>`).join('')}
              <div class="sf-inline-pair" style="margin-top:6px">
                <input id="labDebIn" placeholder="e.g. What if my glove touched the 1-inch border?">
                <button class="b pri sm" data-a="labdeb"${!hasAI()||labDebriefBusy?' disabled':''}>${labDebriefBusy?'…':'Ask'}</button>
              </div>
            </div>
          </div>
          <button class="b pri" data-a="labretry">Practice Blind Again</button>
        `}
      </div>`;
      return;
    }
    v.innerHTML=`<div class="grid-asym">
      <div class="c">
        <div class="pillbar"><h2>Labs</h2><button class="b sm pri" style="margin:0" data-a="labnew">+ Add My Own Technique</button></div>
        ${labs.map((x,i)=>`<div class="row">
          <div class="row-body"><b>${esc(x.title)}</b><div class="m">${esc(x.scenario)}</div></div>
          <button class="b sm pri" style="margin:0;flex-shrink:0" data-a="labstart" data-i="${i}">Blind Practice ▶</button>
        </div>`).join('')}
      </div>
      ${labCreateOpen?`<div class="c"><h3>Create Custom Technique</h3>
        <input id="lcTitle" placeholder="Technique Title (e.g. NG Tube Insertion)">
        <textarea id="lcScen" placeholder="Clinical Scenario…"></textarea>
        <textarea id="lcSteps" placeholder="Ordered Kinetic Steps (one per line)…"></textarea>
        <textarea id="lcVerb" placeholder="Required Verbalizations / Patient Teaching (one per line)…"></textarea>
        <button class="b pri" data-a="lcsave">Save Technique</button>
      </div>`:'<div class="c"><h3>Blind OSCE Practice &amp; Post-Debrief</h3><p class="m">Select any technique to start a hands-free <b>Voice Talk-Through</b> (with optional local camera checkpoint observer). Official steps stay hidden until you finish, then unlock for self-audit, clinical debrief Q&amp;A, and 1-tap flashcard creation from any missed step.</p></div>'}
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
      <button class="b sm${libTab==='notes'?' pri':''}" role="tab" data-a="libtab" data-v="notes">Notes (${S.docs.length})</button>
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
        <div class="c">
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
          <textarea id="impTxt" style="min-height:130px" placeholder="Term [tab or comma] Definition"></textarea>
          <button class="b pri" data-a="impcsv">Import Cards</button>
          ${addMsg?`<div class="m" style="margin-top:8px">${esc(addMsg)}</div>`:''}
        </div>
      </div>`;
      return;
    }

    if(libTab==='notes'){
      v.innerHTML=`<div class="sf-wide-panel">${tabsBar}
        <div class="grid-2">
          <div class="c">
            <h2>Import Note or Save Link</h2>
            <input id="nt" placeholder="Note or document title">
            <input id="nu" placeholder="Optional URL (https://docs.google.com/…)">
            <label class="m"><b>Note Content (optional)</b>
              <textarea id="noteBody" style="min-height:110px" placeholder="Paste lecture notes or markdown to save here or send directly to Reader…"></textarea>
            </label>
            <div class="sf-actions">
              <label class="b sm">Import .txt / .md<input type="file" id="noteFile" accept=".txt,.md" style="display:none"></label>
              <button class="b pri sm" data-a="nadd">Save Note</button>
              <button class="b sm" data-a="notetoreader">Send to Reader</button>
            </div>
          </div>
          <div class="c">
            <h2>Saved Notes (${S.docs.length})</h2>
            <div class="sf-scroll-q">
              ${S.docs.map(d=>`<div class="row">
                <div class="row-body">
                  <b>${esc(d.title)}</b>
                  ${d.body?`<div class="m" style="margin-top:2px">${esc(String(d.body).slice(0,110))}${String(d.body).length>110?'…':''}</div>`:''}
                  ${/^https?:\/\//.test(d.url||'')?`<div class="m"><a href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">Open Link ↗</a></div>`:''}
                </div>
                <div class="sf-actions-tight">
                  ${d.body?`<button class="b sm" data-a="docread" data-id="${d.id}">Read</button>`:''}
                  <button class="b sm" data-a="ndel" data-id="${d.id}">✕</button>
                </div>
              </div>`).join('')||'<div class="m">No notes or links saved yet.</div>'}
            </div>
          </div>
        </div>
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
      <div class="c">
        <div class="pillbar" style="margin-bottom:6px">
          <h3>Card Library</h3>
          <span class="m">${filt.length} of ${S.cards.length}</span>
        </div>
        <div class="sf-scroll-q">
          ${filt.map(c=>`<div class="row">
            <div class="row-body">
              <b>${esc(c.front)}</b>${(c.leech||(c.lapses||0)>=4)?' <span class="badge warn">Leech</span>':''}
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
  // Default Study: Flashcard Review + Collapsible Filter + Interleave + Confidence + Why + Leech + Exam Pacing
  const d=dueCards();
  const focused=focusCardId?S.cards.find(c=>c.id==focusCardId):null;
  if(focused){curCard=focused}
  else{focusCardId=null;if(!curCard||!d.includes(curCard)){curCard=d[0]||null;curConf='';whyNote='';cardEditOpen=false}}
  const isLeech=curCard&&((curCard.lapses||0)>=4||curCard.leech);
  const alerts=upcomingExamAlerts();
  const hasActiveFilter=(fProg!=='All'||fCourse!=='All'||fUnit!=='All'||deck!=='All');
  v.innerHTML=`<div class="sf-narrow">
    ${window.SFBrain?SFBrain.contextBanner('study'):''}
    ${alerts.length&&!focused?alerts.slice(0,2).map(al=>{
      const pace=window.SFBrain&&SFBrain.examPaceFor?SFBrain.examPaceFor(al):null;
      return `<div class="exam-prep-banner"><div class="pillbar">
        <div><b>${esc(tr('examPrep'))}:</b> ${esc(pace?pace.summary:al.ev.title)} <span class="badge info">${esc(al.ev.date)}</span> ${al.matched.length?`<span class="badge warn">${al.due} due / ${al.matched.length} linked</span>`:''}</div>
        ${al.matched.length?`<button class="b sm pri" style="margin:0" data-a="examprep" data-id="${al.ev.id}">${esc(tr('filterStudy'))}</button>`:''}
      </div></div>`;
    }).join(''):''}
    ${focused?`<div class="notice warn"><div class="pillbar"><span><b>${esc(tr('focusedLeech'))}</b> (bypassing active filters &amp; schedule)</span><button class="b sm" style="margin:0" data-a="exitfocus">${esc(tr('exitFocus'))}</button></div></div>`:''}
    <div class="sf-toolbar">
      <div class="sf-actions-tight">
        ${S.cards.length&&!focused?deckSel():''}
        ${!focused?`<button class="b sm${studyFilterOpen||hasActiveFilter?' pri':''}" data-a="togstudyfilt">Filter${hasActiveFilter?' ●':''} ${studyFilterOpen?'▴':'▾'}</button>`:''}
        ${!focused?`<button class="b sm${interleaveMode?' pri':''}" data-a="toginterleave">${tr('interleave')}</button>`:''}
      </div>
      <button class="b sm pri" style="margin:0" data-a="sfinish">Finish</button>
    </div>
    ${!focused&&studyFilterOpen?hierBarHTML():''}
    ${curCard?`<div class="c sf-study-card">
      <div class="pillbar">
        <span class="badge">${esc(curCard.program||'General')} › ${esc(curCard.course||curCard.deck)} › ${esc(curCard.unit||'Unit 1')}</span>
        <div class="sf-actions-tight">
          <span class="badge ok">${focused?'Focused':d.length+' due'}</span>
          <button class="b sm" data-a="cedit">${esc(tr('editCard'))}</button>
        </div>
      </div>
      ${isLeech?`<div class="leech-box"><div class="pillbar"><span><b>Leech (${curCard.lapses||0} lapses):</b> ${esc(tr('leechWarn'))}</span><button class="b sm" style="margin:0" data-a="leechreset" data-id="${curCard.id}">${esc(tr('resetLeech'))}</button></div></div>`:''}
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
          ${curCard.whyNote?`<div class="notice info sf-note-body"><b>Saved Rationale:</b> ${esc(curCard.whyNote)}</div>`:''}
          <label class="m" style="display:block;margin-top:6px"><b>${esc(tr('whyPrompt'))}</b>
            <input id="whyIn" placeholder="1-line rationale / mechanism…" value="${esc(whyNote||curCard.whyNote||'')}">
          </label>
          <div class="r4"><button class="b err" data-a="rate" data-q="0">Again</button><button class="b" data-a="rate" data-q="1">Hard</button><button class="b pri" data-a="rate" data-q="2">Good</button><button class="b" data-a="rate" data-q="3">Easy</button></div>
        </div>
      `}`}
      <div style="margin-top:10px" class="pillbar">
        <button class="b sm" style="margin:0" data-a="togCardOpt">Card Options ${cardOptOpen?'▴':'▾'}</button>
        <span class="m" style="font-size:12px">Keys: Space flip · 1–4 rate</span>
      </div>
      ${cardOptOpen?`<div class="sf-actions-tight" style="margin-top:6px"><button class="b sm" data-a="gr"${!hasAI()?' disabled':''}>Check Answer</button><button class="b sm" data-a="ex"${!hasAI()?' disabled':''}>Explain</button><button class="b sm" data-a="mn"${!hasAI()?' disabled':''}>Mnemonic</button></div>`:''}
      ${cardFb?`<div class="notice info sf-note-body">${esc(cardFb)}</div>`:''}
    </div>`:`<div class="c">${S.cards.length?'All caught up!':'No cards yet. Go to Study → Add & Notes.'}</div>`}
  </div>`;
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
        <div class="m" style="margin-bottom:8px">Record meaningful progress, clinical breakthroughs, or hard lessons deliberately—no points or noise.</div>
        <input id="winTxt" placeholder="e.g. Completed first IV check-off calmly">
        <button class="b pri sm" data-a="winadd">+ Record Entry</button>
        ${S.mind.wins.slice().reverse().map(w=>`<div class="row"><div style="flex:1"><b>${esc(w.txt)}</b> <span class="badge info">${esc(w.d)}</span></div><button class="b sm" data-a="windel" data-id="${w.id}">✕</button></div>`).join('')||'<div class="m" style="margin-top:8px">Nothing recorded yet.</div>'}
      </div>
      <div class="c">
        <div class="pillbar"><h2>Silent Milestones</h2><span class="badge ok">${earned.length} reached</span></div>
        <div class="m" style="margin-bottom:8px">Logged quietly in the background and woven into your recaps.</div>
        ${earned.map(x=>`<div class="row"><div style="flex:1"><b>${esc(x.t)}</b><div class="m">${esc(x.d)}</div></div><span class="badge ok">${esc(S.mind.badges[x.id]||'Reached')}</span></div>`).join('')||'<div class="m">Milestones will appear here quietly as you build consistency.</div>'}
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
    S.finance=Object.assign({cash:0,invested:0,monthlyBudget:1500,spent:0,tx:[],holdings:[],researchNote:'',tab:'budget'},S.finance||{});
    const fin=S.finance;
    fin.holdings=Array.isArray(fin.holdings)?fin.holdings:[];
    fin.tx=Array.isArray(fin.tx)?fin.tx:[];
    const holdingsVal=fin.holdings.reduce((a,h)=>a+(+h.shares||0)*(+h.price||0),0);
    const totalInv=holdingsVal>0?holdingsVal:(+fin.invested||0);
    const netWorth=(+fin.cash||0)+totalInv;
    const budgetLeft=Math.max(0,(+fin.monthlyBudget||0)-(+fin.spent||0));
    const fTab=fin.tab==='invest'?'invest':'budget';
    const rBusy=window.SFResearch&&SFResearch.isBusy();
    v.innerHTML=`<div class="sf-wide-panel">
      <div class="mgrid m4">
        <div class="mbox"><b>$${netWorth.toFixed(0)}</b><span>Net Worth</span></div>
        <div class="mbox"><b>$${(+fin.cash||0).toFixed(0)}</b><span>Cash</span></div>
        <div class="mbox"><b>$${totalInv.toFixed(0)}</b><span>Investments</span></div>
        <div class="mbox"><b>$${budgetLeft.toFixed(0)}</b><span>Budget Left</span></div>
      </div>
      <div class="settings-tabs" role="tablist">
        <button class="b sm${fTab==='budget'?' pri':''}" data-a="fintab" data-v="budget">Budget &amp; Cash</button>
        <button class="b sm${fTab==='invest'?' pri':''}" data-a="fintab" data-v="invest">Investments &amp; Market</button>
      </div>
      ${fTab==='budget'?`<div class="grid-2">
        <div class="c">
          <h2>Budget</h2>
          <div class="grid-2 sf-gap-8">
            <label class="m"><b>Cash Balance</b><input id="finCash" type="number" step="0.01" value="${esc(fin.cash||'')}"></label>
            <label class="m"><b>Monthly Budget</b><input id="finBud" type="number" step="1" value="${esc(fin.monthlyBudget||1500)}"></label>
          </div>
          <label class="m"><b>Spent This Month</b><input id="finSpent" type="number" step="0.01" value="${esc(fin.spent||'')}"></label>
          <div class="prog-bar" style="margin:8px 0"><div class="prog-fill" style="width:${fin.monthlyBudget?Math.min(100,Math.round((+fin.spent||0)/fin.monthlyBudget*100)):0}%"></div></div>
          <button class="b pri sm" data-a="finsave">Save Budget</button>
        </div>
        <div class="c">
          <h2>Statements</h2>
          <label class="b sm">Import CSV<input type="file" id="finCsv" accept=".csv,.txt" style="display:none"></label>
          <div class="sf-scroll-q" style="margin-top:8px">
            ${fin.tx.slice(-15).reverse().map(t=>`<div class="row"><span class="row-body">${esc(t)}</span></div>`).join('')||'<div class="m">No statements imported yet.</div>'}
          </div>
        </div>
      </div>`:`<div class="grid-2">
        <div class="c">
          <h2>Holdings</h2>
          <div class="grid-3 sf-gap-6">
            <input id="hTick" placeholder="Ticker (XEQT)" style="margin:0">
            <input id="hShr" type="number" step="0.01" placeholder="Shares" style="margin:0">
            <input id="hPrc" type="number" step="0.01" placeholder="Price" style="margin:0">
          </div>
          <button class="b pri sm" style="margin-top:8px" data-a="finhadd">+ Add Holding</button>
          <div style="margin-top:10px">
            ${fin.holdings.map((h,i)=>`<div class="row">
              <div class="row-body"><b>${esc(h.ticker)}</b> <span class="m">· ${h.shares} @ $${Number(h.price).toFixed(2)}</span></div>
              <div class="sf-actions-tight"><b>$${(h.shares*h.price).toFixed(2)}</b><button class="b sm" data-a="finhdel" data-i="${i}">✕</button></div>
            </div>`).join('')||'<div class="m">No holdings added yet.</div>'}
          </div>
        </div>
        <div class="c">
          <div class="pillbar">
            <h2>Market Research</h2>
            <button class="b pri sm" style="margin:0" data-a="finresearch"${!hasAI()||rBusy?' disabled':''}>${rBusy?'Searching…':'Deep Search'}</button>
          </div>
          ${fin.researchNote?`<div class="sf-pre" style="margin-top:8px">${esc(fin.researchNote)}</div>`:'<div class="m" style="margin-top:8px">Uses Deep Research Pro with web search for educational market summaries.</div>'}
        </div>
      </div>`}
    </div>`;
    return;
  }
  if(sub=='consistency'){
    const confAll=S.cards.flatMap(c=>c.confHist||[]);
    const hi=confAll.filter(x=>x.conf=='high'), md=confAll.filter(x=>x.conf=='med'), lo=confAll.filter(x=>x.conf=='low');
    const acc=arr=>arr.length?Math.round(arr.filter(x=>x.q>=2).length/arr.length*100)+'%':'—';
    const highWrong=hi.filter(x=>x.q==0).length;
    const overconf=hi.length?Math.round(highWrong/hi.length*100)+'%':'—';
    v.innerHTML=`<div class="grid-2">
      <div class="c"><h2>${tr('consistency')}</h2>
        <div class="mgrid">
          <div class="mbox"><b>${rev7}</b><span>7d Reviews</span></div>
          <div class="mbox"><b>${foc7}m</b><span>7d Focus</span></div>
          <div class="mbox"><b>${B.streak}d</b><span>Read Streak</span></div>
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
