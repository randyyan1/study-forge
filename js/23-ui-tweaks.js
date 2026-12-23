// ==================== HOME TABS, CARD PREVIEW, TOUCH & PENCIL ====================
(()=>{
  // Pencil toolbar stays hidden until a stylus is actually used on this device
  addEventListener('pointerdown',e=>{if(e.pointerType==='pen')document.documentElement.classList.add('has-pen')},true);
  const css=document.createElement('style');
  css.textContent=`html:not(.has-pen) .sf-ink-bar{display:none!important}
  .sf-peek{position:fixed;inset:0;z-index:999;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px}
  .sf-peek>div{width:100%;max-width:480px;max-height:80vh;overflow:auto;white-space:pre-wrap}`;
  document.head.appendChild(css);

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
})();
