// ==================== DEEP SECTION-CLUSTERED NEURAL NETWORK -> GENERATION MATRIX ====================
// On-device 4-layer architecture:
//   L0: 32 section sensory neurons (8 sections x 4 dedicated neurons each)
//   L1: 24 tanh feature extraction neurons (section-gain weighted)
//   L2: 16 LeakyReLU cross-section synthesis neurons
//   L3:  6 sigmoid Generation Matrix bottleneck neurons (if_cond, if_not, before_if, after_if, visual_cloze, connection)
//        gated directly by live S.brain.cardGenMatrix weights
//   L4:  8 softmax section output heads (consuming BOTH L3 GM bottleneck + L2 synthesis skip = 22 inputs)
// Persists compact quantized weights inside S.brain.neuralNet (ver: 2).
window.SFNeuralNet = (() => {
  const SECTIONS = ['study', 'notes', 'problems', 'test', 'read', 'journal', 'mind', 'plan'];
  const SECTION_LABELS = {
    study: 'Flashcards',
    notes: 'Notes',
    problems: 'Problems',
    test: 'Test',
    read: 'Reading',
    journal: 'Journal',
    mind: 'Mind & Focus',
    plan: 'Plan & Finance'
  };
  const SECTION_NEURONS = {
    study: ['Due Pressure', 'Recall Speed', 'Stability Index', 'Cloze / Visual'],
    notes: ['Doc Volume', 'Highlights', 'Bookmark / Ink', 'Page Velocity'],
    problems: ['Accuracy', 'Daily Quota', 'Rating Tier', 'Track Breadth'],
    test: ['Quiz / Match', 'Cadence', 'Concept Cover', 'Speed / Prec.'],
    read: ['Book Progress', 'Trophies', 'WPM Calib.', 'Consistency'],
    journal: ['Recency', '7d Cadence', 'Depth', 'Echo Link'],
    mind: ['Focus Sprint', 'Word Mastery', 'Coach Acc.', 'Eye Training'],
    plan: ['Goal Urgency', 'Course Health', 'Budget Disc.', 'Circadian']
  };
  const GEN_CHANNELS = ['if_cond', 'if_not', 'before_if', 'after_if', 'visual_cloze', 'connection'];
  const GEN_LABELS = {
    if_cond: 'IF Condition',
    if_not: 'IF NOT Counter.',
    before_if: 'BEFORE Prereq.',
    after_if: 'AFTER Conseq.',
    visual_cloze: 'Visual / Cloze',
    connection: 'Connection'
  };

  const NEURONS_PER_SEC = 4;
  const IN_DIM = SECTIONS.length * NEURONS_PER_SEC; // 32
  const H1_DIM = 24;
  const H2_DIM = 16;
  const GM_DIM = GEN_CHANNELS.length; // 6
  const L4_IN_DIM = GM_DIM + H2_DIM; // 22
  const OUT_DIM = SECTIONS.length; // 8
  const LRELU_A = 0.1;

  const customSections = new Map();
  let _busWired = false;
  let _workerBusy = false;
  let _vel = null; // transient momentum buffer (not persisted)

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
  const round4 = v => Math.round((Number.isFinite(v) ? v : 0) * 10000) / 10000;
  const sigmoid = x => 1 / (1 + Math.exp(-clamp(x, -20, 20)));
  const leakyRelu = x => (x >= 0 ? x : LRELU_A * x);

  function seededRand(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeMat(rows, cols, scale, rng) {
    return Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => round4((rng() * 2 - 1) * scale))
    );
  }

  function createFreshNet(seed = 20261224) {
    const rng = seededRand(seed);
    const W1 = makeMat(H1_DIM, IN_DIM, Math.sqrt(2 / (IN_DIM + H1_DIM)), rng);
    const b1 = new Array(H1_DIM).fill(0);
    const W2 = makeMat(H2_DIM, H1_DIM, Math.sqrt(2 / (H1_DIM + H2_DIM)), rng);
    const b2 = new Array(H2_DIM).fill(0);
    const W3 = makeMat(GM_DIM, H2_DIM, Math.sqrt(2 / (H2_DIM + GM_DIM)), rng);
    const b3 = new Array(GM_DIM).fill(0.15);
    const W4 = makeMat(OUT_DIM, L4_IN_DIM, Math.sqrt(2 / (L4_IN_DIM + OUT_DIM)), rng);
    const b4 = new Array(OUT_DIM).fill(0);

    const sectionCounts = {};
    const sectionGains = {};
    SECTIONS.forEach(s => { sectionCounts[s] = 0; sectionGains[s] = 1.0; });
    return {
      enabled: true,
      ver: 2,
      steps: 0,
      lastTrained: 0,
      lossEma: round4(Math.log(OUT_DIM)),
      genLossEma: 0.25,
      W1, b1, W2, b2, W3, b3, W4, b4,
      sectionCounts,
      sectionGains,
      hyper: {
        lr: 0.03,
        l2: 0.0004,
        momentum: 0.5,
        genCoupling: 0.65,
        autoTrain: true
      },
      persona: {
        visualVsVerbal: 0,
        deepVsSprint: 0,
        activeVsReflective: 0,
        morningVsNight: 0,
        challengeAppetite: 0,
        consistencyRhythm: 0.5
      },
      circadianAcc: {
        morning: { sum: 0, n: 0 },
        afternoon: { sum: 0, n: 0 },
        evening: { sum: 0, n: 0 },
        night: { sum: 0, n: 0 }
      }
    };
  }

  function isValidMat(m, r, c) {
    return Array.isArray(m) && m.length === r && Array.isArray(m[0]) && m[0].length === c;
  }

  function ensureNet() {
    if (typeof S === 'undefined' || !S) return createFreshNet();
    S.brain = S.brain && typeof S.brain === 'object' ? S.brain : {};
    const cur = S.brain.neuralNet;
    const valid = cur &&
      cur.ver === 2 &&
      isValidMat(cur.W1, H1_DIM, IN_DIM) &&
      isValidMat(cur.W2, H2_DIM, H1_DIM) &&
      isValidMat(cur.W3, GM_DIM, H2_DIM) &&
      isValidMat(cur.W4, OUT_DIM, L4_IN_DIM) &&
      Array.isArray(cur.b1) && cur.b1.length === H1_DIM &&
      Array.isArray(cur.b2) && cur.b2.length === H2_DIM &&
      Array.isArray(cur.b3) && cur.b3.length === GM_DIM &&
      Array.isArray(cur.b4) && cur.b4.length === OUT_DIM;

    if (!valid) {
      const fresh = createFreshNet();
      // Preserve prior persona / counts / enabled flag when migrating from ver 1
      if (cur && typeof cur === 'object') {
        fresh.enabled = cur.enabled !== false;
        if (cur.persona && typeof cur.persona === 'object') fresh.persona = Object.assign(fresh.persona, cur.persona);
        if (cur.circadianAcc && typeof cur.circadianAcc === 'object') fresh.circadianAcc = Object.assign(fresh.circadianAcc, cur.circadianAcc);
        if (cur.sectionCounts && typeof cur.sectionCounts === 'object') {
          SECTIONS.forEach(s => { fresh.sectionCounts[s] = Math.max(0, Number(cur.sectionCounts[s]) || 0); });
        }
      }
      S.brain.neuralNet = fresh;
      _vel = null;
      return fresh;
    }

    cur.enabled = cur.enabled !== false;
    cur.steps = Math.max(0, Number(cur.steps) || 0);
    cur.lossEma = Number.isFinite(+cur.lossEma) ? +cur.lossEma : round4(Math.log(OUT_DIM));
    cur.genLossEma = Number.isFinite(+cur.genLossEma) ? +cur.genLossEma : 0.25;
    cur.sectionCounts = cur.sectionCounts && typeof cur.sectionCounts === 'object' ? cur.sectionCounts : {};
    cur.sectionGains = cur.sectionGains && typeof cur.sectionGains === 'object' ? cur.sectionGains : {};
    SECTIONS.forEach(s => {
      cur.sectionCounts[s] = Math.max(0, Number(cur.sectionCounts[s]) || 0);
      const g = Number(cur.sectionGains[s]);
      cur.sectionGains[s] = Number.isFinite(g) ? clamp(g, 0.2, 2.5) : 1.0;
    });
    cur.hyper = Object.assign({ lr: 0.03, l2: 0.0004, momentum: 0.5, genCoupling: 0.65, autoTrain: true }, cur.hyper || {});
    cur.hyper.lr = clamp(Number(cur.hyper.lr) || 0.03, 0.005, 0.15);
    cur.hyper.l2 = clamp(Number(cur.hyper.l2) || 0, 0, 0.01);
    cur.hyper.momentum = clamp(Number(cur.hyper.momentum) || 0, 0, 0.95);
    cur.hyper.genCoupling = clamp(Number.isFinite(+cur.hyper.genCoupling) ? +cur.hyper.genCoupling : 0.65, 0, 1.0);
    cur.hyper.autoTrain = cur.hyper.autoTrain !== false;
    cur.persona = Object.assign({
      visualVsVerbal: 0, deepVsSprint: 0, activeVsReflective: 0,
      morningVsNight: 0, challengeAppetite: 0, consistencyRhythm: 0.5
    }, cur.persona || {});
    cur.circadianAcc = Object.assign({
      morning: { sum: 0, n: 0 }, afternoon: { sum: 0, n: 0 },
      evening: { sum: 0, n: 0 }, night: { sum: 0, n: 0 }
    }, cur.circadianAcc || {});
    return cur;
  }

  function getGenMatrixGates() {
    let gm = null;
    if (typeof window !== 'undefined' && window.SFNoteEngine && SFNoteEngine.ensureMatrix) {
      try { gm = SFNoteEngine.ensureMatrix(); } catch (_) {}
    } else if (typeof S !== 'undefined' && S && S.brain && S.brain.cardGenMatrix) {
      gm = S.brain.cardGenMatrix;
    }
    const aw = (gm && gm.angleWeights && typeof gm.angleWeights === 'object') ? gm.angleWeights : {};
    return GEN_CHANNELS.map(ch => clamp(Number(aw[ch]) || 1.0, 0.4, 2.0));
  }

  function hourBucket(hr) {
    if (hr >= 5 && hr < 12) return 'morning';
    if (hr >= 12 && hr < 17) return 'afternoon';
    if (hr >= 17 && hr < 22) return 'evening';
    return 'night';
  }

  function encodeContext(stateOverride, hourOverride) {
    const st = stateOverride || (typeof S !== 'undefined' && S ? S : {});
    const now = Date.now();
    const hr = Number.isFinite(hourOverride) ? hourOverride : new Date().getHours();
    const dToday = typeof today === 'function' ? today() : new Date().toLocaleDateString('en-CA');
    const net = ensureNet();

    // 1. study (4 neurons)
    const cards = Array.isArray(st.cards) ? st.cards : [];
    const dueCards = cards.filter(c => (+c.due || 0) <= now).length;
    const duePressure = cards.length ? clamp(dueCards / Math.max(10, cards.length), 0, 1) : 0;
    const timed = cards.filter(c => +c.avgSec > 0);
    const avgSec = timed.length ? timed.reduce((a, c) => a + (+c.avgSec || 0), 0) / timed.length : 6;
    const recallSpeed = clamp(1 - (avgSec / 25), 0, 1);
    const lapses = cards.filter(c => c.leech || (+c.lapses || 0) >= 3).length;
    const stabilityIdx = cards.length ? clamp(1 - (lapses / Math.max(5, cards.length)), 0, 1) : 0.7;
    const clozeIo = cards.length ? clamp(cards.filter(c => (c.io && c.io.img) || /\{\{c\d+::/i.test(c.front || '')).length / cards.length, 0, 1) : 0.25;

    // 2. notes (4 neurons)
    const lib = Array.isArray(st.lib) ? st.lib : [];
    const docVol = clamp(lib.length / 25, 0, 1);
    const hlTotal = lib.reduce((a, d) => a + (Array.isArray(d.hl) ? d.hl.length : 0), 0);
    const hlDensity = clamp(hlTotal / Math.max(10, lib.length * 4), 0, 1);
    const bmInkTotal = lib.reduce((a, d) => a + (Array.isArray(d.bm) ? d.bm.length : 0) + (d.pnotes ? Object.keys(d.pnotes).length : 0), 0);
    const bmInkEngage = clamp(bmInkTotal / 20, 0, 1);
    const pageVel = lib.length ? clamp(lib.reduce((a, d) => a + ((+d.pos || 0) + 1) / Math.max(1, +d.n || 1), 0) / lib.length, 0, 1) : 0;

    // 3. problems (4 neurons)
    const pHist = (st.problems && Array.isArray(st.problems.hist)) ? st.problems.hist.slice(-30) : [];
    const probAcc = pHist.length ? pHist.filter(x => x && x.ok).length / pHist.length : 0.5;
    const pToday = (st.problems && st.problems.daily && +st.problems.daily[dToday]) || 0;
    const pGoal = Math.max(1, +(st.brain && st.brain.policy && st.brain.policy.dailyProblemGoal) || 3);
    const probQuota = clamp(pToday / pGoal, 0, 1);
    const tracks = (st.problems && st.problems.tracks && typeof st.problems.tracks === 'object') ? Object.values(st.problems.tracks) : [];
    const avgRating = tracks.length ? tracks.reduce((a, t) => a + (+t.rating || 1050), 0) / tracks.length : 1050;
    const ratingTier = clamp((avgRating - 800) / 800, 0, 1);
    const trackBreadth = tracks.length ? clamp(tracks.filter(t => (+t.attempted || 0) > 0).length / tracks.length, 0, 1) : 0;

    // 4. test (4 neurons)
    const rs = (st.mind && Array.isArray(st.mind.readScores)) ? st.mind.readScores.slice(-10) : [];
    const testAcc = rs.length ? clamp((rs.reduce((a, r) => a + (+r.acc || 0), 0) / rs.length) / 100, 0, 1) : 0.5;
    const testCadence = clamp((net.sectionCounts.test || 0) / 20, 0, 1);
    const savedConc = (st.problems && Array.isArray(st.problems.savedConcepts)) ? st.problems.savedConcepts.length : 0;
    const conceptCov = clamp(savedConc / 20, 0, 1);
    const testSpeed = rs.length ? clamp((rs.reduce((a, r) => a + (+r.wpm || 120), 0) / rs.length) / 260, 0, 1) : 0.5;

    // 5. read (4 neurons)
    const books = Array.isArray(st.books) ? st.books : [];
    const activeBooks = books.filter(b => b && b.st !== 'done');
    const activeBookProg = activeBooks.length ? clamp(activeBooks.reduce((a, b) => a + ((+b.page || 0) / Math.max(1, +b.pages || 200)), 0) / activeBooks.length, 0, 1) : 0;
    const trophies = clamp(books.filter(b => b && b.st === 'done').length / 20, 0, 1);
    const wpmCal = clamp(((st.rd && +st.rd.baseWpm) || 210) / 400, 0, 1);
    const readConsist = clamp((net.sectionCounts.read || 0) / 20, 0, 1);

    // 6. journal (4 neurons)
    const journals = (st.mind && Array.isArray(st.mind.journal)) ? st.mind.journal : [];
    const journalToday = journals.some(j => j && j.d === dToday) ? 1 : 0;
    const cadence7d = clamp(journals.slice(-7).length / 7, 0, 1);
    const lastJ = journals.length ? journals[journals.length - 1] : null;
    const jDepth = lastJ ? clamp(String(lastJ.txt || '').length / 400, 0, 1) : 0;
    const echoes = (st.mind && Array.isArray(st.mind.echoes)) ? st.mind.echoes.length : 0;
    const echoLink = clamp(echoes / 12, 0, 1);

    // 7. mind (4 neurons)
    const focusMin = ((st.mind && st.mind.focus && +st.mind.focus[dToday]) || 0);
    const focusNorm = clamp(focusMin / 60, 0, 1);
    const words = Array.isArray(st.words) ? st.words : [];
    const wordMastery = words.length ? clamp(words.reduce((a, w) => a + (+w.lvl || 1), 0) / (words.length * 4), 0, 1) : 0.5;
    const sp = (st.mind && st.mind.spellStats) || { ok: 0, tot: 0 };
    const coachAcc = (+sp.tot || 0) > 0 ? clamp((+sp.ok || 0) / (+sp.tot || 1), 0, 1) : 0.5;
    const eyeNorm = clamp((((st.mind && st.mind.eyeBest && +st.mind.eyeBest.sessions) || 0) / 15), 0, 1);

    // 8. plan (4 neurons)
    const goals = (st.plan && Array.isArray(st.plan.goals)) ? st.plan.goals : [];
    const goalUrg = goals.length ? clamp(goals.filter(g => (+g.prog || 0) < 100).length / 6, 0, 1) : 0;
    const courses = (st.plan && Array.isArray(st.plan.courses)) ? st.plan.courses : [];
    let gapSum = 0, gapN = 0;
    courses.forEach(c => {
      if (typeof courseStats === 'function') {
        const cs = courseStats(c);
        if (cs && cs.curAvg != null) { gapSum += clamp(1 - ((+c.target - cs.curAvg) / 30), 0, 1); gapN++; }
      }
    });
    const courseHealth = gapN ? gapSum / gapN : 0.65;
    const fin = st.finance || {};
    const bud = Math.max(100, +fin.monthlyBudget || 1500);
    const budgetDisc = clamp(1 - ((+fin.spent || 0) / bud), 0, 1);
    const circadianPhase = round4((Math.sin((2 * Math.PI * (hr % 24)) / 24) + 1) * 0.5);

    const bySection = {
      study: [duePressure, recallSpeed, stabilityIdx, clozeIo].map(round4),
      notes: [docVol, hlDensity, bmInkEngage, pageVel].map(round4),
      problems: [probAcc, probQuota, ratingTier, trackBreadth].map(round4),
      test: [testAcc, testCadence, conceptCov, testSpeed].map(round4),
      read: [activeBookProg, trophies, wpmCal, readConsist].map(round4),
      journal: [journalToday, cadence7d, jDepth, echoLink].map(round4),
      mind: [focusNorm, wordMastery, coachAcc, eyeNorm].map(round4),
      plan: [goalUrg, courseHealth, budgetDisc, circadianPhase].map(round4)
    };

    const flat = [];
    SECTIONS.forEach(sec => {
      const gain = clamp(Number(net.sectionGains[sec]) || 1.0, 0.2, 2.5);
      const vals = bySection[sec] || [0, 0, 0, 0];
      for (let i = 0; i < NEURONS_PER_SEC; i++) {
        flat.push(round4(clamp((vals[i] || 0) * gain, 0, 2.5)));
      }
    });
    return { flat, bySection };
  }

  function normalizeX(x) {
    if (Array.isArray(x) && x.length === IN_DIM) return x;
    if (x && Array.isArray(x.flat) && x.flat.length === IN_DIM) return x.flat;
    return encodeContext().flat;
  }

  function forward(xIn, netOverride, gmGatesOverride) {
    const net = netOverride || ensureNet();
    const x = normalizeX(xIn);
    const gmGates = Array.isArray(gmGatesOverride) && gmGatesOverride.length === GM_DIM ? gmGatesOverride : getGenMatrixGates();
    const coupling = clamp(Number(net.hyper && net.hyper.genCoupling != null ? net.hyper.genCoupling : 0.65), 0, 1);

    // L1: feature extraction (24 tanh)
    const h1 = new Array(H1_DIM);
    for (let j = 0; j < H1_DIM; j++) {
      let s = net.b1[j] || 0;
      const row = net.W1[j];
      for (let i = 0; i < IN_DIM; i++) s += (row[i] || 0) * (x[i] || 0);
      h1[j] = Math.tanh(s);
    }

    // L2: cross-section synthesis (16 LeakyReLU)
    const z2 = new Array(H2_DIM);
    const h2 = new Array(H2_DIM);
    for (let j = 0; j < H2_DIM; j++) {
      let s = net.b2[j] || 0;
      const row = net.W2[j];
      for (let i = 0; i < H1_DIM; i++) s += (row[i] || 0) * h1[i];
      z2[j] = s;
      h2[j] = leakyRelu(s);
    }

    // L3: Generation Matrix bottleneck (6 sigmoid channels, gated by live cardGenMatrix weights)
    const gmRaw = new Array(GM_DIM);
    const gmGated = new Array(GM_DIM);
    for (let m = 0; m < GM_DIM; m++) {
      let s = net.b3[m] || 0;
      const row = net.W3[m];
      for (let j = 0; j < H2_DIM; j++) s += (row[j] || 0) * h2[j];
      gmRaw[m] = sigmoid(s);
      const gate = 1 + (gmGates[m] - 1) * coupling;
      gmGated[m] = Math.tanh(gmRaw[m] * gate);
    }

    // L4: output heads (8 softmax) combining L3 GM bottleneck (6) + L2 skip (16)
    const l4in = gmGated.concat(h2);
    const logits = new Array(OUT_DIM);
    let maxL = -Infinity;
    for (let k = 0; k < OUT_DIM; k++) {
      let s = net.b4[k] || 0;
      const row = net.W4[k];
      for (let i = 0; i < L4_IN_DIM; i++) s += (row[i] || 0) * l4in[i];
      logits[k] = s;
      if (s > maxL) maxL = s;
    }
    const probs = new Array(OUT_DIM);
    let sumExp = 0;
    for (let k = 0; k < OUT_DIM; k++) {
      const e = Math.exp(clamp(logits[k] - maxL, -30, 30));
      probs[k] = e;
      sumExp += e;
    }
    for (let k = 0; k < OUT_DIM; k++) probs[k] /= (sumExp || 1);

    const genProfile = {};
    GEN_CHANNELS.forEach((ch, idx) => { genProfile[ch] = round4(gmGated[idx]); });
    return { x, h1, z2, h2, gmRaw, gmGated, gmGates, l4in, logits, probs, genProfile };
  }

  function inferGenTarget(section, gmRaw, meta) {
    // Derive soft target distribution across the 6 Generation Matrix channels from the live event
    const tgt = gmRaw.slice();
    if (meta && meta.angle) {
      const ai = GEN_CHANNELS.indexOf(meta.angle);
      if (ai >= 0) {
        tgt.forEach((_, i) => { tgt[i] = i === ai ? 0.92 : Math.max(0.18, tgt[i] * 0.85); });
        return tgt;
      }
    }
    if (section === 'notes' || section === 'read') { tgt[2] = 0.72; tgt[3] = 0.76; tgt[5] = 0.78; if (meta && meta.source === 'ink') tgt[4] = 0.9; }
    else if (section === 'study') { tgt[0] = 0.82; tgt[1] = 0.78; if (meta && (meta.source === 'io' || meta.source === '3d')) tgt[4] = 0.92; }
    else if (section === 'problems' || section === 'test') { tgt[0] = 0.85; tgt[1] = 0.86; tgt[3] = 0.75; }
    else if (section === 'journal') { tgt[5] = 0.84; tgt[2] = 0.65; }
    return tgt;
  }

  function trainStepLocal(net, xIn, targetIdx, gmGates, lr, l2, momentum, gradScale, gmTarget) {
    const fw = forward(xIn, net, gmGates);
    const { x, h1, z2, h2, gmRaw, l4in, probs } = fw;
    const coupling = clamp(Number(net.hyper && net.hyper.genCoupling != null ? net.hyper.genCoupling : 0.65), 0, 1);

    if (!_vel || !isValidMat(_vel.W1, H1_DIM, IN_DIM)) {
      _vel = {
        W1: Array.from({ length: H1_DIM }, () => new Array(IN_DIM).fill(0)),
        W2: Array.from({ length: H2_DIM }, () => new Array(H1_DIM).fill(0)),
        W3: Array.from({ length: GM_DIM }, () => new Array(H2_DIM).fill(0)),
        W4: Array.from({ length: OUT_DIM }, () => new Array(L4_IN_DIM).fill(0))
      };
    }

    // L4 gradients
    const dLog = new Array(OUT_DIM);
    for (let k = 0; k < OUT_DIM; k++) {
      dLog[k] = clamp((probs[k] - (k === targetIdx ? 1 : 0)) * gradScale, -1, 1);
    }
    const dL4In = new Array(L4_IN_DIM).fill(0);
    for (let k = 0; k < OUT_DIM; k++) {
      const row = net.W4[k], vrow = _vel.W4[k];
      for (let i = 0; i < L4_IN_DIM; i++) {
        dL4In[i] += row[i] * dLog[k];
        const g = dLog[k] * l4in[i] + l2 * row[i];
        vrow[i] = momentum * vrow[i] + g;
        row[i] = round4(row[i] - lr * vrow[i]);
      }
      net.b4[k] = round4(net.b4[k] - lr * dLog[k]);
    }

    // L3 Generation Matrix bottleneck gradients (joint section gradient + auxiliary GM alignment loss)
    const dGm = new Array(GM_DIM);
    let genLoss = 0;
    for (let m = 0; m < GM_DIM; m++) {
      const gate = 1 + (gmGates[m] - 1) * coupling;
      const gOut = fw.gmGated[m];
      const auxErr = gmTarget ? (gmRaw[m] - gmTarget[m]) : 0;
      genLoss += auxErr * auxErr;
      const dSig = gmRaw[m] * (1 - gmRaw[m]);
      const dPath = dL4In[m] * (1 - gOut * gOut) * gate * dSig;
      dGm[m] = clamp(dPath + 0.35 * auxErr * dSig, -1, 1);
    }
    genLoss /= GM_DIM;

    const dH2 = new Array(H2_DIM);
    for (let j = 0; j < H2_DIM; j++) dH2[j] = dL4In[GM_DIM + j]; // residual skip from L4
    for (let m = 0; m < GM_DIM; m++) {
      const row = net.W3[m], vrow = _vel.W3[m];
      for (let j = 0; j < H2_DIM; j++) {
        dH2[j] += row[j] * dGm[m];
        const g = dGm[m] * h2[j] + l2 * row[j];
        vrow[j] = momentum * vrow[j] + g;
        row[j] = round4(row[j] - lr * vrow[j]);
      }
      net.b3[m] = round4(net.b3[m] - lr * dGm[m]);
    }

    // L2 LeakyReLU gradients
    const dH1 = new Array(H1_DIM).fill(0);
    for (let j = 0; j < H2_DIM; j++) {
      const dZ2 = clamp(dH2[j] * (z2[j] >= 0 ? 1 : LRELU_A), -1, 1);
      const row = net.W2[j], vrow = _vel.W2[j];
      for (let i = 0; i < H1_DIM; i++) {
        dH1[i] += row[i] * dZ2;
        const g = dZ2 * h1[i] + l2 * row[i];
        vrow[i] = momentum * vrow[i] + g;
        row[i] = round4(row[i] - lr * vrow[i]);
      }
      net.b2[j] = round4(net.b2[j] - lr * dZ2);
    }

    // L1 tanh gradients
    for (let j = 0; j < H1_DIM; j++) {
      const dZ1 = clamp(dH1[j] * (1 - h1[j] * h1[j]), -1, 1);
      const row = net.W1[j], vrow = _vel.W1[j];
      for (let i = 0; i < IN_DIM; i++) {
        const g = dZ1 * x[i] + l2 * row[i];
        vrow[i] = momentum * vrow[i] + g;
        row[i] = round4(row[i] - lr * vrow[i]);
      }
      net.b1[j] = round4(net.b1[j] - lr * dZ1);
    }

    const loss = -Math.log(Math.max(1e-6, probs[targetIdx] || 1e-6));
    return { loss, genLoss, probs, gmGated: fw.gmGated };
  }

  function updatePersona(net, section, reward, meta) {
    const p = net.persona;
    const alpha = 0.08;
    const r = clamp(reward, -1, 1.5);
    if (section === 'notes' || section === 'read') {
      p.deepVsSprint = clamp(p.deepVsSprint + alpha * 0.6, -1, 1);
      if (meta && meta.source === 'ink') p.visualVsVerbal = clamp(p.visualVsVerbal + alpha * 1.1, -1, 1);
      else p.visualVsVerbal = clamp(p.visualVsVerbal - alpha * 0.2, -1, 1);
    }
    if (section === 'study') {
      if (meta && (meta.source === 'io' || meta.source === '3d')) p.visualVsVerbal = clamp(p.visualVsVerbal + alpha * 0.9, -1, 1);
      p.activeVsReflective = clamp(p.activeVsReflective + alpha * 0.5, -1, 1);
      if (r > 0.7) p.challengeAppetite = clamp(p.challengeAppetite + alpha * 0.35, -1, 1);
    }
    if (section === 'problems' || section === 'test') {
      p.activeVsReflective = clamp(p.activeVsReflective + alpha * 0.85, -1, 1);
      p.challengeAppetite = clamp(p.challengeAppetite + alpha * (r >= 0.8 ? 0.65 : -0.35), -1, 1);
    }
    if (section === 'journal') {
      p.activeVsReflective = clamp(p.activeVsReflective - alpha * 0.95, -1, 1);
    }
    if (section === 'mind') {
      const mins = Number(meta && meta.min) || 0;
      if (mins >= 25) p.deepVsSprint = clamp(p.deepVsSprint + alpha * 0.7, -1, 1);
      else if (mins > 0) p.deepVsSprint = clamp(p.deepVsSprint - alpha * 0.4, -1, 1);
    }
    const hr = Number.isFinite(meta && meta.hour) ? meta.hour : new Date().getHours();
    const bkt = hourBucket(hr);
    if (!net.circadianAcc[bkt]) net.circadianAcc[bkt] = { sum: 0, n: 0 };
    net.circadianAcc[bkt].sum = round4(net.circadianAcc[bkt].sum + Math.max(0.1, r));
    net.circadianAcc[bkt].n += 1;
    const shift = (hr >= 5 && hr < 13) ? -alpha * 0.5 : (hr >= 19 || hr < 5) ? alpha * 0.5 : 0;
    p.morningVsNight = clamp(p.morningVsNight + shift, -1, 1);
    p.consistencyRhythm = clamp(p.consistencyRhythm * 0.95 + (r >= 0.5 ? 0.05 : 0.01), 0, 1);
    Object.keys(p).forEach(k => { p[k] = round4(p[k]); });
  }

  function applyTrainedResult(net, targetSection, reward, res, meta) {
    net.steps += 1;
    net.lastTrained = Date.now();
    net.lossEma = round4(net.lossEma * 0.92 + (Number.isFinite(res.loss) ? res.loss : 2.08) * 0.08);
    if (Number.isFinite(res.genLoss)) net.genLossEma = round4(net.genLossEma * 0.92 + res.genLoss * 0.08);
    net.sectionCounts[targetSection] = (net.sectionCounts[targetSection] || 0) + 1;
    updatePersona(net, targetSection, reward, meta);
    if (typeof save === 'function') save();
  }

  function trainStep(targetSection, reward = 1, xOverride, meta) {
    const targetIdx = SECTIONS.indexOf(targetSection);
    if (targetIdx < 0) return null;
    const net = ensureNet();
    if (!net.enabled) return null;
    const x = normalizeX(xOverride);
    const gmGates = getGenMatrixGates();
    const fw0 = forward(x, net, gmGates);
    const gmTarget = inferGenTarget(targetSection, fw0.gmRaw, meta);
    const lr = clamp((Number(net.hyper.lr) || 0.03) / (1 + 0.0012 * net.steps), 0.002, 0.15);
    const l2 = Number(net.hyper.l2) || 0.0004;
    const mom = Number(net.hyper.momentum) || 0.5;
    const gradScale = clamp(reward, 0.15, 1.5);
    const res = trainStepLocal(net, x, targetIdx, gmGates, lr, l2, mom, gradScale, gmTarget);
    applyTrainedResult(net, targetSection, reward, res, meta || {});
    return res;
  }

  function trainEpoch(cycles = 25) {
    const net = ensureNet();
    if (!net.enabled) return { steps: 0, lossEma: net.lossEma };
    const n = Math.max(1, Math.min(200, Math.round(+cycles || 25)));
    const enc = encodeContext();
    let done = 0;
    for (let i = 0; i < n; i++) {
      const sec = SECTIONS[(net.steps + i) % SECTIONS.length];
      const weightBoost = 0.65 + (enc.bySection[sec] ? enc.bySection[sec][0] * 0.4 : 0);
      if (trainStep(sec, clamp(weightBoost, 0.4, 1.2), enc.flat, { source: 'epoch' })) done++;
    }
    return { steps: done, totalSteps: net.steps, lossEma: net.lossEma, genLossEma: net.genLossEma };
  }

  function trainStepAsync(targetSection, reward = 1, meta) {
    const targetIdx = SECTIONS.indexOf(targetSection);
    if (targetIdx < 0) return;
    const net = ensureNet();
    if (!net.enabled || net.hyper.autoTrain === false) return;
    const x = encodeContext().flat;
    const gmGates = getGenMatrixGates();
    const fw0 = forward(x, net, gmGates);
    const gmTarget = inferGenTarget(targetSection, fw0.gmRaw, meta);
    const lr = clamp((Number(net.hyper.lr) || 0.03) / (1 + 0.0012 * net.steps), 0.002, 0.15);
    const l2 = Number(net.hyper.l2) || 0.0004;
    const mom = Number(net.hyper.momentum) || 0.5;
    const coupling = Number(net.hyper.genCoupling) || 0.65;
    const gradScale = clamp(reward, 0.15, 1.5);
    if (window.SFWorkload && SFWorkload.runHeavy && !_workerBusy) {
      _workerBusy = true;
      SFWorkload.runHeavy(
        'neuralStep',
        { net: { W1: net.W1, b1: net.b1, W2: net.W2, b2: net.b2, W3: net.W3, b3: net.b3, W4: net.W4, b4: net.b4 }, x, gmGates, gmTarget, targetIdx, lr, l2, coupling, gradScale },
        () => Object.assign({ local: true }, trainStepLocal(net, x, targetIdx, gmGates, lr, l2, mom, gradScale, gmTarget))
      ).then(res => {
        _workerBusy = false;
        if (res && !res.local && isValidMat(res.W1, H1_DIM, IN_DIM) && isValidMat(res.W4, OUT_DIM, L4_IN_DIM)) {
          net.W1 = res.W1; net.b1 = res.b1;
          net.W2 = res.W2; net.b2 = res.b2;
          net.W3 = res.W3; net.b3 = res.b3;
          net.W4 = res.W4; net.b4 = res.b4;
        }
        if (res) applyTrainedResult(net, targetSection, reward, res, meta || {});
      }).catch(() => { _workerBusy = false; });
      return;
    }
    trainStep(targetSection, reward, x, meta);
  }

  function mapEventToTarget(event, payload) {
    const ev = String(event || '');
    if (ev === 'genmatrix:updated') return { section: 'study', reward: 0.8, meta: payload };
    if (ev === 'card:reviewed') return { section: 'study', reward: (payload && payload.q >= 2) ? 1.0 : 0.55, meta: payload };
    if (ev === 'cards:changed') return { section: 'study', reward: 0.75, meta: payload };
    if (ev === 'notes:imported' || ev === 'ink:stroke') return { section: 'notes', reward: 0.9, meta: Object.assign({ source: ev === 'ink:stroke' ? 'ink' : 'note' }, payload) };
    if (ev === 'problem:solved') return { section: 'problems', reward: (payload && payload.ok === false) ? 0.5 : 1.05, meta: payload };
    if (ev === 'test:completed') return { section: 'test', reward: Math.max(0.4, (Number(payload && payload.acc) || 70) / 100), meta: payload };
    if (ev === 'book:updated' || ev === 'reader:page') return { section: 'read', reward: 0.85, meta: payload };
    if (ev === 'journal:saved') return { section: 'journal', reward: 0.95, meta: payload };
    if (ev === 'focus:completed' || ev === 'coach:graded' || ev === 'words:changed' || ev === 'eye:completed') return { section: 'mind', reward: 0.9, meta: payload };
    if (ev === 'goal:updated' || ev === 'event:added' || ev === 'finance:updated' || ev === 'screentime:logged') return { section: 'plan', reward: 0.8, meta: payload };
    if (ev === 'lab:added') return { section: 'study', reward: 0.85, meta: payload };
    if (ev === 'route:changed' && payload && payload.sec) {
      if (payload.sec === 'study') return { section: payload.sub === 'problems' ? 'problems' : payload.sub === 'notes' ? 'notes' : payload.sub === 'qm' ? 'test' : 'study', reward: 0.25, meta: payload };
      if (SECTIONS.includes(payload.sec)) return { section: payload.sec, reward: 0.25, meta: payload };
      if (payload.sec === 'finance') return { section: 'plan', reward: 0.25, meta: payload };
    }
    return null;
  }

  function observe(event, payload) {
    const mapped = mapEventToTarget(event, payload);
    if (!mapped) return;
    if (window.SFWorkload && SFWorkload.scheduleHeavyIdle) {
      SFWorkload.scheduleHeavyIdle('nn:train:' + mapped.section, () => {
        trainStepAsync(mapped.section, mapped.reward, mapped.meta);
      });
    } else {
      trainStepAsync(mapped.section, mapped.reward, mapped.meta);
    }
  }

  function meanAbs(arr) {
    if (!Array.isArray(arr) || !arr.length) return 0;
    return round4(arr.reduce((s, v) => s + Math.abs(v || 0), 0) / arr.length);
  }

  function predict(stateOverride, hourOverride) {
    const net = ensureNet();
    const enc = encodeContext(stateOverride, hourOverride);
    const fw = forward(enc.flat, net);
    const ranked = SECTIONS.map((s, i) => ({
      section: s,
      label: SECTION_LABELS[s] || s,
      score: round4(fw.probs[i])
    })).sort((a, b) => b.score - a.score);
    const baseFocus = (typeof S !== 'undefined' && S && S.brain && S.brain.policy && +S.brain.policy.defaultFocusMin) || 25;
    const recommendedFocusMin = Math.round(clamp(baseFocus + (net.persona.deepVsSprint || 0) * 15, 10, 60));
    const challengeBias = round4(net.persona.challengeAppetite || 0);
    const genBottleneck = {};
    GEN_CHANNELS.forEach((ch, idx) => {
      genBottleneck[ch] = {
        label: GEN_LABELS[ch],
        raw: round4(fw.gmRaw[idx]),
        gate: round4(fw.gmGates[idx]),
        gated: round4(fw.gmGated[idx]),
        multiplier: round4(clamp(0.75 + fw.gmGated[idx] * 0.75, 0.55, 1.55))
      };
    });
    return {
      probs: fw.probs,
      ranked,
      topSection: ranked[0] ? ranked[0].section : 'study',
      topLabel: ranked[0] ? ranked[0].label : 'Flashcards',
      recommendedFocusMin,
      challengeBias,
      persona: Object.assign({}, net.persona),
      steps: net.steps,
      lossEma: net.lossEma,
      genLossEma: net.genLossEma,
      enabled: net.enabled,
      linkedSections: SECTIONS.length + customSections.size,
      totalNeurons: IN_DIM + H1_DIM + H2_DIM + GM_DIM + OUT_DIM,
      layerSizes: [IN_DIM, H1_DIM, H2_DIM, GM_DIM, OUT_DIM],
      layerActivations: {
        l0: meanAbs(enc.flat),
        l1: meanAbs(fw.h1),
        l2: meanAbs(fw.h2),
        l3: meanAbs(fw.gmGated),
        l4: meanAbs(fw.probs)
      },
      sectionActivations: enc.bySection,
      sectionGains: Object.assign({}, net.sectionGains),
      genBottleneck,
      hyper: Object.assign({}, net.hyper)
    };
  }

  function getGenMatrixModulation() {
    const net = ensureNet();
    const pred = predict();
    const angleMultipliers = {};
    GEN_CHANNELS.forEach(ch => {
      angleMultipliers[ch] = pred.genBottleneck[ch] ? pred.genBottleneck[ch].multiplier : 1.0;
    });
    return {
      angleMultipliers,
      targetClozeShift: round4((net.persona.visualVsVerbal || 0) * 0.12),
      targetBackScale: round4(clamp(1 - (net.persona.deepVsSprint || 0) * 0.12, 0.8, 1.25)),
      coupling: net.hyper.genCoupling
    };
  }

  function updateHyper(patch = {}) {
    const net = ensureNet();
    if (patch.lr != null) net.hyper.lr = clamp(Number(patch.lr) || 0.03, 0.005, 0.15);
    if (patch.l2 != null) net.hyper.l2 = clamp(Number(patch.l2) || 0, 0, 0.01);
    if (patch.momentum != null) net.hyper.momentum = clamp(Number(patch.momentum) || 0, 0, 0.95);
    if (patch.genCoupling != null) net.hyper.genCoupling = clamp(Number(patch.genCoupling), 0, 1.0);
    if (typeof patch.autoTrain === 'boolean') net.hyper.autoTrain = patch.autoTrain;
    if (patch.sectionGains && typeof patch.sectionGains === 'object') {
      SECTIONS.forEach(s => {
        if (patch.sectionGains[s] != null) net.sectionGains[s] = round4(clamp(Number(patch.sectionGains[s]) || 1, 0.2, 2.5));
      });
    }
    if (patch.persona && typeof patch.persona === 'object') {
      ['visualVsVerbal', 'deepVsSprint', 'activeVsReflective', 'challengeAppetite'].forEach(k => {
        if (patch.persona[k] != null) net.persona[k] = round4(clamp(Number(patch.persona[k]) || 0, -1, 1));
      });
    }
    if (typeof save === 'function') save();
    return net.hyper;
  }

  function setSectionGain(section, val) {
    const net = ensureNet();
    if (!SECTIONS.includes(section)) return null;
    net.sectionGains[section] = round4(clamp(Number(val) || 1, 0.2, 2.5));
    if (typeof save === 'function') save();
    return net.sectionGains[section];
  }

  function peakWindow(net) {
    let bestKey = 'morning', bestScore = -1;
    Object.entries(net.circadianAcc || {}).forEach(([k, v]) => {
      const avg = v && v.n > 0 ? v.sum / v.n : 0;
      if (avg > bestScore) { bestScore = avg; bestKey = k; }
    });
    return bestScore > 0 ? bestKey.charAt(0).toUpperCase() + bestKey.slice(1) : 'Adapting';
  }

  function getSummary() {
    const net = ensureNet();
    const pred = predict();
    return Object.assign({}, pred, {
      peakWindow: peakWindow(net),
      sectionCounts: Object.assign({}, net.sectionCounts),
      lastTrained: net.lastTrained
    });
  }

  function registerSection(id, extractor) {
    const k = String(id || '').trim().toLowerCase();
    if (!k) return false;
    customSections.set(k, typeof extractor === 'function' ? extractor : () => 0);
    return true;
  }

  function initBusHooks() {
    if (_busWired || typeof window === 'undefined' || !window.SFBus || !SFBus.on) return;
    _busWired = true;
    SFBus.on('*', msg => {
      if (!msg || !msg.event) return;
      if (window.SFWorkload && SFWorkload.invalidate) {
        if (/^(card|problem|book|journal|goal|event|finance|notes)/.test(msg.event)) {
          SFWorkload.invalidate('brain:');
        }
        if (/^finance/.test(msg.event)) {
          SFWorkload.invalidate('research:');
        }
      }
      observe(msg.event, msg.payload);
    });
  }

  initBusHooks();

  return {
    SECTIONS,
    SECTION_LABELS,
    SECTION_NEURONS,
    GEN_CHANNELS,
    GEN_LABELS,
    ensureNet,
    encodeContext,
    forward,
    predict,
    trainStep,
    trainEpoch,
    observe,
    updateHyper,
    setSectionGain,
    getGenMatrixModulation,
    registerSection,
    isEnabled: () => ensureNet().enabled !== false,
    setEnabled: on => { const n = ensureNet(); n.enabled = !!on; if (typeof save === 'function') save(); },
    reset: () => {
      _vel = null;
      if (typeof S !== 'undefined' && S) {
        S.brain = S.brain || {};
        S.brain.neuralNet = createFreshNet();
        if (typeof save === 'function') save();
      }
      return ensureNet();
    },
    getSummary
  };
})();
