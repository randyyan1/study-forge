// ==================== RENDER: READING (BOOK LOG + READER WITH APPLE PENCIL INK, BOOKMARKS & 2-PAGE SPREAD) ====================
function renderReading(v){
  if(sub=='books'){
    const cur=S.books.filter(b=>b.st!='done'),fin=S.books.filter(b=>b.st=='done').sort((a,b)=>(b.fin||'').localeCompare(a.fin||''));
    const notesProg=(S.lib||[]).filter(d=>{
      if(!d||d.literature||d.ext==='LIT'||/^literature$/i.test(String(d.program||''))||d.st==='done')return false;
      const pages=Math.max(1,+d.n||1),pos=Math.max(0,+d.pos||0);
      if(!d.opened&&pos<=0)return false;
      return pos<pages-1||(pages===1&&!!d.opened);
    });
    const card=b=>{
      const done=b.st=='done',pc=b.pages?Math.min(100,Math.round(b.page/b.pages*100)):0,mins=(b.log||[]).reduce((a,x)=>a+(x.m||0),0);
      return `<div class="c">
        <div class="pillbar"><b>${esc(b.title)}</b><span class="badge ${done?'ok':'info'}">${done?'Finished '+esc(b.fin||''):pc+'%'}</span></div>
        <div class="m">${esc(b.author)} · p.${b.page}/${b.pages||'?'}${b.rt?' · '+'★'.repeat(b.rt):''}${mins?' · '+mins+' min':''}</div>
        <div class="prog-bar"><div class="prog-fill" style="width:${done?100:pc}%"></div></div>
        ${done?`<div class="sf-actions"><button class="b sm" data-a="breopen" data-id="${b.id}">Read again</button><button class="b sm" data-a="bdel" data-id="${b.id}">Remove</button></div>`
        :`<div class="grid-2 sf-gap-8" style="margin-top:8px"><input id="pg${b.id}" type="number" inputmode="numeric" placeholder="Current page"><input id="mi${b.id}" type="number" inputmode="numeric" placeholder="Minutes today"></div>
          <div class="sf-actions-tight">
            <button class="b pri sm" data-a="blog" data-id="${b.id}">Log</button>
            <select id="rt${b.id}" class="compact-sel"><option value="0">Rating</option>${[5,4,3,2,1].map(n=>`<option value="${n}">${'★'.repeat(n)}</option>`).join('')}</select>
            <button class="b sm" data-a="bfin" data-id="${b.id}">Mark finished</button>
            <button class="b sm" data-a="bdel" data-id="${b.id}">Remove</button>
          </div>`}
      </div>`};
    v.innerHTML=`<div class="pillbar" style="margin-bottom:12px">
        <h2 style="margin:0">Book Log</h2>
        <button type="button" class="b sm peek-bulb" data-a="bookstatsopen" title="Book stats" aria-label="Book stats">💡</button>
      </div>
      <div>
        <div class="c"><h2>Add Book</h2>
          <input id="bt" placeholder="Book title"><input id="ba" placeholder="Author"><input id="bp" type="number" inputmode="numeric" placeholder="Total pages">
          <button class="b pri" data-a="badd">Add book</button></div>
        ${cur.map(card).join('')}
        ${notesProg.map(d=>{
          const pages=Math.max(1,+d.n||1),pos=Math.max(0,+d.pos||0),pc=Math.min(100,Math.round((pos+1)/pages*100));
          return `<div class="c">
            <div class="pillbar"><b>${esc(d.title)}</b><span class="badge info">${pc}%</span></div>
            <div class="m">p.${pos+1}/${d.n||'?'}</div>
            <div class="prog-bar"><div class="prog-fill" style="width:${pc}%"></div></div>
            <div class="sf-actions-tight">
              <button class="b pri sm" data-a="libopenote" data-id="${esc(d.id)}">Open</button>
            </div>
          </div>`;
        }).join('')}
        ${!cur.length&&!notesProg.length?'<div class="c m">No book currently in progress.</div>':''}
      </div>
      <div class="trophy-case" style="margin-top:14px">
        <div class="pillbar" style="margin-bottom:10px">
          <h2>Trophy Case</h2>
          <span class="badge ok">${fin.length} Finished</span>
        </div>
        ${fin.length?`<div class="trophy-shelf">${fin.map(b=>`<div class="trophy-plaque">
          <div class="trophy-crest">${b.rt?'★'.repeat(b.rt):'🏆'}</div>
          <div class="trophy-title">${esc(b.title)}</div>
          <div class="m">${esc(b.author||'Independent Read')}</div>
          <div class="m" style="font-size:11.5px;margin-top:4px">${esc(b.fin||'Completed')}${b.pages?' · '+b.pages+'p':''}</div>
          <div class="sf-actions-tight" style="justify-content:center;margin-top:8px">
            <button class="b sm" data-a="breopen" data-id="${b.id}">Re-read</button>
            <button class="b sm" data-a="bdel" data-id="${b.id}">✕</button>
          </div>
        </div>`).join('')}</div>`:'<div class="m">Finished books are displayed here as trophies when completed.</div>'}
      </div>`;
    return;
  }

  if(cd){
    const R=S.rd;
    const isSpread=!!R.spread;
    const isCont=!isSpread&&(R.contScroll!==false);
    const totalPages=Math.max(1,+cd.n||(Array.isArray(rtx)?rtx.length:1));
    const curPage=Math.max(1,Math.min(totalPages,(cd.pos||0)+1));
    cd.bm=Array.isArray(cd.bm)?cd.bm:[];
    cd.hl=Array.isArray(cd.hl)?cd.hl:[];
    cd.pnotes=(cd.pnotes&&typeof cd.pnotes==='object')?cd.pnotes:{};
    const isBookmarked=cd.bm.some(b=>(+b.p||0)===curPage);
    const docKey=`${cd.id}:${isSpread?'sp:'+cd.pos:isCont?'cont':cd.pos}`;
    const prevEl=$('readerScroll');
    const savedScroll=(prevEl&&rLastDocKey===docKey)?prevEl.scrollTop:0;
    rLastDocKey=docKey;

    const thMap={paper:['#fbfaf7','#111315'],cream:['#f4ecd8','#2a2219'],blue:['#e6eef6','#102136'],dark:['#121417','#f2f0e8']};
    const th=thMap[R.th]||thMap.cream;
    const wMap={narrow:'580px',comfort:'760px',wide:'1020px',full:'100%'};
    const maxW=isSpread?'1440px':(wMap[R.width||'comfort']||'760px');
    const hls=cd.hl;
    const renderPageParas=(idx)=>{
      const pg=(rtx[idx]||'').replace(/-\n/g,'');
      const paras=pg.split(/\n\s*\n/).filter(Boolean);
      const pageHls=hls.filter(h=>!h.p||h.p===idx+1||isCont);
      return paras.map(p=>`<p>${typeof renderHighlightedHTML==='function'?renderHighlightedHTML(p,pageHls):esc(p)}</p>`).join('');
    };
    const inkLayer=p=>window.SFInk?SFInk.layerHTML(cd.id,p):'';
    const bmRibbon=p=>cd.bm.some(b=>(+b.p||0)===p)?`<div class="reader-bm-ribbon" aria-label="Bookmarked"></div>`:'';

    const optsPanelHTML=`<div class="${readerFs?'reader-fs-opts':'c'}" style="${readerFs?'':'margin-top:8px;background:var(--surf)'}">
      <div class="pillbar" style="margin-bottom:8px"><b>${esc(tr('options'))}</b><button class="b sm" style="margin:0" data-a="rset">✕ ${esc(tr('close'))}</button></div>
      <div class="opt-grid" style="${readerFs?'':'display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px'}">
        <label class="m">${esc(tr('font'))}<select data-k="f"><option${R.f=='Lexend'?' selected':''}>Lexend</option><option${R.f=='Atkinson'?' selected':''}>Atkinson</option><option${R.f=='Verdana'?' selected':''}>Verdana</option><option${R.f=='Georgia'?' selected':''}>Georgia</option></select></label>
        <label class="m">${esc(tr('tint'))}<select data-k="th"><option value="paper"${R.th=='paper'?' selected':''}>${esc(tr('paper'))}</option><option value="cream"${R.th=='cream'?' selected':''}>${esc(tr('cream'))}</option><option value="blue"${R.th=='blue'?' selected':''}>${esc(tr('softBlue'))}</option><option value="dark"${R.th=='dark'?' selected':''}>${esc(tr('dark'))}</option></select></label>
        <label class="m">${esc(tr('pageWidth'))}<select data-k="width"><option value="narrow"${(R.width||'comfort')=='narrow'?' selected':''}>${esc(tr('narrow'))}</option><option value="comfort"${(R.width||'comfort')=='comfort'?' selected':''}>${esc(tr('comfort'))}</option><option value="wide"${(R.width||'comfort')=='wide'?' selected':''}>${esc(tr('wide'))}</option><option value="full"${(R.width||'comfort')=='full'?' selected':''}>${esc(tr('full'))}</option></select></label>
        <label class="m">${esc(tr('size'))}: <b>${R.s}px</b><input type="range" data-k="s" min="14" max="36" step="1" value="${R.s}"></label>
        <label class="m">${esc(tr('lineHeight'))}: <b>${R.l}</b><input type="range" data-k="l" min="1.3" max="2.6" step="0.05" value="${R.l}"></label>
        <label class="m">${esc(tr('letterSpace'))}: <b>${Number(R.ls||0).toFixed(2)}em</b><input type="range" data-k="ls" min="0" max="0.16" step="0.01" value="${R.ls||0}"></label>
        <label class="m">${esc(tr('wordSpace'))}: <b>${Number(R.ws||0).toFixed(2)}em</b><input type="range" data-k="ws" min="0" max="0.35" step="0.02" value="${R.ws||0}"></label>
        <label class="m">${esc(tr('voiceSpeed'))}: <b>${S.tts.rate.toFixed(2)}x</b><input type="range" id="rTtsRate" min="0.7" max="2.0" step="0.05" value="${S.tts.rate}"></label>
      </div>
    </div>`;

    const hlPanelHTML=rHlOpen?`<div class="${readerFs?'reader-quick-panel':'c'}" style="${readerFs?'':'margin-top:8px;background:var(--surf)'}">
      <div class="pillbar"><b>${esc(tr('highlights'))}</b><button class="b sm" style="margin:0" data-a="rhlview">✕ ${esc(tr('close'))}</button></div>
      ${hls.length?hls.slice().reverse().map((h,ri)=>{const idx=hls.length-1-ri;return `<div class="reader-hl-item">
        <div class="pillbar"><span class="badge info">p.${h.p||1}</span><div style="display:flex;gap:4px;flex-wrap:wrap">
          <button class="b sm" style="margin:0" data-a="rhlgo" data-p="${(h.p||1)-1}">Go</button>
          <button class="b sm" style="margin:0" data-a="rhldel" data-i="${idx}">✕</button>
        </div></div>
        <div style="margin-top:4px;font-size:15px">${esc(h.txt)}</div>
      </div>`}).join(''):''}
    </div>`:'';

    const bmPanelHTML=rBmOpen?`<div class="${readerFs?'reader-quick-panel':'c'}" style="${readerFs?'':'margin-top:8px;background:var(--surf)'}">
      <div class="pillbar"><b>Bookmarks</b><button class="b sm" style="margin:0" data-a="rbmview">✕ ${esc(tr('close'))}</button></div>
      ${cd.bm.length?cd.bm.slice().sort((a,b)=>(+a.p||0)-(+b.p||0)).map(b=>`<div class="reader-hl-item">
        <div class="pillbar"><span class="badge info">p.${b.p}</span><div style="display:flex;gap:4px;flex-wrap:wrap">
          <button class="b sm" style="margin:0" data-a="rhlgo" data-p="${(b.p||1)-1}">Go</button>
          <button class="b sm" style="margin:0" data-a="rbmdel" data-p="${b.p}">✕</button>
        </div></div>
        ${b.excerpt?`<div class="m" style="margin-top:4px">${esc(b.excerpt)}</div>`:''}
      </div>`).join(''):''}
    </div>`:'';

    const inkBarHTML=window.SFInk?SFInk.toolbarHTML(cd,curPage):'';
    const ts=typeof readerTimeStats==='function'?readerTimeStats(cd):{wpm:cd.wpm||210,pct:totalPages>0?Math.round((curPage/totalPages)*100):0,calibrated:false,pageLabel:'',bookLabel:`~${estMinutesLeft(cd)} min left`};
    const annotCount=hls.filter(h=>!h.p||h.p===curPage).length+((window.SFInk&&SFInk.strokeCount)?SFInk.strokeCount(cd.id,curPage):0)+(cd.pnotes&&cd.pnotes[curPage]?1:0);
    const moreReaderButtonsHTML=`<div class="reader-more-panel" role="group" aria-label="More reader tools">
      ${annotCount>=2?`<button class="b sm" style="margin:0" data-a="rgenannot">✦ Generate cards from annotations</button>`:''}
      <button class="b sm" style="margin:0" data-a="rtogscroll">${isCont?esc(tr('singlePage')):esc(tr('contScroll'))}</button>
      <button class="b sm${isSpread?' pri':''}" style="margin:0" data-a="rtogspread">${isSpread?'1-Page':'2-Page Spread'}</button>
      ${cd.bm.length||rBmOpen?`<button class="b sm${rBmOpen?' pri':''}" style="margin:0" data-a="rbmview">◫ Bookmarks${cd.bm.length?' ('+cd.bm.length+')':''}</button>`:''}
      <button class="b sm" style="margin:0" data-a="rhl">${esc(tr('addHighlight'))}</button>
      ${hls.length||rHlOpen?`<button class="b sm${rHlOpen?' pri':''}" style="margin:0" data-a="rhlview">${esc(tr('highlights'))}${hls.length?' ('+hls.length+')':''}</button>`:''}
      ${readerFs?`<button class="b sm" style="margin:0" data-a="rchrome">${esc(tr('hideControls'))}</button>`:''}
      <button class="b sm" style="margin:0" data-a="rfinish">Done</button>
    </div>`;
    const headerButtonsHTML=readerFs
      ?`<div class="reader-primary-bar">
          <button class="b sm${rsOpen?' pri':''}" style="margin:0" data-a="rset" title="Typography and reading options">Aa</button>
          <button class="b sm${window.SFInk&&SFInk.isOpen()?' pri':''}" style="margin:0" data-ink-act="tog" title="Stylus and ink tools">✎ Ink</button>
          <button class="b sm${isBookmarked?' pri':''}" style="margin:0" data-a="rbm" title="Bookmark this page">${isBookmarked?'★':'☆'}</button>
          <button class="b sm${rSpk?' pri':''}" style="margin:0" data-a="rtts" title="Listen to this page">${rSpk?'■':'▶'}</button>
          <button class="b sm${rToolsOpen?' pri':''}" style="margin:0" data-a="rtools" aria-expanded="${rToolsOpen}">${rToolsOpen?'Fewer tools ▴':'More tools ▾'}</button>
          <button class="b sm" style="margin:0" data-a="rfs">${esc(tr('exitFullscreen'))}</button>
        </div>`
      :`<div class="reader-primary-bar">
          <button class="b sm${rsOpen?' pri':''}" style="margin:0" data-a="rset">Aa</button>
          <button class="b sm${rSpk?' pri':''}" style="margin:0" data-a="rtts" title="Listen to this page">${rSpk?'■':'▶'}</button>
          <button class="b sm${rToolsOpen?' pri':''}" style="margin:0" data-a="rtools" aria-expanded="${rToolsOpen}">${rToolsOpen?'Fewer tools ▴':'Reader tools ▾'}</button>
          <button class="b sm" style="margin:0" data-a="rfs">${esc(tr('fullscreen'))}</button>
        </div>`;

    const fontStyle=`max-width:${maxW};background:${th[0]};color:${th[1]};font-family:${R.f=='Atkinson'?"'Atkinson Hyperlegible'":R.f},sans-serif;font-size:${R.s}px;line-height:${R.l};letter-spacing:${R.ls}em;word-spacing:${R.ws}em`;
    let bodyContent='';
    if(isSpread){
      const leftIdx=curPage-1;
      const rightIdx=leftIdx+1;
      const leftLeaf=`<div class="sf-page-surface reader-fs-page spread-leaf" data-page="${leftIdx+1}" style="${fontStyle};padding:26px 30px">${bmRibbon(leftIdx+1)}${renderPageParas(leftIdx)||'<i>No selectable text on this page.</i>'}${inkLayer(leftIdx+1)}</div>`;
      const rightLeaf=rightIdx<totalPages
        ?`<div class="sf-page-surface reader-fs-page spread-leaf" data-page="${rightIdx+1}" style="${fontStyle};padding:26px 30px">${bmRibbon(rightIdx+1)}${renderPageParas(rightIdx)||'<i>No selectable text on this page.</i>'}${inkLayer(rightIdx+1)}</div>`
        :`<div class="reader-fs-page spread-leaf is-blank" style="${fontStyle};padding:26px 30px"><span class="m">End</span></div>`;
      bodyContent=`<div class="reader-spread-grid">${leftLeaf}${rightLeaf}</div>`;
    }else if(isCont){
      bodyContent=`<div class="${readerFs?'':'note-cont-scroll'}" id="${readerFs?'':'noteReaderScroll'}"><div class="sf-page-surface reader-fs-page note-cont-sheet" style="${fontStyle};${readerFs?'padding:14px 22px 40px':'padding:24px 28px;margin:12px auto'}">${bmRibbon(curPage)}${Array.from({length:totalPages},(_,i)=>`<div class="note-cont-seg" data-page="${i+1}">${renderPageParas(i)}</div>`).join('')||'<i>No selectable text in this document.</i>'}${inkLayer(curPage)}</div></div>`;
    }else{
      bodyContent=`<div class="sf-page-surface reader-fs-page" data-page="${curPage}" style="${fontStyle};${readerFs?'padding:18px 24px 40px':'padding:24px;border-radius:var(--r-md);margin:12px auto'}">${bmRibbon(curPage)}${renderPageParas(curPage-1)||'<i>No selectable text on this page.</i>'}${inkLayer(curPage)}</div>`;
    }

    const pageRangeLbl=isSpread&&curPage<totalPages?`Pages ${curPage}–${Math.min(totalPages,curPage+1)} of ${totalPages}`:`Page ${curPage} of ${totalPages}`;
    const navBarHTML=!isCont?`<div class="reader-fs-bot">
      <div style="display:flex;gap:8px;align-items:center">
        <button class="b sm" style="margin:0" data-a="rprev"${cd.pos<=0?' disabled':''}>‹</button>
        <input id="rj" type="range" min="1" max="${totalPages}" value="${curPage}" style="flex:1">
        <button class="b sm" style="margin:0" data-a="rnext"${(isSpread?curPage+1>=totalPages:cd.pos>=totalPages-1)?' disabled':''}>›</button>
      </div>
      <div class="reader-status-bar">
        <span>${pageRangeLbl} · ${ts.pct}%</span>
        <span>${ts.pageLabel?esc(ts.pageLabel)+' · ':''}${esc(ts.bookLabel)} (${ts.wpm} WPM${ts.calibrated?'':' est.'})</span>
      </div>
    </div>`:'';

    if(readerFs){
      v.innerHTML=`<div class="reader-fs" data-rtint="${esc(R.th||'cream')}">
        ${readerChrome?`
          <div class="reader-fs-top">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              <button class="b sm" style="margin:0" data-a="rback">‹ ${esc(tr('shelf'))}</button>
              <span class="reader-fs-title" title="${esc(cd.title)}">${esc(cd.title)}</span>
            </div>
          ${headerButtonsHTML}
          </div>
          ${rToolsOpen?moreReaderButtonsHTML:''}
          ${rsOpen?optsPanelHTML:''}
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
        ${readerChrome?navBarHTML:''}
      </div>`;
      if(savedScroll){const sc=$('readerScroll');if(sc)sc.scrollTop=savedScroll}
    }else{
      v.innerHTML=`<div class="c reader-inline-wrap" style="max-width:${isSpread?'1480px':'1180px'};margin:0 auto">
        <div class="pillbar" style="padding-bottom:8px;border-bottom:1px solid var(--bd)">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            <button class="b sm" style="margin:0" data-a="rback">‹ ${esc(tr('shelf'))}</button>
            <span class="reader-fs-title" title="${esc(cd.title)}">${esc(cd.title)}</span>
          </div>
          ${headerButtonsHTML}
        </div>
        ${rToolsOpen?moreReaderButtonsHTML:''}
        ${rsOpen?optsPanelHTML:''}
        ${inkBarHTML}
        ${hlPanelHTML}
        ${bmPanelHTML}
        ${bodyContent}
        ${navBarHTML}
      </div>`;
    }
    return;
  }

  rLastDocKey='';
  v.innerHTML=`<div class="c">
    <div class="pillbar">
      <h2>Reader Shelf</h2>
    </div>
    ${rMsg?`<div class="m" style="margin-top:6px">${esc(rMsg)}</div>`:''}
  </div><div class="grid-3">${S.lib.map(d=>{
    const open=window._shelfMenuId===d.id;
    return `<div class="c">
    <div class="pillbar"><b>${esc(d.title)}</b>
      <div class="sf-actions-tight">
        <span class="m">${esc(d.ext||(d.isPdf?'PDF':'TXT'))}</span>
        <button class="b sm" style="margin:0" data-a="rshelfmenu" data-id="${esc(d.id)}" aria-label="Book menu">⋯</button>
      </div>
    </div>
    <div class="m" style="margin:6px 0">~${estMinutesLeft(d)} min left · Page ${(d.pos||0)+1}/${d.n}</div>
    ${open?`<div class="shelf-menu">
      <div class="m">Classify</div>
      <div class="grid-2 sf-gap-6">
        <input id="shProg${d.id}" placeholder="Program" value="${esc(d.program||'')}">
        <input id="shYear${d.id}" placeholder="Year" value="${esc(d.year||'')}">
        <input id="shCrs${d.id}" placeholder="Class" value="${esc(d.course||'')}">
        <input id="shUnit${d.id}" placeholder="Unit" value="${esc(d.unit||'')}">
      </div>
      <div class="sf-actions-tight" style="margin-top:8px">
        <button class="b sm pri" data-a="rshelfclass" data-id="${esc(d.id)}">Save class</button>
        <button class="b sm" data-a="navgo" data-g="read" data-s="books">Book log</button>
        <button class="b sm" data-a="bookstatsopen">Stats</button>
      </div>
    </div>`:''}
    <button class="b pri sm" data-a="ropen" data-id="${d.id}">Open</button>
    <button class="b sm" data-a="rdel" data-id="${d.id}">Remove</button>
  </div>`;
  }).join('')}</div>`;
}
