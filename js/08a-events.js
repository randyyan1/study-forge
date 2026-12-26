// ==================== GLOBAL EVENT DELEGATION (ACTION MAP) ====================
// ==================== THE ONE IMPORT PATH ====================
function parseCardRows(text,ext){
  const lines=String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/);
  const data=lines.filter(l=>l.trim()&&!/^#(separator|html|tags|columns|deck|notetype|guid)/i.test(l));
  const tabbed=data.length>0&&data.filter(l=>l.includes('\t')).length/data.length>=0.8;
  if(ext!=='csv'&&ext!=='tsv'&&!tabbed)return null;
  const sep=tabbed?'\t':',';
  const rows=[];let row=[],cell='',q=false;
  const src=data.join('\n');
  for(let i=0;i<=src.length;i++){
    const c=src[i];
    if(q&&c!==undefined){
      if(c==='"'&&src[i+1]==='"'){cell+='"';i++}else if(c==='"')q=false;else cell+=c;
    }else if(c==='"'&&!cell)q=true;
    else if(c===sep){row.push(cell);cell=''}
    else if(c==='\n'||c===undefined){row.push(cell);rows.push(row);row=[];cell=''}
    else cell+=c;
  }
  return rows.filter(r=>r.length>=2&&r[0].trim()&&r[1].trim()).map((r,i)=>({front:r[0].trim(),back:r[1].trim(),i}))
    .filter(r=>!(r.i===0&&/^(front|question)$/i.test(r.front)));
}
let importBusy=false;
async function runImport(files,pasted){
  if(importBusy)return;
  importBusy=true;
  const field=id=>$(id)?val(id).trim():'';
  const title=field('impNoteTitle');
  const folder=typeof importFolderChoice==='function'?importFolderChoice():{program:prefillProg,year:prefillYear,course:prefillCourse,unit:prefillUnit};
  const meta={title,program:field('impProg')||folder.program||'',year:field('impYear')||folder.year||'',course:field('impCrs')||folder.course||'',unit:field('impUnit')||folder.unit||''};
  const pr=meta.program||'General',yr=meta.year||'Year 1',cr=meta.course||'Imported',un=meta.unit||'Unit 1';
  let cards=0;const notes=[],errors=[];
  const addRows=rows=>rows.forEach(r=>{
    addCard(r.front,r.back,cr);
    Object.assign(S.cards[S.cards.length-1],{program:pr,year:yr,course:cr,unit:un});cards++;
  });
  rMsg='Importing…';render();
  const images=files.filter(f=>window.SFPicNotes&&SFPicNotes.isImageFile(f));
  if(images.length){
    try{
      const res=await SFPicNotes.importPicturesToNote(images,meta,{onStatus:m=>{rMsg=m;render(true)}});
      if(res&&res.doc)notes.push(res.doc);
    }catch(x){errors.push('Pictures: '+(x.message||x))}
  }
  const queue=files.filter(f=>!images.includes(f));
  if(pasted)queue.push(new File([pasted],(title||'Pasted note')+'.txt',{type:'text/plain'}));
  for(const file of queue){
    try{
      const ext=(file.name.match(/\.([a-z0-9]+)$/i)||[,''])[1].toLowerCase();
      if(ext==='apkg'||ext==='colpkg')throw new Error('In Anki, export as “Notes in Plain Text (.txt)” and import that.');
      const rows=['csv','tsv','txt'].includes(ext)?parseCardRows(await file.text(),ext):null;
      if(rows){
        if(!rows.length)throw new Error('No rows with both a front and a back.');
        addRows(rows);
      }else{
        const doc=window.SFLink?await SFLink.importFileToReader(file,meta):null;
        if(!doc)throw new Error('Could not read this file.');
        if(title&&files.length<2){doc.title=title}
        notes.push(doc);
      }
    }catch(x){errors.push(file.name+': '+(x.message||x))}
  }
  if(notes.length){noteActiveId=notes[notes.length-1].id;ntcNoteId='lib:'+noteActiveId}
  save();
  if(cards)emitCardChange({source:'import',count:cards,deck:cr});
  const done=[];
  if(notes.length)done.push(`${notes.length} note${notes.length===1?'':'s'}`);
  if(cards)done.push(`${cards} card${cards===1?'':'s'}`);
  rMsg=[done.length?'Imported '+done.join(' and ')+'.':'Nothing imported.',...errors].join(' ');
  if(done.length&&!errors.length&&pasted&&$('impTxt'))$('impTxt').value='';
  importBusy=false;render();
  if(notes.length)toast('Imported '+notes.length+' note'+(notes.length===1?'':'s'),{g:'study',s:'notes',openId:notes[notes.length-1].id});
  else if(cards)toast('Imported '+cards+' card'+(cards===1?'':'s'),{g:'study',s:'library'});
}

$('menuToggle').addEventListener('click',()=>{drawerOpen=!drawerOpen;renderDrawer()});
$('drawerBg').addEventListener('click',()=>{drawerOpen=false;renderDrawer()});

async function generateReadingPractice({sourceTitle,course,unit,excerpt,mode,busyKey}){
  if(bookGenBusyId)return;
  bookGenBusyId=busyKey;render();
  const cleanCourse=(course||sourceTitle||'Reading').trim();
  const cleanUnit=(unit||'Chapter Notes').trim();
  const sample=String(excerpt||'').trim().slice(0,3200);
  try{
    if(mode==='cards'){
      if(window.SFNoteEngine&&SFNoteEngine.generateCardsFromNote){
        const res=await SFNoteEngine.generateCardsFromNote({
          text:sample||sourceTitle,program:'General',year:'Year 1',course:cleanCourse,unit:cleanUnit,maxCards:12
        });
        save();if(window.SFBus)SFBus.emit('cards:changed',{source:sourceTitle,count:res.created.length});
        toast(`Generated ${res.created.length} card(s) in ${cleanCourse}`,{g:'study',s:'library'});
      }else if(hasAI()){
        const r=await askGemini(`Create 4 concise, high-yield active-recall flashcards from this reading source.\nSource: "${sourceTitle}" (${cleanUnit})\nExcerpt/Notes:\n${sample||sourceTitle}\nReturn ONLY JSON array: [{"front":"","back":""}]`,{json:true,bg:false,maxOut:700});
        const items=Array.isArray(r.data)?r.data.filter(x=>x&&x.front&&x.back):[];
        if(items.length){
          items.forEach(c=>{
            addCard(String(c.front).trim(),String(c.back).trim(),cleanCourse);
            const nc=S.cards[S.cards.length-1];nc.program='General';nc.course=cleanCourse;nc.unit=cleanUnit;
          });
          save();if(window.SFBus)SFBus.emit('cards:changed',{source:sourceTitle,count:items.length});
          toast(`Added ${items.length} card(s) to Study → ${cleanCourse}`);
        }else throw new Error('EMPTY');
      }
    }else{
      let lab=null;
      if(hasAI()){
        const r=await askGemini(`Build ONE realistic nursing OSCE blind-practice lab case inspired by this reading.\nSource: "${sourceTitle}" (${cleanUnit})\nExcerpt/Notes:\n${sample||sourceTitle}\nReturn ONLY JSON object: {"title":"","scenario":"","steps":["","","",""],"verbal":["","",""]}`,{json:true,bg:false,maxOut:650});
        const d=r.data;
        if(d&&d.title&&Array.isArray(d.steps)&&d.steps.length){
          lab={id:rid(),title:String(d.title).trim(),scenario:String(d.scenario||'Apply key concepts safely.').trim(),steps:d.steps.map(x=>String(x).trim()).filter(Boolean).slice(0,8),verbal:(Array.isArray(d.verbal)?d.verbal:[]).map(x=>String(x).trim()).filter(Boolean).slice(0,6)};
        }
      }
      if(!lab){
        lab={
          id:rid(),
          title:`${sourceTitle.slice(0,36)} (${cleanUnit})`,
          scenario:`Apply the key clinical concepts from "${sourceTitle}" (${cleanUnit}) during a bedside assessment and patient-teaching check-off.`,
          steps:[
            'Verify patient identity, allergies, and safety environment',
            `Perform focused assessment linked to ${sourceTitle}`,
            'Identify priority clinical findings and red flags',
            'Implement appropriate nursing intervention or escalation',
            'Document findings and evaluate patient response'
          ],
          verbal:[
            'Introduce self and explain purpose in plain language',
            'Summarize one key takeaway from this chapter for the patient',
            'Confirm patient understanding (teach-back)'
          ]
        };
      }
      S.labs.push(lab);
      save();if(window.SFBus)SFBus.emit('lab:added',{title:lab.title});
      toast(`Created OSCE Lab: ${lab.title}`);
    }
  }catch(x){
    toast('Generation failed: '+(x.message||x));
  }
  bookGenBusyId='';render();
}

const emitCardChange=(meta)=>{if(window.SFBus)SFBus.emit('cards:changed',meta||{})};
const emitJournal=(meta)=>{if(window.SFBus)SFBus.emit('journal:saved',meta||{d:logicalDay()})};

// Phone and browser Back follow the in-app history
if(window.addEventListener)window.addEventListener('popstate',ev=>{
  const st=ev.state;if(!st||!st.sf)return;
  routeHist.length=Math.min(routeHist.length,st.n);
  settingsTab=st.settingsTab||'app';
  setRoute(st.sec,st.sub,true);
});

const ACTIONS={
  loadsamplepack:()=>{const has=(S.cards||[]).some(c=>c.samplePack==='starter-2026');if(has)return toast('Sample study set is already loaded');const qs=[['What is active recall?','Retrieving information from memory without looking at the answer.'],['What does spaced repetition do?','Schedules reviews over increasing intervals based on recall.'],['What is a control group?','A comparison group that does not receive the experimental treatment.'],['What is the first step in a clinical handoff?','Identify the patient using approved identifiers.']];qs.forEach(([front,back],i)=>S.cards.push({id:'sample_'+Date.now().toString(36)+'_'+i,front,back,deck:'Sample Study Set',program:'Sample',year:'Year 1',course:'Sample Learning',unit:i<2?'Study Skills':'Research & Care',due:0,ease:2.5,int:0,reps:0,lapses:0,created:Date.now(),samplePack:'starter-2026'}));S.lib=S.lib||[];S.lib.push({id:'sample_note_'+Date.now().toString(36),title:'Sample Note · Study and Research Basics',program:'Sample',year:'Year 1',course:'Sample Learning',unit:'Study Skills',body:'Active recall strengthens retrieval by asking you to produce an answer from memory. Spaced repetition schedules later reviews based on how well you recall material.\n\nIn a controlled study, a control group provides a comparison for the group receiving an intervention. In a clinical handoff, use the approved patient identifiers and communicate the current situation, relevant background, assessment, and next steps.',created:Date.now(),samplePack:'starter-2026'});save();if(typeof emitCardChange==='function')emitCardChange({source:'sample-pack',count:qs.length,deck:'Sample Study Set'});toast('Sample cards and note added. Test the cards in Study → Review.');render()},
  // Navigation, language & tabs
  setlang:t=>{S.uiLang=t.dataset.v;save();render()},
  closedrawer:()=>{drawerOpen=false;renderDrawer()},
  navgrp:t=>{openNavGrp=openNavGrp==t.dataset.g?'':t.dataset.g;renderDrawer()},
  navgo:t=>setRoute(t.dataset.g,t.dataset.s),
  navback:()=>{
    if(!routeHist.length)return;
    if(history.state&&history.state.sf&&history.state.n){history.back();return}
    const prev=routeHist.pop();
    if(prev.sec==='settings'&&prev.settingsTab)settingsTab=prev.settingsTab;
    setRoute(prev.sec,prev.sub,true);
  },
  settab:t=>{
    const nv=t.dataset.v;
    if(nv&&nv!==settingsTab)pushRouteHist();
    const changed=nv!==settingsTab;
    settingsTab=nv;
    if(changed&&history.pushState)history.pushState({sf:1,sec,sub,settingsTab,n:routeHist.length},'');
    renderDrawer();render();
  },
  setdevtab:t=>{
    devSubTab=t.dataset.v||'stats';
    render();
  },
  driveconnect:async()=>{
    if($('hDriveCid'))localStorage.setItem('sf-drive-cid',val('hDriveCid').trim());
    if($('hUrl'))localStorage.setItem('sf-surl',val('hUrl').trim());
    if(!window.SFCloud)return toast('Drive module missing');
    try{await SFCloud.connectDrive()}catch(e){toast(e.message||'Drive sign-in failed')}
  },
  togstudyfilt:()=>{studyFilterOpen=!studyFilterOpen;render()},
  impcardmode:t=>{impCardMode=t.dataset.v||'quick';addMsg='';render()},
  togimpdest:()=>{impDestOpen=!impDestOpen;render()},
  togimpother:()=>{impOtherOpen=!impOtherOpen;render()},
  togimprecent:()=>{impRecentOpen=!impRecentOpen;render()},
  rshelfmenu:t=>{window._shelfMenuId=window._shelfMenuId===t.dataset.id?'':t.dataset.id;render()},
  rshelfclass:t=>{
    const d=(S.lib||[]).find(x=>x.id===t.dataset.id);if(!d)return;
    d.program=val('shProg'+d.id).trim();
    d.year=val('shYear'+d.id).trim();
    d.course=val('shCrs'+d.id).trim();
    d.unit=val('shUnit'+d.id).trim();
    save();toast('Classified “'+d.title+'”',{g:'read',s:'reader'});render();
  },
  nntog:()=>{if(window.SFNeuralNet){SFNeuralNet.setEnabled(!SFNeuralNet.isEnabled());toast(SFNeuralNet.isEnabled()?'Neural Network active':'Neural Network paused');render()}},
  nntrain:()=>{if(window.SFNeuralNet){const s=SFNeuralNet.getSummary();const order=['study','notes','problems','test','read','journal','mind','plan'];const target=order[s.steps%order.length];SFNeuralNet.trainStep(target,0.85,undefined,{source:'manual'});toast('Neural step updated');render()}},
  nnconsolidate:async()=>{
    if(!window.SFNeuralNet||!SFNeuralNet.consolidateNow)return;
    const r=await SFNeuralNet.consolidateNow({async:true,seedIfEmpty:true});
    toast(r&&r.promoted?`Consolidated v${r.nextModelVer} (gap ${r.telemetry.forgettingGap})`:(r&&r.reason==='empty_queue'?'Queue empty':'Shadow gate rolled back candidate'));
    render();
  },
  nnautotog:()=>{if(window.SFNeuralNet){const cur=SFNeuralNet.ensureNet().hyper.autoUpgrade!==false;SFNeuralNet.updateHyper({autoUpgrade:!cur});toast(!cur?'Auto-Upgrade enabled':'Auto-Upgrade manual');render()}},
  nnupgrade:()=>{if(window.SFNeuralNet&&SFNeuralNet.runBoundedSelfUpgrade){const r=SFNeuralNet.runBoundedSelfUpgrade();toast(r.changes&&r.changes.length?'Upgraded: '+r.changes.join(', '):'Already optimal within limits');render()}},
  nnrollback:()=>{if(window.SFNeuralNet&&SFNeuralNet.rollbackUpgrade){toast(SFNeuralNet.rollbackUpgrade()?'Rolled back last upgrade':'No snapshot to rollback');render()}},
  nnepoch:()=>{if(window.SFNeuralNet&&SFNeuralNet.trainEpoch){const r=SFNeuralNet.trainEpoch(25);toast(`Trained ${r.steps}-step epoch (v${r.modelVer}, loss ${r.lossEma})`);render()}},
  nntrainsec:t=>{if(window.SFNeuralNet&&t.dataset.sec){SFNeuralNet.trainStep(t.dataset.sec,1.0,undefined,{source:'studio'});toast(`Reinforced ${SFNeuralNet.SECTION_LABELS[t.dataset.sec]||t.dataset.sec}`);render()}},
  nnsavecfg:()=>{
    if(!window.SFNeuralNet||!SFNeuralNet.updateHyper)return;
    const sectionGains={};
    document.querySelectorAll('[data-nngain]').forEach(el=>{sectionGains[el.dataset.nngain]=+el.value||1});
    SFNeuralNet.updateHyper({
      lr:+val('nnLr')||0.01,
      l2:+val('nnL2')||0.0004,
      momentum:+val('nnMom')||0.9,
      ewcLambda:$('nnEwc')?+$('nnEwc').value:0.35,
      maxGradNorm:$('nnClip')?+$('nnClip').value:1.0,
      replayRatio:$('nnReplay')?+$('nnReplay').value:0.5,
      maxForgettingGap:$('nnForget')?+$('nnForget').value:0.08,
      genCoupling:+$('nnCouple').value,
      autoTrain:$('nnAuto')?!!$('nnAuto').checked:true,
      sectionGains,
      persona:{
        visualVsVerbal:$('nnPVis')?+$('nnPVis').value:0,
        deepVsSprint:$('nnPDeep')?+$('nnPDeep').value:0,
        activeVsReflective:$('nnPAct')?+$('nnPAct').value:0,
        challengeAppetite:$('nnPChal')?+$('nnPChal').value:0
      }
    });
    toast('Training config saved');render();
  },
  gmsave:()=>{
    if(!window.SFNoteEngine||!SFNoteEngine.updateMatrixConfig)return;
    const angleWeights={};
    ['if_cond','if_not','before_if','after_if','visual_cloze','connection'].forEach(ch=>{
      const el=$('gm_'+ch);if(el)angleWeights[ch]=+el.value||1.0;
    });
    SFNoteEngine.updateMatrixConfig({
      angleWeights,
      clozeRatio:(+val('gmCloze')||25)/100,
      avgFrontWords:+val('gmFrontW')||11,
      avgBackWords:+val('gmBackW')||14,
      preferredAlign:val('gmAlign')==='left'?'left':'center'
    });
    if(window.SFBus&&SFBus.emitLight)SFBus.emitLight('genmatrix:updated',{source:'training'});
    toast('Generation Matrix updated');render();
  },
  gmreset:()=>{if(window.SFNoteEngine&&SFNoteEngine.resetMatrix){SFNoteEngine.resetMatrix();toast('Generation Matrix reset');render()}},
  nnreset:()=>{toast('Neural network is permanent and never resets')},
  togaddtags:()=>{addTagsOpen=!addTagsOpen;render()},
  togaddai:()=>{addAiOpen=!addAiOpen;render()},
  libtab:t=>{libTab=t.dataset.v||'cards';addMsg='';render()},
  libaddopen:()=>{prefillProg=fProg!=='All'?fProg:'';prefillYear=fYear!=='All'?fYear:'';prefillCourse=fCourse!=='All'?fCourse:'';prefillUnit=fUnit!=='All'?fUnit:'';addMsg='';impOtherOpen=true;impCardMode='quick';settingsTab='import';setRoute('settings','');setTimeout(()=>{const el=$('f');if(el)el.focus()},20)},
  libimport:()=>{addMsg='';settingsTab='import';setRoute('settings','')},
  tognewunit:()=>{newUnitOpen=!newUnitOpen;render()},
  tognotecards:()=>{noteToCardsOpen=!noteToCardsOpen;render()},
  tognewcard:()=>{newCardOpen=!newCardOpen;if(newCardOpen)noteToCardsOpen=true;render()},
  createunit:t=>{
    const pr=(val('nuProg')||'General').trim()||'General';
    const yr=(val('nuYear')||'Year 1').trim()||'Year 1';
    const cr=(val('nuCrs')||'General').trim()||'General';
    const un=(val('nuUnit')||'').trim();
    if(!un){toast('Enter a Unit / Module name');return}
    S.studyUnits=Array.isArray(S.studyUnits)?S.studyUnits:[];
    const exists=S.studyUnits.find(u=>u.program===pr&&u.year===yr&&u.course===cr&&u.unit===un);
    if(!exists){
      S.studyUnits.push({id:rid(),program:pr,year:yr,course:cr,unit:un});
      save();
    }
    if(t.dataset.ctx==='settings'){
      prefillProg=pr;prefillYear=yr;prefillCourse=cr;prefillUnit=un;
      toast(`Created ${pr} › ${yr} › ${cr} › ${un}`);
      render();
      return;
    }
    fProg=pr;fYear=yr;fCourse=cr;fUnit='All';
    prefillProg=pr;prefillYear=yr;prefillCourse=cr;prefillUnit=un;
    const dk=makeDeckKey(pr,yr,cr,un);
    if(!selectedDeckKeys.includes(dk))selectedDeckKeys.push(dk);
    revScopeChosen=true;revPracticeAll=false;newUnitOpen=false;interleaveMode=false;
    toast(`Created ${pr} › ${yr} › ${cr} › ${un}`);
    render();
  },
  hierrename:t=>{
    const lvl=t.dataset.lvl,P=t.dataset.p||'',Y=t.dataset.y||'',C=t.dataset.c||'',U=t.dataset.u||'';
    const nv=val(t.dataset.in).trim();if(!nv)return;
    const ap=(o,isCard)=>{
      const op=o.program||'General',oy=o.year||'Year 1',oc=(isCard?(o.course||o.deck):o.course)||'General',ou=o.unit||'Unit 1';
      if(lvl==='program'&&op===P)o.program=nv;
      else if(lvl==='year'&&op===P&&oy===Y)o.year=nv;
      else if(lvl==='course'&&op===P&&oy===Y&&oc===C){o.course=nv;if(isCard&&o.deck===C)o.deck=nv}
      else if(lvl==='unit'&&op===P&&oy===Y&&oc===C&&ou===U)o.unit=nv;
    };
    (S.cards||[]).forEach(c=>ap(c,true));
    (S.studyUnits||[]).forEach(u=>ap(u,false));
    (S.lib||[]).forEach(d=>{if(d.program||d.course||d.unit)ap(d,false)});
    selectedDeckKeys=[];save();toast('Renamed');render();
  },
  hierdelunit:t=>{
    const P=t.dataset.p,Y=t.dataset.y,C=t.dataset.c,U=t.dataset.u;
    const k=makeDeckKey(P,Y,C,U);
    const n=(S.cards||[]).filter(c=>cardDeckKey(c)===k).length;
    if(n&&!confirm(`Delete ${U} and its ${n} cards?`))return;
    S.cards=(S.cards||[]).filter(c=>cardDeckKey(c)!==k);
    S.studyUnits=(S.studyUnits||[]).filter(u=>makeDeckKey(u.program,u.year,u.course,u.unit)!==k);
    (S.lib||[]).forEach(d=>{if((d.program||d.course||d.unit)&&makeDeckKey(d.program,d.year,d.course,d.unit)===k)d.unit=''});
    selectedDeckKeys=selectedDeckKeys.filter(x=>x!==k);
    save();emitCardChange({source:'delunit'});render();
  },
  delunit:t=>{
    const id=t.dataset.id;
    S.studyUnits=(S.studyUnits||[]).filter(u=>u.id!==id);
    save();toast('Removed empty unit');render();
  },
  libprefillcard:t=>{
    prefillProg=t.dataset.prog||'General';
    prefillYear=t.dataset.year||'Year 1';
    prefillCourse=t.dataset.crs||'General';
    prefillUnit=t.dataset.unit||'Unit 1';
    addMsg='';impOtherOpen=true;impCardMode='quick';settingsTab='import';setRoute('settings','');
    setTimeout(()=>{const el=$('f');if(el)el.focus()},20);
  },
  libstudyunit:t=>{
    fProg=t.dataset.prog||'All';
    fYear=t.dataset.year||'All';
    fCourse=t.dataset.crs||'All';
    fUnit='All';
    selectedDeckKeys=[makeDeckKey(t.dataset.prog,t.dataset.year,t.dataset.crs,t.dataset.unit)];
    deck='All';interleaveMode=false;revScopeChosen=true;revPracticeAll=false;
    reviewActive=false;reviewFs=false;focusCardId=null;curCard=null;cardShown=false;
    setRoute('study','review');
  },
  libopenote:async t=>{
    const doc=(S.lib||[]).find(x=>x.id==t.dataset.id);if(!doc)return;
    doc.opened=true;doc.openedAt=Date.now();save();
    noteActiveId=doc.id;
    setRoute('study','notes');
    openGoalGate('Notes',doc.title,async(goal,min)=>{
      cd=doc;
      const getPgs=(window.SFStorage&&SFStorage.tgetPages)?SFStorage.tgetPages:tget;
      rtx=(await getPgs(doc.id))||[];pdfDocObj=null;
      if(doc.hasImgs&&!noteImgsCache[doc.id]){const im=await tget(doc.id+'_imgs');if(Array.isArray(im))noteImgsCache[doc.id]=im;}
      readerFs=false;readerChrome=true;rsOpen=false;rHlOpen=false;rBmOpen=false;rToolsOpen=false;rQuickMode='';rLastDocKey='';
      if(doc.isPdf){const raw=await tget(doc.id+'_raw');if(raw&&typeof loadPdfJs==='function'){try{await loadPdfJs();pdfDocObj=await pdfjsLib.getDocument({data:new Uint8Array(raw)}).promise}catch(_){S.rd.pdfMode='reflow';pdfDocObj=null}}}
      pageActiveMs=0;if(typeof resumeReaderClock==='function')resumeReaderClock();else pageStartTs=Date.now();
      noteReaderActive=true;
      activeSession={kind:'Notes',title:doc.title,goal,targetMin:min,t0:Date.now(),sample:(rtx[doc.pos||0]||'').slice(0,400)};
      render();
    });
  },
  ntcgen:async()=>{
    if(genBusy)return;
    if($('cardRules')){S.cardRules=val('cardRules').trim();save()}
    let sample='';
    const selVal=val('ntcNoteSel')||ntcNoteId||'';
    if(!sample&&selVal){
      if(selVal.startsWith('lib:')){
        const d=(S.lib||[]).find(x=>x.id===selVal.slice(4));
        if(d){const pgs=(await ((window.SFStorage&&SFStorage.tgetPages)||tget)(d.id))||[];sample=pgs.join('\n\n')}
      }else if(selVal.startsWith('doc:')){
        const d=(S.docs||[]).find(x=>x.id===selVal.slice(4));
        if(d&&d.body)sample=String(d.body);
      }
    }
    if(!sample){addMsg='Choose a note first. Import one above if the list is empty.';render();return}
    const folder=typeof importFolderChoice==='function'?importFolderChoice():{program:prefillProg,year:prefillYear,course:prefillCourse,unit:prefillUnit};
    const pr=(val('impProg')||val('progIn')||folder.program||'General').trim()||'General';
    const yr=(val('impYear')||val('yearIn')||folder.year||'Year 1').trim()||'Year 1';
    const cr=(val('impCrs')||val('crsIn')||folder.course||'General').trim()||'General';
    const un=(val('impUnit')||val('unitIn')||folder.unit||'Unit 1').trim()||'Unit 1';
    prefillProg=pr;prefillYear=yr;prefillCourse=cr;prefillUnit=un;
    genBusy=true;addMsg='Writing cards…';render();
    try{
      let madeCount=0, detail='';
      if(window.SFNoteEngine&&SFNoteEngine.generateCardsFromNote){
        const res=await SFNoteEngine.generateCardsFromNote({
          text:sample,program:pr,year:yr,course:cr,unit:un,maxCards:24
        });
        madeCount=res.created.length;
        detail=(res.usedAI?'':' Copied from explicit pairs only (no AI connected).')+(res.truncated?' The note was long, so only the first part was used.':'')+(res.skippedDupes?` ${res.skippedDupes} duplicate(s) skipped.`:'');
      }
      save();emitCardChange({source:'note_to_cards',count:madeCount,deck:cr});
      if(window.SFBrain&&SFBrain.preloadDeckOptions)SFBrain.preloadDeckOptions(cr);
      addMsg=`Created ${madeCount} card${madeCount===1?'':'s'} in ${pr} › ${yr} › ${cr} › ${un}.${detail}`;
      toast(`Created ${madeCount} cards`,{g:'study',s:'library'});
    }catch(x){
      addMsg='Generation failed: '+(x.message||x);
    }
    genBusy=false;render();
  },

  // PIN Lock
  setpin:async()=>{const p=val('newPin').trim();if(!/^\d{4}$/.test(p))return;if(window.SFSecurity&&SFSecurity.setPin){await SFSecurity.setPin(p);toast('PIN updated (PBKDF2-SHA256 210k)')}else{S.sec.pinHash=await sha256(p);save()}render()},
  clrpin:()=>{S.sec.pinHash='';S.sec.pinSalt='';S.sec.pinAlg='';save();render()},
  locknow:()=>{if(window.SFSecurity&&SFSecurity.lockVault)SFSecurity.lockVault();locked=true;pinErr='';render()},
  pinunlock:async()=>{const p=val('pinIn').trim();if(window.SFSecurity&&SFSecurity.verifyPin){const res=await SFSecurity.verifyPin(p);if(res.ok){locked=false;pinErr='';render()}else{pinErr=res.lockedOut?`Too many attempts. Locked for ${res.waitSec}s.`:'Incorrect PIN.';render()}return}if(await sha256(p)==S.sec.pinHash){locked=false;pinErr='';render()}else{pinErr='Incorrect PIN.';render()}},

  // Goal & Reflection Modals
  gstart:()=>{if(!pendingGoal)return;const g=val('gGoal').trim(),m=+val('gMin')||20,fn=pendingGoal.onStart;pendingGoal=null;renderModal();fn(g,m)},
  gskip:()=>{if(!pendingGoal)return;const fn=pendingGoal.onStart;pendingGoal=null;renderModal();fn('',20)},
  rsave:()=>{
    if(!pendingReflect)return;
    const txt=val('rTxt').trim(),r=pendingReflect;
    S.sessions.push({d:logicalDay(),kind:r.kind,title:r.title,min:r.mins});
    if(txt){S.mind.journal.push({id:rid(),d:logicalDay(),tag:`${r.kind} · ${r.title} (${r.mins}m)`,txt});emitJournal({d:logicalDay()})}
    save();pendingReflect=null;renderModal();render();
  },
  rskip:()=>{pendingReflect=null;renderModal()},

  // Journal
  jspark:()=>{jSparkOpen=!jSparkOpen;if(jSparkOpen&&!jSpark&&window.SFJournal)jSpark=SFJournal.journalSparkPrompt?SFJournal.journalSparkPrompt():'';render()},
  jtab:t=>{
    const mode=t.dataset.v||'paper';
    window._jTab=mode;
    if(mode==='chat'){chat=restoreChat();render();setTimeout(()=>{const i=$('chatIn');if(i)i.focus()},0)}
    else{chat=null;render()}
  },
  jsave:()=>{
    const x=val('jt').trim();if(!x)return;
    const day=logicalDay();
    const en={id:rid(),d:day,txt:x,summary:(window.SFJournal&&SFJournal.journalLocalSummary)?SFJournal.journalLocalSummary(x):x.replace(/\s+/g,' ').slice(0,160)};S.mind.journal.push(en);jDraft='';lastJournalId=en.id;
    if(window.SFJournal&&SFJournal.journalFillSummary)SFJournal.journalFillSummary(en);
    if(typeof placeJournalOnCalendar==='function')placeJournalOnCalendar(en);
    if(jEchoOn){
      const sched=(window.SFBrain&&SFBrain.computeEchoSchedule)?SFBrain.computeEchoSchedule(x):{days:30,trigger:'journal'};
      S.mind.echoes.push({id:rid(),title:val('jEchoTitle').trim()||'Saved Moment',txt:x.slice(0,300),created:day,resurfaceDate:addDays(day,sched.days),trigger:sched.trigger,seen:false});
      jEchoOn=false;
    }
    if(window.SFBrain&&SFBrain.observeWriting)SFBrain.observeWriting(x,'Journal');
    if(window.SFBrain&&SFBrain.extractRemindersFromText)SFBrain.extractRemindersFromText(x,'Journal');
    if(window.SFBrain&&SFBrain.recordMilestone)SFBrain.recordMilestone('journal','Journal reflection saved',{d:day});
    if(window.SFJournal&&SFJournal.journalQuietStudy)SFJournal.journalQuietStudy();
    if(typeof syncUndatedToCalendar==='function')syncUndatedToCalendar();
    save();emitJournal({d:day});render();
    toast(S.uiLang==='fr'?'Enregistré dans ton journal':'Saved to your Journal',{g:'journal',s:'write'});
  },
  jrecenttog:()=>{window._jRecentOpen=!window._jRecentOpen;render()},
  jrecentopen:t=>{window._jRecentOpen=true;window._jRecentFocus=t.dataset.id||'';render()},
  jsummary:t=>{
    const j=S.mind.journal.find(x=>x.id==t.dataset.id);if(!j)return;
    if(window.SFJournal&&SFJournal.journalFillSummary)SFJournal.journalFillSummary(j);
    else {j.summary=(window.SFJournal&&SFJournal.journalLocalSummary)?SFJournal.journalLocalSummary(j.txt):String(j.txt||'').slice(0,160);save();render()}
  },
  jtomatrix:t=>{
    const j=S.mind.journal.find(x=>x.id==t.dataset.id);if(!j)return;
    const title=String(j.txt||'').replace(/\s+/g,' ').trim().slice(0,72);
    if(!title)return;
    SFBrain.addGoal(title,'do','personal','From Journal ('+(j.d||today())+')');
    toast('Sent to Decision Matrix → Do Now');
  },
  jtogoal:t=>{
    const j=S.mind.journal.find(x=>x.id==t.dataset.id);if(!j)return;
    jQuickId=j.id;jQuickMode='goal';
    jQuickTitle=j.txt.replace(/\s+/g,' ').slice(0,60);
    jQuickDate=addDays(today(),30);
    render();
  },
  jtocal:t=>{
    const j=S.mind.journal.find(x=>x.id==t.dataset.id);if(!j)return;
    jQuickId=j.id;jQuickMode='cal';
    jQuickTitle=j.txt.replace(/\s+/g,' ').slice(0,60);
    jQuickDate=logicalDay();
    render();
  },
  jqcancel:()=>{jQuickMode='';jQuickId='';render()},
  jqsave:()=>{
    const ti=val('jqTitle').trim(),da=val('jqDate')||today(),cat=val('jqCat')||'Personal';
    if(!ti)return;
    if(jQuickMode=='goal'){const goal={id:rid(),title:ti,cat,date:da||'',prog:0};if(!goal.date&&typeof estimateCalendarDate==='function')goal.date=estimateCalendarDate(ti);S.plan.goals.push(goal);if(typeof placeGoalOnCalendar==='function')placeGoalOnCalendar(goal);else{S.plan.events=S.plan.events||[];S.plan.events.push({id:rid(),date:goal.date||da,title:ti,cat:cat||'Goal',goalId:goal.id})}toast('Added to Goals and Calendar',{g:'plan',s:'goals'});if(window.SFBus)SFBus.emit('goal:updated',{title:ti})}
    else{S.plan.events.push({id:rid(),title:ti,cat,date:da,time:''});toast('Added to Plan → Calendar',{g:'plan',s:'agenda'});if(window.SFBus)SFBus.emit('event:added',{title:ti})}
    jQuickMode='';jQuickId='';save();render();
  },
  chaton:()=>{chat=restoreChat();window._jTab='chat';render();setTimeout(()=>{const i=$('chatIn');if(i)i.focus()},0)},
  chatsend:()=>chatSend(),
  chatdeep:()=>chatDeep(),
  chatleave:()=>chatLeave(),
  chatend:()=>chatEnd(),
  chatx:()=>{chat=null;S.mind.chat=null;S.mind.chatPair=null;window._jTab='paper';save();render()},
  chatrate:async t=>{
    if(!chat)return;
    const i=+t.dataset.i,row=chat.m[i];
    if(!row||row.r!=='a'||row.rate)return;
    const good=t.dataset.rating==='good';
    row.rate=good?'good':'bad';
    persistChat();save();
    const prev=chat.m.slice(0,i).filter(m=>m.r==='u').slice(-1)[0];
    if(window.SFJournalChat&&SFJournalChat.applyUserFeedback){
      await SFJournalChat.applyUserFeedback({user:prev&&prev.t||'',reply:row.t,good,kind:'good'});
    }
    if(window.SFFeedback){SFFeedback.note({surface:'chat',text:row.t,good});save()}
    chatPaint();
  },
  chatpair:async t=>{
    if(!chat||!chat.pair||chat.pair.picked)return;
    const pick=t.dataset.rating==='b'?'b':'a';
    const better=pick==='a'?chat.pair.a:chat.pair.b;
    const worse=pick==='a'?chat.pair.b:chat.pair.a;
    chat.pair.picked=pick;
    chat.m.push({r:'a',t:better});
    const user=chat.pair.user||'';
    chat.pair=null;
    persistChat();save();
    if(window.SFJournalChat&&SFJournalChat.applyUserFeedback){
      await SFJournalChat.applyUserFeedback({user,reply:better,better,worse,kind:'pair'});
    }
    if(window.SFFeedback){SFFeedback.note({surface:'chat',better,worse});save()}
    chatPaint();
  },
  afrate:t=>SFFeedback.rate(t.dataset.k,t.dataset.v),
  afpick:t=>SFFeedback.pick(t.dataset.k,t.dataset.v),
  afundo:t=>SFFeedback.undo(t.dataset.k),
  qj:()=>setRoute('journal','write'),
  bradd:t=>{
    const list=(S.mind.brec&&S.mind.brec.items)||[];
    const it=t.dataset.title?{...t.dataset}:list[+t.dataset.i];if(!it)return;
    const kind=it.type||'Book';
    S.lib=S.lib||[];
    const url=(it.url&&/^https?:\/\//.test(it.url))?it.url:'';
    S.lib.push({id:rid(),title:it.title,author:it.author||'',url,body:[it.author,it.why,url].filter(Boolean).join('\n'),program:'Literature',year:'Library',course:kind||'Literature',unit:it.author||'Saved',ext:'LIT',n:1,literature:true});
    if(/^book$/i.test(kind))S.books.push({id:rid(),title:it.title,author:it.author||'',pages:0,page:0,log:[],st:'read',add:today()});
    toast('Saved “'+it.title+'” to Library · Literature',/^book$/i.test(kind)?{g:'read',s:'books'}:{g:'study',s:'notes'});
    save();emitJournal({d:today()});render();
  },
  echodemo:()=>{demoEcho={id:'demo',title:'Tough Clinical Day',created:addDays(today(),-32),txt:'Felt overwhelmed during clinicals today, worried I would never remember all the protocols.'};render()},
  echodemooff:()=>{demoEcho=null;render()},
  echoseen:t=>{
    const e=S.mind.echoes.find(x=>x.id==t.dataset.id);
    if(!e)return;
    if(window.SFBrain&&SFBrain.recordEchoFeedback)SFBrain.recordEchoFeedback(e.id,true);
    else {
      e.seen=true;save();
      if(window.SFBus)SFBus.emit('echo:kept',{id:e.id,trigger:e.trigger||''});
    }
    const root=$('modalRoot');if(root&&root.querySelector('.clarify-modal'))root.innerHTML='';
    render();if(echoPeekOpen)renderModal();
  },
  echokeep:t=>{ACTIONS.echoseen(t)},
  echonotuseful:t=>{
    const id=t.dataset.id;
    if(window.SFBrain&&SFBrain.recordEchoFeedback)SFBrain.recordEchoFeedback(id,false);
    const root=$('modalRoot');if(root)root.innerHTML='';
    render();
  },
  savephotodrive:()=>{S.mind.drivePhotoUrl=val('drivePhotoUrl').trim();save();toast('Drive folder link saved');render()},
  photodel:async t=>{const id=t.dataset.id;S.mind.photos=(S.mind.photos||[]).filter(p=>p.id!=id);await tdel('photo_'+id);save();render()},
  litopen:t=>{
    const url=t.dataset.url||'';
    if(!(window.isOpenLiteratureUrl&&isOpenLiteratureUrl(url))){toast('That literature link does not open the work itself');return}
    window.open(url,'_blank','noopener');
    S.mind.litOpens=(S.mind.litOpens||0)+1;
    if(S.mind.litOpens%3===0){S.mind.litAsk={url,title:t.dataset.title||'this source'};}
    save();render();
  },
  litrate:t=>{
    const q=Math.max(1,Math.min(5,+t.dataset.q||0));
    const ask=S.mind.litAsk||{};
    S.mind.litAsk=null;
    S.mind.litRatings=Array.isArray(S.mind.litRatings)?S.mind.litRatings:[];
    S.mind.litRatings.push({at:Date.now(),q,title:ask.title||'',url:ask.url||''});
    if(S.mind.litRatings.length>30)S.mind.litRatings=S.mind.litRatings.slice(-30);
    if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('read',q/5,undefined,{source:'literature-rating',recallY:q/5,rating:q});
    save();toast('Rating saved');render();
  },
  litsearch:async()=>{
    // Study topics first: this search needs no AI key.
    if(window.SFLit&&SFLit.topics(1).length){
      const run=SFLit.refresh(true);
      render();
      const ok=await run;
      toast(ok?'Papers updated from your study topics':'No new papers found right now');
      render();
      if(ok||!hasAI())return;
    }
    if(!window.SFResearch||!hasAI()){toast('Review, read or import something first so papers can match it');return}
    render();
    try{
      const r=await SFResearch.researchPapers(window.SFTopics&&SFTopics.terms({limit:1}).length?SFTopics.terms({limit:6}).map(t=>t.term):(S.me&&S.me.bg?S.me.bg:undefined));
      const open=(r&&Array.isArray(r.data)?r.data:[]).filter(it=>it&&window.isOpenLiteratureUrl&&isOpenLiteratureUrl(it.url));
      if(open.length){
        S.mind.brec={d:today(),items:open.slice(0,6)};
        save();toast(`Curated ${open.length} open sources`);
        if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('read',0.9,undefined,{source:'literature-open-url',recallY:0.85});
      }else{
        toast('Research kept only pages that open the work itself');
        if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('read',0.25,undefined,{source:'literature-bad-url',recallY:0.2});
      }
    }catch(e){toast(e.message||'Paper search failed')}
    render();
  },
  msadd:()=>{const ti=val('msTitle').trim(),da=val('msDate').trim();if(ti&&da){S.mind.milestones.push({id:rid(),title:ti,date:da});save();render()}},
  msdel:t=>{S.mind.milestones=S.mind.milestones.filter(x=>x.id!=t.dataset.id);save();render()},
  recap:async t=>{
    const span=t.dataset.v;recapBusy=true;render();
    const summary=`Journal entries: ${S.mind.journal.length}, Cards: ${S.cards.length}, Words mastered: ${S.words.filter(w=>w.lvl==4).length}/${S.words.length}, Goals: ${S.plan.goals.map(g=>g.title+' '+g.prog+'%').join(', ')}`;
    const offline=()=>recapOffline(window.SFFeedback?SFFeedback.rank('recap',[],['short','steps'])[0].f:'short');
    recapTask=`Write a warm, insightful ${span}ly recap (<140 words) synthesizing growth across: ${summary}. Recent journal: ${S.mind.journal.slice(-6).map(j=>String(j.txt||'').slice(0,220)).join(' | ')}`;
    if(hasAI()){
      try{recapTxt=(await askGemini(recapTask,{maxOut:350,surface:'recap'})).text}catch(x){recapTxt=offline()}
    }else recapTxt=offline();
    recapBusy=false;render();
  },

  // Word Database & Mind
  wadd:()=>{const raw=val('wAddIn');if(raw.trim()){raw.split(',').forEach(w=>addWord(w,val('wAddLang')||'en','Own Entry'));render()}},
  wtocard:t=>{const w=S.words.find(x=>x.id==t.dataset.id);if(w){const df=(S.hub&&S.hub.defs&&S.hub.defs[normWord(w.word)])||w.note||'Definition / clinical meaning';addCard(w.word,df,'Vocabulary');const c=S.cards[S.cards.length-1];c.program='General';c.course='Vocabulary';c.unit=w.cat||'General';save();emitCardChange({source:'worddb'});toast('Sent “'+w.word+'” to Study → Vocabulary')}},
  wfilt:t=>{wFilter=t.dataset.v;render()},
  wsay:t=>speakText(t.dataset.w,t.dataset.l||null),
  wdel:t=>{S.words=S.words.filter(x=>x.id!=t.dataset.id);save();if(window.SFBus)SFBus.emit('words:changed',{});render()},
  wai:async()=>{
    if(!hasAI())return;
    wAiBusy=true;render();
    try{const r=await askGemini(`Suggest 6 pertinent EN/FR nursing & clinical vocabulary words. Return ONLY JSON array: [{"word":"","lang":"en"}]`,{json:true});if(Array.isArray(r.data))r.data.forEach(x=>addWord(x.word,x.lang||'en','AI Suggested'))}catch(x){toast('AI word suggestion failed: '+x.message)}
    wAiBusy=false;render();
  },
  wdrillstart:()=>{wDrill=sortedWords()[0]||null;render()},
  wdrillend:()=>{wDrill=null;render()},
  wrate:t=>{if(!wDrill)return;rateWordSpaced(wDrill,+t.dataset.q);wDrill=sortedWords()[0]||null;render()},
  ws:()=>wordStart(),
  we:()=>wordEnd(),
  ctab:t=>{stopAllRec();coachTab=t.dataset.v;render()},
  sphear:()=>{if(spCur)speakText(spCur.word,spCur.lang)},
  spnext:()=>{pickSpellWord();render()},
  spsay:()=>runSpeakCheck('say'),
  spspell:()=>runSpeakCheck('spell'),
  rcstart:async()=>{
    if(rcRunning){stopAllRec();render();return}
    if(S.tts.hearMode=='hd'&&hasGeminiKey()&&!hasOllama()){
      try{await startHDEar();rcRunning=true;rcT0=Date.now();rcLive='Recording with AI HD Ear…';render()}catch(x){rcManual=true;render()}
      return;
    }
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){rcManual=true;render();return}
    stopAllRec();rcRunning=true;rcT0=Date.now();rcLive='';rcReport=null;
    let done=false;
    const finish=()=>{if(done)return;done=true;rcRunning=false;rcRec=null;render()};
    render();
    try{
      startSpeechRecognizer({
        lang:rcLang=='fr'?'fr-CA':'en-US',continuous:true,interimResults:true,
        onAssign:r=>{rcRec=r},
        onResult:ev=>{let s='';for(let i=0;i<ev.results.length;i++)s+=ev.results[i][0].transcript+' ';rcLive=s.trim();if($('rcLiveEl'))$('rcLiveEl').textContent=rcLive},
        onError:()=>{rcManual=true;finish()},
        onEnd:()=>{if(!rcLive)rcManual=true;finish()}
      });
    }catch(_){rcManual=true;finish()}
  },
  rcstop:async()=>{
    const secTaken=Math.max(1,(Date.now()-rcT0)/1000);
    if(S.tts.hearMode=='hd'&&hasGeminiKey()&&hdRec){
      rcRunning=false;rcLive='Transcribing with AI HD Ear…';render();
      const aud=await stopHDEar();
      if(aud){try{const r=await askGemini(`Transcribe this reading aloud verbatim (no extra commentary):`,{partsExtra:[{inlineData:{mimeType:aud.mime,data:aud.data}}]});gradeReading(r.text,secTaken)}catch(x){rcLive='Transcription error: '+x.message;rcManual=true;render()}}
      return;
    }
    stopAllRec();gradeReading(rcLive,secTaken);
  },
  rctogman:()=>{rcManual=!rcManual;render()},
  rcgrademan:()=>{const tx=val('rcManTxt').trim();if(tx)gradeReading(tx,Math.max(10,tx.split(/\s+/).length/2.2))},
  emode:t=>{stopEye();eyeMode=t.dataset.v;render()},
  estart:()=>startEye(),
  estop:()=>{stopEye();render()},
  eyetap:()=>{if(eyeRunning&&eyeMode=='peripheral'&&performance.now()<=eyeFlashUntil&&!eyeFlashHit){eyeHits++;eyeFlashHit=true;eyeFlashUntil=0}},
  eyeunity:()=>{eyeUnityOpen=!eyeUnityOpen;render()},
  saveeyeunity:()=>{S.unity.eyeUrl=val('eyeUnityIn').trim();save();render()},
  fs:t=>{
    const mm=+t.dataset.m;ft={end:Date.now()+mm*6e4,m:mm};clearInterval(fti);
    fti=setInterval(()=>{
      const r=Math.max(0,ft.end-Date.now());
      if($('ftc'))$('ftc').textContent=Math.floor(r/6e4)+':'+String(Math.floor(r/1e3)%60).padStart(2,'0');
      if(!r){
        const mins=ft.m;
        S.mind.focus[logicalDay()]=(S.mind.focus[logicalDay()]||0)+mins;
        ft=null;clearInterval(fti);save();
        if(window.SFBus)SFBus.emit('focus:completed',{minutes:mins});
        toast(`Focus sprint complete (+${mins}m)`);
        if(typeof renderBg==='function')renderBg();else render();
      }
    },500);
    render();
  },
  fx:()=>{ft=null;clearInterval(fti);render()},
  ds:()=>{const n=S.mind.span||3;dr={n,s:Array.from({length:n},()=>Math.random()*10|0).join(''),ph:'show'};render();setTimeout(()=>{if(dr&&dr.ph=='show'){dr.ph='ask';render()}},n*900+600)},
  dc:()=>{const ok=val('da').trim()==dr.s;S.mind.span=ok?dr.n+1:Math.max(3,dr.n-1);if(ok)S.mind.best=Math.max(S.mind.best||0,dr.n);dr.ok=ok;dr.ph='res';save();render()},

  // Reading & Closed-Loop Cards / OSCE Labs
  ropen:t=>{
    const doc=S.lib.find(x=>x.id==t.dataset.id);if(!doc)return;
    doc.opened=true;doc.openedAt=Date.now();save();
    openGoalGate('Reading',doc.title,async(goal,min)=>{
      cd=doc;
      const getPgs=(window.SFStorage&&SFStorage.tgetPages)?SFStorage.tgetPages:tget;
      rtx=(await getPgs(doc.id))||[];pdfDocObj=null;
      if(doc.hasImgs&&!noteImgsCache[doc.id]){const im=await tget(doc.id+'_imgs');if(Array.isArray(im))noteImgsCache[doc.id]=im;}
      readerFs=false;readerChrome=true;rsOpen=false;rHlOpen=false;rBmOpen=false;rToolsOpen=false;rQuickMode='';rLastDocKey='';
      if(doc.isPdf){const raw=await tget(doc.id+'_raw');if(raw){try{await loadPdfJs();pdfDocObj=await pdfjsLib.getDocument({data:new Uint8Array(raw)}).promise}catch(_){S.rd.pdfMode='reflow';pdfDocObj=null}}}
      pageActiveMs=0;if(typeof resumeReaderClock==='function')resumeReaderClock();else pageStartTs=Date.now();
      activeSession={kind:'Reading',title:doc.title,goal,targetMin:min,t0:Date.now(),sample:(rtx[doc.pos]||'').slice(0,400)};
      render();
    });
  },
  rfs:()=>{readerFs=!readerFs;if(readerFs)readerChrome=true;else exitNativeFs();render()},
  rnatfs:()=>toggleNativeFs(),
  rchrome:()=>{readerChrome=!readerChrome;if(!readerChrome){rsOpen=false;rHlOpen=false;rBmOpen=false;rToolsOpen=false;rQuickMode=''}render()},
  rtools:()=>{rToolsOpen=!rToolsOpen;if(rToolsOpen){rsOpen=false;rHlOpen=false;rBmOpen=false}render()},
  rzoom:t=>{const z=t.dataset.v;S.rd.pdfZoom=z=='reset'?1.5:Math.max(0.8,Math.min(2.8,+(S.rd.pdfZoom||1.5)+(+z)));save();render()},
  rdel:t=>{const id=t.dataset.id;S.lib=S.lib.filter(x=>x.id!=id);if(window.SFStorage&&SFStorage.tdelPages)SFStorage.tdelPages(id);else tdel(id);tdel(id+'_raw');tdel(id+'_imgs');tdel('ink_'+id);delete noteImgsCache[id];if(cd&&cd.id==id){cd=null;noteReaderActive=false;readerFs=false}if(libViewingNoteId===id){libViewingNoteId='';libViewingNotePages=[];libViewingNoteImgs=[]}save();render()},
  rback:()=>{if(cd)recordPagePace(cd,cd.pos);stopTTS();exitNativeFs();readerFs=false;rSpk=false;cd=null;rHlOpen=false;rBmOpen=false;rToolsOpen=false;rQuickMode='';rsOpen=false;render()},
  rfinish:()=>{if(cd){recordPagePace(cd,cd.pos);cd.st='done';save()}stopTTS();exitNativeFs();readerFs=false;rSpk=false;if(activeSession&&cd)activeSession.wpm=cd.wpm;cd=null;rHlOpen=false;rBmOpen=false;rToolsOpen=false;rQuickMode='';rsOpen=false;openPostReflect();render()},
  rtogpdf:()=>{if(cd&&cd.hasImgs&&!cd.isPdf){S.rd.imgMode=S.rd.imgMode==='orig'?'text':'orig'}else{S.rd.pdfMode=(S.rd.pdfMode||'orig')=='orig'?'reflow':'orig'}save();render()},
  rtogscroll:()=>{const next=!(S.rd.contScroll!==false);S.rd.contScroll=next;if(next)S.rd.spread=false;save();render()},
  rtogspread:()=>{S.rd.spread=!S.rd.spread;if(S.rd.spread)S.rd.contScroll=false;save();render()},
  rbm:()=>{
    if(!cd)return;
    const p=Math.max(1,Math.min(+cd.n||1,(cd.pos||0)+1));
    cd.bm=Array.isArray(cd.bm)?cd.bm:[];
    const idx=cd.bm.findIndex(b=>(+b.p||0)===p);
    if(idx>=0){cd.bm.splice(idx,1);toast('Bookmark removed (p.'+p+')')}
    else{
      const excerpt=String(rtx[p-1]||'').replace(/\s+/g,' ').trim().slice(0,90);
      cd.bm.push({p,excerpt,ts:Date.now()});
      toast('Bookmarked p.'+p);
    }
    save();render();
  },
  rbmview:()=>{rBmOpen=!rBmOpen;if(rBmOpen){rsOpen=false;rHlOpen=false;rToolsOpen=false;rQuickMode=''}render()},
  rbmdel:t=>{if(!cd||!Array.isArray(cd.bm))return;const p=+t.dataset.p||0;cd.bm=cd.bm.filter(b=>(+b.p||0)!==p);save();render()},
  rset:()=>{rsOpen=!rsOpen;if(rsOpen){rHlOpen=false;rBmOpen=false;rToolsOpen=false;rQuickMode=''}render()},
  rhlview:()=>{rHlOpen=!rHlOpen;if(rHlOpen){rsOpen=false;rBmOpen=false;rToolsOpen=false;rQuickMode=''}render()},
  rhlgo:t=>{
    if(!cd)return;
    recordPagePace(cd,cd.pos);stopTTS();rSpk=false;
    cd.pos=Math.max(0,Math.min(cd.n-1,+t.dataset.p||0));
    rHlOpen=false;rBmOpen=false;save();render();
    setTimeout(()=>{
      if(S.rd.contScroll!==false&&!S.rd.spread){
        const el=document.querySelector(`[data-page="${cd.pos+1}"]`);
        if(el&&el.scrollIntoView){el.scrollIntoView({behavior:'smooth',block:'start'});return}
      }
      const sc=$('readerScroll')||$('noteReaderScroll');if(sc)sc.scrollTop=0;
    },15);
  },
  rhldel:t=>{if(!cd)return;cd.hl.splice(+t.dataset.i,1);save();render()},
  rhlj:t=>{if(!cd)return;const h=cd.hl[+t.dataset.i];if(h){rQuickMode='journal';rQuickText=h.txt;rQuickNote='';rHlOpen=false;rsOpen=false;render()}},
  rhlc:t=>{if(!cd)return;const h=cd.hl[+t.dataset.i];if(h){rQuickMode='card';rQuickText=h.txt;rQuickBack='';rQuickDeck=cd.title||'Reading';rHlOpen=false;rsOpen=false;render()}},
  rprev:()=>{if(!cd)return;const step=(S.rd.spread&&!S.rd.contScroll)?2:1;const dw=pageStartTs?(Date.now()-pageStartTs)/1000:0;if(window.SFBus&&SFBus.emitLight)SFBus.emitLight('reader:dwell',{docId:cd.id,page:(cd.pos||0)+1,dwellSec:dw,density:((cd.hl||[]).filter(h=>h.p===(cd.pos||0)+1).length+(cd.pnotes&&cd.pnotes[(cd.pos||0)+1]?1:0))});recordPagePace(cd,cd.pos);stopTTS();rSpk=false;cd.pos=Math.max(0,(cd.pos||0)-step);if(window.SFStorage&&SFStorage.tgetPageChunk)SFStorage.tgetPageChunk(cd.id,Math.max(0,cd.pos-1)).catch(()=>{});if(window.SFInk&&SFInk.ensureLoaded)SFInk.ensureLoaded(cd.id);save();render();const sc=$('readerScroll');if(sc)sc.scrollTop=0},
  rnext:()=>{if(!cd)return;const step=(S.rd.spread&&!S.rd.contScroll)?2:1;const dw=pageStartTs?(Date.now()-pageStartTs)/1000:0;if(window.SFBus&&SFBus.emitLight)SFBus.emitLight('reader:dwell',{docId:cd.id,page:(cd.pos||0)+1,dwellSec:dw,density:((cd.hl||[]).filter(h=>h.p===(cd.pos||0)+1).length+(cd.pnotes&&cd.pnotes[(cd.pos||0)+1]?1:0))});recordPagePace(cd,cd.pos);stopTTS();rSpk=false;cd.pos=Math.min(Math.max(0,(+cd.n||1)-1),(cd.pos||0)+step);if(window.SFStorage&&SFStorage.tgetPageChunk)SFStorage.tgetPageChunk(cd.id,cd.pos+1).catch(()=>{});if(window.SFInk&&SFInk.ensureLoaded)SFInk.ensureLoaded(cd.id);save();render();const sc=$('readerScroll');if(sc)sc.scrollTop=0},
  rgenannot:async()=>{
    if(!cd||!window.SFNoteEngine||!SFNoteEngine.generateCardsFromNote)return;
    const pNum=(cd.pos||0)+1;
    const hlTxt=(cd.hl||[]).filter(h=>!h.p||h.p===pNum).map(h=>h.txt).join('\n');
    const mnTxt=(cd.pnotes&&cd.pnotes[pNum])?String(cd.pnotes[pNum]):'';
    const pgTxt=String((Array.isArray(rtx)?rtx[pNum-1]:'')||'').slice(0,1800);
    const sample=[mnTxt,hlTxt,pgTxt].filter(Boolean).join('\n\n').trim();
    if(!sample){toast('No annotations on this page yet');return}
    const res=await SFNoteEngine.generateCardsFromNote({
      text:sample,program:cd.program||'General',year:cd.year||'Year 1',
      course:cd.course||cd.title||'Notes',unit:cd.unit||('p.'+pNum),
      sourceDocId:cd.id,sourcePage:pNum,maxCards:10
    });
    save();emitCardChange({source:'annotations',count:res.created.length,deck:cd.course||cd.title});
    toast(`Generated ${res.created.length} card${res.created.length===1?'':'s'}${res.skippedDupes?` (${res.skippedDupes} duplicate skipped)`:''}`);
    render();
  },
  rtts:()=>{
    if(rSpk){rSpk=false;stopTTS();render();return}
    const selNow=String(window.getSelection?getSelection():'').trim();
    const isCont=(S.rd&&S.rd.contScroll!==false);
    const startIdx=Math.max(0,+cd?.pos||0);
    const rawPage=isCont?rtx.slice(startIdx,startIdx+4).join('\n\n'):(rtx[startIdx]||'');
    const txt=(selNow||rawPage||'').trim();
    if(!txt){toast('No readable text on this page');return}
    const langHint=selNow?detectLang(selNow):(cd._lang||(cd._lang=detectLang(rawPage.slice(0,320))));
    rSpk=true;
    speakText(txt,langHint,()=>{rSpk=false;render()});
    render();
  },
  rhl:()=>{
    if(!cd)return;
    const liveSelObj=window.getSelection?getSelection():null;
    const liveSel=String(liveSelObj||'').trim();
    if(liveSel){
      lastSel=liveSel;
      const node=liveSelObj&&liveSelObj.anchorNode?(liveSelObj.anchorNode.nodeType===1?liveSelObj.anchorNode:liveSelObj.anchorNode.parentElement):null;
      const pgEl=node&&node.closest?node.closest('[data-page]'):null;
      if(pgEl)lastSelPage=+pgEl.dataset.page||(cd.pos+1);
    }
    const sel=(liveSel||lastSel).trim();
    if(!sel){
      const showingImgOnly=(cd.isPdf&&(S.rd.pdfMode||'orig')=='orig')||(cd.hasImgs&&(S.rd.pdfMode||'orig')=='orig');
      toast(showingImgOnly?'Switch to Reflow to select and highlight text':'Select text on the page first');
      return;
    }
    const pNum=Math.max(1,Math.min(cd.n||1,lastSelPage||((cd.pos||0)+1)));
    cd.hl=Array.isArray(cd.hl)?cd.hl:[];
    if(!cd.hl.some(h=>h.txt===sel.slice(0,500)&&h.p===pNum)){
      cd.hl.push({txt:sel.slice(0,500),p:pNum});
    }
    lastSel='';
    try{if(liveSelObj&&liveSelObj.removeAllRanges)liveSelObj.removeAllRanges()}catch(_){}
    save();toast('Highlighted (p.'+pNum+')');render();
  },
  rtw:()=>{
    if(!cd)return;
    const sel=(String(window.getSelection?getSelection():'').trim()||lastSel).trim();
    if(!sel){toast(cd.isPdf&&S.rd.pdfMode=='orig'?'Switch to Dyslexic Reflow to select a word':'Select a word on the page first');return}
    const w=sel.split(/\s+/)[0];addWord(w,null,'Highlight');lastSel='';toast('Added “'+w+'” to Word DB');render();
  },
  rjt:()=>{
    if(!cd)return;
    const sel=(String(window.getSelection?getSelection():'').trim()||lastSel).trim();
    rQuickMode='journal';rQuickText=sel||((rtx[cd.pos]||'').trim().slice(0,220));
    rQuickBack='';rQuickNote='';rQuickDeck=cd.title||'Reading';rsOpen=false;rHlOpen=false;rToolsOpen=false;render();
  },
  rsc:()=>{
    if(!cd)return;
    const sel=(String(window.getSelection?getSelection():'').trim()||lastSel).trim();
    rQuickMode='card';rQuickText=sel||((rtx[cd.pos]||'').trim().slice(0,220));
    rQuickBack='';rQuickNote='';rQuickDeck=cd.title||'Reading';rsOpen=false;rHlOpen=false;rToolsOpen=false;render();
  },
  rqclose:()=>{rQuickMode='';render()},
  rqsave:()=>{
    if(!cd)return;
    if(rQuickMode=='journal'){
      const tx=val('rqTxt').trim(),nt=val('rqNote').trim();if(!tx)return;
      S.mind.journal.push({id:rid(),d:logicalDay(),tag:`Reading · ${cd.title} p.${cd.pos+1}`,txt:nt?`${tx}\n\nReflection: ${nt}`:tx});
      emitJournal({d:logicalDay(),source:'reader'});toast('Takeaway saved to Journal',{g:'journal',s:'write'});
    }else if(rQuickMode=='card'){
      const fr=val('rqFront').trim(),bk=val('rqBack').trim()||`From ${cd.title} (p.${cd.pos+1})`,dk=val('rqDeck').trim()||cd.title||'Reading';if(!fr)return;
      addCard(fr,bk,dk);const c=S.cards[S.cards.length-1];c.program='General';c.course=dk;c.unit='p.'+(cd.pos+1);
      emitCardChange({source:'reader'});toast('Flashcard added to Study → '+dk,{g:'study',s:'library'});
    }
    rQuickMode='';lastSel='';save();render();
  },
  bookgen:t=>{
    const b=S.books.find(x=>x.id==t.dataset.id);if(!b)return;
    generateReadingPractice({sourceTitle:b.title,course:b.title,unit:b.pages?`p.${b.page}/${b.pages}`:`p.${b.page||0}`,excerpt:`Book: ${b.title} by ${b.author||'Unknown'}. Progress: ${b.page}/${b.pages||'?'} pages.`,mode:'cards',busyKey:'c:'+b.id});
  },
  booklab:t=>{
    const b=S.books.find(x=>x.id==t.dataset.id);if(!b)return;
    generateReadingPractice({sourceTitle:b.title,course:b.title,unit:b.pages?`p.${b.page}/${b.pages}`:`p.${b.page||0}`,excerpt:`Book: ${b.title} by ${b.author||'Unknown'}. Progress: ${b.page}/${b.pages||'?'} pages.`,mode:'lab',busyKey:'l:'+b.id});
  },
  rdgen:()=>{
    if(!cd)return;
    const hls=(cd.hl||[]).filter(h=>h.p===cd.pos+1).map(h=>h.txt).join('\n');
    generateReadingPractice({sourceTitle:cd.title,course:cd.title,unit:`p.${cd.pos+1}`,excerpt:hls||rtx[cd.pos]||'',mode:'cards',busyKey:'c:reader'});
  },
  rdlab:()=>{
    if(!cd)return;
    const hls=(cd.hl||[]).filter(h=>h.p===cd.pos+1).map(h=>h.txt).join('\n');
    generateReadingPractice({sourceTitle:cd.title,course:cd.title,unit:`p.${cd.pos+1}`,excerpt:hls||rtx[cd.pos]||'',mode:'lab',busyKey:'l:reader'});
  },
  badd:()=>{const x=val('bt').trim();if(x){S.books.push({id:rid(),title:x,author:val('ba').trim(),pages:+val('bp')||0,page:0,log:[],st:'read',add:today()});save();if(window.SFBus)SFBus.emit('book:updated',{title:x});render()}},
  bfin:t=>{const b=S.books.find(x=>x.id==t.dataset.id);if(b){b.st='done';b.fin=today();b.rt=+val('rt'+b.id)||0;if(b.pages)b.page=b.pages;const wt='Finished book: '+b.title;if(!S.mind.wins.some(w=>w.txt==wt))S.mind.wins.push({id:rid(),d:today(),txt:wt});if(window.SFBrain&&SFBrain.recordMilestone)SFBrain.recordMilestone('reading','Finished book: '+b.title,{pages:b.pages});toast('Finished: '+b.title);save();if(window.SFBus)SFBus.emit('book:updated',{title:b.title,done:true});render()}},
  breopen:t=>{const b=S.books.find(x=>x.id==t.dataset.id);if(b){b.st='read';b.fin='';save();if(window.SFBus)SFBus.emit('book:updated',{title:b.title});render()}},
  blog:t=>{const b=S.books.find(x=>x.id==t.dataset.id);if(b){const prevSt=b.st;const p=Math.max(0,+val('pg'+b.id)||b.page),m=+val('mi'+b.id)||0;b.log.push({d:today(),p:Math.max(0,p-b.page),m});b.page=p;if(b.pages&&p>=b.pages){b.st='done';b.fin=today();b.page=b.pages;if(prevSt!='done'){const wt='Finished book: '+b.title;if(!S.mind.wins.some(w=>w.txt==wt))S.mind.wins.push({id:rid(),d:today(),txt:wt});if(window.SFBrain&&SFBrain.recordMilestone)SFBrain.recordMilestone('reading','Finished book: '+b.title,{pages:b.pages});toast('Finished: '+b.title)}}save();if(window.SFBus)SFBus.emit('book:updated',{title:b.title});render()}},
  bdel:t=>{S.books=S.books.filter(x=>x.id!=t.dataset.id);save();if(window.SFBus)SFBus.emit('book:updated',{});render()},
  winadd:()=>{const x=val('winTxt').trim();if(x){S.mind.wins.push({id:rid(),d:today(),txt:x});save();render()}},
  windel:t=>{S.mind.wins=S.mind.wins.filter(x=>x.id!=t.dataset.id);save();render()},

  // Study, 3D & Labs
  show:()=>{if($('ans'))cardAns=$('ans').value;cardShown=true;render()},
  conf:t=>{curConf=t.dataset.v;render()},
  toginterleave:()=>{interleaveMode=!interleaveMode;curCard=null;qz=null;mt=null;render()},
  revtogdeck:t=>{const k=t.dataset.dk;if(!k)return;if(selectedDeckKeys.includes(k))selectedDeckKeys=selectedDeckKeys.filter(x=>x!==k);else selectedDeckKeys.push(k);renderModal();render()},
  revcleardecks:()=>{selectedDeckKeys=[];render()},
  revpreviewdeck:t=>{const k=t.dataset.dk;if(!k)return;previewMode='review';previewDeckKey=k;renderModal()},
  revpreviewcard:t=>{const c=(S.cards||[]).find(x=>String(x.id)===String(t.dataset.id));if(!c)return;focusCardId=c.id;curCard=c;reviewActive=true;reviewFs=false;cardShown=false;cardEditOpen=false;cardFb='';cardAns='';curConf='';whyNote='';cardStartedTs=Date.now();render()},
  libpreviewdeck:t=>{const k=t.dataset.dk;if(!k)return;previewMode='library';previewDeckKey=k;renderModal()},
  qmtogdeck:t=>{const k=t.dataset.dk;if(!k)return;if(qmSelectedDeckKeys.includes(k))qmSelectedDeckKeys=qmSelectedDeckKeys.filter(x=>x!==k);else qmSelectedDeckKeys.push(k);renderModal();render()},
  qmpreviewdeck:t=>{const k=t.dataset.dk;if(!k)return;previewMode='qm';previewDeckKey=k;renderModal()},
  closepreview:()=>{previewDeckKey='';renderModal()},
  cardcheckclose:()=>{cardCheckOpen=false;cardCheckResult=null;renderModal()},
  bookstatsopen:()=>{bookStatsPeek=true;renderModal()},
  bookstatsclose:()=>{bookStatsPeek=false;renderModal()},
  echoopen:()=>{echoPeekOpen=true;renderModal()},
  echoclose:()=>{echoPeekOpen=false;renderModal()},
  openinterleave:()=>{interleaveTarget='review';interleaveModalOpen=true;renderModal()},
  openqminterleave:()=>{interleaveTarget='qm';interleaveModalOpen=true;renderModal()},
  closeinterleave:()=>{interleaveModalOpen=false;renderModal()},
  ilscope:t=>{interleaveScope=t.dataset.v==='specific'?'specific':'all';renderModal()},
  iltogdeck:t=>{const k=t.dataset.dk;if(!k)return;if(interleaveDeckKeys.includes(k))interleaveDeckKeys=interleaveDeckKeys.filter(x=>x!==k);else interleaveDeckKeys.push(k);renderModal()},
  ilstart:()=>{
    if(interleaveTarget==='qm'){
      const mods=allTestModules();
      let pool=[], label=`${tr('qm')} · ${tr('interleave')}`;
      if(interleaveScope==='all'){
        pool=mods.flatMap(d=>d.items||[]);
      }else{
        const picked=mods.filter(d=>interleaveDeckKeys.includes(d.key));
        pool=picked.flatMap(d=>d.items||[]);
        label=picked.length===1?picked[0].title:`Interleaved (${picked.length} modules)`;
      }
      if(!pool.length){toast('No items in selection');return}
      const queued=shuf(pool.slice());
      interleaveModalOpen=false;renderModal();
      openGoalGate(tr('qm'),label,(goal,min)=>{
        qmPool=queued;qmIdx=0;qz=null;mt=null;qmActive=true;
        activeSession={kind:tr('qm'),title:label,goal,targetMin:min,t0:Date.now()};
        render();
      });
      return;
    }
    const now=Date.now();
    let pool=[], label=tr('interleave');
    if(interleaveScope==='all'){
      pool=(S.cards||[]).filter(c=>(c.due||0)<=now);
    }else{
      const picked=allDeckModules().filter(d=>interleaveDeckKeys.includes(d.key));
      pool=picked.flatMap(d=>d.dueCards);
      label=picked.length===1?`${picked[0].title} (Due)`:`Interleaved Due (${picked.length} decks)`;
    }
    if(!pool.length){toast('No due cards in selection');return}
    const queued=shuf(pool.slice());
    interleaveModalOpen=false;renderModal();
    if(window.SFLink&&SFLink.startQueueReview)SFLink.startQueueReview(queued,label);
  },
  qmstart:()=>{
    const selMods=allTestModules().filter(d=>qmSelectedDeckKeys.includes(d.key));
    if(!selMods.length){toast('Select at least one module first');return}
    const queued=shuf(selMods.flatMap(d=>d.items||[]).slice());
    if(!queued.length){toast('Selected module has no items');return}
    const label=selMods.length===1?selMods[0].title:`${selMods.length} Selected Modules`;
    openGoalGate(tr('qm'),label,(goal,min)=>{
      qmPool=queued;qmIdx=0;qz=null;mt=null;qmActive=true;
      activeSession={kind:tr('qm'),title:label,goal,targetMin:min,t0:Date.now()};
      render();
    });
  },
  qmfinish:()=>{
    exitNativeFs();
    qmActive=false;qz=null;mt=null;
    activeSession=activeSession||{kind:tr('qm'),title:tr('qm'),t0:Date.now()-60000};
    openPostReflect();render();
  },
  revstart:()=>{
    let selDecks=allDeckModules().filter(d=>selectedDeckKeys.includes(d.key));
    if(!selDecks.length)selDecks=allDeckModules().filter(d=>(fProg==='All'||d.program===fProg)&&(fYear==='All'||d.year===fYear)&&(fCourse==='All'||d.course===fCourse)&&(fUnit==='All'||d.unit===fUnit)&&d.cards.length);
    if(!selDecks.length){toast('No decks in this selection');return}
    const now=Date.now();
    let queued=[];
    if(selDecks.length===1){
      const due=selDecks[0].cards.filter(c=>(c.due||0)<=now);
      const rest=selDecks[0].cards.filter(c=>(c.due||0)>now);
      queued=[...due,...rest];
    }else{
      const buckets=selDecks.map(d=>[...d.cards.filter(c=>(c.due||0)<=now),...d.cards.filter(c=>(c.due||0)>now)]);
      const maxLen=Math.max(0,...buckets.map(b=>b.length));
      for(let i=0;i<maxLen;i++)buckets.forEach(b=>{if(b[i])queued.push(b[i])});
    }
    if(!queued.length){toast('Selected deck has no cards yet');return}
    const label=selDecks.length===1?selDecks[0].title:`${selDecks.length} Selected Decks`;
    if(window.SFLink&&SFLink.startQueueReview)SFLink.startQueueReview(queued,label);
  },
  revpracticeall:()=>{revPracticeAll=true;if(window.SFLink)SFLink.startDeckReview(deck,'');else{reviewActive=true;reviewFs=true;cardStartedTs=Date.now();render()}},
  revpickdeck:t=>{const d=t.dataset.d||'All';if(window.SFLink)SFLink.startDeckReview(d,'');else{deck=d;reviewActive=true;reviewFs=true;cardStartedTs=Date.now();render()}},
  revfocuscard:t=>{const c=S.cards.find(x=>x.id==t.dataset.id);if(c){focusCardId=c.id;curCard=c;reviewActive=true;reviewFs=true;cardShown=false;cardEditOpen=false;cardFb='';cardAns='';curConf='';whyNote='';cardStartedTs=Date.now();render()}},
  leechfix:t=>{const c=S.cards.find(x=>x.id==t.dataset.id);if(c){focusCardId=c.id;reviewActive=true;reviewFs=true;cardStartedTs=Date.now();sec='study';sub='review';openNavGrp='study';curCard=c;cardShown=false;cardEditOpen=false;cardFb='';cardAns='';curConf='';whyNote='';render()}},
  leechreset:t=>{const c=S.cards.find(x=>x.id==t.dataset.id);if(c){c.lapses=0;c.leech=false;save();emitCardChange({id:c.id});toast('Leech status reset');render()}},
  exitfocus:()=>{focusCardId=null;reviewActive=false;reviewFs=false;cardStartedTs=0;curCard=null;cardShown=false;cardEditOpen=false;render()},
  cedit:()=>{cardEditOpen=!cardEditOpen;render()},
  csave:()=>{if(!curCard)return;curCard.program=val('ceProg').trim()||'General';curCard.year=($('ceYear')?val('ceYear').trim():curCard.year||'Year 1')||'Year 1';curCard.course=val('ceCrs').trim()||curCard.deck||'General';curCard.unit=val('ceUnit').trim()||'Unit 1';curCard.deck=val('ceDeck').trim()||'General';const nf=val('ceFront').trim(),nb=val('ceBack').trim();if(nf)curCard.front=nf;if(nb)curCard.back=nb;curCard.align=(val('ceAlign')||'center')==='left'?'left':'center';curCard.aiExplain='';curCard.aiMnemonic='';curCard.aiWhyQ='';curCard._aiPreloaded=0;if(window.SFNoteEngine&&SFNoteEngine.observeUserCard)SFNoteEngine.observeUserCard(curCard,'edit');if(window.SFBrain&&SFBrain.observeWriting)SFBrain.observeWriting(nf+' '+nb,'Card Edit');if(window.SFBus&&SFBus.emitLight)SFBus.emitLight('card:edited',{course:curCard.course});cardEditOpen=false;save();emitCardChange({id:curCard.id,deck:curCard.deck});toast('Card updated');render()},
  examprep:t=>{const ev=S.plan.events.find(x=>x.id==t.dataset.id);if(ev){const mc=matchCardsForEvent(ev);if(mc.length){const c0=mc[0];fProg='All';fCourse=c0.course||c0.deck||'All';fUnit='All';selectedDeckKeys=[...new Set(mc.map(c=>cardDeckKey(c)))];deck='All';interleaveMode=false;reviewActive=false;reviewFs=false;focusCardId=null;curCard=null;cardShown=false;sec='study';sub='review';openNavGrp='study';render();toast('Filtered to '+fCourse)}}},
  libedit:t=>{const c=S.cards.find(x=>x.id==t.dataset.id);if(c){focusCardId=c.id;reviewActive=true;reviewFs=false;cardEditOpen=true;sec='study';sub='review';openNavGrp='study';curCard=c;cardShown=false;render()}},
  rate:t=>{if(!curCard)return;const rc=curCard;bumpRev();const q=+t.dataset.q;const secSpent=cardStartedTs?(Date.now()-cardStartedTs)/1000:0;if($('whyIn'))whyNote=$('whyIn').value.trim();if(whyNote){rc.whyNote=whyNote;if(window.SFBrain&&SFBrain.observeWriting)SFBrain.observeWriting(whyNote,'Why Recall')}const whyWords=whyNote?whyNote.split(/\s+/).filter(Boolean).length:0;rateCard(rc,q,curConf,secSpent);reviewAnsweredCount++;const totR=Object.values(S.mind.rev||{}).reduce((a,n)=>a+(+n||0),0);if(totR>0&&totR%25===0&&window.SFBrain&&SFBrain.recordMilestone)SFBrain.recordMilestone('cards',`${totR} flashcard reviews reached`,{total:totR});save();if(window.SFBus)SFBus.emit('card:reviewed',{cardId:rc.id,q,sec:secSpent,course:rc.course||rc.deck||'General',unit:rc.unit||'Unit 1',leech:!!rc.leech,angle:rc.genAngle||'',whyWords});focusCardId=null;curCard=null;cardShown=false;cardFb='';cardAns='';curConf='';whyNote='';cardOptOpen=false;cardEditOpen=false;cardStartedTs=Date.now();render()},
  revclass:t=>{
    const cl=t.dataset.v||'';if(!cl)return;
    selectedClasses=(Array.isArray(selectedClasses)&&selectedClasses[0]===cl)?[]:[cl];
    curCard=null;render();
  },
  runsim10y:()=>{
    if(!window.SFSimulator||!SFSimulator.runTenYearSimulation){toast('Simulator not loaded');return}
    const rep=SFSimulator.runTenYearSimulation({days:3650});
    toast(rep.allPassed?`10-year sim passed (${rep.checksPassed}/${rep.checksTotal}) in ${rep.runtimeMs}ms`:`10-year sim completed with issues (${rep.checksPassed}/${rep.checksTotal})`);
    render();
  },
  jtrack:t=>{journalTrackTab=t.dataset.v||'goals';render()},
  glpreset:t=>{const el=$('glTemp');if(el)el.value=t.dataset.v||'next week'},
  glpin:t=>{
    const g=S.plan.goals.find(x=>x.id==t.dataset.id);if(!g)return;
    if(window.SFBrain&&SFBrain.pinReminder){SFBrain.pinReminder(g.title,g.temporality||g.date||'next week','Goal');save();toast('Pinned reminder from goal');render()}
  },
  remadd:()=>{
    const tx=val('remTxt').trim(), tp=val('remTemp').trim()||'next week';
    if(!tx)return;
    if(window.SFBrain&&SFBrain.pinReminder)SFBrain.pinReminder(tx,tp,'Pinned');
    save();toast('Reminder pinned');render();
  },
  remdone:t=>{const r=(S.mind.reminders||[]).find(x=>x.id==t.dataset.id);if(r){r.done=true;save();render()}},
  remsnooze:t=>{
    const r=(S.mind.reminders||[]).find(x=>x.id==t.dataset.id);if(!r)return;
    const expr=t.dataset.v||'tomorrow';
    const tp=window.SFBrain&&SFBrain.parseTemporality?SFBrain.parseTemporality(expr,logicalDay()):{date:addDays(logicalDay(),1)};
    r.temporality=expr;r.dueDate=tp.date;r.done=false;save();toast('Snoozed to '+tp.date);render();
  },
  remdel:t=>{S.mind.reminders=(S.mind.reminders||[]).filter(x=>x.id!=t.dataset.id);save();render()},
  calcol:t=>{calColor=t.dataset.v||'#145343';const inp=$('hColor');if(inp)inp.value=calColor;render(true)},
  wotdadd:t=>{
    const d=logicalDay(), w=(S.hub&&S.hub.wotd&&S.hub.wotd[d])||{w:t&&t.dataset?t.dataset.w:'',def:t&&t.dataset?t.dataset.d:''};
    if(w&&w.w){addWord(w.w,'en','Word of the Day',w.def||'');save();toast('Added “'+w.w+'” to Word DB')}
  },
  notesel:async t=>{
    const doc=(S.lib||[]).find(x=>x.id==t.dataset.id);if(!doc)return;
    doc.openedAt=Date.now();
    noteActiveId=doc.id;
    openGoalGate('Notes',doc.title,async(goal,min)=>{
      cd=doc;
      const getPgs=(window.SFStorage&&SFStorage.tgetPages)?SFStorage.tgetPages:tget;
      rtx=(await getPgs(doc.id))||[];pdfDocObj=null;
      if(doc.hasImgs&&!noteImgsCache[doc.id]){const im=await tget(doc.id+'_imgs');if(Array.isArray(im))noteImgsCache[doc.id]=im;}
      readerFs=false;readerChrome=true;rsOpen=false;rHlOpen=false;rBmOpen=false;rToolsOpen=false;rQuickMode='';rLastDocKey='';
      if(doc.isPdf){const raw=await tget(doc.id+'_raw');if(raw&&typeof loadPdfJs==='function'){try{await loadPdfJs();pdfDocObj=await pdfjsLib.getDocument({data:new Uint8Array(raw)}).promise}catch(_){S.rd.pdfMode='reflow';pdfDocObj=null}}}
      pageActiveMs=0;if(typeof resumeReaderClock==='function')resumeReaderClock();else pageStartTs=Date.now();
      noteReaderActive=true;
      activeSession={kind:'Notes',title:doc.title,goal,targetMin:min,t0:Date.now(),sample:(rtx[doc.pos]||'').slice(0,400)};
      render();
    });
  },
  notetxtread:async t=>{
    const note=(S.docs||[]).find(x=>x.id==t.dataset.id);if(!note||!note.body)return;
    const pages=[];let curP='';
    String(note.body).split(/\n\s*\n/).forEach(p=>{if((curP+p).length>1800&&curP){pages.push(curP.trim());curP=''}curP+=p+'\n\n'});
    if(curP.trim())pages.push(curP.trim());
    const fid=rid();
    const putPgs=(window.SFStorage&&SFStorage.tputPages)?SFStorage.tputPages:tput;
    await putPgs(fid,pages);
    const doc={id:fid,title:note.title,n:pages.length||1,pos:0,hl:[],isPdf:false,ext:'TXT',wpm:(S.rd&&S.rd.baseWpm)||210};
    doc.ts=Date.now();S.lib.push(doc);save();
    noteActiveId=doc.id;
    openGoalGate('Notes',doc.title,(goal,min)=>{
      cd=doc;rtx=pages;pdfDocObj=null;readerFs=false;noteReaderActive=true;
      activeSession={kind:'Notes',title:doc.title,goal,targetMin:min,t0:Date.now(),sample:(pages[0]||'').slice(0,400)};
      render();
    });
  },
  libopendeposit:t=>{
    libDepositKey=t.dataset.dk||'';
    libViewingNoteId='';libViewingNotePages=[];libViewingNoteImgs=[];
    render();
  },
  libclosedeposit:()=>{
    libDepositKey='';
    libViewingNoteId='';libViewingNotePages=[];libViewingNoteImgs=[];
    render();
  },
  libtogglenote:async t=>{
    const id=t.dataset.id||'';
    if(!id)return;
    if(libViewingNoteId===id){
      libViewingNoteId='';libViewingNotePages=[];libViewingNoteImgs=[];
      render();return;
    }
    libViewingNoteId=id;libViewingNotePages=[];libViewingNoteImgs=[];
    if(t.dataset.kind==='lib'){
      const getPgs=(window.SFStorage&&SFStorage.tgetPages)?SFStorage.tgetPages:tget;
      libViewingNotePages=(await getPgs(id))||[];
      const doc=(S.lib||[]).find(x=>x.id===id);
      if(doc&&doc.hasImgs){
        libViewingNoteImgs=(await tget(id+'_imgs'))||[];
      }
    }
    render();
  },
  noteback:()=>{
    if(cd)recordPagePace(cd,cd.pos);
    stopTTS();exitNativeFs();readerFs=false;rSpk=false;
    noteReaderActive=false;cd=null;rHlOpen=false;rBmOpen=false;rsOpen=false;
    render();
  },
  notefinish:()=>{
    if(cd)recordPagePace(cd,cd.pos);
    stopTTS();exitNativeFs();readerFs=false;rSpk=false;
    if(activeSession&&cd)activeSession.wpm=cd.wpm;
    noteReaderActive=false;cd=null;rHlOpen=false;rBmOpen=false;rsOpen=false;
    openPostReflect();render();
  },
  togCardOpt:()=>{cardOptOpen=!cardOptOpen;render()},
  sfinish:()=>{if(window.SFLink)SFLink.finishDeckReview();else{reviewActive=false;reviewFs=false;cardStartedTs=0;activeSession=activeSession||{kind:'Study',title:deck,t0:Date.now()-60000};openPostReflect();render()}},
  gr:()=>runCardAI('gr'),
  ex:()=>runCardAI('ex'),
  mn:()=>runCardAI('mn'),
  qmerrorstart:()=>{
    const items=(window.SFBehavior&&SFBehavior.getErrorQueueItems)?SFBehavior.getErrorQueueItems():[];
    if(!items.length){toast('Error queue is empty');return}
    openGoalGate(tr('qm'),'Error Queue',(goal,min)=>{
      qmPool=shuf(items.slice());qmIdx=0;qz=null;mt=null;qmActive=true;
      activeSession={kind:tr('qm'),title:'Error Queue',goal,targetMin:min,t0:Date.now()};
      render();
    });
  },
  qmtab:t=>{qmTab=t.dataset.v==='match'?'match':'quiz';qz=null;mt=null;render()},
  pick:t=>{if(qz&&qz.pick==null){qz.pick=+t.dataset.i;qz.n++;const chosen=qz.o[qz.pick];const ok=chosen==qz.c.back;if(ok){qz.ok++;if(window.SFBus&&qz.c.id)SFBus.emit('test:item-hit',{cardId:qz.c.id});}else{if(window.SFBus&&qz.c.id)SFBus.emit('test:item-missed',{cardId:qz.c.id,course:qz.c.course||'General',unit:qz.c.unit||'Unit 1',mode:'quiz',chosenWrong:chosen});}if(window.SFBus&&qz.n>=Math.min(5,qmPool.length||5))SFBus.emit('test:completed',{mode:'quiz',acc:Math.round((qz.ok/Math.max(1,qz.n))*100)});render()}},
  nq:()=>{nextQ();render()},
  mp:t=>{if(!mt||mt.end)return;const i=+t.dataset.i,x=mt.t[i];if(mt.sel==null){mt.sel=i;mt.pairT0=Date.now()}else if(mt.sel==i)mt.sel=null;else{const elapsed=(Date.now()-(mt.pairT0||Date.now()))/1000;if(mt.t[mt.sel].k==x.k&&mt.t[mt.sel].s!=x.s){mt.done.add(x.k);if(elapsed>9&&window.SFBus)SFBus.emit('test:item-missed',{cardId:x.k,mode:'match',sec:elapsed});else if(window.SFBus)SFBus.emit('test:item-hit',{cardId:x.k});if(mt.done.size*2==mt.t.length){mt.end=Date.now();if(window.SFBus)SFBus.emit('test:completed',{mode:'match',acc:100})}}else if(window.SFBus){SFBus.emit('test:item-missed',{cardId:x.k,mode:'match',sec:elapsed});}mt.sel=null}render()},
  mn2:()=>{mt=null;render()},
  clozewrap:()=>{
    const el=$('f');if(!el)return;
    const s=el.selectionStart??el.value.length, e=el.selectionEnd??el.value.length;
    const sel=el.value.slice(s,e);
    const existing=(el.value.match(/\{\{c(\d+)::/gi)||[]).length;
    const idx=Math.max(1,existing+1);
    const ins=sel?`{{c${idx}::${sel}}}`:`{{c${idx}::}}`;
    el.value=el.value.slice(0,s)+ins+el.value.slice(e);
    el.focus();
    const cur=sel?(s+ins.length):(s+ins.length-2);
    try{el.setSelectionRange(cur,cur)}catch(_){}
  },
  add:()=>{
    const f=val('f').trim();
    let b=val('b').trim();
    if(!f)return;
    if(!b&&typeof hasCloze==='function'&&hasCloze(f))b=extractClozeAnswers(f)||'Cloze';
    if(!b)return;
    const folder=typeof importFolderChoice==='function'?importFolderChoice():{program:prefillProg,year:prefillYear,course:prefillCourse,unit:prefillUnit};
    const pr=(val('impProg')||val('progIn')||folder.program||'General').trim()||'General';
    const yr=(val('impYear')||val('yearIn')||folder.year||'Year 1').trim()||'Year 1';
    const cr=(val('impCrs')||val('crsIn')||val('d')||folder.course||'General').trim()||'General';
    const un=(val('impUnit')||val('unitIn')||folder.unit||'Unit 1').trim()||'Unit 1';
    const dk=(val('d')||cr||'General').trim()||'General';
    addCard(f,b,dk);
    const c=S.cards[S.cards.length-1];
    c.program=pr;
    c.year=yr;
    c.course=cr;
    c.unit=un;
    c.align=(val('fAlign')||'center')==='left'?'left':'center';
    prefillProg=pr;prefillYear=yr;prefillCourse=cr;prefillUnit=un;
    S.studyUnits=Array.isArray(S.studyUnits)?S.studyUnits:[];
    if(!S.studyUnits.some(u=>u.program===pr&&u.year===yr&&u.course===cr&&u.unit===un)){
      S.studyUnits.push({id:rid(),program:pr,year:yr,course:cr,unit:un});
    }
    if(window.SFNoteEngine&&SFNoteEngine.observeUserCard)SFNoteEngine.observeUserCard(c,'add');
    if(window.SFBrain&&SFBrain.observeWriting)SFBrain.observeWriting(f+' '+b,'Flashcard');
    save();emitCardChange({source:'add',count:1,deck:dk});
    if(window.SFBrain&&SFBrain.preloadDeckOptions)SFBrain.preloadDeckOptions(dk);
    addMsg=`Added to ${pr} › ${yr} › ${cr} › ${un}.`;
    render();
    if($('d'))$('d').value=dk;
    if($('f')){$('f').value='';$('f').focus()}
    if($('b'))$('b').value='';
  },
  impcsv:async()=>{
    const text=val('impTxt').trim();
    if(!text){rMsg='Paste some text or choose a file first.';render();return}
    await runImport([],text);
  },
  gen:async()=>{if(!hasAI())return;const p=val('p').trim();if(!p)return;const pr=(val('progIn')||'General').trim()||'General',yr=(val('yearIn')||'Year 1').trim()||'Year 1',cr=(val('crsIn')||val('d')||'AI Generated').trim()||'AI Generated',un=(val('unitIn')||'Unit 1').trim()||'Unit 1',dk=(val('d')||cr||'AI Generated').trim()||'AI Generated';genBusy=true;render();try{const r=await askGemini(`Turn into 5 flashcards. Return ONLY JSON array [{"front":"","back":""}]:\n${p.slice(0,4000)}`,{json:true,bg:false,maxOut:700});if(Array.isArray(r.data)){r.data.forEach(c=>{addCard(c.front,c.back,dk);const nc=S.cards[S.cards.length-1];nc.program=pr;nc.year=yr;nc.course=cr;nc.unit=un});save();emitCardChange({source:'ai',count:r.data.length,deck:dk});addMsg=`Generated ${r.data.length} cards into ${dk}.`}}catch(x){addMsg='Generation failed: '+x.message}genBusy=false;render()},
  nadd:()=>{const ti=val('nt').trim();if(!ti)return;const body=val('noteBody').trim();S.docs.push({id:rid(),ts:Date.now(),title:ti,url:val('nu').trim(),body});if(window.SFBrain&&SFBrain.observeWriting)SFBrain.observeWriting(ti+' '+body,'Note');save();toast('Note saved to Library');render()},
  notetoreader:async()=>{
    const ti=val('nt').trim()||'Imported Note', body=val('noteBody').trim();
    if(!body){toast('Paste or import note text first');return}
    const pages=[];let curP='';
    body.split(/\n\s*\n/).forEach(p=>{if((curP+p).length>1800&&curP){pages.push(curP.trim());curP=''}curP+=p+'\n\n'});
    if(curP.trim())pages.push(curP.trim());
    const fid=rid();await tput(fid,pages);
    const doc={id:fid,title:ti,n:pages.length||1,pos:0,hl:[],isPdf:false,wpm:(S.rd&&S.rd.baseWpm)||210};
    doc.ts=Date.now();S.lib.push(doc);save();
    cd=doc;rtx=pages;pdfDocObj=null;readerFs=true;readerChrome=true;rsOpen=false;rHlOpen=false;rToolsOpen=false;rQuickMode='';rLastDocKey='';
    pageActiveMs=0;if(typeof resumeReaderClock==='function')resumeReaderClock();else pageStartTs=Date.now();
    toast('Opened in Reader');setRoute('read','reader');
  },
  docread:async t=>{
    if(window.SFLink)await SFLink.openDocInReader(t.dataset.id,{fromSec:'study'});
  },
  libdocgen:async t=>{
    const d=(S.lib||[]).find(x=>x.id==t.dataset.id);if(!d)return;
    const pgs=(await tget(d.id))||[];
    const excerpt=pgs.slice(d.pos||0,(d.pos||0)+2).join('\n\n').slice(0,2200)||d.title;
    generateReadingPractice({sourceTitle:d.title,course:d.title,unit:`p.${(d.pos||0)+1}`,excerpt,mode:'cards',busyKey:'n:'+d.id});
  },
  ndel:t=>{S.docs=S.docs.filter(x=>x.id!=t.dataset.id);save();render()},
  del:t=>{S.cards=S.cards.filter(c=>c.id!=t.dataset.id);save();emitCardChange({source:'del'});render()},
  v3reset:()=>{if(window.SFReal)SFReal.reset()},
  v3unity:()=>{anatUnityOpen=!anatUnityOpen;render()},
  saveanatunity:()=>{S.unity.anatUrl=val('anatUnityIn').trim();save();render()},
  v3model:t=>{anatModel=t.dataset.v;anatSelected=null;render()},
  v3chemmode:t=>{anatChemMode=t.dataset.v;anatSelected=null;render()},
  v3card:()=>{if(anatSelected){const dk=anatModel=='chem'?'Chemistry 3D':anatModel=='phys'?'Physics 3D':anatModel=='eng'?'Engineering 3D':'Anatomy 3D';addCard(anatSelected.name,anatSelected.info,dk);save();emitCardChange({source:'3d',deck:dk});toast('Saved flashcard');render()}},
  v3eng:t=>{engSubModel=t.dataset.v||'rocket';anatSelected=null;render()},
  v3chemcard:()=>{
    if(anatChemMode=='mol'){const m=CHEM_MOLS[anatMol];if(m){addCard(`${m.name} (${m.formula})`,`Geometry: ${m.geom} | ${m.polarity} | ${m.bio}`,'Chemistry');save();emitCardChange({source:'3d'});toast('Molecule saved to Flashcards')}}
    else{const at=CHEM_ATOMS[anatAtom];if(at){addCard(`${at.name} (${anatAtom}, Z=${at.z})`,`Shells: ${at.shells.join(', ')} | ${at.role}`,'Chemistry');save();emitCardChange({source:'3d'});toast('Element saved to Flashcards')}}
  },
  v3del:async t=>{const id=t.dataset.id;S.models3d=(S.models3d||[]).filter(m=>m.id!=id);await tdel('glb_'+id);if(anatModel=='custom:'+id)anatModel='body';save();render()},
  v3play:()=>{anatPlaying=!anatPlaying;render()},
  v3subject:t=>{anatSubject=t.dataset.v||'anat';anatModel=t.dataset.m||'body';anatSelected=null;render()},
  v3open:t=>{anatModel=t.dataset.v||'body';anatSelected=null;setRoute('study','anat')},
  v3fs:()=>{anatFs=!anatFs;render()},
  v3phys:t=>{anatPhysSim=t.dataset.v||'pendulum';anatSelected=null;render()},
  v3spec:()=>{anatSpecOpen=!anatSpecOpen;render()},
  v3specsave:t=>{const k=t.dataset.k||anatModel;S.modelSpecs=S.modelSpecs||{};S.modelSpecs[k]=val('v3SpecTxt').trim();save();toast('Spec saved');render()},
  v3wire:()=>{anatWire=!anatWire;if(window.SFReal)SFReal.look();render()},
  v3tintreset:()=>{anatTint='';if(window.SFReal)SFReal.look();render()},
  v3addsub:()=>{anatAddSubOpen=!anatAddSubOpen;render()},
  v3subadd:()=>{const lbl=val('v3SubIn').trim();if(!lbl)return;S.modelSubjects=S.modelSubjects||[];const id='sub_'+rid();S.modelSubjects.push({id,label:lbl,model:'body'});anatSubject=id;anatModel='body';anatAddSubOpen=false;save();render()},
  v3subdel:t=>{const id=t.dataset.id;S.modelSubjects=(S.modelSubjects||[]).filter(x=>x.id!=id);if(anatSubject===id){anatSubject='anat';anatModel='body'}save();render()},
  labnew:()=>{labCreateOpen=!labCreateOpen;render()},
  lcsave:()=>{
    const ti=val('lcTitle').trim();if(!ti)return;
    const pt=val('lcPatient').trim();
    const scen=val('lcScen').trim()||'Perform the technique safely.';
    const lab={id:rid(),title:ti,scenario:scen,steps:val('lcSteps').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),verbal:val('lcVerb').split(/\r?\n/).map(x=>x.trim()).filter(Boolean)};
    if(pt)lab.chart={patientName:pt,ageSex:'',mrn:'CUSTOM',allergies:'Review chart',dx:ti,vitals:'Record baseline vitals',orders:'Per protocol',hpi:scen};
    S.labs.push(lab);
    save();if(window.SFBus)SFBus.emit('lab:added',{title:ti});labCreateOpen=false;render();
  },
  labstart:t=>{labIdx=+t.dataset.i;labVerifyOpen=true;labSubmitted=false;labFrames=[];labSpoken='';labPaperB64='';labTyped='';labGradeRes='';labAudit={};labDebrief=[];labStartedTs=Date.now();stopLabCam();render()},
  labexit:()=>{stopAllRec();labVerifyOpen=false;labStartedTs=0;render()},
  labretry:()=>{stopAllRec();labSubmitted=false;labFrames=[];labSpoken='';labPaperB64='';labTyped='';labGradeRes='';labAudit={};labDebrief=[];labStartedTs=Date.now();render()},
  labaddstep:()=>{
    const el=$('labTypeIn');
    const cur=(el?el.value:labTyped||'').trim();
    const lines=cur?cur.split(/\r?\n/).filter(Boolean):[];
    const next=`${lines.length+1}. `;
    labTyped=cur?`${cur}\n${next}`:next;
    render();
    setTimeout(()=>{const tx=$('labTypeIn');if(tx){tx.focus();try{tx.setSelectionRange(tx.value.length,tx.value.length)}catch(_){}}},10);
  },
  labcam:()=>{if(labCamOn){stopLabCam();render()}else startLabCam()},
  lvrec:()=>{
    if(labListening){if(labVRec){try{labVRec.abort()}catch(e){}labVRec=null}labListening=false;render();return}
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){labSpoken='SpeechRecognition unavailable on this browser. Type your steps below instead.';render();return}
    const rec=new SR();labVRec=rec;labListening=true;labSpoken='';rec.continuous=true;rec.interimResults=true;
    let done=false;
    const finish=()=>{if(done)return;done=true;labListening=false;if(labVRec===rec)labVRec=null;render()};
    rec.onresult=ev=>{let s='';for(let i=0;i<ev.results.length;i++)s+=ev.results[i][0].transcript+' ';labSpoken=s.trim();const lv=$('labSpokenLive');if(lv){lv.style.display='block';lv.textContent=labSpoken}};
    rec.onerror=()=>{finish()};
    rec.onend=()=>{finish()};
    render();try{rec.start()}catch(x){finish()}
  },
  labsubmit:async()=>{
    const kineticSummary=labKinetic.samples?`Kinetic Observer -> Steadiness: ${labKinetic.steadyPct}%, Sterile boundary breaches: ${labKinetic.breaches}, Step pauses: ${labKinetic.pauses}.`:'';
    stopAllRec();
    if($('labTypeIn'))labTyped=val('labTypeIn').trim();
    const L=allLabs()[labIdx];labBusy=true;render();
    const combined=(labSpoken+' '+labTyped).trim();
    const low=combined.toLowerCase();
    // Auto-match rubric hints into self-audit while keeping every row manually editable
    const autoHits=[];
    L.steps.forEach((s,i)=>{
      const kws=s.toLowerCase().split(/\W+/).filter(w=>w.length>3&&!['with','from','that','this','into','your','then','before','after'].includes(w));
      const matched=kws.length&&kws.some(w=>low.includes(w));
      if(matched){labAudit[i]='ok';autoHits.push(i+1)}
    });
    if(combined&&window.SFBrain&&SFBrain.observeWriting)SFBrain.observeWriting(combined,'Nursing Lab');
    if(hasAI()){
      const extra=[];
      if(!hasOllama()){
        labFrames.forEach(f=>extra.push({inlineData:{mimeType:'image/jpeg',data:f.data||f}}));
        if(labPaperB64)extra.push({inlineData:{mimeType:'image/jpeg',data:labPaperB64}});
      }
      try{
        labGradeTask=`Run a warm, clinical PEARLS nursing lab post-debrief for "${L.title}".\nRubric Kinetic Steps: ${L.steps.join('; ')}\nRequired Verbalizations: ${L.verbal.join('; ')}\nStudent Spoken/Typed Talk-Through: "${combined.slice(0,2500)}"\n${kineticSummary}\nGive: 1) What went well, 2) Specific gaps or sterility risks, and 3) One focused Socratic follow-up question to strengthen clinical judgment.`;
        labGradeRes=(await askGemini(labGradeTask,{partsExtra:extra,maxOut:700,surface:'debrief',topics:window.SFFeedback?SFFeedback.topicWords(L.title):[]})).text;
      }catch(x){labGradeRes=`Self-Audit Ready (${autoHits.length}/${L.steps.length} steps matched from recall).${kineticSummary?' '+kineticSummary:''}`}
    }else{
      const miss=L.steps.length-autoHits.length;
      labGradeRes=`Post-Debrief Ready: Matched ${autoHits.length}/${L.steps.length} rubric steps${miss?` (${miss} to double-check below)`:''}.${kineticSummary?' '+kineticSummary:''}\nReview each step below, mark Done / Missed / Sterility, or ask a debrief question.`;
    }
    S.sessions.push({d:today(),kind:'Lab',title:L.title,min:Math.max(1,Math.round((Date.now()-(labStartedTs||Date.now()))/60000)||5)});
    if(window.SFBrain&&SFBrain.recordMilestone)SFBrain.recordMilestone('osce','Completed OSCE: '+L.title,{matched:autoHits.length,total:L.steps.length});
    save();
    if(window.SFBus)SFBus.emit('lab:completed',{title:L.title,matched:autoHits.length,total:L.steps.length});
    labBusy=false;labSubmitted=true;render();
  },
  labaudit:t=>{labAudit[+t.dataset.i]=t.dataset.v;render()},
  labcards:()=>{
    const L=allLabs()[labIdx];let n=0;
    L.steps.forEach((s,i)=>{if(labAudit[i]=='miss'||labAudit[i]=='sterile'){
      addCard(`${L.title}: Step ${i+1} (${labAudit[i]=='sterile'?'Sterility Risk':'Missed Step'})`,s,'Labs');
      const c=S.cards[S.cards.length-1];c.program='Nursing';c.course='Labs';c.unit=L.title;n++;
    }});
    if(n){save();emitCardChange({source:'lab',count:n,deck:'Labs'});toast(`Added ${n} flashcard(s) to Labs`)}
  },
  labdeb:async()=>{
    const q=val('labDebIn').trim();if(!q)return;
    const L=allLabs()[labIdx];
    labDebrief.push({r:'u',t:q});labDebriefBusy=true;render();
    const topics=window.SFFeedback?SFFeedback.topicWords(L.title):[];
    let ans='',fmt;
    if(hasAI()){
      try{ans=(await askGemini(labDebriefTask(L,q),{surface:'debrief',topics})).text}catch(x){}
    }
    if(!ans){
      const made=labDebriefOffline(L,q);
      fmt=window.SFFeedback?SFFeedback.rank('debrief',topics,made)[0].f:'short';
      ans=made[fmt];
    }
    labDebrief.push({r:'a',t:ans,f:fmt});
    labDebriefBusy=false;render();
  },

  // Plan, Goals & GPA
  calprev:()=>{calMonth--;if(calMonth<0){calMonth=11;calYear--}render()},
  calnext:()=>{calMonth++;if(calMonth>11){calMonth=0;calYear++}render()},
  calsel:t=>{calSel=t.dataset.d;render()},
  evadd:()=>{const ti=val('evTitle').trim();if(ti){S.plan.events.push({id:rid(),date:calSel,title:ti,cat:val('evCat')||'Personal'});save();if(window.SFBus)SFBus.emit('event:added',{title:ti});render()}},
  evdel:t=>{S.plan.events=S.plan.events.filter(x=>x.id!=t.dataset.id);save();if(window.SFBus)SFBus.emit('event:added',{});render()},
  gladd:()=>{
    const ti=val('glTitle').trim();if(!ti)return;
    const rawT=val('glTemp').trim()||val('glDate').trim();
    const base=logicalDay();
    const named=(typeof namedCalendarDate==='function'?namedCalendarDate(rawT,base):'')||(typeof namedCalendarDate==='function'?namedCalendarDate(ti,base):'');
    const goalDate=named||(typeof estimateCalendarDate==='function'?estimateCalendarDate(rawT||ti,base):addDays(base,7));
    const goal={id:rid(),title:ti,cat:val('glCat')||'Academic',temporality:rawT||namedCalendarDate(ti,base)&&ti||'next week',date:goalDate,prog:0};
    S.plan.goals.push(goal);
    if(typeof placeGoalOnCalendar==='function')placeGoalOnCalendar(goal,base);
    else{S.plan.events=S.plan.events||[];S.plan.events.push({id:rid(),date:goalDate,title:ti,cat:goal.cat,goalId:goal.id})}
    save();if(window.SFBus)SFBus.emit('goal:updated',{title:ti});toast('Goal set for '+goalDate+' and added to the calendar');render();
  },
  glfilt:t=>{goalFilter=t.dataset.v;render()},
  gldel:t=>{const id=t.dataset.id;S.plan.goals=S.plan.goals.filter(x=>x.id!=id);S.plan.events=(S.plan.events||[]).filter(x=>x.goalId!=id);save();if(window.SFBus)SFBus.emit('goal:updated',{});render()},
  cradd:()=>{const n=val('crName').trim();if(n){S.plan.courses.push({id:rid(),name:n,credits:+val('crCred')||3,target:+val('crTgt')||85,items:[]});save();if(window.SFBus)SFBus.emit('grade:updated',{});render()}},
  classgpa:t=>{
    window.gpaProgramDraft=t.dataset.prog||'';
    const ref=window.SFProgramReference&&SFProgramReference.programs.find(p=>p.name===window.gpaProgramDraft||p.code===window.gpaProgramDraft);
    if(ref)window.gpaProgramDraft=ref.code;
    settingsTab='import';
    setRoute('settings','');
  },
  gpaapproveclass:t=>{
    const tr=(S.plan.transcripts||[]).find(x=>x.id===t.dataset.ti),i=+t.dataset.ci,c=tr&&tr.suggestions&&tr.suggestions[i];
    if(!c)return;
    const program=(window.SFProgramReference&&SFProgramReference.findProgram(tr.programCode))||{};
    const courseName=c.name||c.code;
    const progName=program.name||tr.programName||'Program';
    S.studyUnits=Array.isArray(S.studyUnits)?S.studyUnits:[];
    const exists=S.studyUnits.some(u=>u.program===progName&&(u.course===courseName||u.course===(c.code||'')));
    tr.approvals=Array.isArray(tr.approvals)?tr.approvals:[];
    tr.approvals.push({code:c.code,name:courseName,category:c.categoryLabel||c.category||'',credits:c.credits,approvedAt:Date.now(),alreadyPresent:exists});
    if(!exists)S.studyUnits.push({id:rid(),program:progName,year:'Year 1',course:courseName,unit:'Course overview',code:c.code||'',category:c.categoryLabel||c.category||''});
    tr.suggestions.splice(i,1);
    save();
    if(window.SFBus&&SFBus.emitLight)SFBus.emitLight('cards:changed',{source:'transcript-class-approved',deck:courseName,count:1});
    toast(exists?`${courseName} is already in Programs & Classes`:`Approved ${courseName} → Programs & Classes`);
    render();
  },
  gpaskipclass:t=>{const tr=(S.plan.transcripts||[]).find(x=>x.id===t.dataset.ti);if(tr&&tr.suggestions){tr.skipped=Array.isArray(tr.skipped)?tr.skipped:[];tr.skipped.push(tr.suggestions[+t.dataset.ci]);tr.suggestions.splice(+t.dataset.ci,1);save();render()}},
  gpadel:t=>{const id=t.dataset.ti;S.plan.transcripts=(S.plan.transcripts||[]).filter(x=>x.id!==id);save();toast('Transcript GPA removed');render()},
  matrixtest:()=>{const raw=val('matrixTestSentence').trim();if(!raw)return toast('Enter a sentence first.');const started=Date.now();const made=SFNoteEngine.generateFromText(raw,{maxCards:8,existingCards:S.cards||[]});const cards=(SFNoteEngine.cardList?SFNoteEngine.cardList(made):(made&&made.cards)||[]).slice(0,8);if(!cards.length)return toast('No cards came out of that sentence.');S.brain=S.brain||{};S.brain.matrixTest={at:Date.now(),ms:Date.now()-started,input:raw,cards:cards.map(c=>({front:c.front,back:c.back,angle:c.angle,genAngle:c.angle||c.genAngle}))};S.brain.matrixPair=null;save();render()},
  matrixpairhome:()=>{settingsTab='developer';devSubTab='tweaks';setRoute('settings','')},
  matrixpair:()=>{const raw=(val('matrixTestSentence')||'').trim()||((S.brain&&S.brain.matrixTest&&S.brain.matrixTest.input)||'')||((S.cards||[])[0]?`${S.cards[0].front} ${S.cards[0].back}`:'');if(!raw)return toast('Add a sentence or a card first.');const pair=SFNoteEngine.generatePair(raw,{existingCards:S.cards||[]});S.brain=S.brain||{};S.brain.matrixPair={at:Date.now(),sentence:raw,a:pair.a,b:pair.b,choice:''};save();render()},
  matrixrate:t=>{const test=S.brain&&S.brain.matrixTest,c=test&&test.cards&&test.cards[+t.dataset.i];if(!c)return;const reps=Math.max(1,Math.min(3,+val('matrixRepeat')||1));SFNoteEngine.rateGeneratedCard(c,t.dataset.rating,reps);if(window.SFFeedback)SFFeedback.note({surface:'cards',text:c.front+' '+c.back,good:t.dataset.rating==='good'});test.rated=(test.rated||0)+1;test.good=(test.good||0)+(t.dataset.rating==='good'?1:0);test.bad=(test.bad||0)+(t.dataset.rating==='bad'?1:0);save();render()},
  matrixpairrate:t=>{const pair=S.brain&&S.brain.matrixPair;if(!pair||pair.choice)return;const choice=t.dataset.rating;pair.choice=choice;if(window.SFFeedback&&pair.a&&pair.b)SFFeedback.notePair('cards',[],pair.a.front+' '+pair.a.back,pair.b.front+' '+pair.b.back,choice);const keep=choice==='a'?pair.a:choice==='b'?pair.b:null;const drop=choice==='a'?pair.b:choice==='b'?pair.a:null;S.brain.matrixPairHistory=Array.isArray(S.brain.matrixPairHistory)?S.brain.matrixPairHistory:[];S.brain.matrixPairHistory.push({at:Date.now(),choice,a:pair.a&&pair.a.front,b:pair.b&&pair.b.front});if(S.brain.matrixPairHistory.length>12)S.brain.matrixPairHistory=S.brain.matrixPairHistory.slice(-12);if(keep){SFNoteEngine.rateGeneratedCard(Object.assign({genAngle:keep.genAngle||keep.angle},keep),'good',1);if(drop)SFNoteEngine.rateGeneratedCard(Object.assign({genAngle:drop.genAngle||drop.angle},drop),'bad',1);let card=(S.cards||[]).find(c=>c.front===keep.front&&c.back===keep.back);if(!card){card={id:rid(),front:keep.front,back:keep.back,deck:'Generated',course:'Generated',unit:'Matrix',genAngle:keep.genAngle||keep.angle||'if_cond',program:'General',year:'Year 1',ease:2.5,int:0,reps:0,due:0};S.cards.push(card)}card.pairReview={a:pair.a,b:pair.b,picked:choice};if(drop){const contrast={id:rid(),front:`Which version is the better card for this idea?\nA: ${pair.a.front}\nB: ${pair.b.front}`,back:`Kept ${choice==='a'?'A':'B'}. Rejected: ${drop.front} — ${drop.back}`,deck:'Generated',course:'Generated',unit:'Matrix',genAngle:'connection',program:'General',year:'Year 1',ease:2.5,int:0,reps:0,due:0};if(!(S.cards||[]).some(c=>c.front===contrast.front))S.cards.push(contrast)}if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('study',1.05,undefined,{source:'card-feedback',angle:keep.genAngle||keep.angle,recallY:0.9})}else{if(pair.a)SFNoteEngine.rateGeneratedCard(Object.assign({genAngle:pair.a.genAngle||pair.a.angle},pair.a),'bad',1);if(pair.b)SFNoteEngine.rateGeneratedCard(Object.assign({genAngle:pair.b.genAngle||pair.b.angle},pair.b),'bad',1);if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('study',0.35,undefined,{source:'card-feedback',recallY:0.2})}save();toast(keep?'Kept that version, added a contrast card, and trained the local matrix.':'Both versions marked for the local matrix to avoid.');render()},
  reviewpair:t=>{const c=curCard;if(!c||!c.pairReview||c.pairReview.picked)return;const choice=t.dataset.rating;c.pairReview.picked=choice;if(window.SFFeedback&&c.pairReview.a&&c.pairReview.b)SFFeedback.notePair('cards',SFFeedback.cardTopics(c),c.pairReview.a.front+' '+c.pairReview.a.back,c.pairReview.b.front+' '+c.pairReview.b.back,choice);const keep=choice==='a'?c.pairReview.a:choice==='b'?c.pairReview.b:null;if(keep){c.front=keep.front;c.back=keep.back;c.genAngle=keep.genAngle||keep.angle||c.genAngle;SFNoteEngine.rateGeneratedCard(c,'good',1)}else SFNoteEngine.rateGeneratedCard(c,'bad',1);c.matrixRating=keep?'good':'bad';S.brain=S.brain||{};S.brain.matrixPairHistory=Array.isArray(S.brain.matrixPairHistory)?S.brain.matrixPairHistory:[];S.brain.matrixPairHistory.push({at:Date.now(),choice,where:'review'});if(S.brain.matrixPairHistory.length>12)S.brain.matrixPairHistory=S.brain.matrixPairHistory.slice(-12);if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('study',keep?1:0.35,undefined,{source:'card-feedback',recallY:keep?0.85:0.2});save();render()},
  genrate:t=>{const c=(S.cards||[]).find(x=>String(x.id)===String(t.dataset.id));if(!c||!c.genAngle||c.matrixRating)return;const good=t.dataset.rating==='good';SFNoteEngine.rateGeneratedCard(c,good?'good':'bad',1);if(window.SFFeedback)SFFeedback.note({surface:'cards',topics:SFFeedback.cardTopics(c),text:c.front+' '+c.back,good});c.matrixRating=good?'good':'bad';save();toast(good?'Thanks — local card generation feedback saved.':'Thanks — the matrix will reduce this card style.');render()},
  cardimp:t=>{const c=(S.cards||[]).find(x=>String(x.id)===String(t.dataset.id));if(!c)return;c.important=!c.important;save();render()},
  matrixsanity:()=>{const m=SFNoteEngine.ensureMatrix(),t=S.brain.matrixTest||{},cards=t.cards||[];const checks=[['Generated cards',cards.length>0,cards.length+' from last run'],['Distinct prompts',new Set(cards.map(c=>c.front)).size===cards.length,(new Set(cards.map(c=>c.front)).size)+' unique'],['Answers present',cards.every(c=>String(c.back||'').trim().length>0),cards.filter(c=>c.back).length+'/'+cards.length+' with answers'],['Matrix samples',m.samples>=0,(m.samples||0)+' samples'],['Local feedback',true,(m.negativeFeedback||0)+' negative signals']];S.brain.matrixSanity={at:Date.now(),checks,passed:checks.filter(x=>x[1]).length,total:checks.length};save();render()},
  crdel:t=>{S.plan.courses=S.plan.courses.filter(x=>x.id!=t.dataset.id);save();if(window.SFBus)SFBus.emit('grade:updated',{});render()},
  asadd:t=>{const c=S.plan.courses.find(x=>x.id==t.dataset.id);if(c){const n=val('an'+c.id).trim(),w=+val('aw'+c.id),sc=+val('as'+c.id);if(n&&w>0){c.items.push({name:n,weight:w,score:sc});save();if(window.SFBus)SFBus.emit('grade:updated',{course:c.name});render()}}},
  asdel:t=>{const c=S.plan.courses.find(x=>x.id==t.dataset.cid);if(c&&Array.isArray(c.items)){c.items.splice(+t.dataset.i,1);save();if(window.SFBus)SFBus.emit('grade:updated',{course:c.name});render()}},

  // Settings (AI, Ollama, Brain Policy, Backups)
  cfg:()=>{
    const engEl=$('aiEng');
    if(engEl)cfg.engine=engEl.value;
    if($('ck'))cfg.key=val('ck').trim();
    if($('cm'))cfg.model=val('cm').trim()||'gemini-3.5-flash-lite';
    if($('ollamaUrl'))cfg.ollamaUrl=val('ollamaUrl').trim()||'http://127.0.0.1:11434';
    if($('ollamaModel'))cfg.ollamaModel=val('ollamaModel').trim()||'llama3.2';
    try{localStorage.setItem('sf-ai',JSON.stringify(cfg))}catch(x){}
    toast(cfg.engine==='ollama'?'Ollama local AI settings saved':'AI settings saved');
    render();
  },
  testai:async()=>{if(!hasAI())return;lastAiStatus='Testing…';render();try{const r=await askGemini('Reply with OK only.',{bg:false,maxOut:16});lastAiStatus='Connected ✓ ('+(r.text||'OK')+') — '+lastAiStatus}catch(x){lastAiStatus='Failed: '+x.message}render()},
  bpsave:()=>{
    const P=S.brain.policy;
    P.spacingMod=Math.max(0.7,Math.min(1.4,+val('bpSpace')||1));
    P.wordHuntPlant=Math.max(1,Math.min(4,Math.round(+val('bpPlant')||2)));
    P.defaultFocusMin=Math.max(5,Math.min(90,Math.round(+val('bpFocus')||25)));
    P.eyeSpeed=Math.max(0.5,Math.min(2.4,+val('bpEye')||1));
    if($('bpProb'))P.dailyProblemGoal=Math.max(1,Math.min(15,Math.round(+val('bpProb')||3)));
    eyeSpeed=P.eyeSpeed;
    P.promptRules=val('bpRules').trim().slice(0,500);
    save();toast('Adaptive policy saved');render();
  },
  evoapprove:t=>{
    const id=t.dataset.id,idx=(S.brain.proposals||[]).findIndex(x=>x.id==id);
    if(idx>=0){
      const p=S.brain.proposals[idx];
      if(p.source==='neural-suggestion'&&window.SFNeuralNet&&SFNeuralNet.acceptSuggestion){
        SFNeuralNet.acceptSuggestion(p.id);
        toast('Suggestion applied');render();return;
      }
      S.brain.proposals.splice(idx,1);
      if(p.kind=='policy'&&p.patch){Object.assign(S.brain.policy,p.patch);eyeSpeed=S.brain.policy.eyeSpeed||eyeSpeed}
      else S.brain.appliedEvo.push({id:p.id,title:p.title||'UI Tweak',kind:p.kind||'css',code:p.code||'',appliedAt:today()});
      applyApprovedEvos();save();toast('Proposal applied');render();
    }
  },
  evodismiss:t=>{S.brain.proposals=(S.brain.proposals||[]).filter(x=>x.id!=t.dataset.id);save();render()},
  evorollback:t=>{S.brain.appliedEvo=(S.brain.appliedEvo||[]).filter(x=>x.id!=t.dataset.id);applyApprovedEvos();save();toast('Rolled back');render()},
  runsynth:()=>{if(window._sfRunSynth)window._sfRunSynth()},
  testen:()=>speakText('Accurate vital signs give clinicians an early picture of patient stability.','en'),
  testfr:()=>speakText('La prise des signes vitaux permet d’évaluer rapidement l’état général du patient.','fr'),
  ttsexport:async()=>{
    try{
      const info=await exportSpokenAudio('Accurate vital signs give clinicians an early picture of patient stability.','en');
      toast(info.engine==='gemini'?'Exported neural voice sample':'Played the best available voice. Add a Gemini key to export neural audio.');
    }catch(e){toast(e.message||'Could not export speech')}
  },
  clarifyopen:()=>{
    const qs=(window.SFBrain&&SFBrain.clarifyQuestions)?SFBrain.clarifyQuestions():[];
    const echo=(window.SFBrain&&SFBrain.clarifyEcho)?SFBrain.clarifyEcho():null;
    const pending=S.brain&&S.brain.eyeDiffPending;
    const root=$('modalRoot');
    const kept=window.SFRemember?SFRemember.html({quiet:!!echo}):'';
    if(!root||(!qs.length&&!echo&&!pending&&!kept))return;
    S.clarify=S.clarify||{};
    S.clarify.lastAskedAt=Date.now();
    save();
    const echoHtml=echo?`<div class="clarify-echo"><div class="m"><b>Remember when</b></div><div class="echo-calligraphy" style="margin:6px 0">${esc(echo.title||'Saved moment')}</div><div class="m">${esc(echo.txt||'')}</div><div class="sf-actions-tight" style="margin-top:8px"><button class="b sm pri" data-a="echokeep" data-id="${esc(echo.id)}">Keep</button><button class="b sm" data-a="echonotuseful" data-id="${esc(echo.id)}">Not useful</button></div></div>`:'';
    const diffHtml=pending?`<div class="clarify-echo"><div class="m"><b>Eye training difficulty</b></div><div class="m">The matrix suggests a larger step: speed ${esc(String(pending.curSpeed))}x → ${esc(String(pending.speed))}x, ball size ${esc(String(pending.curSize))}px → ${esc(String(pending.size))}px. Confirm before this large jump is applied.</div><div class="sf-actions-tight" style="margin-top:8px"><button class="b sm pri" data-a="eyediffyes">Apply increase</button><button class="b sm" data-a="eyediffno">Keep current</button></div></div>`:'';
    root.innerHTML=`<div class="overlay" data-a="clarifyclose"><div class="modal sq-card clarify-modal">
      <div class="pillbar"><h2>Clarify</h2><button class="b sm" data-a="clarifyclose">Close</button></div>
      ${kept}${echoHtml}${diffHtml}
      ${qs.map((q,i)=>`<label class="m"><b>${esc(q.q)}</b><input id="cl_${esc(q.id)}" value="${esc(q.value||'')}" placeholder="${esc(q.hint||'')}"></label>`).join('')||(!echo&&!pending&&!kept?'<div class="m">Nothing else is needed right now.</div>':'')}
      ${qs.length?`<button class="b pri" data-a="clarifysave">Save answers</button>`:''}
    </div></div>`;
  },
  eyediffyes:()=>{
    const p=S.brain&&S.brain.eyeDiffPending;if(!p)return;
    S.brain.policy=S.brain.policy||{};
    S.brain.policy.eyeSpeed=Math.max(0.5,Math.min(2.4,+p.speed||1));
    S.brain.policy.eyeSize=Math.max(12,Math.min(34,+p.size||20));
    eyeSpeed=S.brain.policy.eyeSpeed;eyeSize=S.brain.policy.eyeSize;
    S.brain.eyeDiffPending=null;
    if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('mind',0.9,undefined,{source:'eye-difficulty-confirm',applied:true});
    save();
    const root=$('modalRoot');if(root)root.innerHTML='';
    toast('Eye training difficulty updated');
    render();
  },
  eyediffno:()=>{
    if(S.brain)S.brain.eyeDiffPending=null;
    if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('mind',0.4,undefined,{source:'eye-difficulty-confirm',applied:false});
    save();
    const root=$('modalRoot');if(root)root.innerHTML='';
    render();
  },
  clarifyclose:()=>{const root=$('modalRoot');if(root)root.innerHTML=''},
  clarifysave:()=>{
    const qs=(window.SFBrain&&SFBrain.clarifyQuestions)?SFBrain.clarifyQuestions():[];
    S.clarify=S.clarify||{};
    qs.forEach(q=>{const el=$('cl_'+q.id);if(el)S.clarify[q.id]=val('cl_'+q.id).trim()});
    S.briefing=S.briefing||{};
    S.briefing.preferences=S.briefing.preferences||{};
    if(S.clarify.area){S.briefing.place=S.clarify.area;S.briefing.lat=null;S.briefing.lon=null;S.briefing.daily=null}
    if(S.clarify.job)S.briefing.preferences.currentJob=S.clarify.job;
    if(S.clarify.pay)S.briefing.preferences.currentPay=S.clarify.pay;
    if(S.clarify.role)S.briefing.query=S.clarify.role;
    if(S.clarify.goal&&S.plan){S.plan.goals=S.plan.goals||[];if(!S.plan.goals.some(g=>g&&g.title===S.clarify.goal)){const goal={id:Date.now().toString(36),title:S.clarify.goal,prog:0};S.plan.goals.push(goal);if(typeof placeGoalOnCalendar==='function')placeGoalOnCalendar(goal)}}
    if(typeof syncUndatedToCalendar==='function')syncUndatedToCalendar();
    save();
    const root=$('modalRoot');if(root)root.innerHTML='';
    if(window.SFJobs&&SFJobs.seekDailyJobs)SFJobs.seekDailyJobs(true);
    if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('plan',0.8,undefined,{source:'clarify'});
    S.clarify.lastAskedAt=Date.now();
    toast('Saved');
    render();
  },
  gamelinktog:()=>{
    SFGameLink.setEnabled(!SFGameLink.status().enabled);
    render();
  },
  gamelinksave:()=>{
    const b=new Blob([JSON.stringify(SFGameLink.buildExport())],{type:'application/json'}),u=URL.createObjectURL(b),l=document.createElement('a');
    l.href=u;l.download='study-forge-signals.json';l.click();
    setTimeout(()=>URL.revokeObjectURL(u),1e3);
  },
  gamelinkload:()=>{
    const i=document.createElement('input');i.type='file';i.accept='application/json,.json';
    i.onchange=async()=>{
      const f=i.files&&i.files[0];if(!f)return;
      let ok=false;
      try{ok=f.size<=262144&&SFGameLink.importGame(JSON.parse(await f.text()))}catch(_){}
      toast(ok?'Game data loaded':'That is not a link file from the game');
      render();
    };
    i.click();
  },
  gamecloudjoin:()=>SFGameCloud.connectCode($('gcCode').value).then(r=>{toast(r.message);render()}),
  gamecloudstart:()=>SFGameCloud.connect($('gcRepo').value,$('gcKey').value).then(r=>{toast(r.message);render()}),
  gamecloudnow:()=>SFGameCloud.sync({force:true}).then(ok=>{toast(ok?'Shared through GitHub':SFGameCloud.status().error);render()}),
  gamecloudcopy:()=>navigator.clipboard.writeText(SFGameCloud.code()).then(()=>toast('Code copied. Paste it in the game or on your other device.'),()=>toast('Copy was blocked by the browser')),
  gamecloudleave:()=>{SFGameCloud.disconnect();toast('This device no longer shares with the game through GitHub');render()},
  dljsonl:()=>{
    if(!window.SFBehavior||!SFBehavior.exportTrainingJSONL){toast('JSONL exporter unavailable');return}
    const res=SFBehavior.exportTrainingJSONL();
    window._lastJsonlExport={lines:res.count,bytes:res.jsonl.length,countsByKind:res.countsByKind};
    const b=new Blob([res.jsonl+'\n'],{type:'application/x-ndjson'}),u=URL.createObjectURL(b),l=document.createElement('a');
    l.href=u;l.download='studyforge-training.jsonl';l.click();
    setTimeout(()=>URL.revokeObjectURL(u),1e3);
    toast(`Exported ${res.count} JSONL training record${res.count===1?'':'s'}`);
  },
  dlb:async()=>{try{const obj=(window.SFStorage&&SFStorage.exportBackupObject)?await SFStorage.exportBackupObject():null;if(!obj)throw new Error('Local study history is not fully loaded yet.');const b=new Blob([JSON.stringify(obj)],{type:'application/json'}),u=URL.createObjectURL(b),l=document.createElement('a');l.href=u;l.download='studyforge-backup.json';l.click();setTimeout(()=>URL.revokeObjectURL(u),1e3)}catch(x){if(typeof toast==='function')toast((x&&x.message)||'Backup is unavailable until local study history finishes loading.')}},
  dlenc:async()=>{const pw=val('encPass');if(!pw){if($('bkMsg'))$('bkMsg').innerHTML='<div class="notice err">Enter a password first.</div>';return}try{const obj=(window.SFStorage&&SFStorage.exportBackupObject)?await SFStorage.exportBackupObject():null;if(!obj)throw new Error('Local study history is not fully loaded yet.');const enc=await encryptBackup(JSON.stringify(obj),pw);const b=new Blob([enc],{type:'application/json'}),u=URL.createObjectURL(b),l=document.createElement('a');l.href=u;l.download='studyforge-backup.sfenc';l.click();setTimeout(()=>URL.revokeObjectURL(u),1e3);if($('bkMsg'))$('bkMsg').innerHTML='<div class="notice ok">Encrypted backup downloaded.</div>'}catch(x){if($('bkMsg'))$('bkMsg').innerHTML='<div class="notice err">'+esc((x&&x.message)||'Backup is unavailable until local study history finishes loading.')+'</div>'}},
  macbackup:()=>{if(window.SFDesktopBackup)window.SFDesktopBackup(true)},
  spview:()=>{window._spShowWord=!window._spShowWord;render()},
  finsave:()=>{S.finance=Object.assign({cash:0,invested:0,monthlyBudget:1500,spent:0,savingsGoal:5000,savingsSaved:0,tx:[],cats:{},holdings:[],researchNote:'',tab:'budget'},S.finance||{});S.finance.cash=+$('finCash')?.value||0;if($('finBud'))S.finance.monthlyBudget=+$('finBud').value||1500;if($('finSpent'))S.finance.spent=+$('finSpent').value||0;if($('finInv'))S.finance.invested=+$('finInv').value||0;if($('finSavNow'))S.finance.savingsSaved=+$('finSavNow').value||0;if($('finSavGoal'))S.finance.savingsGoal=+$('finSavGoal').value||5000;S.briefing=S.briefing||{};S.briefing.preferences=S.briefing.preferences||{};if($('finJob'))S.briefing.preferences.currentJob=val('finJob').trim();if($('finPay'))S.briefing.preferences.currentPay=val('finPay').trim();save();toast('Budget saved');render()},
  fintab:t=>{S.finance=S.finance||{};S.finance.tab=t.dataset.v||'budget';save();setRoute('finance',S.finance.tab)},
  finhadd:()=>{const tk=val('hTick').trim().toUpperCase(),sh=+val('hShr'),pr=+val('hPrc');if(!tk||sh<=0||pr<=0)return;S.finance=S.finance||{holdings:[]};S.finance.holdings=S.finance.holdings||[];S.finance.holdings.push({ticker:tk,shares:sh,price:pr});save();render()},
  finhdel:t=>{if(S.finance&&Array.isArray(S.finance.holdings)){S.finance.holdings.splice(+t.dataset.i,1);save();render()}},
  finquotes:async()=>{
    if(!window.SFResearch||!S.finance||!Array.isArray(S.finance.holdings)||!S.finance.holdings.length)return;
    render();
    try{
      const r=await SFResearch.researchQuotes(S.finance.holdings);
      if(r&&Array.isArray(r.data)){
        r.data.forEach(q=>{
          const tk=String(q.ticker||'').toUpperCase();
          const h=S.finance.holdings.find(x=>String(x.ticker||'').toUpperCase()===tk);
          if(h){if(+q.price>0)h.price=+q.price;if(q.note)h.note=String(q.note).slice(0,120)}
        });
        save();toast('Quotes refreshed');
      }
    }catch(e){toast(e.message||'Quote refresh failed')}
    render();
  },
  finresearch:async()=>{if(!window.SFResearch)return;S.finance=S.finance||{holdings:[]};try{const r=await SFResearch.researchInvestments(S.finance.holdings||[]);S.finance.researchNote=r.text;save();render()}catch(e){toast(e.message||'Research failed');render()}},
  // Testing-Only toggle, IBKR Rollout & Emergency Kill Switch / Phone-Breach Lockdown
  togtesttools:()=>{window._sfTestToolsOpen=!window._sfTestToolsOpen;render()},
  afphase:t=>{
    if(!window.SFAutoFund)return;
    const af=SFAutoFund.ensureFundState();
    const p=Math.max(1,Math.min(3,+t.dataset.v||1));
    af.rolloutPhase=p;
    if(p===1){af.broker='paper';af.mode='auto_paper'}
    else if(p===2){af.broker='ibkr';af.mode='approval'}
    else{af.broker='ibkr';af.mode='relay'}
    if(window.SFSecurity)SFSecurity.appendAudit('fund:phase_set',`Rollout Phase ${p} (broker=${af.broker} mode=${af.mode})`);
    save();toast(`IBKR Rollout set to Phase ${p}`);render();
  },
  secpanic:async()=>{
    if(!window.SFSecurity)return;
    if($('panicKeyIn'))localStorage.setItem('sf-panic',val('panicKeyIn').trim());
    if($('unfreezeKeyIn'))localStorage.setItem('sf-unfreeze',val('unfreezeKeyIn').trim());
    await SFSecurity.engageEmergencyKillSwitch('Local PANIC Button','User triggered full host freeze & secret wipe',{fullFreeze:true,wipeSecrets:true});
    if(window.SFCloud&&SFCloud.panic){
      try{
        const remote=await SFCloud.panic({panicKey:localStorage.getItem('sf-panic')||'',revoke:(SFSecurity.getDeviceId&&SFSecurity.getDeviceId())||'',actor:'app'});
        if(remote&&remote.err)toast('Local lockdown on. Remote kill switch: '+remote.err);
      }catch(_){}
    }
    toast('PANIC: Website frozen, Kill Switch engaged, keys wiped');
    render();
  },
  secsetreset:async()=>{
    if(!window.SFSecurity)return;
    try{
      await SFSecurity.setHostResetCode(val('hostResetSet'));
      toast('Host Recovery Code saved (PBKDF2-SHA256 210k)');render();
    }catch(e){toast(e.message||'Could not save recovery code')}
  },
  secunlockhost:async()=>{
    if(!window.SFSecurity)return;
    if($('unfreezeKeyIn'))localStorage.setItem('sf-unfreeze',val('unfreezeKeyIn').trim());
    if($('panicKeyIn'))localStorage.setItem('sf-panic',val('panicKeyIn').trim());
    const res=await SFSecurity.disengageLockdown(val('hostResetIn'));
    if(!res.ok){pinErr=res.msg||'Invalid Host Recovery Code';toast(pinErr);render();return}
    if(window.SFCloud&&SFCloud.unfreeze){
      try{
        const remote=await SFCloud.unfreeze({panicKey:localStorage.getItem('sf-panic')||'',unfreezeKey:localStorage.getItem('sf-unfreeze')||'',actor:'host'});
        const remoteOff=!remote||remote.err==='NO_REMOTE'||(remote.ok&&!remote.killSwitch);
        if(!remoteOff){
          await SFSecurity.engageEmergencyKillSwitch('Remote Kill Switch',(remote&&remote.err)||'Remote kill switch is still on',{fullFreeze:true,wipeSecrets:false});
          pinErr='';
          toast('Remote kill switch is still on. Enter the unfreeze key.');
          render();
          return;
        }
      }catch(_){
        await SFSecurity.engageEmergencyKillSwitch('Remote Kill Switch','Remote kill switch is still on',{fullFreeze:true,wipeSecrets:false});
        toast('Remote kill switch is still on. Enter the unfreeze key.');
        render();
        return;
      }
    }
    pinErr='';toast(res.msg||'Host lockdown cleared');render();
  },
  copygskill:()=>{
    if(!window.SFSecurity||!SFSecurity.getRemoteKillSwitchSnippet)return;
    const code=SFSecurity.getRemoteKillSwitchSnippet();
    try{navigator.clipboard.writeText(code);toast('Copied remote kill-switch notes')}
    catch(_){toast('Kill-switch notes are in Settings')}
  },
  afping:async()=>{
    if(!window.SFAutoFund||!SFAutoFund.checkRelayHealth)return;
    const af=SFAutoFund.ensureFundState();
    if($('afRelay'))af.relayUrl=val('afRelay').trim();
    const res=await SFAutoFund.checkRelayHealth();
    toast(res.msg||(res.ok?'Relay Online':'Relay Offline'));
  },
  // Autonomous Selective Fund & Security Framework actions
  afsave:()=>{
    if(!window.SFAutoFund)return;
    const af=SFAutoFund.ensureFundState();
    if($('afBroker'))af.broker=val('afBroker')||'paper';
    if($('afAcct'))af.ibkrAccount=val('afAcct').trim()||'DU0000000';
    if($('afMode'))af.mode=val('afMode')||'approval';
    if($('afRelay'))af.relayUrl=val('afRelay').trim();
    if($('afMaxOrd'))af.maxOrderAmt=Math.max(10,+val('afMaxOrd')||500);
    if($('afMaxDay'))af.maxDailyAmt=Math.max(af.maxOrderAmt,+val('afMaxDay')||1000);
    if($('afMaxDD'))af.maxDrawdownPct=Math.max(1,Math.min(50,+val('afMaxDD')||12));
    if($('afBand'))af.rebalanceBandPct=Math.max(0.5,Math.min(25,+val('afBand')||4));
    if($('afEnfRes'))af.enforceReserveFloor=!!$('afEnfRes').checked;
    if(window.SFSecurity)SFSecurity.appendAudit('fund:config_saved',`broker=${af.broker} mode=${af.mode} maxOrd=$${af.maxOrderAmt}`);
    save();toast('Autonomous Fund config saved');render();
  },
  afkill:async()=>{
    if(!window.SFAutoFund)return;
    const af=SFAutoFund.ensureFundState();
    af.killSwitch=!af.killSwitch;
    if(window.SFSecurity)await SFSecurity.appendAudit('fund:kill_switch',af.killSwitch?'ENGAGED (all orders halted)':'DISENGAGED (manual reset)');
    save();toast(af.killSwitch?'Kill Switch ENGAGED — all orders halted':'Kill Switch disengaged');render();
  },
  afcycle:async()=>{
    if(!window.SFAutoFund)return;
    const af=SFAutoFund.ensureFundState();
    if($('afBroker'))af.broker=val('afBroker')||af.broker;
    if($('afMode'))af.mode=val('afMode')||af.mode;
    const res=await SFAutoFund.runCycle({executePaper:false});
    save();
    if(!res.ok)toast('Blocked: '+(res.reasons&&res.reasons[0]||'Guardrail halt'));
    else if(res.status==='noop')toast('Portfolio within drift band — 0 orders needed');
    else toast(res.filled?`Executed ${res.filled} paper order(s)`:`Staged ${res.staged} order(s) for review`);
    render();
  },
  afapprove:async t=>{
    if(!window.SFAutoFund)return;
    const res=await SFAutoFund.approveStagedOrder(t.dataset.id);
    save();toast(res.msg||'Order processed');render();
  },
  afreject:t=>{
    if(!window.SFAutoFund)return;
    SFAutoFund.rejectStagedOrder(t.dataset.id);
    save();toast('Order rejected');render();
  },
  afassetadd:()=>{
    if(!window.SFAutoFund)return;
    const af=SFAutoFund.ensureFundState();
    const tk=val('afAddTick').trim().toUpperCase(), cls=val('afAddCls').trim()||'ETF', pct=+val('afAddPct')||0, prc=+val('afAddPrc')||0;
    if(!tk||pct<=0||prc<=0){toast('Enter ticker, target %, and price');return}
    af.sleeve.push({ticker:tk,assetClass:cls,targetPct:pct,price:prc,units:0});
    if(window.SFSecurity)SFSecurity.appendAudit('fund:asset_added',`${tk} (${cls}) ${pct}% @ $${prc}`);
    save();render();
  },
  afassetdel:t=>{
    if(!window.SFAutoFund)return;
    const af=SFAutoFund.ensureFundState();
    const idx=+t.dataset.i;
    if(af.sleeve.length>1&&idx>=0&&idx<af.sleeve.length){
      const rm=af.sleeve.splice(idx,1)[0];
      if(window.SFSecurity)SFSecurity.appendAudit('fund:asset_removed',rm.ticker);
      save();render();
    }else toast('Keep at least 1 asset in sleeve');
  },
  afdeposit:()=>{
    if(!window.SFAutoFund)return;
    const res=SFAutoFund.recordFundingTransfer({method:'Interac e-Transfer -> Broker',amount:+val('afDepAmt'),brokerRef:val('afDepRef').trim()});
    if(!res.ok){toast(res.msg||'Invalid deposit');return}
    save();toast(`Logged non-custodial deposit: $${res.rec.amount.toFixed(2)}`);render();
  },
  vaultunlock:async()=>{
    if(!window.SFSecurity)return;
    try{
      const r=await SFSecurity.unlockVault(val('vaultPass'));
      toast(r.created?'AES-256-GCM Vault created & unlocked':'AES-256-GCM Vault unlocked');
      render();
    }catch(e){toast(e.message||'Unlock failed')}
  },
  vaultlock:()=>{
    if(!window.SFSecurity)return;
    SFSecurity.lockVault();toast('Vault locked (keys cleared from RAM)');render();
  },
  vaultseal:async()=>{
    if(!window.SFSecurity)return;
    try{
      await SFSecurity.sealConnectorSecret(val('vaultKeyName'),val('vaultKeyVal'));
      toast('Secret encrypted in AES-256-GCM Vault');render();
    }catch(e){toast(e.message||'Could not seal secret')}
  },
  secverify:async()=>{
    if(!window.SFSecurity)return;
    const res=await SFSecurity.verifyAuditChain();
    window._lastAuditCheck=res;
    toast(res.valid?`Audit chain VALID (${res.count} links)`:`Audit chain TAMPERED at #${res.brokenAt}`);
    render();
  },
  secharden:async()=>{
    if(!window.SFSecurity)return;
    try{
      const n=await SFSecurity.purgePlaintextKeys();
      toast(n?`Hardened: moved ${n} secret(s) into AES-256-GCM Vault`:'Already hardened — 0 plaintext keys found');
      render();
    }catch(e){toast(e.message||'Hardening failed')}
  }
};

// Deterministic, answer-key-grounded written-answer grading for flashcards.
// Pure function (exported for tests and for the Check Answer button).
function gradeWrittenFlashcardAnswer(card, ansTxt){
  const front=String(card&&card.front||''), back=String(card&&card.back||'').trim();
  const rawAns=String(ansTxt==null?'':ansTxt).trim();
  const cleanCloze=s=>String(s||'').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi,'$1');
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’`]/g,"'").replace(/[^a-z0-9%+'\-\s/.]/g,' ').replace(/\s+/g,' ').trim();
  const stopWords=new Set(['the','and','for','with','that','from','are','this','into','when','then','than','also','have','has','had','will','would','should','could','their','there','which','where','while','about','between','through','due','via','per','near','such','both','each','most','more','less','only','very','upon','onto','its','it','is','be','of','to','in','on','at','by','or','an','as','a','does','did','make','makes','made','cause','causes','more','onto']);
  const synonyms={raise:'increase',raises:'increase',raised:'increase',rising:'increase',rises:'increase',boost:'increase',boosts:'increase',elevate:'increase',elevates:'increase',lower:'decrease',lowers:'decrease',lowered:'decrease',falling:'decrease',falls:'decrease',drop:'decrease',drops:'decrease',reduce:'decrease',reduces:'decrease',retain:'reabsorption',retains:'reabsorption',reabsorb:'reabsorption',reabsorbs:'reabsorption',keep:'reabsorption',keeps:'reabsorption',hold:'reabsorption',holds:'reabsorption',excrete:'excretion',excretes:'excretion',dump:'excretion',dumps:'excretion',eliminate:'excretion',eliminates:'excretion',salt:'sodium',na:'sodium',k:'potassium',kidneys:'kidney'};
  const canon=w=>synonyms[w]||w;
  const stem=w=>w.replace(/(?:ing|tion|sion|ment|ness|ally|ed|es|s)$/,'');
  const phrase=s=>norm(s).replace(/\bget rid of\b/g,'excretion').replace(/\bhold onto\b/g,'reabsorption').replace(/\bhold on to\b/g,'reabsorption').replace(/\btake back\b/g,'reabsorption');
  const extractTerms=s=>{
    const seen=new Set(), list=[];
    phrase(s).split(/[^a-z0-9à-ÿ.%+-]+/).forEach(raw=>{
      const keepPct=/%$/.test(raw)&&/\d/.test(raw);
      const w=canon(raw.replace(/^[.%+-]+|[.%+-]+$/g,'')+(keepPct?'%':''));
      if(!w||stopWords.has(w))return;
      if(w.length<3&&!/\d/.test(w))return;
      if(!seen.has(w)){seen.add(w);list.push(w)}
    });
    return list;
  };
  const editDist1=(a,b)=>{
    if(Math.abs(a.length-b.length)>1)return false;
    let i=0,j=0,d=0;
    while(i<a.length&&j<b.length){
      if(a[i]===b[j]){i++;j++}
      else{if(++d>1)return false;if(a.length>b.length)i++;else if(b.length>a.length)j++;else{i++;j++}}
    }
    return d+(a.length-i)+(b.length-j)<=1;
  };
  const normNum=n=>n.replace(/,/g,'').replace(/^\+/,'');
  const clozeBlanks=[...front.matchAll(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi)].map(m=>String(m[1]).trim()).filter(Boolean);
  const refTxt=(clozeBlanks.length?clozeBlanks.join(' ; '):(back||cleanCloze(front))).trim();
  const ansLow=phrase(rawAns), refLow=phrase(refTxt);
  const refTerms=extractTerms(refTxt), ansTerms=extractTerms(rawAns);
  const ansStems=ansTerms.map(stem);
  const termInAnswer=rt=>{
    if(ansTerms.includes(rt))return 'hit';
    const rs=stem(rt);
    if(rs.length>=4&&ansStems.includes(rs))return 'hit';
    if(rt.length>=5&&ansTerms.some(at=>at.length>=5&&editDist1(rt,at)))return 'near';
    return '';
  };
  let matched=[],nearMatched=[],missing=[];
  if(clozeBlanks.length){
    clozeBlanks.forEach(b=>{
      const bt=extractTerms(b);
      const states=bt.length?bt.map(termInAnswer):[norm(rawAns).includes(norm(b))?'hit':''];
      if(states.every(s=>s==='hit'))matched.push(b);
      else if(states.every(s=>s))nearMatched.push(b);
      else missing.push(b);
    });
  }
  if(!clozeBlanks.length){
    refTerms.forEach(rt=>{
      const st=termInAnswer(rt);
      if(st==='hit')matched.push(rt);
      else if(st==='near')nearMatched.push(rt);
      else missing.push(rt);
    });
    const ansPronoun=/\b(they|them|their|it|its)\b/.test(norm(rawAns));
    if(ansPronoun&&refTerms.length&&missing.length===1&&missing[0]===refTerms[0]&&(matched.length+nearMatched.length)===refTerms.length-1){
      matched.push(missing[0]);
      missing=[];
    }
  }
  // Numeric details: compare as plain numbers so "40" and "40.0" are equal.
  const refNums=(refTxt.match(/-?\d+(?:[.,]\d+)?%?/g)||[]).map(normNum);
  const ansNums=new Set((rawAns.match(/-?\d+(?:[.,]\d+)?%?/g)||[]).map(normNum));
  const missedNums=[...new Set(refNums.filter(n=>{
    if(ansNums.has(n))return false;
    const a=parseFloat(n),hasPct=/%$/.test(n);
    return ![...ansNums].some(x=>{const b=parseFloat(x);return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-9&&hasPct===x.endsWith('%')});
  }))];
  const polarPairs=[
    [/\b(increase[sd]?|rising|rises|raise[sd]?|raising|elevate[sd]?|higher|up|hyper\w*)\b/i,/\b(decrease[sd]?|falling|falls|drop[sd]?|lower(?:s|ed|ing)?|reduc(?:e|es|ed|ing)|down|hypo\w*)\b/i,'increase vs. decrease'],
    [/\b(inhibit[sd]?|block[sd]?|suppress(?:es|ed)?|prevent[sd]?)\b/i,/\b(activate[sd]?|stimulate[sd]?|promote[sd]?|trigger[sd]?)\b/i,'activation vs. inhibition'],
    [/\b(before|prior|pre-?\w+)\b/i,/\b(after|following|post-?\w+)\b/i,'sequence order (before vs. after)'],
    [/\b(not|never|without|unless|absent)\b/i,/\b(always|with|present)\b/i,'negation / condition']
  ];
  const locWord=w=>/^(kidney|kidneys|plasma|blood|body|liver|cell|cells|serum)$/.test(w);
  const polarPhrases=(text,re,rewriteLoc)=>{
    const toks=norm(text).split(/\s+/).filter(Boolean);
    const isPolar=w=>polarPairs.some(([a,b])=>a.test(w)||b.test(w));
    const clauseBreak=w=>/^(while|but|although|whereas|however|then)$/.test(w);
    const prepWord=w=>/^(in|into|from|at|within|inside)$/.test(w);
    const collect=(start,step)=>{
      const groups=[[]];
      for(let j=start;j>=0&&j<toks.length;j+=step){
        if(clauseBreak(toks[j])||isPolar(toks[j]))break;
        if(toks[j]==='and'||toks[j]==='or'){if(step<0)break;if(groups[groups.length-1].length)groups.push([]);continue}
        const c=canon(toks[j].replace(/^[.%+\-]+|[.%+\-]+$/g,''));
        if(c&&!stopWords.has(c)&&c.length>=3)groups[groups.length-1][step<0?'unshift':'push'](c);
      }
      return groups.filter(g=>g.length);
    };
    const phrases=[];
    const processWords=p=>p.filter(w=>/(?:tion|sion|sis|ment)$/.test(w)||/^(loss|uptake|volume|pressure|rate|output|flow|level|levels|release|released|releases)$/.test(w));
    const hasProcess=ps=>ps.some(p=>processWords(p).length);
    toks.forEach((w,i)=>{
      if(!re.test(w))return;
      const after=collect(i+1,1), before=collect(i-1,-1);
      const timing=/^(before|after|prior|following)$/.test(w)||/^pre-?/.test(w)||/^post/.test(w);
      const afterOnlyLoc=after.length>0&&after.every(p=>p.every(locWord));
      const beforeSubstance=before.some(p=>p.some(tok=>!locWord(tok)));
      let prepBeforeLoc=false;
      if(afterOnlyLoc){
        for(let j=i+1;j<toks.length;j++){
          if(clauseBreak(toks[j])||isPolar(toks[j]))break;
          if(prepWord(toks[j])){prepBeforeLoc=true;break}
          const c=canon(toks[j].replace(/^[.%+\-]+|[.%+\-]+$/g,''));
          if(c&&!stopWords.has(c)&&c.length>=3&&!locWord(c))break;
        }
      }
      const use=timing?(after.length?after:before):(rewriteLoc&&afterOnlyLoc&&prepBeforeLoc&&beforeSubstance?before:(hasProcess(after)?after:(!rewriteLoc&&after.length?after:(hasProcess(before)?before:(after.length?after:before)))));
      use.forEach(p=>phrases.push(p));
    });
    return phrases;
  };
  const phraseHead=p=>p[p.length-1];
  const phraseKey=p=>[...p].sort().join(' ');
  const processWords=p=>p.filter(w=>/(?:tion|sion|sis|ment)$/.test(w)||/^(loss|uptake|volume|pressure|rate|output|flow|level|levels|release|released|releases)$/.test(w));
  const phrasesAlign=(refP,ansP)=>ansP.some(ap=>refP.some(rp=>{
    if(phraseKey(ap)===phraseKey(rp))return true;
    const aps=processWords(ap), rps=processWords(rp);
    if(aps.length&&rps.length)return aps.some(w=>rps.includes(w));
    const short=ap.length<=rp.length?ap:rp, long=ap.length<=rp.length?rp:ap;
    const head=phraseHead(long);
    return !!head&&(!locWord(head)||short.every(locWord))&&short.includes(head);
  }));
  const phrasesShare=(refP,ansP)=>ansP.some(ap=>refP.some(rp=>{
    const head=rp[rp.length-1];
    return !!head&&(ap[0]===head||ap[ap.length-1]===head);
  }));
  const inversions=[];
  polarPairs.forEach(([reA,reB,lbl])=>{
    const refA=reA.test(refTxt), refB=reB.test(refTxt), ansA=reA.test(rawAns), ansB=reB.test(rawAns);
    const flipped=(refA&&!refB&&ansB&&!ansA)||(refB&&!refA&&ansA&&!ansB);
    if(!flipped)return;
    const rewriteLoc=lbl.startsWith('increase');
    const refP=refA&&!refB?polarPhrases(refTxt,reA,rewriteLoc):polarPhrases(refTxt,reB,rewriteLoc);
    let ansP=ansB&&!ansA?polarPhrases(rawAns,reB,rewriteLoc):polarPhrases(rawAns,reA,rewriteLoc);
    const ansDecreases=!!(ansB&&!ansA);
    const bareInverts=(ap)=>ap.length>0&&!processWords(ap).length&&ap.some(tok=>(!locWord(tok)||ap.every(locWord))&&refP.some(rp=>{
      if(!rp.includes(tok))return false;
      const procs=processWords(rp);
      const delivered=rp.some(w=>/^(secretion|secreted|secretes|release|released|releases)$/.test(w));
      if(delivered)return true;
      const held=procs.some(w=>/^(reabsorption|retention|uptake|absorption)$/.test(w));
      const lost=procs.some(w=>/^(excretion|loss|secretion|elimination)$/.test(w));
      return ansDecreases?held&&!lost:lost&&!held;
    }));
    if(lbl.startsWith('increase')&&ansP[0]&&!processWords(ansP[0]).length&&!bareInverts(ansP[0])&&!phrasesAlign(refP,[ansP[0]]))ansP=[ansP[0]];
    const seqP=lbl.startsWith('sequence')?ansP.filter((p,i)=>i===0||!p.some(w=>/^(follows|later|then|afterward|afterwards)$/.test(w))):ansP;
    const aligned=lbl.startsWith('sequence')?phrasesShare(refP,seqP):ansP.some(ap=>bareInverts(ap))||phrasesAlign(refP,ansP);
    if(!refP.length||!ansP.length||aligned)inversions.push(lbl);
  });
  const denom=clozeBlanks.length?clozeBlanks.length:Math.max(1,refTerms.length);
  const effHits=clozeBlanks.length?(matched.length+nearMatched.length*0.8):(matched.length+nearMatched.length*0.8);
  let pct=ansLow&&refLow&&ansLow===refLow?100:(ansLow?Math.round((effHits/denom)*100):0);
  pct=Math.max(0,Math.min(100,pct));
  if(!clozeBlanks.length&&ansLow&&refTerms.length){
    const covered=matched.length+nearMatched.length;
    if(covered/refTerms.length>=0.75&&!inversions.length)pct=Math.max(pct,84);
  }
  if(inversions.length)pct=Math.min(pct,45);
  if(missedNums.length&&pct>=82)pct=Math.min(pct,78);
  const verdict=inversions.length
    ?`Directional Inversion Detected (${pct}%)`
    :pct>=82?`Strong Recall (${pct}%)`
    :pct>=50?`Partial Recall (${pct}%)`
    :`Needs Tightening (${pct}%)`;
  const lines=[];
  if(!rawAns){
    const preview=extractTerms(refTxt).slice(0,6).join(', ');
    lines.push(`Answer: ${back||'No saved answer on this card.'}`);
    lines.push(`Key concepts: ${preview||'see answer'}`);
    return {verdict:'Answer',pct:0,matched:[],nearMatched:[],missing:refTerms,inversions:[],missedNums:[],clozeBlanks:clozeBlanks.length,message:lines.join('\n')};
  }
  lines.push(`Verdict: ${verdict} — ${Math.round(effHits)}/${denom} ${clozeBlanks.length?'cloze blank(s)':'core concepts'} captured.`);
  if(matched.length||nearMatched.length)lines.push(`Matched: ${[...matched,...nearMatched.map(w=>w+' (~spelling)')].slice(0,10).join(', ')}`);
  if(inversions.length)lines.push(`Precision Alert: Check polarity/direction on ${inversions.join('; ')}.`);
  if(missedNums.length)lines.push(`Numeric Detail Missed: ${missedNums.join(', ')}`);
  const missedNumSet=new Set(missedNums.map(n=>normNum(n).toLowerCase()));
  const nonNumMissing=missing.filter(m=>!missedNumSet.has(normNum(m).toLowerCase()));
  if(nonNumMissing.length)lines.push(`${clozeBlanks.length?'Missing Blank(s)':'Missing Concepts'}: ${nonNumMissing.slice(0,8).join(', ')}`);
  lines.unshift(`Answer: ${back||'No saved answer on this card.'}`);
  return {verdict,pct,matched,nearMatched,missing:nonNumMissing,inversions,missedNums,clozeBlanks:clozeBlanks.length,message:lines.join('\n')};
}

async function runCardAI(kind){
  if(!curCard)return;
  cardOptOpen=true;
  if(kind==='ex'){
    cardFb=window.SFFeedback?SFFeedback.cardAnswer(curCard,'explain').text:(curCard.aiExplain||curCard.back);
    cardFbKind='explain';
    if(!curCard.aiExplain){curCard.aiExplain=cardFb;save()}
    render();return;
  }
  if(kind==='mn'){
    if(/^Hook \[/.test(String(curCard.aiMnemonic||'')))curCard.aiMnemonic='';
    cardFb=window.SFFeedback?SFFeedback.cardAnswer(curCard,'mnemonic').text:(curCard.aiMnemonic||curCard.back);
    cardFbKind='mnemonic';
    if(!curCard.aiMnemonic){curCard.aiMnemonic=cardFb;save()}
    render();return;
  }
  // Check Answer grades the typed response and shows the saved answer in a small overlay.
  const ansTxt=($('ans')?$('ans').value:cardAns||'').trim();
  cardAns=ansTxt;
  const graded=gradeWrittenFlashcardAnswer(curCard,ansTxt);
  const clozeRef=graded.clozeBlanks>0;
  const inversions=graded.inversions, missedNums=graded.missedNums, nonNumMissing=graded.missing;
  if(window.SFBus){
    SFBus.emit('card:diagnostic',{cardId:curCard.id,course:curCard.course||curCard.deck||'General',unit:curCard.unit||'Unit 1',inversions,missedNums,missingCount:nonNumMissing.length,isCloze:!!clozeRef});
  }
  if((inversions.length||missedNums.length)&&window.SFNoteEngine&&SFNoteEngine.queueMinimalPairCard){
    SFNoteEngine.queueMinimalPairCard(curCard,{inversions,missedNums});
  }
  S.brain=S.brain||{};
  S.brain.answerGrades=S.brain.answerGrades||{n:0,sum:0};
  S.brain.answerGrades.n+=1;
  S.brain.answerGrades.sum+=graded.pct||0;
  if(curCard&&curCard.genAngle&&window.SFNoteEngine&&SFNoteEngine.rateGeneratedCard)SFNoteEngine.rateGeneratedCard(curCard,graded.pct>=70?'good':'bad',1);
  if(window.SFNeuralNet&&SFNeuralNet.trainStep)SFNeuralNet.trainStep('study',Math.max(0.15,(graded.pct||0)/100),undefined,{source:'answer-grade',recallY:(graded.pct||0)/100});
  save();
  cardFb='';
  const noteBits=[];
  if(nonNumMissing.length)noteBits.push(`Still missing: ${nonNumMissing.slice(0,6).join(', ')}`);
  if(missedNums.length)noteBits.push(`Numbers to check: ${missedNums.join(', ')}`);
  cardCheckResult={verdict:graded.verdict,pct:graded.pct,mine:ansTxt,saved:curCard.back||'',note:noteBits.join(' · ')};
  cardCheckOpen=true;
  render();
  renderModal();
}
function generateFlashcardAnswer(card){
  const front=String(card&&card.front||'').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi,'$1').trim();
  const back=String(card&&card.back||'').trim();
  const terms=front.toLowerCase().replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>3).slice(0,6);
  const related=[];
  (S.cards||[]).forEach(c=>{
    if(!c||c===card||!c.back)return;
    const hay=(String(c.front||'')+' '+String(c.back||'')).toLowerCase();
    if(terms.some(t=>hay.includes(t)))related.push(String(c.back).trim());
  });
  (S.lib||[]).concat(S.docs||[]).forEach(d=>{
    const body=String(d&& (d.body||d.text)||'');
    if(body&&terms.some(t=>body.toLowerCase().includes(t)))related.push(body.replace(/\s+/g,' ').trim().slice(0,180));
  });
  ((S.mind&&S.mind.journal)||[]).slice(-8).forEach(j=>{
    const txt=String(j&&j.txt||'');
    if(txt&&terms.some(t=>txt.toLowerCase().includes(t)))related.push(txt.replace(/\s+/g,' ').trim().slice(0,140));
  });
  const explain=window.SFBrain&&SFBrain.buildOfflineCardExplain?SFBrain.buildOfflineCardExplain(card):'';
  const core=back||related[0]||'';
  if(!core)return explain||`A direct answer to “${front||'this question'}” is not in the saved notes yet.`;
  const extra=related.filter(x=>x&&x!==core).slice(0,2);
  return [core,explain,extra.length?('Related: '+extra.join(' ')):'',].filter(Boolean).join(' ');
}

// Rating bars for answers whose text lives in view state.
function cardFbBar(){
  const c=curCard;
  if(!window.SFFeedback||!c||!cardFbKind)return '';
  return SFFeedback.bar('card',SFFeedback.cardOpts(c,cardFbKind,cardFb,t=>{if(curCard===c)cardFb=t}));
}
function recapBar(){
  if(!window.SFFeedback||!recapTxt)return '';
  return SFFeedback.bar('recap',{id:'recap',surface:'recap',text:recapTxt,task:recapTask,versions:()=>({short:recapOffline('short'),steps:recapOffline('steps')}),onPick:t=>{recapTxt=t}});
}
function recapOffline(fmt){
  const W=S.words||[],rows=[['Journal entries',S.mind.journal.length],['Cards',S.cards.length],['Words mastered',`${W.filter(w=>w.lvl==4).length}/${W.length}`]].concat((S.plan.goals||[]).slice(0,6).map(g=>[g.title,(+g.prog||0)+'%']));
  return fmt==='steps'?rows.map(([k,v])=>`- ${k}: ${v}`).join('\n'):rows.map(([k,v])=>`${k}: ${v}`).join(', ');
}
function labGradeBar(L){
  if(!window.SFFeedback||!labGradeRes)return '';
  const miss=L.steps.filter((_,i)=>labAudit[i]!=='ok');
  return SFFeedback.bar('labgrade',{id:'labgrade:'+labStartedTs,surface:'debrief',topics:SFFeedback.topicWords(L.title),text:labGradeRes,task:labGradeTask,
    versions:()=>miss.length?{short:`Look again at: ${miss[0]}`,steps:miss.slice(0,5).map((s,i)=>`${i+1}. ${s}`).join('\n')}:{},onPick:t=>{labGradeRes=t}});
}
function labDebriefBar(L){
  const i=labDebrief.length-1,m=labDebrief[i],q=labDebrief[i-1];
  if(!window.SFFeedback||!m||m.r!=='a')return '';
  return SFFeedback.bar('labdeb',{id:'labdeb:'+labStartedTs+':'+i,surface:'debrief',topics:SFFeedback.topicWords(L.title),text:m.t,fmt:m.f,task:q?labDebriefTask(L,q.t):'',
    versions:()=>q?labDebriefOffline(L,q.t):{},onPick:(t,f)=>{m.t=t;m.f=f}});
}
function labDebriefTask(L,q){
  return `Nursing lab debrief follow-up for "${L.title}". Rubric: ${L.steps.join('; ')}. Previous feedback: ${labGradeRes.slice(0,500)}. Student asks: "${q}". Reply concisely as a supportive clinical preceptor (<95 words).`;
}
function labDebriefOffline(L,q){
  const ql=String(q).toLowerCase();
  const hit=L.steps.findIndex(s=>s.toLowerCase().split(/\W+/).filter(w=>w.length>4).some(w=>ql.includes(w)));
  const at=Math.max(0,hit>=0?hit:L.steps.findIndex((_,i)=>labAudit[i]!=='ok'));
  if(/border|touch|glove|steril|waist|drop/.test(ql))return {
    short:'If sterility is compromised (including the 1-inch outer border or hands dropping below waist), stop, verbalize the breach, discard contaminated supply, and restart with fresh sterile field/gloves.',
    steps:'1. Stop as soon as sterility is in doubt. The 1-inch outer border and hands below the waist both count.\n2. Say the breach out loud.\n3. Discard the contaminated supplies.\n4. Restart with a fresh sterile field and gloves.'
  };
  const near=L.steps.slice(Math.max(0,at-1),at+2),out={short:`For "${L.title}", anchor on: "${L.steps[at]}".${L.verbal[0]?` Required verbal check: "${L.verbal[0]}".`:''}`};
  if(near.length>1)out.steps=near.map((x,i)=>`${i+1}. ${x}${Math.max(0,at-1)+i===at?' (this one)':''}`).join('\n');
  return out;
}

function startSpeechRecognizer({lang,continuous=false,interimResults=false,maxAlternatives=1,onAssign,onResult,onError,onEnd}){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR)return false;
  const altLang=lang==='fr-CA'?'fr-FR':lang==='en-CA'?'en-US':'';
  let triedAlt=false, cur=null;
  const launch=useLang=>{
    const r=new SR();
    cur=r;
    if(onAssign)onAssign(r);
    r.lang=useLang;
    r.continuous=continuous;
    r.interimResults=interimResults;
    r.maxAlternatives=maxAlternatives;
    r.onresult=ev=>{if(r===cur&&onResult)onResult(ev,r)};
    r.onerror=ev=>{
      if(r!==cur)return;
      if(!triedAlt&&altLang&&ev&&ev.error==='language-not-supported'){
        triedAlt=true;cur=null;
        try{r.abort()}catch(_){}
        launch(altLang);
        return;
      }
      if(onError)onError(ev,r);
    };
    r.onend=()=>{if(r===cur&&onEnd)onEnd(r)};
    try{r.start()}catch(x){if(r===cur&&onError)onError({error:'start-failed',cause:x},r)}
  };
  launch(lang);
  return true;
}

async function runSpeakCheck(mode){
  spStep=mode;
  if(S.tts.hearMode=='hd'&&hasGeminiKey()&&!hasOllama()){
    if(spListening){
      spListening=false;spRes='Grading with AI HD Ear…';render();
      const aud=await stopHDEar();
      if(aud){
        try{
          const r=await askGemini(`The user was asked to ${mode=='say'?'pronounce':'spell aloud'} the word "${spCur.word}" (${spLang}). Listen to the audio and reply in 1 concise encouraging sentence saying if it was correct.`,{partsExtra:[{inlineData:{mimeType:aud.mime,data:aud.data}}]});
          spRes=r.text;
          const ok=/correct|clear|great|bien|bravo/i.test(r.text);
          updateWordMetric(spCur.word,mode=='say'?'r':'w',ok?92:25);
          if(mode=='spell')speakText(r.text,spLang);
        }catch(x){spRes='AI HD Ear error.'}
      }
      render();return;
    }
    try{await startHDEar();spListening=true;spRes='Recording with AI HD Ear… tap again to grade.';render()}catch(x){spRes='Mic permission denied.';render()}
    return;
  }
  // If already listening, stop cleanly instead of starting a second recognizer (prevents iPad Safari freeze)
  if(spListening){
    stopAllRec();
    spListening=false;
    if(!spRes||/Listening/i.test(spRes))spRes='Stopped listening.';
    render();
    return;
  }
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){spRes='Speech recognition unavailable on this browser. Switch to AI HD Ear in Settings.';render();return}
  stopAllRec();
  let done=false;
  spListening=true;spRes='Listening… tap again to stop.';
  const finish=()=>{if(done)return;done=true;clearTimeout(guard);spListening=false;spRec=null};
  const guard=setTimeout(()=>{if(!done){try{if(spRec)spRec.abort()}catch(_){}finish();spRes='Listening timed out — tap to try again.';render()}},12000);
  render();
  startSpeechRecognizer({
    lang:spLang=='fr'?'fr-CA':'en-US',interimResults:false,maxAlternatives:1,
    onAssign:r=>{spRec=r},
    onResult:ev=>{
      const heard=((ev.results&&ev.results[0]&&ev.results[0][0])?ev.results[0][0].transcript:'').trim();
      finish();
      if(!heard){spRes='Did not catch that — try again.';render();return}
      const tgt=normWord(spCur.word),ok=normWord(heard).includes(tgt);
      updateWordMetric(spCur.word,mode=='say'?'r':'w',ok?92:25);
      if(mode=='spell'){S.mind.spellStats.tot++;if(ok)S.mind.spellStats.ok++;const sp=tgt.toUpperCase().split('').join(', ');spRes=ok?`Correct! ${sp} spells ${spCur.word}.`:`Heard “${heard}”. Correct: ${sp}.`;speakText(spRes,spLang)}
      else spRes=ok?`Heard “${heard}” — clear!`:`Heard “${heard}”. Try again.`;
      save();render();
    },
    onError:ev=>{finish();spRes=ev&&ev.error==='start-failed'?'Could not start mic. Check Safari microphone permissions.':'Mic error ('+((ev&&ev.error)||'unavailable')+'). Tap to retry.';render()},
    onEnd:()=>{if(!done){finish();render()}}
  });
}

document.addEventListener('click',async e=>{
  if(e.target.classList&&e.target.classList.contains('overlay')){
    if(e.target.closest('#modalRoot')){
      pendingGoal=null;pendingReflect=null;previewDeckKey='';interleaveModalOpen=false;cardCheckOpen=false;cardCheckResult=null;bookStatsPeek=false;echoPeekOpen=false;
      renderModal();
    }else if(e.target.parentElement===document.body)e.target.remove();
    return;
  }
  const t=e.target.closest('[data-a]');if(!t||t.disabled)return;
  const a=t.dataset.a,an=$('ans');if(an)cardAns=an.value;
  if($('whyIn'))whyNote=$('whyIn').value;
  if(t.dataset.closepv)previewDeckKey='';
  const fn=ACTIONS[a];
  if(fn)await fn(t,e);
  if(previewDeckKey||interleaveModalOpen||cardCheckOpen||bookStatsPeek||echoPeekOpen)renderModal();
});

// Word Hunt fluid pointer swipe
let wCommitT=null, wBackAt=0;
function whTileAt(x,y){
  const wrap=$('whWrap');if(!wrap)return null;
  const tiles=[...wrap.querySelectorAll('.wt')];
  let best=null,bestD=1e9;
  tiles.forEach(t=>{
    const r=t.getBoundingClientRect();
    const cx=r.left+r.width/2,cy=r.top+r.height/2;
    const d=Math.hypot(x-cx,y-cy);
    const reach=Math.max(r.width,r.height)*0.72;
    if(d<=reach&&d<bestD){best=t;bestD=d}
  });
  return best;
}
function flushWordHuntCommit(){
  if(wCommitT){clearTimeout(wCommitT);wCommitT=null}
  if(wdrag)return;
  if(wh&&!wh.over&&wh.path&&wh.path.length&&typeof wordCommit==='function')wordCommit();
}
document.addEventListener('pointerdown',e=>{
  const t=e.target.closest('.wt')||whTileAt(e.clientX,e.clientY);if(!t||!wh||wh.over)return;
  e.preventDefault();
  flushWordHuntCommit();
  wdrag=true;wh.path=[+t.dataset.wi];wBackAt=0;wSync();
});
document.addEventListener('pointermove',e=>{
  if(!wdrag||!wh||wh.over)return;
  const t=whTileAt(e.clientX,e.clientY);if(!t)return;
  const i=+t.dataset.wi,p=wh.path,last=p[p.length-1];
  if(i===last)return;
  if(p.length>1&&p[p.length-2]===i){
    const prev=document.querySelector(`.wt[data-wi="${i}"]`),cur=document.querySelector(`.wt[data-wi="${last}"]`);
    if(prev&&cur){
      const pr=prev.getBoundingClientRect(),cr=cur.getBoundingClientRect();
      const dPrev=Math.hypot(e.clientX-(pr.left+pr.width/2),e.clientY-(pr.top+pr.height/2));
      const dCur=Math.hypot(e.clientX-(cr.left+cr.width/2),e.clientY-(cr.top+cr.height/2));
      if(dPrev+6<dCur){
        if(!wBackAt)wBackAt=Date.now();
        if(Date.now()-wBackAt>140){p.pop();wBackAt=0;wSync()}
      }else wBackAt=0;
    }
    return;
  }
  wBackAt=0;
  if(!p.includes(i)&&wAdj(last,i)){p.push(i);wSync()}
});
document.addEventListener('pointerup',()=>{
  if(!wdrag)return;
  wdrag=false;
  if(wCommitT)clearTimeout(wCommitT);
  wCommitT=setTimeout(()=>{wCommitT=null;if(!wdrag)wordCommit()},180);
});
document.addEventListener('pointercancel',()=>{
  if(!wdrag)return;
  wdrag=false;
  if(wCommitT)clearTimeout(wCommitT);
  wCommitT=setTimeout(()=>{wCommitT=null;if(!wdrag)wordCommit()},180);
});

// Eye Training, Reader & Anki Add Card keyboard shortcuts
document.addEventListener('keydown',e=>{
  if(sec==='study'&&sub==='labs'&&labVerifyOpen&&!labSubmitted&&e.target.id==='labTypeIn'&&(e.metaKey||e.ctrlKey)&&e.key==='Enter'){
    e.preventDefault();ACTIONS.labsubmit();return;
  }
  if(sec==='read'&&cd&&typeof touchReaderActivity==='function')touchReaderActivity();
  if((sec==='study'&&sub==='import')&&e.target.id==='f'&&(e.metaKey||e.ctrlKey)&&e.shiftKey&&(e.key==='c'||e.key==='C')){
    e.preventDefault();ACTIONS.clozewrap();return;
  }
  if((sec==='study'&&sub==='import')&&(e.target.id==='f'||e.target.id==='b')&&(e.metaKey||e.ctrlKey)&&e.key==='Enter'){
    e.preventDefault();ACTIONS.add();return;
  }
  if(e.code=='Space'&&sec=='mind'&&sub=='eye'&&eyeRunning&&eyeMode=='peripheral'){e.preventDefault();if(performance.now()<=eyeFlashUntil&&!eyeFlashHit){eyeHits++;eyeFlashHit=true;eyeFlashUntil=0}return}
  if(sec=='read'&&cd&&!isTyping()){
    if(e.key=='Escape'){
      if(rQuickMode){rQuickMode='';render()}
      else if(rHlOpen){rHlOpen=false;render()}
      else if(rsOpen){rsOpen=false;render()}
      else if(readerFs&&!readerChrome){readerChrome=true;render()}
      else if(readerFs){readerFs=false;exitNativeFs();render()}
    }else if(e.key=='ArrowRight'&&cd.pos<cd.n-1){
      e.preventDefault();recordPagePace(cd,cd.pos);stopTTS();rSpk=false;cd.pos++;save();render();const sc=$('readerScroll');if(sc)sc.scrollTop=0;
    }else if(e.key=='ArrowLeft'&&cd.pos>0){
      e.preventDefault();recordPagePace(cd,cd.pos);stopTTS();rSpk=false;cd.pos--;save();render();const sc=$('readerScroll');if(sc)sc.scrollTop=0;
    }else if((e.key=='f'||e.key=='F')&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
      readerFs=!readerFs;if(readerFs)readerChrome=true;else exitNativeFs();render();
    }
  }
});

// Background clock intentionally silent (no visible timer displayed in Flashcard Review or Labs)
setInterval(()=>{
  // Reserved for silent background metrics sync if needed
},5000);

// Live library search + Reader activity & smooth auto-hide header on scroll
let _lastRScrollY=0;
document.addEventListener('input',e=>{
  if(e.target.id==='libSearch'){libQuery=e.target.value;render(true)}
  else if(e.target.id==='impProg'){prefillProg=e.target.value.trim()}
  else if(e.target.id==='impYear'){prefillYear=e.target.value.trim()}
  else if(e.target.id==='impCrs'){prefillCourse=e.target.value.trim()}
  else if(e.target.id==='impUnit'){prefillUnit=e.target.value.trim()}
  else if(e.target.id==='revSearch'){reviewQuery=e.target.value;render(true)}
  else if(e.target.id==='ntcText'){ntcTextDraft=e.target.value}
  else if(e.target.id==='labTypeIn'){labTyped=e.target.value}
  else if(e.target.id==='ans'){cardAns=e.target.value;if(window.SFBehavior&&SFBehavior.noteAnswerInput)SFBehavior.noteAnswerInput(e.target.value.length)}
},{passive:true});
document.addEventListener('scroll',e=>{
  const sc=e.target;
  if(sc&&sc.id==='noteReaderScroll'&&cd&&sec==='study'&&sub==='notes'){
    const frames=sc.querySelectorAll('[data-page]');
    if(frames.length){
      const mid=sc.scrollTop+sc.clientHeight*0.35;
      let curP=cd.pos||0;
      for(let i=0;i<frames.length;i++){
        if(frames[i].offsetTop<=mid)curP=Math.max(0,(+frames[i].dataset.page||1)-1);
      }
      if(curP!==cd.pos){
        cd.pos=curP;
        const st=$('notePageStat');
        if(st)st.textContent=` · Page ${curP+1}/${cd.n}`;
        save();
      }
    }
    return;
  }
  if(sec==='read'&&cd){
    if(typeof touchReaderActivity==='function')touchReaderActivity();
    if(sc&&sc.id==='readerScroll'&&readerFs&&readerChrome){
      const fsEl=sc.closest('.reader-fs');
      if(fsEl){
        const panelOpen=!!(rsOpen||rHlOpen||rToolsOpen||rQuickMode);
        const y=sc.scrollTop, dy=y-_lastRScrollY;
        const nearEnd=(sc.scrollHeight-y-sc.clientHeight)<36;
        if(panelOpen||y<28||dy<-10||nearEnd)fsEl.classList.remove('chrome-auto-hidden');
        else if(dy>14&&y>48)fsEl.classList.add('chrome-auto-hidden');
        _lastRScrollY=y;
      }
    }
  }
},{capture:true,passive:true});
document.addEventListener('pointerdown',e=>{
  if(sec==='read'&&cd){
    if(typeof touchReaderActivity==='function')touchReaderActivity();
    const fsEl=document.querySelector('.reader-fs.chrome-auto-hidden');
    if(fsEl&&e.clientY<72)fsEl.classList.remove('chrome-auto-hidden');
  }
},{passive:true});
document.addEventListener('mousemove',e=>{
  if(sec==='read'&&cd&&readerFs&&e.clientY<58){
    const fsEl=document.querySelector('.reader-fs.chrome-auto-hidden');
    if(fsEl)fsEl.classList.remove('chrome-auto-hidden');
  }
},{passive:true});

// Change event delegation
document.addEventListener('change',async e=>{
  const id=e.target.id;
  if(id==='gpaTranscriptFile'&&e.target.files&&e.target.files[0]){
    const file=e.target.files[0];e.target.value='';
    try{
      if(!window.SFProgramReference)throw new Error('Program reference is not loaded.');
      const isText=/\.txt$/i.test(file.name||'')||/^text\/plain$/i.test(file.type||'');
      const tr=isText?SFProgramReference.parseTranscriptText(await file.text(),file.name):await SFProgramReference.readPdf(file);
      const selected=val('gpaProgramSel');
      if(selected){tr.programCode=selected;const p=SFProgramReference.findProgram(selected);if(p)tr.programName=p.name}
      tr.id=rid();
      tr.suggestions=tr.courses.filter(c=>!((S.studyUnits||[]).some(u=>(u.program||'').toLowerCase()===(tr.programName||'').toLowerCase()&&(u.course||'').toLowerCase()===(c.name||'').toLowerCase()))).map(c=>Object.assign({},c));
      if(!Array.isArray(S.plan.transcripts))S.plan.transcripts=[];
      S.plan.transcripts.push(tr);
      save();
      toast(`New GPA saved for ${tr.programName||'program'}: ${tr.gpa==null?'no graded courses':tr.gpa.toFixed(2)+' / 4.0'} · ${tr.suggestions.length} class suggestion${tr.suggestions.length===1?'':'s'} await approval`);
      render();
    }catch(err){toast('Transcript import failed: '+(err.message||err))}
  }
  else if(id=='afBroker'||id=='afMode'){
    if(window.SFAutoFund){
      const af=SFAutoFund.ensureFundState();
      if(id=='afBroker')af.broker=e.target.value||'paper';
      if(id=='afMode')af.mode=e.target.value||'approval';
      save();render();
    }
  }
  else if(id=='themeSel'){themeMode=e.target.value;try{localStorage.setItem('sf-theme',themeMode)}catch(x){}applyTheme()}
  else if(id=='companionSel'){S.me=S.me||{};S.me.companion=/^(adhd|general|study)$/.test(e.target.value)?e.target.value:'adhd';save();toast('Journal companion updated')}
  else if(id=='fontSel'){appFont=e.target.value;try{localStorage.setItem('sf-font',appFont)}catch(x){}applyFont()}
  else if(id=='impFile'&&e.target.files.length){
    const files=Array.from(e.target.files);e.target.value='';
    await runImport(files,'');
  }
  else if(id=='cardRules'){S.cardRules=e.target.value.trim();save()}
  else if(id=='noteFile'&&e.target.files[0]){
    const file=e.target.files[0];
    const txt=await file.text();
    if($('nt')&&!val('nt').trim())$('nt').value=file.name.replace(/\.\w+$/,'');
    if($('noteBody'))$('noteBody').value=txt;
    toast('Loaded '+file.name);
  }
  else if(id=='aiEng'){cfg.engine=e.target.value;try{localStorage.setItem('sf-ai',JSON.stringify(cfg))}catch(x){}render()}
  else if(id=='ttsEng'){S.tts.engine=e.target.value;save()}
  else if(id=='gemEn'){S.tts.gemEn=e.target.value;save()}
  else if(id=='gemFr'){S.tts.gemFr=e.target.value;save()}
  else if(id=='ttsMod'){S.tts.ttsModel=e.target.value.trim();save()}
  else if(id=='ttsEn'){S.tts.enVoice=e.target.value;save()}
  else if(id=='ttsFr'){S.tts.frVoice=e.target.value;save()}
  else if(id=='ttsAutoLang'){S.tts.autoLang=!!e.target.checked;save()}
  else if(id=='ttsRate'||id=='rTtsRate'){S.tts.rate=+e.target.value;save();render()}
  else if(id=='hearMode'){S.tts.hearMode=e.target.value;save()}
  else if(id=='jEchoChk'){jEchoOn=e.target.checked;render()}
  else if(id=='jPaperIn'&&e.target.files[0]){
    const b64=await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(e.target.files[0])});
    jPaperBusy=true;jPaperRes='';render();
    if(hasGeminiKey()){
      try{
        jPaperRes=(await askGemini(`Transcribe this handwritten journal page briefly, then offer a warm, grounded Second Opinion (<100 words) connecting it to the user's growth.`,{partsExtra:[{inlineData:{mimeType:'image/jpeg',data:b64}}]})).text;
        S.mind.journal.push({id:rid(),d:logicalDay(),tag:'Paper Upload',txt:'[Handwritten Journal Page]',ai:jPaperRes});
        save();emitJournal({d:logicalDay(),tag:'Paper Upload'});
      }catch(x){jPaperRes='Vision error: '+x.message}
    }else jPaperRes='Add your Gemini API key in Settings → AI & Voice to transcribe & get a Second Opinion on handwritten pages.';
    jPaperBusy=false;render();
  }
  else if(id=='wlang'){S.mind.wlang=e.target.value;save();if(wh&&!wh.over){wh.all=wSolve(wh.g,wh.planted);wh.allSet=new Set(wh.all)}render()}
  else if(id=='spLangSel'){spLang=e.target.value;pickSpellWord();render()}
  else if(id=='rcSrcSel'){rcSrc=e.target.value;rcReport=null;if(rcSrc.startsWith('builtin:')){const b=BUILTIN_PASS[+rcSrc.split(':')[1]];rcText=b.text;rcLang=b.lang}else if(rcSrc.startsWith('lib:')){const d=S.lib.find(x=>x.id==rcSrc.slice(4));if(!d)return;const pgs=(await tget(d.id))||[];rcText=(pgs[d.pos]||'').slice(0,520)}render()}
  else if(id=='eSpdR'){eyeSpeed=+e.target.value;if(S.brain&&S.brain.policy)S.brain.policy.eyeSpeed=eyeSpeed;save();render()}
  else if(id=='eSzR'){eyeSize=+e.target.value;if(S.brain&&S.brain.policy)S.brain.policy.eyeSize=eyeSize;save();render()}
  else if(id=='rf'&&e.target.files[0]){
    const files=Array.from(e.target.files);e.target.value='';
    await runImport(files,'');
    toast(rMsg);
  }
  else if(id=='ntcNoteSel'){
    ntcNoteId=e.target.value||'';
    if(ntcNoteId.startsWith('lib:')){
      const d=(S.lib||[]).find(x=>x.id===ntcNoteId.slice(4));
      if(d){
        const pgs=(await tget(d.id))||[];
        ntcTextDraft=pgs.join('\n\n').slice(0,4000);
        if(d.program)prefillProg=d.program;
        if(d.year)prefillYear=d.year;
        if(d.course)prefillCourse=d.course;
        if(d.unit)prefillUnit=d.unit;
      }
    }else if(ntcNoteId.startsWith('doc:')){
      const d=(S.docs||[]).find(x=>x.id===ntcNoteId.slice(4));
      if(d&&d.body)ntcTextDraft=String(d.body).slice(0,4000);
    }
    render();
  }
  else if(id=='labChartIn'&&e.target.files[0]){
    const f=e.target.files[0];
    try{
      let lab=null;
      if(/\.json$/i.test(f.name)){
        const parsed=JSON.parse(await f.text());
        lab={id:rid(),title:parsed.title||f.name.replace(/\.json$/i,''),chart:parsed.chart||parsed,scenario:parsed.scenario||parsed.hpi||'Uploaded patient chart',steps:Array.isArray(parsed.steps)&&parsed.steps.length?parsed.steps:['Perform hand hygiene & verify patient ID','Complete focused assessment','Document & escalate findings'],verbal:Array.isArray(parsed.verbal)&&parsed.verbal.length?parsed.verbal:['Confirm patient name & allergies','Explain plan in plain language']};
      }else if(/\.(txt|md)$/i.test(f.name)){
        const txt=await f.text();
        lab={id:rid(),title:f.name.replace(/\.\w+$/,''),chart:{patientName:'Uploaded Chart',ageSex:'—',mrn:'FILE',allergies:'Verify in chart',dx:f.name.replace(/\.\w+$/,''),vitals:'See notes',orders:'See notes',hpi:txt.slice(0,900)},scenario:txt.slice(0,300),steps:['Verify patient identity & allergies','Perform focused assessment','Review orders & safety checks','Document care & response'],verbal:['Introduce self & explain assessment','Verify patient understanding']};
      }else{
        lab={id:rid(),title:f.name.replace(/\.\w+$/,''),chart:{patientName:'Uploaded File Chart',ageSex:'—',mrn:'ATTACH',allergies:'Verify in attachment',dx:f.name,vitals:'Verify in attachment',orders:'Verify in attachment',hpi:`Attached file: ${f.name} (${Math.round(f.size/1024)} KB)`},scenario:`Review uploaded patient chart: ${f.name}`,steps:['Verify patient identity & allergies','Review chart findings','Perform focused intervention','Document & evaluate response'],verbal:['State patient identifiers','Summarize priority findings']};
      }
      S.labs.push(lab);save();toast('Uploaded patient chart: '+lab.title);render();
    }catch(err){toast('Could not parse chart: '+(err.message||err))}
  }
  else if(e.target.dataset.gltemp){
    const g=S.plan.goals.find(x=>x.id==e.target.dataset.gltemp);
    if(g){
      g.temporality=e.target.value.trim();
      if(!g.temporality)g.date='';
      else{
        const tp=window.SFBrain&&SFBrain.parseTemporality?SFBrain.parseTemporality(g.temporality,logicalDay()):null;
        if(tp&&tp.date)g.date=tp.date;
      }
      if(typeof placeGoalOnCalendar==='function')placeGoalOnCalendar(g);
      save();if(window.SFBus)SFBus.emit('goal:updated',{id:g.id});render();
    }
  }
  else if(id=='rj'){recordPagePace(cd,cd.pos);stopTTS();cd.pos=+e.target.value-1;save();render()}
  else if(e.target.dataset.k){const k=e.target.dataset.k;S.rd[k]=e.target.type=='range'?+e.target.value:e.target.value;save();render()}
  else if(e.target.dataset.hfilt){const hf=e.target.dataset.hfilt;if(hf=='prog'){fProg=e.target.value;fYear='All';fCourse='All';fUnit='All'}else if(hf=='year'){fYear=e.target.value;fCourse='All';fUnit='All'}else if(hf=='course'){fCourse=e.target.value;fUnit='All'}else fUnit=e.target.value;interleaveMode=false;curCard=null;qz=null;mt=null;render()}
  else if(e.target.dataset.revfilt){
    const rf=e.target.dataset.revfilt;
    if(rf=='prog'){fProg=e.target.value;fYear='All';fCourse='All';fUnit='All'}
    else if(rf=='year'){fYear=e.target.value;fCourse='All';fUnit='All'}
    else if(rf=='course'){fCourse=e.target.value;fUnit='All'}
    else fUnit=e.target.value||'All';
    revScopeChosen=selectedDeckKeys.length>0||(fProg!=='All'||fYear!=='All'||fCourse!=='All');
    revPracticeAll=false;interleaveMode=false;deck='All';curCard=null;qz=null;mt=null;render();
  }
  else if(e.target.dataset.qmfilt){
    const qf=e.target.dataset.qmfilt;
    if(qf=='prog'){fProg=e.target.value;fYear='All';fCourse='All';fUnit='All'}
    else if(qf=='year'){fYear=e.target.value;fCourse='All';fUnit='All'}
    else if(qf=='course'){fCourse=e.target.value;fUnit='All'}
    else fUnit=e.target.value||'All';
    qz=null;mt=null;render();
  }
  else if(e.target.dataset.libfilt){
    const lf=e.target.dataset.libfilt;
    if(lf=='prog'){fProg=e.target.value;fYear='All';fCourse='All';fUnit='All'}
    else if(lf=='year'){fYear=e.target.value;fCourse='All';fUnit='All'}
    else if(lf=='course'){fCourse=e.target.value;fUnit='All'}
    else fUnit=e.target.value||'All';
    render();
  }
  else if(e.target.dataset.a=='deck'){deck=e.target.value;curCard=null;qz=null;mt=null;render()}
  else if(id=='molSel'){anatMol=e.target.value;anatSelected=null;render()}
  else if(id=='atomSel'){anatAtom=e.target.value;anatSelected=null;render()}
  else if(id=='v3Spd'){anatSpeed=+e.target.value;render()}
  else if(id=='v3Morph'){anatMorph=+e.target.value;if(window.SFReal)SFReal.look()}
  else if(id=='v3Scale'){anatScale=+e.target.value;if(window.SFReal)SFReal.look()}
  else if(id=='v3Tint'){anatTint=e.target.value;if(window.SFReal)SFReal.look()}
  else if(e.target.dataset.kinetic){labKinetic[e.target.dataset.kinetic]=e.target.checked}
  else if(id=='echoPhotoIn'&&e.target.files&&e.target.files.length){
    S.mind.photos=Array.isArray(S.mind.photos)?S.mind.photos:[];
    for(const f of Array.from(e.target.files).slice(0,8)){
      const b64=await new Promise(ok=>{
        const img=new Image(), url=URL.createObjectURL(f);
        img.onload=()=>{
          const max=800, scale=Math.min(1,max/Math.max(img.width||1,img.height||1));
          const c=document.createElement('canvas');c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);
          c.getContext('2d').drawImage(img,0,0,c.width,c.height);
          URL.revokeObjectURL(url);ok(c.toDataURL('image/jpeg',0.74).split(',')[1]);
        };
        img.onerror=()=>{URL.revokeObjectURL(url);ok('')};
        img.src=url;
      });
      if(b64){
        const pid=rid();
        await tput('photo_'+pid,b64);
        S.mind.photos.push({id:pid,d:today(),caption:f.name.replace(/\.\w+$/,'').slice(0,40)});
      }
    }
    save();toast('Photos saved');render();
  }
  else if(id=='v3File'&&e.target.files[0]){
    const f=e.target.files[0];
    const customName=(val('v3Name')||f.name.replace(/\.(glb|gltf)$/i,'')).trim()||'Custom Model';
    const buf=await f.arrayBuffer();
    const mid=rid();
    await tput('glb_'+mid,buf);
    S.models3d=S.models3d||[];
    S.models3d.push({id:mid,name:customName,file:f.name});
    anatModel='custom:'+mid;anatSelected=null;
    save();toast('Saved 3D model offline: '+customName);render();
  }
  else if(id=='labVidIn'&&e.target.files[0]){labFrames=await extractVideoFrames(e.target.files[0],4);render()}
  else if(id=='labPaperIn'&&e.target.files[0]){labPaperB64=await new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.readAsDataURL(e.target.files[0])});render()}
  else if(e.target.dataset.glprog){const g=S.plan.goals.find(x=>x.id==e.target.dataset.glprog);if(g){g.prog=+e.target.value;save();if(window.SFBus)SFBus.emit('goal:updated',{id:g.id});render()}}
  else if(id=='finCsv'&&e.target.files[0]){
    const raw=await e.target.files[0].text();
    S.finance=Object.assign({cash:0,invested:0,monthlyBudget:1500,spent:0,savingsGoal:5000,savingsSaved:0,tx:[],cats:{}},S.finance||{});
    const lines=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,120);
    const cats=Object.assign({},S.finance.cats||{});
    let addedSpend=0;
    const catOf=s=>{
      const l=s.toLowerCase();
      if(/uber|lyft|stm|metro|bus|gas|shell|esso|transit|train|parking/.test(l))return 'Transport';
      if(/rent|hydro|bell|rogers|internet|lease|mortgage|electric/.test(l))return 'Housing';
      if(/iga|metro|provigo|maxi|loblaws|cafe|coffee|tim|starbucks|restaurant|grocery|food|ubereats|doordash/.test(l))return 'Food';
      if(/tuition|book|coursera|apple|anki|study|scrubs|lab|stethoscope/.test(l))return 'Study';
      return 'Other';
    };
    lines.forEach(line=>{
      const m=line.match(/-?\d+(?:\.\d{1,2})?/g);
      if(m&&m.length){
        const num=parseFloat(m[m.length-1]);
        if(Number.isFinite(num)&&num!==0&&!/date|amount|balance/i.test(line)){
          const amt=Math.abs(num);
          const c=catOf(line);
          cats[c]=(cats[c]||0)+amt;
          if(num<0||/debit|purchase|pos|payment/i.test(line))addedSpend+=amt;
        }
      }
    });
    S.finance.cats=cats;
    if(addedSpend>0)S.finance.spent=Math.round(((+S.finance.spent||0)+addedSpend)*100)/100;
    S.finance.tx=(S.finance.tx||[]).concat(lines).slice(-80);
    save();toast('Imported '+lines.length+' row(s)');render();
  }
  else if(id=='bkf'&&e.target.files[0]){
    const raw=await e.target.files[0].text();
    try{
      const txt=raw.includes('"sfenc"')?await decryptBackup(raw,val('encPass')):raw;
      let o=JSON.parse(txt);
      let verifiedMsg='';
      if(o&&o.sfBackupEnvelope===1&&o.data){
        if(o.sha256&&crypto&&crypto.subtle){
          const canon=JSON.stringify(o.data);
          const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canon));
          const hex=[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
          if(hex!==String(o.sha256).toLowerCase())throw new Error('Integrity checksum mismatch');
          verifiedMsg=' (SHA-256 verified)';
        }
        o=o.data;
      }
      if(!o||!Array.isArray(o.cards))throw new Error('Invalid backup structure');
      if(window.SFStorage&&SFStorage.restoreBackupObject){await SFStorage.restoreBackupObject(o)}
      else{S=o;normState();await persistHeavyToIdb(true);save()}
      render();
      if($('bkMsg'))$('bkMsg').innerHTML='<div class="notice ok">Backup restored!'+verifiedMsg+'</div>';
    }catch(x){if($('bkMsg'))$('bkMsg').innerHTML='<div class="notice err">Restore failed: '+esc((x&&x.message)||'Check password if encrypted.')+'</div>'}
  }
});

document.addEventListener('input',e=>{
  if(e.target&&e.target.id==='ans')cardAns=e.target.value;
},{passive:true});

document.addEventListener('scroll',e=>{
  if(!cd||(S.rd&&S.rd.contScroll===false))return;
  const t=e.target;
  if(!t||(t.id!=='noteReaderScroll'&&t.id!=='readerScroll'))return;
  const segs=t.querySelectorAll('[data-page]');
  if(!segs.length)return;
  const topEdge=t.getBoundingClientRect().top+80;
  let best=1;
  for(let i=0;i<segs.length;i++){
    if(segs[i].getBoundingClientRect().top<=topEdge)best=+segs[i].dataset.page||1;
    else break;
  }
  if(cd.pos!==best-1){
    cd.pos=best-1;
    const st=$('notePageStat');
    if(st)st.textContent=` · Page ${best}/${Math.max(1,+cd.n||1)}`;
  }
},{passive:true,capture:true});
