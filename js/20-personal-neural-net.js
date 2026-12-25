// ==================== ANTI-FORGETTING MULTI-HEAD NEURAL NETWORK & BOUNDED SELF-UPGRADER ====================
// Architecture (ver: 4):
//   L0: 64 normalized, staleness/drift-aware section neurons (8 sections x 8 neurons each)
//   L1: 48 tanh feature extraction neurons (section-gain weighted)
//   L2: 32 LeakyReLU cross-section synthesis neurons
//   L3:  6 sigmoid Generation Matrix bottleneck neurons (gated by live S.brain.cardGenMatrix)
//   L4:  3 task-specific heads consuming L3 (6) + L2 skip (32) = 38 dims:
//        - Head A: Next-best-activity (8 softmax, calibration-temperature scaled)
//        - Head B: Recall / success probability (1 sigmoid, BCE loss)
//        - Head C: Expected response latency (1 sigmoid -> 1..45s, smooth Huber loss)
// Anti-forgetting & stability:
//   - Decoupled fast online state (instant session bias) vs. slow batched consolidation
//   - Bounded stratified Experience Replay buffer (hard/leech + course/track strata)
//   - EWC parameter-importance diagonal anchoring (theta*, F_i)
//   - AdamW/RMSprop moments + warmup/decay/drift LR schedule + global L2 gradient clipping
//   - Shadow evaluation & rollback gate on held-out older replay slice
//   - Generation-versioned Web Worker consolidation (modelVer guard)
//   - CSP-safe bounded self-upgrade of app policy, Generation Matrix & workload tuning
// Heavy buffers (replayBuffer, anchorWeights, fisherDiag, moments, upgradeLog) persist in IndexedDB (__sf_heavy).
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
    study: ['Due Pressure', 'Recall Speed', 'Stability Index', 'Cloze / Visual', 'Leech Load', 'Pair Feedback', 'Deck Breadth', 'Recent Miss'],
    notes: ['Doc Volume', 'Highlights', 'Bookmark / Ink', 'Page Velocity', 'Literature Saved', 'Import Freshness', 'Unit Cover', 'Ink Recency'],
    problems: ['Accuracy', 'Daily Quota', 'Rating Tier', 'Track Breadth', 'Weak Track', 'Concept Saves', 'Streak', 'Hint Use'],
    test: ['Quiz / Match', 'Cadence', 'Concept Cover', 'Speed / Prec.', 'Recent Acc.', 'Miss Cluster', 'Timed Pace', 'Review Debt'],
    read: ['Book Progress', 'Trophies', 'WPM Calib.', 'Consistency', 'Pages Today', 'Open Books', 'Lookup Rate', 'Finish Pace'],
    journal: ['Recency', '7d Cadence', 'Depth', 'Echo Link', 'Entry Volume', 'Tag Spread', 'Chat Use', 'Tracking Touch'],
    mind: ['Focus Sprint', 'Word Mastery', 'Coach Acc.', 'Eye Training', 'Span Best', 'Word Due', 'Session Recency', 'Drill Mix'],
    plan: ['Goal Urgency', 'Course Health', 'Budget Disc.', 'Circadian', 'Job Urgency', 'Income Gap', 'Calendar Load', 'Clarify Gap']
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
  const WIRING_LIMITS = {
    spacingMod: [0.78, 1.32],
    defaultFocusMin: [15, 55],
    dailyProblemGoal: [2, 10],
    eyeSpeed: [0.7, 1.8],
    eyeSize: [12, 34],
    angleWeight: [0.45, 1.9],
    clozeRatio: [0.08, 0.78],
    busCoalesceScale: [0.75, 1.35]
  };

  const NEURONS_PER_SEC = 8;
  const IN_DIM = SECTIONS.length * NEURONS_PER_SEC; // 64
  const H1_DIM = 48;
  const H2_DIM = 32;
  const GM_DIM = GEN_CHANNELS.length; // 6
  const L4_IN_DIM = GM_DIM + H2_DIM; // 38
  const GROWN_MAX = 48;
  const OUT_DIM = SECTIONS.length; // 8
  const LRELU_A = 0.1;
  const REPLAY_MAX = 96;
  const VAL_MAX = 48;
  const REPLAY_BATCH_MIN = 48; // a few fresh samples alone make a very noisy gradient
  const DEFAULT_LR = 0.01;
  const LEGACY_DEFAULT_LR = 0.028; // too large for these batches; saved nets still carry it
  const UPGRADE_LOG_MAX = 20;
  const HUBER_DELTA = 0.15;
  const MIN_REAL_DATA_STEPS = 30;
  const MIN_REAL_OUTCOMES = 12;
  const MIN_VAL_ACTIVITY = 5;
  const MIN_VAL_HEAD = 4;
  const VISIT_MIN_MS = 20000;
  const OUTCOME_EVENTS = new Set(['card:reviewed', 'problem:solved', 'test:completed', 'lab:completed', 'card:diagnostic', 'test:item-missed']);

  const customSections = new Map();
  let _busWired = false;
  let _visit = null;
  let _workerBusy = false;
  let _flushTimer = 0;
  let _sampleSeq = 0;
  let _prevX = null;
  let _prevHour = null;
  let _demoSandbox = null;
  const _ingestQueue = [];

  // Heavy memory state (persisted in IndexedDB __sf_heavy, NOT localStorage)
  let _heavy = {
    modelVer: 0,
    replayBuffer: [],
    validationSet: [],
    ingestQueue: [],
    anchorWeights: null,
    fisherDiag: null,
    moments: null,
    upgradeLog: [],
    lastWiringSnap: null
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
  const sigmoid = x => 1 / (1 + Math.exp(-clamp(x, -20, 20)));
  const leakyRelu = x => (x >= 0 ? x : LRELU_A * x);
  const normLogLatency = sec => clamp(Math.log1p(clamp(Number(sec) || 0, 0.4, 180)) / Math.log1p(60), 0.02, 1);
  const denormLatencySec = norm => clamp(Math.expm1(clamp(norm, 0, 1) * Math.log1p(60)), 1, 45);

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
      Array.from({ length: cols }, () => (rng() * 2 - 1) * scale)
    );
  }
  function zerosMat(rows, cols) {
    return Array.from({ length: rows }, () => new Array(cols).fill(0));
  }
  function cloneMat(m) {
    return m.map(r => r.slice());
  }
  function extractWeights(net) {
    return {
      W1: cloneMat(net.W1), b1: net.b1.slice(),
      W2: cloneMat(net.W2), b2: net.b2.slice(),
      W3: cloneMat(net.W3), b3: net.b3.slice(),
      W4: cloneMat(net.W4), b4: net.b4.slice(),
      wRecall: net.wRecall.slice(), bRecall: net.bRecall,
      wLatency: net.wLatency.slice(), bLatency: net.bLatency
    };
  }
  function makeZeroStats() {
    return {
      W1: zerosMat(H1_DIM, IN_DIM),
      W2: zerosMat(H2_DIM, H1_DIM),
      W3: zerosMat(GM_DIM, H2_DIM),
      W4: zerosMat(OUT_DIM, L4_IN_DIM),
      wRecall: new Array(L4_IN_DIM).fill(0),
      wLatency: new Array(L4_IN_DIM).fill(0)
    };
  }
  function makeEmptyMoments() {
    return { t: 0, m: makeZeroStats(), v: makeZeroStats() };
  }
  function ensureHeavyStructures(net) {
    if (!_heavy.anchorWeights || !isValidMat(_heavy.anchorWeights.W1, H1_DIM, IN_DIM) || !Array.isArray(_heavy.anchorWeights.wRecall)) {
      _heavy.anchorWeights = extractWeights(net);
    }
    if (!_heavy.fisherDiag || !isValidMat(_heavy.fisherDiag.W1, H1_DIM, IN_DIM) || !Array.isArray(_heavy.fisherDiag.wRecall)) {
      _heavy.fisherDiag = makeZeroStats();
    }
    if (!_heavy.moments || !_heavy.moments.m || !isValidMat(_heavy.moments.m.W1, H1_DIM, IN_DIM) || !Array.isArray(_heavy.moments.m.wRecall)) {
      _heavy.moments = makeEmptyMoments();
    }
    if (!Array.isArray(_heavy.replayBuffer)) _heavy.replayBuffer = [];
    if (!Array.isArray(_heavy.validationSet)) _heavy.validationSet = [];
    if (!Array.isArray(_heavy.ingestQueue)) _heavy.ingestQueue = [];
    if (!Array.isArray(_heavy.upgradeLog)) _heavy.upgradeLog = [];
    mergeIngestSamples(_heavy.ingestQueue);
    _heavy.modelVer = Math.max(_heavy.modelVer || 0, net.modelVer || 0);
  }

  function makeDefaultBaselines() {
    return {
      hourSectionCounts: Array.from({ length: 24 }, () => new Array(OUT_DIM).fill(0)),
      sectionTotals: new Array(OUT_DIM).fill(0),
      totalCount: 0,
      recallSum: 0,
      recallCount: 0,
      latNormSum: 0,
      latNormCount: 0
    };
  }

  function ensureBaselines(net) {
    const b = net.baselines;
    if (!b || typeof b !== 'object' || !Array.isArray(b.hourSectionCounts) || b.hourSectionCounts.length !== 24) {
      net.baselines = makeDefaultBaselines();
      return net.baselines;
    }
    if (!Array.isArray(b.sectionTotals) || b.sectionTotals.length !== OUT_DIM) b.sectionTotals = new Array(OUT_DIM).fill(0);
    for (let h = 0; h < 24; h++) {
      if (!Array.isArray(b.hourSectionCounts[h]) || b.hourSectionCounts[h].length !== OUT_DIM) {
        b.hourSectionCounts[h] = new Array(OUT_DIM).fill(0);
      }
    }
    b.totalCount = Math.max(0, Number(b.totalCount) || 0);
    b.recallSum = Number.isFinite(Number(b.recallSum)) ? Number(b.recallSum) : 0;
    b.recallCount = Math.max(0, Number(b.recallCount) || 0);
    b.latNormSum = Number.isFinite(Number(b.latNormSum)) ? Number(b.latNormSum) : 0;
    b.latNormCount = Math.max(0, Number(b.latNormCount) || 0);
    return b;
  }

  function updateBaselines(net, sample) {
    const b = ensureBaselines(net);
    const hr = ((Math.floor(Number.isFinite(sample.hour) ? sample.hour : new Date(sample.ts || Date.now()).getHours()) % 24) + 24) % 24;
    b.hourSectionCounts[hr][sample.targetIdx] += 1;
    b.sectionTotals[sample.targetIdx] += 1;
    b.totalCount += 1;
    if (sample.recallY != null && Number.isFinite(sample.recallY)) {
      b.recallSum += sample.recallY;
      b.recallCount += 1;
    }
    if (sample.latY != null && Number.isFinite(sample.latY)) {
      b.latNormSum += sample.latY;
      b.latNormCount += 1;
    }
  }

  function baselineSectionProbs(net, hrRaw) {
    const b = ensureBaselines(net);
    const hr = ((Math.floor(Number.isFinite(hrRaw) ? hrRaw : new Date().getHours()) % 24) + 24) % 24;
    const prevHr = (hr + 23) % 24;
    const nextHr = (hr + 1) % 24;
    const scores = new Array(OUT_DIM);
    let sum = 0;
    for (let k = 0; k < OUT_DIM; k++) {
      const hrSmooth = b.hourSectionCounts[hr][k] + 0.35 * (b.hourSectionCounts[prevHr][k] + b.hourSectionCounts[nextHr][k]);
      const globalShare = b.totalCount > 0 ? b.sectionTotals[k] / b.totalCount : 1 / OUT_DIM;
      // Laplace-smoothed empirical probability for "most frequent section at this hour"
      const val = hrSmooth + 0.5 * globalShare + 1e-4;
      scores[k] = val;
      sum += val;
    }
    for (let k = 0; k < OUT_DIM; k++) scores[k] /= (sum || 1);
    return scores;
  }

  function baselineAvgRecall(net) {
    const b = ensureBaselines(net);
    return b.recallCount > 0 ? clamp(b.recallSum / b.recallCount, 0.01, 0.99) : 0.78;
  }

  function baselineAvgLatNorm(net) {
    const b = ensureBaselines(net);
    return b.latNormCount > 0 ? clamp(b.latNormSum / b.latNormCount, 0.02, 0.98) : normLogLatency(8);
  }

  function isValidMat(m, r, c) {
    return Array.isArray(m) && m.length === r && Array.isArray(m[0]) && m[0].length === c;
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
    const wRecall = Array.from({ length: L4_IN_DIM }, () => (rng() * 2 - 1) * 0.12);
    const wLatency = Array.from({ length: L4_IN_DIM }, () => (rng() * 2 - 1) * 0.1);

    const sectionCounts = {};
    const sectionGains = {};
    const sectionLastTs = {};
    SECTIONS.forEach(s => { sectionCounts[s] = 0; sectionGains[s] = 1.0; sectionLastTs[s] = 0; });
    const net = {
      enabled: true,
      ver: 4,
      modelVer: 0,
      updatedAt: 0,
      steps: 0,
      realSampleCount: 0,
      lastTrained: 0,
      lossEma: Math.log(OUT_DIM),
      genLossEma: 0.25,
      recallLossEma: 0.69,
      latencyLossEma: 0.1,
      W1, b1, W2, b2, W3, b3, W4, b4,
      wRecall, bRecall: 0.7,
      wLatency, bLatency: -0.3,
      sectionCounts,
      sectionGains,
      sectionLastTs,
      featBase: new Array(IN_DIM).fill(0.5),
      featFast: new Array(IN_DIM).fill(0.5),
      fastState: {
        sectionBias: new Array(OUT_DIM).fill(0),
        recallOffset: 0,
        latencyOffset: 0,
        pendingCount: 0
      },
      baselines: makeDefaultBaselines(),
      hyper: {
        lr: DEFAULT_LR,
        l2: 0.0004,
        momentum: 0.9,
        beta2: 0.99,
        ewcLambda: 0.35,
        maxGradNorm: 1.0,
        replayRatio: 0.5,
        maxForgettingGap: 0.08,
        genCoupling: 0.65,
        autoTrain: true,
        autoUpgrade: true
      },
      telemetry: {
        lossDelta: 0,
        replayRatio: 0,
        replaySize: 0,
        validationSize: 0,
        forgettingGap: 0,
        gradNorm: 0,
        calibError: 0.18,
        driftScore: 0,
        rollbacks: 0,
        staleDrops: 0,
        upgradesApplied: 0,
        suggestionsQueued: 0,
        lastPromoteTs: 0,
        autoConsolidations: 0,
        autoEpochs: 0,
        lastAutoEpochStep: 0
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
    _heavy = {
      modelVer: 0,
      replayBuffer: [],
      validationSet: [],
      ingestQueue: [],
      anchorWeights: extractWeights(net),
      fisherDiag: makeZeroStats(),
      moments: makeEmptyMoments(),
      upgradeLog: [],
      lastWiringSnap: null
    };
    return net;
  }

  function sectionHot(index, scale) {
    const w = new Array(IN_DIM).fill(0);
    const start = Math.max(0, index) * NEURONS_PER_SEC;
    for (let i = 0; i < NEURONS_PER_SEC; i++) w[start + i] = scale;
    return w;
  }
  function outHot(index, scale) {
    const o = new Array(OUT_DIM).fill(0);
    if (index >= 0 && index < OUT_DIM) o[index] = scale;
    return o;
  }
  const SEED_NODE_SECTIONS = {
    'due-cards': 'study',
    'weak-recall': 'problems',
    reading: 'read',
    deadline: 'plan',
    'journal-depth': 'journal',
    'journal-echo': 'mind',
    'journal-crisis-hold': 'journal',
    'journal-reply-rank': 'journal',
    'job-signal-blend': 'plan'
  };
  function seedGrownNodes() {
    return [
      { name: 'due-cards', section: 'study', w: sectionHot(0, 0.45), bias: 0.35, out: outHot(0, 0.7) },
      { name: 'weak-recall', section: 'problems', w: sectionHot(0, 0.3), bias: 0.15, out: outHot(2, 0.55) },
      { name: 'reading', section: 'read', w: sectionHot(4, 0.4), bias: 0.2, out: outHot(4, 0.65) },
      { name: 'deadline', section: 'plan', w: sectionHot(7, 0.4), bias: 0.25, out: outHot(7, 0.7) },
      { name: 'journal-depth', section: 'journal', w: sectionHot(5, 0.48), bias: 0.28, out: outHot(5, 0.72) },
      { name: 'journal-echo', section: 'mind', w: sectionHot(5, 0.34), bias: 0.18, out: outHot(6, 0.5) },
      { name: 'journal-crisis-hold', section: 'journal', w: sectionHot(5, 0.52), bias: 0.3, out: outHot(5, 0.78) },
      { name: 'journal-reply-rank', section: 'journal', w: sectionHot(5, 0.44), bias: 0.22, out: outHot(5, 0.7) },
      { name: 'job-signal-blend', section: 'plan', w: sectionHot(7, 0.4), bias: 0.2, out: outHot(7, 0.66) }
    ];
  }
  function inferNodeSection(node) {
    if (!node) return '';
    if (SEED_NODE_SECTIONS[node.name]) return SEED_NODE_SECTIONS[node.name];
    if (SECTIONS.includes(node.section)) return node.section;
    if (!Array.isArray(node.out) || !node.out.length) return '';
    let best = -Infinity, idx = 0;
    for (let i = 0; i < Math.min(OUT_DIM, node.out.length); i++) {
      const v = Number(node.out[i]) || 0;
      if (v > best) { best = v; idx = i; }
    }
    return SECTIONS[idx] || '';
  }
  function restoreSpecialistOutputs(net) {
    const seeds = seedGrownNodes();
    seeds.forEach(seed => {
      const node = (net.grownNodes || []).find(n => n && n.name === seed.name);
      if (!node) return;
      node.section = seed.section;
      const idx = SECTIONS.indexOf(seed.section);
      const specialist = Array.isArray(node.out) ? (Number(node.out[idx]) || 0) : 0;
      const leaked = Array.isArray(node.out) && node.out.some((v, i) => i !== idx && (Number(v) || 0) > 0.08);
      if (!Array.isArray(node.out) || node.out.length !== OUT_DIM || specialist < 0.45 || leaked) {
        node.out = seed.out.slice();
      }
    });
  }
  function ensureGrownNodes(net) {
    if (!net) return net;
    if (!Array.isArray(net.grownNodes) || !net.grownNodes.length) {
      net.grownNodes = seedGrownNodes();
      net.telemetry = net.telemetry || {};
      net.telemetry.nodesGrown = net.grownNodes.length;
      net.telemetry.lastGrowReason = 'seeded specialist nodes';
    } else {
      seedGrownNodes().forEach(seed => {
        if (!net.grownNodes.some(n => n && n.name === seed.name)) net.grownNodes.push(seed);
      });
      net.grownNodes.forEach(node => {
        if (!node) return;
        if (!Array.isArray(node.w) || node.w.length !== IN_DIM) {
          const w = new Array(IN_DIM).fill(0);
          (node.w || []).forEach((v, i) => { if (i < IN_DIM) w[i] = +v || 0; });
          node.w = w;
        }
        const sec = inferNodeSection(node);
        if (sec) node.section = sec;
      });
      restoreSpecialistOutputs(net);
    }
    return net;
  }
  function pretrainIfNeeded(net) {
    ensureGrownNodes(net);
    if (!net || net.startupPretrained || (net.steps || 0) > 0 || (net.realSampleCount || 0) > 0) return net;
    const priors = [0.34, 0.16, 0.2, 0.1, 0.12, 0.08, 0.08, 0.1];
    for (let i = 0; i < OUT_DIM; i++) net.b4[i] = Math.log(priors[i] || 0.1);
    net.grownNodes = seedGrownNodes();
    net.startupPretrained = true;
    net.steps = 48;
    net.modelVer = Math.max(1, net.modelVer || 0);
    net.lossEma = 1.05;
    net.telemetry = net.telemetry || {};
    net.telemetry.nodesGrown = net.grownNodes.length;
    net.telemetry.pretrain = 'startup-v1';
    return net;
  }
  function retireUnusedNodes(net, section) {
    if (!net || !Array.isArray(net.grownNodes)) return;
    const now = net.realSampleCount || 0;
    const before = net.grownNodes.length;
    net.grownNodes = net.grownNodes.filter(node => {
      if (!node || !node.section || String(node.name || '').indexOf('grown-') !== 0 && String(node.name || '').indexOf('feedback-') !== 0 && String(node.name || '').indexOf('train-') !== 0 && String(node.name || '').indexOf('study-') !== 0) return true;
      const idle = now - (node.lastUsed || 0);
      return idle < 40;
    });
    if (net.grownNodes.length !== before) {
      net.telemetry = net.telemetry || {};
      net.telemetry.nodesGrown = net.grownNodes.length;
      net.telemetry.lastGrowReason = 'retired unused node';
    }
  }
  function learnGrownNodes(net, section, reward) {
    const nodes = Array.isArray(net && net.grownNodes) ? net.grownNodes : [];
    const idx = SECTIONS.indexOf(section);
    if (idx < 0 || !nodes.length) return;
    nodes.forEach(node => {
      if (!node) return;
      const nodeSec = inferNodeSection(node);
      if (nodeSec === section) node.lastUsed = net.realSampleCount || 0;
    });
    retireUnusedNodes(net, section);
    const lr = 0.05 * clamp(Number(reward) || 0.8, 0.2, 1.4);
    nodes.forEach(node => {
      if (!node || inferNodeSection(node) !== section) return;
      node.out = Array.isArray(node.out) && node.out.length === OUT_DIM ? node.out : new Array(OUT_DIM).fill(0);
      for (let k = 0; k < OUT_DIM; k++) {
        const target = k === idx ? 0.85 : 0.02;
        node.out[k] = clamp((node.out[k] || 0) + lr * (target - (node.out[k] || 0)), -1.2, 1.2);
      }
    });
  }
  function maybeGrowNode(net, section, reason) {
    if (!net) return null;
    ensureGrownNodes(net);
    if (net.grownNodes.length >= GROWN_MAX) return null;
    const idx = SECTIONS.indexOf(section);
    if (idx < 0) return null;
    const covers = net.grownNodes.some(n => n && Array.isArray(n.out) && (n.out[idx] || 0) >= 0.5);
    const journalCount = net.grownNodes.filter(n => n && n.section === 'journal').length;
    const journalRoom = section === 'journal' && journalCount < 16;
    const loss = Number(net.lossEma) || 0;
    const prev = net._growLoss;
    net._growLoss = loss;
    const stalled = prev != null && Math.abs(prev - loss) <= 0.03 && (net.realSampleCount || 0) > 0 && (net.realSampleCount % 6 === 0);
    if (covers && !stalled && reason !== 'feedback' && !journalRoom) return null;
    if (covers && reason === 'feedback' && net.grownNodes.length >= 24 && !journalRoom) return null;
    const node = { name: (reason || 'train') + '-' + section + '-' + net.grownNodes.length, w: sectionHot(idx, 0.36), bias: 0.1, out: outHot(idx, 0.55), bornAt: Date.now(), section };
    net.grownNodes.push(node);
    net.telemetry = net.telemetry || {};
    net.telemetry.nodesGrown = net.grownNodes.length;
    net.telemetry.lastGrowAt = node.bornAt;
    net.telemetry.lastGrowReason = reason || (covers ? 'loss plateau' : 'uncovered section');
    return node;
  }

  function ensureNet() {
    if (typeof S === 'undefined' || !S) return createFreshNet();
    S.brain = S.brain && typeof S.brain === 'object' ? S.brain : {};
    const cur = S.brain.neuralNet;
    const valid = cur &&
      cur.ver === 4 &&
      isValidMat(cur.W1, H1_DIM, IN_DIM) &&
      isValidMat(cur.W2, H2_DIM, H1_DIM) &&
      isValidMat(cur.W3, GM_DIM, H2_DIM) &&
      isValidMat(cur.W4, OUT_DIM, L4_IN_DIM) &&
      Array.isArray(cur.wRecall) && cur.wRecall.length === L4_IN_DIM &&
      Array.isArray(cur.wLatency) && cur.wLatency.length === L4_IN_DIM &&
      Array.isArray(cur.b1) && cur.b1.length === H1_DIM &&
      Array.isArray(cur.b2) && cur.b2.length === H2_DIM &&
      Array.isArray(cur.b3) && cur.b3.length === GM_DIM &&
      Array.isArray(cur.b4) && cur.b4.length === OUT_DIM;

    if (!valid) {
      const fresh = createFreshNet();
      if (cur && isValidMat(cur.W1, 24, 32) && isValidMat(cur.W2, 16, 24) && isValidMat(cur.W3, 6, 16)) {
        const copyMat = (dst, src) => {
          if (!Array.isArray(src)) return dst;
          for (let i = 0; i < Math.min(dst.length, src.length); i++) {
            const row = src[i] || [];
            for (let j = 0; j < Math.min(dst[i].length, row.length); j++) dst[i][j] = row[j];
          }
          return dst;
        };
        fresh.W1 = copyMat(fresh.W1, cur.W1);
        fresh.W2 = copyMat(fresh.W2, cur.W2);
        fresh.W3 = copyMat(fresh.W3, cur.W3);
        if (Array.isArray(cur.b1)) fresh.b1 = fresh.b1.map((v, i) => Number.isFinite(+cur.b1[i]) ? +cur.b1[i] : v);
        if (Array.isArray(cur.b2)) fresh.b2 = fresh.b2.map((v, i) => Number.isFinite(+cur.b2[i]) ? +cur.b2[i] : v);
        if (Array.isArray(cur.b3)) fresh.b3 = cur.b3.slice(0, GM_DIM);
        if (Array.isArray(cur.b4)) fresh.b4 = cur.b4.slice(0, OUT_DIM);
        fresh.steps = Math.max(0, Number(cur.steps) || 0);
        fresh.realSampleCount = Math.max(0, Number(cur.realSampleCount) || 0);
        fresh.startupPretrained = !!cur.startupPretrained;
        fresh.modelVer = Math.max(0, Number(cur.modelVer) || 0);
        fresh.lossEma = Number.isFinite(+cur.lossEma) ? +cur.lossEma : fresh.lossEma;
        if (Array.isArray(cur.grownNodes)) {
          fresh.grownNodes = cur.grownNodes.map(node => {
            const w = new Array(IN_DIM).fill(0);
            const old = Array.isArray(node && node.w) ? node.w : [];
            for (let s = 0; s < SECTIONS.length; s++) for (let n = 0; n < 4; n++) w[s * NEURONS_PER_SEC + n] = +old[s * 4 + n] || 0;
            return Object.assign({}, node, { w });
          });
        }
        S.brain.neuralNet = fresh;
        ensureHeavyStructures(fresh);
        restoreCausalContext(fresh);
        return pretrainIfNeeded(ensureGrownNodes(fresh));
      }
      if (cur && typeof cur === 'object') {
        fresh.enabled = cur.enabled !== false;
        fresh.modelVer = Math.max(0, Number(cur.modelVer) || 0);
        if (cur.persona && typeof cur.persona === 'object') fresh.persona = Object.assign(fresh.persona, cur.persona);
        if (cur.circadianAcc && typeof cur.circadianAcc === 'object') fresh.circadianAcc = Object.assign(fresh.circadianAcc, cur.circadianAcc);
        if (cur.sectionCounts && typeof cur.sectionCounts === 'object') {
          SECTIONS.forEach(s => { fresh.sectionCounts[s] = Math.max(0, Number(cur.sectionCounts[s]) || 0); });
        }
        if (cur.sectionGains && typeof cur.sectionGains === 'object') {
          SECTIONS.forEach(s => {
            const g = Number(cur.sectionGains[s]);
            if (Number.isFinite(g)) fresh.sectionGains[s] = clamp(g, 0.2, 2.5);
          });
        }
        // Carry over matching trunk weights when upgrading ver 2 -> ver 3
        if (isValidMat(cur.W1, H1_DIM, IN_DIM) && isValidMat(cur.W2, H2_DIM, H1_DIM) && isValidMat(cur.W3, GM_DIM, H2_DIM) && isValidMat(cur.W4, OUT_DIM, L4_IN_DIM)) {
          fresh.W1 = cloneMat(cur.W1); fresh.b1 = cur.b1.slice();
          fresh.W2 = cloneMat(cur.W2); fresh.b2 = cur.b2.slice();
          fresh.W3 = cloneMat(cur.W3); fresh.b3 = cur.b3.slice();
          fresh.W4 = cloneMat(cur.W4); fresh.b4 = cur.b4.slice();
          fresh.steps = Math.max(0, Number(cur.steps) || 0);
          fresh.lossEma = Number.isFinite(+cur.lossEma) ? +cur.lossEma : fresh.lossEma;
        }
      }
      S.brain.neuralNet = fresh;
      ensureHeavyStructures(fresh);
      restoreCausalContext(fresh);
      return pretrainIfNeeded(ensureGrownNodes(fresh));
    }

    cur.enabled = true;
    cur.modelVer = Math.max(0, Number(cur.modelVer) || 0);
    cur.steps = Math.max(0, Number(cur.steps) || 0);
    cur.realSampleCount = Math.max(0, Number(cur.realSampleCount) || 0);
    cur.lossEma = Number.isFinite(+cur.lossEma) ? +cur.lossEma : Math.log(OUT_DIM);
    ensureBaselines(cur);
    cur.genLossEma = Number.isFinite(+cur.genLossEma) ? +cur.genLossEma : 0.25;
    cur.recallLossEma = Number.isFinite(+cur.recallLossEma) ? +cur.recallLossEma : 0.69;
    cur.latencyLossEma = Number.isFinite(+cur.latencyLossEma) ? +cur.latencyLossEma : 0.1;
    cur.sectionCounts = cur.sectionCounts && typeof cur.sectionCounts === 'object' ? cur.sectionCounts : {};
    cur.sectionGains = cur.sectionGains && typeof cur.sectionGains === 'object' ? cur.sectionGains : {};
    cur.sectionLastTs = cur.sectionLastTs && typeof cur.sectionLastTs === 'object' ? cur.sectionLastTs : {};
    SECTIONS.forEach(s => {
      cur.sectionCounts[s] = Math.max(0, Number(cur.sectionCounts[s]) || 0);
      const g = Number(cur.sectionGains[s]);
      cur.sectionGains[s] = Number.isFinite(g) ? clamp(g, 0.2, 2.5) : 1.0;
      cur.sectionLastTs[s] = Math.max(0, Number(cur.sectionLastTs[s]) || 0);
    });
    if (!Array.isArray(cur.featBase) || cur.featBase.length !== IN_DIM) cur.featBase = new Array(IN_DIM).fill(0.5);
    if (!Array.isArray(cur.featFast) || cur.featFast.length !== IN_DIM) cur.featFast = new Array(IN_DIM).fill(0.5);
    cur.fastState = Object.assign({ sectionBias: new Array(OUT_DIM).fill(0), recallOffset: 0, latencyOffset: 0, pendingCount: 0 }, cur.fastState || {});
    if (!Array.isArray(cur.fastState.sectionBias) || cur.fastState.sectionBias.length !== OUT_DIM) {
      cur.fastState.sectionBias = new Array(OUT_DIM).fill(0);
    }
    cur.hyper = Object.assign({
      lr: DEFAULT_LR, l2: 0.0004, momentum: 0.9, beta2: 0.99, ewcLambda: 0.35,
      maxGradNorm: 1.0, replayRatio: 0.5, maxForgettingGap: 0.08,
      genCoupling: 0.65, autoTrain: true, autoUpgrade: true
    }, cur.hyper || {});
    if (Number(cur.hyper.lr) === LEGACY_DEFAULT_LR) cur.hyper.lr = DEFAULT_LR;
    cur.hyper.lr = clamp(Number(cur.hyper.lr) || DEFAULT_LR, 0.002, 0.12);
    cur.hyper.autoTrain = true;
    cur.hyper.autoUpgrade = true;
    cur.hyper.l2 = clamp(Number(cur.hyper.l2) || 0, 0, 0.01);
    cur.hyper.momentum = clamp(Number(cur.hyper.momentum) || 0.9, 0, 0.95);
    cur.hyper.beta2 = clamp(Number(cur.hyper.beta2) || 0.99, 0.5, 0.999);
    cur.hyper.ewcLambda = clamp(Number.isFinite(+cur.hyper.ewcLambda) ? +cur.hyper.ewcLambda : 0.35, 0, 5.0);
    cur.hyper.maxGradNorm = clamp(Number(cur.hyper.maxGradNorm) || 1.0, 0.1, 5.0);
    cur.hyper.replayRatio = clamp(Number.isFinite(+cur.hyper.replayRatio) ? +cur.hyper.replayRatio : 0.5, 0, 0.9);
    cur.hyper.maxForgettingGap = clamp(Number.isFinite(+cur.hyper.maxForgettingGap) ? +cur.hyper.maxForgettingGap : 0.08, 0.01, 0.5);
    cur.hyper.genCoupling = clamp(Number.isFinite(+cur.hyper.genCoupling) ? +cur.hyper.genCoupling : 0.65, 0, 1.0);
    cur.hyper.autoTrain = cur.hyper.autoTrain !== false;
    cur.hyper.autoUpgrade = cur.hyper.autoUpgrade !== false;
    cur.telemetry = Object.assign({
      lossDelta: 0, replayRatio: 0, replaySize: 0, forgettingGap: 0, gradNorm: 0,
      calibError: 0.18, driftScore: 0, rollbacks: 0, staleDrops: 0, upgradesApplied: 0, lastPromoteTs: 0
    }, cur.telemetry || {});
    cur.persona = Object.assign({
      visualVsVerbal: 0, deepVsSprint: 0, activeVsReflective: 0,
      morningVsNight: 0, challengeAppetite: 0, consistencyRhythm: 0.5
    }, cur.persona || {});
    cur.circadianAcc = Object.assign({
      morning: { sum: 0, n: 0 }, afternoon: { sum: 0, n: 0 },
      evening: { sum: 0, n: 0 }, night: { sum: 0, n: 0 }
    }, cur.circadianAcc || {});
    ensureHeavyStructures(cur);
    restoreCausalContext(cur);
    return pretrainIfNeeded(ensureGrownNodes(cur));
  }

  function persistCausalContext(net, x, hour) {
    if (!net || !Array.isArray(x) || x.length !== IN_DIM) return;
    net.lastContextX = x.slice();
    net.lastContextHour = Number.isFinite(hour) ? hour : new Date().getHours();
  }

  function restoreCausalContext(net) {
    if (_prevX && _prevX.length === IN_DIM) return;
    if (net && Array.isArray(net.lastContextX) && net.lastContextX.length === IN_DIM && net.lastContextX.every(Number.isFinite)) {
      _prevX = net.lastContextX.slice();
      _prevHour = Number.isFinite(net.lastContextHour) ? net.lastContextHour : new Date().getHours();
    }
  }

  function persistIngestQueue() {
    _heavy.ingestQueue = _ingestQueue.slice(-REPLAY_MAX);
  }

  function mergeIngestSamples(rows) {
    if (!Array.isArray(rows) || !rows.length) return;
    const seen = new Set();
    _ingestQueue.forEach(s => { if (s && s.id) seen.add(s.id); });
    (_heavy.replayBuffer || []).forEach(s => { if (s && s.id) seen.add(s.id); });
    (_heavy.validationSet || []).forEach(s => { if (s && s.id) seen.add(s.id); });
    rows.forEach(s => {
      if (!s || s.synthetic) return;
      if (s.id && seen.has(s.id)) return;
      _ingestQueue.push(s);
      if (s.id) seen.add(s.id);
    });
    if (_ingestQueue.length > REPLAY_MAX) _ingestQueue.splice(0, _ingestQueue.length - REPLAY_MAX);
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

  function secRecency(net, sec, now) {
    const ts = +(net.sectionLastTs && net.sectionLastTs[sec]) || 0;
    if (!ts) return 0.5;
    const days = Math.max(0, (now - ts) / 864e5);
    return Math.exp(-days / 7);
  }

  function encodeContext(stateOverride, hourOverride) {
    const st = stateOverride || (typeof S !== 'undefined' && S ? S : {});
    const now = Date.now();
    const hr = Number.isFinite(hourOverride) ? hourOverride : new Date().getHours();
    const dToday = typeof today === 'function' ? today() : new Date().toLocaleDateString('en-CA');
    const dStudy = typeof logicalDay === 'function' ? logicalDay() : dToday;
    const net = ensureNet();

    // 1. study (4 standardized neurons with log-clamped latency & stability)
    const cards = Array.isArray(st.cards) ? st.cards : [];
    const dueCards = cards.filter(c => (+c.due || 0) <= now).length;
    const duePressure = cards.length ? clamp(dueCards / Math.max(10, cards.length), 0, 1) : 0;
    const timed = cards.filter(c => +c.avgSec > 0);
    const avgSec = timed.length ? timed.reduce((a, c) => a + clamp(+c.avgSec || 0, 0.4, 180), 0) / timed.length : 6;
    const recallSpeed = clamp(1 - normLogLatency(avgSec), 0, 1);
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

    // 3. problems (4 neurons, incorporating active track hash)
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
    const readConsist = secRecency(net, 'read', now);

    // 6. journal (4 neurons)
    const journals = (st.mind && Array.isArray(st.mind.journal)) ? st.mind.journal : [];
    const journalToday = journals.some(j => j && j.d === dStudy) ? 1 : secRecency(net, 'journal', now) * 0.6;
    const cadence7d = clamp(journals.slice(-7).length / 7, 0, 1);
    const lastJ = journals.length ? journals[journals.length - 1] : null;
    const jDepth = lastJ ? clamp(String(lastJ.txt || '').length / 400, 0, 1) : 0;
    const echoes = (st.mind && Array.isArray(st.mind.echoes)) ? st.mind.echoes.length : 0;
    const echoLink = clamp(echoes / 12, 0, 1);

    // 7. mind (4 neurons, incorporating language categorical flag)
    const focusMin = ((st.mind && st.mind.focus && +st.mind.focus[dStudy]) || 0);
    const focusNorm = clamp(focusMin / 60, 0, 1);
    const words = Array.isArray(st.words) ? st.words : [];
    const wordMastery = words.length ? clamp(words.reduce((a, w) => a + (+w.lvl || 1), 0) / (words.length * 4), 0, 1) : 0.5;
    const sp = (st.mind && st.mind.spellStats) || { ok: 0, tot: 0 };
    const coachAcc = (+sp.tot || 0) > 0 ? clamp((+sp.ok || 0) / (+sp.tot || 1), 0, 1) : 0.5;
    const langFlag = st.uiLang === 'fr' ? 1 : 0;
    const eyeNorm = clamp(((((st.mind && st.mind.eyeBest && +st.mind.eyeBest.sessions) || 0) / 15) * 0.8) + langFlag * 0.2, 0, 1);

    // 8. plan (4 neurons + circadian phase)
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
    const circadianPhase = (Math.sin((2 * Math.PI * (hr % 24)) / 24) + 1) * 0.5;

    const decks = new Set(cards.map(c => c && (c.deck || c.course)).filter(Boolean)).size;
    const recentMiss = cards.length ? clamp(cards.filter(c => (+c.lapses || 0) > 0).length / cards.length, 0, 1) : 0;
    const litSaved = clamp(lib.filter(d => /literature/i.test(String(d && d.program || ''))).length / 8, 0, 1);
    const tags = new Set(journals.map(j => j && j.tag).filter(Boolean)).size;
    const brief = st.briefing || {};
    const dailyJobs = brief.daily && Array.isArray(brief.daily.items) ? brief.daily.items.length : 0;
    const clarify = st.clarify || {};
    const clarifyGap = ['area', 'job', 'pay', 'role', 'goal'].filter(k => !clarify[k]).length / 5;

    const bySection = {
      study: [duePressure, recallSpeed, stabilityIdx, clozeIo, clamp(lapses / Math.max(4, cards.length), 0, 1), clamp(cards.filter(c => c && c.pairReview).length / Math.max(4, cards.length), 0, 1), clamp(decks / 8, 0, 1), recentMiss],
      notes: [docVol, hlDensity, bmInkEngage, pageVel, litSaved, secRecency(net, 'notes', now), clamp(new Set(lib.map(d => d && d.unit).filter(Boolean)).size / 10, 0, 1), bmInkEngage],
      problems: [probAcc, probQuota, ratingTier, trackBreadth, clamp(tracks.filter(t => (+t.rating || 1050) < 1100).length / Math.max(1, tracks.length), 0, 1), clamp(savedConc / 20, 0, 1), probQuota, clamp(pHist.filter(x => x && x.hint).length / Math.max(1, pHist.length), 0, 1)],
      test: [testAcc, testCadence, conceptCov, testSpeed, testAcc, clamp(rs.filter(r => (+r.acc || 0) < 70).length / Math.max(1, rs.length), 0, 1), testSpeed, clamp(dueCards / Math.max(8, cards.length), 0, 1)],
      read: [activeBookProg, trophies, wpmCal, readConsist, clamp(((st.mind && st.mind.readMin && +st.mind.readMin[dToday]) || 0) / 40, 0, 1), clamp(activeBooks.length / 4, 0, 1), wpmCal, trophies],
      journal: [journalToday, cadence7d, jDepth, echoLink, clamp(journals.length / 30, 0, 1), clamp(tags / 8, 0, 1), clamp(((st.mind && st.mind.chat && st.mind.chat.length) || 0) / 12, 0, 1), clamp((((st.mind && st.mind.reminders) || []).filter(r => r && !r.done).length) / 8, 0, 1)],
      mind: [focusNorm, wordMastery, coachAcc, eyeNorm, clamp(((st.mind && +st.mind.best) || 3) / 9, 0, 1), words.length ? clamp(words.filter(w => (+w.due || 0) <= now).length / words.length, 0, 1) : 0, secRecency(net, 'mind', now), coachAcc],
      plan: [goalUrg, courseHealth, budgetDisc, circadianPhase, clamp(dailyJobs / 5, 0, 1), clamp((+(brief.preferences && brief.preferences.currentPay) || 0) / 40, 0, 1), clamp(((st.plan && st.plan.events) || []).length / 8, 0, 1), clarifyGap]
    };
    // Gently blend normalized SFBehavior telemetry into section sensory neurons
    if (typeof window !== 'undefined' && window.SFBehavior && SFBehavior.getFeatureVector) {
      const bv = SFBehavior.getFeatureVector();
      bySection.study[1] = clamp(bySection.study[1] * 0.78 + bv[10] * 0.22, 0, 1); // calibrated vs fragile
      bySection.study[2] = clamp(bySection.study[2] * 0.8 + (1 - bv[3]) * 0.2, 0, 1); // inversion resistance
      bySection.notes[3] = clamp(bySection.notes[3] * 0.75 + bv[11] * 0.25, 0, 1); // revisit ratio
      bySection.test[1] = clamp(bySection.test[1] * 0.7 + bv[8] * 0.3, 0, 1); // error queue pressure
      bySection.problems[3] = clamp(bySection.problems[3] * 0.75 + bv[9] * 0.25, 0, 1); // bridge urgency
      bySection.mind[0] = clamp(bySection.mind[0] * 0.8 + (1 - bv[6]) * 0.2, 0, 1); // freshness (1 - fatigue)
    }

    if (typeof window !== 'undefined' && window.SFGameLink) SFGameLink.blendSections(bySection);

    const flat = [];
    SECTIONS.forEach(sec => {
      const gain = clamp(Number(net.sectionGains[sec]) || 1.0, 0.2, 2.5);
      const vals = bySection[sec] || [0, 0, 0, 0, 0, 0, 0, 0];
      for (let i = 0; i < NEURONS_PER_SEC; i++) {
        flat.push(clamp((vals[i] || 0) * gain, 0, 2.5));
      }
    });
    return { flat, bySection };
  }

  function updateDriftTracker(net, flat) {
    let diffSum = 0;
    for (let i = 0; i < IN_DIM; i++) {
      const v = clamp(Number(flat[i]) || 0, 0, 2.5);
      net.featFast[i] = net.featFast[i] * 0.8 + v * 0.2;
      net.featBase[i] = net.featBase[i] * 0.97 + v * 0.03;
      diffSum += Math.abs(net.featFast[i] - net.featBase[i]);
    }
    net.telemetry.driftScore = clamp(diffSum / IN_DIM, 0, 1);
    return net.telemetry.driftScore;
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

    const h1 = new Array(H1_DIM);
    for (let j = 0; j < H1_DIM; j++) {
      let s = net.b1[j] || 0;
      const row = net.W1[j];
      for (let i = 0; i < IN_DIM; i++) s += (row[i] || 0) * (x[i] || 0);
      h1[j] = Math.tanh(s);
    }

    const z2 = new Array(H2_DIM);
    const h2 = new Array(H2_DIM);
    for (let j = 0; j < H2_DIM; j++) {
      let s = net.b2[j] || 0;
      const row = net.W2[j];
      for (let i = 0; i < H1_DIM; i++) s += (row[i] || 0) * h1[i];
      z2[j] = s;
      h2[j] = leakyRelu(s);
    }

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

    const l4in = gmGated.concat(h2);
    const fastBias = (net.fastState && Array.isArray(net.fastState.sectionBias)) ? net.fastState.sectionBias : new Array(OUT_DIM).fill(0);
    const temp = 1 + 1.5 * clamp((net.telemetry && net.telemetry.calibError) || 0, 0, 0.6) + 0.8 * clamp((net.telemetry && net.telemetry.driftScore) || 0, 0, 0.6);
    const grown = (Array.isArray(net.grownNodes) ? net.grownNodes : []).filter(Boolean);
    // Average the nodes of a section instead of summing them, so a section with more nodes
    // is not predicted more often just because it has more nodes.
    const share = {};
    grown.forEach(node => { const sec = inferNodeSection(node); share[sec] = (share[sec] || 0) + 1; });
    Object.keys(share).forEach(sec => { share[sec] = 1 / share[sec]; });
    const grownAct = grown.map(node => {
      let act = +node.bias || 0;
      const w = node.w || [];
      for (let i = 0; i < IN_DIM; i++) act += (+w[i] || 0) * (x[i] || 0);
      return Math.tanh(act) * share[inferNodeSection(node)];
    });

    // Head A: Next-best-activity (softmax w/ calibration temperature)
    const logits = new Array(OUT_DIM);
    let maxL = -Infinity;
    for (let k = 0; k < OUT_DIM; k++) {
      let s = (net.b4[k] || 0) + (fastBias[k] || 0);
      const row = net.W4[k];
      for (let i = 0; i < L4_IN_DIM; i++) s += (row[i] || 0) * l4in[i];
      for (let n = 0; n < grown.length; n++) s += grownAct[n] * ((grown[n].out && grown[n].out[k]) || 0);
      logits[k] = s / temp;
      if (logits[k] > maxL) maxL = logits[k];
    }
    const probs = new Array(OUT_DIM);
    let sumExp = 0;
    for (let k = 0; k < OUT_DIM; k++) {
      const e = Math.exp(clamp(logits[k] - maxL, -30, 30));
      probs[k] = e;
      sumExp += e;
    }
    for (let k = 0; k < OUT_DIM; k++) probs[k] /= (sumExp || 1);

    // Head B: Recall / success probability
    let rSum = (net.bRecall || 0) + ((net.fastState && net.fastState.recallOffset) || 0);
    const wR = net.wRecall || new Array(L4_IN_DIM).fill(0);
    for (let i = 0; i < L4_IN_DIM; i++) rSum += (wR[i] || 0) * l4in[i];
    const recallProb = sigmoid(rSum);

    // Head C: Expected normalized log-latency
    let lSum = (net.bLatency || 0) + ((net.fastState && net.fastState.latencyOffset) || 0);
    const wL = net.wLatency || new Array(L4_IN_DIM).fill(0);
    for (let i = 0; i < L4_IN_DIM; i++) lSum += (wL[i] || 0) * l4in[i];
    const latNorm = sigmoid(lSum);

    const genProfile = {};
    GEN_CHANNELS.forEach((ch, idx) => { genProfile[ch] = gmGated[idx]; });
    return { x, h1, z2, h2, gmRaw, gmGated, gmGates, l4in, logits, probs, recallProb, latNorm, expectedLatencySec: denormLatencySec(latNorm), temp, genProfile };
  }

  function inferGenTarget(section, gmRaw, meta) {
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

  function sanitizeSample(section, reward, xOverride, meta, opts = {}) {
    if (!opts.allowSynthetic && ((typeof window !== 'undefined' && window._sfSimActive) || (meta && (meta.synthetic || meta.demo || meta.source === 'epoch')))) return null;
    const targetIdx = SECTIONS.indexOf(section);
    if (targetIdx < 0) return null;
    const x = normalizeX(xOverride);
    if (!x.every(Number.isFinite)) return null;
    const safeReward = clamp(Number(reward) || 0.75, 0.1, 1.5);
    const hasRecall = meta && (meta.recallY != null || meta.q != null || typeof meta.ok === 'boolean' || meta.acc != null);
    const recallY = hasRecall
      ? clamp(meta.recallY != null ? +meta.recallY : meta.q != null ? (meta.q >= 2 ? 1 : meta.q === 1 ? 0.55 : 0) : typeof meta.ok === 'boolean' ? (meta.ok ? 1 : 0) : (+meta.acc || 70) / 100, 0, 1)
      : null;
    const hasLat = meta && Number.isFinite(Number(meta.sec)) && Number(meta.sec) > 0;
    const latY = hasLat ? normLogLatency(meta.sec) : null;
    const stratum = `${section}:${String((meta && (meta.course || meta.track || meta.source)) || 'general').slice(0, 24)}`;
    const isHard = !!(meta && (meta.leech || meta.ok === false || (meta.q != null && meta.q === 0)));
    const nowTs = Date.now();
    const hr = Number.isFinite(meta && meta.hour) ? ((Math.floor(meta.hour) % 24) + 24) % 24 : new Date(nowTs).getHours();
    return {
      id: `ns_${++_sampleSeq}_${nowTs}`,
      section,
      targetIdx,
      x: x.slice(),
      hour: hr,
      reward: safeReward,
      recallY,
      latY,
      stratum,
      isHard,
      ts: nowTs,
      synthetic: !!(meta && (meta.synthetic || meta.demo || meta.source === 'epoch')),
      meta: meta || {}
    };
  }

  function pushToBoundedBuffer(buf, maxLen, sample) {
    if (buf.length >= maxLen) {
      const counts = {};
      buf.forEach(item => { counts[item.stratum] = (counts[item.stratum] || 0) + 1; });
      let evictIdx = -1, maxC = -1;
      for (let i = 0; i < buf.length; i++) {
        if (buf[i].isHard) continue;
        const c = counts[buf[i].stratum] || 1;
        if (c > maxC) { maxC = c; evictIdx = i; }
      }
      buf.splice(evictIdx >= 0 ? evictIdx : 0, 1);
    }
    buf.push(sample);
  }

  function pushReplay(sample, heavyTarget) {
    const hv = heavyTarget || _heavy;
    if (!heavyTarget) ensureHeavyStructures(ensureNet());
    // Enforce strict disjointness: validation samples must never enter replay/training buffer
    if (sample.id && hv.validationSet && hv.validationSet.some(v => v && v.id === sample.id)) return;
    pushToBoundedBuffer(hv.replayBuffer, REPLAY_MAX, sample);
  }

  function pushValidation(sample, heavyTarget) {
    const hv = heavyTarget || _heavy;
    if (!heavyTarget) ensureHeavyStructures(ensureNet());
    if (sample.id && hv.replayBuffer && hv.replayBuffer.some(r => r && r.id === sample.id)) return;
    pushToBoundedBuffer(hv.validationSet, VAL_MAX, sample);
  }

  function pickReplaySlice(freshCount, replayRatio, heavyTarget) {
    const hv = heavyTarget || _heavy;
    const buf = hv.replayBuffer || [];
    if (!buf.length) return [];
    const desired = Math.min(buf.length, Math.max(REPLAY_BATCH_MIN, Math.round(freshCount * (replayRatio / Math.max(0.1, 1 - replayRatio)))));
    const replay = [];
    const hard = buf.filter(s => s && s.isHard);
    const rest = buf.filter(s => s && !s.isHard);
    hard.forEach(s => { if (replay.length < Math.max(1, Math.ceil(desired / 2))) replay.push(s); });
    const pool = rest.length ? rest : buf;
    const step = Math.max(1, Math.floor(pool.length / Math.max(1, desired - replay.length)));
    for (let i = 0; i < pool.length && replay.length < desired; i += step) {
      if (!replay.includes(pool[i])) replay.push(pool[i]);
    }
    return replay;
  }

  // Share of the network to mix into the baseline: the mix that scores best on held-out
  // samples, pulled toward the baseline while there are few of them.
  function heldOutBlend(pairs, lossFn) {
    if (!pairs.length) return 0;
    let best = 0, bestLoss = Infinity;
    for (let step = 0; step <= 10; step++) {
      const w = step / 10;
      let loss = 0;
      for (const [nnVal, baseVal, y] of pairs) loss += lossFn(nnVal * w + baseVal * (1 - w), y);
      if (loss < bestLoss - 1e-9) { bestLoss = loss; best = w; }
    }
    return best * pairs.length / (pairs.length + 6);
  }

  function evaluateAgainstBaselines(netOverride, heavyOverride, gmGatesOverride) {
    const net = netOverride || ensureNet();
    const hv = heavyOverride || _heavy;
    const val = (hv && Array.isArray(hv.validationSet)) ? hv.validationSet : [];
    const gmGates = Array.isArray(gmGatesOverride) && gmGatesOverride.length === GM_DIM ? gmGatesOverride : getGenMatrixGates();
    const avgRec = baselineAvgRecall(net);
    const avgLat = baselineAvgLatNorm(net);

    let actN = 0, nnActLoss = 0, baseActLoss = 0, nnActHits = 0, baseActHits = 0;
    let recN = 0, nnRecLoss = 0, baseRecLoss = 0;
    let latN = 0, nnLatLoss = 0, baseLatLoss = 0;
    const actPairs = [], recPairs = [], latPairs = [];
    const huber = err => { const a = Math.abs(err); return a <= HUBER_DELTA ? 0.5 * err * err : HUBER_DELTA * (a - 0.5 * HUBER_DELTA); };
    const bce = (p, y) => -(y * Math.log(Math.max(1e-6, p)) + (1 - y) * Math.log(Math.max(1e-6, 1 - p)));

    for (let i = 0; i < val.length; i++) {
      const s = val[i];
      if (!s) continue;
      const fw = forward(s.x, net, gmGates);
      const bProbs = baselineSectionProbs(net, s.hour);
      nnActLoss += -Math.log(Math.max(1e-6, fw.probs[s.targetIdx] || 1e-6));
      baseActLoss += -Math.log(Math.max(1e-6, bProbs[s.targetIdx] || 1e-6));
      actPairs.push([fw.probs[s.targetIdx], bProbs[s.targetIdx]]);
      let nnBest = 0, bBest = 0;
      for (let k = 1; k < OUT_DIM; k++) {
        if (fw.probs[k] > fw.probs[nnBest]) nnBest = k;
        if (bProbs[k] > bProbs[bBest]) bBest = k;
      }
      if (nnBest === s.targetIdx) nnActHits++;
      if (bBest === s.targetIdx) baseActHits++;
      actN++;

      if (s.recallY != null && Number.isFinite(s.recallY)) {
        nnRecLoss += bce(fw.recallProb, s.recallY);
        baseRecLoss += bce(avgRec, s.recallY);
        recPairs.push([fw.recallProb, avgRec, s.recallY]);
        recN++;
      }
      if (s.latY != null && Number.isFinite(s.latY)) {
        nnLatLoss += huber(fw.latNorm - s.latY);
        baseLatLoss += huber(avgLat - s.latY);
        latPairs.push([fw.latNorm, avgLat, s.latY]);
        latN++;
      }
    }

    const res = {
      activityBlend: heldOutBlend(actPairs, p => -Math.log(Math.max(1e-6, p))),
      recallBlend: heldOutBlend(recPairs, bce),
      latencyBlend: heldOutBlend(latPairs, (p, y) => huber(p - y)),
      valCount: actN,
      recallValCount: recN,
      latencyValCount: latN,
      nnActLoss: actN ? nnActLoss / actN : null,
      baseActLoss: actN ? baseActLoss / actN : null,
      nnActAcc: actN ? nnActHits / actN : null,
      baseActAcc: actN ? baseActHits / actN : null,
      nnRecallLoss: recN ? nnRecLoss / recN : null,
      baseRecallLoss: recN ? baseRecLoss / recN : null,
      nnLatLoss: latN ? nnLatLoss / latN : null,
      baseLatLoss: latN ? baseLatLoss / latN : null,
      nnBeatsActivity: actN >= MIN_VAL_ACTIVITY && (nnActLoss / actN) < (baseActLoss / actN) - 1e-4,
      nnBeatsRecall: recN >= MIN_VAL_HEAD && (nnRecLoss / recN) < (baseRecLoss / recN) - 1e-4,
      nnBeatsLatency: latN >= MIN_VAL_HEAD && (nnLatLoss / latN) < (baseLatLoss / latN) - 1e-4
    };
    return res;
  }

  function evalSlice(weights, netMeta, slice, gmGates) {
    if (!slice || !slice.length) return { loss: 0, acc: 1 };
    const probe = Object.assign({}, netMeta, weights);
    let lossSum = 0, hits = 0;
    for (let i = 0; i < slice.length; i++) {
      const s = slice[i];
      const fw = forward(s.x, probe, gmGates);
      lossSum += -Math.log(Math.max(1e-6, fw.probs[s.targetIdx] || 1e-6));
      let best = 0;
      for (let k = 1; k < OUT_DIM; k++) if (fw.probs[k] > fw.probs[best]) best = k;
      if (best === s.targetIdx) hits++;
    }
    return { loss: lossSum / slice.length, acc: hits / slice.length };
  }

  // One AdamW update over the batch. consolidateLocal gates the result on held-out loss.
  function trainPass(weightsIn, netMeta, anchor, fisher, momentsIn, batch, hyper, gmGates) {
    const N = batch.length;
    const w = extractWeights(weightsIn);
    const f = {
      W1: cloneMat(fisher.W1), W2: cloneMat(fisher.W2),
      W3: cloneMat(fisher.W3), W4: cloneMat(fisher.W4),
      wRecall: fisher.wRecall.slice(), wLatency: fisher.wLatency.slice()
    };
    const m = { t: (momentsIn.t || 0) + 1, m: { W1: cloneMat(momentsIn.m.W1), W2: cloneMat(momentsIn.m.W2), W3: cloneMat(momentsIn.m.W3), W4: cloneMat(momentsIn.m.W4), wRecall: momentsIn.m.wRecall.slice(), wLatency: momentsIn.m.wLatency.slice() }, v: { W1: cloneMat(momentsIn.v.W1), W2: cloneMat(momentsIn.v.W2), W3: cloneMat(momentsIn.v.W3), W4: cloneMat(momentsIn.v.W4), wRecall: momentsIn.v.wRecall.slice(), wLatency: momentsIn.v.wLatency.slice() } };

    // Accumulate gradients across mini-batch
    const gW1 = zerosMat(H1_DIM, IN_DIM), gb1 = new Array(H1_DIM).fill(0);
    const gW2 = zerosMat(H2_DIM, H1_DIM), gb2 = new Array(H2_DIM).fill(0);
    const gW3 = zerosMat(GM_DIM, H2_DIM), gb3 = new Array(GM_DIM).fill(0);
    const gW4 = zerosMat(OUT_DIM, L4_IN_DIM), gb4 = new Array(OUT_DIM).fill(0);
    const gwR = new Array(L4_IN_DIM).fill(0); let gbR = 0;
    const gwL = new Array(L4_IN_DIM).fill(0); let gbL = 0;
    const coupling = clamp(hyper.genCoupling != null ? +hyper.genCoupling : 0.65, 0, 1);

    let recallLossSum = 0, recallN = 0, latLossSum = 0, latN = 0;
    for (let bi = 0; bi < N; bi++) {
      const s = batch[bi];
      const probe = Object.assign({}, netMeta, w);
      const fw = forward(s.x, probe, gmGates);
      const gmTarget = s.gmTarget || inferGenTarget(s.section, fw.gmRaw, s.meta);
      const dLog = fw.probs.map((p, k) => (p - (k === s.targetIdx ? 1 : 0)) * (s.reward || 1));

      const dL4In = new Array(L4_IN_DIM).fill(0);
      for (let k = 0; k < OUT_DIM; k++) {
        for (let i = 0; i < L4_IN_DIM; i++) {
          dL4In[i] += w.W4[k][i] * dLog[k];
          gW4[k][i] += dLog[k] * fw.l4in[i];
        }
        gb4[k] += dLog[k];
      }

      if (s.recallY != null) {
        const dR = (fw.recallProb - s.recallY) * 0.6;
        recallLossSum += -(s.recallY * Math.log(Math.max(1e-6, fw.recallProb)) + (1 - s.recallY) * Math.log(Math.max(1e-6, 1 - fw.recallProb)));
        recallN++;
        for (let i = 0; i < L4_IN_DIM; i++) { gwR[i] += dR * fw.l4in[i]; dL4In[i] += w.wRecall[i] * dR; }
        gbR += dR;
      }

      if (s.latY != null) {
        const err = fw.latNorm - s.latY;
        const absErr = Math.abs(err);
        latLossSum += absErr <= HUBER_DELTA ? 0.5 * err * err : HUBER_DELTA * (absErr - 0.5 * HUBER_DELTA);
        latN++;
        const dHuber = absErr <= HUBER_DELTA ? err : HUBER_DELTA * Math.sign(err);
        const dL = dHuber * fw.latNorm * (1 - fw.latNorm) * 0.8;
        for (let i = 0; i < L4_IN_DIM; i++) { gwL[i] += dL * fw.l4in[i]; dL4In[i] += w.wLatency[i] * dL; }
        gbL += dL;
      }

      const dGm = new Array(GM_DIM);
      for (let gmIdx = 0; gmIdx < GM_DIM; gmIdx++) {
        const gate = 1 + ((gmGates[gmIdx] || 1) - 1) * coupling;
        const dSig = fw.gmRaw[gmIdx] * (1 - fw.gmRaw[gmIdx]);
        const aux = gmTarget ? (fw.gmRaw[gmIdx] - gmTarget[gmIdx]) : 0;
        dGm[gmIdx] = dL4In[gmIdx] * (1 - fw.gmGated[gmIdx] * fw.gmGated[gmIdx]) * gate * dSig + 0.3 * aux * dSig;
      }

      const dH2 = new Array(H2_DIM);
      for (let j = 0; j < H2_DIM; j++) dH2[j] = dL4In[GM_DIM + j];
      for (let gmIdx = 0; gmIdx < GM_DIM; gmIdx++) {
        for (let j = 0; j < H2_DIM; j++) {
          dH2[j] += w.W3[gmIdx][j] * dGm[gmIdx];
          gW3[gmIdx][j] += dGm[gmIdx] * fw.h2[j];
        }
        gb3[gmIdx] += dGm[gmIdx];
      }

      const dH1 = new Array(H1_DIM).fill(0);
      for (let j = 0; j < H2_DIM; j++) {
        const dZ2 = dH2[j] * (fw.z2[j] >= 0 ? 1 : LRELU_A);
        for (let i = 0; i < H1_DIM; i++) {
          dH1[i] += w.W2[j][i] * dZ2;
          gW2[j][i] += dZ2 * fw.h1[i];
        }
        gb2[j] += dZ2;
      }

      for (let j = 0; j < H1_DIM; j++) {
        const dZ1 = dH1[j] * (1 - fw.h1[j] * fw.h1[j]);
        for (let i = 0; i < IN_DIM; i++) gW1[j][i] += dZ1 * fw.x[i];
        gb1[j] += dZ1;
      }
    }

    // Average gradients + add EWC anchor gradient & compute global L2 norm
    const invN = 1 / N;
    const ewcL = Math.max(0, Number(hyper.ewcLambda) || 0);
    let sqSum = 0;
    const addEwcAndSum = (gArr, wArr, aArr, fArr) => {
      for (let i = 0; i < gArr.length; i++) {
        const g = gArr[i] * invN + ewcL * fArr[i] * (wArr[i] - aArr[i]);
        gArr[i] = g;
        sqSum += g * g;
      }
    };
    gW1.forEach((r, j) => addEwcAndSum(r, w.W1[j], anchor.W1[j], f.W1[j]));
    gW2.forEach((r, j) => addEwcAndSum(r, w.W2[j], anchor.W2[j], f.W2[j]));
    gW3.forEach((r, j) => addEwcAndSum(r, w.W3[j], anchor.W3[j], f.W3[j]));
    gW4.forEach((r, j) => addEwcAndSum(r, w.W4[j], anchor.W4[j], f.W4[j]));
    addEwcAndSum(gwR, w.wRecall, anchor.wRecall, f.wRecall);
    addEwcAndSum(gwL, w.wLatency, anchor.wLatency, f.wLatency);

    const gradNorm = Math.sqrt(sqSum);
    const maxNorm = Math.max(0.1, Number(hyper.maxGradNorm) || 1.0);
    const clip = gradNorm > maxNorm ? maxNorm / gradNorm : 1.0;

    // Warmup + cosine/inverse-sqrt decay + drift damping
    const warmup = Math.min(1, m.t / 12);
    const driftDamp = (netMeta.telemetry && netMeta.telemetry.driftScore > 0.35) ? 0.65 : 1.0;
    const lr = clamp((Number(hyper.lr) || DEFAULT_LR) * (0.35 + 0.65 * warmup) / Math.sqrt(1 + 0.018 * (netMeta.modelVer || 0)) * driftDamp, 0.001, 0.12);
    const b1 = clamp(Number(hyper.momentum) || 0.9, 0, 0.95);
    const b2 = clamp(Number(hyper.beta2) || 0.99, 0.5, 0.999);
    const l2 = Math.max(0, Number(hyper.l2) || 0.0004);
    const bc1 = 1 - Math.pow(b1, m.t);
    const bc2 = 1 - Math.pow(b2, m.t);

    const applyAdamW = (wArr, gArr, mArr, vArr, fArr) => {
      for (let i = 0; i < wArr.length; i++) {
        const g = gArr[i] * clip;
        mArr[i] = b1 * mArr[i] + (1 - b1) * g;
        vArr[i] = b2 * vArr[i] + (1 - b2) * g * g;
        const mHat = mArr[i] / (bc1 || 1);
        const vHat = vArr[i] / (bc2 || 1);
        const upd = lr * (mHat / (Math.sqrt(vHat) + 1e-6) + l2 * wArr[i]);
        wArr[i] = clamp(wArr[i] - upd, -4, 4);
        fArr[i] = clamp(fArr[i] * 0.92 + (g * g) * 0.08, 0, 5);
      }
    };

    w.W1.forEach((r, j) => applyAdamW(r, gW1[j], m.m.W1[j], m.v.W1[j], f.W1[j]));
    w.W2.forEach((r, j) => applyAdamW(r, gW2[j], m.m.W2[j], m.v.W2[j], f.W2[j]));
    w.W3.forEach((r, j) => applyAdamW(r, gW3[j], m.m.W3[j], m.v.W3[j], f.W3[j]));
    w.W4.forEach((r, j) => applyAdamW(r, gW4[j], m.m.W4[j], m.v.W4[j], f.W4[j]));
    applyAdamW(w.wRecall, gwR, m.m.wRecall, m.v.wRecall, f.wRecall);
    applyAdamW(w.wLatency, gwL, m.m.wLatency, m.v.wLatency, f.wLatency);
    for (let j = 0; j < H1_DIM; j++) w.b1[j] = clamp(w.b1[j] - lr * gb1[j] * invN * clip, -3, 3);
    for (let j = 0; j < H2_DIM; j++) w.b2[j] = clamp(w.b2[j] - lr * gb2[j] * invN * clip, -3, 3);
    for (let j = 0; j < GM_DIM; j++) w.b3[j] = clamp(w.b3[j] - lr * gb3[j] * invN * clip, -3, 3);
    for (let k = 0; k < OUT_DIM; k++) w.b4[k] = clamp(w.b4[k] - lr * gb4[k] * invN * clip, -3, 3);
    w.bRecall = clamp(w.bRecall - lr * gbR * invN * clip, -3, 3);
    w.bLatency = clamp(w.bLatency - lr * gbL * invN * clip, -3, 3);

    return {
      weights: w,
      fisher: f,
      moments: m,
      gradNorm,
      recallLoss: recallN ? recallLossSum / recallN : null,
      latencyLoss: latN ? latLossSum / latN : null
    };
  }

  function consolidateLocal(weightsIn, netMeta, anchor, fisher, momentsIn, batch, valSlice, hyper, gmGates) {
    if (!batch.length) return { ok: false, promoted: false, reason: 'empty_batch' };
    const start = extractWeights(weightsIn);
    const batchBefore = evalSlice(start, netMeta, batch, gmGates).loss;
    const heldOutBefore = evalSlice(start, netMeta, valSlice, gmGates).loss;
    const pass = trainPass(start, netMeta, anchor, fisher, momentsIn, batch, hyper, gmGates);
    const w = pass.weights;
    const finite = w.W1.flat().every(Number.isFinite) && w.W2.flat().every(Number.isFinite) && w.W3.flat().every(Number.isFinite) && w.W4.flat().every(Number.isFinite) && w.wRecall.every(Number.isFinite) && w.wLatency.every(Number.isFinite);
    const lossAfter = evalSlice(w, netMeta, batch, gmGates).loss;
    const hasHeldOut = !!(valSlice && valSlice.length);
    const heldOutAfter = evalSlice(w, netMeta, valSlice, gmGates).loss;
    const forgettingGap = hasHeldOut ? Math.max(0, heldOutAfter - heldOutBefore) : 0;
    const promoted = finite && forgettingGap <= (Number(hyper.maxForgettingGap) || 0.08);

    return {
      ok: true,
      promoted,
      baseModelVer: netMeta.modelVer || 0,
      nextModelVer: (netMeta.modelVer || 0) + (promoted ? 1 : 0),
      weights: w,
      fisher: pass.fisher,
      moments: pass.moments,
      telemetry: {
        lossAfter,
        lossDelta: lossAfter - batchBefore,
        forgettingGap,
        gradNorm: pass.gradNorm,
        valLossAfter: hasHeldOut ? heldOutAfter : null,
        recallLoss: pass.recallLoss,
        latencyLoss: pass.latencyLoss
      },
      updatedAt: Date.now()
    };
  }

  // The background worker runs this exact trainer, built from the functions above, so the
  // worker and the main thread cannot drift apart.
  function workerTrainerSource() {
    const consts = { IN_DIM, H1_DIM, H2_DIM, GM_DIM, L4_IN_DIM, OUT_DIM, LRELU_A, HUBER_DELTA, DEFAULT_LR, SECTIONS, GEN_CHANNELS, SEED_NODE_SECTIONS };
    const arrows = { clamp, sigmoid, leakyRelu, denormLatencySec };
    const fns = [zerosMat, cloneMat, extractWeights, inferNodeSection, normalizeX, forward, inferGenTarget, evalSlice, trainPass, consolidateLocal];
    return Object.entries(consts).map(([k, v]) => `const ${k} = ${JSON.stringify(v)};`)
      .concat(Object.entries(arrows).map(([k, fn]) => `const ${k} = ${fn};`))
      .concat(fns.map(String))
      .concat('self.sfNeuralConsolidate = m => consolidateLocal(m.net, m.net, m.anchor, m.fisher, m.moments, m.batch, m.valSlice, m.hyper, m.gmGates);')
      .join('\n');
  }

  function applyConsolidationResult(net, res, replayRatioUsed, freshCount, metaHint) {
    if (!res || !res.ok) return false;
    if ((res.baseModelVer || 0) !== (net.modelVer || 0)) {
      net.telemetry.staleDrops = (net.telemetry.staleDrops || 0) + 1;
      return false;
    }
    const hv = (metaHint && metaHint.heavyTarget) || _heavy;
    net.telemetry.gradNorm = res.telemetry.gradNorm;
    net.telemetry.lossDelta = res.telemetry.lossDelta;
    net.telemetry.forgettingGap = res.telemetry.forgettingGap;
    net.telemetry.replayRatio = replayRatioUsed;
    net.telemetry.replaySize = hv.replayBuffer.length;
    net.telemetry.validationSize = hv.validationSet.length;

    if (!res.promoted) {
      net.telemetry.rollbacks = (net.telemetry.rollbacks || 0) + 1;
      if (!(metaHint && metaHint.isDemo) && typeof save === 'function') save();
      return false;
    }

    Object.assign(net, res.weights);
    net.modelVer = res.nextModelVer;
    net.updatedAt = res.updatedAt || Date.now();
    net.steps += freshCount;
    net.lastTrained = net.updatedAt;
    net.lossEma = net.lossEma * 0.85 + (res.telemetry.lossAfter || net.lossEma) * 0.15;
    if (res.telemetry.recallLoss != null) net.recallLossEma = net.recallLossEma * 0.85 + res.telemetry.recallLoss * 0.15;
    if (res.telemetry.latencyLoss != null) net.latencyLossEma = net.latencyLossEma * 0.85 + res.telemetry.latencyLoss * 0.15;
    net.telemetry.lastPromoteTs = net.updatedAt;

    // Fold fast online state gently into core biases (full IEEE-754 precision)
    for (let k = 0; k < OUT_DIM; k++) {
      net.b4[k] = clamp(net.b4[k] + net.fastState.sectionBias[k] * 0.35, -3, 3);
      net.fastState.sectionBias[k] = net.fastState.sectionBias[k] * 0.65;
    }
    net.bRecall = clamp(net.bRecall + net.fastState.recallOffset * 0.35, -3, 3);
    net.fastState.recallOffset = net.fastState.recallOffset * 0.65;
    net.bLatency = clamp(net.bLatency + net.fastState.latencyOffset * 0.35, -3, 3);
    net.fastState.latencyOffset = net.fastState.latencyOffset * 0.65;
    net.fastState.pendingCount = 0;

    hv.modelVer = net.modelVer;
    hv.fisherDiag = res.fisher;
    hv.moments = res.moments;
    const blend = (a, b) => a.map((row, i) => Array.isArray(row) ? row.map((v, j) => v * 0.82 + b[i][j] * 0.18) : (row * 0.82 + b[i] * 0.18));
    hv.anchorWeights = {
      W1: blend(hv.anchorWeights.W1, net.W1), b1: blend(hv.anchorWeights.b1, net.b1),
      W2: blend(hv.anchorWeights.W2, net.W2), b2: blend(hv.anchorWeights.b2, net.b2),
      W3: blend(hv.anchorWeights.W3, net.W3), b3: blend(hv.anchorWeights.b3, net.b3),
      W4: blend(hv.anchorWeights.W4, net.W4), b4: blend(hv.anchorWeights.b4, net.b4),
      wRecall: blend(hv.anchorWeights.wRecall, net.wRecall), bRecall: hv.anchorWeights.bRecall * 0.82 + net.bRecall * 0.18,
      wLatency: blend(hv.anchorWeights.wLatency, net.wLatency), bLatency: hv.anchorWeights.bLatency * 0.82 + net.bLatency * 0.18
    };

    if (!(metaHint && metaHint.isDemo)) {
      if (net.hyper.autoUpgrade && net.modelVer % 3 === 0) {
        // Suggestion-only: queues a proposal when minimum real data threshold is met
        runBoundedSelfUpgrade(metaHint || {});
      }
      if (typeof save === 'function') save();
    }
    return true;
  }

  function consolidateNow(opts = {}) {
    const net = ensureNet();
    if (!net.enabled) return { ok: false, promoted: false, reason: 'disabled' };
    ensureHeavyStructures(net);

    // Strictly real samples only — never seed synthetic data on automatic or manual real consolidation
    const fresh = _ingestQueue.splice(0, _ingestQueue.length).filter(s => s && !s.synthetic);
    persistIngestQueue();
    if (!fresh.length && !_heavy.replayBuffer.length) {
      return { ok: false, promoted: false, reason: 'empty_queue' };
    }
    fresh.forEach(s => pushReplay(s, _heavy));

    const replay = pickReplaySlice(Math.max(1, fresh.length), net.hyper.replayRatio, _heavy);
    const valSlice = _heavy.validationSet.slice();
    const batch = fresh.concat(replay);
    if (!batch.length) return { ok: false, promoted: false, reason: 'empty_batch' };
    const replayRatioUsed = batch.length ? replay.length / batch.length : 0;
    const gmGates = getGenMatrixGates();
    const baseMeta = { grownNodes: net.grownNodes, modelVer: net.modelVer, fastState: net.fastState, telemetry: net.telemetry, hyper: net.hyper };

    if (opts.async && typeof window !== 'undefined' && window.SFWorkload && SFWorkload.runHeavy && !_workerBusy) {
      _workerBusy = true;
      const payload = {
        baseModelVer: net.modelVer,
        net: Object.assign(extractWeights(net), baseMeta),
        anchor: _heavy.anchorWeights,
        fisher: _heavy.fisherDiag,
        moments: _heavy.moments,
        batch,
        valSlice,
        hyper: net.hyper,
        gmGates
      };
      return SFWorkload.runHeavy(
        'neuralConsolidate',
        payload,
        () => consolidateLocal(net, baseMeta, _heavy.anchorWeights, _heavy.fisherDiag, _heavy.moments, batch, valSlice, net.hyper, gmGates)
      ).then(res => {
        _workerBusy = false;
        const promoted = applyConsolidationResult(net, res, replayRatioUsed, fresh.length);
        if (promoted) net.telemetry.autoConsolidations = (net.telemetry.autoConsolidations || 0) + 1;
        return Object.assign({}, res, { promoted });
      }).catch(err => { _workerBusy = false; if (typeof window !== 'undefined' && window.sfLogBgError) window.sfLogBgError('nn-consolidate', err); return { ok: false, promoted: false }; });
    }

    const res = consolidateLocal(net, baseMeta, _heavy.anchorWeights, _heavy.fisherDiag, _heavy.moments, batch, valSlice, net.hyper, gmGates);
    const promoted = applyConsolidationResult(net, res, replayRatioUsed, fresh.length);
    if (promoted) net.telemetry.autoConsolidations = (net.telemetry.autoConsolidations || 0) + 1;
    return Object.assign({}, res, { promoted });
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
    if (section === 'journal') p.activeVsReflective = clamp(p.activeVsReflective - alpha * 0.95, -1, 1);
    if (section === 'mind') {
      const mins = Number(meta && meta.min) || 0;
      if (mins >= 25) p.deepVsSprint = clamp(p.deepVsSprint + alpha * 0.7, -1, 1);
      else if (mins > 0) p.deepVsSprint = clamp(p.deepVsSprint - alpha * 0.4, -1, 1);
    }
    const hr = Number.isFinite(meta && meta.hour) ? meta.hour : new Date().getHours();
    const bkt = hourBucket(hr);
    if (!net.circadianAcc[bkt]) net.circadianAcc[bkt] = { sum: 0, n: 0 };
    net.circadianAcc[bkt].sum = net.circadianAcc[bkt].sum + Math.max(0.1, r);
    net.circadianAcc[bkt].n += 1;
    const shift = (hr >= 5 && hr < 13) ? -alpha * 0.5 : (hr >= 19 || hr < 5) ? alpha * 0.5 : 0;
    p.morningVsNight = clamp(p.morningVsNight + shift, -1, 1);
    p.consistencyRhythm = clamp(p.consistencyRhythm * 0.95 + (r >= 0.5 ? 0.05 : 0.01), 0, 1);
  }

  function applyFastUpdate(net, sample) {
    const fw = forward(sample.x, net);
    net.fastState.sectionBias[sample.targetIdx] = clamp(net.fastState.sectionBias[sample.targetIdx] + 0.008 * (1 - fw.probs[sample.targetIdx]), -0.35, 0.35);
    if (sample.recallY != null) {
      const err = Math.abs(fw.recallProb - sample.recallY);
      net.telemetry.calibError = net.telemetry.calibError * 0.9 + err * 0.1;
      net.fastState.recallOffset = clamp(net.fastState.recallOffset + 0.015 * (sample.recallY - fw.recallProb), -0.2, 0.2);
    }
    if (sample.latY != null) {
      net.fastState.latencyOffset = clamp(net.fastState.latencyOffset + 0.012 * (sample.latY - fw.latNorm), -0.2, 0.2);
    }
    net.fastState.pendingCount = _ingestQueue.length;
    net.sectionCounts[sample.section] = (net.sectionCounts[sample.section] || 0) + 1;
    net.sectionLastTs[sample.section] = sample.ts;
    updateDriftTracker(net, sample.x);
    updatePersona(net, sample.section, sample.reward, sample.meta);
  }

  function isSimulatedTrainSource(meta) {
    const src = String((meta && meta.source) || '');
    return src === 'journal-pretrain' || src === 'journal-pretrain-node';
  }

  function routeRealSample(net, sample, opts = {}) {
    const countReal = opts.countReal !== false;
    if (countReal) net.realSampleCount = (net.realSampleCount || 0) + 1;
    const trainTotal = _heavy.replayBuffer.length + _ingestQueue.length;
    const valForSection = _heavy.validationSet.filter(v => v && v.section === sample.section).length;
    const trainedSection = (net.sectionCounts && net.sectionCounts[sample.section]) || 0;
    // Hold out every 5th real sample after the first 4. Extra section holdout waits until that section already trained.
    const sendToVal = countReal && trainTotal >= 4 && (
      net.realSampleCount % 5 === 0 ||
      (valForSection < 1 && trainedSection >= 1 && trainTotal >= 8 && _heavy.validationSet.length < 12)
    );
    if (sendToVal) {
      pushValidation(sample, _heavy);
      net.sectionCounts[sample.section] = (net.sectionCounts[sample.section] || 0) + 1;
      net.sectionLastTs[sample.section] = sample.ts;
      net.telemetry.validationSize = _heavy.validationSet.length;
      persistIngestQueue();
      if (typeof save === 'function') save();
      return { split: 'validation', sample };
    }
    updateBaselines(net, sample);
    applyFastUpdate(net, sample);
    _ingestQueue.push(sample);
    persistIngestQueue();
    net.fastState.pendingCount = _ingestQueue.length;
    if (typeof save === 'function') save();
    return { split: 'train', sample };
  }

  function ensureDemoSandbox() {
    if (_demoSandbox) return _demoSandbox;
    const prevHeavy = _heavy;
    const net = createFreshNet(909090);
    const hv = {
      modelVer: 0,
      replayBuffer: [],
      validationSet: [],
      anchorWeights: extractWeights(net),
      fisherDiag: makeZeroStats(),
      moments: makeEmptyMoments(),
      upgradeLog: [],
      lastWiringSnap: null
    };
    _heavy = prevHeavy; // restore live heavy immediately
    _demoSandbox = { net, heavy: hv };
    return _demoSandbox;
  }

  function trainStep(targetSection, reward = 1, xOverride, meta, opts = {}) {
    if (opts.demo || opts.allowSynthetic || (meta && (meta.synthetic || meta.demo || meta.source === 'epoch'))) {
      // Isolate synthetic/demo steps strictly inside _demoSandbox (never mutates real S.brain.neuralNet)
      const sb = ensureDemoSandbox();
      const s = sanitizeSample(targetSection, reward, xOverride, meta, { allowSynthetic: true });
      if (!s) return null;
      updateBaselines(sb.net, s);
      applyFastUpdate(sb.net, s);
      pushReplay(s, sb.heavy);
      const gmGates = getGenMatrixGates();
      const res = consolidateLocal(sb.net, sb.net, sb.heavy.anchorWeights, sb.heavy.fisherDiag, sb.heavy.moments, [s].concat(pickReplaySlice(1, 0.5, sb.heavy)), sb.heavy.validationSet, sb.net.hyper, gmGates);
      const promoted = applyConsolidationResult(sb.net, res, 0.5, 1, { isDemo: true, heavyTarget: sb.heavy });
      return { demo: true, loss: res.telemetry.lossAfter, forgettingGap: res.telemetry.forgettingGap, promoted, probs: forward(s.x, sb.net).probs };
    }
    const net = ensureNet();
    if (!net.enabled) return null;
    const sample = sanitizeSample(targetSection, reward, xOverride, meta, { allowSynthetic: false });
    if (!sample) return null;
    const routed = routeRealSample(net, sample, { countReal: !isSimulatedTrainSource(meta) });
    if (routed.split === 'validation') {
      return { split: 'validation', promoted: false, valSize: _heavy.validationSet.length, probs: forward(sample.x, net).probs };
    }
    const res = consolidateNow({ async: false });
    learnGrownNodes(net, sample.section, sample.reward);
    maybeGrowNode(net, sample.section, meta && meta.source === 'card-feedback' ? 'feedback' : 'train');
    return {
      split: 'train',
      loss: res && res.telemetry ? res.telemetry.lossAfter : net.lossEma,
      genLoss: net.genLossEma,
      forgettingGap: res && res.telemetry ? res.telemetry.forgettingGap : 0,
      promoted: !!(res && res.promoted),
      probs: forward(sample.x, net).probs
    };
  }

  function trainEpoch(cycles = 25) {
    // Demo/benchmark training is ALWAYS isolated in _demoSandbox away from the real user model
    const sb = ensureDemoSandbox();
    const n = Math.max(1, Math.min(200, Math.round(+cycles || 25)));
    const enc = encodeContext();
    const gmGates = getGenMatrixGates();
    let promotedCount = 0;
    const q = [];
    const link = typeof window !== 'undefined' ? window.SFGameLink : null;
    const rng = seededRand(sb.net.steps + 1);
    for (let i = 0; i < n; i++) {
      const sec = SECTIONS[(sb.net.steps + i) % SECTIONS.length];
      const rBoost = 0.65 + (enc.bySection[sec] ? enc.bySection[sec][0] * 0.4 : 0);
      // With play data from the game, simulated answers follow the person's own timing and late-session drop
      const sec0 = 6 + (i % 7);
      const humanSec = link ? link.simulatedSec(rng, sec0) : null;
      const miss = (sec === 'study' ? 0.15 : 0.25) * (link ? link.simulatedMissScale(i / n) : 1);
      const s = sanitizeSample(sec, clamp(rBoost, 0.4, 1.2), enc.flat, { source: 'epoch', demo: true, recallY: 1 - miss, sec: humanSec == null ? sec0 : humanSec }, { allowSynthetic: true });
      if (!s) continue;
      if (i >= 4 && i % 5 === 0) {
        pushValidation(s, sb.heavy);
        continue;
      }
      updateBaselines(sb.net, s);
      applyFastUpdate(sb.net, s);
      pushReplay(s, sb.heavy);
      q.push(s);
      if (q.length >= 5 || i === n - 1) {
        const batch = q.splice(0, q.length).concat(pickReplaySlice(4, 0.5, sb.heavy));
        const res = consolidateLocal(sb.net, sb.net, sb.heavy.anchorWeights, sb.heavy.fisherDiag, sb.heavy.moments, batch, sb.heavy.validationSet, sb.net.hyper, gmGates);
        if (applyConsolidationResult(sb.net, res, 0.5, batch.length, { isDemo: true, heavyTarget: sb.heavy })) promotedCount++;
      }
    }
    return { demo: true, isolated: true, steps: n, promoted: promotedCount, totalSteps: sb.net.steps, modelVer: sb.net.modelVer, lossEma: sb.net.lossEma, forgettingGap: sb.net.telemetry.forgettingGap, valSize: sb.heavy.validationSet.length };
  }

  // ---- Bounded CSP-Safe Self-Upgrade of App Function & Wiring ----
  function snapshotWiring() {
    const P = (typeof S !== 'undefined' && S && S.brain && S.brain.policy) || {};
    const gm = (typeof window !== 'undefined' && window.SFNoteEngine && SFNoteEngine.ensureMatrix) ? SFNoteEngine.ensureMatrix() : null;
    return {
      spacingMod: +P.spacingMod || 1.0,
      defaultFocusMin: +P.defaultFocusMin || 25,
      dailyProblemGoal: +P.dailyProblemGoal || 3,
      eyeSpeed: +P.eyeSpeed || 1.0,
      eyeSize: +P.eyeSize || 20,
      clozeRatio: gm ? +gm.clozeRatio || 0.25 : 0.25,
      angleWeights: gm ? Object.assign({}, gm.angleWeights) : null,
      busCoalesceScale: (typeof window !== 'undefined' && window.SFWorkload && SFWorkload.stats) ? (+(SFWorkload.stats().busCoalesceScale || 1.0)) : 1.0
    };
  }

  function runBoundedSelfUpgrade() {
    if (typeof S === 'undefined' || !S) return { ok: false, suggested: false, changes: [], reason: 'no_state' };
    S.brain = S.brain || {};
    S.brain.policy = S.brain.policy || {};
    S.brain.proposals = Array.isArray(S.brain.proposals) ? S.brain.proposals : [];
    const P = S.brain.policy;
    const net = ensureNet();
    const realSteps = net.realSampleCount || 0;
    const realOutcomes = (net.baselines && net.baselines.recallCount) || 0;
    if (realSteps < MIN_REAL_DATA_STEPS) {
      return { ok: true, suggested: false, changes: [], reason: 'insufficient_data', realSteps, required: MIN_REAL_DATA_STEPS };
    }
    const pred = predict();
    const changes = [];
    const policyPatch = {};
    let matrixPatch = null;
    const nudge = (cur, target, step, bounds) => clamp(cur + clamp(target - cur, -step, step), bounds[0], bounds[1]);

    // Outcome-dependent tweaks require minimum real recall outcomes
    if (realOutcomes >= MIN_REAL_OUTCOMES) {
      const targetSpace = pred.expectedRecall < 0.72 ? 0.85 : (pred.expectedRecall > 0.88 && pred.expectedLatencySec < 7) ? 1.18 : 1.0;
      const nextSpace = Math.round(nudge(+P.spacingMod || 1.0, targetSpace, 0.03, WIRING_LIMITS.spacingMod) * 100) / 100;
      if (Math.abs(nextSpace - (+P.spacingMod || 1.0)) >= 0.01) { policyPatch.spacingMod = nextSpace; changes.push(`spacing ${nextSpace}x`); }

      const targetProb = Math.round(4 + (net.persona.challengeAppetite || 0) * 3);
      const nextProb = Math.round(nudge(+P.dailyProblemGoal || 3, targetProb, 1, WIRING_LIMITS.dailyProblemGoal));
      if (nextProb !== (+P.dailyProblemGoal || 3)) { policyPatch.dailyProblemGoal = nextProb; changes.push(`problems ${nextProb}/d`); }
    }

    const targetFocus = Math.round(25 + (net.persona.deepVsSprint || 0) * 16);
    const nextFocus = Math.round(nudge(+P.defaultFocusMin || 25, targetFocus, 2, WIRING_LIMITS.defaultFocusMin));
    if (nextFocus !== (+P.defaultFocusMin || 25)) { policyPatch.defaultFocusMin = nextFocus; changes.push(`focus ${nextFocus}m`); }

    const targetEye = 1.0 + (net.persona.visualVsVerbal || 0) * 0.25;
    const nextEye = Math.round(nudge(+P.eyeSpeed || 1.0, targetEye, 0.05, WIRING_LIMITS.eyeSpeed) * 100) / 100;
    if (Math.abs(nextEye - (+P.eyeSpeed || 1.0)) >= 0.01) { policyPatch.eyeSpeed = nextEye; changes.push(`eye ${nextEye}x`); }
    const targetSize = Math.round(20 - (net.persona.visualVsVerbal || 0) * 6);
    const nextSize = Math.round(nudge(+P.eyeSize || 20, targetSize, 2, WIRING_LIMITS.eyeSize));
    if (nextSize !== (+P.eyeSize || 20)) { policyPatch.eyeSize = nextSize; changes.push(`ball ${nextSize}px`); }

    if (typeof window !== 'undefined' && window.SFNoteEngine && SFNoteEngine.ensureMatrix) {
      const gm = SFNoteEngine.ensureMatrix();
      const nextAw = {};
      let gmChanged = false;
      GEN_CHANNELS.forEach(ch => {
        const mult = (pred.genBottleneck[ch] && pred.genBottleneck[ch].multiplier) || 1.0;
        const curW = +gm.angleWeights[ch] || 1.0;
        const nw = Math.round(nudge(curW, curW * mult, 0.04, WIRING_LIMITS.angleWeight) * 100) / 100;
        nextAw[ch] = nw;
        if (Math.abs(nw - curW) >= 0.01) gmChanged = true;
      });
      const nextCloze = Math.round(nudge(+gm.clozeRatio || 0.25, 0.28 + (net.persona.visualVsVerbal || 0) * 0.14, 0.03, WIRING_LIMITS.clozeRatio) * 100) / 100;
      if (gmChanged || Math.abs(nextCloze - (+gm.clozeRatio || 0.25)) >= 0.01) {
        matrixPatch = { angleWeights: nextAw, clozeRatio: nextCloze };
        changes.push(`cloze ${Math.round(nextCloze * 100)}%`);
      }
    }

    if (!changes.length) return { ok: true, suggested: false, changes: [], reason: 'no_change', limits: WIRING_LIMITS };

    // Queue a user-accepted suggestion in S.brain.proposals — NEVER mutate settings silently
    const key = changes.join('|');
    const exists = S.brain.proposals.some(p => p && p.source === 'neural-suggestion' && p.sig === key);
    if (!exists) {
      S.brain.proposals.push({
        id: 'nns_' + Math.random().toString(36).slice(2, 10),
        kind: 'policy',
        source: 'neural-suggestion',
        sig: key,
        title: 'Suggested Setting Adjustment',
        rationale: `Based on ${realSteps} real events (${realOutcomes} outcomes): ${changes.join(', ')}.`,
        patch: policyPatch,
        matrixPatch
      });
      net.telemetry.suggestionsQueued = (net.telemetry.suggestionsQueued || 0) + 1;
      if (typeof window !== 'undefined' && window.SFNoteEngine && SFNoteEngine.generatePair) {
        const card = (S.cards || []).find(c => c && c.front && c.back);
        const sentence = card ? `${card.front} ${card.back}` : '';
        if (sentence && (!S.brain.matrixPair || S.brain.matrixPair.choice)) {
          const pair = SFNoteEngine.generatePair(sentence, { existingCards: S.cards || [] });
          S.brain.matrixPair = { at: Date.now(), sentence, a: pair.a, b: pair.b, choice: '', fromSuggestion: true };
        }
      }
      if (typeof save === 'function') save();
    }
    return { ok: true, suggested: true, changes, limits: WIRING_LIMITS };
  }

  function acceptSuggestion(proposalId) {
    if (typeof S === 'undefined' || !S || !S.brain || !Array.isArray(S.brain.proposals)) return false;
    const idx = S.brain.proposals.findIndex(p => p && p.id === proposalId);
    if (idx < 0) return false;
    const prop = S.brain.proposals.splice(idx, 1)[0];
    const snap = snapshotWiring();
    S.brain.policy = S.brain.policy || {};
    if (prop.patch && typeof prop.patch === 'object') {
      if (prop.patch.spacingMod != null) S.brain.policy.spacingMod = clamp(+prop.patch.spacingMod, WIRING_LIMITS.spacingMod[0], WIRING_LIMITS.spacingMod[1]);
      if (prop.patch.defaultFocusMin != null) S.brain.policy.defaultFocusMin = Math.round(clamp(+prop.patch.defaultFocusMin, WIRING_LIMITS.defaultFocusMin[0], WIRING_LIMITS.defaultFocusMin[1]));
      if (prop.patch.dailyProblemGoal != null) S.brain.policy.dailyProblemGoal = Math.round(clamp(+prop.patch.dailyProblemGoal, WIRING_LIMITS.dailyProblemGoal[0], WIRING_LIMITS.dailyProblemGoal[1]));
      if (prop.patch.eyeSpeed != null) {
        S.brain.policy.eyeSpeed = clamp(+prop.patch.eyeSpeed, WIRING_LIMITS.eyeSpeed[0], WIRING_LIMITS.eyeSpeed[1]);
        if (typeof eyeSpeed !== 'undefined') eyeSpeed = S.brain.policy.eyeSpeed;
      }
      if (prop.patch.eyeSize != null) {
        S.brain.policy.eyeSize = Math.round(clamp(+prop.patch.eyeSize, WIRING_LIMITS.eyeSize[0], WIRING_LIMITS.eyeSize[1]));
        if (typeof eyeSize !== 'undefined') eyeSize = S.brain.policy.eyeSize;
      }
    }
    if (prop.matrixPatch && typeof window !== 'undefined' && window.SFNoteEngine && SFNoteEngine.updateMatrixConfig) {
      SFNoteEngine.updateMatrixConfig(prop.matrixPatch);
    }
    _heavy.lastWiringSnap = snap;
    const net = ensureNet();
    _heavy.upgradeLog.unshift({ ver: net.modelVer, ts: Date.now(), changes: [prop.sig || prop.title] });
    if (_heavy.upgradeLog.length > UPGRADE_LOG_MAX) _heavy.upgradeLog = _heavy.upgradeLog.slice(0, UPGRADE_LOG_MAX);
    net.telemetry.upgradesApplied = (net.telemetry.upgradesApplied || 0) + 1;
    S.brain.appliedEvo = Array.isArray(S.brain.appliedEvo) ? S.brain.appliedEvo : [];
    S.brain.appliedEvo.push({ id: prop.id, title: prop.title || 'Setting Adjustment', kind: 'policy', appliedAt: new Date().toLocaleDateString('en-CA') });
    if (typeof save === 'function') save();
    return true;
  }

  function rollbackUpgrade() {
    const snap = _heavy.lastWiringSnap;
    if (!snap || typeof S === 'undefined' || !S) return false;
    S.brain = S.brain || {};
    S.brain.policy = Object.assign(S.brain.policy || {}, {
      spacingMod: snap.spacingMod,
      defaultFocusMin: snap.defaultFocusMin,
      dailyProblemGoal: snap.dailyProblemGoal,
      eyeSpeed: snap.eyeSpeed,
      eyeSize: snap.eyeSize != null ? snap.eyeSize : (S.brain.policy.eyeSize || 20)
    });
    if (snap.angleWeights && typeof window !== 'undefined' && window.SFNoteEngine && SFNoteEngine.updateMatrixConfig) {
      SFNoteEngine.updateMatrixConfig({ angleWeights: snap.angleWeights, clozeRatio: snap.clozeRatio });
    }
    if (typeof window !== 'undefined' && window.SFWorkload && SFWorkload.tuneRuntime) {
      SFWorkload.tuneRuntime({ busCoalesceScale: snap.busCoalesceScale || 1.0 });
    }
    _heavy.lastWiringSnap = null;
    if (typeof save === 'function') save();
    return true;
  }

  function getRuntimeStatus() {
    const net = ensureNet();
    const locked = typeof S !== 'undefined' && S && S.sec && (S.sec.lockdown || S.sec.fullFreeze);
    return {
      active: !locked,
      label: locked ? 'Paused (Lockdown)' : 'Active',
      autoConsolidations: (net.telemetry && net.telemetry.autoConsolidations) || 0,
      autoEpochs: 0
    };
  }

  function consumeExternalInference(payload = {}) {
    if (!payload || typeof payload !== 'object') return { ok: false, applied: false, reason: 'invalid' };
    if (typeof S !== 'undefined' && S && S.sec && (S.sec.lockdown || S.sec.fullFreeze)) {
      return { ok: false, applied: false, reason: 'lockdown' };
    }
    const net = ensureNet();
    const applied = [];
    if (Number.isFinite(Number(payload.recallProb))) {
      const target = clamp(Number(payload.recallProb), 0.05, 0.98);
      const pred = predict().expectedRecall;
      const err = Math.abs(target - pred);
      if (err <= 0.45) {
        net.fastState.recallOffset = clamp(net.fastState.recallOffset + (target - pred) * 0.25, -0.2, 0.2);
        applied.push('recallOffset');
      }
    }
    if (Array.isArray(payload.sectionProbs) && payload.sectionProbs.length === OUT_DIM) {
      const valid = payload.sectionProbs.every(v => Number.isFinite(Number(v)) && Number(v) >= 0);
      if (valid) {
        for (let i = 0; i < OUT_DIM; i++) {
          const d = clamp((Number(payload.sectionProbs[i]) - 1 / OUT_DIM) * 0.15, -0.1, 0.1);
          net.fastState.sectionBias[i] = clamp(net.fastState.sectionBias[i] + d, -0.35, 0.35);
        }
        applied.push('sectionBias');
      }
    }
    if (applied.length && typeof save === 'function') save();
    return { ok: true, applied: applied.length > 0, fields: applied, modelTag: String(payload.modelTag || 'external').slice(0, 32) };
  }

  // Finishing something pulls harder than touching it. These labels never carry a recall value:
  // the recall head predicts cards and tests, not goals.
  function goalFinished(id) {
    const goals = (typeof S !== 'undefined' && S && S.plan && S.plan.goals) || [];
    return id != null && goals.some(g => g && g.id === id && Number(g.prog) >= 100);
  }

  function visitSection(sec, sub) {
    if (sec === 'study') return { notes: 'notes', library: 'notes', problems: 'problems', qm: 'problems' }[sub] || 'study';
    if (sec === 'finance') return 'plan';
    return ['plan', 'read', 'journal', 'mind'].includes(sec) ? sec : null;
  }

  // Time spent somewhere is a weak sample, so sections that rarely emit events still count.
  // Only the section is recorded, never what was typed or opened. A visit that already taught
  // the network through a real event is skipped, so nothing is counted twice.
  function beginVisit(sec, sub) {
    const section = visitSection(sec, sub);
    _visit = section ? { sec, sub, section, start: Date.now(), inputs: 0, learned: false } : null;
  }

  function endVisit() {
    const v = _visit;
    _visit = null;
    if (!v || v.learned || !v.inputs || Date.now() - v.start < VISIT_MIN_MS) return;
    observe('section:visited', { section: v.section });
  }

  function mapEventToTarget(event, payload) {
    const ev = String(event || '');
    const p = payload && typeof payload === 'object' ? payload : {};
    if (ev === 'genmatrix:updated') return { section: 'study', reward: p.rating === 'good' ? 1.15 : p.rating === 'bad' ? 0.35 : 0.8, meta: p };
    if (ev === 'decision:outcome') {
      const outcome = p.actualOutcome == null ? NaN : Number(p.actualOutcome);
      const reward = p.success === false ? 0.25 : Number.isFinite(outcome) ? clamp(outcome, 0.25, 1.35) : 0.7;
      return { section: SECTIONS.includes(p.section) ? p.section : 'plan', reward, meta: p };
    }
    if (ev === 'section:visited') return { section: p.section, reward: 0.5, meta: { source: 'visit' } };
    if (ev === 'card:reviewed') {
      const q = Number(p.q);
      const reward = q >= 3 ? 1.08 : q >= 2 ? 1.0 : q === 1 ? 0.62 : 0.38;
      return { section: 'study', reward, meta: p };
    }
    if (ev === 'card:diagnostic') {
      const missed = (Array.isArray(p.inversions) && p.inversions.length) || (Array.isArray(p.missedNums) && p.missedNums.length) || Number(p.missingCount) > 0;
      return { section: 'study', reward: missed ? 0.42 : 0.78, meta: Object.assign({ source: 'diagnostic', recallY: missed ? 0.22 : 0.72 }, p) };
    }
    if (ev === 'cards:changed') return { section: 'study', reward: 0.75, meta: p };
    if (ev === 'notes:imported' || ev === 'ink:stroke') return { section: 'notes', reward: 0.9, meta: Object.assign({ source: ev === 'ink:stroke' ? 'ink' : 'note' }, p) };
    if (ev === 'problem:solved') return { section: 'problems', reward: p.ok === false ? 0.5 : 1.05, meta: p };
    if (ev === 'test:completed') return { section: 'test', reward: Math.max(0.4, (Number(p.acc) || 70) / 100), meta: p };
    if (ev === 'test:item-missed') return { section: 'test', reward: 0.4, meta: Object.assign({ ok: false, recallY: 0.15, source: 'test-miss' }, p) };
    if (ev === 'test:item-hit') return { section: 'test', reward: 0.95, meta: Object.assign({ ok: true, recallY: 0.9, source: 'test-hit' }, p) };
    if (ev === 'book:updated' || ev === 'reader:page' || ev === 'reader:dwell') {
      const meta = Object.assign({}, p);
      delete meta.sec;
      return { section: 'read', reward: ev === 'reader:dwell' ? 0.82 : 0.85, meta };
    }
    if (ev === 'journal:saved' || ev === 'echo:kept' || ev === 'reminder:pinned') {
      return { section: 'journal', reward: ev === 'echo:kept' ? 0.88 : ev === 'reminder:pinned' ? 0.8 : 0.95, meta: Object.assign({ source: ev }, p) };
    }
    if (ev === 'eye:completed') {
      const acc = (p.acc == null || p.acc === '') ? NaN : Number(p.acc);
      const scored = Number.isFinite(acc);
      const meta = Object.assign({ source: 'eye' }, p);
      delete meta.sec;
      if (scored) meta.recallY = clamp(acc / 100, 0, 1);
      else delete meta.acc;
      return { section: 'mind', reward: scored ? clamp(0.4 + acc / 160, 0.4, 1.1) : 0.9, meta };
    }
    if (ev === 'focus:completed') return { section: 'mind', reward: 1.1, meta: Object.assign({ source: 'focus' }, p) };
    if (ev === 'goal:updated' && goalFinished(p.id)) return { section: 'plan', reward: 1.2, meta: { source: 'goal-done' } };
    if (ev === 'coach:graded' || ev === 'words:changed') return { section: 'mind', reward: 0.9, meta: p };
    if (ev === 'goal:updated' || ev === 'event:added' || ev === 'finance:updated' || ev === 'screentime:logged' || ev === 'grade:updated') return { section: 'plan', reward: 0.8, meta: p };
    if (ev === 'lab:added') return { section: 'study', reward: 0.85, meta: p };
    if (ev === 'lab:completed') {
      const acc = Number(p.total) > 0 ? (Number(p.matched) || 0) / Number(p.total) : 0.7;
      return { section: 'study', reward: clamp(0.45 + acc * 0.6, 0.4, 1.1), meta: Object.assign({ acc: acc * 100, recallY: acc, source: 'lab' }, p) };
    }
    return null;
  }

  function scheduleQueueFlush() {
    if (_flushTimer) return;
    const isMob = typeof window !== 'undefined' && window.SFWorkload && SFWorkload.profile().isMobile;
    const delay = isMob ? 4000 : 2200;
    _flushTimer = setTimeout(() => {
      _flushTimer = 0;
      if (typeof window !== 'undefined' && window.SFWorkload && SFWorkload.scheduleHeavyIdle) {
        SFWorkload.scheduleHeavyIdle('nn:consolidate', () => { consolidateNow({ async: true }); });
      } else {
        consolidateNow({ async: true });
      }
    }, delay);
  }

  function primePrevState(stateOverride, hourOverride) {
    const enc = encodeContext(stateOverride, hourOverride);
    if (typeof window !== 'undefined' && window._sfSimActive) return enc.flat.slice();
    _prevX = enc.flat.slice();
    _prevHour = Number.isFinite(hourOverride) ? hourOverride : new Date().getHours();
    persistCausalContext(ensureNet(), _prevX, _prevHour);
    return _prevX.slice();
  }

  function flushTrainQueue(force) {
    if (!_ingestQueue.length) return;
    const run = () => { consolidateNow({ async: true }); };
    if (force || _ingestQueue.length >= 3) {
      clearTimeout(_flushTimer); _flushTimer = 0;
      if (typeof window !== 'undefined' && window.SFWorkload && SFWorkload.scheduleHeavyIdle) {
        SFWorkload.scheduleHeavyIdle('nn:consolidate', run);
      } else {
        consolidateNow({ async: false });
      }
    } else {
      scheduleQueueFlush();
    }
  }

  function observe(event, payload) {
    if (typeof S !== 'undefined' && S && S.sec && (S.sec.lockdown || S.sec.fullFreeze)) return;
    if (typeof window !== 'undefined' && window._sfSimActive) return;
    const net = ensureNet();
    if (!net.enabled || net.hyper.autoTrain === false) return;
    restoreCausalContext(net);

    const postEnc = encodeContext();
    const nowHr = (payload && Number.isFinite(payload.hour)) ? payload.hour : new Date().getHours();
    // Causal transition: require an earlier state _prevX before pairing with the action that just occurred
    if (!_prevX || _prevX.length !== IN_DIM) {
      _prevX = postEnc.flat.slice();
      _prevHour = nowHr;
      persistCausalContext(net, _prevX, _prevHour);
      if (typeof save === 'function') save();
      return;
    }
    const xEarlier = _prevX.slice();
    const hrEarlier = Number.isFinite(_prevHour) ? _prevHour : nowHr;
    _prevX = postEnc.flat.slice();
    _prevHour = nowHr;
    persistCausalContext(net, _prevX, _prevHour);

    const mapped = mapEventToTarget(event, payload);
    if (!mapped) {
      if (typeof save === 'function') save();
      return;
    }
    const metaWithHour = Object.assign({ hour: hrEarlier }, mapped.meta || {});
    const sample = sanitizeSample(mapped.section, mapped.reward, xEarlier, metaWithHour, { allowSynthetic: false });
    if (!sample) return;
    const routed = routeRealSample(net, sample);
    if (routed.split === 'validation') return;
    learnGrownNodes(net, sample.section, sample.reward);
    maybeGrowNode(net, sample.section, 'study');
    flushTrainQueue(OUTCOME_EVENTS.has(String(event || '')));
  }

  function meanAbs(arr) {
    if (!Array.isArray(arr) || !arr.length) return 0;
    return arr.reduce((s, v) => s + Math.abs(v || 0), 0) / arr.length;
  }

  function predict(stateOverride, hourOverride) {
    const net = ensureNet();
    const hr = Number.isFinite(hourOverride) ? hourOverride : new Date().getHours();
    const enc = encodeContext(stateOverride, hr);
    const fw = forward(enc.flat, net);
    const valComp = evaluateAgainstBaselines(net, _heavy, fw.gmGates);
    const baseProbs = baselineSectionProbs(net, hr);
    const baseRec = baselineAvgRecall(net);
    const baseLatNorm = baselineAvgLatNorm(net);

    // Use simple empirical baselines unless neural head strictly beats them on held-out validationSet
    const useNnAct = !!valComp.nnBeatsActivity;
    const useNnRec = !!valComp.nnBeatsRecall;
    const useNnLat = !!valComp.nnBeatsLatency;
    const realN = net.realSampleCount || 0;
    const valN = valComp.valCount || 0;
    // Too few held-out samples to judge: let the network in lightly. After that, held-out results decide.
    const affinityWeight = valN >= MIN_VAL_ACTIVITY ? valComp.activityBlend : (realN >= 4 ? 0.22 : 0);
    const recallWeight = (valComp.recallValCount || 0) >= MIN_VAL_HEAD ? valComp.recallBlend : 0;
    const latencyWeight = (valComp.latencyValCount || 0) >= MIN_VAL_HEAD ? valComp.latencyBlend : 0;
    const blend = (nnVal, baseVal, w) => nnVal * w + baseVal * (1 - w);
    const activeProbs = fw.probs.map((p, i) => blend(p, baseProbs[i], affinityWeight));
    const activeRecall = blend(fw.recallProb, baseRec, recallWeight);
    const activeLatSec = blend(fw.expectedLatencySec, denormLatencySec(baseLatNorm), latencyWeight);

    const ranked = SECTIONS.map((s, i) => ({
      section: s,
      label: SECTION_LABELS[s] || s,
      score: activeProbs[i]
    })).sort((a, b) => b.score - a.score);
    const baseFocus = (typeof S !== 'undefined' && S && S.brain && S.brain.policy && +S.brain.policy.defaultFocusMin) || 25;
    const recommendedFocusMin = Math.round(clamp(baseFocus + (net.persona.deepVsSprint || 0) * 15, 10, 60));
    const genBottleneck = {};
    GEN_CHANNELS.forEach((ch, idx) => {
      genBottleneck[ch] = {
        label: GEN_LABELS[ch],
        raw: fw.gmRaw[idx],
        gate: fw.gmGates[idx],
        gated: fw.gmGated[idx],
        multiplier: clamp(0.75 + fw.gmGated[idx] * 0.75, 0.55, 1.55)
      };
    });
    return {
      probs: activeProbs,
      nnProbs: fw.probs,
      baselineProbs: baseProbs,
      ranked,
      topSection: ranked[0] ? ranked[0].section : 'study',
      topLabel: ranked[0] ? ranked[0].label : 'Flashcards',
      expectedRecall: activeRecall,
      nnRecall: fw.recallProb,
      baselineRecall: baseRec,
      expectedLatencySec: activeLatSec,
      baselineLatencySec: denormLatencySec(baseLatNorm),
      affinityWeight,
      recallWeight,
      latencyWeight,
      activeSource: {
        activity: useNnAct ? 'neural' : 'hourly-baseline',
        recall: useNnRec ? 'neural' : 'avg-baseline',
        latency: useNnLat ? 'neural' : 'avg-baseline'
      },
      valComparison: valComp,
      calibrationTemp: fw.temp,
      recommendedFocusMin,
      challengeBias: net.persona.challengeAppetite || 0,
      persona: Object.assign({}, net.persona),
      steps: net.steps,
      realSampleCount: net.realSampleCount || 0,
      modelVer: net.modelVer,
      lossEma: net.lossEma,
      genLossEma: net.genLossEma,
      recallLossEma: net.recallLossEma,
      latencyLossEma: net.latencyLossEma,
      enabled: net.enabled,
      linkedSections: SECTIONS.length + customSections.size,
      totalNeurons: IN_DIM + H1_DIM + H2_DIM + GM_DIM + OUT_DIM + 2 + ((net.grownNodes && net.grownNodes.length) || 0),
      layerSizes: [IN_DIM, H1_DIM, H2_DIM, GM_DIM, OUT_DIM],
      grownNodes: (net.grownNodes && net.grownNodes.length) || 0,
      lastGrowReason: (net.telemetry && net.telemetry.lastGrowReason) || '',
      startupPretrained: !!net.startupPretrained,
      layerActivations: {
        l0: meanAbs(enc.flat),
        l1: meanAbs(fw.h1),
        l2: meanAbs(fw.h2),
        l3: meanAbs(fw.gmGated),
        l4: meanAbs(activeProbs)
      },
      sectionActivations: enc.bySection,
      sectionGains: Object.assign({}, net.sectionGains),
      genBottleneck,
      hyper: Object.assign({}, net.hyper),
      telemetry: Object.assign({}, net.telemetry, {
        replaySize: _heavy.replayBuffer.length,
        validationSize: _heavy.validationSet.length,
        queueSize: _ingestQueue.length
      })
    };
  }

  function getGenMatrixModulation() {
    const net = ensureNet();
    const pred = predict();
    const realN = net.realSampleCount || 0;
    const mix = clamp((realN - 3) / 12, 0, 1);
    const angleMultipliers = {};
    GEN_CHANNELS.forEach(ch => {
      const raw = pred.genBottleneck[ch] ? pred.genBottleneck[ch].multiplier : 1.0;
      angleMultipliers[ch] = 1 + mix * (raw - 1);
    });
    if (mix > 0) {
      if (pred.expectedRecall < 0.72) {
        angleMultipliers.if_cond = clamp(angleMultipliers.if_cond * 1.06, 0.55, 1.55);
        angleMultipliers.visual_cloze = clamp(angleMultipliers.visual_cloze * 1.05, 0.55, 1.55);
      } else if (pred.expectedRecall > 0.86 && pred.expectedLatencySec < 9) {
        angleMultipliers.connection = clamp(angleMultipliers.connection * 1.05, 0.55, 1.55);
        angleMultipliers.after_if = clamp(angleMultipliers.after_if * 1.04, 0.55, 1.55);
      }
    }
    return {
      angleMultipliers,
      targetClozeShift: mix * (net.persona.visualVsVerbal || 0) * 0.12,
      targetBackScale: mix ? clamp(1 - (net.persona.deepVsSprint || 0) * 0.12, 0.8, 1.25) : 1,
      coupling: net.hyper.genCoupling,
      mix
    };
  }

  function updateHyper(patch = {}) {
    const net = ensureNet();
    if (patch.lr != null) net.hyper.lr = clamp(Number(patch.lr) || DEFAULT_LR, 0.002, 0.12);
    if (patch.l2 != null) net.hyper.l2 = clamp(Number(patch.l2) || 0, 0, 0.01);
    if (patch.momentum != null) net.hyper.momentum = clamp(Number(patch.momentum) || 0.9, 0, 0.95);
    if (patch.ewcLambda != null) net.hyper.ewcLambda = clamp(Number(patch.ewcLambda), 0, 5.0);
    if (patch.maxGradNorm != null) net.hyper.maxGradNorm = clamp(Number(patch.maxGradNorm) || 1.0, 0.1, 5.0);
    if (patch.replayRatio != null) net.hyper.replayRatio = clamp(Number(patch.replayRatio), 0, 0.9);
    if (patch.maxForgettingGap != null) net.hyper.maxForgettingGap = clamp(Number(patch.maxForgettingGap) || 0.08, 0.01, 0.5);
    if (patch.genCoupling != null) net.hyper.genCoupling = clamp(Number(patch.genCoupling), 0, 1.0);
    if (typeof patch.autoTrain === 'boolean') net.hyper.autoTrain = patch.autoTrain;
    if (typeof patch.autoUpgrade === 'boolean') net.hyper.autoUpgrade = patch.autoUpgrade;
    if (patch.sectionGains && typeof patch.sectionGains === 'object') {
      SECTIONS.forEach(s => {
        if (patch.sectionGains[s] != null) net.sectionGains[s] = clamp(Number(patch.sectionGains[s]) || 1, 0.2, 2.5);
      });
    }
    if (patch.persona && typeof patch.persona === 'object') {
      ['visualVsVerbal', 'deepVsSprint', 'activeVsReflective', 'challengeAppetite'].forEach(k => {
        if (patch.persona[k] != null) net.persona[k] = clamp(Number(patch.persona[k]) || 0, -1, 1);
      });
    }
    if (typeof save === 'function') save();
    return net.hyper;
  }

  function exportHeavyState() {
    const net = ensureNet();
    return {
      modelVer: net.modelVer,
      replayBuffer: _heavy.replayBuffer.slice(-REPLAY_MAX),
      validationSet: _heavy.validationSet.slice(-VAL_MAX),
      ingestQueue: (_heavy.ingestQueue || _ingestQueue).slice(-REPLAY_MAX),
      anchorWeights: _heavy.anchorWeights,
      fisherDiag: _heavy.fisherDiag,
      moments: _heavy.moments,
      upgradeLog: _heavy.upgradeLog.slice(0, UPGRADE_LOG_MAX),
      lastWiringSnap: _heavy.lastWiringSnap
    };
  }

  function pushSavedWithoutDroppingLive(buf, maxLen, sample, liveIds) {
    if (!sample) return;
    if (sample.id && buf.some(row => row && row.id === sample.id)) return;
    if (buf.length >= maxLen) {
      const counts = {};
      buf.forEach(item => { counts[item.stratum] = (counts[item.stratum] || 0) + 1; });
      let evictIdx = -1, maxC = -1;
      for (let i = 0; i < buf.length; i++) {
        if (!buf[i] || buf[i].isHard) continue;
        if (buf[i].id && liveIds.has(buf[i].id)) continue;
        const c = counts[buf[i].stratum] || 1;
        if (c > maxC) { maxC = c; evictIdx = i; }
      }
      if (evictIdx < 0) return;
      buf.splice(evictIdx, 1);
    }
    buf.push(sample);
  }

  function restoreSavedOptimizer(hv) {
    if (!hv || typeof hv !== 'object') return;
    if (hv.anchorWeights && isValidMat(hv.anchorWeights.W1, H1_DIM, IN_DIM)) _heavy.anchorWeights = hv.anchorWeights;
    if (hv.fisherDiag && isValidMat(hv.fisherDiag.W1, H1_DIM, IN_DIM)) _heavy.fisherDiag = hv.fisherDiag;
    if (hv.moments && hv.moments.m && isValidMat(hv.moments.m.W1, H1_DIM, IN_DIM)) _heavy.moments = hv.moments;
    if (Array.isArray(hv.upgradeLog) && hv.upgradeLog.length && !(_heavy.upgradeLog && _heavy.upgradeLog.length)) {
      _heavy.upgradeLog = hv.upgradeLog.slice(0, UPGRADE_LOG_MAX);
    }
    if (!_heavy.lastWiringSnap && hv.lastWiringSnap) _heavy.lastWiringSnap = hv.lastWiringSnap;
  }

  function mergeSavedSamples(hv) {
    const liveValIds = new Set((_heavy.validationSet || []).map(s => s && s.id).filter(Boolean));
    const liveRepIds = new Set((_heavy.replayBuffer || []).map(s => s && s.id).filter(Boolean));
    if (Array.isArray(hv.validationSet)) {
      hv.validationSet.forEach(s => {
        if (!s || !s.id || s.synthetic) return;
        if (_heavy.validationSet.some(v => v && v.id === s.id)) return;
        if (_heavy.replayBuffer.some(r => r && r.id === s.id)) return;
        pushSavedWithoutDroppingLive(_heavy.validationSet, VAL_MAX, s, liveValIds);
      });
    }
    if (Array.isArray(hv.replayBuffer)) {
      hv.replayBuffer.forEach(s => {
        if (!s || !s.id || s.synthetic) return;
        if (_heavy.replayBuffer.some(r => r && r.id === s.id)) return;
        if (_heavy.validationSet.some(v => v && v.id === s.id)) return;
        pushSavedWithoutDroppingLive(_heavy.replayBuffer, REPLAY_MAX, s, liveRepIds);
      });
    }
    if (Array.isArray(hv.ingestQueue)) mergeIngestSamples(hv.ingestQueue);
    persistIngestQueue();
  }

  function hydrateHeavyState(hv, force) {
    if (!hv || typeof hv !== 'object') return false;
    const net = ensureNet();
    const savedVer = +hv.modelVer || 0;
    const liveVer = net.modelVer || 0;
    // Boot can train before IndexedDB returns. Keep those samples and the newer weights,
    // and still take the durable replay that was saved before this session.
    if (!force && savedVer < liveVer) {
      mergeSavedSamples(hv);
      // Boot training already advanced the live optimizer. Keep those anchors, fisher, and moments.
      if (Array.isArray(hv.upgradeLog) && hv.upgradeLog.length && !(_heavy.upgradeLog && _heavy.upgradeLog.length)) {
        _heavy.upgradeLog = hv.upgradeLog.slice(0, UPGRADE_LOG_MAX);
      }
      if (!_heavy.lastWiringSnap && hv.lastWiringSnap) _heavy.lastWiringSnap = hv.lastWiringSnap;
      _heavy.modelVer = Math.max(_heavy.modelVer || 0, liveVer);
      net.telemetry.replaySize = _heavy.replayBuffer.length;
      net.telemetry.validationSize = _heavy.validationSet.length;
      return true;
    }
    if (!force && (_heavy.replayBuffer.length || _heavy.validationSet.length || _ingestQueue.length)) {
      mergeSavedSamples(hv);
      _heavy.modelVer = Math.max(savedVer, liveVer);
      restoreSavedOptimizer(hv);
      net.telemetry.replaySize = _heavy.replayBuffer.length;
      net.telemetry.validationSize = _heavy.validationSet.length;
      return true;
    }
    _heavy.modelVer = savedVer;
    if (Array.isArray(hv.replayBuffer)) _heavy.replayBuffer = hv.replayBuffer.slice(-REPLAY_MAX);
    if (Array.isArray(hv.validationSet)) _heavy.validationSet = hv.validationSet.slice(-VAL_MAX);
    if (Array.isArray(hv.ingestQueue)) {
      mergeIngestSamples(hv.ingestQueue);
      persistIngestQueue();
    }
    if (hv.anchorWeights && isValidMat(hv.anchorWeights.W1, H1_DIM, IN_DIM)) _heavy.anchorWeights = hv.anchorWeights;
    if (hv.fisherDiag && isValidMat(hv.fisherDiag.W1, H1_DIM, IN_DIM)) _heavy.fisherDiag = hv.fisherDiag;
    if (hv.moments && hv.moments.m && isValidMat(hv.moments.m.W1, H1_DIM, IN_DIM)) _heavy.moments = hv.moments;
    if (Array.isArray(hv.upgradeLog)) _heavy.upgradeLog = hv.upgradeLog.slice(0, UPGRADE_LOG_MAX);
    _heavy.lastWiringSnap = hv.lastWiringSnap || null;
    net.telemetry.replaySize = _heavy.replayBuffer.length;
    net.telemetry.validationSize = _heavy.validationSet.length;
    return true;
  }

  function mergeHeavyState(remoteHv) {
    if (!remoteHv || typeof remoteHv !== 'object') return false;
    const net = ensureNet();
    ensureHeavyStructures(net);
    if (_heavy.replayBuffer.length === 0 && _heavy.validationSet.length === 0) {
      return hydrateHeavyState(remoteHv, true);
    }
    if (Array.isArray(remoteHv.validationSet)) {
      remoteHv.validationSet.forEach(s => {
        if (!s || !s.id) return;
        if (_heavy.validationSet.some(v => v && v.id === s.id)) return;
        pushValidation(s, _heavy);
      });
    }
    if (Array.isArray(remoteHv.replayBuffer)) {
      remoteHv.replayBuffer.forEach(s => {
        if (!s || !s.id) return;
        if (_heavy.replayBuffer.some(r => r && r.id === s.id)) return;
        pushReplay(s, _heavy);
      });
    }
    if (Array.isArray(remoteHv.ingestQueue)) {
      mergeIngestSamples(remoteHv.ingestQueue);
      persistIngestQueue();
    }
    net.telemetry.replaySize = _heavy.replayBuffer.length;
    net.telemetry.validationSize = _heavy.validationSet.length;
    return true;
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
      lastTrained: net.lastTrained,
      upgradeLog: _heavy.upgradeLog.slice(0, 6),
      canRollbackUpgrade: !!_heavy.lastWiringSnap,
      wiringLimits: WIRING_LIMITS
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
        if (/^(card|problem|book|journal|goal|event|finance|notes)/.test(msg.event)) SFWorkload.invalidate('brain:');
        if (/^finance/.test(msg.event)) SFWorkload.invalidate('research:');
      }
      if (msg.event === 'route:changed') {
        endVisit();
        observe(msg.event, msg.payload);
        beginVisit(msg.payload && msg.payload.sec, msg.payload && msg.payload.sub);
        return;
      }
      if (_visit && mapEventToTarget(msg.event, msg.payload)) _visit.learned = true;
      observe(msg.event, msg.payload);
    });
    if (typeof document === 'undefined' || !document.addEventListener) return;
    const countInput = () => {
      if (!_visit && typeof sec !== 'undefined') beginVisit(sec, typeof sub !== 'undefined' ? sub : '');
      if (_visit) _visit.inputs++;
    };
    document.addEventListener('click', countInput, true);
    document.addEventListener('keydown', countInput, true);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) endVisit();
    });
  }

  initBusHooks();

  function mergeRemote(primaryNet, secondaryNet) {
    const a = primaryNet && typeof primaryNet === 'object' ? primaryNet : null;
    const b = secondaryNet && typeof secondaryNet === 'object' ? secondaryNet : null;
    if (!a && !b) return null;
    if (!a) return JSON.parse(JSON.stringify(b));
    if (!b) return JSON.parse(JSON.stringify(a));
    const validPair = isValidMat(a.W1, H1_DIM, IN_DIM) && isValidMat(b.W1, H1_DIM, IN_DIM) &&
      isValidMat(a.W4, OUT_DIM, L4_IN_DIM) && isValidMat(b.W4, OUT_DIM, L4_IN_DIM);
    if (!validPair) return ((+a.modelVer || 0) >= (+b.modelVer || 0)) ? JSON.parse(JSON.stringify(a)) : JSON.parse(JSON.stringify(b));
    if (a.modelVer === b.modelVer && a.updatedAt === b.updatedAt) return JSON.parse(JSON.stringify(a));

    const strength = n => ((+n.steps || 0) * 1000000) + (+n.modelVer || 0);
    const keep = strength(a) >= strength(b) ? a : b;
    return JSON.parse(JSON.stringify(keep));
  }

  return {
    SECTIONS,
    SECTION_LABELS,
    SECTION_NEURONS,
    GEN_CHANNELS,
    GEN_LABELS,
    WIRING_LIMITS,
    MIN_REAL_DATA_STEPS,
    MIN_REAL_OUTCOMES,
    ensureNet,
    encodeContext,
    primePrevState,
    getPrevX: () => {
      restoreCausalContext(ensureNet());
      return _prevX ? _prevX.slice() : null;
    },
    forward,
    predict,
    evaluateAgainstBaselines,
    ensureNamedNode: (name, section) => {
      const net = ensureNet();
      ensureGrownNodes(net);
      const clean = String(name || '').trim();
      if (!clean || net.grownNodes.some(n => n && n.name === clean)) return null;
      if (net.grownNodes.length >= GROWN_MAX) return null;
      const sec = SECTIONS.includes(section) ? section : 'journal';
      const idx = SECTIONS.indexOf(sec);
      const node = { name: clean, w: sectionHot(idx, 0.36), bias: 0.1, out: outHot(idx, 0.55), bornAt: Date.now(), section: sec };
      net.grownNodes.push(node);
      net.telemetry = net.telemetry || {};
      net.telemetry.nodesGrown = net.grownNodes.length;
      return node;
    },
    trainStep,
    trainEpoch,
    consolidateNow,
    consolidateLocal,
    workerTrainerSource,
    applyConsolidationResult,
    runBoundedSelfUpgrade,
    acceptSuggestion,
    rollbackUpgrade,
    observe,
    mapEventToTarget,
    updateHyper,
    setSectionGain: (sec, val) => { const n = ensureNet(); if (!SECTIONS.includes(sec)) return null; n.sectionGains[sec] = clamp(Number(val) || 1, 0.2, 2.5); if (typeof save === 'function') save(); return n.sectionGains[sec]; },
    getGenMatrixModulation,
    exportHeavyState,
    hydrateHeavyState,
    mergeHeavyState,
    mergeRemote,
    registerSection,
    isEnabled: () => !(typeof S !== 'undefined' && S && S.sec && (S.sec.lockdown || S.sec.fullFreeze)),
    setEnabled: () => ensureNet(),
    getRuntimeStatus,
    consumeExternalInference,
    // Permanent neural network: reset() intentionally preserves all learned state & weights
    reset: () => ensureNet(),
    getSummary
  };
})();
