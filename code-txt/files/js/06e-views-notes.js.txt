// ==================== DEDICATED STUDY -> NOTES (LEFT SELECTION MENU + EMBEDDED READER + PRE/POST REFLECTION) ====================
function renderStudyNotes(v){
  const libDocs=S.lib||[];
  const textDocs=S.docs||[];
  const activeDoc=noteActiveId?libDocs.find(x=>x.id===noteActiveId):null;

  const sideMenu=`<aside class="models-sidebar">
    <div class="pillbar" style="margin-bottom:4px"><b>Notes</b><label class="b sm" style="margin:0;cursor:pointer">+ Import<input type="file" id="noteReaderFile" accept=".pdf,.pptx,.docx,.txt,.md" style="display:none"></label></div>
    ${libDocs.map(d=>`<button class="b sm models-nav-btn${activeDoc&&activeDoc.id===d.id?' pri':''}" data-a="notesel" data-id="${esc(d.id)}">${esc(d.title.slice(0,26))}</button>`).join('')||'<div class="m" style="font-size:12px">Import .pdf, .pptx, .docx, .txt, or .md above.</div>'}
    ${textDocs.length?`<div class="m" style="margin-top:8px"><b>Saved Links / Text</b></div>${textDocs.map(d=>`<button class="b sm models-nav-btn" data-a="notetxtread" data-id="${esc(d.id)}">${esc(d.title.slice(0,26))}</button>`).join('')}`:''}
    <div style="border-top:1px solid var(--bd);margin:8px 0 4px;padding-top:8px" class="m"><b>Transmit</b></div>
    ${activeDoc?`<button class="b sm models-nav-btn" data-a="libdocgen" data-id="${esc(activeDoc.id)}">Send → Cards</button>`:''}
    ${rMsg?`<div class="m" style="font-size:11.5px;margin-top:4px">${esc(rMsg)}</div>`:''}
  </aside>`;

  if(noteReaderActive&&activeDoc&&cd&&cd.id===activeDoc.id){
    const R=S.rd, isOrig=cd.isPdf&&R.pdfMode=='orig';
    const pg=(rtx[cd.pos]||'').replace(/-\n/g,'');
    const paras=pg.split(/\n\s*\n/).filter(Boolean);
    const thMap={paper:['#fbfaf7','#111315'],cream:['#f4ecd8','#2a2219'],blue:['#e6eef6','#102136'],dark:['#121417','#f2f0e8']};
    const th=thMap[R.th]||thMap.cream;
    const bodyContent=isOrig
      ?`<div class="pdf-wrap"><canvas id="pdfCanvas" class="pdf-canvas ${R.th=='cream'?'tint-cream':R.th=='blue'?'tint-blue':R.th=='dark'?'tint-dark':''}"></canvas></div>`
      :`<div class="reader-fs-page" style="background:${th[0]};color:${th[1]};font-family:${R.f=='Atkinson'?"'Atkinson Hyperlegible'":R.f},sans-serif;font-size:${R.s}px;line-height:${R.l};padding:22px;border:1px solid var(--bd);margin:10px auto;max-width:780px">${paras.length?paras.map(p=>`<p>${esc(p)}</p>`).join(''):'<i>No selectable text on this page.</i>'}</div>`;
    v.innerHTML=`<div class="models-shell">
      ${sideMenu}
      <div class="c sq-card">
        <div class="pillbar" style="border-bottom:1px solid var(--bd);padding-bottom:8px">
          <div>
            <b>${esc(cd.title)}</b>
            <span class="m"> · Page ${cd.pos+1}/${cd.n}</span>
          </div>
          <div class="sf-actions-tight">
            ${cd.isPdf?`<button class="b sm" data-a="rtogpdf">${isOrig?esc(tr('reflow')):esc(tr('origPdf'))}</button>`:''}
            <button class="b sm" data-a="rtts">${rSpk?'Stop':'Listen'}</button>
            <button class="b sm" data-a="rhl">+ Highlight</button>
            <button class="b sm" data-a="libdocgen" data-id="${esc(cd.id)}">→ Cards</button>
            <button class="b sm pri" data-a="notefinish">Finish Note</button>
          </div>
        </div>
        ${bodyContent}
        <div style="display:flex;gap:8px;align-items:center;margin-top:10px">
          <button class="b sm" data-a="rprev"${cd.pos<=0?' disabled':''}>‹ Prev</button>
          <input id="rj" type="range" min="1" max="${cd.n}" value="${cd.pos+1}" style="flex:1">
          <button class="b sm" data-a="rnext"${cd.pos>=cd.n-1?' disabled':''}>Next ›</button>
        </div>
      </div>
    </div>`;
    if(isOrig&&typeof renderPdfPageCanvas==='function')setTimeout(renderPdfPageCanvas,20);
    return;
  }

  v.innerHTML=`<div class="models-shell">
    ${sideMenu}
    <div class="c sq-card">
      <h2>Notes Reader</h2>
      <div class="m" style="margin-bottom:12px">Select any note or slide deck from the left menu to begin with a Pregame Reflection, read in place, and close with a Post-Session Reflection.</div>
      ${libDocs.length?`<div class="grid-2">${libDocs.map(d=>`<div class="sq-tile">
        <div style="font-weight:600">${esc(d.title)}</div>
        <div class="m" style="margin:4px 0 8px">${esc(d.ext||(d.isPdf?'PDF':'TXT'))} · Page ${(d.pos||0)+1}/${d.n}</div>
        <div class="sf-actions-tight">
          <button class="b pri sm" data-a="notesel" data-id="${esc(d.id)}">Open Note</button>
          <button class="b sm" data-a="libdocgen" data-id="${esc(d.id)}">→ Cards</button>
          <button class="b sm" data-a="rdel" data-id="${esc(d.id)}">✕</button>
        </div>
      </div>`).join('')}</div>`:`<div class="sq-tile">
        <div style="font-weight:600;margin-bottom:6px">Import Slides or Notes</div>
        <label class="b pri sm" style="margin:0;cursor:pointer">Choose .pdf / .pptx / .docx / .txt / .md<input type="file" id="noteReaderFile" accept=".pdf,.pptx,.docx,.txt,.md" style="display:none"></label>
      </div>`}
    </div>
  </div>`;
}
