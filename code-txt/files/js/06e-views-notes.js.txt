// ==================== DEDICATED STUDY -> NOTES (LEFT SELECTION MENU + EMBEDDED READER + PRE/POST REFLECTION) ====================
function renderStudyNotes(v){
  const libDocs=S.lib||[];
  const textDocs=S.docs||[];
  const activeDoc=noteActiveId?libDocs.find(x=>x.id===noteActiveId):null;

  const sideMenu=`<aside class="models-sidebar">
    <div class="pillbar" style="margin-bottom:4px"><b>Notes</b><button class="b sm" style="margin:0" data-a="libimport">Import in Settings →</button></div>
    ${libDocs.map(d=>`<button class="b sm models-nav-btn${activeDoc&&activeDoc.id===d.id?' pri':''}" data-a="notesel" data-id="${esc(d.id)}">${esc(d.title.slice(0,26))}</button>`).join('')||'<div class="m" style="font-size:12px">Import notes in Settings → Import.</div>'}
    ${textDocs.length?`<div class="m" style="margin-top:8px"><b>Saved Links / Text</b></div>${textDocs.map(d=>`<button class="b sm models-nav-btn" data-a="notetxtread" data-id="${esc(d.id)}">${esc(d.title.slice(0,26))}</button>`).join('')}`:''}
    <div style="border-top:1px solid var(--bd);margin:8px 0 4px;padding-top:8px" class="m"><b>Transmit</b></div>
    ${activeDoc?`<button class="b sm models-nav-btn" data-a="libdocgen" data-id="${esc(activeDoc.id)}">Send → Cards</button>`:''}
    ${rMsg?`<div class="m" style="font-size:11.5px;margin-top:4px">${esc(rMsg)}</div>`:''}
  </aside>`;

  if(noteReaderActive&&activeDoc&&cd&&cd.id===activeDoc.id){
    const R=S.rd;
    const isOrig=(R.pdfMode||'orig')=='orig';
    const isCont=(R.contScroll!==false);
    const tintCls=R.th=='cream'?'tint-cream':R.th=='blue'?'tint-blue':R.th=='dark'?'tint-dark':'';
    const thMap={paper:['#fbfaf7','#111315'],cream:['#f4ecd8','#2a2219'],blue:['#e6eef6','#102136'],dark:['#121417','#f2f0e8']};
    const th=thMap[R.th]||thMap.cream;
    const totalPages=Math.max(1,+cd.n||(Array.isArray(rtx)?rtx.length:1));
    const renderReflowPage=(i)=>{
      const pg=(rtx[i]||'').replace(/-\n/g,'');
      const paras=pg.split(/\n\s*\n/).filter(Boolean);
      return `<div class="reader-fs-page note-reflow-sheet" data-page="${i+1}" style="background:${th[0]};color:${th[1]};font-family:${R.f=='Atkinson'?"'Atkinson Hyperlegible'":R.f},sans-serif;font-size:${R.s}px;line-height:${R.l};padding:22px;max-width:780px">
        ${isCont?`<div class="note-page-lbl" style="color:${th[1]};opacity:.6">Page ${i+1} of ${totalPages}</div>`:''}
        ${paras.length?paras.map(p=>`<p>${esc(p)}</p>`).join(''):'<i>No selectable text on this page.</i>'}
      </div>`;
    };
    const renderOrigDocPage=(i)=>{
      const raw=String(rtx[i]||'');
      return `<div class="orig-doc-sheet" data-page="${i+1}">
        <div class="note-page-lbl">${esc(cd.ext||'Slide / Page')} ${i+1} of ${totalPages}</div>
        <div class="orig-doc-body">${raw?esc(raw):'<i>No text extracted for this page.</i>'}</div>
      </div>`;
    };
    let bodyContent='';
    if(cd.isPdf&&isOrig){
      if(isCont){
        bodyContent=`<div class="note-cont-scroll pdf-cont-stack" id="noteReaderScroll">${Array.from({length:totalPages},(_,i)=>`<div class="pdf-page-frame" data-page="${i+1}"><div class="note-page-lbl">Page ${i+1} of ${totalPages}</div><canvas id="pdfPageCanvas_${i+1}" class="pdf-canvas ${tintCls}"></canvas></div>`).join('')}</div>`;
      }else{
        bodyContent=`<div class="pdf-wrap"><canvas id="pdfCanvas" class="pdf-canvas ${tintCls}"></canvas></div>`;
      }
    }else if(isOrig){
      if(isCont){
        bodyContent=`<div class="note-cont-scroll" id="noteReaderScroll">${Array.from({length:totalPages},(_,i)=>renderOrigDocPage(i)).join('')}</div>`;
      }else{
        bodyContent=renderOrigDocPage(cd.pos||0);
      }
    }else{
      if(isCont){
        bodyContent=`<div class="note-cont-scroll" id="noteReaderScroll">${Array.from({length:totalPages},(_,i)=>renderReflowPage(i)).join('')}</div>`;
      }else{
        bodyContent=renderReflowPage(cd.pos||0);
      }
    }
    v.innerHTML=`<div class="models-shell">
      ${sideMenu}
      <div class="c sq-card" style="min-width:0">
        <div class="pillbar" style="border-bottom:1px solid var(--bd);padding-bottom:8px;gap:8px">
          <div>
            <b>${esc(cd.title)}</b>
            <span class="m" id="notePageStat"> · Page ${(cd.pos||0)+1}/${totalPages}</span>
          </div>
          <div class="sf-actions-tight">
            <button class="b sm${rsOpen?' pri':''}" data-a="rset">Aa</button>
            <button class="b sm${isOrig?' pri':''}" data-a="rtogpdf" title="Toggle Original Layout vs Reflow">${isOrig?esc(tr('origLayout')):esc(tr('reflow'))}</button>
            <button class="b sm${isCont?' pri':''}" data-a="rtogscroll" title="Toggle Continuous Vertical Scroll">${isCont?esc(tr('contScroll'))+' ↕':esc(tr('singlePage'))}</button>
            ${cd.isPdf&&isOrig?`<button class="b sm" data-a="rzoom" data-v="-0.2" title="Zoom Out">−</button><button class="b sm" data-a="rzoom" data-v="reset" title="Reset Zoom">${Math.round((R.pdfZoom||1.5)*100)}%</button><button class="b sm" data-a="rzoom" data-v="0.2" title="Zoom In">+</button>`:''}
            <button class="b sm" data-a="rtts">${rSpk?'Stop':'Listen'}</button>
            <button class="b sm" data-a="rhl">+ Highlight</button>
            <button class="b sm" data-a="libdocgen" data-id="${esc(cd.id)}">→ Cards</button>
            <button class="b sm pri" data-a="notefinish">Finish Note</button>
          </div>
        </div>
        ${rsOpen?`<div class="c" style="margin:8px 0;background:var(--surf)">
          <div class="opt-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;align-items:end">
            <label class="m">${esc(tr('font'))}<select data-k="f"><option${R.f=='Lexend'?' selected':''}>Lexend</option><option${R.f=='Atkinson'?' selected':''}>Atkinson</option><option${R.f=='Verdana'?' selected':''}>Verdana</option><option${R.f=='Georgia'?' selected':''}>Georgia</option></select></label>
            <label class="m">${esc(tr('tint'))}<select data-k="th"><option value="paper"${R.th=='paper'?' selected':''}>${esc(tr('paper'))}</option><option value="cream"${R.th=='cream'?' selected':''}>${esc(tr('cream'))}</option><option value="blue"${R.th=='blue'?' selected':''}>${esc(tr('softBlue'))}</option><option value="dark"${R.th=='dark'?' selected':''}>${esc(tr('dark'))}</option></select></label>
            <label class="m">${esc(tr('size'))}: <b>${R.s}px</b><input type="range" data-k="s" min="14" max="36" step="1" value="${R.s}"></label>
            <label class="m">${esc(tr('lineHeight'))}: <b>${R.l}</b><input type="range" data-k="l" min="1.3" max="2.6" step="0.05" value="${R.l}"></label>
          </div>
        </div>`:''}
        ${bodyContent}
        ${!isCont?`<div style="display:flex;gap:8px;align-items:center;margin-top:10px">
          <button class="b sm" data-a="rprev"${cd.pos<=0?' disabled':''}>‹ Prev</button>
          <input id="rj" type="range" min="1" max="${totalPages}" value="${(cd.pos||0)+1}" style="flex:1">
          <button class="b sm" data-a="rnext"${cd.pos>=totalPages-1?' disabled':''}>Next ›</button>
        </div>`:`<div class="m" style="margin-top:6px;text-align:center">Continuous vertical scroll · ${totalPages} page${totalPages===1?'':'s'}</div>`}
      </div>
    </div>`;
    if(cd.isPdf&&isOrig){
      if(isCont&&typeof renderPdfContinuousCanvases==='function')setTimeout(renderPdfContinuousCanvases,20);
      else if(typeof renderPdfPageCanvas==='function')setTimeout(renderPdfPageCanvas,20);
    }
    return;
  }

  v.innerHTML=`<div class="models-shell">
    ${sideMenu}
    <div class="c sq-card">
      <h2>Notes Reader</h2>
      ${libDocs.length?`<div class="grid-2">${libDocs.map(d=>`<div class="sq-tile">
        <div style="font-weight:600">${esc(d.title)}</div>
        <div class="m" style="margin:4px 0 8px">${esc(d.ext||(d.isPdf?'PDF':'TXT'))} · Page ${(d.pos||0)+1}/${d.n}</div>
        <div class="sf-actions-tight">
          <button class="b pri sm" data-a="notesel" data-id="${esc(d.id)}">Open Note</button>
          <button class="b sm" data-a="libdocgen" data-id="${esc(d.id)}">→ Cards</button>
          <button class="b sm" data-a="rdel" data-id="${esc(d.id)}">✕</button>
        </div>
      </div>`).join('')}</div>`:`<div class="sq-tile">
        <div style="font-weight:600;margin-bottom:6px">No notes yet.</div>
        <button class="b pri sm" style="margin:0" data-a="libimport">Import in Settings →</button>
      </div>`}
    </div>
  </div>`;
}
