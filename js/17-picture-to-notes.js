// ==================== PICTURE-TO-NOTES OCR ENGINE (HANDWRITING & PAGE TRANSCRIPTION) ====================
// Converts single or multi-page images of handwritten / printed notes into structured StudyForge Notes.
// Uses adaptive illumination-normalized canvas preprocessing + Gemini Vision (if configured) or local Tesseract.js v5 OCR.
window.SFPicNotes = (() => {
  const TESS_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
  let _tessReady = null;
  let _worker = null;
  let _workerLang = '';

  function isImageFile(file) {
    if (!file) return false;
    const t = String(file.type || '').toLowerCase();
    if (t.startsWith('image/')) return true;
    return /\.(png|jpe?g|webp|bmp|gif)$/i.test(String(file.name || ''));
  }

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (!_tessReady) {
      _tessReady = loadJS(TESS_CDN).then(() => {
        if (!window.Tesseract) throw new Error('OCR engine unavailable');
        return window.Tesseract;
      }).catch(e => {
        _tessReady = null;
        throw e;
      });
    }
    return _tessReady;
  }

  async function getWorker(lang) {
    const T = await loadTesseract();
    if (_worker && _workerLang === lang) return _worker;
    if (_worker) {
      try { await _worker.terminate(); } catch (_) {}
      _worker = null;
    }
    _worker = await T.createWorker(lang);
    _workerLang = lang;
    return _worker;
  }

  function loadImageElement(fileOrBlob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(fileOrBlob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not decode image'));
      };
      img.src = url;
    });
  }

  // Adaptive integral-image background normalization: removes notebook paper tint, ruled lines & phone shadow gradients
  async function preprocessWritingImage(fileOrBlob) {
    const img = await loadImageElement(fileOrBlob);
    const sw = Math.max(1, img.naturalWidth || img.width || 1);
    const sh = Math.max(1, img.naturalHeight || img.height || 1);

    // Display copy (preserves natural colors/diagrams for Original Layout view)
    const dispScale = Math.min(1, 1400 / Math.max(sw, sh));
    const dw = Math.max(1, Math.round(sw * dispScale));
    const dh = Math.max(1, Math.round(sh * dispScale));
    const dispCv = document.createElement('canvas');
    dispCv.width = dw; dispCv.height = dh;
    const dctx = dispCv.getContext('2d');
    dctx.fillStyle = '#ffffff';
    dctx.fillRect(0, 0, dw, dh);
    dctx.drawImage(img, 0, 0, dw, dh);
    const displayDataUrl = dispCv.toDataURL('image/jpeg', 0.84);

    // High-clarity OCR canvas with quiet-zone margin
    const minShort = 1100, maxLong = 2300, pad = 28;
    let scale = 1;
    if (Math.min(sw, sh) < minShort) scale = Math.min(2.2, minShort / Math.min(sw, sh));
    if (Math.max(sw, sh) * scale > maxLong) scale = maxLong / Math.max(sw, sh);
    const iw = Math.max(1, Math.round(sw * scale));
    const ih = Math.max(1, Math.round(sh * scale));
    const w = iw + pad * 2;
    const h = ih + pad * 2;

    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, pad, pad, iw, ih);

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const n = w * h;
    const gray = new Uint8Array(n);
    // Faint horizontal notebook ruled-line suppression: detect blue/gray high-luminance tint vs ink
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const r = d[p], g = d[p + 1], b = d[p + 2];
      // Ruled blue/cyan notebook lines have noticeably higher B than R while remaining mid-bright
      if (b - r > 28 && b > 135 && g > 120) {
        gray[i] = 246;
      } else {
        gray[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      }
    }

    // Integral image (summed-area table) using Float64Array to avoid 32-bit overflow on 4MP canvases
    const sat = new Float64Array((w + 1) * (h + 1));
    const stride = w + 1;
    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      const srcOff = y * w;
      const dstOff = (y + 1) * stride;
      const prevOff = y * stride;
      for (let x = 0; x < w; x++) {
        rowSum += gray[srcOff + x];
        sat[dstOff + x + 1] = sat[prevOff + x + 1] + rowSum;
      }
    }

    const rad = Math.max(14, Math.round(Math.min(w, h) / 26));
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - rad), y1 = Math.min(h - 1, y + rad) + 1;
      const r0 = y0 * stride, r1 = y1 * stride;
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - rad), x1 = Math.min(w - 1, x + rad) + 1;
        const area = (x1 - x0) * (y1 - y0);
        const sum = sat[r1 + x1] - sat[r0 + x1] - sat[r1 + x0] + sat[r0 + x0];
        const localBg = Math.max(40, sum / area);
        const gVal = gray[y * w + x];
        const ratio = gVal / localBg;
        // Soft contrast curve (avoids jagged hard-threshold staircase edges on cursive strokes)
        let out = 255;
        if (ratio < 0.88) {
          out = Math.max(0, Math.min(255, Math.round(((ratio - 0.42) / 0.46) * 255)));
        }
        const p = (y * w + x) * 4;
        d[p] = out; d[p + 1] = out; d[p + 2] = out; d[p + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    return { ocrCanvas: cv, displayDataUrl, width: sw, height: sh };
  }

  function cleanOcrText(raw) {
    if (!raw) return '';
    const lines = String(raw)
      .replace(/\r\n/g, '\n')
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/[\u2013\u2014]/g, '-')
      .split('\n')
      .map(l => l
        .replace(/[ \t]+/g, ' ')
        .replace(/^[|~_\\/`]{1,2}\s+/, '')
        .replace(/\s+[|~_\\/`]{1,2}$/, '')
        // Normalize OCR stray spaces around intra-word hyphens (e.g. "Frank -Starling" -> "Frank-Starling", "beta -1" -> "beta-1")
        .replace(/([A-Za-z])\s+-\s*([A-Za-z0-9])/g, '$1-$2')
        .replace(/([A-Za-z])-\s+([A-Za-z0-9])/g, '$1-$2')
        .trim()
      );

    const rawFiltered = [];
    let blankRun = 0;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l) {
        blankRun++;
        if (blankRun === 1 && rawFiltered.length) rawFiltered.push('');
        continue;
      }
      if (l.length === 1 && !/[A-Za-z0-9]/.test(l)) continue;
      blankRun = 0;
      rawFiltered.push(l);
    }

    // Rejoin soft mid-sentence line wraps while preserving headings, bullets, and numbered items as distinct paragraphs
    const isBlockStart = s => /^(\d+[.)]\s+|[-*•#]\s+|[A-Z][A-Za-z0-9 &/-]{2,60}$)/.test(s);
    const paras = [];
    let cur = '';
    for (let i = 0; i < rawFiltered.length; i++) {
      const l = rawFiltered[i];
      if (!l) {
        if (cur) { paras.push(cur); cur = ''; }
        continue;
      }
      if (!cur) {
        cur = l;
      } else if (isBlockStart(l) || (!/[.,;:?!]$/.test(cur) && isBlockStart(cur) && !/^\d+[.)]\s+|^[-*•]\s+/.test(cur))) {
        paras.push(cur);
        cur = l;
      } else if (!/[.?!:]$/.test(cur) && /^[a-z0-9(]/.test(l)) {
        cur = cur.replace(/-$/, '') + (/-$/.test(cur) ? '' : ' ') + l;
      } else {
        paras.push(cur);
        cur = l;
      }
    }
    if (cur) paras.push(cur);
    return paras.join('\n\n').trim();
  }

  async function transcribeSingleImage(file, { onStatus } = {}) {
    if (onStatus) onStatus(`Enhancing handwriting & contrast (${file.name || 'image'})…`);
    const prep = await preprocessWritingImage(file);

    // Tier 1: Multimodal Gemini Vision when online with API key
    if (typeof hasGeminiKey === 'function' && hasGeminiKey()) {
      try {
        if (onStatus) onStatus(`Transcribing writing with Vision AI (${file.name || 'image'})…`);
        const b64 = prep.displayDataUrl.split(',')[1] || '';
        if (b64) {
          const r = await askGemini(
            'Transcribe all handwritten and printed writing in this note image verbatim into clean structured text. Preserve headings, bullet points, arrows (->), formulas, and paragraph breaks. Do NOT add commentary—return ONLY the transcribed note text.',
            { partsExtra: [{ inlineData: { mimeType: 'image/jpeg', data: b64 } }], bg: false, maxOut: 1400 }
          );
          const clean = cleanOcrText(r && r.text);
          if (clean && clean.length >= 4) {
            return { text: clean, displayDataUrl: prep.displayDataUrl, engine: 'vision', confidence: 98 };
          }
        }
      } catch (_) {
        // Fall through seamlessly to local Tesseract OCR
      }
    }

    // Tier 2: Client-side Neural Tesseract.js OCR on illumination-normalized canvas
    if (onStatus) onStatus(`Running local handwriting/text OCR (${file.name || 'image'})…`);
    const lang = (typeof S !== 'undefined' && S.uiLang === 'fr') ? 'eng+fra' : 'eng';
    const worker = await getWorker(lang);
    const res = await worker.recognize(prep.ocrCanvas);
    const text = cleanOcrText(res && res.data && res.data.text);
    const conf = Math.round(+(res && res.data && res.data.confidence) || 0);
    return {
      text: text || '(No legible writing detected in image)',
      displayDataUrl: prep.displayDataUrl,
      engine: 'ocr',
      confidence: conf
    };
  }

  async function importPicturesToNote(filesInput, meta = {}, { onStatus } = {}) {
    const files = Array.from(filesInput || []).filter(isImageFile);
    if (!files.length) throw new Error('Select at least one picture (.png, .jpg, .webp)');
    const pages = [];
    const imgs = [];
    let confSum = 0;

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const stepPrefix = files.length > 1 ? `[Page ${i + 1}/${files.length}] ` : '';
      const r = await transcribeSingleImage(f, {
        onStatus: msg => { if (onStatus) onStatus(stepPrefix + msg); }
      });
      pages.push(r.text);
      imgs.push(r.displayDataUrl);
      confSum += (r.confidence || 0);
    }

    const fid = rid();
    const putPgs = (window.SFStorage && SFStorage.tputPages) ? SFStorage.tputPages : tput;
    await putPgs(fid, pages);
    await tput(fid + '_imgs', imgs);

    const rawTitle = String(meta.title || '').trim() || String(files[0].name || 'Picture Note').replace(/\.\w+$/, '');
    const doc = {
      id: fid,
      title: rawTitle,
      n: pages.length,
      pos: 0,
      hl: [],
      isPdf: false,
      hasImgs: true,
      ocrConf: Math.round(confSum / files.length),
      ext: 'OCR',
      wpm: (S.rd && S.rd.baseWpm) || 210,
      program: String(meta.program || '').trim(),
      year: String(meta.year || '').trim(),
      course: String(meta.course || '').trim(),
      unit: String(meta.unit || '').trim()
    };
    S.lib = Array.isArray(S.lib) ? S.lib : [];
    doc.ts = Date.now(); S.lib.push(doc);
    if (doc.program || doc.course || doc.unit) {
      const pr = doc.program || 'General', yr = doc.year || 'Year 1', cr = doc.course || 'General', un = doc.unit || 'General Notes';
      S.studyUnits = Array.isArray(S.studyUnits) ? S.studyUnits : [];
      if (!S.studyUnits.some(u => u.program === pr && u.year === yr && u.course === cr && u.unit === un)) {
        S.studyUnits.push({ id: rid(), program: pr, year: yr, course: cr, unit: un });
      }
    }
    save();
    if (window.SFBus) SFBus.emit('notes:imported', { id: fid, title: doc.title, ext: 'OCR', pages: pages.length });
    return { doc, pages };
  }

  return {
    isImageFile,
    preprocessWritingImage,
    cleanOcrText,
    transcribeSingleImage,
    importPicturesToNote
  };
})();
