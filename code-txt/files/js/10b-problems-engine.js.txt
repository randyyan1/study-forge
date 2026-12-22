// ==================== SILENT ADAPTIVE PROBLEMS ENGINE & CODE SANDBOX ====================
// Rating & level adaptation run strictly in the background, feeding the Decision Matrix & Nightly Brief via pointers.
window.SFProblems = (() => {
  const CAT = window.SFProblemsCatalog;
  const KHAN_TRACKS = CAT ? CAT.KHAN_TRACKS : {};
  const TRACK_ORDER = CAT ? CAT.TRACK_ORDER : ['math', 'chem', 'phys', 'eng', 'mcat', 'code'];

  let curProb = null;
  let selMcq = null;
  let numVal = '';
  let codeDraft = '';
  let hintsShown = 0;
  let graded = false;
  let solvedThisProb = false;
  let lastResult = null;
  let showSol = false;
  let bgExtrapolateBusy = false;
  let probStartedTs = Date.now();
  let qaDraft = '';
  let qaBusy = false;
  let qaSearch = '';

  function ensureState() {
    S.problems = Object.assign({
      activeTrack: 'math',
      activeUnit: 'all',
      intertwine: false,
      tracks: {},
      daily: {},
      customQueue: [],
      savedConcepts: [],
      roadmapProgress: {},
      qaDb: [],
      matrixPointers: [],
      seenIds: [],
      hist: []
    }, S.problems || {});
    if (!KHAN_TRACKS[S.problems.activeTrack]) S.problems.activeTrack = 'math';
    TRACK_ORDER.forEach(tk => {
      const prev = S.problems.tracks[tk] || {};
      S.problems.tracks[tk] = Object.assign({ lvl: 2, rating: 1050, streak: 0, solved: 0, attempted: 0, weakUnits: [], avgSec: 0 }, prev);
      if (!Array.isArray(S.problems.tracks[tk].weakUnits)) S.problems.tracks[tk].weakUnits = [];
    });
    if (!S.problems.daily || typeof S.problems.daily !== 'object') S.problems.daily = {};
    if (!Array.isArray(S.problems.customQueue)) S.problems.customQueue = [];
    if (!Array.isArray(S.problems.savedConcepts)) S.problems.savedConcepts = [];
    if (!S.problems.roadmapProgress || typeof S.problems.roadmapProgress !== 'object') S.problems.roadmapProgress = {};
    if (!Array.isArray(S.problems.qaDb)) S.problems.qaDb = [];
    if (!Array.isArray(S.problems.matrixPointers)) S.problems.matrixPointers = [];
    if (!Array.isArray(S.problems.seenIds)) S.problems.seenIds = [];
    if (!Array.isArray(S.problems.hist)) S.problems.hist = [];
    return S.problems;
  }

  function silentTierFromRating(r) {
    if (r < 1050) return 1;
    if (r < 1240) return 2;
    if (r < 1450) return 3;
    return 4;
  }

  function dailyGoal() {
    return Math.max(1, Math.min(15, +(S.brain && S.brain.policy && S.brain.policy.dailyProblemGoal) || 3));
  }

  function todaySolved() {
    const P = ensureState();
    return +P.daily[today()] || 0;
  }

  function resetProblemUi(prob) {
    curProb = prob || null;
    selMcq = null;
    numVal = '';
    codeDraft = prob && prob.type === 'code' ? (prob.starter || '') : '';
    hintsShown = 0;
    graded = false;
    solvedThisProb = false;
    lastResult = null;
    showSol = false;
    qaDraft = '';
    qaBusy = false;
    probStartedTs = Date.now();
  }

  function buildOfflineProblemAnswer(prob, question) {
    const hints = Array.isArray(prob.hints) ? prob.hints : [];
    const nextHint = hints[Math.min(hintsShown, Math.max(0, hints.length - 1))] || '';
    const qLow = String(question || '').toLowerCase();
    const parts = [`[${prob.unit || 'Problem Tutor'}]`];
    if (graded && prob.sol && /sol|why|explain|answer|step|show/.test(qLow)) {
      parts.push(`Worked rationale: ${prob.sol}`);
    } else if (nextHint) {
      parts.push(`Step cue: ${nextHint}`);
    } else {
      parts.push(`Break the prompt into known inputs, governing equation/rule for ${prob.unit}, and target output units.`);
    }
    if (!graded) {
      parts.push(`Ask again after checking your answer for the full worked derivation. (Saved to Q&A DB → Decision Matrix.)`);
    }
    return parts.join(' ');
  }

  async function askProblemQuestion() {
    if (!curProb || qaBusy) return;
    const inp = $('probQaIn');
    const q = (inp ? inp.value : qaDraft).trim();
    if (!q) { toast('Type a question first'); return; }
    qaDraft = q;
    qaBusy = true;
    render();
    let ans = '';
    const targetProb = curProb;
    if (typeof hasAI === 'function' && hasAI() && navigator.onLine) {
      try {
        const meta = KHAN_TRACKS[targetProb.track] || { label: targetProb.track };
        const guide = graded
          ? 'The learner has already attempted this problem; you may walk through the exact solution clearly.'
          : 'The learner has NOT checked their answer yet; guide them Socratically without spoiling the final answer or option letter.';
        const prompt = `You are a concise STEM & coding tutor inside Study Forge (${meta.label} · ${targetProb.unit}).
Problem: ${targetProb.prompt}
${targetProb.hints && targetProb.hints.length ? 'Hints: ' + targetProb.hints.join(' | ') : ''}
${graded && targetProb.sol ? 'Solution: ' + targetProb.sol : ''}
Learner question: "${q}"
${guide} Reply in under 110 words.`;
        const r = await askGemini(prompt, { maxOut: 260, bg: false });
        ans = (r && r.text) ? String(r.text).trim() : '';
      } catch (_) {}
    }
    if (!ans) ans = buildOfflineProblemAnswer(targetProb, q);
    const P = ensureState();
    const meta = KHAN_TRACKS[targetProb.track] || { label: targetProb.track };
    P.qaDb.unshift({
      id: 'pqa_' + rid(),
      ts: Date.now(),
      d: today(),
      probId: targetProb.id || '',
      track: targetProb.track,
      label: meta.label,
      unit: targetProb.unit || 'General',
      prompt: targetProb.prompt,
      q,
      a: ans
    });
    if (P.qaDb.length > 300) P.qaDb = P.qaDb.slice(0, 300);
    updateMatrixPointer(targetProb.track, targetProb.unit, true);
    if (window.SFBus) SFBus.emit('problem:question', { track: targetProb.track, unit: targetProb.unit, q });
    qaDraft = '';
    qaBusy = false;
    save();
    render();
    setTimeout(() => { const el = $('probQaIn'); if (el) el.focus(); }, 0);
  }

  function qaToCard(id) {
    const P = ensureState();
    const item = P.qaDb.find(x => x.id === id);
    if (!item) return;
    const dk = `Problems Q&A · ${item.label || item.track}`;
    addCard(item.q, `${item.a}\n\n(Problem: ${String(item.prompt || '').slice(0, 140)})`, dk);
    const c = S.cards[S.cards.length - 1];
    c.program = 'STEM / Practice';
    c.course = item.label || item.track;
    c.unit = item.unit || 'General';
    save();
    if (window.SFBus) SFBus.emit('cards:changed', { source: 'problems-qa', count: 1, deck: dk });
    toast(`Transmitted Q&A to Cards (${dk})`);
  }

  // Matrix pointer index: stores lightweight search pointers (track, topic, difficulty) — never clones catalog
  function updateMatrixPointer(track, unit, weak) {
    const P = ensureState();
    if (!unit || unit === 'all') return;
    const idx = P.matrixPointers.findIndex(x => x.track === track && x.unit === unit);
    const entry = { track, unit, weight: weak ? 3 : 1, tier: P.tracks[track].lvl, ts: Date.now() };
    if (idx >= 0) P.matrixPointers[idx] = entry;
    else P.matrixPointers.push(entry);
    if (P.matrixPointers.length > 18) P.matrixPointers = P.matrixPointers.slice(-18);
  }

  function pickNextProblem(forceNew = false) {
    const P = ensureState();
    const tk = P.activeTrack;
    const trk = P.tracks[tk];
    const unit = P.activeUnit || 'all';

    if (!forceNew && curProb && curProb.track === tk && (unit === 'all' || curProb.unit === unit)) {
      return curProb;
    }

    // 1. Pull queued extrapolated/nightly problem matching pointer
    const qIdx = P.customQueue.findIndex(x => x && x.track === tk && (unit === 'all' || x.unit === unit));
    if (qIdx >= 0) {
      const next = P.customQueue.splice(qIdx, 1)[0];
      save();
      resetProblemUi(next);
      return next;
    }

    // 2. Query untouched immutable parametric generator using silent background tier
    const targetUnit = unit === 'all' && trk.weakUnits.length && Math.random() < 0.4 ? trk.weakUnits[0] : unit;
    const chosen = CAT
      ? CAT.generateFor(tk, targetUnit, !!P.intertwine, trk.lvl || 2)
      : null;
    resetProblemUi(chosen);
    // Quietly keep queue warm in background via AI/Matrix when online
    if (P.customQueue.length < 3) scheduleBackgroundExtrapolation(tk, unit);
    return chosen;
  }

  async function scheduleBackgroundExtrapolation(trackId, unitName) {
    if (bgExtrapolateBusy || typeof hasAI !== 'function' || !hasAI() || !navigator.onLine) return;
    const P = ensureState();
    const lastBg = +(P._lastExtrapolateTs || 0);
    if (Date.now() - lastBg < 90000) return; // gentle throttle
    const tk = trackId || P.activeTrack;
    const meta = KHAN_TRACKS[tk];
    if (!meta) return;
    const trk = P.tracks[tk];
    const targetUnit = unitName && unitName !== 'all' ? unitName : (trk.weakUnits[0] || meta.units[Math.floor(Math.random() * meta.units.length)]);
    P._lastExtrapolateTs = Date.now();
    bgExtrapolateBusy = true;
    try {
      const prompt = `Extrapolate ONE original practice problem synthesizing roadmap.sh, OpenStax, MIT OCW, LibreTexts, Paul's Math Notes, and NIH resources for subject "${meta.label}", topic "${targetUnit}", difficulty ${trk.lvl}/4.
${P.intertwine ? 'Blend cross-domain STEM / clinical context naturally.' : ''}
Return ONLY JSON:
${tk === 'code'
  ? `{"track":"code","unit":"${targetUnit}","lvl":${trk.lvl},"type":"code","source":"Extrapolated","prompt":"...","fnName":"solveFn","starter":"function solveFn(x) {\\n  \\n}","hints":["..."],"sol":"...","tests":[{"name":"t1","args":[...],"expected":...},{"name":"t2","args":[...],"expected":...}]}`
  : `{"track":"${tk}","unit":"${targetUnit}","lvl":${trk.lvl},"type":"mcq","source":"Extrapolated","passage":"","prompt":"...","options":["...","...","...","..."],"ans":0,"hints":["..."],"sol":"..."}`}`;
      const r = await askGemini(prompt, { json: true, search: !hasOllama(), maxOut: 800 });
      const d = r && r.data;
      if (d && d.prompt) queueCustomProblem(Object.assign({}, d, { track: tk, unit: d.unit || targetUnit }));
    } catch (_) {
      // Silent background operation; local parametric generators cover 100% of topics seamlessly
    }
    bgExtrapolateBusy = false;
  }

  function recordAttempt(prob, ok, usedHints) {
    const P = ensureState();
    const trk = P.tracks[prob.track] || P.tracks[P.activeTrack];
    const secSpent = Math.min(300, Math.max(1, Math.round((Date.now() - probStartedTs) / 100) / 10));
    trk.avgSec = trk.avgSec ? Math.round((trk.avgSec * 0.75 + secSpent * 0.25) * 10) / 10 : secSpent;

    const delta = ok ? (usedHints === 0 ? 45 : usedHints === 1 ? 22 : 10) : -35;
    trk.rating = Math.max(850, Math.min(1800, (trk.rating || 1050) + delta));
    trk.lvl = silentTierFromRating(trk.rating);
    trk.attempted = (trk.attempted || 0) + 1;

    if (ok) {
      trk.solved = (trk.solved || 0) + 1;
      trk.streak = (trk.streak || 0) + 1;
      const d = today();
      P.daily[d] = (P.daily[d] || 0) + 1;
      trk.weakUnits = trk.weakUnits.filter(u => u !== prob.unit);
      updateMatrixPointer(prob.track, prob.unit, false);
    } else {
      trk.streak = 0;
      if (prob.unit && !trk.weakUnits.includes(prob.unit)) {
        trk.weakUnits.unshift(prob.unit);
        trk.weakUnits = trk.weakUnits.slice(0, 6);
      }
      updateMatrixPointer(prob.track, prob.unit, true);
    }

    P.hist.push({
      ts: Date.now(),
      d: today(),
      id: prob.id || rid(),
      track: prob.track,
      unit: prob.unit,
      sec: secSpent,
      ok: !!ok,
      hints: usedHints
    });
    if (P.hist.length > 150) P.hist = P.hist.slice(-150);
    save();
    if (window.SFBus) {
      SFBus.emit('problem:solved', {
        track: prob.track,
        unit: prob.unit,
        sec: secSpent,
        ok: !!ok,
        intertwined: !!prob.intertwined
      });
    }
  }

  function deepEqual(a, b) {
    if (typeof a === 'number' && typeof b === 'number') {
      return Number.isFinite(a) && Math.abs(a - b) <= 1e-2;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
    }
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      const ka = Object.keys(a), kb = Object.keys(b);
      return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
    }
    return a === b;
  }

  function runCodeTests(prob, codeStr) {
    const logs = [];
    const mockConsole = {
      log: (...args) => { if (logs.length < 25) logs.push(args.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ')); },
      warn: (...args) => { if (logs.length < 25) logs.push(args.map(String).join(' ')); },
      error: (...args) => { if (logs.length < 25) logs.push('ERROR: ' + args.map(String).join(' ')); }
    };
    const tests = Array.isArray(prob.tests) ? prob.tests : [];
    const fnName = prob.fnName;
    if (!fnName || !tests.length) {
      return { ok: false, results: [{ name: 'Suite check', pass: false, detail: 'Missing test suite.' }], logs };
    }
    let fn = null;
    try {
      const factory = new Function('console', `${codeStr}\n;return (typeof ${fnName} === 'function') ? ${fnName} : null;`);
      fn = factory(mockConsole);
    } catch (e) {
      return { ok: false, results: [{ name: 'Syntax / Load Error', pass: false, detail: e.message || String(e) }], logs };
    }
    if (typeof fn !== 'function') {
      return { ok: false, results: [{ name: 'Function Missing', pass: false, detail: `Expected function \`${fnName}\`.` }], logs };
    }
    const results = tests.map((t, idx) => {
      try {
        const clonedArgs = JSON.parse(JSON.stringify(t.args || []));
        const actual = fn(...clonedArgs);
        const pass = deepEqual(actual, t.expected);
        return {
          name: t.name || `Test ${idx + 1}`,
          pass,
          detail: pass ? 'Passed' : `Expected ${JSON.stringify(t.expected)}, got ${JSON.stringify(actual)}`
        };
      } catch (e) {
        return { name: t.name || `Test ${idx + 1}`, pass: false, detail: e.message || String(e) };
      }
    });
    return { ok: results.every(r => r.pass), results, logs };
  }

  // Isolated ephemeral Web Worker sandbox (zero eval / zero new Function, 1500ms timeout, zero access to window/DOM/localStorage/IndexedDB/S)
  function runCodeTestsIsolated(prob, codeStr, timeoutMs = 1500) {
    const tests = Array.isArray(prob.tests) ? prob.tests : [];
    const fnName = String(prob.fnName || '');
    if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(fnName) || !tests.length) {
      return Promise.resolve({ ok: false, isolated: true, results: [{ name: 'Suite check', pass: false, detail: 'Missing or invalid test suite.' }], logs: [] });
    }
    if (typeof Worker !== 'function' || typeof Blob !== 'function' || !URL.createObjectURL) {
      return Promise.resolve(Object.assign(runCodeTests(prob, codeStr), { isolated: false }));
    }
    const workerSrc = `
      function deepEqual(a, b) {
        if (typeof a === 'number' && typeof b === 'number') return Number.isFinite(a) && Math.abs(a - b) <= 1e-2;
        if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
        if (a && b && typeof a === 'object' && typeof b === 'object') {
          const ka = Object.keys(a), kb = Object.keys(b);
          return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
        }
        return a === b;
      }
      self.onmessage = function(ev) {
        const { codeBlobUrl, fnName, tests } = ev.data || {};
        const logs = [];
        self.__sfMockConsole = {
          log: (...args) => { if (logs.length < 25) logs.push(args.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ')); },
          warn: (...args) => { if (logs.length < 25) logs.push(args.map(String).join(' ')); },
          error: (...args) => { if (logs.length < 25) logs.push('ERROR: ' + args.map(String).join(' ')); }
        };
        self.__sfUserFn = null;
        try {
          importScripts(codeBlobUrl);
        } catch (e) {
          self.postMessage({ ok: false, results: [{ name: 'Syntax / Load Error', pass: false, detail: e.message || String(e) }], logs });
          return;
        }
        const fn = self.__sfUserFn;
        if (typeof fn !== 'function') {
          self.postMessage({ ok: false, results: [{ name: 'Function Missing', pass: false, detail: 'Expected function ' + fnName }], logs });
          return;
        }
        const results = tests.map((t, idx) => {
          try {
            const args = JSON.parse(JSON.stringify(t.args || []));
            const actual = fn(...args);
            const pass = deepEqual(actual, t.expected);
            return { name: t.name || ('Test ' + (idx + 1)), pass, detail: pass ? 'Passed' : ('Expected ' + JSON.stringify(t.expected) + ', got ' + JSON.stringify(actual)) };
          } catch (e) {
            return { name: t.name || ('Test ' + (idx + 1)), pass: false, detail: e.message || String(e) };
          }
        });
        self.postMessage({ ok: results.every(r => r.pass), results, logs });
      };
    `;
    const userCodeSrc = `(function(console){\n${String(codeStr || '')}\n;self.__sfUserFn = (typeof ${fnName} === "function") ? ${fnName} : null;\n})(self.__sfMockConsole);`;
    return new Promise(resolve => {
      let url = '', codeBlobUrl = '', w = null, done = false;
      const cleanup = () => {
        if (w) { try { w.terminate(); } catch (_) {} w = null; }
        if (url) { try { URL.revokeObjectURL(url); } catch (_) {} url = ''; }
        if (codeBlobUrl) { try { URL.revokeObjectURL(codeBlobUrl); } catch (_) {} codeBlobUrl = ''; }
      };
      let timer = null;
      try {
        url = URL.createObjectURL(new Blob([workerSrc], { type: 'application/javascript' }));
        codeBlobUrl = URL.createObjectURL(new Blob([userCodeSrc], { type: 'application/javascript' }));
        w = new Worker(url);
      } catch (_) {
        cleanup();
        resolve(Object.assign(runCodeTests(prob, codeStr), { isolated: false }));
        return;
      }
      timer = setTimeout(() => {
        if (done) return;
        done = true; cleanup();
        resolve({ ok: false, isolated: true, results: [{ name: 'Execution Timeout', pass: false, detail: `Terminated after ${timeoutMs}ms (possible infinite loop).` }], logs: [] });
      }, timeoutMs);
      w.onmessage = ev => {
        if (done) return;
        done = true; clearTimeout(timer); cleanup();
        resolve(Object.assign({ isolated: true }, ev.data || { ok: false, results: [], logs: [] }));
      };
      w.onerror = ev => {
        if (done) return;
        done = true; clearTimeout(timer); cleanup();
        resolve({ ok: false, isolated: true, results: [{ name: 'Worker Error', pass: false, detail: (ev && ev.message) || 'Execution error' }], logs: [] });
      };
      w.postMessage({ codeBlobUrl, fnName, tests });
    });
  }

  async function submitCurrent() {
    if (!curProb) return;
    if (curProb.type === 'code') {
      const ed = $('probCodeEd');
      if (ed) codeDraft = ed.value;
      const run = await runCodeTestsIsolated(curProb, codeDraft);
      if (!graded || (run.ok && !solvedThisProb)) {
        recordAttempt(curProb, run.ok, !graded ? hintsShown : Math.max(1, hintsShown));
        if (run.ok) solvedThisProb = true;
      }
      graded = true;
      const isoTag = run.isolated ? ' · Isolated Worker' : ' · Local fallback';
      lastResult = {
        ok: run.ok,
        testResults: run.results,
        logs: run.logs,
        msg: (run.ok ? `All ${run.results.length} tests passed!` : `${run.results.filter(r => r.pass).length}/${run.results.length} tests passed.`) + isoTag
      };
      render();
      return;
    }
    if (curProb.type === 'mcq') {
      if (selMcq === null) { toast('Pick an answer option first'); return; }
      const ok = selMcq === +curProb.ans;
      recordAttempt(curProb, ok, hintsShown);
      graded = true;
      showSol = !ok;
      lastResult = {
        ok,
        msg: ok ? 'Correct!' : `Correct answer: ${curProb.options[+curProb.ans]}.`
      };
      render();
      return;
    }
    const raw = ($('probNumIn') ? $('probNumIn').value : numVal).trim();
    if (!raw) { toast('Enter a numeric answer'); return; }
    numVal = raw;
    const parsed = parseFloat(raw.replace(/,/g, ''));
    if (!Number.isFinite(parsed)) { toast('Enter a valid number'); return; }
    const tol = curProb.tol != null ? +curProb.tol : Math.max(0.05, Math.abs(+curProb.ans) * 0.02);
    const ok = Math.abs(parsed - +curProb.ans) <= tol;
    recordAttempt(curProb, ok, hintsShown);
    graded = true;
    showSol = !ok;
    lastResult = {
      ok,
      msg: ok ? `Correct (${curProb.ans}${curProb.unitLabel ? ' ' + curProb.unitLabel : ''})` : `Expected ≈ ${curProb.ans}${curProb.unitLabel ? ' ' + curProb.unitLabel : ''}.`
    };
    render();
  }

  function saveConcept() {
    if (!curProb) return;
    const P = ensureState();
    const meta = KHAN_TRACKS[curProb.track] || { label: 'Problems' };
    const back = curProb.sol || (curProb.type === 'mcq' ? curProb.options[+curProb.ans] : String(curProb.ans));
    if (!P.savedConcepts.some(x => x.prompt === curProb.prompt)) {
      P.savedConcepts.unshift({
        id: 'sc_' + rid(),
        d: today(),
        track: curProb.track,
        label: meta.label,
        unit: curProb.unit || 'General',
        prompt: curProb.prompt,
        sol: back,
        source: curProb.source || 'Multi-source'
      });
      if (P.savedConcepts.length > 200) P.savedConcepts = P.savedConcepts.slice(0, 200);
      save();
      toast('Saved to Concepts');
    } else {
      toast('Concept already saved');
    }
    render();
  }

  function conceptToCard(id) {
    const P = ensureState();
    const sc = P.savedConcepts.find(x => x.id === id);
    if (!sc) return;
    const dk = `Problems · ${sc.label}`;
    addCard(sc.prompt, sc.sol || 'See worked notes.', dk);
    const c = S.cards[S.cards.length - 1];
    c.program = 'STEM / Practice';
    c.course = sc.label;
    c.unit = sc.unit || 'General';
    save();
    if (window.SFBus) SFBus.emit('cards:changed', { source: 'problems', count: 1, deck: dk });
    toast(`Transmitted to Cards (${dk})`);
  }

  function saveToCards() {
    if (!curProb) return;
    const meta = KHAN_TRACKS[curProb.track] || { label: 'Problems' };
    const back = curProb.sol || (curProb.type === 'mcq' ? curProb.options[+curProb.ans] : String(curProb.ans));
    const dk = `Problems · ${meta.label}`;
    addCard(curProb.prompt, back, dk);
    const c = S.cards[S.cards.length - 1];
    c.program = 'STEM / Practice';
    c.course = meta.label;
    c.unit = curProb.unit || 'General';
    save();
    if (window.SFBus) SFBus.emit('cards:changed', { source: 'problems', count: 1, deck: dk });
    toast(`Transmitted to Cards (${dk})`);
  }

  function selectTrack(trackId, unit = 'all') {
    const P = ensureState();
    if (KHAN_TRACKS[trackId]) P.activeTrack = trackId;
    P.activeUnit = unit || 'all';
    save();
    pickNextProblem(true);
  }

  function renderView(v) {
    if (!v) return;
    const P = ensureState();
    const tk = P.activeTrack;
    const meta = KHAN_TRACKS[tk];
    const mode = (typeof probMode !== 'undefined' && (probMode === 'saved' || probMode === 'qa')) ? probMode : 'practice';
    const prob = pickNextProblem(false);

    const subjectButtons = TRACK_ORDER.map(id => {
      const m = KHAN_TRACKS[id];
      return `<button class="b sm models-nav-btn sq-btn${id === tk ? ' pri' : ''}" data-prob="track" data-v="${id}">${esc(m.label)}</button>`;
    }).join('');

    const topicButtons = [`<button class="b sm models-nav-btn sq-btn${P.activeUnit === 'all' ? ' pri' : ''}" data-prob="unit" data-u="all">All Topics</button>`]
      .concat(meta.units.map(u => `<button class="b sm models-nav-btn sq-btn${P.activeUnit === u ? ' pri' : ''}" data-prob="unit" data-u="${esc(u)}">${esc(u)}</button>`))
      .join('');

    const sidebar = `<aside class="prob-sidebar sq-card">
      <div class="m"><b>Mode</b></div>
      <div class="prob-subj-list">
        <button class="b sm models-nav-btn sq-btn${mode === 'practice' ? ' pri' : ''}" data-prob="mode" data-v="practice">Practice</button>
        <button class="b sm models-nav-btn sq-btn${mode === 'saved' ? ' pri' : ''}" data-prob="mode" data-v="saved">Saved Concepts (${P.savedConcepts.length})</button>
        <button class="b sm models-nav-btn sq-btn${mode === 'qa' ? ' pri' : ''}" data-prob="mode" data-v="qa">Q&amp;A Database (${P.qaDb.length})</button>
      </div>
      <div class="m" style="margin-top:8px"><b>Subjects</b></div>
      <div class="prob-subj-list">${subjectButtons}</div>
      <button class="b sm models-nav-btn sq-btn${P.intertwine ? ' pri' : ''}" style="margin-top:6px" data-prob="intertwine">Intertwine: ${P.intertwine ? 'On' : 'Off'}</button>
      <div class="m" style="margin-top:8px"><b>Topics</b></div>
      <div class="prob-topic-scroll">${topicButtons}</div>
      <div style="border-top:1px solid var(--bd);margin-top:8px;padding-top:8px" class="m" title="Left options never redirect away">
        <b>Data Pathways</b>
        <div style="font-size:11.5px;margin-top:3px;line-height:1.45">Matrix pointers (7d half-life) · Saved Concepts ↔ Cards</div>
      </div>
    </aside>`;

    if (mode === 'qa') {
      const qLow = String(qaSearch || '').trim().toLowerCase();
      const filtered = P.qaDb.filter(x => {
        if (!qLow) return true;
        return `${x.label || ''} ${x.unit || ''} ${x.q || ''} ${x.a || ''} ${x.prompt || ''}`.toLowerCase().includes(qLow);
      });
      v.innerHTML = `<div class="prob-shell">
        ${sidebar}
        <div class="c sq-card">
          <div class="pillbar" style="border-bottom:1px solid var(--bd);padding-bottom:8px;margin-bottom:10px">
            <h2>Problem Q&amp;A Database (${P.qaDb.length})</h2>
            <button class="b sm sq-btn" data-prob="mode" data-v="practice">← Back to Practice</button>
          </div>
          <div class="m" style="margin-bottom:8px">Every question and answer asked in Practice AI Chat is stored here and feeds the Decision Matrix &amp; Nightly Brief.</div>
          <input id="probQaSearch" placeholder="Search questions, answers, or topics…" value="${esc(qaSearch)}" style="margin-bottom:10px;border-radius:3px">
          ${filtered.length ? `<div class="prob-sq-grid">${filtered.map(item => `<div class="sq-tile">
            <div class="pillbar" style="margin-bottom:4px">
              <b>${esc(item.label || item.track)} · ${esc(item.unit)}</b>
              <span class="m">${esc(item.d || '')}</span>
            </div>
            <div class="m" style="font-size:12px;margin-bottom:6px">${esc(String(item.prompt || '').slice(0, 140))}${String(item.prompt || '').length > 140 ? '…' : ''}</div>
            <div style="margin-bottom:4px"><b>Q:</b> ${esc(item.q)}</div>
            <div class="m sf-pre" style="margin-bottom:8px"><b>A:</b> ${esc(item.a)}</div>
            <div class="sf-actions-tight">
              <button class="b sm pri sq-btn" data-prob="scpractice" data-track="${esc(item.track)}" data-u="${esc(item.unit)}">Practice Topic</button>
              <button class="b sm sq-btn" data-prob="qatocard" data-id="${esc(item.id)}">Transmit → Cards</button>
              <button class="b sm sq-btn" data-prob="qadel" data-id="${esc(item.id)}">Delete</button>
            </div>
          </div>`).join('')}</div>` : '<div class="m">No saved Q&amp;A entries yet. Ask any question above Check Answer during Practice.</div>'}
        </div>
      </div>`;
      return;
    }

    if (mode === 'saved') {
      const filtered = P.savedConcepts.filter(x => (!tk || x.track === tk || P.activeUnit === 'all') && (P.activeUnit === 'all' || x.unit === P.activeUnit));
      const list = filtered.length ? filtered : P.savedConcepts;
      v.innerHTML = `<div class="prob-shell">
        ${sidebar}
        <div class="c sq-card">
          <div class="pillbar" style="border-bottom:1px solid var(--bd);padding-bottom:8px;margin-bottom:12px">
            <h2>Saved Concepts (${P.savedConcepts.length})</h2>
            <button class="b sm sq-btn" data-prob="mode" data-v="practice">← Back to Practice</button>
          </div>
          ${list.length ? `<div class="prob-sq-grid">${list.map(sc => `<div class="sq-tile">
            <div class="pillbar" style="margin-bottom:6px">
              <b>${esc(sc.label)} · ${esc(sc.unit)}</b>
              <span class="m">${esc(sc.d || '')}</span>
            </div>
            <div style="font-size:15px;line-height:1.45;margin-bottom:6px">${esc(sc.prompt)}</div>
            <div class="m sf-pre" style="margin-bottom:8px">${esc(sc.sol)}</div>
            <div class="sf-actions-tight">
              <button class="b sm pri sq-btn" data-prob="scpractice" data-track="${esc(sc.track)}" data-u="${esc(sc.unit)}">Practice Variant</button>
              <button class="b sm sq-btn" data-prob="concepttocard" data-id="${esc(sc.id)}">Transmit → Cards</button>
              <button class="b sm sq-btn" data-prob="scdel" data-id="${esc(sc.id)}">Delete</button>
            </div>
          </div>`).join('')}</div>` : '<div class="m">No saved concepts yet. Save any problem during Practice to build your concept bank here.</div>'}
        </div>
      </div>`;
      return;
    }

    let answerHtml = '';
    if (prob.type === 'mcq') {
      answerHtml = `<div style="margin-top:12px">${(prob.options || []).map((opt, idx) => {
        let cls = 'b opt sq-btn';
        if (graded) {
          if (idx === +prob.ans) cls += ' ok';
          else if (idx === selMcq) cls += ' no';
        } else if (idx === selMcq) cls += ' pri';
        return `<button class="${cls}" data-prob="mcq" data-i="${idx}"${graded ? ' disabled' : ''}>${String.fromCharCode(65 + idx)}. ${esc(opt)}</button>`;
      }).join('')}</div>`;
    } else if (prob.type === 'num') {
      answerHtml = `<div class="sf-inline-pair" style="margin-top:12px;max-width:340px">
        <input id="probNumIn" type="text" inputmode="decimal" placeholder="Enter value${prob.unitLabel ? ' (' + prob.unitLabel + ')' : ''}" value="${esc(numVal)}"${graded ? ' disabled' : ''} style="margin:0;border-radius:3px">
        ${prob.unitLabel ? `<span class="m" style="flex-shrink:0">${esc(prob.unitLabel)}</span>` : ''}
      </div>`;
    } else if (prob.type === 'code') {
      answerHtml = `<div style="margin-top:12px">
        <div class="pillbar" style="margin-bottom:4px">
          <span class="m"><b>JavaScript Editor</b> · <code>${esc(prob.fnName || 'solution')}()</code></span>
          <div class="sf-actions-tight">
            <button class="b sm sq-btn" data-prob="resetcode">Reset Starter</button>
            <span class="m" style="font-size:12px">Tab · ⌘/Ctrl+Enter</span>
          </div>
        </div>
        <textarea id="probCodeEd" class="prob-code-ed" style="border-radius:3px" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off">${esc(codeDraft)}</textarea>
      </div>`;
    }

    const hintItems = (prob.hints || []).slice(0, hintsShown);
    const hasMoreHints = (prob.hints || []).length > hintsShown;

    const resultHtml = lastResult ? `
      <div class="sq-tile sf-study-reveal" style="margin-top:12px;border-left:3px solid ${lastResult.ok ? 'var(--ok-fg)' : 'var(--warn-fg)'}">
        <b>${esc(lastResult.msg)}</b>
        ${lastResult.testResults ? `<div class="prob-tests">${lastResult.testResults.map(r => `<div class="prob-test-row ${r.pass ? 'pass' : 'fail'}" style="border-radius:2px"><span>${r.pass ? 'PASS' : 'FAIL'} <b>${esc(r.name)}</b></span><span class="m">${esc(r.detail)}</span></div>`).join('')}</div>` : ''}
        ${lastResult.logs && lastResult.logs.length ? `<pre class="evo-code" style="margin-top:8px">Console:\n${esc(lastResult.logs.join('\n'))}</pre>` : ''}
      </div>` : '';

    const rmInfo = (tk === 'code' && CAT && CAT.ROADMAP_PATHS) ? (CAT.ROADMAP_PATHS[prob.unit] || CAT.ROADMAP_PATHS[P.activeUnit] || null) : null;
    const roadmapBannerHtml = rmInfo ? `<div class="sq-tile" style="margin-bottom:12px">
      <div class="pillbar" style="margin-bottom:6px">
        <div><b>roadmap.sh Track:</b> ${esc(rmInfo.title)}</div>
        <a class="b sm sq-btn" href="${esc(rmInfo.url)}" target="_blank" rel="noopener noreferrer">roadmap.sh ↗</a>
      </div>
      <div class="sf-actions-tight" style="flex-wrap:wrap;gap:6px">
        ${(rmInfo.checkpoints || []).map(cp => {
          const rk = `${prob.unit}::${cp}`;
          const done = !!(P.roadmapProgress && P.roadmapProgress[rk]);
          return `<button type="button" class="b sm sq-btn${done ? ' pri' : ''}" style="margin:0;font-size:12px" data-prob="rmchk" data-k="${esc(rk)}">${done ? '✓ ' : '○ '}${esc(cp)}</button>`;
        }).join('')}
      </div>
    </div>` : '';

    v.innerHTML = `<div class="prob-shell">
      ${sidebar}
      <div class="c sq-card sf-study-card">
        <div class="pillbar" style="border-bottom:1px solid var(--bd);padding-bottom:8px;margin-bottom:10px">
          <b>${esc(meta.label)} · ${esc(prob.unit)}</b>
          <button class="b sm sq-btn" style="margin:0" data-prob="next">Next Problem →</button>
        </div>
        ${roadmapBannerHtml}
        ${prob.passage ? `<div class="prob-passage" style="border-radius:2px">${esc(prob.passage)}</div>` : ''}
        <div class="q" style="font-size:18px;line-height:1.5">${esc(prob.prompt)}</div>
        ${answerHtml}
        ${hintItems.map((h, i) => `<div class="prob-hint" style="border-radius:2px"><b>Hint ${i + 1}:</b> ${esc(h)}</div>`).join('')}
        ${(() => {
          const curQaList = (P.qaDb || []).filter(x => x.prompt === prob.prompt).slice().reverse();
          return `<div class="sq-tile" style="margin-top:12px">
            <div class="pillbar" style="margin-bottom:6px">
              <b>Problem AI Chat</b>
              <span class="m">${curQaList.length} on this problem · ${P.qaDb.length} saved to Matrix DB</span>
            </div>
            ${curQaList.length ? `<div class="sf-scroll-q" style="max-height:170px;margin-bottom:8px">${curQaList.map(item => `<div style="padding:5px 0;border-bottom:1px solid var(--bd)">
              <div style="font-size:13.5px"><b>Q:</b> ${esc(item.q)}</div>
              <div class="m sf-pre" style="font-size:13px;margin-top:2px"><b>A:</b> ${esc(item.a)}</div>
            </div>`).join('')}</div>` : ''}
            <div class="sf-inline-pair">
              <input id="probQaIn" placeholder="Ask a question about this problem, formula, or step…" value="${esc(qaDraft)}" style="margin:0;border-radius:3px"${qaBusy ? ' disabled' : ''}>
              <button class="b sm pri sq-btn" style="margin:0;flex-shrink:0" data-prob="askai"${qaBusy ? ' disabled' : ''}>${qaBusy ? 'Thinking…' : 'Ask AI'}</button>
            </div>
          </div>`;
        })()}
        <div class="pillbar" style="margin-top:14px">
          <div class="sf-actions-tight">
            ${prob.type === 'code'
              ? `<button class="b pri sq-btn" data-prob="submit">Run &amp; Grade</button>`
              : (!graded ? `<button class="b pri sq-btn" data-prob="submit">Check Answer</button>` : `<button class="b pri sq-btn" data-prob="next">Next Problem →</button>`)}
            ${hasMoreHints ? `<button class="b sm sq-btn" data-prob="hint">Hint (${hintsShown}/${prob.hints.length})</button>` : ''}
            ${prob.sol ? `<button class="b sm sq-btn" data-prob="sol">${showSol ? 'Hide Solution' : 'Worked Solution'}</button>` : ''}
          </div>
          <div class="sf-actions-tight">
            <button class="b sm sq-btn" style="margin:0" data-prob="saveconcept">Save Concept</button>
            <button class="b sm sq-btn" style="margin:0" data-prob="savecard">→ Cards</button>
          </div>
        </div>
        ${resultHtml}
        ${showSol && prob.sol ? `<div class="sq-tile sf-study-reveal" style="margin-top:10px"><b>Worked Solution:</b><div class="sf-pre" style="margin-top:4px;font-weight:400">${esc(prob.sol)}</div></div>` : ''}
        ${prob.source ? `<div class="m" style="margin-top:10px;font-size:11.5px">${esc(prob.source)}</div>` : ''}
      </div>
    </div>`;
  }

  function getSummary() {
    const P = ensureState();
    const goal = dailyGoal();
    const done = todaySolved();
    const weak = [];
    TRACK_ORDER.forEach(tk => {
      const trk = P.tracks[tk];
      if (trk.weakUnits && trk.weakUnits.length) {
        weak.push({ track: tk, label: KHAN_TRACKS[tk].label, unit: trk.weakUnits[0], lvl: trk.lvl, avgSec: trk.avgSec || 0 });
      }
    });
    return {
      today: done,
      goal,
      remaining: Math.max(0, goal - done),
      activeTrack: P.activeTrack,
      weak,
      pointers: (P.matrixPointers || []).slice(-10),
      levels: TRACK_ORDER.reduce((o, tk) => { o[tk] = P.tracks[tk].lvl; return o; }, {}),
      ratings: TRACK_ORDER.reduce((o, tk) => { o[tk] = P.tracks[tk].rating; return o; }, {}),
      summary: `${done}/${goal} solved today${weak.length ? ` · Focus: ${weak[0].label} (${weak[0].unit})` : ''}`,
      qaCount: P.qaDb.length,
      recentQa: P.qaDb.slice(0, 6).map(x => ({ track: x.track, label: x.label, unit: x.unit, q: x.q }))
    };
  }

  function queueCustomProblem(item) {
    if (!item || !item.prompt || !KHAN_TRACKS[item.track]) return false;
    const P = ensureState();
    const clean = Object.assign({}, item, { id: item.id || 'bm-' + rid() });
    if (clean.type === 'code' && (!clean.fnName || !Array.isArray(clean.tests) || clean.tests.length < 2)) return false;
    if (clean.type === 'mcq' && (!Array.isArray(clean.options) || clean.options.length < 2)) return false;
    if (!P.customQueue.some(x => x.prompt === clean.prompt)) {
      P.customQueue.push(clean);
      if (P.customQueue.length > 24) P.customQueue = P.customQueue.slice(-24);
      save();
      return true;
    }
    return false;
  }

  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-prob]');
    if (!btn || btn.disabled) return;
    const act = btn.dataset.prob;
    const P = ensureState();
    if (act === 'track') {
      P.activeTrack = btn.dataset.v;
      P.activeUnit = 'all';
      save();
      pickNextProblem(true);
      render();
    } else if (act === 'unit') {
      P.activeUnit = btn.dataset.u || 'all';
      save();
      pickNextProblem(true);
      render();
    } else if (act === 'intertwine') {
      P.intertwine = !P.intertwine;
      save();
      pickNextProblem(true);
      render();
    } else if (act === 'next') {
      pickNextProblem(true);
      render();
    } else if (act === 'mcq') {
      selMcq = +btn.dataset.i;
      render();
    } else if (act === 'hint') {
      hintsShown++;
      render();
    } else if (act === 'sol') {
      showSol = !showSol;
      render();
    } else if (act === 'resetcode') {
      if (curProb && curProb.type === 'code') {
        codeDraft = curProb.starter || '';
        lastResult = null;
        graded = false;
        solvedThisProb = false;
        render();
      }
    } else if (act === 'submit') {
      submitCurrent();
    } else if (act === 'savecard') {
      saveToCards();
    } else if (act === 'saveconcept') {
      saveConcept();
    } else if (act === 'mode') {
      if (typeof probMode !== 'undefined') probMode = (btn.dataset.v === 'saved' || btn.dataset.v === 'qa') ? btn.dataset.v : 'practice';
      render();
    } else if (act === 'askai') {
      askProblemQuestion();
    } else if (act === 'qatocard') {
      qaToCard(btn.dataset.id);
    } else if (act === 'qadel') {
      P.qaDb = P.qaDb.filter(x => x.id !== btn.dataset.id);
      save();
      render();
    } else if (act === 'concepttocard') {
      conceptToCard(btn.dataset.id);
    } else if (act === 'scdel') {
      P.savedConcepts = P.savedConcepts.filter(x => x.id !== btn.dataset.id);
      save();
      render();
    } else if (act === 'scpractice') {
      if (typeof probMode !== 'undefined') probMode = 'practice';
      selectTrack(btn.dataset.track || P.activeTrack, btn.dataset.u || 'all');
      render();
    } else if (act === 'rmchk') {
      const k = btn.dataset.k || '';
      if (k) {
        P.roadmapProgress = P.roadmapProgress && typeof P.roadmapProgress === 'object' ? P.roadmapProgress : {};
        P.roadmapProgress[k] = !P.roadmapProgress[k];
        save();
        render();
      }
    }
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'probNumIn') numVal = e.target.value;
    else if (e.target.id === 'probCodeEd') codeDraft = e.target.value;
    else if (e.target.id === 'probQaIn') qaDraft = e.target.value;
    else if (e.target.id === 'probQaSearch') { qaSearch = e.target.value; render(true); }
  });

  document.addEventListener('keydown', e => {
    if (sec !== 'study' || sub !== 'problems') return;
    if (e.target.id === 'probQaIn' && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      askProblemQuestion();
      return;
    }
    if (e.target.id === 'probCodeEd') {
      if (e.key === 'Tab') {
        e.preventDefault();
        const el = e.target;
        const s = el.selectionStart, end = el.selectionEnd;
        el.value = el.value.slice(0, s) + '  ' + el.value.slice(end);
        el.selectionStart = el.selectionEnd = s + 2;
        codeDraft = el.value;
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        submitCurrent();
      }
    } else if (e.target.id === 'probNumIn' && e.key === 'Enter' && !graded) {
      e.preventDefault();
      submitCurrent();
    }
  });

  return {
    KHAN_TRACKS,
    TRACK_ORDER,
    render: renderView,
    selectTrack,
    getSummary,
    queueCustomProblem,
    pickNextProblem
  };
})();
