// ==================== APPLE PENCIL / STYLUS INK LAYER & IN-READER PAGE NOTES ====================
// Supports pressure-sensitive Apple Pencil (PointerEvent pointerType==='pen') with palm rejection,
// highlighter/eraser/select modes, persistent IndexedDB vector strokes, and per-page margin notes.
window.SFInk = (() => {
  const SWATCHES = ['#1e293b', '#1d4ed8', '#be123c', '#145343', '#facc15'];
  let inkOpen = false;
  let tool = 'pen'; // 'pen' | 'highlighter' | 'eraser' | 'select'
  let color = '#1e293b';
  let baseSize = 2.6;
  let _drawing = false;
  let _activeCanvas = null;
  let _activeStroke = null;
  let _activeDocId = '';
  let _activePage = 1;
  let _pointerId = null;
  let _ro = null;
  const _cache = {}; // docId -> { [pageNum]: Array<{tool,color,size,pts}> }
  const _loading = {};

  function isDrawing() {
    return _drawing;
  }

  function isOpen() {
    return inkOpen;
  }

  function getDocStrokes(docId) {
    if (!docId) return {};
    if (!_cache[docId]) _cache[docId] = {};
    return _cache[docId];
  }

  async function ensureLoaded(docId) {
    if (!docId || _cache[docId]) return _cache[docId] || {};
    if (_loading[docId]) return _loading[docId];
    _loading[docId] = (async () => {
      try {
        const stored = typeof tget === 'function' ? await tget('ink_' + docId) : null;
        _cache[docId] = (stored && typeof stored === 'object') ? stored : {};
      } catch (_) {
        _cache[docId] = {};
      }
      delete _loading[docId];
      redrawAllVisible(document.getElementById('v') || document);
      return _cache[docId];
    })();
    return _loading[docId];
  }

  function persist(docId) {
    if (!docId || typeof tput !== 'function') return;
    const data = _cache[docId] || {};
    tput('ink_' + docId, data).catch(() => {});
  }

  function toolbarHTML(doc, curPage, opts) {
    if (!inkOpen || !doc) return '';
    const pNum = Math.max(1, +curPage || 1);
    const pNote = (doc.pnotes && typeof doc.pnotes === 'object' && doc.pnotes[pNum]) ? String(doc.pnotes[pNum]) : '';
    const tools = [
      ['pen', 'Pen'],
      ['highlighter', 'Highlighter'],
      ['eraser', 'Eraser'],
      ['select', 'Select / Scroll']
    ];
    return `<div class="sf-ink-bar${opts&&opts.hand?' sf-ink-card':''}${typeof readerFs !== 'undefined' && readerFs ? ' is-fs' : ''}">
      <div class="sf-ink-row">
        <div class="sf-actions-tight">
          ${tools.map(([k, lbl]) => `<button type="button" class="b sm${tool === k ? ' pri' : ''}" style="margin:0" data-ink-act="tool" data-v="${k}">${lbl}</button>`).join('')}
        </div>
        <div class="sf-actions-tight">
          ${SWATCHES.map(hex => `<button type="button" class="sf-ink-swatch${color === hex ? ' on' : ''}" style="background:${hex}" data-ink-act="color" data-v="${hex}" aria-label="Color ${hex}"></button>`).join('')}
          <button type="button" class="b sm" style="margin:0" data-ink-act="undo" data-doc="${esc(doc.id)}" data-page="${pNum}">Undo</button>
          <button type="button" class="b sm" style="margin:0" data-ink-act="clear" data-doc="${esc(doc.id)}" data-page="${pNum}">Clear Page</button>
        </div>
      </div>
      ${opts&&opts.card?'':`<textarea class="sf-ink-pnote" data-ink-pnote="${pNum}" placeholder="In-reader margin note (p.${pNum}) — Apple Pencil Scribble or keyboard">${esc(pNote)}</textarea>`}
    </div>`;
  }

  function layerHTML(docId, pageNum) {
    const active = inkOpen && tool !== 'select';
    return `<canvas class="sf-ink-canvas${active ? ' ink-active' : ''}" data-ink-doc="${esc(docId)}" data-ink-page="${Math.max(1, +pageNum || 1)}"></canvas>`;
  }

  function drawStroke(ctx, stroke, w, h) {
    const pts = stroke && stroke.pts;
    if (!pts || !pts.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (stroke.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = Math.max(12, (stroke.size || 2.6) * 5.2);
    } else if (stroke.tool === 'highlighter') {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.34;
      ctx.strokeStyle = stroke.color || '#facc15';
      ctx.lineWidth = Math.max(14, (stroke.size || 2.6) * 6.0);
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.strokeStyle = stroke.color || '#1e293b';
      const p0 = pts[0][2] != null ? pts[0][2] : 0.5;
      ctx.lineWidth = Math.max(1.2, (stroke.size || baseSize) * (0.45 + p0 * 1.1));
    }

    if (pts.length === 1) {
      const x = pts[0][0] * w, y = pts[0][1] * h;
      ctx.beginPath();
      ctx.arc(x, y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fillStyle = stroke.tool === 'eraser' ? 'rgba(0,0,0,1)' : (stroke.color || '#1e293b');
      ctx.fill();
      ctx.restore();
      return;
    }

    ctx.beginPath();
    ctx.moveTo(pts[0][0] * w, pts[0][1] * h);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], n = pts[i + 1];
      const mx = ((p[0] + n[0]) * 0.5) * w;
      const my = ((p[1] + n[1]) * 0.5) * h;
      if (stroke.tool === 'pen') {
        const pr = p[2] != null ? p[2] : 0.5;
        ctx.lineWidth = Math.max(1.1, (stroke.size || baseSize) * (0.4 + pr * 1.15));
      }
      ctx.quadraticCurveTo(p[0] * w, p[1] * h, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0] * w, last[1] * h);
    ctx.stroke();
    ctx.restore();
  }

  function redrawCanvas(cv) {
    if (!cv) return;
    const surface = cv.closest('.sf-page-surface') || cv.parentElement;
    if (!surface) return;
    const rect = surface.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const docId = cv.dataset.inkDoc;
    const pageNum = +cv.dataset.inkPage || 1;
    const strokes = (getDocStrokes(docId)[pageNum]) || [];
    for (let i = 0; i < strokes.length; i++) {
      drawStroke(ctx, strokes[i], w, h);
    }
  }

  function redrawAllVisible(root) {
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll('.sf-ink-canvas').forEach(cv => redrawCanvas(cv));
  }

  function effectiveToolForPointer(e) {
    // Apple Pencil / stylus ALWAYS writes or erases immediately (palm rejection for fingers)
    if (e.pointerType === 'pen') {
      return (tool === 'highlighter' || tool === 'eraser') ? tool : 'pen';
    }
    if (inkOpen && tool !== 'select') return tool;
    return null;
  }

  function normPoint(e, surface) {
    const rect = surface.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / w));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / h));
    const rawP = (e.pointerType === 'pen' && e.pressure > 0) ? e.pressure : 0.5;
    const tiltBoost = (e.pointerType === 'pen' && (Math.abs(e.tiltX || 0) + Math.abs(e.tiltY || 0)) > 25) ? 0.12 : 0;
    const pressure = Math.max(0.15, Math.min(1.0, Math.round((rawP + tiltBoost) * 100) / 100));
    return [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000, pressure];
  }

  function bindSurface(surface) {
    if (!surface || surface._sfInkBound) return;
    surface._sfInkBound = true;
    const cv = surface.querySelector('.sf-ink-canvas');
    if (!cv) return;

    surface.addEventListener('pointerdown', e => {
      if (e.target && e.target.closest && e.target.closest('button, a, input, textarea, select')) return;
      const effTool = effectiveToolForPointer(e);
      if (!effTool) return;
      const docId = cv.dataset.inkDoc;
      const pageNum = +cv.dataset.inkPage || 1;
      if (!docId) return;
      e.preventDefault();
      if (surface.setPointerCapture) {
        try { surface.setPointerCapture(e.pointerId); } catch (_) {}
      }
      _drawing = true;
      _pointerId = e.pointerId;
      _activeCanvas = cv;
      _activeDocId = docId;
      _activePage = pageNum;
      const pt = normPoint(e, surface);
      const stroke = {
        tool: effTool,
        color: effTool === 'highlighter' ? (color === '#1e293b' ? '#facc15' : color) : color,
        size: baseSize,
        pts: [pt]
      };
      const store = getDocStrokes(docId);
      if (!Array.isArray(store[pageNum])) store[pageNum] = [];
      store[pageNum].push(stroke);
      _activeStroke = stroke;
      redrawCanvas(cv);
    });

    surface.addEventListener('pointermove', e => {
      if (!_drawing || e.pointerId !== _pointerId || !_activeStroke || _activeCanvas !== cv) return;
      e.preventDefault();
      const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
      for (let i = 0; i < events.length; i++) {
        _activeStroke.pts.push(normPoint(events[i], surface));
      }
      redrawCanvas(cv);
    });

    const finishStroke = e => {
      if (!_drawing || (e && _pointerId !== null && e.pointerId !== _pointerId)) return;
      _drawing = false;
      const docId = _activeDocId;
      _activeStroke = null;
      _activeCanvas = null;
      _pointerId = null;
      if (docId) {
        persist(docId);
        if (window.SFBus) SFBus.emitLight ? SFBus.emitLight('ink:stroke', { docId, page: _activePage }) : SFBus.emit('ink:stroke', { docId, page: _activePage });
      }
    };
    surface.addEventListener('pointerup', finishStroke);
    surface.addEventListener('pointercancel', finishStroke);
  }

  function afterRender(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const surfaces = scope.querySelectorAll('.sf-page-surface,.sf-card-ink-surface');
    if (!surfaces.length) return;
    const activeCapture = inkOpen && tool !== 'select';
    const docIds = new Set();
    if (!_ro && typeof ResizeObserver === 'function') {
      _ro = new ResizeObserver(entries => {
        for (const ent of entries) {
          const cv = ent.target.querySelector && ent.target.querySelector('.sf-ink-canvas');
          if (cv) redrawCanvas(cv);
        }
      });
    }
    surfaces.forEach(s => {
      s.classList.toggle('ink-capture', activeCapture);
      bindSurface(s);
      const cv = s.querySelector('.sf-ink-canvas');
      if (cv) {
        if (cv.dataset.inkDoc) docIds.add(cv.dataset.inkDoc);
        redrawCanvas(cv);
      }
      if (_ro && !s._sfInkObserved) {
        s._sfInkObserved = true;
        _ro.observe(s);
      }
    });
    docIds.forEach(id => {
      if (!_cache[id]) ensureLoaded(id);
    });
  }

  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-ink-act]');
    if (!btn) return;
    const act = btn.dataset.inkAct;
    if (act === 'tog') {
      inkOpen = !inkOpen;
      if (inkOpen && tool === 'select') tool = 'pen';
      render();
    } else if (act === 'tool') {
      tool = btn.dataset.v || 'pen';
      render();
    } else if (act === 'color') {
      color = btn.dataset.v || '#1e293b';
      if (tool === 'eraser' || tool === 'select') tool = 'pen';
      render();
    } else if (act === 'undo') {
      const docId = btn.dataset.doc || (typeof cd !== 'undefined' && cd ? cd.id : '');
      const pNum = +btn.dataset.page || (typeof cd !== 'undefined' && cd ? (cd.pos || 0) + 1 : 1);
      const store = getDocStrokes(docId);
      if (Array.isArray(store[pNum]) && store[pNum].length) {
        store[pNum].pop();
        persist(docId);
        redrawAllVisible(document.getElementById('v') || document);
      }
    } else if (act === 'clear') {
      const docId = btn.dataset.doc || (typeof cd !== 'undefined' && cd ? cd.id : '');
      const pNum = +btn.dataset.page || (typeof cd !== 'undefined' && cd ? (cd.pos || 0) + 1 : 1);
      const store = getDocStrokes(docId);
      if (Array.isArray(store[pNum]) && store[pNum].length) {
        store[pNum] = [];
        persist(docId);
        redrawAllVisible(document.getElementById('v') || document);
      }
    }
  });

  document.addEventListener('input', e => {
    const el = e.target;
    if (!el || !el.dataset || !el.dataset.inkPnote || typeof cd === 'undefined' || !cd) return;
    const pNum = Math.max(1, +el.dataset.inkPnote || 1);
    cd.pnotes = (cd.pnotes && typeof cd.pnotes === 'object') ? cd.pnotes : {};
    cd.pnotes[pNum] = el.value;
    if (typeof save === 'function') save();
  }, { passive: true });

  function strokeCount(docId, pageNum) {
    if (!docId || !_cache[docId]) return 0;
    const arr = _cache[docId][Math.max(1, +pageNum || 1)];
    return Array.isArray(arr) ? arr.length : 0;
  }

  return {
    isOpen,
    isDrawing,
    strokeCount,
    toolbarHTML,
    layerHTML,
    afterRender,
    ensureLoaded,
    redrawAllVisible
  };
})();
