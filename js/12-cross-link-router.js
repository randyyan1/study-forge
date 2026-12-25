// ==================== CROSS-SECTION LINKING HUB & UNIFIED IMPORTER ====================
// Coordinates Study <-> Reader <-> Models <-> Problems <-> Labs <-> Journal <-> Finance <-> Matrix via SFBus.
window.SFLink = (() => {
  async function openDocInReader(docId, { fromSec = 'study' } = {}) {
    let doc = (S.lib || []).find(x => x.id === docId);
    if (!doc) {
      const note = (S.docs || []).find(x => x.id === docId);
      if (!note || !note.body) {
        toast('Document has no readable text');
        return false;
      }
      const pages = [];
      let curP = '';
      String(note.body).split(/\n\s*\n/).forEach(p => {
        if ((curP + p).length > 1800 && curP) { pages.push(curP.trim()); curP = ''; }
        curP += p + '\n\n';
      });
      if (curP.trim()) pages.push(curP.trim());
      const fid = rid();
      const putPgs = (window.SFStorage && SFStorage.tputPages) ? SFStorage.tputPages : tput;
      await putPgs(fid, pages);
      doc = { id: fid, title: note.title, n: pages.length || 1, pos: 0, hl: [], isPdf: false, ext: 'TXT', wpm: (S.rd && S.rd.baseWpm) || 210 };
      doc.ts = Date.now(); S.lib.push(doc);
      save();
    }
    cd = doc;
    const getPgs = (window.SFStorage && SFStorage.tgetPages) ? SFStorage.tgetPages : tget;
    rtx = (await getPgs(doc.id)) || [];
    pdfDocObj = null;
    readerFs = false;
    readerChrome = true;
    rsOpen = false;
    rHlOpen = false;
    rBmOpen = false;
    rToolsOpen = false;
    rQuickMode = '';
    rLastDocKey = '';
    if (doc.isPdf) {
      const raw = await tget(doc.id + '_raw');
      if (raw && typeof loadPdfJs === 'function') {
        try {
          await loadPdfJs();
          pdfDocObj = await pdfjsLib.getDocument({ data: new Uint8Array(raw) }).promise;
        } catch (_) {
          S.rd.pdfMode = 'reflow';
          pdfDocObj = null;
        }
      }
    }
    pageActiveMs = 0;
    if (typeof resumeReaderClock === 'function') resumeReaderClock();
    else pageStartTs = Date.now();
    doc.openedAt = Date.now();
    if (window.SFBus) SFBus.emit('link:reader', { id: doc.id, from: fromSec, title: doc.title });
    setRoute('read', 'reader');
    return true;
  }

  async function importFileToReader(file, meta = {}) {
    if (!file) return null;
    if (window.SFPicNotes && SFPicNotes.isImageFile(file)) {
      const res = await SFPicNotes.importPicturesToNote([file], meta, {
        onStatus: msg => { rMsg = msg; if (typeof render === 'function') render(true); }
      });
      return res && res.doc ? res.doc : null;
    }
    const name = file.name || 'Imported Note';
    const extMatch = name.match(/\.([a-z0-9]+)$/i);
    const extLow = extMatch ? extMatch[1].toLowerCase() : 'txt';
    const isPdf = extLow === 'pdf';
    const isZipDoc = extLow === 'pptx' || extLow === 'docx';
    const fid = rid();
    let pages = [];

    if (isPdf) {
      const buf = await file.arrayBuffer();
      await tput(fid + '_raw', buf.slice(0));
      await loadPdfJs();
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
      for (let i = 1; i <= pdf.numPages; i++) {
        const c = await (await pdf.getPage(i)).getTextContent();
        pages.push(c.items.map(x => x.str + (x.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' ').trim());
      }
    } else if (isZipDoc) {
      const buf = await file.arrayBuffer();
      if (typeof extractZipSlidePages === 'function') {
        pages = await extractZipSlidePages(buf);
      }
      if (!pages.length) {
        if (typeof DecompressionStream !== 'function') {
          throw new Error('This browser cannot decompress .' + extLow + ' files directly — export as PDF or TXT and re-import.');
        }
        throw new Error('No readable text slides found in ' + name + '.');
      }
    } else {
      const txt = await file.text();
      let curP = '';
      txt.split(/\n\s*\n/).forEach(p => {
        if ((curP + p).length > 1800 && curP) { pages.push(curP.trim()); curP = ''; }
        curP += p + '\n\n';
      });
      if (curP.trim()) pages.push(curP.trim());
    }

    if (!pages.length) pages = [''];
    const putPgs = (window.SFStorage && SFStorage.tputPages) ? SFStorage.tputPages : tput;
    await putPgs(fid, pages);
    const extBadge = isPdf ? 'PDF' : extLow === 'pptx' ? 'PPTX' : extLow === 'docx' ? 'DOCX' : 'TXT';
    const doc = {
      id: fid,
      title: name.replace(/\.\w+$/, ''),
      n: pages.length || 1,
      pos: 0,
      hl: [],
      isPdf,
      ext: extBadge,
      wpm: (S.rd && S.rd.baseWpm) || 210,
      program: String((meta && meta.program) || '').trim(),
      year: String((meta && meta.year) || '').trim(),
      course: String((meta && meta.course) || '').trim(),
      unit: String((meta && meta.unit) || '').trim()
    };
    doc.ts = Date.now(); S.lib.push(doc);
    save();
    if (window.SFBus) SFBus.emit('notes:imported', { id: fid, title: doc.title, ext: extBadge });
    return doc;
  }

  function startQueueReview(cardsList, label = 'Flashcard Review') {
    const list = (cardsList || []).filter(Boolean);
    if (!list.length) {
      toast('Select a deck with cards first');
      return;
    }
    focusCardId = null;
    curCard = null;
    cardShown = false;
    cardFb = '';
    cardAns = '';
    curConf = '';
    whyNote = '';
    cardOptOpen = false;
    cardEditOpen = false;
    if (window.SFBrain && SFBrain.preloadDeckOptions) SFBrain.preloadDeckOptions(label);
    openGoalGate('Study', label, (goal, min) => {
      // A card may enter a merged/interleaved source more than once; count and review each ID once.
      reviewQueue = [...new Set(list.map(c => c.id).filter(Boolean))];
      reviewSessionTotal = reviewQueue.length;
      reviewAnsweredCount = 0;
      reviewActive = true;
      reviewFs = true;
      studyPregameDone = true;
      cardStartedTs = Date.now();
      activeSession = { kind: 'Study', title: label, goal, targetMin: min, t0: Date.now() };
      render();
    });
  }

  function startDeckReview(targetDeck = 'All', queryFilter = '') {
    deck = targetDeck || 'All';
    if (queryFilter !== undefined) reviewQuery = queryFilter;
    focusCardId = null;
    curCard = null;
    cardShown = false;
    cardFb = '';
    cardAns = '';
    curConf = '';
    whyNote = '';
    cardOptOpen = false;
    cardEditOpen = false;
    if (window.SFBrain && SFBrain.preloadDeckOptions) SFBrain.preloadDeckOptions(deck);
    const label = deck === 'All' ? (reviewQuery ? `Search: ${reviewQuery}` : 'Flashcard Review') : deck;
    openGoalGate('Study', label, (goal, min) => {
      const pool = (S.cards || []).filter(c => targetDeck === 'All' || c.deck === targetDeck || c.course === targetDeck);
      const duePool = pool.filter(c => (c.due || 0) <= Date.now());
      reviewQueue = (duePool.length ? duePool : pool).map(c => c.id);
      reviewSessionTotal = reviewQueue.length;
      reviewAnsweredCount = 0;
      reviewActive = true;
      reviewFs = true;
      studyPregameDone = true;
      cardStartedTs = Date.now();
      activeSession = { kind: 'Study', title: label, goal, targetMin: min, t0: Date.now() };
      render();
    });
  }

  function finishDeckReview() {
    const label = (activeSession && activeSession.title) || (deck === 'All' ? 'Flashcard Review' : deck);
    activeSession = activeSession || { kind: 'Study', title: label, t0: Date.now() - 60000 };
    reviewActive = false;
    reviewFs = false;
    reviewQueue = [];
    reviewSessionTotal = 0;
    reviewAnsweredCount = 0;
    cardStartedTs = 0;
    focusCardId = null;
    cardOptOpen = false;
    cardEditOpen = false;
    openPostReflect();
    render();
  }

  // Keep Brain & preloaded card helpers quietly synchronized across sections
  if (window.SFBus) {
    SFBus.on('lab:completed', () => { if (window.SFBrain && SFBrain.getMatrix) SFBrain.getMatrix(); });
    SFBus.on('problem:solved', () => { if (window.SFBrain && SFBrain.getMatrix) SFBrain.getMatrix(); });
    SFBus.on('book:updated', () => { if (window.SFBrain && SFBrain.getMatrix) SFBrain.getMatrix(); });
  }
  setTimeout(() => {
    if (window.SFBrain && SFBrain.preloadDeckOptions && (S.cards || []).length) {
      SFBrain.preloadDeckOptions('');
    }
  }, 600);

  return {
    openDocInReader,
    importFileToReader,
    startQueueReview,
    startDeckReview,
    finishDeckReview
  };
})();
