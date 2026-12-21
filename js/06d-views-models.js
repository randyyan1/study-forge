// ==================== DEDICATED 3D MODELS VIEW (ANATOMY FULLSCREEN, ENGINEERING, PHYSICS, CHEMISTRY) ====================
function renderModelsView(v){
  const isBody=(anatModel=='body'), isChem=(anatModel=='chem'), isPhys=(anatModel=='phys'), isEng=(anatModel=='eng'), isCust=anatModel.startsWith('custom:');
  const sysPaths=PATHOLOGIES.filter(p=>p.sys==anatPathSys);
  const activePath=PATHOLOGIES.find(p=>p.id==anatPathId);
  const activeMol=CHEM_MOLS[anatMol]||CHEM_MOLS.H2O;
  const activeAtom=CHEM_ATOMS[anatAtom]||CHEM_ATOMS.Na;
  const activePhys=PHYSICS_SIMS[anatPhysSim]||PHYSICS_SIMS.pendulum;
  const activeEng=(typeof ENG_MODELS!=='undefined'&&(ENG_MODELS[engSubModel]||ENG_MODELS.rocket))||{name:'Orbital Rocket Stage',formula:'Δv = Isp·g₀·ln(m₀/mf)',summary:'',note:''};
  const custMeta=isCust?(S.models3d||[]).find(m=>m.id==anatModel.slice(7)):null;
  const customSubs=Array.isArray(S.modelSubjects)?S.modelSubjects:[];
  const specKey=isCust?anatModel:(anatSelected?anatSelected.name:isEng?`eng:${engSubModel}`:anatModel);
  const savedSpec=(S.modelSpecs&&S.modelSpecs[specKey])||'';

  const clayControls=`<div class="c">
    <div class="pillbar"><h3>Clay Morph &amp; Custom Spec</h3><button class="b sm${anatWire?' pri':''}" style="margin:0" data-a="v3wire">${anatWire?'Solid':'Wireframe'}</button></div>
    <div class="grid-2 sf-gap-8">
      <label class="m">Morph (${(+anatMorph||0).toFixed(2)})<input type="range" id="v3Morph" min="0" max="1" step="0.05" value="${anatMorph}"></label>
      <label class="m">Scale (${(+anatScale||1).toFixed(2)}×)<input type="range" id="v3Scale" min="0.6" max="1.6" step="0.05" value="${anatScale}"></label>
    </div>
    <div class="sf-actions-tight" style="margin-top:6px">
      <label class="m" style="display:flex;align-items:center;gap:6px;margin:0">Tint <input type="color" id="v3Tint" value="${esc(anatTint||'#93c5fd')}" style="width:42px;height:30px;padding:2px;margin:0"></label>
      <button class="b sm" data-a="v3tintreset">Reset Tint</button>
    </div>
    <textarea id="v3SpecTxt" style="min-height:66px;margin-top:8px" placeholder="Custom spec / formula / note for ${esc(specKey)}…">${esc(savedSpec)}</textarea>
    <button class="b pri sm" data-a="v3specsave" data-k="${esc(specKey)}">Save Spec</button>
  </div>`;

  // Physiopathology, Anatomical Layers, and Clay Morph are exclusive to Full Screen for Anatomy
  const fsBodyControls=isBody?`
    <div class="c">
      <div class="pillbar"><h3>Physiopathology</h3>${anatPathId!='none'?'<button class="b sm" data-a="v3path" data-v="none" style="margin:0">Clear</button>':''}</div>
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
    </div>
    <div class="c">
      <div class="pillbar"><h3>Anatomical Layers</h3><span class="m">Speed ${anatSpeed.toFixed(1)}×</span></div>
      <input type="range" id="v3Spd" min="0.2" max="3" step="0.2" value="${anatSpeed}">
      <div class="sf-actions-tight" style="margin-top:6px">
        ${[['skeletal','Skeletal'],['cardio','Cardiovascular'],['resp','Respiratory'],['endo','Endocrine'],['nervous','Nervous'],['visceral','Visceral']].map(([k,l])=>`<label class="badge" style="cursor:pointer"><input type="checkbox" data-layer="${k}"${anatLayerVis[k]!==false?' checked':''}> ${l}</label>`).join('')}
      </div>
      <h3 style="margin-top:12px">Clipping Planes</h3>
      <label class="m">Sagittal (X)<input type="range" data-clip="0" min="-0.8" max="2" step="0.05" value="2"></label>
      <label class="m">Coronal (Z)<input type="range" data-clip="1" min="-0.8" max="2" step="0.05" value="2"></label>
      <label class="m">Transverse (Y)<input type="range" data-clip="2" min="-1.2" max="2" step="0.05" value="2"></label>
    </div>`:'';

  const chemControls=isChem?`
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
          <div style="font-size:14px;margin-top:4px"><b>Polarity:</b> ${esc(activeMol.polarity)}</div>
          <div style="font-size:14px;margin-top:4px">${esc(activeMol.bio)}</div>
        </div>
      `:`
        <label class="m"><b>Select Element</b>
          <select id="atomSel">${Object.entries(CHEM_ATOMS).map(([k,a])=>`<option value="${k}"${anatAtom==k?' selected':''}>${k} — ${esc(a.name)} (Z=${a.z})</option>`).join('')}</select>
        </label>
        <div class="path-card">
          <div class="pillbar"><b>${esc(activeAtom.name)} (${anatAtom})</b><button class="b sm pri" data-a="v3chemcard" style="margin:0">+ Flashcard</button></div>
          <div style="font-size:14px;margin-top:6px"><b>Atomic Number:</b> ${activeAtom.z} · <b>Shells:</b> ${activeAtom.shells.join(', ')}</div>
          <div style="font-size:14px;margin-top:4px">${esc(activeAtom.role)}</div>
        </div>
      `}
    </div>`:'';

  const physControls=isPhys?`
    <div class="c">
      <h3>Physics Simulations</h3>
      <div class="sf-actions-tight" style="margin-bottom:8px">
        ${Object.values(PHYSICS_SIMS).map(ps=>`<button class="b sm${anatPhysSim==ps.id?' pri':''}" data-a="v3phys" data-v="${ps.id}">${esc(ps.short||ps.name.split(' ')[0])}</button>`).join('')}
      </div>
      <div class="path-card">
        <div class="pillbar"><b>${esc(activePhys.name)}</b><span class="badge">${esc(activePhys.formula)}</span></div>
        <div style="font-size:14px;margin-top:6px">${esc(activePhys.summary)}</div>
        <div class="m" style="margin-top:4px">${esc(activePhys.note)}</div>
      </div>
    </div>`:'';

  const engControls=isEng&&typeof ENG_MODELS!=='undefined'?`
    <div class="c">
      <h3>Engineering Models</h3>
      <div class="sf-actions-tight" style="margin-bottom:8px">
        ${Object.values(ENG_MODELS).map(em=>`<button class="b sm${engSubModel==em.id?' pri':''}" data-a="v3eng" data-v="${em.id}">${esc(em.short)}</button>`).join('')}
      </div>
      <div class="path-card">
        <div class="pillbar"><b>${esc(activeEng.name)}</b><span class="badge">${esc(activeEng.formula)}</span></div>
        <div style="font-size:14px;margin-top:6px">${esc(activeEng.summary)}</div>
        <div class="m" style="margin-top:4px">${esc(activeEng.note)}</div>
        ${anatSelected?`<div style="margin-top:8px"><button class="b sm pri" data-a="v3card">+ Flashcard</button></div>`:''}
      </div>
    </div>`:'';

  const extraModels=(window.SFModules&&Array.isArray(SFModules.models))?SFModules.models:[];
  const stagePanel=`<div class="pillbar">
    <h2>${esc(tr('anat'))} · ${isBody?'Anatomy':isChem?'Chemistry':isPhys?'Physics':isEng?'Engineering':esc(custMeta?custMeta.name:'Custom .glb')}</h2>
    <div class="sf-actions-tight">
      ${isBody?`<span id="nihStatusBadge" class="m" style="font-size:11.5px">NIH 3D HRA loading…</span>`:''}
      <button class="b sm" data-a="v3play">${anatPlaying?'⏸':'▶'}</button>
      <button class="b sm" data-a="v3reset">Reset</button>
      <button class="b pri sm" data-a="v3fs">⛶ Full Screen</button>
    </div>
  </div>
  ${anatUnityOpen?`<div class="notice info sf-note-body">
    <b>Unity 3D WebGL Bridge</b>
    <div class="sf-inline-pair" style="margin-top:6px"><input id="anatUnityIn" placeholder="https://…/unity-anatomy/index.html" value="${esc(S.unity.anatUrl)}"><button class="b pri sm" data-a="saveanatunity">Load</button></div>
    ${/^https?:\/\//.test(S.unity.anatUrl)?`<iframe class="unity-frame" src="${esc(S.unity.anatUrl)}" style="margin-top:8px"></iframe>`:''}
  </div>`:''}
  <div class="v3d-wrap"><div id="v3dBox" class="v3d-box"></div></div>
  <div id="anatInfoBox">${anatSelected?`<div class="notice info"><div class="pillbar"><b>${esc(anatSelected.name)}</b><button class="b sm pri" data-a="v3card">+ Flashcard</button></div><div style="font-weight:400;margin-top:4px">${esc(anatSelected.info)}</div></div>`:savedSpec?`<div class="notice info sf-note-body"><b>Spec (${esc(specKey)}):</b> ${esc(savedSpec)}</div>`:`<div class="m">${isBody?'Drag to rotate, pinch/scroll to zoom. Open Full Screen for Anatomical Layers, Physiopathology & Clay Morph.':isEng?'Tap any rocket, vehicle, truss, or turbine assembly to inspect.':isChem?'Tap any atom to inspect.':isPhys?'Tap objects in the live simulation.':'Drag to rotate and zoom your custom .glb model.'}</div>`}</div>`;

  if(anatFs){
    v.innerHTML=`<div class="models-fs">
      <div class="models-fs-top">
        <div class="sf-actions-tight">
          <b>${esc(tr('anat'))}</b>
          ${DEFAULT_MODEL_SUBJECTS.map(ms=>`<button class="b sm${anatModel==ms.model?' pri':''}" data-a="v3subject" data-v="${ms.id}" data-m="${ms.model}">${esc(ms.label)}</button>`).join('')}
          ${(S.models3d||[]).slice(0,4).map(m=>`<button class="b sm${anatModel=='custom:'+m.id?' pri':''}" data-a="v3model" data-v="custom:${esc(m.id)}">${esc(m.name)}</button>`).join('')}
        </div>
        <div class="sf-actions-tight">
          <button class="b sm" data-a="v3play">${anatPlaying?'⏸':'▶'}</button>
          <button class="b sm" data-a="v3reset">Reset</button>
          <button class="b sm${anatSpecOpen?' pri':''}" data-a="v3spec">Clay / Morph</button>
          <button class="b pri sm" data-a="v3fs">Done</button>
        </div>
      </div>
      <div class="models-fs-body">
        <div class="models-fs-stage">
          <div id="v3dBox" class="v3d-box"></div>
        </div>
        <div class="models-fs-drawer">
          <div id="anatInfoBox">${anatSelected?`<div class="notice info"><div class="pillbar"><b>${esc(anatSelected.name)}</b><button class="b sm pri" data-a="v3card">+ Flashcard</button></div><div style="font-weight:400;margin-top:4px">${esc(anatSelected.info)}</div></div>`:''}</div>
          ${isBody?`<div id="simPhase" class="notice warn" style="display:${anatPathId=='dvt'?'block':'none'}"></div>
          <canvas id="ecgCanvas" class="ecg-canvas" style="display:${anatPathId=='arrhythmia'?'block':'none'}"></canvas>`:''}
          ${fsBodyControls}${chemControls}${physControls}${engControls}
          ${(anatSpecOpen||isBody)?clayControls:''}
        </div>
      </div>
    </div>`;
    setTimeout(()=>{const box=$('v3dBox');if(box)mount3D(box)},30);
    return;
  }

  v.innerHTML=`<div class="models-shell">
    <aside class="models-sidebar">
      <div class="pillbar" style="margin-bottom:4px"><b>Subjects</b><button class="b sm" style="margin:0" data-a="v3addsub">${anatAddSubOpen?'−':'+ Subject'}</button></div>
      ${DEFAULT_MODEL_SUBJECTS.concat(extraModels).map(ms=>`<button class="b sm models-nav-btn${anatSubject==ms.id&&!isCust?' pri':''}" data-a="v3subject" data-v="${esc(ms.id)}" data-m="${esc(ms.model)}">${esc(ms.label)}</button>`).join('')}
      ${customSubs.map(cs=>`<div class="sf-inline-pair"><button class="b sm models-nav-btn${anatSubject==cs.id?' pri':''}" data-a="v3subject" data-v="${esc(cs.id)}" data-m="${esc(cs.model||'body')}">${esc(cs.label)}</button><button class="b sm" style="margin:0" data-a="v3subdel" data-id="${esc(cs.id)}">✕</button></div>`).join('')}
      ${anatAddSubOpen?`<div style="margin-top:6px"><input id="v3SubIn" placeholder="Subject name…" style="margin-bottom:4px"><button class="b pri sm" style="width:100%" data-a="v3subadd">Save Subject</button></div>`:''}
      ${(S.models3d||[]).length?`<div class="m" style="margin-top:8px"><b>Saved .glb</b></div>${S.models3d.map(m=>`<button class="b sm models-nav-btn${anatModel=='custom:'+m.id?' pri':''}" data-a="v3model" data-v="custom:${esc(m.id)}">${esc(m.name)}</button>`).join('')}`:''}
      <details style="margin-top:8px">
        <summary class="m" style="cursor:pointer"><b>Online 3D Sources</b></summary>
        <div style="margin-top:6px;display:flex;flex-direction:column;gap:6px">
          ${MODEL_SOURCES.map(src=>`<a class="m" href="${esc(src.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(src.name)} ↗</b><br>${esc(src.note)}</a>`).join('')}
        </div>
      </details>
      <label class="b sm models-nav-btn" style="margin-top:6px;cursor:pointer">+ Load .glb<input type="file" id="v3File" accept=".glb,.gltf" style="display:none"></label>
      ${anatSelected?`<button class="b sm models-nav-btn" data-a="v3card">Transmit → Cards</button>`:''}
      <button class="b sm models-nav-btn" data-a="v3unity">Unity Bridge ${anatUnityOpen?'▴':'▾'}</button>
    </aside>
    <div class="${isBody||isCust?'':'grid-asym'}">
      <div class="c">${stagePanel}</div>
      ${isChem||isPhys||isEng?`<div>${chemControls}${physControls}${engControls}</div>`:''}
    </div>
  </div>`;
  setTimeout(()=>{const box=$('v3dBox');if(box)mount3D(box)},30);
}
