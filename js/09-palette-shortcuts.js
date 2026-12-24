// ==================== COMMAND PALETTE (CMD+K), QUICK CAPTURE (CMD+SHIFT+F) & STUDY SHORTCUTS ====================
(()=>{
  let palOpen=false, palQuery='', palIdx=0;
  let qcOpen=false, qcMode='card';

  function rootEl(){return $('cmdRoot')}

  function buildPaletteItems(){
    const items=[];
    // Quick Capture actions
    items.push(
      {group:'Quick Capture',label:'+ Quick Capture: Flashcard',hint:'⌘⇧F',run:()=>openQC('card')},
      {group:'Quick Capture',label:'+ Quick Capture: Journal Note',hint:'⌘⇧F',run:()=>openQC('journal')},
      {group:'Study',label:'Study → Import: Add Card',hint:'Add Card',run:()=>{impOtherOpen=true;impCardMode='quick';setRoute('study','import');setTimeout(()=>{const el=$('f');if(el)el.focus()},20)}},
      {group:'Study',label:'Study → Library',hint:'Browse',run:()=>setRoute('study','library')},
      {group:'Study',label:'Study → Import',hint:'Import',run:()=>setRoute('study','import')},
      {group:'Study',label:'Study → Notes Reader',hint:'Notes',run:()=>setRoute('study','notes')},
      {group:'Journal',label:'Journal → Tracking',hint:'Goals/Cal',run:()=>setRoute('journal','tracking')},
      {group:'Finance',label:'Finance → Research & Recommendations',hint:'Finance',run:()=>setRoute('finance','research')},
      {group:'Finance',label:'Finance → Autonomous Fund & Security',hint:'Auto/Sec',run:()=>setRoute('finance','auto')},
      {group:'Problems',label:'Problems: Code Sandbox (roadmap.sh)',hint:'Code',run:()=>{if(window.SFProblems)SFProblems.selectTrack('code','all');setRoute('study','problems')}}
    );

    // Problems tracks (Khan Academy adaptive practice + Code)
    if(window.SFProblems&&SFProblems.KHAN_TRACKS){
      SFProblems.TRACK_ORDER.forEach(tk=>{
        const meta=SFProblems.KHAN_TRACKS[tk];
        items.push({
          group:'Problems',
          label:`Problems: ${meta.label}`,
          hint:'Practice',
          run:()=>{SFProblems.selectTrack(tk,'all');setRoute('study','problems')}
        });
      });
    }

    // Core navigation routes
    NAV.forEach(g=>{
      if(!g.subs.length){
        items.push({group:'Navigate',label:tr(g.labelKey),hint:'Go',run:()=>setRoute(g.id,'')});
      }else{
        g.subs.forEach(([sk,lblKey])=>{
          items.push({
            group:'Navigate',
            label:`${tr(g.labelKey)} → ${tr(lblKey)}`,
            hint:'View',
            run:()=>setRoute(g.id,sk)
          });
        });
      }
    });

    // Settings sub-tabs
    [
      ['app','General & App'],
      ['classes','Classes'],
      ['ai','AI & Voice (Ollama / Gemini)'],
      ['sync','Sync & Backup'],
      ['developer','Developer (Stats, Matrix, Tweaks & Tools)']
    ].forEach(([tk,lbl])=>{
      items.push({
        group:'Settings',
        label:`Settings → ${lbl}`,
        hint:'Tab',
        run:()=>{settingsTab=tk;setRoute('settings','')}
      });
    });

    // Dynamic Decks & Courses
    const deckNames=[...new Set((S.cards||[]).map(c=>c.deck).filter(Boolean))];
    deckNames.slice(0,20).forEach(dn=>{
      items.push({
        group:'Study Decks',
        label:`Deck: ${dn}`,
        hint:'Lobby',
        run:()=>{fProg='All';fYear='All';fCourse='All';fUnit='All';deck=dn;selectedDeckKeys=allDeckModules().filter(d=>d.cards.some(c=>c.deck===dn)).map(d=>d.key);revScopeChosen=true;interleaveMode=false;reviewActive=false;reviewFs=false;focusCardId=null;curCard=null;cardShown=false;setRoute('study','review')}
      });
    });
    const courseNames=[...new Set((S.cards||[]).map(c=>c.course).filter(c=>c&&!deckNames.includes(c)))];
    courseNames.slice(0,15).forEach(cn=>{
      items.push({
        group:'Study Courses',
        label:`Class: ${cn}`,
        hint:'Review',
        run:()=>{fProg='All';fYear='All';fCourse=cn;fUnit='All';deck='All';selectedDeckKeys=allDeckModules().filter(d=>d.course===cn).map(d=>d.key);revScopeChosen=true;interleaveMode=false;focusCardId=null;curCard=null;cardShown=false;setRoute('study','review')}
      });
    });

    // Dynamic Reader docs
    (S.lib||[]).forEach(doc=>{
      items.push({
        group:'Reader Library',
        label:`Read: ${doc.title}`,
        hint:`p.${(doc.pos||0)+1}/${doc.n}`,
        run:async()=>{
          cd=doc;rtx=(await tget(doc.id))||[];pdfDocObj=null;
          readerFs=true;readerChrome=true;rsOpen=false;rHlOpen=false;rQuickMode='';rLastDocKey='';
          if(doc.isPdf){const raw=await tget(doc.id+'_raw');if(raw){await loadPdfJs();pdfDocObj=await pdfjsLib.getDocument({data:new Uint8Array(raw)}).promise}}
          pageActiveMs=0;pageStartTs=Date.now();
          setRoute('read','reader');
        }
      });
    });

    // Dynamic Books
    (S.books||[]).forEach(b=>{
      items.push({
        group:'Book Log',
        label:`Book: ${b.title}`,
        hint:b.st==='done'?'Finished':`${b.page||0}/${b.pages||'?'} p.`,
        run:()=>setRoute('read','books')
      });
    });

    // Dynamic Clinical Labs
    allLabs().forEach((lab,idx)=>{
      items.push({
        group:'OSCE Labs',
        label:`Lab: ${lab.title}`,
        hint:'Blind',
        run:()=>{labIdx=idx;labVerifyOpen=true;labSubmitted=false;labFrames=[];labSpoken='';labPaperB64='';labTyped='';labGradeRes='';labAudit={};labDebrief=[];stopLabCam();setRoute('study','labs')}
      });
    });

    // Quick utility actions
    items.push(
      {group:'Actions',label:`Cycle Theme (Now: ${themeMode})`,hint:'UI',run:()=>{themeMode=themeMode==='auto'?'light':themeMode==='light'?'dark':'auto';try{localStorage.setItem('sf-theme',themeMode)}catch(_){}applyTheme();toast('Theme: '+themeMode);if(sec==='settings')render()}},
      {group:'Actions',label:'Run Daily Brief Now',hint:'Brain',run:()=>{if(window._sfRunSynth)window._sfRunSynth()}},
      {group:'Actions',label:'Download JSON Backup',hint:'Backup',run:()=>{const b=new Blob([JSON.stringify(S)],{type:'application/json'}),u=URL.createObjectURL(b),l=document.createElement('a');l.href=u;l.download='studyforge-backup.json';l.click();setTimeout(()=>URL.revokeObjectURL(u),1e3);toast('Backup downloaded')}}
    );
    return items;
  }

  function filteredItems(){
    const all=buildPaletteItems();
    const q=palQuery.trim().toLowerCase();
    if(!q)return all;
    const toks=q.split(/\s+/);
    return all.filter(it=>{
      const hay=(it.group+' '+it.label+' '+(it.hint||'')).toLowerCase();
      return toks.every(t=>hay.includes(t));
    });
  }

  function renderPalette(){
    const root=rootEl();if(!root)return;
    if(!palOpen){if(!qcOpen)root.innerHTML='';return}
    const list=filteredItems();
    if(palIdx>=list.length)palIdx=Math.max(0,list.length-1);
    const keepVal=palQuery;
    root.innerHTML=`<div class="cmd-overlay" data-cmd="bg">
      <div class="cmd-box" role="dialog" aria-label="Command Palette">
        <div class="cmd-head">
          <input id="cmdSearch" class="cmd-input" placeholder="Jump anywhere… (Today, Study, Models, Journal, Reader)" value="${esc(keepVal)}" autocomplete="off">
          <button class="b sm" data-cmd="close" style="margin:0">Esc</button>
        </div>
        <div class="cmd-list" id="cmdList">
          ${list.length?list.map((it,i)=>`<button type="button" class="cmd-item${i===palIdx?' on':''}" data-cmd-idx="${i}">
            <span><b>${esc(it.label)}</b> <span class="m" style="font-size:12px">${esc(it.group)}</span></span>
            <span class="cmd-kbd">${esc(it.hint||'')}</span>
          </button>`).join(''):'<div class="m" style="padding:14px">No matching commands or items.</div>'}
        </div>
        <div class="cmd-foot">
          <span><span class="cmd-kbd">↑↓</span> navigate</span>
          <span><span class="cmd-kbd">Enter</span> open</span>
          <span><span class="cmd-kbd">⌘K</span> toggle</span>
          <span><span class="cmd-kbd">⌘⇧F</span> quick capture</span>
        </div>
      </div>
    </div>`;
    const inp=$('cmdSearch');
    if(inp){inp.focus();try{inp.setSelectionRange(inp.value.length,inp.value.length)}catch(_){}}
    const act=root.querySelector('.cmd-item.on');
    if(act)act.scrollIntoView({block:'nearest'});
  }

  function updatePaletteList(){
    const listEl=$('cmdList');if(!listEl)return;
    const list=filteredItems();
    if(palIdx>=list.length)palIdx=Math.max(0,list.length-1);
    listEl.innerHTML=list.length?list.map((it,i)=>`<button type="button" class="cmd-item${i===palIdx?' on':''}" data-cmd-idx="${i}">
      <span><b>${esc(it.label)}</b> <span class="m" style="font-size:12px">${esc(it.group)}</span></span>
      <span class="cmd-kbd">${esc(it.hint||'')}</span>
    </button>`).join(''):'<div class="m" style="padding:14px">No matching commands or items.</div>';
    const act=listEl.querySelector('.cmd-item.on');
    if(act)act.scrollIntoView({block:'nearest'});
  }

  function openPalette(){
    if(locked)return;
    qcOpen=false;palOpen=true;palQuery='';palIdx=0;renderPalette();
  }
  function closePalette(){
    palOpen=false;palQuery='';palIdx=0;renderPalette();
  }
  function togglePalette(){
    if(palOpen)closePalette();else openPalette();
  }
  function runPaletteIdx(i){
    const list=filteredItems();
    const item=list[i];
    if(!item)return;
    closePalette();
    try{item.run()}catch(e){console.warn('Palette command error:',e)}
  }

  // ---- Quick Capture (Cmd+Shift+F) ----
  function renderQC(){
    const root=rootEl();if(!root)return;
    if(!qcOpen){if(!palOpen)root.innerHTML='';return}
    const modeTabs=[['card','Flashcard'],['journal','Journal Note']];
    const body=qcMode==='matrix'
      ?`<input id="qcTitle" placeholder="Task or focus item…">
        <div class="grid-2 sf-gap-8">
          <select id="qcQuad">
            <option value="do">Do Now</option>
            <option value="schedule">Schedule</option>
            <option value="quick">Quick Win</option>
            <option value="reflect">Reflect / Later</option>
          </select>
          <select id="qcLane">
            <option value="academic">Academic</option>
            <option value="personal">Personal</option>
          </select>
        </div>`
      :qcMode==='card'
      ?`<input id="qcDeck" placeholder="Course / Deck (e.g. Pathophysiology)" value="${esc(fCourse!=='All'?fCourse:(deck!=='All'?deck:'General'))}">
        <textarea id="qcFront" style="min-height:66px" placeholder="Front (question or term)…"></textarea>
        <textarea id="qcBack" style="min-height:66px" placeholder="Back (answer or rationale)…"></textarea>`
      :`<textarea id="qcJournal" style="min-height:110px" placeholder="Capture a quick thought or clinical moment…"></textarea>`;

    root.innerHTML=`<div class="cmd-overlay" data-cmd="bg">
      <div class="cmd-box" role="dialog" aria-label="Quick Capture">
        <div class="pillbar" style="padding:12px 14px 8px;border-bottom:1px solid var(--bd)">
          <h3 style="margin:0">Quick Capture <span class="cmd-kbd">⌘⇧F</span></h3>
          <button class="b sm" data-cmd="close" style="margin:0">Esc</button>
        </div>
        <div style="padding:12px 14px">
          <div class="sf-actions-tight" style="margin-bottom:10px">
            ${modeTabs.map(([k,lbl])=>`<button type="button" class="b sm${qcMode===k?' pri':''}" data-qc-mode="${k}">${lbl}</button>`).join('')}
          </div>
          ${body}
          <div class="sf-actions" style="margin-top:8px">
            <button type="button" class="b pri sm" data-qc-save="1">Save Capture</button>
            <span class="m" style="font-size:12px">⌘/Ctrl+Enter saves · Esc closes</span>
          </div>
        </div>
      </div>
    </div>`;
    const first=root.querySelector('#qcTitle,#qcFront,#qcJournal');
    if(first)setTimeout(()=>first.focus(),0);
  }

  function openQC(mode='matrix'){
    if(locked)return;
    palOpen=false;qcOpen=true;qcMode=['matrix','card','journal'].includes(mode)?mode:'matrix';renderQC();
  }
  function closeQC(){
    qcOpen=false;renderQC();
  }
  function saveQC(){
    if(qcMode==='matrix'){
      const title=val('qcTitle').trim();
      if(!title)return;
      SFBrain.addGoal(title,val('qcQuad')||'do',val('qcLane')||'academic');
      toast('Captured to Decision Matrix');
      closeQC();
      if(sec==='plan')renderBg();
    }else if(qcMode==='card'){
      const fr=val('qcFront').trim(), bk=val('qcBack').trim(), dk=val('qcDeck').trim()||'General';
      if(!fr||!bk)return;
      addCard(fr,bk,dk);
      const nc=S.cards[S.cards.length-1];
      nc.program='General';nc.course=dk;nc.unit='Quick Capture';
      save();
      if(window.SFBus)SFBus.emit('cards:changed',{source:'quickcapture',count:1});
      toast('Flashcard captured to '+dk);
      closeQC();
      if(sec==='study'||sec==='plan')renderBg();
    }else{
      const txt=val('qcJournal').trim();
      if(!txt)return;
      const en={id:rid(),d:today(),tag:'Quick Capture',txt};
      S.mind.journal.push(en);
      lastJournalId=en.id;
      save();
      if(window.SFBus)SFBus.emit('journal:saved',{d:today(),tag:'Quick Capture'});
      toast('Saved note to Journal');
      closeQC();
      if(sec==='journal'||sec==='plan')renderBg();
    }
  }

  // Click delegation for Palette & Quick Capture
  document.addEventListener('click',e=>{
    const openBtn=e.target.closest('[data-cmd="open"]');
    if(openBtn){e.preventDefault();togglePalette();return}
    const closeBtn=e.target.closest('[data-cmd="close"]');
    if(closeBtn){if(palOpen)closePalette();else if(qcOpen)closeQC();return}
    if(e.target.dataset&&e.target.dataset.cmd==='bg'){if(palOpen)closePalette();else if(qcOpen)closeQC();return}
    const itBtn=e.target.closest('[data-cmd-idx]');
    if(itBtn&&palOpen){runPaletteIdx(+itBtn.dataset.cmdIdx);return}
    const mtBtn=e.target.closest('[data-qc-mode]');
    if(mtBtn&&qcOpen){qcMode=mtBtn.dataset.qcMode;renderQC();return}
    const svBtn=e.target.closest('[data-qc-save]');
    if(svBtn&&qcOpen){saveQC();return}
  });

  document.addEventListener('input',e=>{
    if(e.target.id==='cmdSearch'&&palOpen){
      palQuery=e.target.value;palIdx=0;updatePaletteList();
    }
  });

  // Global keyboard shortcuts
  document.addEventListener('keydown',e=>{
    const key=(e.key||'').toLowerCase();
    // Cmd+K / Ctrl+K: Command Palette
    if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&!e.altKey&&key==='k'){
      e.preventDefault();
      togglePalette();
      return;
    }
    // Cmd+Shift+F / Ctrl+Shift+F: Quick Capture
    if((e.metaKey||e.ctrlKey)&&e.shiftKey&&!e.altKey&&key==='f'){
      e.preventDefault();
      openQC(qcMode);
      return;
    }
    // Modal-internal keyboard handling
    if(palOpen){
      const list=filteredItems();
      if(e.key==='Escape'){e.preventDefault();closePalette();return}
      if(e.key==='ArrowDown'){e.preventDefault();palIdx=Math.min(Math.max(0,list.length-1),palIdx+1);updatePaletteList();return}
      if(e.key==='ArrowUp'){e.preventDefault();palIdx=Math.max(0,palIdx-1);updatePaletteList();return}
      if(e.key==='Enter'&&list.length){e.preventDefault();runPaletteIdx(palIdx);return}
      return;
    }
    if(qcOpen){
      if(e.key==='Escape'){e.preventDefault();closeQC();return}
      if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();saveQC();return}
      return;
    }
    if(previewDeckKey||cardCheckOpen||bookStatsPeek||echoPeekOpen){
      if(e.key==='Escape'){e.preventDefault();previewDeckKey='';cardCheckOpen=false;cardCheckResult=null;bookStatsPeek=false;echoPeekOpen=false;renderModal();return}
      return;
    }
    if(interleaveModalOpen){
      if(e.key==='Escape'){e.preventDefault();interleaveModalOpen=false;renderModal();return}
      return;
    }
    // Skip study shortcuts when typing, holding modifiers, locked, or in modal
    if(locked||pendingGoal||pendingReflect||isTyping()||e.metaKey||e.ctrlKey||e.altKey)return;

    // Study Flashcard Review shortcuts: Space flip · 1–4 rate · Esc finish fullscreen
    if(sec==='study'&&(!sub||sub==='review')&&(reviewActive||focusCardId)&&curCard&&!cardEditOpen){
      if(e.key==='Escape'&&reviewFs){
        e.preventDefault();
        if(window.SFLink)SFLink.finishDeckReview();
        return;
      }
      if(e.code==='Space'){
        e.preventDefault();
        if(!cardShown){cardShown=true;render()}
        return;
      }
      if(cardShown&&['1','2','3','4'].includes(e.key)){
        e.preventDefault();
        const q=+e.key-1; // 1→0 Again, 2→1 Hard, 3→2 Good, 4→3 Easy
        const secSpent=cardStartedTs?(Date.now()-cardStartedTs)/1000:0;
        bumpRev();
        if($('whyIn'))whyNote=$('whyIn').value.trim();
        if(whyNote){curCard.whyNote=whyNote;if(window.SFBrain&&SFBrain.observeWriting)SFBrain.observeWriting(whyNote,'Why Recall')}
        const rc=curCard;
        const whyWords=whyNote?whyNote.split(/\s+/).filter(Boolean).length:0;
        rateCard(rc,q,curConf,secSpent);save();
        reviewAnsweredCount++;
        if(window.SFBus)SFBus.emit('card:reviewed',{cardId:rc.id,q,sec:secSpent,course:rc.course||rc.deck||'General',unit:rc.unit||'Unit 1',leech:!!rc.leech,angle:rc.genAngle||'',whyWords});
        focusCardId=null;curCard=null;cardShown=false;cardFb='';cardAns='';curConf='';whyNote='';cardOptOpen=false;cardEditOpen=false;cardStartedTs=Date.now();
        render();
        return;
      }
    }

    // Mind Word Drill shortcuts: Space speak · 1–4 rate
    if(sec==='mind'&&sub==='words'&&wDrill){
      if(e.code==='Space'){
        e.preventDefault();
        speakText(wDrill.word,wDrill.lang);
        return;
      }
      if(['1','2','3','4'].includes(e.key)){
        e.preventDefault();
        rateWordSpaced(wDrill,+e.key);
        wDrill=sortedWords()[0]||null;
        render();
      }
    }
  });

  window.SFPalette={open:openPalette,close:closePalette,toggle:togglePalette,isOpen:()=>palOpen};
  window.SFQuickCapture={open:openQC,close:closeQC,isOpen:()=>qcOpen};
})();
