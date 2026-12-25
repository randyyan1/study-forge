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
  let savedTrack = 'all';
  let savedUnit = 'all';
  let probSessionActive = false;

  function exitSession() {
    probSessionActive = false;
  }

  const DEFAULT_SAVED_CONCEPTS = Object.freeze([
    {
      id: 'sc_seed_math',
      d: '2026-12-22',
      program: 'Problems',
      year: 'Saved Concepts',
      track: 'math',
      label: 'Mathematics',
      unit: 'Differential Calculus',
      prompt: 'Given cardiac output Q(t) = 5.2 - 0.8e^(-0.5t) L/min during recovery, what is the instantaneous rate of change Q\'(0) at t = 0?',
      keyAns: '0.40 L/min²',
      sol: 'Differentiate via the chain rule: Q\'(t) = -0.8(-0.5)e^(-0.5t) = 0.40e^(-0.5t). At t = 0, e^0 = 1, giving Q\'(0) = 0.40 L/min².'
    },
    {
      id: 'sc_seed_chem',
      d: '2026-12-22',
      program: 'Problems',
      year: 'Saved Concepts',
      track: 'chem',
      label: 'Chemistry',
      unit: 'Acids, Bases & Physiological Buffers',
      prompt: 'Using Henderson-Hasselbalch (pKa = 6.1), what is arterial pH when [HCO3-] = 24 mEq/L and PaCO2 = 40 mmHg (0.03 x 40 = 1.2 mmol/L)?',
      keyAns: 'pH 7.40',
      sol: 'pH = 6.1 + log10(24 / (0.03 x 40)) = 6.1 + log10(20) = 6.1 + 1.30 = 7.40.'
    },
    {
      id: 'sc_seed_phys',
      d: '2026-12-22',
      program: 'Problems',
      year: 'Saved Concepts',
      track: 'phys',
      label: 'Physics',
      unit: 'Fluids & Clinical Hemodynamics',
      prompt: 'By Poiseuille\'s Law (Q proportional to r^4), if vasoconstriction halves arteriolar radius r -> r/2 at constant pressure drop, how does flow Q change?',
      keyAns: 'Decreases to 1/16 of original flow',
      sol: 'Laminar volume flow scales with the fourth power of radius: (1/2)^4 = 1/16, corresponding to a 16-fold rise in vascular resistance.'
    },
    {
      id: 'sc_seed_eng',
      d: '2026-12-22',
      program: 'Problems',
      year: 'Saved Concepts',
      track: 'eng',
      label: 'Engineering',
      unit: 'Feedback Control & System Stability',
      prompt: 'For closed-loop transfer function T(s) = 25 / (s^2 + 6s + 25), what are the natural frequency wn and damping ratio zeta?',
      keyAns: 'wn = 5 rad/s, zeta = 0.60 (underdamped)',
      sol: 'Matching s^2 + 2*zeta*wn*s + wn^2 = s^2 + 6s + 25 gives wn = 5 rad/s and 2*zeta*(5) = 6 => zeta = 0.60 (0 < zeta < 1, stable underdamped).'
    },
    {
      id: 'sc_seed_mcat',
      d: '2026-12-22',
      program: 'Problems',
      year: 'Saved Concepts',
      track: 'mcat',
      label: 'Medicine & Nursing',
      unit: 'Renal, Electrolytes & ABG Balance',
      prompt: 'ABG shows pH 7.28, PaCO2 29 mmHg, HCO3- 14 mEq/L with Na+ 140 and Cl- 102. Identify the primary acid-base disorder.',
      keyAns: 'High-anion-gap metabolic acidosis with respiratory compensation',
      sol: 'Low pH + low HCO3- indicates metabolic acidosis. Anion gap = 140 - (102 + 14) = 24 mEq/L (>12). Winter\'s formula predicts PaCO2 = 1.5(14) + 8 +/- 2 = 29 +/- 2 mmHg.'
    },
    {
      id: 'sc_seed_code',
      d: '2026-12-22',
      program: 'Problems',
      year: 'Saved Concepts',
      track: 'code',
      label: 'Code Sandbox',
      unit: 'Arrays, Hash Maps & Two-Pointers',
      prompt: 'Why does a single-pass hash map solve Two-Sum in O(n) time instead of O(n^2) nested scanning?',
      keyAns: 'O(1) average complement lookup (target - nums[i]) per element',
      sol: 'Recording each visited number -> index in a Map allows checking whether (target - x) already appeared in O(1) expected time across n elements.'
    }
  ]);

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
    if (!S.problems._seededConceptsV1) {
      S.problems._seededConceptsV1 = 1;
      if (!S.problems.savedConcepts.length) {
        S.problems.savedConcepts = DEFAULT_SAVED_CONCEPTS.map(c => Object.assign({}, c));
      }
    }
    S.problems.savedConcepts.forEach(sc => {
      if (!sc || typeof sc !== 'object') return;
      const m = KHAN_TRACKS[sc.track] || { label: sc.label || 'Problems' };
      sc.label = sc.label || m.label;
      sc.program = sc.program || 'Problems';
      sc.year = 'Saved Concepts';
      sc.unit = sc.unit || 'General';
      if (!sc.keyAns) sc.keyAns = String(sc.sol || '').split(/\.\s+/)[0].slice(0, 120);
    });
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
      parts.push(`Ask again after checking your answer for the full worked derivation.`);
    }
    return parts.join(' ');
  }

  // The same help in other formats. Before the answer is checked, nothing here gives it away.
  function offlineTutorVersions(prob, question) {
    const out = { short: buildOfflineProblemAnswer(prob, question) };
    const hints = (Array.isArray(prob.hints) ? prob.hints : []).slice(0, hintsShown + 1);
    const work = graded && prob.sol
      ? String(prob.sol).split(/(?<=[.;])\s+|\n+/).map(s => s.trim()).filter(s => s.length > 2).slice(0, 6)
      : ['Write down what the problem gives you and what it asks for.'].concat(hints, 'Try it, then check your answer for the full working.');
    if (work.length >= 2) out.steps = work.map((s, i) => `${i + 1}. ${s}`).join('\n');
    const twin = CAT && prob.unit ? CAT.generateFor(prob.track, prob.unit, false, prob.lvl || 2) : null;
    if (twin && twin.sol && twin.unit === prob.unit && twin.prompt !== prob.prompt) out.example = `A similar one: ${twin.prompt}\nHow it works: ${twin.sol}`;
    return out;
  }
  const qaTopics = item => window.SFFeedback ? SFFeedback.topicWords(item.label, item.unit) : [];
  function qaBar(prob, item) {
    if (!window.SFFeedback || !item) return '';
    // A sync can swap in a newer copy of the list while an answer is on screen.
    const copies = () => new Set([item, ((S.problems && S.problems.qaDb) || []).find(x => x && x.id === item.id) || item]);
    return SFFeedback.bar('tutor', {
      id: item.id, surface: 'tutor', topics: qaTopics(item), text: item.a, fmt: item.f, rated: item.rate || '',
      task: tutorPrompt(prob, item.q), versions: () => offlineTutorVersions(prob, item.q),
      onPick: (t, f) => copies().forEach(x => { x.a = t; x.f = f; }), onRate: r => copies().forEach(x => { x.rate = r; })
    });
  }
  function tutorPrompt(prob, q) {
    const meta = KHAN_TRACKS[prob.track] || { label: prob.track };
    const guide = graded
      ? 'The learner has already attempted this problem; you may walk through the exact solution clearly.'
      : 'The learner has NOT checked their answer yet; guide them Socratically without spoiling the final answer or option letter.';
    return `You are a concise STEM & coding tutor inside Study Forge (${meta.label} · ${prob.unit}).
Problem: ${prob.prompt}
${prob.hints && prob.hints.length ? 'Hints: ' + prob.hints.join(' | ') : ''}
${graded && prob.sol ? 'Solution: ' + prob.sol : ''}
Learner question: "${q}"
${guide} Reply in under 110 words.`;
  }

  async function askProblemQuestion() {
    if (!curProb || qaBusy) return;
    const inp = $('probQaIn');
    const q = (inp ? inp.value : qaDraft).trim();
    if (!q) { toast('Type a question first'); return; }
    qaDraft = q;
    qaBusy = true;
    render();
    let ans = '', fmt;
    const targetProb = curProb;
    const topics = qaTopics({ label: (KHAN_TRACKS[targetProb.track] || {}).label, unit: targetProb.unit });
    if (typeof hasAI === 'function' && hasAI() && navigator.onLine) {
      try {
        const r = await askGemini(tutorPrompt(targetProb, q), { maxOut: 260, bg: false, surface: 'tutor', topics });
        ans = (r && r.text) ? String(r.text).trim() : '';
      } catch (_) {}
    }
    if (!ans) {
      const made = offlineTutorVersions(targetProb, q);
      fmt = window.SFFeedback ? SFFeedback.rank('tutor', topics, made)[0].f : 'short';
      ans = made[fmt];
    }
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
      a: ans,
      f: fmt
    });
    if (P.qaDb.length > 300) P.qaDb = P.qaDb.slice(0, 300);
    updateMatrixPointer(targetProb.track, targetProb.unit, true);
    if (window.SFBus) SFBus.emit('problem:question', { track: targetProb.track, unit: targetProb.unit, q });
    // Feed repeated Q&A clusters on the same unit into SFNoteEngine as deduplicated Concept Gap cards
    const cluster = P.qaDb.filter(x => x.track === targetProb.track && x.unit === (targetProb.unit || 'General'));
    if (cluster.length >= 2 && window.SFNoteEngine && SFNoteEngine.synthesizeConceptGapCards) {
      const synth = () => SFNoteEngine.synthesizeConceptGapCards(cluster.slice(0, 3), meta);
      if (window.SFWorkload && SFWorkload.scheduleHeavyIdle) SFWorkload.scheduleHeavyIdle('qa:gap:' + targetProb.track, synth);
      else synth();
    }
    qaDraft = '';
    qaBusy = false;
    save();
    render();
    setTimeout(() => {
      const el = $('probQaIn'), log = $('probQaLog');
      if (log) log.scrollTop = log.scrollHeight;
      if (el) el.focus();
    }, 0);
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

    // 2. Query untouched immutable parametric generator using silent background tier + co-error Intertwine partner
    let pickTk = tk;
    let targetUnit = unit === 'all' && trk.weakUnits.length && Math.random() < 0.4 ? trk.weakUnits[0] : unit;
    if (P.intertwine && window.SFBehavior && SFBehavior.getCorrelatedWeakTrack && Math.random() < 0.35) {
      const partner = SFBehavior.getCorrelatedWeakTrack(tk);
      if (partner && KHAN_TRACKS[partner]) { pickTk = partner; targetUnit = 'all'; }
    }
    const chosen = CAT
      ? CAT.generateFor(pickTk, targetUnit, !!P.intertwine, (P.tracks[pickTk] && P.tracks[pickTk].lvl) || 2)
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
    const keyAns = curProb.type === 'mcq'
      ? String((curProb.options || [])[+curProb.ans] || '')
      : curProb.type === 'num'
        ? `${curProb.ans}${curProb.unitLabel ? ' ' + curProb.unitLabel : ''}`
        : (curProb.fnName ? `${curProb.fnName}()` : String(curProb.sol || '').slice(0, 110));
    const back = curProb.sol || keyAns;
    const progVal = ($('probProgSel') ? $('probProgSel').value.trim() : '') || 'Problems';
    if (!P.savedConcepts.some(x => x.prompt === curProb.prompt)) {
      P.savedConcepts.unshift({
        id: 'sc_' + rid(),
        d: today(),
        program: progVal,
        year: 'Saved Concepts',
        track: curProb.track,
        label: meta.label,
        unit: curProb.unit || 'General',
        prompt: curProb.prompt,
        keyAns: keyAns || String(back).slice(0, 120),
        sol: back,
        source: curProb.source || 'Multi-source'
      });
      if (P.savedConcepts.length > 300) P.savedConcepts = P.savedConcepts.slice(0, 300);
      save();
      toast('Saved to Concepts');
    } else {
      toast('Concept already saved');
    }
    render();
  }

  function selectTrack(trackId, unit = 'all') {
    const P = ensureState();
    if (KHAN_TRACKS[trackId]) P.activeTrack = trackId;
    P.activeUnit = unit || 'all';
    window._sfKeepProbMode = true;
    if (typeof probMode !== 'undefined') probMode = 'practice';
    save();
    pickNextProblem(true);
  }

  function renderView(v) {
    if (!v) return;
    const P = ensureState();
    const tk = P.activeTrack;
    const meta = KHAN_TRACKS[tk];
    const mode = (typeof probMode !== 'undefined' && (probMode === 'practice' || probMode === 'saved')) ? probMode : '';

    const subjectButtons = TRACK_ORDER.map(id => {
      const m = KHAN_TRACKS[id];
      return `<button class="b sm models-nav-btn sq-btn${id === tk ? ' pri' : ''}" data-prob="track" data-v="${id}">${esc(m.label)}</button>`;
    }).join('');

    const topicButtons = [`<button class="b sm models-nav-btn sq-btn${P.activeUnit === 'all' ? ' pri' : ''}" data-prob="unit" data-u="all">All Topics</button>`]
      .concat(meta.units.map(u => `<button class="b sm models-nav-btn sq-btn${P.activeUnit === u ? ' pri' : ''}" data-prob="unit" data-u="${esc(u)}">${esc(u)}</button>`))
      .join('');

    const sidebar = `<aside class="prob-sidebar sq-card">
      <div class="prob-subj-list">
        <button class="b sm models-nav-btn sq-btn${mode === 'practice' ? ' pri' : ''}" data-prob="mode" data-v="practice">Practice</button>
        <button class="b sm models-nav-btn sq-btn${mode === 'saved' ? ' pri' : ''}" data-prob="mode" data-v="saved">Saved Concepts</button>
      </div>
      ${mode === 'practice' ? `
        <div class="m" style="margin-top:8px"><b>Subjects</b></div>
        <div class="prob-subj-list">${subjectButtons}</div>
        <button class="b sm models-nav-btn sq-btn${P.intertwine ? ' pri' : ''}" style="margin-top:6px" data-prob="intertwine">Intertwine: ${P.intertwine ? 'On' : 'Off'}</button>
        <div class="m" style="margin-top:8px"><b>Topics</b></div>
        <div class="prob-topic-scroll">${topicButtons}</div>
      ` : ''}
    </aside>`;

    if (!mode) {
      v.innerHTML = `<div class="prob-shell">${sidebar}<div></div></div>`;
      return;
    }

    if (mode === 'saved') {
      const activeSavedMeta = savedTrack !== 'all' ? KHAN_TRACKS[savedTrack] : null;
      const list = P.savedConcepts.filter(sc =>
        (savedTrack === 'all' || sc.track === savedTrack) &&
        (savedUnit === 'all' || sc.unit === savedUnit)
      );
      const subjPills = [`<button class="b sm sq-btn${savedTrack === 'all' ? ' pri' : ''}" style="margin:0" data-prob="sctrack" data-v="all">All Subjects</button>`]
        .concat(TRACK_ORDER.map(id => `<button class="b sm sq-btn${savedTrack === id ? ' pri' : ''}" style="margin:0" data-prob="sctrack" data-v="${id}">${esc(KHAN_TRACKS[id].label)}</button>`))
        .join('');
      const topicPills = activeSavedMeta
        ? `<div class="sf-actions-tight" style="flex-wrap:wrap;margin-top:8px">
            <button class="b sm sq-btn${savedUnit === 'all' ? ' pri' : ''}" style="margin:0" data-prob="scunit" data-u="all">All Topics</button>
            ${activeSavedMeta.units.map(u => `<button class="b sm sq-btn${savedUnit === u ? ' pri' : ''}" style="margin:0" data-prob="scunit" data-u="${esc(u)}">${esc(u)}</button>`).join('')}
          </div>`
        : '';

      v.innerHTML = `<div class="prob-shell">
        ${sidebar}
        <div style="min-width:0">
          <div class="c sq-card" style="margin-bottom:12px">
            <div class="m" style="margin-bottom:6px"><b>Subjects</b></div>
            <div class="sf-actions-tight" style="flex-wrap:wrap">${subjPills}</div>
            ${topicPills}
          </div>
          ${list.length ? list.map(sc => `<div class="c sq-card sf-study-card" style="margin-bottom:12px">
            <div class="pillbar" style="border-bottom:1px solid var(--bd);padding-bottom:8px;margin-bottom:10px">
              <b>${esc(sc.label)} · ${esc(sc.unit)}</b>
              <span class="m">${esc(sc.program || 'Problems')} › Saved Concepts</span>
            </div>
            <div class="q" style="font-size:17px;line-height:1.5;margin-bottom:10px">${esc(sc.prompt)}</div>
            ${sc.keyAns ? `<div class="sq-tile" style="margin-bottom:8px"><b>Answer:</b> ${esc(sc.keyAns)}</div>` : ''}
            <div class="sq-tile sf-pre" style="margin-bottom:10px"><b>Worked Solution:</b>\n${esc(sc.sol || '')}</div>
            <div class="pillbar">
              <button class="b sm pri sq-btn" style="margin:0" data-prob="scpractice" data-track="${esc(sc.track)}" data-u="${esc(sc.unit)}">Practice Topic</button>
              <button class="b sm sq-btn" style="margin:0" data-prob="scdel" data-id="${esc(sc.id)}">Delete</button>
            </div>
          </div>`).join('') : ''}
        </div>
      </div>`;
      return;
    }

    if (!probSessionActive) {
      const topicLbl = P.activeUnit === 'all' ? 'All Topics' : P.activeUnit;
      if (!curProb) pickNextProblem(false);
      const preview = curProb;
      v.innerHTML = `<div class="prob-shell">
        ${sidebar}
        <div class="c sq-card" style="padding:22px 24px;min-width:0">
          <div class="m" style="margin-bottom:6px">Subject preview · ${todaySolved()}/${dailyGoal()} solved today</div>
          <h2 style="margin:0 0 12px">${esc(meta.label)} · ${esc(topicLbl)}</h2>
          ${preview ? `<div class="sq-tile rv-card" style="margin-bottom:14px">
            <div class="m" style="margin-bottom:6px">Card preview · Level ${esc(preview.lvl || 2)} · ${esc(preview.unit || topicLbl)}</div>
            <div class="q" style="font-size:18px;line-height:1.5">${esc(preview.prompt)}</div>
            ${preview.type === 'mcq' ? `<div style="display:grid;gap:6px;margin-top:10px">${(preview.options || []).map((opt,i)=>`<div class="prob-preview-option">${String.fromCharCode(65+i)}. ${esc(opt)}</div>`).join('')}</div>` : ''}
            ${showSol && preview.sol ? `<div class="sq-tile sf-study-reveal" style="margin-top:10px"><b>Answer preview</b><div class="sf-pre" style="margin-top:5px">${esc(preview.sol)}</div></div>` : ''}
            <div class="sf-actions-tight" style="margin-top:12px">
              ${preview.sol ? `<button class="b sm" data-prob="sol">${showSol ? 'Hide answer' : 'Preview answer'}</button>` : ''}
              <button class="b sm" data-prob="next">Another sample</button>
              <button class="b pri" data-prob="startsession">Begin Session</button>
            </div>
          </div>` : `<div class="m" style="margin:8px 0 14px">Choose a subject or topic to preview a sample problem.</div>`}
        </div>
      </div>`;
      return;
    }

    const prob = pickNextProblem(false);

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

    v.innerHTML = `<div class="study-review-fs">
      <div class="study-review-fs-top">
        <div class="sf-actions-tight">
          <b>${esc(meta.label)} · ${esc(prob.unit)}</b>
          <span class="m" title="This session counts down as you move to the next problem">${Math.max(0,(P.sessionBudget||dailyGoal())-(P.sessionSeen||0))} left · ${todaySolved()}/${dailyGoal()} solved</span>
        </div>
        <div class="sf-actions-tight">
          <button class="b sm" style="margin:0" data-prob="next">Next Problem →</button>
          <button class="b sm pri" style="margin:0" data-prob="endsession">Finish</button>
        </div>
      </div>
      <div class="study-review-fs-stage">
        <div style="width:100%;max-width:860px;margin:0 auto">
          ${roadmapBannerHtml}
          ${prob.passage ? `<div class="prob-passage" style="border-radius:var(--r-sm)">${esc(prob.passage)}</div>` : ''}
          <div class="q" style="font-size:19px;line-height:1.55">${esc(prob.prompt)}</div>
          ${answerHtml}
          ${hintItems.map((h, i) => `<div class="prob-hint" style="border-radius:var(--r-sm)"><b>Hint ${i + 1}:</b> ${esc(h)}</div>`).join('')}
          ${(() => {
            const curQaList = (P.qaDb || []).filter(x => x.prompt === prob.prompt).slice().reverse();
            return `<div class="sq-tile" style="margin-top:14px">
              <div class="pillbar" style="margin-bottom:6px">
                <b>Problem AI Chat</b>
              </div>
              ${curQaList.length ? `<div class="sf-scroll-q" id="probQaLog" style="max-height:240px;margin-bottom:8px">${curQaList.map(item => `<div style="padding:5px 0;border-bottom:1px solid var(--bd)">
                <div style="font-size:13.5px"><b>Q:</b> ${esc(item.q)}</div>
                <div class="m sf-pre" style="font-size:13px;margin-top:2px"><b>A:</b> ${esc(item.a)}</div>
              </div>`).join('')}</div>${qaBusy ? '' : qaBar(prob, curQaList[curQaList.length - 1])}` : ''}
              <div class="sf-inline-pair">
                <input id="probQaIn" placeholder="Ask a question about this problem…" value="${esc(qaDraft)}" style="margin:0"${qaBusy ? ' disabled' : ''}>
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
              <select id="probProgSel" class="compact-sel" style="margin:0" aria-label="Program">${['Problems', ...(typeof progList === 'function' ? progList().filter(p => p !== 'Problems') : [])].map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}</select>
              <button class="b sm sq-btn" style="margin:0" data-prob="saveconcept">Save Concept</button>
            </div>
          </div>
          ${resultHtml}
          ${showSol && prob.sol ? `<div class="sq-tile sf-study-reveal" style="margin-top:10px"><b>Worked Solution:</b><div class="sf-pre" style="margin-top:4px;font-weight:400">${esc(prob.sol)}</div></div>` : ''}
          ${prob.source ? `<div class="m" style="margin-top:10px;font-size:11.5px">${esc(prob.source)}</div>` : ''}
        </div>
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
      P.sessionSeen = (+P.sessionSeen || 0) + 1;
      if (!P.sessionBudget) P.sessionBudget = dailyGoal();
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
    } else if (act === 'saveconcept') {
      saveConcept();
    } else if (act === 'mode') {
      const clicked = (btn.dataset.v === 'practice' || btn.dataset.v === 'saved') ? btn.dataset.v : '';
      if (typeof probMode !== 'undefined') probMode = (probMode === clicked) ? '' : clicked;
      render();
    } else if (act === 'sctrack') {
      savedTrack = btn.dataset.v || 'all';
      savedUnit = 'all';
      render();
    } else if (act === 'scunit') {
      savedUnit = btn.dataset.u || 'all';
      render();
    } else if (act === 'askai') {
      askProblemQuestion();
    } else if (act === 'scdel') {
      P.savedConcepts = P.savedConcepts.filter(x => x.id !== btn.dataset.id);
      save();
      render();
    } else if (act === 'startsession') {
      const m = KHAN_TRACKS[P.activeTrack] || { label: 'Problems' };
      const topicLbl = P.activeUnit === 'all' ? 'All Topics' : P.activeUnit;
      const title = `${m.label} · ${topicLbl}`;
      openGoalGate('Problems', title, (goal, min) => {
        probSessionActive = true;
        P.sessionSeen = 0;
        P.sessionBudget = Math.max(3, +goal || dailyGoal());
        activeSession = { kind: 'Problems', title, goal, targetMin: min, t0: Date.now() };
        pickNextProblem(false);
        render();
      });
    } else if (act === 'endsession') {
      probSessionActive = false;
      activeSession = activeSession || { kind: 'Problems', title: (KHAN_TRACKS[P.activeTrack] || {}).label || 'Problems', t0: Date.now() - 60000 };
      openPostReflect();
      render();
    } else if (act === 'scpractice') {
      if (typeof probMode !== 'undefined') probMode = 'practice';
      selectTrack(btn.dataset.track || P.activeTrack, btn.dataset.u || 'all');
      const m = KHAN_TRACKS[P.activeTrack] || { label: 'Problems' };
      const topicLbl = P.activeUnit === 'all' ? 'All Topics' : P.activeUnit;
      const title = `${m.label} · ${topicLbl}`;
      openGoalGate('Problems', title, (goal, min) => {
        probSessionActive = true;
        P.sessionSeen = 0;
        P.sessionBudget = Math.max(3, +goal || dailyGoal());
        activeSession = { kind: 'Problems', title, goal, targetMin: min, t0: Date.now() };
        render();
      });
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

  ensureState();

  return {
    KHAN_TRACKS,
    TRACK_ORDER,
    ensureState,
    exitSession,
    render: renderView,
    selectTrack,
    getSummary,
    queueCustomProblem,
    pickNextProblem
  };
})();
