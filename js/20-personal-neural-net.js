// ==================== PERSONAL BACKGROUND NEURAL NETWORK ====================
// Lightweight 2-layer on-device MLP (16 -> 12 tanh -> 8 softmax) linking all StudyForge sections.
// Learns continuously in idle/worker slices from real user interactions via online SGD + L2 decay,
// persisting compact quantized weights (~2.4 KB) inside S.brain.neuralNet.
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
  const IN_DIM = 16;
  const HID_DIM = 12;
  const OUT_DIM = SECTIONS.length;
  const L2 = 0.0004;
  const BASE_LR = 0.035;

  const customSections = new Map();
  let _busWired = false;
  let _workerBusy = false;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
  const round4 = v => Math.round((Number.isFinite(v) ? v : 0) * 10000) / 10000;

  function seededRand(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createFreshNet(seed = 20261223) {
    const rng = seededRand(seed);
    const scale1 = Math.sqrt(2 / (IN_DIM + HID_DIM));
    const scale2 = Math.sqrt(2 / (HID_DIM + OUT_DIM));
    const W1 = Array.from({ length: HID_DIM }, () =>
      Array.from({ length: IN_DIM }, () => round4((rng() * 2 - 1) * scale1))
    );
    const b1 = new Array(HID_DIM).fill(0);
    const W2 = Array.from({ length: OUT_DIM }, () =>
      Array.from({ length: HID_DIM }, () => round4((rng() * 2 - 1) * scale2))
    );
    const b2 = new Array(OUT_DIM).fill(0);
    const sectionCounts = {};
    SECTIONS.forEach(s => { sectionCounts[s] = 0; });
    return {
      enabled: true,
      ver: 1,
      steps: 0,
      lastTrained: 0,
      lossEma: round4(Math.log(OUT_DIM)),
      W1,
      b1,
      W2,
      b2,
      sectionCounts,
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

  function ensureNet() {
    if (typeof S === 'undefined' || !S) return createFreshNet();
    S.brain = S.brain && typeof S.brain === 'object' ? S.brain : {};
    const cur = S.brain.neuralNet;
    const valid = cur &&
      Array.isArray(cur.W1) && cur.W1.length === HID_DIM &&
      Array.isArray(cur.b1) && cur.b1.length === HID_DIM &&
      Array.isArray(cur.W2) && cur.W2.length === OUT_DIM &&
      Array.isArray(cur.b2) && cur.b2.length === OUT_DIM;
    if (!valid) {
      S.brain.neuralNet = createFreshNet();
      return S.brain.neuralNet;
    }
    cur.enabled = cur.enabled !== false;
    cur.steps = Math.max(0, Number(cur.steps) || 0);
    cur.lossEma = Number.isFinite(+cur.lossEma) ? +cur.lossEma : round4(Math.log(OUT_DIM));
    cur.sectionCounts = cur.sectionCounts && typeof cur.sectionCounts === 'object' ? cur.sectionCounts : {};
    SECTIONS.forEach(s => { cur.sectionCounts[s] = Math.max(0, Number(cur.sectionCounts[s]) || 0); });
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

    // Study / QCards
    const cards = Array.isArray(st.cards) ? st.cards : [];
    const dueCards = cards.filter(c => (+c.due || 0) <= now).length;
    const duePressure = cards.length ? clamp(dueCards / Math.max(10, cards.length), 0, 1) : 0;
    const timed = cards.filter(c => +c.avgSec > 0);
    const avgSec = timed.length ? timed.reduce((a, c) => a + (+c.avgSec || 0), 0) / timed.length : 6;
    const latencyNorm = clamp(avgSec / 25, 0, 1);
    const lapses = cards.filter(c => c.leech || (+c.lapses || 0) >= 3).length;
    const lapseRatio = cards.length ? clamp(lapses / Math.max(5, cards.length), 0, 1) : 0;

    // Notes & Reading engagement
    const lib = Array.isArray(st.lib) ? st.lib : [];
    const hlTotal = lib.reduce((a, d) => a + (Array.isArray(d.hl) ? d.hl.length : 0) + (Array.isArray(d.bm) ? d.bm.length : 0), 0);
    const notesEngage = clamp(hlTotal / 40 + lib.length / 20, 0, 1);

    // Problems
    const pHist = (st.problems && Array.isArray(st.problems.hist)) ? st.problems.hist.slice(-30) : [];
    const probAcc = pHist.length ? pHist.filter(x => x && x.ok).length / pHist.length : 0.5;
    const pToday = (st.problems && st.problems.daily && +st.problems.daily[dToday]) || 0;
    const pGoal = Math.max(1, +(st.brain && st.brain.policy && st.brain.policy.dailyProblemGoal) || 3);
    const probProg = clamp(pToday / pGoal, 0, 1);

    // Test mastery (quiz / match / reading coach proxy)
    const rs = (st.mind && Array.isArray(st.mind.readScores)) ? st.mind.readScores.slice(-10) : [];
    const testMastery = rs.length ? clamp((rs.reduce((a, r) => a + (+r.acc || 0), 0) / rs.length) / 100, 0, 1) : 0.5;

    // Journal recency
    const journals = (st.mind && Array.isArray(st.mind.journal)) ? st.mind.journal : [];
    const journalToday = journals.some(j => j && j.d === dToday) ? 1 : 0;

    // Mind & Focus
    const focusMin = ((st.mind && st.mind.focus && +st.mind.focus[dToday]) || 0);
    const focusNorm = clamp(focusMin / 60, 0, 1);
    const words = Array.isArray(st.words) ? st.words : [];
    const wordMastery = words.length ? clamp(words.reduce((a, w) => a + (+w.lvl || 1), 0) / (words.length * 4), 0, 1) : 0.5;

    // Plan, Goals & Grades
    const goals = (st.plan && Array.isArray(st.plan.goals)) ? st.plan.goals : [];
    const goalUrg = goals.length ? clamp(goals.filter(g => (+g.prog || 0) < 100).length / 6, 0, 1) : 0;
    const courses = (st.plan && Array.isArray(st.plan.courses)) ? st.plan.courses : [];
    let gapSum = 0, gapN = 0;
    courses.forEach(c => {
      if (typeof courseStats === 'function') {
        const cs = courseStats(c);
        if (cs && cs.curAvg != null) { gapSum += clamp((+c.target - cs.curAvg) / 30, 0, 1); gapN++; }
      }
    });
    const gpaGap = gapN ? gapSum / gapN : 0;

    // Finance discipline
    const fin = st.finance || {};
    const bud = Math.max(100, +fin.monthlyBudget || 1500);
    const finAdhere = clamp(1 - ((+fin.spent || 0) / bud), 0, 1);

    // Book reading momentum
    const books = Array.isArray(st.books) ? st.books : [];
    const activeBooks = books.filter(b => b && b.st !== 'done');
    const readMomentum = books.length ? clamp((activeBooks.length / 3) + (books.filter(b => b.st === 'done').length / 20), 0, 1) : 0;

    // Circadian cyclical encoding
    const rad = (2 * Math.PI * (hr % 24)) / 24;
    return [
      round4(duePressure),
      round4(latencyNorm),
      round4(lapseRatio),
      round4(notesEngage),
      round4(probAcc),
      round4(probProg),
      round4(testMastery),
      round4(journalToday),
      round4(focusNorm),
      round4(wordMastery),
      round4(goalUrg),
      round4(gpaGap),
      round4(finAdhere),
      round4(readMomentum),
      round4(Math.sin(rad)),
      round4(Math.cos(rad))
    ];
  }

  function forward(x, netOverride) {
    const net = netOverride || ensureNet();
    const h = new Array(HID_DIM);
    for (let j = 0; j < HID_DIM; j++) {
      let sum = net.b1[j] || 0;
      const row = net.W1[j];
      for (let i = 0; i < IN_DIM; i++) {
        sum += (row[i] || 0) * (x[i] || 0);
      }
      h[j] = Math.tanh(sum);
    }
    const logits = new Array(OUT_DIM);
    let maxL = -Infinity;
    for (let k = 0; k < OUT_DIM; k++) {
      let sum = net.b2[k] || 0;
      const row = net.W2[k];
      for (let j = 0; j < HID_DIM; j++) {
        sum += (row[j] || 0) * h[j];
      }
      logits[k] = sum;
      if (sum > maxL) maxL = sum;
    }
    const probs = new Array(OUT_DIM);
    let sumExp = 0;
    for (let k = 0; k < OUT_DIM; k++) {
      const e = Math.exp(clamp(logits[k] - maxL, -30, 30));
      probs[k] = e;
      sumExp += e;
    }
    for (let k = 0; k < OUT_DIM; k++) probs[k] /= (sumExp || 1);
    return { h, logits, probs };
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

  function trainStepLocal(net, x, targetIdx, lr, gradScale) {
    const { h, probs } = forward(x, net);
    const dLog = new Array(OUT_DIM);
    for (let k = 0; k < OUT_DIM; k++) {
      dLog[k] = clamp((probs[k] - (k === targetIdx ? 1 : 0)) * gradScale, -1, 1);
    }
    const dH = new Array(HID_DIM).fill(0);
    for (let k = 0; k < OUT_DIM; k++) {
      const row = net.W2[k];
      for (let j = 0; j < HID_DIM; j++) {
        dH[j] += row[j] * dLog[k];
        row[j] = round4(row[j] - lr * (dLog[k] * h[j] + L2 * row[j]));
      }
      net.b2[k] = round4(net.b2[k] - lr * dLog[k]);
    }
    for (let j = 0; j < HID_DIM; j++) {
      const dh = clamp(dH[j] * (1 - h[j] * h[j]), -1, 1);
      const row = net.W1[j];
      for (let i = 0; i < IN_DIM; i++) {
        row[i] = round4(row[i] - lr * (dh * x[i] + L2 * row[i]));
      }
      net.b1[j] = round4(net.b1[j] - lr * dh);
    }
    const loss = -Math.log(Math.max(1e-6, probs[targetIdx] || 1e-6));
    return { loss, probs };
  }

  function applyTrainedResult(net, targetSection, reward, res, meta) {
    net.steps += 1;
    net.lastTrained = Date.now();
    net.lossEma = round4(net.lossEma * 0.92 + (Number.isFinite(res.loss) ? res.loss : 2.08) * 0.08);
    net.sectionCounts[targetSection] = (net.sectionCounts[targetSection] || 0) + 1;
    updatePersona(net, targetSection, reward, meta);
    if (typeof save === 'function') save();
  }

  function trainStep(targetSection, reward = 1, xOverride, meta) {
    const targetIdx = SECTIONS.indexOf(targetSection);
    if (targetIdx < 0) return null;
    const net = ensureNet();
    if (!net.enabled) return null;
    const x = Array.isArray(xOverride) && xOverride.length === IN_DIM ? xOverride : encodeContext();
    const lr = BASE_LR / (1 + 0.002 * net.steps);
    const gradScale = clamp(reward, 0.15, 1.5);
    const res = trainStepLocal(net, x, targetIdx, lr, gradScale);
    applyTrainedResult(net, targetSection, reward, res, meta || {});
    return res;
  }

  function trainStepAsync(targetSection, reward = 1, meta) {
    const targetIdx = SECTIONS.indexOf(targetSection);
    if (targetIdx < 0) return;
    const net = ensureNet();
    if (!net.enabled) return;
    const x = encodeContext();
    const lr = BASE_LR / (1 + 0.002 * net.steps);
    const gradScale = clamp(reward, 0.15, 1.5);
    if (window.SFWorkload && SFWorkload.runHeavy && !_workerBusy) {
      _workerBusy = true;
      SFWorkload.runHeavy(
        'neuralStep',
        { net: { W1: net.W1, b1: net.b1, W2: net.W2, b2: net.b2 }, x, targetIdx, lr, l2: L2, gradScale },
        () => {
          const out = trainStepLocal(net, x, targetIdx, lr, gradScale);
          return Object.assign({ local: true }, out);
        }
      ).then(res => {
        _workerBusy = false;
        if (res && !res.local && Array.isArray(res.W1) && Array.isArray(res.W2)) {
          net.W1 = res.W1; net.b1 = res.b1; net.W2 = res.W2; net.b2 = res.b2;
        }
        if (res) applyTrainedResult(net, targetSection, reward, res, meta || {});
      }).catch(() => { _workerBusy = false; });
      return;
    }
    trainStep(targetSection, reward, x, meta);
  }

  function mapEventToTarget(event, payload) {
    const ev = String(event || '');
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

  function predict(stateOverride, hourOverride) {
    const net = ensureNet();
    const x = encodeContext(stateOverride, hourOverride);
    const { probs } = forward(x, net);
    const ranked = SECTIONS.map((s, i) => ({
      section: s,
      label: SECTION_LABELS[s] || s,
      score: round4(probs[i])
    })).sort((a, b) => b.score - a.score);
    const baseFocus = (typeof S !== 'undefined' && S && S.brain && S.brain.policy && +S.brain.policy.defaultFocusMin) || 25;
    const recommendedFocusMin = Math.round(clamp(baseFocus + (net.persona.deepVsSprint || 0) * 15, 10, 60));
    const challengeBias = round4(net.persona.challengeAppetite || 0);
    return {
      probs,
      ranked,
      topSection: ranked[0] ? ranked[0].section : 'study',
      topLabel: ranked[0] ? ranked[0].label : 'Flashcards',
      recommendedFocusMin,
      challengeBias,
      persona: Object.assign({}, net.persona),
      steps: net.steps,
      lossEma: net.lossEma,
      enabled: net.enabled,
      linkedSections: SECTIONS.length + customSections.size
    };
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
    ensureNet,
    encodeContext,
    forward,
    predict,
    trainStep,
    observe,
    registerSection,
    isEnabled: () => ensureNet().enabled !== false,
    setEnabled: on => { const n = ensureNet(); n.enabled = !!on; if (typeof save === 'function') save(); },
    reset: () => {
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
