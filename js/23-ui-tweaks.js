// ==================== HOME TABS, CARD PREVIEW, TOUCH & PENCIL ====================
(()=>{
  // Show the stylus/ink controls as soon as a pen is detected (or on a device where a pen was used before).
  const html=document.documentElement;
  const ensurePenBadge=()=>{
    let b=document.getElementById('sfPenBadge');
    if(b)return b;
    const top=document.querySelector('.topbar');
    if(!top)return null;
    b=document.createElement('span');
    b.id='sfPenBadge';
    b.className='badge ok';
    b.title='A stylus/pen was detected. Ink and Write with stylus tools are available.';
    b.textContent='✎ Stylus ready';
    top.appendChild(b);
    return b;
  };
  const markPen=()=>{
    if(html.classList.contains('has-pen'))return;
    html.classList.add('has-pen');
    try{localStorage.setItem('sf-pen','1')}catch(_){}
    ensurePenBadge();
  };
  try{if(localStorage.getItem('sf-pen')==='1')html.classList.add('has-pen')}catch(_){}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ensurePenBadge);else ensurePenBadge();
  addEventListener('pointerdown',e=>{if(e.pointerType==='pen')markPen()},true);
  addEventListener('pointermove',e=>{if(e.pointerType==='pen')markPen()},{capture:true,passive:true});
  const css=document.createElement('style');
  css.textContent=`html:not(.has-pen) .sf-ink-bar{display:none!important}
  html:not(.has-pen) .sf-ink-bar.sf-ink-card{display:block!important}
  #sfPenBadge{display:none!important}
  html.has-pen #sfPenBadge{display:inline-flex!important;align-items:center;gap:4px;margin-left:4px;font-size:11px;padding:3px 7px;white-space:nowrap}
  .sf-peek{position:fixed;inset:0;z-index:999;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px}
  .sf-peek>div{width:100%;max-width:480px;max-height:80vh;overflow:auto;white-space:pre-wrap}`;
  document.head.appendChild(css);
  window.sfSizeSelects=()=>{
    document.querySelectorAll('select').forEach(sel=>{
      const opt=sel.options[sel.selectedIndex];
      if(!opt)return;
      const probe=document.createElement('span');
      const cs=getComputedStyle(sel);
      probe.style.cssText='position:absolute;visibility:hidden;white-space:nowrap;font-family:'+cs.fontFamily+';font-size:'+cs.fontSize+';font-weight:'+cs.fontWeight+';font-style:'+cs.fontStyle+';letter-spacing:'+cs.letterSpacing;
      probe.textContent=opt.textContent||'';
      document.body.appendChild(probe);
      const w=Math.ceil(probe.getBoundingClientRect().width)+parseFloat(cs.paddingLeft||0)+parseFloat(cs.paddingRight||0)+36;
      probe.remove();
      sel.style.width=Math.max(w,48)+'px';
    });
  };
  document.addEventListener('change',e=>{if(e.target&&e.target.tagName==='SELECT'&&window.sfSizeSelects)sfSizeSelects()});
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{if(window.sfSizeSelects)sfSizeSelects()});
  const sizeSelectsSoon=()=>{if(!window.sfSizeSelects)return;if(window._sfSelSizeRaf)return;window._sfSelSizeRaf=requestAnimationFrame(()=>{window._sfSelSizeRaf=0;sfSizeSelects()})};
  const watchSelects=()=>{
    if(!document.body||window._sfSelWatch)return;
    window._sfSelWatch=true;
    new MutationObserver(sizeSelectsSoon).observe(document.body,{childList:true,subtree:true});
    sizeSelectsSoon();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',watchSelects);else watchSelects();
  addEventListener('resize',sizeSelectsSoon);
  addEventListener('orientationchange',sizeSelectsSoon);

  // Finger swipe turns reader pages
  let x0=null,y0=0;
  addEventListener('touchstart',e=>{const t=e.touches[0];x0=e.touches.length===1&&e.target.closest('#v')&&!e.target.closest('input,textarea,.sf-ink-bar')?t.clientX:null;y0=t.clientY},{passive:true});
  addEventListener('touchend',e=>{
    if(x0===null||String(getSelection()))return;
    const t=e.changedTouches[0],dx=t.clientX-x0,dy=t.clientY-y0;x0=null;
    if(Math.abs(dx)<70||Math.abs(dx)<2*Math.abs(dy))return;
    const b=document.querySelector(`#v [data-a="${dx<0?'rnext':'rprev'}"]`);if(b&&!b.disabled)b.click();
  },{passive:true});

  // Windowed flashcard preview
  ACTIONS.revfocuscard=t=>{
    const c=S.cards.find(x=>x.id==t.dataset.id);if(!c)return;
    const key=k=>[k.program,k.year,k.course||k.deck,k.unit].join('|');
    const list=S.cards.filter(k=>key(k)===key(c));
    let i=list.indexOf(c),back=false;
    const o=document.createElement('div');o.className='sf-peek';
    const draw=()=>{const k=list[i];o.innerHTML=`<div class="c sq-card"><div class="m">${i+1} / ${list.length} · ${back?'Back':'Front'}</div>
      <p style="font-size:18px">${esc(back?k.back:k.front)}</p>
      <button class="b sm" data-p="prev">←</button> <button class="b sm pri" data-p="flip">Flip</button> <button class="b sm" data-p="next">→</button> <button class="b sm" data-p="close">Close</button></div>`};
    o.onclick=e=>{
      const p=e.target===o?'close':e.target.dataset.p;if(!p)return;
      e.stopPropagation();
      if(p==='close')return o.remove();
      if(p==='flip')back=!back;else{i=(i+(p==='next'?1:list.length-1))%list.length;back=false}
      draw();
    };
    addEventListener('hashchange',()=>o.remove(),{once:true});
    draw();document.body.appendChild(o);
  };
  // Pop-ups that use a separate layer should also close on Escape / browser Back.
  document.addEventListener('click',e=>{
    if(typeof rToolsOpen==='undefined')return;
    if(!(rToolsOpen||rsOpen||rHlOpen||rBmOpen))return;
    if(e.target.closest('.reader-more-panel,.reader-primary-bar,.reader-quick-panel,.sf-ink-bar,[data-a="rtools"],[data-a="rset"],[data-a="rhlview"],[data-a="rbmview"],[data-a="rhl"],[data-a="rbm"]'))return;
    if(!e.target.closest('.reader-fs-scroll,.sf-page-surface,.reader-inline-wrap'))return;
    rToolsOpen=false;rsOpen=false;rHlOpen=false;rBmOpen=false;
    if(typeof render==='function')render();
  });
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape')return;
    const p=document.querySelector('.sf-peek');if(p){p.remove();return}
    if(matrixWhatIfOpen){matrixWhatIfOpen=false;matrixPreviewWeights=null;render();return}
    if(matrixSearchOpen){matrixSearchOpen=false;render();return}
    if(matrixAddOpen){matrixAddOpen=false;render();return}
  });
})();
