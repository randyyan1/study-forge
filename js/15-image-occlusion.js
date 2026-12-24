// ==================== IMAGE OCCLUSION (CLOZE MATRIX FOR PICTURES) ====================
window.SFOcclusion = (() => {
  let img = '', masks = [], drag = null, labels = '', imgEl = null;
  const cache = new Map();

  function updBtn() {
    const b = $('ioCreateBtn');
    if (!b) return;
    b.disabled = !masks.length;
    b.textContent = `Create ${masks.length} Card${masks.length === 1 ? '' : 's'}`;
  }

  function editorHTML(opts) {
    const bare = !!(opts && opts.bare);
    const inner = `<div class="sf-actions">
        <label class="b sm" style="cursor:pointer">Choose Image<input type="file" id="ioFile" accept="image/*" style="display:none"></label>
      </div>
      ${img ? `<div class="io-editor"><canvas id="ioCanvas" class="io-canvas io-edit"></canvas></div>
        <textarea id="ioLabels" placeholder="Labels, one per line">${esc(labels)}</textarea>
        <div class="sf-actions">
          <button class="b sm" data-a="ioundo">Undo</button>
          <button class="b sm" data-a="ioclear">Clear</button>
          <button class="b pri sm" id="ioCreateBtn" data-a="iocreate"${masks.length ? '' : ' disabled'}>Create ${masks.length} Card${masks.length === 1 ? '' : 's'}</button>
        </div>` : ''}`;
    if (bare) return inner;
    return `<div class="c sq-card">
      <h2>Image Occlusion</h2>
      ${inner}
    </div>`;
  }

  function paintEditor(temp) {
    const cv = $('ioCanvas');
    if (!cv || !imgEl || !imgEl.complete) return;
    const W = imgEl.naturalWidth || 1, H = imgEl.naturalHeight || 1;
    if (cv.width !== W) cv.width = W;
    if (cv.height !== H) cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(imgEl, 0, 0, W, H);
    const fs = Math.max(14, Math.round(W / 40));
    ctx.font = `700 ${fs}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    masks.forEach((m, i) => {
      const rx = m.x * W, ry = m.y * H, rw = m.w * W, rh = m.h * H;
      ctx.fillStyle = 'rgba(245,158,11,.85)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.fillStyle = '#fff';
      ctx.fillText(String(i + 1), rx + rw / 2, ry + rh / 2);
    });
    if (temp) {
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = Math.max(2, Math.round(W / 280));
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(temp.x * W, temp.y * H, temp.w * W, temp.h * H);
      ctx.restore();
    }
  }

  function drawEditor(temp) {
    if (!img || !$('ioCanvas')) return;
    if (!imgEl || imgEl.src !== img) {
      imgEl = new Image();
      imgEl.onload = () => paintEditor(temp);
      imgEl.src = img;
      return;
    }
    paintEditor(temp);
  }

  function normRect(a, b) {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x, y, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
  }

  function ptFromEvent(cv, e) {
    const r = cv.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1)));
    const y = Math.max(0, Math.min(1, (e.clientY - r.top) / (r.height || 1)));
    return { x, y };
  }

  async function hydrateReview(root) {
    const list = (root || document).querySelectorAll('canvas[data-io-card]');
    for (const cv of list) {
      const id = cv.dataset.ioCard;
      const card = (S.cards || []).find(c => String(c.id) === String(id));
      if (!card || !card.io || !card.io.img) continue;
      let data = cache.get(card.io.img);
      if (!data) {
        data = await tget(card.io.img);
        if (data) cache.set(card.io.img, data);
      }
      if (!data) continue;
      const im = new Image();
      im.onload = () => {
        if (!cv.isConnected) return;
        const W = im.naturalWidth || 1, H = im.naturalHeight || 1;
        cv.width = W;
        cv.height = H;
        const ctx = cv.getContext('2d');
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(im, 0, 0, W, H);
        const shown = cv.dataset.ioShown === '1';
        (card.io.masks || []).forEach((m, j) => {
          const rx = m.x * W, ry = m.y * H, rw = m.w * W, rh = m.h * H;
          if (j !== card.io.idx) {
            ctx.fillStyle = '#9aa1ab';
            ctx.fillRect(rx, ry, rw, rh);
          } else if (shown) {
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = Math.max(4, Math.round(W / 180));
            ctx.strokeRect(rx, ry, rw, rh);
          } else {
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(rx, ry, rw, rh);
          }
        });
      };
      im.src = data;
    }
  }

  function afterRender(v) {
    if ($('ioCanvas') && img) drawEditor();
    hydrateReview(v || document);
  }

  document.addEventListener('change', e => {
    if (!e.target || e.target.id !== 'ioFile' || !e.target.files || !e.target.files[0]) return;
    const f = e.target.files[0];
    const url = URL.createObjectURL(f);
    const im = new Image();
    im.onload = () => {
      const max = 1400;
      const scale = Math.min(1, max / Math.max(im.naturalWidth || 1, im.naturalHeight || 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((im.naturalWidth || 1) * scale));
      c.height = Math.max(1, Math.round((im.naturalHeight || 1) * scale));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      img = c.toDataURL('image/jpeg', 0.85);
      masks = [];
      labels = '';
      imgEl = null;
      render();
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      toast('Could not load image');
    };
    im.src = url;
  });

  document.addEventListener('input', e => {
    if (e.target && e.target.id === 'ioLabels') labels = e.target.value;
  });

  document.addEventListener('pointerdown', e => {
    if (!e.target || e.target.id !== 'ioCanvas' || !img) return;
    e.preventDefault();
    const p = ptFromEvent(e.target, e);
    drag = { start: p, cur: p };
    drawEditor(normRect(p, p));
  });

  document.addEventListener('pointermove', e => {
    if (!drag) return;
    const cv = $('ioCanvas');
    if (!cv) { drag = null; return; }
    drag.cur = ptFromEvent(cv, e);
    drawEditor(normRect(drag.start, drag.cur));
  });

  document.addEventListener('pointerup', () => {
    if (!drag) return;
    const rect = normRect(drag.start, drag.cur);
    drag = null;
    if (rect.w > 0.01 && rect.h > 0.01) masks.push(rect);
    drawEditor();
    updBtn();
  });

  if (typeof ACTIONS !== 'undefined') {
    Object.assign(ACTIONS, {
      ioundo: () => { masks.pop(); drawEditor(); updBtn(); },
      ioclear: () => { img = ''; masks = []; labels = ''; imgEl = null; render(); },
      iocreate: async () => {
        if (!img || !masks.length) return;
        const folder = typeof importFolderChoice === 'function' ? importFolderChoice() : { program: prefillProg, year: prefillYear, course: prefillCourse, unit: prefillUnit };
        const pr = (val('impProg') || val('progIn') || folder.program || 'General').trim() || 'General';
        const yr = (val('impYear') || val('yearIn') || folder.year || 'Year 1').trim() || 'Year 1';
        const cr = (val('impCrs') || val('crsIn') || val('d') || folder.course || 'General').trim() || 'General';
        const un = (val('impUnit') || val('unitIn') || folder.unit || 'Unit 1').trim() || 'Unit 1';
        const dk = (val('d') || cr || 'General').trim() || 'General';
        const key = 'ioimg_' + rid();
        await tput(key, img);
        cache.set(key, img);
        const L = labels.split(/\r?\n/);
        const copies = masks.map(m => ({ ...m }));
        masks.forEach((_, i) => {
          const lbl = (L[i] || '').trim() || ('Mask ' + (i + 1));
          addCard('[Image] ' + lbl, lbl, dk);
          const c = S.cards[S.cards.length - 1];
          c.program = pr;
          c.year = yr;
          c.course = cr;
          c.unit = un;
          c.io = { img: key, masks: copies.map(m => ({ ...m })), idx: i };
          if (window.SFNoteEngine && SFNoteEngine.observeUserCard) SFNoteEngine.observeUserCard(c, 'io');
        });
        S.studyUnits = Array.isArray(S.studyUnits) ? S.studyUnits : [];
        if (!S.studyUnits.some(u => u.program === pr && u.year === yr && u.course === cr && u.unit === un)) {
          S.studyUnits.push({ id: rid(), program: pr, year: yr, course: cr, unit: un });
        }
        prefillProg = pr; prefillYear = yr; prefillCourse = cr; prefillUnit = un;
        const count = masks.length;
        save();
        emitCardChange({ source: 'io', count, deck: dk });
        addMsg = `Created ${count} image card${count === 1 ? '' : 's'}`;
        toast(addMsg);
        img = ''; masks = []; labels = ''; imgEl = null;
        render();
      }
    });
  }

  return { editorHTML, afterRender };
})();
