// ==================== DEDICATED 3D MODELS VIEW (ANATOMY FULLSCREEN, ENGINEERING, PHYSICS, CHEMISTRY) ====================
function renderModelsView(v){
  const isBody=(anatModel=='body'), isChem=(anatModel=='chem'), isPhys=(anatModel=='phys'), isEng=(anatModel=='eng'), isCust=anatModel.startsWith('custom:');
  const activeMol=CHEM_MOLS[anatMol]||CHEM_MOLS.H2O;
  const activeAtom=CHEM_ATOMS[anatAtom]||CHEM_ATOMS.Na;
  const activePhys=PHYSICS_SIMS[anatPhysSim]||PHYSICS_SIMS.pendulum;
  const activeEng=(typeof ENG_MODELS!=='undefined'&&(ENG_MODELS[engSubModel]||ENG_MODELS.rocket))||{name:'Orbital Rocket Stage',formula:'Δv = Isp·g₀·ln(m₀/mf)',summary:'',note:''};
  const custMeta=isCust?(S.models3d||[]).find(m=>m.id==anatModel.slice(7)):null;
  const customSubs=Array.isArray(S.modelSubjects)?S.modelSubjects:[];
  const specKey=isCust?anatModel:(anatSelected?anatSelected.name:isEng?`eng:${engSubModel}`:anatModel);
  const savedSpec=(S.modelSpecs&&S.modelSpecs[specKey])||'';

  // reshaping only makes sense for a model you brought in yourself; the built-in ones are measured from real things
  const noteCard=`<div class="c">
    ${isCust?`<div class="pillbar"><h3>Shape and colour</h3><button class="b sm${anatWire?' pri':''}" style="margin:0" data-a="v3wire">${anatWire?'Solid':'Wireframe'}</button></div>
    <div class="grid-2 sf-gap-8">
      <label class="m">Morph<input type="range" id="v3Morph" min="0" max="1" step="0.05" value="${anatMorph}"></label>
      <label class="m">Scale<input type="range" id="v3Scale" min="0.6" max="1.6" step="0.05" value="${anatScale}"></label>
    </div>
    <div class="sf-actions-tight" style="margin-top:6px">
      <label class="m" style="display:flex;align-items:center;gap:6px;margin:0">Tint <input type="color" id="v3Tint" value="${esc(anatTint||'#93c5fd')}" style="width:42px;height:30px;padding:2px;margin:0"></label>
      <button class="b sm" data-a="v3tintreset">Reset tint</button>
    </div>`:''}
    <label class="m" for="v3SpecTxt"><b>My notes on ${esc(isCust?(custMeta?custMeta.name:'this model'):isEng&&!anatSelected?activeEng.name:isBody?'the body':anatSelected?anatSelected.name:isChem?(anatChemMode=='mol'?activeMol.name:activeAtom.name):activePhys.name)}</b></label>
    <textarea id="v3SpecTxt" style="min-height:66px;margin-top:6px" placeholder="Formula, reminder, anything">${esc(savedSpec)}</textarea>
    <button class="b sm" data-a="v3specsave" data-k="${esc(specKey)}">Save note</button>
  </div>`;
  const ctl='<div id="sfrCtl" class="sfr-ctl" hidden></div>';
  const credit=isChem||isPhys||isEng?`<p class="m sfr-credit">${isEng&&(engSubModel==='shuttle'||engSubModel==='apollo')?'3D scan: Smithsonian Institution (CC0).':'Surfaces, sky and lab objects: Poly Haven (CC0).'}${isEng&&engSubModel==='rocket'?' Weights and thrust: <a href="https://www.nasa.gov/wp-content/uploads/static/history/SP-4029/Apollo_18-19_Ground_Ignition_Weights.htm" target="_blank" rel="noopener noreferrer">Apollo 11, NASA SP-4029</a>, rounded.':''}</p>`:'';

  const chemControls=isChem?`
    <div class="c">
      <h3>Chemistry</h3>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">
        <button class="b sm${anatChemMode=='mol'?' pri':''}" data-a="v3chemmode" data-v="mol">Substances</button>
        <button class="b sm${anatChemMode=='atom'?' pri':''}" data-a="v3chemmode" data-v="atom">Elements</button>
      </div>
      ${anatChemMode=='mol'?`
        <label class="m"><b>Substance</b>
          <select id="molSel">${Object.entries(CHEM_MOLS).map(([k,m])=>`<option value="${k}"${anatMol==k?' selected':''}>${esc(m.name)} (${esc(m.formula)})</option>`).join('')}</select>
        </label>
        ${ctl}
        <div class="path-card">
          <div class="pillbar"><b>${esc(activeMol.name)} · ${esc(activeMol.formula)}</b></div>
          <div style="font-size:14px;margin-top:6px"><b>Geometry:</b> ${esc(activeMol.geom)}</div>
          <div style="font-size:14px;margin-top:4px"><b>Polarity:</b> ${esc(activeMol.polarity)}</div>
          <div style="font-size:14px;margin-top:4px">${esc(activeMol.bio)}</div>
        </div>
      `:`
        <label class="m"><b>Element</b>
          <select id="atomSel">${Object.entries(CHEM_ATOMS).map(([k,a])=>`<option value="${k}"${anatAtom==k?' selected':''}>${k} — ${esc(a.name)} (Z=${a.z})</option>`).join('')}</select>
        </label>
        ${ctl}
        <div class="path-card">
          <div class="pillbar"><b>${esc(activeAtom.name)} (${anatAtom})</b></div>
          <div style="font-size:14px;margin-top:6px"><b>Atomic number:</b> ${activeAtom.z} · <b>Shells:</b> ${activeAtom.shells.join(', ')}</div>
          <div style="font-size:14px;margin-top:4px">${esc(activeAtom.role)}</div>
        </div>
      `}
    </div>`:'';

  const physControls=isPhys?`
    <div class="c">
      <h3>Physics</h3>
      <div class="sf-actions-tight" style="margin-bottom:8px">
        ${Object.values(PHYSICS_SIMS).map(ps=>`<button class="b sm${anatPhysSim==ps.id?' pri':''}" data-a="v3phys" data-v="${ps.id}">${esc(ps.short||ps.name.split(' ')[0])}</button>`).join('')}
      </div>
      ${ctl}
      <div class="path-card">
        <div class="pillbar"><b>${esc(activePhys.name)}</b><span class="badge">${esc(activePhys.formula)}</span></div>
        <div style="font-size:14px;margin-top:6px">${esc(activePhys.summary)}</div>
        <div class="m" style="margin-top:4px">${esc(activePhys.note)}</div>
      </div>
    </div>`:'';

  const engControls=isEng&&typeof ENG_MODELS!=='undefined'?`
    <div class="c">
      <h3>Engineering</h3>
      <div class="sf-actions-tight" style="margin-bottom:8px">
        ${Object.values(ENG_MODELS).map(em=>`<button class="b sm${engSubModel==em.id?' pri':''}" data-a="v3eng" data-v="${em.id}">${esc(em.short)}</button>`).join('')}
      </div>
      ${ctl}
      <div class="path-card">
        <div class="pillbar"><b>${esc(activeEng.name)}</b><span class="badge">${esc(activeEng.formula)}</span></div>
        <div style="font-size:14px;margin-top:6px">${esc(activeEng.summary)}</div>
        <div class="m" style="margin-top:4px">${esc(activeEng.note)}</div>
      </div>
    </div>`:'';

  const extraModels=(window.SFModules&&Array.isArray(SFModules.models))?SFModules.models:[];
  const stagePanel=`<div class="pillbar">
    <h2>${esc(tr('anat'))} · ${isBody?'Human body':isChem?'Chemistry':isPhys?'Physics':isEng?'Engineering':esc(custMeta?custMeta.name:'Custom .glb')}</h2>
    <div class="sf-actions-tight">
      ${isBody?'':`<button class="b sm" data-a="v3play" aria-label="${anatPlaying?'Pause':'Play'}">${anatPlaying?'⏸':'▶'}</button>
      <button class="b sm" data-a="v3reset">Reset</button>
      <button class="b pri sm" data-a="v3fs">⛶ Full screen</button>`}
    </div>
  </div>
  ${anatUnityOpen?`<div class="notice info sf-note-body">
    <b>Unity 3D WebGL Bridge</b>
    <div class="sf-inline-pair" style="margin-top:6px"><input id="anatUnityIn" placeholder="https://…/unity-anatomy/index.html" value="${esc(S.unity.anatUrl)}"><button class="b pri sm" data-a="saveanatunity">Load</button></div>
    ${/^https?:\/\//.test(S.unity.anatUrl)?`<iframe class="unity-frame" src="${esc(S.unity.anatUrl)}" style="margin-top:8px"></iframe>`:''}
  </div>`:''}
  ${isBody?'<div id="sfbHost" class="sfb-host inline"></div>':'<div class="v3d-wrap"><div id="v3dBox" class="v3d-box"></div></div>'}
  <div id="anatInfoBox">${anatSelected?`<div class="notice info"><div class="pillbar"><b>${esc(anatSelected.name)}</b><button class="b sm pri" data-a="v3card">+ Flashcard</button></div><div class="sfr-info">${esc(anatSelected.info)}</div></div>`:savedSpec?'':''}</div>`;

  // the body keeps its own live stage, so redrawing the page around it never reloads it
  if(isBody&&anatFs){
    v.innerHTML='<div class="models-fs sfb-fs"><div id="sfbHost" class="sfb-host"></div></div>';
    SFReal.unmount();SFBodyView.mount($('sfbHost'),true);return;
  }
  if(anatFs){
    v.innerHTML=`<div class="models-fs">
      <div class="models-fs-top">
        <div class="sf-actions-tight">
          <b>${esc(tr('anat'))}</b>
          ${DEFAULT_MODEL_SUBJECTS.map(ms=>`<button class="b sm${anatModel==ms.model?' pri':''}" data-a="v3subject" data-v="${ms.id}" data-m="${ms.model}">${esc(ms.label)}</button>`).join('')}
          ${(S.models3d||[]).slice(0,4).map(m=>`<button class="b sm${anatModel=='custom:'+m.id?' pri':''}" data-a="v3model" data-v="custom:${esc(m.id)}">${esc(m.name)}</button>`).join('')}
        </div>
        <div class="sf-actions-tight">
          <button class="b sm" data-a="v3play" aria-label="${anatPlaying?'Pause':'Play'}">${anatPlaying?'⏸':'▶'}</button>
          <button class="b sm" data-a="v3reset">Reset</button>
          <button class="b sm${anatSpecOpen?' pri':''}" data-a="v3spec">Notes</button>
          <button class="b pri sm" data-a="v3fs">Done</button>
        </div>
      </div>
      <div class="models-fs-body">
        <div class="models-fs-stage">
          <div id="v3dBox" class="v3d-box"></div>
        </div>
        <div class="models-fs-drawer">
          <div id="anatInfoBox">${anatSelected?`<div class="notice info"><div class="pillbar"><b>${esc(anatSelected.name)}</b><button class="b sm pri" data-a="v3card">+ Flashcard</button></div><div class="sfr-info">${esc(anatSelected.info)}</div></div>`:''}</div>
          ${chemControls}${physControls}${engControls}
          ${anatSpecOpen||isCust?noteCard:''}${credit}
        </div>
      </div>
    </div>`;
    mount3D($('v3dBox'));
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
      <button class="b sm models-nav-btn" data-a="v3unity">Unity Bridge ${anatUnityOpen?'▴':'▾'}</button>
    </aside>
    <div class="${isBody||isCust?'':'grid-asym'}">
      <div class="c">${stagePanel}</div>
      ${isChem||isPhys||isEng?`<div>${chemControls}${physControls}${engControls}${noteCard}${credit}</div>`:isCust?noteCard:''}
    </div>
  </div>`;
  if(isBody){SFReal.unmount();SFBodyView.mount($('sfbHost'),false);return}
  mount3D($('v3dBox'));
}
