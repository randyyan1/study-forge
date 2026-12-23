// ==================== DEDICATED STUDY -> NOTES (LEFT SELECTION MENU + FULL-SCREEN / BLENDED CONTINUOUS READER) ====================
function renderStudyNotes(v){
  const libDocs=S.lib||[];
  const textDocs=S.docs||[];
  const activeDoc=noteActiveId?libDocs.find(x=>x.id===noteActiveId):null;

  const sideMenu=`<aside class="models-sidebar">
    <div class="pillbar" style="margin-bottom:4px"><b>Notes</b></div>
    ${libDocs.map(d=>`<button class="b sm models-nav-btn${activeDoc&&activeDoc.id===d.id?' pri':''}" data-a="notesel" data-id="${esc(d.id)}">${esc(d.title.slice(0,28))}</button>`).join('')||'<div class="m" style="font-size:12px">No notes yet.</div>'}
    ${textDocs.length?`<div class="m" style="margin-top:8px"><b>Saved Text</b></div>${textDocs.map(d=>`<button class="b sm models-nav-btn" data-a="notetxtread" data-id="${esc(d.id)}">${esc(d.title.slice(0,28))}</button>`).join('')}`:''}
  </aside>`;

  if(noteReaderActive&&activeDoc&&cd&&cd.id===activeDoc.id){
    const R=S.rd;
    const isOrig=cd.isPdf?(R.pdfMode||'orig')=='orig':(!!cd.hasImgs&&R.imgMode==='orig');
    const isCont=(R.contScroll!==false);
    const tintCls=R.th=='cream'?'tint-cream':R.th=='blue'?'tint-blue':R.th=='dark'?'tint-dark':'';
    const thMap={paper:['#fbfaf7','#111315'],cream:['#f4ecd8','#2a2219'],blue:['#e6eef6','#102136'],dark:['#121417','#f2f0e8']};
    const th=thMap[R.th]||thMap.cream;
    const totalPages=Math.max(1,+cd.n||(Array.isArray(rtx)?rtx.length:1));
    const hls=Array.isArray(cd.hl)?cd.hl:[];
    const imgs=(cd.hasImgs&&noteImgsCache&&Array.isArray(noteImgsCache[cd.id]))?noteImgsCache[cd.id]:null;

    const hlPara=(p,pageNum)=>{
      const pageHls=hls.filter(h=>!h.p||h.p===pageNum||isCont);
      return typeof renderHighlightedHTML==='function'?renderHighlightedHTML(p,pageHls):esc(p);
    };
    const renderReflowParas=(i)=>{
      const pg=(rtx[i]||'').replace(/-\n/g,'');
      const paras=pg.split(/\n\s*\n/).filter(Boolean);
      return paras.length?paras.map(p=>`<p>${hlPara(p,i+1)}</p>`).join(''):'';
    };

    const optsBarHTML=rsOpen?`<div class="${readerFs?'reader-fs-opts':'c'}" style="${readerFs?'':'margin:8px 0;background:var(--surf)'}">
      <div class="opt-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;align-items:end">
        <label class="m">${esc(tr('font'))}<select data-k="f"><option${R.f=='Lexend'?' selected':''}>Lexend</option><option${R.f=='Atkinson'?' selected':''}>Atkinson</option><option${R.f=='Verdana'?' selected':''}>Verdana</option><option${R.f=='Georgia'?' selected':''}>Georgia</option></select></label>
        <label class="m">${esc(tr('tint'))}<select data-k="th"><option value="paper"${R.th=='paper'?' selected':''}>${esc(tr('paper'))}</option><option value="cream"${R.th=='cream'?' selected':''}>${esc(tr('cream'))}</option><option value="blue"${R.th=='blue'?' selected':''}>${esc(tr('softBlue'))}</option><option value="dark"${R.th=='dark'?' selected':''}>${esc(tr('dark'))}</option></select></label>
        <label class="m">${esc(tr('size'))}: <b>${R.s}px</b><input type="range" data-k="s" min="14" max="36" step="1" value="${R.s}"></label>
        <label class="m">${esc(tr('lineHeight'))}: <b>${R.l}</b><input type="range" data-k="l" min="1.3" max="2.6" step="0.05" value="${R.l}"></label>
      </div>
    </div>`:'';

    const hlPanelHTML=rHlOpen?`<div class="${readerFs?'reader-quick-panel':'c'}" style="${readerFs?'':'margin:8px 0;background:var(--surf)'}">
      <div class="pillbar"><b>${esc(tr('highlights'))} (${hls.length})</b><button class="b sm" style="margin:0" data-a="rhlview">✕ ${esc(tr('close'))}</button></div>
      ${hls.length?hls.slice().reverse().map((h,ri)=>{const idx=hls.length-1-ri;return `<div class="reader-hl-item">
        <div class="pillbar"><span class="badge info">p.${h.p||1}</span><div class="sf-actions-tight">
          <button class="b sm" style="margin:0" data-a="rhlgo" data-p="${(h.p||1)-1}">Go</button>
          <button class="b sm" style="margin:0" data-a="rhldel" data-i="${idx}">✕</button>
        </div></div>
        <div style="margin-top:4px;font-size:14.5px">${esc(h.txt)}</div>
      </div>`}).join(''):'<div class="m" style="margin-top:6px">Select text on the note and click + Highlight.</div>'}
    </div>`:'';

    const toolbarBtns=`<div class="sf-actions-tight">
      <button class="b sm${rsOpen?' pri':''}" style="margin:0" data-a="rset">Aa</button>
      ${(cd.isPdf||cd.hasImgs)?`<button class="b sm" style="margin:0" data-a="rtogpdf">${isOrig?esc(tr('reflow')):esc(tr('origLayout'))}</button>`:''}
      <button class="b sm" style="margin:0" data-a="rtogscroll">${isCont?esc(tr('singlePage')):esc(tr('contScroll'))}</button>
      ${cd.isPdf&&isOrig?`<button class="b sm" style="margin:0" data-a="rzoom" data-v="-0.2">−</button><button class="b sm" style="margin:0" data-a="rzoom" data-v="reset">${Math.round((R.pdfZoom||1.5)*100)}%</button><button class="b sm" style="margin:0" data-a="rzoom" data-v="0.2">+</button>`:''}
      <button class="b sm${rSpk?' pri':''}" style="margin:0" data-a="rtts">${rSpk?esc(tr('stop')):esc(tr('listen'))}</button>
      <button class="b sm" style="margin:0" data-a="rhl">${esc(tr('addHighlight'))}</button>
      ${hls.length||rHlOpen?`<button class="b sm${rHlOpen?' pri':''}" style="margin:0" data-a="rhlview">${esc(tr('highlights'))} (${hls.length})</button>`:''}
      ${readerFs
        ?`<button class="b sm" style="margin:0" data-a="rchrome">${esc(tr('hideControls'))}</button><button class="b sm" style="margin:0" data-a="rfs">${esc(tr('exitFullscreen'))}</button>`
        :`<button class="b sm" style="margin:0" data-a="rfs">${esc(tr('fullscreen'))}</button>`}
      <button class="b sm pri" style="margin:0" data-a="notefinish">Finish Note</button>
    </div>`;

    const fontCss=`background:${th[0]};color:${th[1]};font-family:${R.f=='Atkinson'?"'Atkinson Hyperlegible'":R.f},sans-serif;font-size:${R.s}px;line-height:${R.l};letter-spacing:${R.ls||0}em;word-spacing:${R.ws||0}em`;
    let bodyContent='';
    if(cd.isPdf&&isOrig){
      if(isCont){
        bodyContent=`<div class="note-cont-scroll pdf-cont-stack${readerFs?' is-fs':''}" id="noteReaderScroll">${Array.from({length:totalPages},(_,i)=>`<div class="pdf-page-frame" data-page="${i+1}"><canvas id="pdfPageCanvas_${i+1}" class="pdf-canvas ${tintCls}"></canvas></div>`).join('')}</div>`;
      }else{
        bodyContent=`<div class="pdf-wrap${readerFs?' fs-pdf':''}" data-page="${(cd.pos||0)+1}"><canvas id="pdfCanvas" class="pdf-canvas ${tintCls}"></canvas></div>`;
      }
    }else if(cd.hasImgs&&isOrig&&imgs&&imgs.length){
      if(isCont){
        bodyContent=`<div class="note-cont-scroll pdf-cont-stack${readerFs?' is-fs':''}" id="noteReaderScroll">${Array.from({length:totalPages},(_,i)=>`<div class="pdf-page-frame" data-page="${i+1}">${imgs[i]?`<img src="${imgs[i]}" alt="Page ${i+1}" style="display:block;max-width:860px;width:100%;height:auto;margin:0 auto">`:''}</div>`).join('')}</div>`;
      }else{
        const curIdx=Math.max(0,Math.min(totalPages-1,cd.pos||0));
        bodyContent=`<div class="pdf-wrap" data-page="${curIdx+1}">${imgs[curIdx]?`<img src="${imgs[curIdx]}" alt="Page ${curIdx+1}" style="display:block;max-width:860px;width:100%;height:auto;margin:0 auto;border-radius:var(--r-md)">`:''}</div>`;
      }
    }else{
      if(isCont){
        const mergedSegs=Array.from({length:totalPages},(_,i)=>{
          const inner=renderReflowParas(i);
          return `<div class="note-cont-seg" data-page="${i+1}">${inner||''}</div>`;
        }).join('');
        bodyContent=`<div class="note-cont-scroll${readerFs?' is-fs':''}" id="noteReaderScroll"><div class="reader-fs-page note-cont-sheet" style="${fontCss};max-width:820px">${mergedSegs||'<i>No selectable text in this note.</i>'}</div></div>`;
      }else{
        const curIdx=Math.max(0,Math.min(totalPages-1,cd.pos||0));
        const inner=renderReflowParas(curIdx);
        bodyContent=`<div class="reader-fs-page note-reflow-sheet" data-page="${curIdx+1}" style="${fontCss};padding:24px 28px;max-width:820px">${inner||'<i>No selectable text on this page.</i>'}</div>`;
      }
    }

    const singlePageNav=!isCont?`<div class="${readerFs?'reader-fs-bot':''}" style="${readerFs?'':'display:flex;gap:8px;align-items:center;margin-top:10px'}">
      <div style="display:flex;gap:8px;align-items:center;width:100%">
        <button class="b sm" style="margin:0" data-a="rprev"${(cd.pos||0)<=0?' disabled':''}>‹ Prev</button>
        <input id="rj" type="range" min="1" max="${totalPages}" value="${(cd.pos||0)+1}" style="flex:1">
        <button class="b sm" style="margin:0" data-a="rnext"${(cd.pos||0)>=totalPages-1?' disabled':''}>Next ›</button>
      </div>
    </div>`:'';

    if(readerFs){
      v.innerHTML=`<div class="reader-fs" data-rtint="${esc(R.th||'cream')}">
        ${readerChrome?`
          <div class="reader-fs-top">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              <span class="reader-fs-title" title="${esc(cd.title)}">${esc(cd.title)}</span>
              <span class="m" id="notePageStat">· Page ${(cd.pos||0)+1}/${totalPages}</span>
            </div>
            ${toolbarBtns}
          </div>
          ${optsBarHTML}
          ${hlPanelHTML}
        `:`
          <div class="reader-fs-fab">
            ${!isCont?`<button class="b sm" data-a="rprev"${(cd.pos||0)<=0?' disabled':''}>‹</button>`:''}
            <button class="b sm pri" data-a="rchrome">☰ ${esc(tr('showControls'))}</button>
            ${!isCont?`<button class="b sm" data-a="rnext"${(cd.pos||0)>=totalPages-1?' disabled':''}>›</button>`:''}
            <button class="b sm" data-a="rfs">${esc(tr('exitFullscreen'))}</button>
          </div>
        `}
        <div class="reader-fs-scroll" id="readerScroll">${bodyContent}</div>
        ${readerChrome?singlePageNav:''}
      </div>`;
    }else{
      v.innerHTML=`<div class="models-shell">
        ${sideMenu}
        <div class="c sq-card" style="min-width:0">
          <div class="pillbar" style="border-bottom:1px solid var(--bd);padding-bottom:8px;gap:8px">
            <div>
              <b>${esc(cd.title)}</b>
              <span class="m" id="notePageStat"> · Page ${(cd.pos||0)+1}/${totalPages}</span>
            </div>
            ${toolbarBtns}
          </div>
          ${optsBarHTML}
          ${hlPanelHTML}
          ${bodyContent}
          ${singlePageNav}
        </div>
      </div>`;
    }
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
        <div class="m" style="margin:4px 0 8px">${esc(d.ext||(d.isPdf?'PDF':'TXT'))} · Page ${(d.pos||0)+1}/${d.n}${d.hl&&d.hl.length?' · '+d.hl.length+' highlights':''}</div>
        <div class="sf-actions-tight">
          <button class="b pri sm" data-a="notesel" data-id="${esc(d.id)}">Open Note</button>
          <button class="b sm" data-a="rdel" data-id="${esc(d.id)}">✕</button>
        </div>
      </div>`).join('')}</div>`:`<div class="m">No notes yet.</div>`}
    </div>
  </div>`;
}
