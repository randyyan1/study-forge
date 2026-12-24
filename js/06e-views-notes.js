// ==================== DEDICATED STUDY -> NOTES (MUTUALLY EXCLUSIVE SELECTION LIST VS FULL NOTE READER) ====================
function renderStudyNotes(v){
  const libDocs=S.lib||[];
  const textDocs=S.docs||[];
  const activeDoc=noteActiveId?libDocs.find(x=>x.id===noteActiveId):null;

  // When reading a note, render ONLY the full Note Reader (no selection list / sidebar)
  if(noteReaderActive&&activeDoc&&cd&&cd.id===activeDoc.id){
    const R=S.rd;
    const isOrig=cd.isPdf?(R.pdfMode||'orig')=='orig':(!!cd.hasImgs&&R.imgMode==='orig');
    const isSpread=!!R.spread;
    const isCont=!isSpread&&(R.contScroll!==false);
    const tintCls=R.th=='cream'?'tint-cream':R.th=='blue'?'tint-blue':R.th=='dark'?'tint-dark':'';
    const thMap={paper:['#fbfaf7','#111315'],cream:['#f4ecd8','#2a2219'],blue:['#e6eef6','#102136'],dark:['#121417','#f2f0e8']};
    const th=thMap[R.th]||thMap.cream;
    const totalPages=Math.max(1,+cd.n||(Array.isArray(rtx)?rtx.length:1));
    const curPage=Math.max(1,Math.min(totalPages,(cd.pos||0)+1));
    cd.hl=Array.isArray(cd.hl)?cd.hl:[];
    cd.bm=Array.isArray(cd.bm)?cd.bm:[];
    cd.pnotes=(cd.pnotes&&typeof cd.pnotes==='object')?cd.pnotes:{};
    const hls=cd.hl;
    const isBookmarked=cd.bm.some(b=>(+b.p||0)===curPage);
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
    const inkLayer=p=>window.SFInk?SFInk.layerHTML(cd.id,p):'';
    const bmRibbon=p=>cd.bm.some(b=>(+b.p||0)===p)?`<div class="reader-bm-ribbon" aria-label="Bookmarked"></div>`:'';

    const optsBarHTML=rsOpen?`<div class="${readerFs?'reader-fs-opts':'c'}" style="${readerFs?'':'margin:8px 0;background:var(--surf)'}">
      <div class="opt-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;align-items:end">
        <label class="m">${esc(tr('font'))}<select data-k="f"><option${R.f=='Lexend'?' selected':''}>Lexend</option><option${R.f=='Atkinson'?' selected':''}>Atkinson</option><option${R.f=='Verdana'?' selected':''}>Verdana</option><option${R.f=='Georgia'?' selected':''}>Georgia</option></select></label>
        <label class="m">${esc(tr('tint'))}<select data-k="th"><option value="paper"${R.th=='paper'?' selected':''}>${esc(tr('paper'))}</option><option value="cream"${R.th=='cream'?' selected':''}>${esc(tr('cream'))}</option><option value="blue"${R.th=='blue'?' selected':''}>${esc(tr('softBlue'))}</option><option value="dark"${R.th=='dark'?' selected':''}>${esc(tr('dark'))}</option></select></label>
        <label class="m">${esc(tr('size'))}: <b>${R.s}px</b><input type="range" data-k="s" min="14" max="36" step="1" value="${R.s}"></label>
        <label class="m">${esc(tr('lineHeight'))}: <b>${R.l}</b><input type="range" data-k="l" min="1.3" max="2.6" step="0.05" value="${R.l}"></label>
      </div>
    </div>`:'';

    const hlPanelHTML=rHlOpen?`<div class="${readerFs?'reader-quick-panel':'c'}" style="${readerFs?'':'margin:8px 0;background:var(--surf)'}">
      <div class="pillbar"><b>${esc(tr('highlights'))}</b><button class="b sm" style="margin:0" data-a="rhlview">✕ ${esc(tr('close'))}</button></div>
      ${hls.length?hls.slice().reverse().map((h,ri)=>{const idx=hls.length-1-ri;return `<div class="reader-hl-item">
        <div class="pillbar"><span class="badge info">p.${h.p||1}</span><div class="sf-actions-tight">
          <button class="b sm" style="margin:0" data-a="rhlgo" data-p="${(h.p||1)-1}">Go</button>
          <button class="b sm" style="margin:0" data-a="rhldel" data-i="${idx}">✕</button>
        </div></div>
        <div style="margin-top:4px;font-size:14.5px">${esc(h.txt)}</div>
      </div>`}).join(''):''}
    </div>`:'';

    const bmPanelHTML=rBmOpen?`<div class="${readerFs?'reader-quick-panel':'c'}" style="${readerFs?'':'margin:8px 0;background:var(--surf)'}">
      <div class="pillbar"><b>Bookmarks</b><button class="b sm" style="margin:0" data-a="rbmview">✕ ${esc(tr('close'))}</button></div>
      ${cd.bm.length?cd.bm.slice().sort((a,b)=>(+a.p||0)-(+b.p||0)).map(b=>`<div class="reader-hl-item">
        <div class="pillbar"><span class="badge info">p.${b.p}</span><div class="sf-actions-tight">
          <button class="b sm" style="margin:0" data-a="rhlgo" data-p="${(b.p||1)-1}">Go</button>
          <button class="b sm" style="margin:0" data-a="rbmdel" data-p="${b.p}">✕</button>
        </div></div>
        ${b.excerpt?`<div class="m" style="margin-top:4px">${esc(b.excerpt)}</div>`:''}
      </div>`).join(''):''}
    </div>`:'';

    const inkBarHTML=window.SFInk?SFInk.toolbarHTML(cd,curPage):'';

    const annotCount=hls.filter(h=>!h.p||h.p===curPage).length+((window.SFInk&&SFInk.strokeCount)?SFInk.strokeCount(cd.id,curPage):0)+(cd.pnotes[curPage]?1:0);
    const moreNoteToolsHTML=`<div class="reader-more-panel" role="group" aria-label="More note tools">
      ${annotCount>=2?`<button class="b sm" style="margin:0" data-a="rgenannot">✦ Generate cards from annotations</button>`:''}
      ${(cd.isPdf||cd.hasImgs)?`<button class="b sm" style="margin:0" data-a="rtogpdf">${isOrig?esc(tr('reflow')):esc(tr('origLayout'))}</button>`:''}
      <button class="b sm" style="margin:0" data-a="rtogscroll">${isCont?esc(tr('singlePage')):esc(tr('contScroll'))}</button>
      <button class="b sm${isSpread?' pri':''}" style="margin:0" data-a="rtogspread">${isSpread?'1-Page':'2-Page Spread'}</button>
      ${cd.bm.length||rBmOpen?`<button class="b sm${rBmOpen?' pri':''}" style="margin:0" data-a="rbmview">◫ Bookmarks${cd.bm.length?' ('+cd.bm.length+')':''}</button>`:''}
      ${cd.isPdf&&isOrig?`<button class="b sm" style="margin:0" data-a="rzoom" data-v="-0.2">−</button><button class="b sm" style="margin:0" data-a="rzoom" data-v="reset">${Math.round((R.pdfZoom||1.5)*100)}%</button><button class="b sm" style="margin:0" data-a="rzoom" data-v="0.2">+</button>`:''}
      <button class="b sm" style="margin:0" data-a="rhl">${esc(tr('addHighlight'))}</button>
      ${hls.length||rHlOpen?`<button class="b sm${rHlOpen?' pri':''}" style="margin:0" data-a="rhlview">${esc(tr('highlights'))}${hls.length?' ('+hls.length+')':''}</button>`:''}
      ${readerFs?`<button class="b sm" style="margin:0" data-a="rchrome">${esc(tr('hideControls'))}</button>`:''}
      <button class="b sm pri" style="margin:0" data-a="notefinish">Finish Note</button>
    </div>`;
    const toolbarBtns=readerFs
      ?`<div class="reader-primary-bar">
          <button class="b sm${rsOpen?' pri':''}" style="margin:0" data-a="rset" title="Typography options">Aa</button>
          <button class="b sm${window.SFInk&&SFInk.isOpen()?' pri':''}" style="margin:0" data-ink-act="tog" title="Stylus and ink tools">✎ Ink</button>
          <button class="b sm${isBookmarked?' pri':''}" style="margin:0" data-a="rbm" title="Bookmark this page">${isBookmarked?'★':'☆'}</button>
          <button class="b sm${rSpk?' pri':''}" style="margin:0" data-a="rtts" title="Listen to this note">${rSpk?'■':'▶'}</button>
          <button class="b sm${rToolsOpen?' pri':''}" style="margin:0" data-a="rtools" aria-expanded="${rToolsOpen}">${rToolsOpen?'Fewer tools ▴':'More tools ▾'}</button>
          <button class="b sm" style="margin:0" data-a="rfs">${esc(tr('exitFullscreen'))}</button>
        </div>`
      :`<div class="reader-primary-bar">
          <button class="b sm${rsOpen?' pri':''}" style="margin:0" data-a="rset">Aa</button>
          <button class="b sm${rSpk?' pri':''}" style="margin:0" data-a="rtts" title="Listen to this note">${rSpk?'■':'▶'}</button>
          <button class="b sm${rToolsOpen?' pri':''}" style="margin:0" data-a="rtools" aria-expanded="${rToolsOpen}">${rToolsOpen?'Fewer tools ▴':'Reader tools ▾'}</button>
          <button class="b sm" style="margin:0" data-a="rfs">${esc(tr('fullscreen'))}</button>
        </div>`;

    const fontCss=`background:${th[0]};color:${th[1]};font-family:${R.f=='Atkinson'?"'Atkinson Hyperlegible'":R.f},sans-serif;font-size:${R.s}px;line-height:${R.l};letter-spacing:${R.ls||0}em;word-spacing:${R.ws||0}em`;
    let bodyContent='';
    if(cd.isPdf&&isOrig){
      if(isCont){
        bodyContent=`<div class="note-cont-scroll pdf-cont-stack${readerFs?' is-fs':''}" id="noteReaderScroll">${Array.from({length:totalPages},(_,i)=>`<div class="sf-page-surface pdf-page-frame" data-page="${i+1}">${bmRibbon(i+1)}<canvas id="pdfPageCanvas_${i+1}" class="pdf-canvas ${tintCls}"></canvas>${inkLayer(i+1)}</div>`).join('')}</div>`;
      }else{
        bodyContent=`<div class="sf-page-surface pdf-wrap${readerFs?' fs-pdf':''}" data-page="${curPage}">${bmRibbon(curPage)}<canvas id="pdfCanvas" class="pdf-canvas ${tintCls}"></canvas>${inkLayer(curPage)}</div>`;
      }
    }else if(cd.hasImgs&&isOrig&&imgs&&imgs.length){
      if(isSpread){
        const l=curPage-1, r=l+1;
        bodyContent=`<div class="reader-spread-grid">
          <div class="sf-page-surface spread-leaf" data-page="${l+1}" style="background:${th[0]}">${bmRibbon(l+1)}${imgs[l]?`<img src="${imgs[l]}" alt="Page ${l+1}" style="display:block;width:100%;height:auto">`:''}${inkLayer(l+1)}</div>
          <div class="sf-page-surface spread-leaf${r>=totalPages?' is-blank':''}" data-page="${r+1}" style="background:${th[0]}">${r<totalPages?`${bmRibbon(r+1)}${imgs[r]?`<img src="${imgs[r]}" alt="Page ${r+1}" style="display:block;width:100%;height:auto">`:''}${inkLayer(r+1)}`:'<span class="m">End</span>'}</div>
        </div>`;
      }else if(isCont){
        bodyContent=`<div class="note-cont-scroll pdf-cont-stack${readerFs?' is-fs':''}" id="noteReaderScroll">${Array.from({length:totalPages},(_,i)=>`<div class="sf-page-surface pdf-page-frame" data-page="${i+1}">${bmRibbon(i+1)}${imgs[i]?`<img src="${imgs[i]}" alt="Page ${i+1}" style="display:block;max-width:860px;width:100%;height:auto;margin:0 auto">`:''}${inkLayer(i+1)}</div>`).join('')}</div>`;
      }else{
        bodyContent=`<div class="sf-page-surface pdf-wrap" data-page="${curPage}">${bmRibbon(curPage)}${imgs[curPage-1]?`<img src="${imgs[curPage-1]}" alt="Page ${curPage}" style="display:block;max-width:860px;width:100%;height:auto;margin:0 auto;border-radius:var(--r-md)">`:''}${inkLayer(curPage)}</div>`;
      }
    }else if(isSpread){
      const l=curPage-1, r=l+1;
      const leftLeaf=`<div class="sf-page-surface reader-fs-page spread-leaf" data-page="${l+1}" style="${fontCss};padding:24px 28px">${bmRibbon(l+1)}${renderReflowParas(l)||'<i>No selectable text on this page.</i>'}${inkLayer(l+1)}</div>`;
      const rightLeaf=r<totalPages
        ?`<div class="sf-page-surface reader-fs-page spread-leaf" data-page="${r+1}" style="${fontCss};padding:24px 28px">${bmRibbon(r+1)}${renderReflowParas(r)||'<i>No selectable text on this page.</i>'}${inkLayer(r+1)}</div>`
        :`<div class="reader-fs-page spread-leaf is-blank" style="${fontCss};padding:24px 28px"><span class="m">End</span></div>`;
      bodyContent=`<div class="reader-spread-grid">${leftLeaf}${rightLeaf}</div>`;
    }else if(isCont){
      const mergedSegs=Array.from({length:totalPages},(_,i)=>{
        const inner=renderReflowParas(i);
        return `<div class="note-cont-seg" data-page="${i+1}">${inner||''}</div>`;
      }).join('');
      bodyContent=`<div class="note-cont-scroll${readerFs?' is-fs':''}" id="noteReaderScroll"><div class="sf-page-surface reader-fs-page note-cont-sheet" style="${fontCss};max-width:860px">${bmRibbon(curPage)}${mergedSegs||'<i>No selectable text in this note.</i>'}${inkLayer(curPage)}</div></div>`;
    }else{
      const inner=renderReflowParas(curPage-1);
      bodyContent=`<div class="sf-page-surface reader-fs-page note-reflow-sheet" data-page="${curPage}" style="${fontCss};padding:24px 28px;max-width:860px">${bmRibbon(curPage)}${inner||'<i>No selectable text on this page.</i>'}${inkLayer(curPage)}</div>`;
    }

    const pageStatLbl=isSpread&&curPage<totalPages?`Pages ${curPage}–${Math.min(totalPages,curPage+1)}/${totalPages}`:`Page ${curPage}/${totalPages}`;
    const singlePageNav=!isCont?`<div class="${readerFs?'reader-fs-bot':''}" style="${readerFs?'':'display:flex;gap:8px;align-items:center;margin-top:10px'}">
      <div style="display:flex;gap:8px;align-items:center;width:100%">
        <button class="b sm" style="margin:0" data-a="rprev"${cd.pos<=0?' disabled':''}>‹ Prev</button>
        <input id="rj" type="range" min="1" max="${totalPages}" value="${curPage}" style="flex:1">
        <button class="b sm" style="margin:0" data-a="rnext"${(isSpread?curPage+1>=totalPages:cd.pos>=totalPages-1)?' disabled':''}>Next ›</button>
      </div>
    </div>`:'';

    if(readerFs){
      v.innerHTML=`<div class="reader-fs" data-rtint="${esc(R.th||'cream')}">
        ${readerChrome?`
          <div class="reader-fs-top">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              <button class="b sm" style="margin:0" data-a="noteback">‹ Notes</button>
              <span class="reader-fs-title" title="${esc(cd.title)}">${esc(cd.title)}</span>
              <span class="m" id="notePageStat">· ${pageStatLbl}</span>
            </div>
            ${toolbarBtns}
          </div>
          ${rToolsOpen?moreNoteToolsHTML:''}
          ${optsBarHTML}
          ${inkBarHTML}
          ${hlPanelHTML}
          ${bmPanelHTML}
        `:`
          <div class="reader-fs-fab">
            ${!isCont?`<button class="b sm" data-a="rprev"${cd.pos<=0?' disabled':''}>‹</button>`:''}
            <button class="b sm pri" data-a="rchrome">☰ ${esc(tr('showControls'))}</button>
            ${!isCont?`<button class="b sm" data-a="rnext"${cd.pos>=totalPages-1?' disabled':''}>›</button>`:''}
            <button class="b sm" data-a="rfs">${esc(tr('exitFullscreen'))}</button>
          </div>
        `}
        <div class="reader-fs-scroll" id="readerScroll">${bodyContent}</div>
        ${readerChrome?singlePageNav:''}
      </div>`;
    }else{
      v.innerHTML=`<div class="c sq-card" style="max-width:${isSpread?'1480px':'1120px'};margin:0 auto;min-width:0">
        <div class="pillbar" style="border-bottom:1px solid var(--bd);padding-bottom:8px;gap:8px">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            <button class="b sm" style="margin:0" data-a="noteback">‹ Notes</button>
            <b>${esc(cd.title)}</b>
            <span class="m" id="notePageStat"> · ${pageStatLbl}</span>
          </div>
          ${toolbarBtns}
        </div>
        ${rToolsOpen?moreNoteToolsHTML:''}
        ${optsBarHTML}
        ${inkBarHTML}
        ${hlPanelHTML}
        ${bmPanelHTML}
        ${bodyContent}
        ${singlePageNav}
      </div>`;
    }
    if(cd.isPdf&&isOrig){
      if(isCont&&typeof renderPdfContinuousCanvases==='function')setTimeout(renderPdfContinuousCanvases,20);
      else if(typeof renderPdfPageCanvas==='function')setTimeout(renderPdfPageCanvas,20);
    }
    return;
  }

  // When selecting a note, render ONLY the selection list (no embedded reader)
  v.innerHTML=`<div class="study-flat-lobby">
    <div class="pillbar" style="margin-bottom:14px"><h2 style="margin:0">Notes</h2></div>
    ${libDocs.length?`<div class="sq-preview-grid">${libDocs.map(d=>`<div class="study-flat-tile" data-a="notesel" data-id="${esc(d.id)}">
      <div class="deck-row-body">
        <div class="sq-preview-front">${esc(d.title)}</div>
        <div class="m" style="font-size:12px">${esc(d.ext||(d.isPdf?'PDF':'TXT'))} · Page ${(d.pos||0)+1}/${d.n}${(d.program||d.course)?` · ${esc(d.program||'General')} › ${esc(d.course||'General')}`:''}</div>
      </div>
      <div class="sf-actions-tight">
        <button class="b pri sm" style="margin:0" data-a="notesel" data-id="${esc(d.id)}">Open Note</button>
        <button class="b sm" style="margin:0" data-a="rdel" data-id="${esc(d.id)}">✕</button>
      </div>
    </div>`).join('')}</div>`:`<div class="m">No notes yet.</div>`}
    ${textDocs.length?`<div style="margin-top:16px">
      <h3 style="margin-bottom:8px">Saved Text</h3>
      <div class="sq-preview-grid">${textDocs.map(d=>`<div class="study-flat-tile" data-a="notetxtread" data-id="${esc(d.id)}">
        <div class="deck-row-body"><div class="sq-preview-front">${esc(d.title)}</div></div>
        <button class="b sm" style="margin:0" data-a="notetxtread" data-id="${esc(d.id)}">Open</button>
      </div>`).join('')}</div>
    </div>`:''}
  </div>`;
}
