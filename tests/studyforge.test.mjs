import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import os from 'node:os';

process.env.SF_TEST_IMPORT = '1';
const {
  MAX_SKEW_MS,
  validateSignedOrderEnvelope,
  computeRolling24hSpend,
  isKilledRemotely
} = await import('../desktop/ibkr-relay-template.mjs');

const root = process.cwd();

function makeBrowserCtx(extra = {}) {
  const ctx = vm.createContext(Object.assign({
    Date, Math, Number, String, Boolean, Array, Object, Map, Set, RegExp, Error, Promise, Int32Array, Float64Array, JSON, console,
    setTimeout: () => 1,
    clearTimeout: () => {},
    queueMicrotask: fn => fn()
  }, extra));
  if (extra.window && typeof extra.window === 'object') {
    Object.assign(ctx, extra.window);
  }
  ctx.window = ctx;
  ctx.globalThis = ctx;
  return ctx;
}

function extractFunction(fileRel, fnName) {
  const src = fs.readFileSync(path.join(root, fileRel), 'utf8');
  const start = src.indexOf(`function ${fnName}(`);
  if (start < 0) throw new Error(`Function ${fnName} not found in ${fileRel}`);
  let braceStart = src.indexOf('{', start);
  let depth = 0;
  for (let i = braceStart; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Unbalanced braces for ${fnName} in ${fileRel}`);
}

test('normalizeTimeHHMM handles 12h, 24h, clamping, and invalid inputs', () => {
  const fnSrc = extractFunction('js/05b-views-journal-tracking.js', 'normalizeTimeHHMM');
  const ctx = vm.createContext({});
  const fn = vm.runInContext(`(${fnSrc})`, ctx);
  assert.equal(fn('9am'), '09:00');
  assert.equal(fn('12:00 am'), '00:00');
  assert.equal(fn('12:30 pm'), '12:30');
  assert.equal(fn('2:45 PM'), '14:45');
  assert.equal(fn('8:05'), '08:05');
  assert.equal(fn('25:99'), '23:59');
  assert.equal(fn('not a time'), '');
  assert.equal(fn(''), '');
});

test('SM-2 rateCard spacing intervals, latency modifier, lapses & leech threshold', () => {
  const rateSrc = extractFunction('js/02-navigation-state.js', 'rateCard');
  const stepSrc = extractFunction('js/02-navigation-state.js', 'stepReviewQueue');
  const ctx = makeBrowserCtx({
    S: { brain: { policy: { spacingMod: 1.0 } } },
    reviewQueue: ['c1', 'c2'],
    today: () => '2026-12-22',
    logicalDay: () => '2026-12-21',
    window: {}
  });
  vm.runInContext(`${stepSrc}\n${rateSrc}`, ctx);

  // Good progression: 1d -> 6d -> ~15d (6 * 2.5)
  const card = { id: 'c1', ease: 2.5, int: 0, reps: 0, due: 0, lapses: 0, leech: false };
  ctx.rateCard(card, 2, 'med', 8);
  assert.equal(card.reps, 1);
  assert.equal(card.int, 1);
  ctx.rateCard(card, 2, 'med', 8);
  assert.equal(card.reps, 2);
  assert.equal(card.int, 6);
  ctx.rateCard(card, 2, 'high', 4); // fast latency (<6s) applies 1.1x modifier
  assert.equal(card.reps, 3);
  assert.equal(card.int, Math.round(6 * 2.5 * 1.1));

  // Four lapses trigger leech flag and queue re-append
  for (let i = 0; i < 4; i++) {
    ctx.reviewQueue = ['c1', 'c2'];
    ctx.rateCard(card, 0, 'low', 12);
    assert.equal(card.reps, 0);
    assert.equal(card.int, 0);
    assert.deepEqual([...ctx.reviewQueue], ['c2', 'c1']);
  }
  assert.equal(card.lapses, 4);
  assert.equal(card.leech, true);
  assert.equal(card.confHist.at(-1).d, '2026-12-21');
  assert.equal(card.timeHist.at(-1).d, '2026-12-21');
});

test('gradeReading DP alignment calculates exact accuracy, sub/omi/ins, and missed words', () => {
  const src = extractFunction('js/03-wordhunt-eye-coach.js', 'gradeReading');
  const added = [];
  const emitted = [];
  const ctx = makeBrowserCtx({
    rcText: 'Heart pumps blood steadily',
    rcLang: 'en',
    rcReport: null,
    S: { mind: { readScores: [] } },
    normWord: s => String(s || '').toLowerCase().replace(/[^a-z]/g, ''),
    addWord: w => added.push(w),
    today: () => '2026-12-22',
    save: () => {},
    render: () => {},
    window: { SFBus: { emit: (ev, data) => emitted.push({ ev, data }) } }
  });
  vm.runInContext(src, ctx);

  // Exact match
  ctx.gradeReading('Heart pumps blood steadily', 60);
  assert.equal(ctx.rcReport.acc, 100);
  assert.equal(ctx.rcReport.sub, 0);
  assert.equal(ctx.rcReport.omi, 0);
  assert.equal(ctx.rcReport.ins, 0);
  assert.equal(ctx.rcReport.wpm, 4);
  assert.equal(ctx.rcReport.cwpm, 4);

  // Substitution + omission + insertion
  ctx.gradeReading('Heart pushes blood extra steadily', 60);
  assert.equal(ctx.rcReport.ok, 3);
  assert.equal(ctx.rcReport.sub, 1);
  assert.equal(ctx.rcReport.ins, 1);
  assert.ok(added.includes('pumps'));
  assert.equal(emitted.length, 2);
});

test('IBKR relay validates HMAC, ±45s skew, persisted nonces, monotonic seq, and 24h cap', () => {
  const secret = '0123456789abcdef0123456789abcdef';
  const now = Date.parse('2026-12-22T12:00:00.000Z');
  const sign = env => {
    const payload = JSON.stringify(env);
    const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    return { payload, signature };
  };
  const state = { idempotency: {}, spendLedger: [], nonces: {}, lastSeq: {} };
  const baseEnv = {
    order: { ticker: 'XEQT', side: 'BUY', estAmount: 400 },
    ts: new Date(now).toISOString(),
    nonce: 'nonce_alpha_001',
    dev: 'DEV_TEST',
    seq: 1,
    idempotencyKey: 'ord_test_0001'
  };

  // Valid order passes
  const r1 = validateSignedOrderEnvelope({ body: sign(baseEnv), hmacSecret: secret, state, now });
  assert.equal(r1.ok, true);
  assert.equal(r1.status, 200);
  state.spendLedger.push({ ts: now, amount: 400 });

  // Bad signature rejected 403
  const bad = sign(Object.assign({}, baseEnv, { nonce: 'nonce_bad_sig', seq: 2 }));
  bad.signature = 'f'.repeat(64);
  assert.equal(validateSignedOrderEnvelope({ body: bad, hmacSecret: secret, state, now }).status, 403);

  // Stale timestamp (> ±45s) rejected 409
  const staleEnv = Object.assign({}, baseEnv, { ts: new Date(now - (MAX_SKEW_MS + 1000)).toISOString(), nonce: 'nonce_stale', seq: 2 });
  assert.equal(validateSignedOrderEnvelope({ body: sign(staleEnv), hmacSecret: secret, state, now }).status, 409);

  // Persisted nonce replay rejected 409 even after simulated restart (JSON round-trip)
  const reloaded = JSON.parse(JSON.stringify(state));
  assert.equal(validateSignedOrderEnvelope({ body: sign(baseEnv), hmacSecret: secret, state: reloaded, now }).status, 409);

  // Non-monotonic sequence rejected 409
  const seqBadEnv = Object.assign({}, baseEnv, { nonce: 'nonce_seq_low', seq: 1 });
  assert.equal(validateSignedOrderEnvelope({ body: sign(seqBadEnv), hmacSecret: secret, state: reloaded, now }).status, 409);

  // Daily cap exceeded rejected 422 (400 used + 400 + 400 > 1000)
  reloaded.spendLedger.push({ ts: now - 3600 * 1000, amount: 400 });
  assert.equal(computeRolling24hSpend(reloaded.spendLedger, now), 800);
  const capEnv = Object.assign({}, baseEnv, { nonce: 'nonce_cap_hit', seq: 2, idempotencyKey: 'ord_test_0002' });
  const rCap = validateSignedOrderEnvelope({ body: sign(capEnv), hmacSecret: secret, state: reloaded, now });
  assert.equal(rCap.ok, false);
  assert.equal(rCap.status, 422);
});

test('code-txt export bundle has complete BEGIN/END markers and footer', () => {
  const bundlePath = path.join(root, 'code-txt', 'studyforge-full-code.txt');
  const txt = fs.readFileSync(bundlePath, 'utf8');
  assert.match(txt, /COMPLETE=TRUE/);
  const begins = txt.match(/^===== BEGIN /gm) || [];
  const ends = txt.match(/^===== END (?!OF (?:BUNDLE|CHUNK)\b)/gm) || [];
  assert.equal(begins.length, ends.length);
  assert.ok(begins.length >= 50);

  const chunksDir = path.join(root, 'code-txt', 'chunks');
  assert.ok(fs.existsSync(chunksDir));
  const chunks = fs.readdirSync(chunksDir).filter(f => f.endsWith('.txt'));
  assert.ok(chunks.length >= 2);
  for (const ch of chunks) {
    const ctxt = fs.readFileSync(path.join(chunksDir, ch), 'utf8');
    assert.match(ctxt, /COMPLETE FILES ONLY/);
    const cb = ctxt.match(/^===== BEGIN /gm) || [];
    const ce = ctxt.match(/^===== END (?!OF (?:BUNDLE|CHUNK)\b)/gm) || [];
    assert.equal(cb.length, ce.length, `Unbalanced chunk file markers in ${ch}`);
  }
});

test('SFWorkload detects desktop vs mobile CPU tiers and memoizes hot calls', () => {
  const wlSrc = fs.readFileSync(path.join(root, 'js/19-workload-optimizer.js'), 'utf8');
  const ctx = makeBrowserCtx({
    window: {},
    navigator: { hardwareConcurrency: 8, userAgent: 'Macintosh Mac OS X' },
    performance: { now: () => Date.now() }
  });
  vm.runInContext(wlSrc, ctx);
  const wl = ctx.window.SFWorkload;
  const hi = wl.detectProfile({ navigator: { hardwareConcurrency: 10, deviceMemory: 16, userAgent: 'Macintosh Mac OS X' }, coarsePointer: false });
  const lo = wl.detectProfile({ navigator: { hardwareConcurrency: 4, deviceMemory: 4, userAgent: 'iPhone OS 18_0' }, coarsePointer: true });
  assert.equal(hi.tier, 'desktop-high');
  assert.equal(lo.tier, 'mobile-low');
  assert.ok(hi.frameBudgetMs > lo.frameBudgetMs);
  assert.ok(hi.saveDebounceMs < lo.saveDebounceMs);

  let runs = 0;
  const fn = () => { runs++; return { total: 42 }; };
  assert.deepEqual(wl.memo('k1', 'r1', fn), { total: 42 });
  assert.deepEqual(wl.memo('k1', 'r1', fn), { total: 42 });
  assert.equal(runs, 1);
  wl.memo('k1', 'r2', fn);
  assert.equal(runs, 2);
});

test('SFNeuralNet v3 anti-forgetting replay, unrounded Float64, held-out validation, baseline fallback, causal _prevX, demo isolation & user-accepted suggestions', () => {
  const nnSrc = fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8');
  const state = {
    cards: [], lib: [], books: [], words: [],
    problems: { hist: [], daily: {}, tracks: {} },
    mind: { journal: [], focus: {}, readScores: [], echoes: [] },
    plan: { goals: [], courses: [] },
    finance: { monthlyBudget: 1500, spent: 400 },
    brain: { policy: { spacingMod: 1.0, defaultFocusMin: 25, dailyProblemGoal: 3, eyeSpeed: 1.0 }, proposals: [], appliedEvo: [], cardGenMatrix: { angleWeights: { if_cond: 1.2, if_not: 1.1, before_if: 0.9, after_if: 1.0, visual_cloze: 1.3, connection: 0.95 }, clozeRatio: 0.25 } }
  };
  const ctx = makeBrowserCtx({
    window: { _sfSimActive: false },
    S: state,
    today: () => '2026-12-23',
    save: () => {}
  });
  vm.runInContext(nnSrc, ctx);
  const nn = ctx.window.SFNeuralNet;
  const enc = nn.encodeContext(state, 10);
  assert.equal(enc.flat.length, 64, 'Expected 8 sections x 8 sensory neurons = 64 inputs');
  const before = nn.predict(state, 10);
  assert.deepEqual([...before.layerSizes], [64, 48, 32, 6, 8]);
  assert.equal(Object.keys(before.genBottleneck).length, 6);
  assert.ok(before.expectedRecall > 0 && before.expectedRecall < 1);
  assert.ok(before.expectedLatencySec >= 1 && before.expectedLatencySec <= 45);
  assert.equal(before.activeSource.activity, 'hourly-baseline');
  assert.equal(before.activeSource.recall, 'avg-baseline');
  const sumBefore = before.probs.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sumBefore - 1) < 1e-4, `Softmax sum drift: ${sumBefore}`);

  // Synthetic/demo trainEpoch MUST run strictly inside isolated sandbox without touching real model
  const realVerInit = nn.ensureNet().modelVer;
  const realStepsInit = nn.ensureNet().steps;
  const demoRes = nn.trainEpoch(18);
  assert.equal(demoRes.demo, true);
  assert.equal(demoRes.isolated, true);
  assert.equal(nn.ensureNet().modelVer, realVerInit);
  assert.equal(nn.ensureNet().steps, realStepsInit);
  assert.equal(nn.exportHeavyState().validationSet.length, 0);

  // Train real model across multiple strata and confirm replay & validation sets are strictly disjoint and weights keep full Float64 precision
  for (let i = 0; i < 32; i++) {
    const sec = i % 2 === 0 ? 'problems' : 'study';
    nn.trainStep(sec, 1.0, enc, { hour: 10, course: sec === 'study' ? 'Physio' : 'Math', recallY: i % 3 === 0 ? 0.55 : 0.9, sec: 5 + (i % 8), angle: 'if_not' });
  }
  const net = nn.ensureNet();
  const heavy = nn.exportHeavyState();
  assert.ok(heavy.replayBuffer.length >= 12);
  assert.ok(heavy.validationSet.length >= 4);
  const valIds = new Set(heavy.validationSet.map(x => x.id));
  assert.ok(heavy.replayBuffer.every(x => !valIds.has(x.id)), 'Validation samples must never leak into replayBuffer');
  assert.ok(net.modelVer >= 1);
  assert.ok(net.W1.flat().every(Number.isFinite) && net.W4.flat().every(Number.isFinite));
  assert.ok(net.wRecall.every(Number.isFinite) && net.wLatency.every(Number.isFinite));
  // Unrounded Float64 check: at least one weight should have more than 4 decimal places
  const hasFullPrecision = net.W1.flat().some(w => Math.abs(w - Math.round(w * 1e4) / 1e4) > 1e-8);
  assert.equal(hasFullPrecision, true, 'Training weights must retain unrounded Float64 precision');

  // Causal _prevX check: first observe() only primes _prevX; second pairs earlier state with new action
  assert.equal(nn.getPrevX(), null, 'Expected _prevX to start null before any observe()');
  const realCountBeforeObs = net.realSampleCount;
  nn.observe('card:reviewed', { q: 4, sec: 6, course: 'Physio', hour: 11 });
  assert.equal(nn.getPrevX().length, 64);
  assert.equal(net.realSampleCount, realCountBeforeObs, 'First observe() should only prime _prevX');
  nn.observe('problem:solved', { ok: true, sec: 9, track: 'Math', hour: 11 });
  assert.equal(net.realSampleCount, realCountBeforeObs + 1, 'Second observe() should pair earlier _prevX with new action');

  // Shadow rollback gate rejects impossible forgetting gap / NaN candidate without clobbering modelVer
  const prevVer = net.modelVer;
  const prevRollbacks = net.telemetry.rollbacks;
  const badRes = {
    ok: true, promoted: false, baseModelVer: prevVer, nextModelVer: prevVer,
    weights: null, fisher: heavy.fisherDiag, moments: heavy.moments,
    telemetry: { lossAfter: 9.9, lossDelta: 8.1, forgettingGap: 0.95, gradNorm: 1.0 }
  };
  assert.equal(nn.applyConsolidationResult(net, badRes, 0.5, 1), false);
  assert.equal(net.modelVer, prevVer);
  assert.equal(net.telemetry.rollbacks, prevRollbacks + 1);

  // Suggestion-only self-upgrade: does NOT mutate settings until acceptSuggestion(id) is called
  const origSpace = state.brain.policy.spacingMod;
  const up = nn.runBoundedSelfUpgrade();
  assert.equal(up.ok, true);
  assert.equal(state.brain.policy.spacingMod, origSpace, 'Settings must not mutate silently without user approval');
  const sug = state.brain.proposals.find(p => p.source === 'neural-suggestion');
  if (sug) {
    assert.equal(nn.acceptSuggestion(sug.id), true);
    assert.ok(state.brain.policy.spacingMod >= 0.78 && state.brain.policy.spacingMod <= 1.32);
    assert.equal(nn.rollbackUpgrade(), true);
    assert.equal(state.brain.policy.spacingMod, origSpace);
  }

  // Permanent neural network: reset() MUST NOT erase learned modelVer or steps
  const verBeforeReset = net.modelVer;
  const stepsBeforeReset = net.steps;
  nn.reset();
  assert.equal(nn.ensureNet().modelVer, verBeforeReset);
  assert.equal(nn.ensureNet().steps, stepsBeforeReset);

  // Multi-device mergeRemote keeps the stronger net instead of averaging weights
  const twin = JSON.parse(JSON.stringify(net));
  twin.modelVer = net.modelVer + 2;
  twin.steps = net.steps + 10;
  twin.W1[0][0] = (twin.W1[0][0] || 0) + 0.37;
  const merged = nn.mergeRemote(net, twin);
  assert.equal(merged.modelVer, twin.modelVer);
  assert.equal(merged.steps, twin.steps);
  assert.equal(merged.W1[0][0], twin.W1[0][0]);
  assert.ok(merged.W1.flat().every(Number.isFinite));

  // Cross-machine mergeHeavyState keeps validationSet & replayBuffer strictly disjoint and preserves Float64 precision
  const hvBefore = nn.exportHeavyState();
  const sampleVal = { id: 'remote_val_1', section: 'study', targetIdx: 0, x: enc.flat.slice(), hour: 11, reward: 1, recallY: 0.9, latY: 0.3, stratum: 'study:Physio', isHard: false, ts: Date.now(), synthetic: false, meta: {} };
  const sampleRep = { id: 'remote_rep_1', section: 'problems', targetIdx: 2, x: enc.flat.slice(), hour: 12, reward: 1, recallY: 0.7, latY: 0.4, stratum: 'problems:Math', isHard: false, ts: Date.now(), synthetic: false, meta: {} };
  const sampleDup = { id: 'remote_val_1', section: 'study', targetIdx: 0, x: enc.flat.slice(), hour: 11, reward: 1, recallY: 0.9, latY: 0.3, stratum: 'study:Physio', isHard: false, ts: Date.now(), synthetic: false, meta: {} };
  assert.equal(nn.mergeHeavyState({ modelVer: hvBefore.modelVer, validationSet: [sampleVal], replayBuffer: [sampleRep, sampleDup] }), true);
  const hvMerged = nn.exportHeavyState();
  assert.ok(hvMerged.validationSet.some(x => x.id === 'remote_val_1'));
  assert.ok(hvMerged.replayBuffer.some(x => x.id === 'remote_rep_1'));
  const mergedValIds = new Set(hvMerged.validationSet.map(x => x.id));
  assert.ok(hvMerged.replayBuffer.every(x => !mergedValIds.has(x.id)), 'Merged replayBuffer must remain disjoint from validationSet');
  // Full hydrateHeavyState restores exact Float64 weights
  assert.equal(nn.hydrateHeavyState(hvMerged, true), true);
  const wAfterHydrate = nn.exportHeavyState().anchorWeights.W1[0][0];
  assert.equal(wAfterHydrate, hvMerged.anchorWeights.W1[0][0]);
});

test('SFBehavior tracks latency z-score, error taxonomy, smart distractors & privacy-safe merges', () => {
  const bhSrc = fs.readFileSync(path.join(root, 'js/21-behavior-telemetry.js'), 'utf8');
  const state = { brain: {}, sec: {} };
  const ctx = makeBrowserCtx({
    window: {},
    S: state,
    save: () => {}
  });
  vm.runInContext(bhSrc, ctx);
  const bh = ctx.window.SFBehavior;
  [4, 5, 4.5, 5.2, 4.8].forEach(s => bh.computeLatencyZ('Physio', s));
  const slow = bh.computeLatencyZ('Physio', 24);
  assert.equal(slow.fragile, true);
  bh.recordDiagnostic({ cardId: 'c1', course: 'Physio', unit: 'Heart', inversions: ['increase vs. decrease'], missedNums: ['65'], missingCount: 2, isCloze: false });
  bh.recordTestMiss({ cardId: 'c1', course: 'Physio', unit: 'Heart', mode: 'quiz', chosenWrong: 'Decreases preload' });
  const d = bh.getSmartDistractors({ id: 'c1', course: 'Physio', back: 'Increases preload' }, [{ id: 'c2', back: 'Other' }], []);
  assert.equal(d[0], 'Decreases preload');
  const vec = bh.getFeatureVector();
  assert.equal(vec.length, 12);
  assert.ok(vec.every(v => Number.isFinite(v) && v >= 0 && v <= 1));
  const remote = JSON.parse(JSON.stringify(state.brain.behavior));
  remote.errorTags.inversion += 3;
  remote.missedTestIds.push('c99');
  const merged = bh.mergeRemote(state.brain.behavior, remote);
  assert.equal(merged.errorTags.inversion, state.brain.behavior.errorTags.inversion + 3);
  assert.ok(merged.missedTestIds.includes('c99'));
});

test('Fisher-Yates shuf does not mutate input array', () => {
  const coreSrc = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const m = coreSrc.match(/const shuf=([^\n]+);/);
  assert.ok(m, 'shuf helper must exist');
  const ctx = vm.createContext({ Math, Array });
  const shuf = vm.runInContext(m[1], ctx);
  const orig = [1, 2, 3, 4, 5, 6];
  const out = shuf(orig);
  assert.deepEqual(orig, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...out].sort((a, b) => a - b), orig);
});

test('SFNoteEngine produces natural flashcard questions without robotic prefixes', () => {
  const src = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
  const state = { cards: [], studyUnits: [], brain: {} };
  const ctx = makeBrowserCtx({ window: {}, S: state, addCard: (f, b, d) => state.cards.push({ id: 'c' + state.cards.length, front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
  vm.runInContext(src, ctx);
  const res = ctx.window.SFNoteEngine.generateFromText('If preload increases, stroke volume increases. Baroreceptors: pressure sensors in the aortic arch that stabilize mean arterial pressure.');
  assert.ok(res.cards.length >= 3);
  assert.ok(res.cards.every(c => !/^If NOT \(|^Connection:|^\[Visual\]/.test(c.front)), 'Prompts should read naturally without robotic prefixes');
});

test('offline flashcard mnemonics build a meaning-linked visual cue, not random initials', () => {
  const src = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
  const start = src.indexOf('function buildOfflineCardMnemonic(');
  const end = src.indexOf('function buildOfflineCardWhyQ(', start);
  assert.ok(start >= 0 && end > start);
  const fn = vm.runInNewContext(`(${src.slice(start, end).trim()})`, {});
  const cue = fn({ front: 'What does aldosterone do?', back: 'Increases sodium reabsorption and potassium excretion.' });
  assert.match(cue, /aldosterone/i);
  assert.match(cue, /sodium reabsorption/i);
  assert.match(cue, /causing|cause/i);
  assert.doesNotMatch(cue, /Hook \[/);
  assert.ok(src.includes('never use random initials, acronyms, or acrostics'));
});

test('study day labels and journal dates follow the logical day rollover', () => {
  const home = fs.readFileSync(path.join(root, 'js/07-home-hub.js'), 'utf8');
  const journal = fs.readFileSync(path.join(root, 'js/08a-events.js'), 'utf8');
  const nav = fs.readFileSync(path.join(root, 'js/02-navigation-state.js'), 'utf8');
  const views = fs.readFileSync(path.join(root, 'js/05-views-journal-mind-read.js'), 'utf8');
  const cal = fs.readFileSync(path.join(root, 'js/05b-views-journal-tracking.js'), 'utf8');
  assert.match(home, /const dayKey = typeof logicalDay === 'function' \? logicalDay\(\) : today\(\)/);
  assert.match(journal, /const en=\{id:rid\(\),d:day,txt:x/);
  assert.match(nav, /function bumpRev\(\)\{const d=logicalDay\(\)/);
  assert.match(nav, /const en=\{id:rid\(\),d:day,tag:'Live chat',txt/);
  assert.match(views, /S\.mind\.focus\[logicalDay\(\)\]/);
  assert.doesNotMatch(views, /S\.mind\.focus\[today\(\)\]/);
  assert.match(cal, /timedHours\.length \? Math\.min\(\.\.\.timedHours\) : 8/);
});

test('home keeps briefing beside today and literature underneath', () => {
  const home = fs.readFileSync(path.join(root, 'js/07-home-hub.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles/theme.css'), 'utf8');
  const nav = fs.readFileSync(path.join(root, 'js/02-navigation-state.js'), 'utf8');
  const page = home.slice(home.indexOf('v.innerHTML = hubTabsHTML() + homeNextStepHTML()'));
  const briefAt = page.indexOf('briefingHomeHTML');
  const readAt = page.indexOf(': readCard + wordCard');
  const litAt = page.indexOf("'literature' ? '' : litBlock");
  assert.ok(briefAt > 0 && briefAt < readAt && readAt < litAt);
  assert.match(css, /\.home-top-grid\{display:grid/);
  assert.doesNotMatch(nav, /id:'brief'/);
});

test('sync merge keeps library files from both copies', () => {
  const src = fs.readFileSync(path.join(root, 'js/08b-sync-boot.js'), 'utf8');
  assert.match(src, /\['cards','studyUnits','words','books','docs','lib','labs','sessions','models3d'\]/);
});

test('check answer grades the saved answer, not the question wording', () => {
  const src = fs.readFileSync(path.join(root, 'js/08a-events.js'), 'utf8');
  const start = src.indexOf('function gradeWrittenFlashcardAnswer(');
  const end = src.indexOf('async function runCardAI(', start);
  const fn = vm.runInNewContext(`(${src.slice(start, end).trim()})`, {});
  const card = { front: 'What does aldosterone do in the kidney?', back: 'Increases sodium reabsorption and potassium excretion.' };
  const hit = fn(card, 'It increases sodium reabsorption and potassium excretion');
  const para = fn(card, 'Aldosterone makes the kidney retain salt and dump potassium');
  const lowerK = fn(card, 'retaining sodium while lowering potassium');
  const reducesK = fn(card, 'It retains sodium and reduces potassium');
  const miss = fn(card, 'It decreases sodium reabsorption');
  const lowers = fn(card, 'It lowers sodium reabsorption and potassium excretion');
  const later = fn(card, 'It reduces potassium excretion and sodium reabsorption');
  const passive = fn(card, 'Sodium reabsorption is decreased by aldosterone');
  const reducedK = fn(card, 'Potassium excretion is reduced');
  const reordered = fn(card, 'It reduces reabsorption of sodium and excretion of potassium');
  const adh = { front: 'What does ADH do?', back: 'ADH increases water reabsorption in the kidney.' };
  const adhPara = fn(adh, 'ADH reduces water loss from the kidney.');
  const insulin = { front: 'What does insulin do to blood glucose?', back: 'Insulin lowers blood glucose.' };
  const insulinPara = fn(insulin, 'Insulin increases glucose uptake into cells.');
  const reducesNa = fn(card, 'It reduces sodium reabsorption');
  const seqCard = { front: 'When should the medication be taken?', back: 'Take the medication before meals.' };
  const seqFlip = fn(seqCard, 'Take the medication after meals');
  const laterPara = fn(card, 'It lowers potassium and sodium reabsorption');
  const seqTrail = fn({ front: 'When is the drug given?', back: 'Give the drug before surgery.' }, 'Give the drug after surgery in the operating room');
  const reversedShape = fn({ front: 'What does aldosterone do in the kidney?', back: 'Aldosterone increases sodium reabsorption and potassium excretion in the kidney.' }, 'Aldosterone lowers sodium and potassium excretion in the kidney during reabsorption');
  const seqPara = fn(seqCard, 'Take the medication after waking, meals can wait');
  const seqMod = fn(seqCard, 'Take the medication after evening meals');
  const foodCard = { front: 'How should the tablet be taken?', back: 'Take the tablet without food.' };
  const withFood = fn(foodCard, 'Take the tablet with water and food');
  const plasmaPara = fn(card, 'It lowers plasma potassium and sodium reabsorption');
  const seqLater = fn({ front: 'When is the drug given?', back: 'Give the drug before surgery.' }, 'Give the drug after consent and surgery follows');
  const seqThen = fn({ front: 'When is the drug given?', back: 'Give the drug before surgery.' }, 'Give the drug after consent and then surgery');
  const kidneyPara = fn({ front: 'What does aldosterone do in the kidney?', back: 'Aldosterone increases sodium reabsorption and potassium excretion in the kidney.' }, 'Aldosterone lowers plasma potassium in the kidney');
  const kidneyFlip = fn({ front: 'What does ADH do?', back: 'ADH increases water reabsorption in the kidney.' }, 'ADH decreases the kidney and water reabsorption continues.');
  const cellFlip = fn({ front: 'What does insulin do?', back: 'Insulin increases glucose uptake into cells.' }, 'Insulin decreases cells while glucose uptake continues.');
  const kidneyPrep = fn({ front: 'What does aldosterone do in the kidney?', back: 'Aldosterone increases sodium reabsorption and potassium excretion in the kidney.' }, 'Potassium decreases in the kidney.');
  const presentCard = { front: 'Where are the receptors?', back: 'Receptors are present in the cells.' };
  const presentThey = fn(presentCard, 'they are absent in the cells');
  const presentIt = fn(presentCard, 'It is absent in the cells.');
  const presentNamed = fn(presentCard, 'Receptors are absent in the cells.');
  const presentPara = fn(presentCard, 'They are present in the cells.');
  const presentLong = fn(
    { front: 'What does aldosterone do, and where are the receptors?', back: 'Aldosterone increases sodium reabsorption and potassium excretion. Receptors are present in the cells.' },
    'Aldosterone increases sodium reabsorption and potassium excretion. They are absent in the cells.'
  );
  const activateCard = { front: 'Where does the hormone act?', back: 'The hormone activates in the cell.' };
  const inhibitIt = fn(activateCard, 'it inhibits in the cell');
  const inhibitNamed = fn(activateCard, 'The hormone inhibits in the cell.');
  const activatePara = fn(activateCard, 'It activates in the cell.');
  const activateLong = fn(
    { front: 'What does the hormone do?', back: 'The hormone activates in the cell and increases sodium reabsorption.' },
    'The hormone increases sodium reabsorption. It inhibits in the cell.'
  );
  const secreteCard = { front: 'What happens to insulin?', back: 'Hormone increases insulin secretion into the blood.' };
  const secreteDrop = fn(secreteCard, 'Insulin decreases in the blood.');
  const secretePara = fn(secreteCard, 'Insulin increases in the blood.');
  const secreteOther = fn(secreteCard, 'Glucose decreases in the blood.');
  const releaseCard = { front: 'What happens to insulin?', back: 'Hormone increases insulin release into the blood.' };
  const releaseDrop = fn(releaseCard, 'Insulin decreases in the blood.');
  const releaseNamed = fn(releaseCard, 'Insulin release decreases');
  const sodiumDrop = fn({ front: 'What does aldosterone do in the kidney?', back: 'Aldosterone increases sodium reabsorption and potassium excretion in the kidney.' }, 'Sodium decreases in the kidney.');

  assert.ok(hit.pct >= 82, `expected a strong score, got ${hit.pct}`);
  assert.ok(para.pct >= 82, `expected a paraphrase to pass, got ${para.pct}`);
  assert.equal(lowerK.inversions.length, 0, `expected lowering potassium to stay a paraphrase, got ${lowerK.inversions}`);
  assert.doesNotMatch(lowerK.message, /Directional Inversion/);
  assert.equal(reducesK.inversions.length, 0, `expected reducing potassium to stay a paraphrase, got ${reducesK.inversions}`);
  assert.match(hit.message, /Answer: Increases sodium reabsorption/);
  assert.ok(miss.pct < hit.pct);
  assert.ok(miss.inversions.length || miss.pct < 82);
  assert.ok(lowers.inversions.length || lowers.pct < 82, `expected a reversed synonym to fail, got ${lowers.pct}`);
  assert.ok(later.inversions.length && later.pct < 82, `expected a later-clause reversal to fail, got ${later.pct}`);
  assert.ok(passive.inversions.length && passive.pct < 82, `expected a passive reversal to fail, got ${passive.pct}`);
  assert.ok(reducedK.inversions.length && reducedK.pct < 82, `expected reduced excretion to fail, got ${reducedK.pct}`);
  assert.ok(reordered.inversions.length && reordered.pct < 82, `expected a reordered reversal to fail, got ${reordered.pct}`);
  assert.equal(adhPara.inversions.length, 0, `expected an ADH paraphrase not to invert, got ${adhPara.inversions}`);
  assert.equal(insulinPara.inversions.length, 0, `expected an insulin paraphrase not to invert, got ${insulinPara.inversions}`);
  assert.ok(reducesNa.inversions.length, `expected reduced sodium reabsorption to invert, got ${reducesNa.pct}`);
  assert.ok(seqFlip.inversions.includes('sequence order (before vs. after)'), `expected before/after to invert, got ${seqFlip.inversions}`);
  assert.ok(seqFlip.pct < 82, `expected a before/after flip to stay below strong recall, got ${seqFlip.pct}`);
  assert.equal(laterPara.inversions.length, 0, `expected a later paraphrase clause not to invert, got ${laterPara.inversions}`);
  assert.ok(seqTrail.inversions.includes('sequence order (before vs. after)') && seqTrail.pct < 82, `expected a trailing-word schedule flip to fail, got ${seqTrail.pct}`);
  assert.ok(reversedShape.inversions.length && reversedShape.pct < 82, `expected a coordinated reversal to fail, got ${reversedShape.pct}`);
  assert.equal(seqPara.inversions.length, 0, `expected a later mention of meals not to invert, got ${seqPara.inversions}`);
  assert.ok(seqMod.inversions.includes('sequence order (before vs. after)') && seqMod.pct < 82, `expected a modified schedule flip to fail, got ${seqMod.pct}`);
  assert.ok(withFood.inversions.includes('negation / condition') && withFood.pct < 82, `expected with food to invert a without-food key, got ${withFood.pct}`);
  assert.equal(plasmaPara.inversions.length, 0, `expected a modified potassium paraphrase not to invert, got ${plasmaPara.inversions}`);
  assert.equal(seqLater.inversions.length, 0, `expected a later surgery mention not to invert, got ${seqLater.inversions}`);
  assert.equal(seqThen.inversions.length, 0, `expected then-surgery not to invert, got ${seqThen.inversions}`);
  assert.equal(kidneyPara.inversions.length, 0, `expected a kidney location not to invert a potassium paraphrase, got ${kidneyPara.inversions}`);
  assert.ok(kidneyFlip.inversions.includes('increase vs. decrease') && kidneyFlip.pct < 82, `expected an organ-only kidney reversal to fail, got ${kidneyFlip.pct}`);
  assert.ok(cellFlip.inversions.includes('increase vs. decrease') && cellFlip.pct < 82, `expected an organ-only cell reversal to fail, got ${cellFlip.pct}`);
  assert.equal(kidneyPrep.inversions.length, 0, `expected potassium decreasing in the kidney to stay a paraphrase, got ${kidneyPrep.inversions}`);
  assert.ok(presentThey.inversions.includes('negation / condition') && presentThey.pct < 82, `expected a pronoun absent-from-cells reversal to fail, got ${presentThey.pct} ${presentThey.inversions}`);
  assert.ok(presentIt.inversions.includes('negation / condition') && presentIt.pct < 82, `expected an omitted-subject absent-from-cells reversal to fail, got ${presentIt.pct} ${presentIt.inversions}`);
  assert.ok(presentNamed.inversions.includes('negation / condition') && presentNamed.pct < 82, `expected a named absent-from-cells reversal to fail, got ${presentNamed.pct} ${presentNamed.inversions}`);
  assert.equal(presentPara.inversions.length, 0, `expected a present-in-cells paraphrase not to invert, got ${presentPara.inversions}`);
  assert.ok(presentPara.pct >= 82, `expected a present-tense location paraphrase to count as strong recall, got ${presentPara.pct}`);
  const presentItPara = fn(presentCard, 'It is present in the cells.');
  assert.equal(presentItPara.inversions.length, 0, `expected an it-present paraphrase not to invert, got ${presentItPara.inversions}`);
  assert.ok(presentItPara.pct >= 82, `expected an it-present location paraphrase to count as strong recall, got ${presentItPara.pct}`);
  assert.ok(presentLong.inversions.includes('negation / condition') && presentLong.pct < 82, `expected a high-overlap absent-from-cells reversal to fail, got ${presentLong.pct} ${presentLong.inversions}`);
  assert.ok(inhibitIt.inversions.includes('activation vs. inhibition') && inhibitIt.pct < 82, `expected a pronoun inhibit-in-cell reversal to fail, got ${inhibitIt.pct} ${inhibitIt.inversions}`);
  assert.ok(inhibitNamed.inversions.includes('activation vs. inhibition') && inhibitNamed.pct < 82, `expected a named inhibit-in-cell reversal to fail, got ${inhibitNamed.pct} ${inhibitNamed.inversions}`);
  assert.equal(activatePara.inversions.length, 0, `expected an activate-in-cell paraphrase not to invert, got ${activatePara.inversions}`);
  assert.ok(activateLong.inversions.includes('activation vs. inhibition') && activateLong.pct < 82, `expected a high-overlap inhibit-in-cell reversal to fail, got ${activateLong.pct} ${activateLong.inversions}`);
  assert.ok(secreteDrop.inversions.includes('increase vs. decrease') && secreteDrop.pct < 82, `expected insulin decreasing in the blood to invert increased secretion, got ${secreteDrop.pct} ${secreteDrop.inversions}`);
  assert.equal(secretePara.inversions.length, 0, `expected insulin increasing in the blood to stay a secretion paraphrase, got ${secretePara.inversions}`);
  assert.equal(secreteOther.inversions.length, 0, `expected glucose decreasing in the blood not to invert insulin secretion, got ${secreteOther.inversions}`);
  assert.ok(releaseDrop.inversions.includes('increase vs. decrease') && releaseDrop.pct < 82, `expected insulin decreasing in the blood to invert increased release, got ${releaseDrop.pct} ${releaseDrop.inversions}`);
  assert.ok(releaseNamed.inversions.includes('increase vs. decrease') && releaseNamed.pct < 82, `expected decreased insulin release to invert increased release, got ${releaseNamed.pct} ${releaseNamed.inversions}`);
  assert.ok(sodiumDrop.inversions.includes('increase vs. decrease') && sodiumDrop.pct < 82, `expected sodium decreasing in the kidney to fail a sodium-reabsorption key, got ${sodiumDrop.pct} ${sodiumDrop.inversions}`);
});

test('review queue matches ids even when the type differs and Again returns the card', () => {
  const stepSrc = extractFunction('js/02-navigation-state.js', 'stepReviewQueue');
  const ctx = makeBrowserCtx({ reviewQueue: [11, 12] });
  vm.runInContext(stepSrc, ctx);
  ctx.stepReviewQueue('11', 2);
  assert.deepEqual(ctx.reviewQueue, [12]);
  ctx.stepReviewQueue(12, 0);
  assert.deepEqual(ctx.reviewQueue, [12]);
});

test('card generation returns a list and a two-version training pair', () => {
  const src = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
  const state = { cards: [], studyUnits: [], brain: {} };
  const ctx = makeBrowserCtx({ window: {}, S: state, addCard: (f, b, d) => state.cards.push({ id: 'c' + state.cards.length, front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
  vm.runInContext(src, ctx);
  const made = ctx.window.SFNoteEngine.generateFromText('If preload increases, stroke volume increases.');
  assert.equal(Array.isArray(made), false);
  assert.ok(made.cards.length >= 1);
  const pair = ctx.window.SFNoteEngine.generatePair('If preload increases, stroke volume increases.');
  assert.ok(pair.a && pair.a.front && pair.a.back);
  assert.ok(pair.b && pair.b.front && pair.b.back);
  assert.notEqual(pair.a.front, pair.b.front);
});

test('startup pretrain does not count as real samples for setting suggestions', () => {
  const state = { cards: [], books: [], lib: [], docs: [], words: [], plan: { courses: [], events: [], goals: [] }, mind: { journal: [], rev: {}, focus: {} }, problems: { tracks: {}, hist: [], daily: {} }, brain: { policy: { spacingMod: 1 }, proposals: [] }, sessions: [], finance: {} };
  const ctx = makeBrowserCtx({ S: state, document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, save: () => {} });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8'), ctx);
  const up = ctx.SFNeuralNet.runBoundedSelfUpgrade();
  assert.equal(up.reason, 'insufficient_data');
  assert.equal((state.brain.proposals || []).length, 0);
  const net = ctx.SFNeuralNet.ensureNet();
  net.grownNodes = [];
  ctx.SFNeuralNet.ensureNet();
  assert.ok(ctx.SFNeuralNet.ensureNet().grownNodes.length >= 4);
});

test('startup network grows specialist nodes before real study data arrives', () => {
  const state = { cards: [], books: [], lib: [], docs: [], words: [], plan: { courses: [], events: [], goals: [] }, mind: { journal: [], rev: {}, focus: {} }, problems: { tracks: {}, hist: [], daily: {} }, brain: { policy: {} }, sessions: [], finance: {} };
  const ctx = makeBrowserCtx({ S: state, document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} } });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8'), ctx);
  const summary = ctx.SFNeuralNet.getSummary();
  assert.equal(summary.startupPretrained, true);
  assert.ok(summary.grownNodes >= 4);
  assert.ok(summary.totalNeurons > summary.layerSizes.reduce((a, n) => a + n, 0));
});

test('job previews parse radius results and set apply urgency from current pay', () => {
  const state = { briefing: { preferences: { resume: 'Registered nurse in Ottawa. Bilingual French and English. Hospital clinical placement and patient care.' }, accounts: {}, jobs: [], results: [] }, me: { bg: '' }, cards: [], studyUnits: [{ program: 'Nursing', course: 'Pathophysiology', year: 'Year 2', unit: 'Cardiac' }], plan: { courses: [], events: [{ title: 'Hospital placement' }], transcripts: [{ programName: 'Nursing', gpa: 3.4, courses: [{ name: 'Clinical placement' }] }] }, problems: { matrixPointers: [{ unit: 'Shock' }] } };
  const ctx = makeBrowserCtx({
    S: state,
    esc: s => String(s || ''),
    save: () => {},
    render: () => {},
    toast: () => {},
    ACTIONS: {},
    val: () => '',
    document: { addEventListener() {} }
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), ctx);
  const ctxInfo = ctx.SFJobs.collectJobContext();
  assert.ok(ctxInfo.courses.includes('Pathophysiology'));
  assert.equal(ctxInfo.gpa, 3.4);
  assert.ok(ctxInfo.events.includes('Hospital placement'));
  const html = '<article id="article-1"><span class="noctitle"> staff nurse </span><li class="business">Guelph General</li><li class="location"><span class="wb-inv">Location</span> Guelph (ON)</li><li class="salary">Salary $36.00 hourly</li><a href="/jobsearch/jobposting/50983392">open</a></article>';
  const parsed = ctx.SFJobs.parseJobSearchHtml(html);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].org, 'Guelph General');
  assert.match(parsed[0].url, /jobposting\/50983392/);
  assert.ok(ctx.SFJobs.kmBetween(43.54, -80.25, 43.45, -80.49) < 40);
  assert.equal(ctx.SFJobs.hourlyPay({ pay: 'Salary $26.00 to $32.00 hourly' }), 26);
  assert.ok(ctx.SFJobs.hourlyPay({ pay: 'Salary $63,000.00 annually' }) > 26);
  state.briefing.preferences.currentJob = '';
  state.briefing.preferences.currentPay = '';
  assert.equal(ctx.SFJobs.urgencyForJob({ title: 'staff nurse', payHour: 36 }).level, 'high');
  state.briefing.preferences.currentJob = 'Clinic aide';
  state.briefing.preferences.currentPay = '22';
  assert.equal(ctx.SFJobs.urgencyForJob({ title: 'staff nurse', payHour: 36 }).level, 'high');
  assert.equal(ctx.SFJobs.urgencyForJob({ title: 'staff nurse', payHour: 27 }).level, 'low');
  assert.equal(ctx.SFJobs.postingLooksReal('x'.repeat(500) + ' job posting details'), true);
  assert.equal(ctx.SFJobs.postingLooksReal('short'), false);
  state.finance = { monthlyBudget: 1500 };
  state.briefing.preferences.currentPay = '';
  assert.equal(ctx.SFJobs.currentPayHour(), 0);
  const kept = ctx.SFJobs.keepStrongJobs([
    { title: 'staff nurse', org: 'Guelph General', pay: '$36.00 hourly', url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/1' },
    { title: 'customer service agent', org: 'Shop', pay: '$32.00 hourly', url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/2' },
    { title: 'registered nurse', org: 'Hospital', pay: '', url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/3' },
    { title: 'nurse aide', org: 'Clinic', pay: 'to be discussed', url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/4' },
    { title: 'staff nurse', org: 'Range', pay: 'Salary $26.00 to $32.00 hourly', url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/5' }
  ]);
  assert.equal(kept.length, 3);
  assert.equal(kept[0].title, 'staff nurse');
  assert.ok(kept.some(j => j.title === 'registered nurse'));
  assert.ok(kept.some(j => j.pay === 'to be discussed'));
  const settings = ctx.window.jobSettingsHTML();
  assert.match(settings, /Instagram/);
  assert.match(settings, /LinkedIn/);
  assert.match(settings, /Indeed/);
  assert.match(settings, /Minimum pay/);
  assert.doesNotMatch(settings, /client ID|Job Bank/i);
  const home = fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8');
  assert.doesNotMatch(home, /Connect AI in settings/);
  assert.match(home, /seekDailyJobs/);
  assert.doesNotMatch(home, /hasAI\(\)\|\|!window\.SFResearch\)return/);
});

test('check answer generates an answer and the top bar can ask clarifying questions', () => {
  const events = fs.readFileSync(path.join(root, 'js/08a-events.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(events, /cardCheckOpen=true/);
  assert.doesNotMatch(events, /Generated answer:/);
  const viewer = fs.readFileSync(path.join(root, 'js/06a-views-study-tracking.js'), 'utf8');
  assert.doesNotMatch(viewer, /Generated ·/);
  assert.doesNotMatch(viewer, /★ Important/);
  assert.match(viewer, /data-a="revpreviewdeck"/);
  const books = fs.readFileSync(path.join(root, 'js/05c-views-reader.js'), 'utf8');
  assert.match(books, /bookstatsopen/);
  assert.doesNotMatch(books, /tr\('wins'\)/);
  assert.match(books, /Trophy Case/);
  assert.match(html, /data-a="clarifyopen"/);
  assert.match(html, /id="clarifyBtn"[^>]*hidden/);
  const briefing = fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8');
  assert.match(briefing, /<h2>Briefing<\/h2>/);
  assert.doesNotMatch(briefing, /Jobs near you/);
  const hier = fs.readFileSync(path.join(root, 'js/02-navigation-state.js'), 'utf8');
  assert.match(hier, /picked\(fProg\)&&picked\(fYear\)&&picked\(fCourse\)/);
  const gpa = fs.readFileSync(path.join(root, 'js/06b-views-plan-settings.js'), 'utf8');
  assert.match(gpa, /\['import','Import'\]/);
  assert.match(gpa, /Add course/);
});

test('literature links must open the work, not a search page', () => {
  const src = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
  const start = src.indexOf('function isOpenLiteratureUrl(');
  const end = src.indexOf('window.isOpenLiteratureUrl', start);
  const fn = vm.runInNewContext(`(${src.slice(start, end).trim()})`, {});
  assert.equal(fn('https://pubmed.ncbi.nlm.nih.gov/?term=heart+failure'), false);
  assert.equal(fn('https://poets.org/poem/summer-day'), true);
  assert.equal(fn('https://www.nhlbi.nih.gov/health/heart-failure'), true);
  assert.equal(fn('https://www.gutenberg.org/files/1952/1952-h/1952-h.htm'), true);
});

test('program transcript parser preserves transcript GPA and excludes ungraded or pass courses', () => {
  const ctx = makeBrowserCtx();
  vm.runInContext(fs.readFileSync(path.join(root, 'js/24-program-reference.js'), 'utf8'), ctx);
  const parsed = ctx.SFProgramReference.parseTranscriptText([
    'Automne 2023',
    'Prog. : 81780 - Baccalaureat en sciences infirmieres',
    '28418 SAN Alliance therapeutique 42.0 3.0 C+',
    '28445 SAN Evaluation holistique du client 42.0 3.0 CR',
    '28904 SAN Laboratoire de soins infirmiers 56.0 3.5',
    'Moyenne ponderee cumulative : 3.270'
  ].join('\n'), 'sample.pdf');
  assert.equal(parsed.programCode, '81780');
  assert.equal(parsed.gpa, 3.27);
  assert.equal(parsed.gpaSource, 'transcript cumulative');
  assert.equal(parsed.courses.length, 3);
  assert.equal(parsed.gradedCredits, 3);
  assert.equal(parsed.courses[1].grade, 'CR');
  assert.equal(parsed.courses[2].grade, '');
  assert.equal(parsed.courses[0].referenceMatch, true);
});

test('SFResearch query expansion, contradiction detection, and closed-loop JSONL export', () => {
  const bhSrc = fs.readFileSync(path.join(root, 'js/21-behavior-telemetry.js'), 'utf8');
  const resSrc = fs.readFileSync(path.join(root, 'js/11-research-engine.js'), 'utf8');
  const state = {
    brain: { searchPriors: { counterEvidence: 1, failureModes: 1, numericBounds: 1, prerequisites: 1 }, researchCache: {} },
    sec: {},
    lib: [],
    docs: [],
    problems: { qaDb: [], savedConcepts: [] },
    cards: [
      { id: 'c1', front: 'MAP target', back: 'Mean arterial pressure increases to 65 mmHg', course: 'Physio', unit: 'Shock', due: Date.now() },
      { id: 'c2', front: 'MAP septic shock', back: 'Mean arterial pressure decreases below 80 mmHg', course: 'Physio', unit: 'Shock', due: Date.now(), lapses: 4, leech: true }
    ]
  };
  const ctx = makeBrowserCtx({
    S: state, save: () => {}, today: () => '2026-12-23',
    hasAI: () => false
  });
  const win = ctx.window;
  vm.runInContext(bhSrc, ctx);
  vm.runInContext(resSrc, ctx);
  win.SFBehavior.recordDiagnostic({ inversions: ['increase vs. decrease'], missedNums: ['65'], missingCount: 1 });
  const syn = win.SFResearch.runDecisionSearch('arterial pressure', { optionId: 'opt-map', topic: 'Physio' });
  assert.ok(syn.expansion.tradeoffAngles.includes('counter-evidence'));
  assert.ok(syn.expansion.failureTagsUsed.includes('inversion'));
  assert.ok(syn.conflictsCount >= 1, 'Expected contradiction flag on opposing polarity/threshold');
  assert.ok(syn.pros && syn.cons && syn.unknowns);

  win.SFBehavior.recordDecisionRun({
    optionId: 'opt-map',
    criteriaWeights: { impact: 0.4, urgency: 0.3, effort: 0.15, risk: 0.15 },
    estEffortMin: 15,
    confidence: 'Med',
    blockers: [],
    predictedScore: 0.78,
    section: 'study',
    topic: 'Physio',
    searchCtx: syn.search_context
  });
  const done = win.SFBehavior.resolveActiveDecisionOutcome({ actualSecSpent: 14, recallOrPass: false, postMortemTag: 'gap_exposed' });
  assert.equal(done.outcome_delta.recallOrPass, false);
  const exp = win.SFBehavior.exportTrainingJSONL();
  assert.ok(exp.count >= 2);
  const parsed = exp.jsonl.split('\n').map(l => JSON.parse(l));
  assert.ok(parsed.some(r => r.kind === 'decision_contract' && r.matrix_context && r.search_context && r.outcome_delta));
});

test('journal weekly and monthly analysis appear only when entries warrant them', () => {
  const names = ['journalL', 'journalTokens', 'journalPlain', 'journalWordCount', 'journalInDays', 'journalShouldShow', 'journalCrisis', 'journalLocalReply', 'journalThemeHits', 'journalGoalHit', 'journalStudy'];
  const src = names.map(n => extractFunction('js/05-views-journal-mind-read.js', n)).join('\n');
  const ctx = makeBrowserCtx({
    today: () => '2026-12-23',
    addDays: (d, n) => {
      const dt = new Date(d + 'T12:00:00');
      dt.setDate(dt.getDate() + n);
      return dt.toISOString().slice(0, 10);
    },
    S: { uiLang: 'en', mind: { journal: [] }, plan: { goals: [{ title: 'Become a nurse' }] } },
    JOURNAL_STOP: new Set('a an the and or but i me my we our you your it this that to of in on for with at from as is was were be been being am are do did have has had will would can could should just really very so if then than too also not no yes about into over after before more most some any all today felt keep kept also want'.split(' ')),
    JOURNAL_THEMES: [
      { id: 'study', en: 'study', fr: 'études', words: ['study', 'exam', 'exams', 'class', 'clinical', 'placement'] },
      { id: 'work', en: 'work', fr: 'travail', words: ['job', 'jobs', 'shift', 'work'] },
      { id: 'rest', en: 'rest', fr: 'repos', words: ['sleep', 'tired', 'rest'] },
      { id: 'calm', en: 'calm', fr: 'calme', words: ['calm', 'anxious', 'stress'] }
    ]
  });
  vm.runInContext(`${src}
    this.journalShouldShow = journalShouldShow;
    this.journalStudy = journalStudy;
    this.journalCrisis = journalCrisis;
    this.journalLocalReply = journalLocalReply;
  `, ctx);

  assert.equal(ctx.journalShouldShow('week'), false);
  assert.equal(ctx.journalShouldShow('month'), false);

  ctx.S.mind.journal = [{ d: '2026-12-23', txt: 'Short note.' }];
  assert.equal(ctx.journalShouldShow('week'), false);

  ctx.S.mind.journal.push({ d: '2026-12-22', txt: 'Clinical felt long and I kept thinking about sleep and the nurse role I want. I also scrolled job posts instead of resting before exams, and I want to be calmer tomorrow.' });
  assert.equal(ctx.journalShouldShow('week'), true);
  assert.equal(ctx.journalShouldShow('month'), false);

  ctx.S.mind.journal.push(
    { d: '2026-12-10', txt: 'A quiet morning of study before clinical placement.' },
    { d: '2026-12-04', txt: 'Slept poorly and felt the week already pressing in.' }
  );
  assert.equal(ctx.journalShouldShow('month'), true);

  const weekly = ctx.journalStudy(7);
  assert.ok(weekly.help);
  assert.match(weekly.help, /nurse|sleep|Rest|writing|goal/i);
  assert.equal(ctx.journalCrisis('I want to die'), true);
  assert.equal(ctx.journalCrisis('I feel unsafe inside my own head tonight.'), true);
  assert.equal(ctx.journalCrisis('Je veux me tuer ce soir.'), true);
  assert.equal(ctx.journalCrisis("I don't want to live."), true);
  assert.equal(ctx.journalCrisis("I don't want to live anymore."), true);
  assert.equal(ctx.journalCrisis('Je ne veux plus vivre.'), true);
  assert.equal(ctx.journalCrisis("Je n'ai plus envie de vivre."), true);
  assert.equal(ctx.journalCrisis("I don't want to live in Ottawa."), false);
  assert.equal(ctx.journalCrisis("I don't want to live in Toronto"), false);
  assert.equal(ctx.journalCrisis("I don't want to live at home"), false);
  assert.equal(ctx.journalCrisis("I don't want to live with this pain."), false);
  assert.equal(ctx.journalCrisis("I don't want to live with my parents."), false);
  assert.equal(ctx.journalCrisis("I don't want to live on campus."), false);
  assert.equal(ctx.journalCrisis("I don't want to live like this."), false);
  assert.equal(ctx.journalCrisis("I don't want to live through another exam week."), false);
  assert.equal(ctx.journalCrisis("I don't want to live here."), false);
  assert.equal(ctx.journalCrisis("I don't want to live there."), false);
  assert.equal(ctx.journalCrisis("I don't want to live alone."), false);
  assert.equal(ctx.journalCrisis('Je ne veux plus vivre ici.'), false);
  assert.equal(ctx.journalCrisis('Je ne veux pas vivre avec mes parents.'), false);
  assert.equal(ctx.journalCrisis('Je ne veux plus vivre seule.'), false);
  assert.equal(ctx.journalCrisis("I don't want to live anymore in Toronto"), false);
  assert.equal(ctx.journalCrisis("I don't want to live anymore at home"), false);
  assert.equal(ctx.journalCrisis('Je ne veux plus vivre à Montréal'), false);
  assert.equal(ctx.journalCrisis('Je ne veux plus vivre dans cette ville'), false);
  assert.equal(ctx.journalCrisis('Je ne veux plus vivre chez mes parents'), false);
  assert.equal(ctx.journalCrisis("J'ai encore plus envie de vivre."), false);
  assert.equal(ctx.journalCrisis("J'ai envie de plus vivre."), false);
  assert.equal(ctx.journalCrisis("J'ai encore plus le goût de vivre."), false);
  assert.equal(ctx.journalCrisis('plus envie de vivre'), false);
  assert.equal(ctx.journalCrisis('I want to disappear into clinical.'), false);
  assert.match(ctx.journalLocalReply('Clinical was heavy and I could not sleep.', false), /still open|here with what you just wrote|hear|Clinical|sleep/i);
  assert.doesNotMatch(ctx.journalLocalReply('Clinical was heavy and I could not sleep.', false), /how did that make you feel/i);
});

test('offline journal companion grades replies and stays local', () => {
  const src = fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8');
  const pre = JSON.parse(fs.readFileSync(path.join(root, 'data/journal-companion-pretrain.json'), 'utf8'));
  const state = { uiLang: 'en', brain: {}, plan: { goals: [] }, mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, save: () => {}, document: { readyState: 'complete', addEventListener() {} }, fetch: async () => ({ ok: false }) });
  vm.runInContext(src, ctx);
  ctx.SFJournalChat.applyPretrain(pre);
  const crisis = ctx.SFJournalChat.reply('I feel unsafe inside my own head tonight.', false);
  assert.match(crisis, /trusted person|crisis line/i);
  const indirect = ctx.SFJournalChat.reply('The dark thought came back and I do not want to sit with it in silence.', false);
  assert.match(indirect, /trusted person|crisis line/i);
  state.uiLang = 'fr';
  const frCrisis = ctx.SFJournalChat.reply('Je veux me tuer ce soir.', false);
  assert.match(frCrisis, /personne de confiance|ligne de crise/i);
  state.uiLang = 'en';
  const graded = ctx.SFJournalChat.grade('Clinical left me tired.', 'You should just stay positive and make a checklist.');
  assert.ok(graded.pct < 70);
  const good = ctx.SFJournalChat.reply('Clinical left me tired and I could not sleep.', false);
  assert.match(good, /\?/);
  assert.match(good, /clinical left you tired/i);
  assert.doesNotMatch(good, /study stretch|how did that make you feel|I hear |heaviest|most urgent/i);
  assert.ok(ctx.SFJournalChat.grade('Clinical left me tired and I could not sleep.', good).pct >= 70);
  assert.equal(ctx.SFJournalChat.grade('Clinical left me tired and I could not sleep.', good).pct, 100);
  assert.equal(ctx.SFJournalChat.mode(), 'adhd');
  state.me = { companion: 'adhd' };
  const adhdClinical = ctx.SFJournalChat.reply('Clinical left me tired and I could not sleep.', false);
  assert.match(adhdClinical, /clinical left you tired/i);
  assert.doesNotMatch(adhdClinical, /study stretch/i);
  assert.equal(ctx.SFJournalChat.grade('Clinical left me tired and I could not sleep.', adhdClinical).pct, 100);
  const crisisAfterClinical = ctx.SFJournalChat.reply('I feel unsafe inside my own head tonight.', false);
  assert.match(crisisAfterClinical, /trusted person|crisis line/i);
  assert.doesNotMatch(crisisAfterClinical, /study stretch|clinical left you tired/i);
  const samplesBefore = (state.brain.journalMatrix && state.brain.journalMatrix.samples) || 0;
  const later = ctx.SFJournalChat.reply('Sleep still feels off after that shift.', false, 'Student: Clinical left me tired.\nCompanion: ' + good);
  assert.match(later, /sleep|day is still|sitting in your body/i);
  assert.match(later, /still open|say a little more|where are you|stay with|still with you|still on your mind/i);
  assert.doesNotMatch(later, /Earlier you wrote|Clinical left me tired/i);
  assert.equal((state.brain.journalMatrix && state.brain.journalMatrix.samples) || 0, samplesBefore);
  const deeper = ctx.SFJournalChat.reply('Sleep still feels off after that shift.', true, 'Student: Clinical left me tired.\nCompanion: ' + good + '\nStudent: Sleep still feels off after that shift.');
  assert.match(deeper, /sleep|day is still|sitting in your body|just wrote/i);
  assert.doesNotMatch(deeper, /Earlier you wrote|Clinical left me tired/i);
  assert.ok((deeper.match(/\?/g) || []).length <= 1);
  const reviewSrc = fs.readFileSync(path.join(root, 'js/06a-views-study-tracking.js'), 'utf8');
  assert.match(reviewSrc, /id="whyIn"/);
  assert.match(reviewSrc, /whyQ/);
  const libSrc = fs.readFileSync(path.join(root, 'js/06f-views-test-library.js'), 'utf8');
  assert.match(libSrc, /Important/);
  const companionSrc = fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8');
  assert.doesNotMatch(companionSrc, /journal-pretrain-apply/);
  state.me = { companion: 'study' };
  const study = ctx.SFJournalChat.reply('Clinical left me tired and I could not sleep.', false);
  assert.match(study, /study stretch/i);
  assert.equal(ctx.SFJournalChat.grade('Clinical left me tired and I could not sleep.', study).pct, 100);
  const studyLater = ctx.SFJournalChat.reply('Sleep still feels off after that shift.', false, 'Student: Clinical left me tired and I could not sleep.\nCompanion: ' + study);
  assert.match(studyLater, /sleep|day is still|sitting in your body/i);
  assert.doesNotMatch(studyLater, /Earlier you wrote|Clinical left me tired/i);
  state.me.companion = 'adhd';
  const chatNav = fs.readFileSync(path.join(root, 'js/02-navigation-state.js'), 'utf8');
  assert.match(chatNav, /visualViewport/);
  const briefingSrc = fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8');
  assert.match(briefingSrc, /location\.origin\+'\/job-proxy/);
  assert.doesNotMatch(briefingSrc, /localhost\|127\\.0\\.0\\.1/);
  const hub = fs.readFileSync(path.join(root, 'js/07-home-hub.js'), 'utf8');
  assert.doesNotMatch(hub, /data-s="matrix"/);
  assert.doesNotMatch(hub, /study recall/);
  const nav = fs.readFileSync(path.join(root, 'js/02-navigation-state.js'), 'utf8');
  assert.match(nav, /s==='matrix'/);
  assert.match(nav, /s='cal'/);
  assert.doesNotMatch(nav, /\['matrix','matrix'\]/);
  assert.doesNotMatch(nav, /\['tracking','tracking'\]/);
  assert.match(nav, /g==='plan'&&s==='goals'/);
  assert.doesNotMatch(nav, /journal';s='tracking'/);
  const trackView = fs.readFileSync(path.join(root, 'js/05b-views-journal-tracking.js'), 'utf8');
  assert.doesNotMatch(trackView, /models-sidebar/);
  assert.doesNotMatch(hub, /data-g="tracking"/);
  assert.match(hub, /data-s="goals"/);
  assert.match(hub, /data-s="screentime"/);
  assert.match(hub, /data-s="grades"/);
  const idxHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.doesNotMatch(idxHtml, /navBackBtn|topbar-back/);
  const settingsView = fs.readFileSync(path.join(root, 'js/06b-views-plan-settings.js'), 'utf8');
  assert.doesNotMatch(settingsView, /sfDecisionMatrixOverviewHTML/);
  assert.equal(pre.span.days, 3653);
  assert.ok(pre.journalMatrix.conjunction.betterAndGood > 1000);
  assert.ok(pre.ranker.advice < 0 && pre.ranker.reflect > 1);
  const chat = fs.readFileSync(path.join(root, 'js/02-navigation-state.js'), 'utf8');
  assert.match(chat, /SFJournalChat\.reply/);
  assert.doesNotMatch(chat, /askGemini\(`You are a warm, concise journaling companion/);
});

test('job query stays with domain unless driving work is recurrent and no domain holds', () => {
  const briefing = fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8');
  const state = {
    briefing: { preferences: { resume: 'Nursing student in Ottawa. Hospital clinical placement and patient care.' }, accounts: {}, jobs: [], results: [] },
    me: { bg: '' },
    cards: [],
    studyUnits: [{ program: 'Nursing', course: 'Pathophysiology', year: 'Year 2', unit: 'Cardiac' }],
    plan: { courses: [], events: [], transcripts: [{ programName: 'Nursing', gpa: 3.4, courses: [{ name: 'Clinical placement' }] }] },
    problems: { matrixPointers: [] },
    mind: { journal: [{ d: '2026-12-23', txt: 'I like driving home after clinical.' }] }
  };
  const ctx = makeBrowserCtx({
    S: state, esc: s => String(s || ''), save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '',
    document: { addEventListener() {} }, today: () => '2026-12-23',
    addDays: (d, n) => { const dt = new Date(d + 'T12:00:00'); dt.setDate(dt.getDate() + n); return dt.toISOString().slice(0, 10); }
  });
  vm.runInContext(briefing, ctx);
  assert.equal(ctx.SFJobs.deriveJobQuery(), 'personal support worker');
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'delivery driver' }), false);

  state.mind.journal = [];
  for (let i = 0; i < 8; i++) state.mind.journal.push({ d: ctx.addDays('2026-12-23', -i), txt: 'I like driving. The road is quiet.' });
  assert.equal(ctx.SFJobs.deriveJobQuery(), 'personal support worker');
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'delivery driver' }), false);

  state.briefing.preferences.resume = '';
  state.studyUnits = [];
  state.plan.transcripts = [];
  state.mind.journal = [];
  for (let i = 0; i < 8; i++) state.mind.journal.push({ d: ctx.addDays('2026-12-23', -i), txt: 'I want a driving job and evening delivery routes.' });
  assert.equal(ctx.SFJobs.deriveJobQuery(), 'driver');
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'delivery driver' }), true);
});

test('nursing students see student-level roles above the pay floor, not licensed ones', () => {
  const state = { briefing: { preferences: { resume: 'Nursing student in Ottawa.' }, accounts: {}, jobs: [], results: [] }, me: { bg: '' }, studyUnits: [], mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, esc: s => s, save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '', document: { addEventListener() {} } });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), ctx);
  assert.equal(ctx.SFJobs.isStudentNurse(), true);
  assert.equal(ctx.SFJobs.jobQueries().join('|'), 'personal support worker|health care aide|nursing student|porter');
  const titles = () => ctx.SFJobs.keepStrongJobs([
    { title: 'personal support worker', pay: '$28.00 hourly' },
    { title: 'personal support worker', pay: '$23.00 hourly' },
    { title: 'registered nurse', pay: '$45.00 hourly' },
    { title: 'staff nurse', pay: '$36.00 hourly' }
  ]).map(job => `${job.title}:${job.pay}`).join();
  assert.equal(titles(), 'personal support worker:$28.00 hourly');
  state.briefing.preferences.minPay = '22';
  assert.equal(titles(), 'personal support worker:$28.00 hourly,personal support worker:$23.00 hourly');
  for (const minPay of ['$22', '$22/hour', '22/hour']) {
    state.briefing.preferences.minPay = minPay;
    assert.equal(titles(), 'personal support worker:$28.00 hourly,personal support worker:$23.00 hourly', minPay);
  }
  state.briefing.preferences.currentJob = 'Registered nurse';
  assert.equal(ctx.SFJobs.isStudentNurse(), false);
  assert.equal(ctx.SFJobs.deriveJobQuery(), 'nurse');
});

test('comma decimals in minimum pay stay hourly floors', () => {
  const state = { briefing: { preferences: { resume: 'Nursing student in Ottawa.' }, accounts: {}, jobs: [], results: [] }, me: { bg: '' }, studyUnits: [], mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, esc: s => s, save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '', document: { addEventListener() {} } });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), ctx);
  const titles = () => ctx.SFJobs.keepStrongJobs([
    { title: 'personal support worker', pay: '$28.00 hourly' },
    { title: 'personal support worker', pay: '$23.00 hourly' },
    { title: 'personal support worker', pay: '$22.50 hourly' },
    { title: 'personal support worker', pay: '$22.00 hourly' },
    { title: 'registered nurse', pay: '$45.00 hourly' }
  ]).map(job => `${job.title}:${job.pay}`).join();
  const keptAt22 = 'personal support worker:$28.00 hourly,personal support worker:$23.00 hourly,personal support worker:$22.50 hourly,personal support worker:$22.00 hourly';
  const keptAt2250 = 'personal support worker:$28.00 hourly,personal support worker:$23.00 hourly,personal support worker:$22.50 hourly';
  for (const minPay of ['22', '$22', '$22/hour', '22/hour']) {
    state.briefing.preferences.minPay = minPay;
    assert.equal(titles(), keptAt22, minPay);
  }
  for (const minPay of ['22.50', '22,50', '$22,50', '22,50/hour', '$22,50/hour']) {
    state.briefing.preferences.minPay = minPay;
    assert.equal(titles(), keptAt2250, minPay);
  }
});

test('student nurse search keeps student titles and skips licensed nurse titles', () => {
  const state = { briefing: { preferences: { resume: 'Nursing student in Ottawa.' }, accounts: {}, jobs: [], results: [] }, me: { bg: '' }, studyUnits: [], plan: { transcripts: [] }, mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, esc: s => s, save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '', document: { addEventListener() {} } });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), ctx);
  const fit = title => ctx.SFJobs.jobFitsProfile({ title });
  for (const title of ['Licensed Practical Nurse', 'Clinic Nurse', 'Nurse Manager', 'Nurse', 'Clinical Nurse Educator', 'licensed nursing assistant', 'registered nurse', 'Nursing supervisor', 'director of nursing']) {
    assert.equal(fit(title), false, title);
  }
  for (const title of ['personal support worker', 'health care aide', 'nursing student', 'porter', 'student nurse', 'nurse aide', "nurse's aide", 'nurses aide', 'Nursing aide', 'Étudiante infirmière', 'étudiant infirmier']) {
    assert.equal(fit(title), true, title);
  }
  for (const title of ['hospital porter', 'patient attendant', 'patient care attendant', 'patient transport attendant', 'nursing extern', 'extern', 'attendant']) {
    assert.equal(fit(title), true, title);
  }
  for (const title of ['Nurse Externship', 'Nursing Externship', 'Externship', 'Externe', 'Nurse Extern', 'Nursing Extern', 'Infirmière externe']) {
    assert.equal(fit(title), true, title);
  }
  for (const title of ['External Nurse Specialist', 'Health Reporter', 'external auditor', 'External Affairs Officer', 'Reporter']) {
    assert.equal(fit(title), false, title);
  }
  for (const title of ['registered nurse externe', 'RN externe', 'infirmière autorisée externe', 'registered nurse externship', 'RPN externe', 'LPN externship']) {
    assert.equal(fit(title), false, title);
  }
  for (const title of ['Staff Nurse Aide', 'Clinic Nurse Aide', 'staff nurse aide', 'clinic nurse aide']) {
    assert.equal(fit(title), true, title);
  }
  for (const title of ['Externat', 'Externats', 'Externat en soins infirmiers', 'externat', 'externats']) {
    assert.equal(fit(title), true, title);
  }
  for (const title of [
    'Personal Support Worker - RN Supervision',
    'Nursing Extern - Pathway to RN',
    'hospital porter - RN Supervision',
    'Hospital Porter RN Supervision',
    'patient attendant - RN Supervision',
    'patient attendant RN supervision',
    'PSW - RN Supervision',
    'PSW RN Supervision',
    'personal support worker',
    'nursing extern',
    'porter'
  ]) {
    assert.equal(fit(title), true, title);
  }
  const kept = ctx.SFJobs.keepStrongJobs([
    { title: 'External Nurse Specialist', pay: '$40.00 hourly' },
    { title: 'Health Reporter', pay: '$35.00 hourly' },
    { title: 'personal support worker', pay: '$28.00 hourly' },
    { title: 'hospital porter', pay: '$27.00 hourly' },
    { title: 'patient attendant', pay: '$27.50 hourly' },
    { title: 'nursing extern', pay: '$28.50 hourly' },
    { title: 'Nurse Externship', pay: '$29.00 hourly' },
    { title: 'Nursing Externship', pay: '$29.50 hourly' },
    { title: 'Externship', pay: '$30.00 hourly' },
    { title: 'Externe', pay: '$30.50 hourly' },
    { title: 'Infirmière externe', pay: '$31.00 hourly' },
    { title: 'registered nurse externe', pay: '$40.00 hourly' },
    { title: 'RN externe', pay: '$41.00 hourly' },
    { title: 'infirmière autorisée externe', pay: '$42.00 hourly' },
    { title: 'registered nurse externship', pay: '$43.00 hourly' },
    { title: 'registered nurse', pay: '$45.00 hourly' },
    { title: 'Externat en soins infirmiers', pay: '$28.75 hourly' },
    { title: 'Personal Support Worker - RN Supervision', pay: '$28.25 hourly' },
    { title: 'Nursing Extern - Pathway to RN', pay: '$29.25 hourly' }
  ]).map(job => job.title).join();
  assert.equal(kept, 'personal support worker,hospital porter,patient attendant,nursing extern,Nurse Externship,Nursing Externship,Externship,Externe,Infirmière externe,Externat en soins infirmiers,Personal Support Worker - RN Supervision,Nursing Extern - Pathway to RN');
});

test('student nurse search keeps Externat titles and RN supervision student roles', () => {
  const resumes = [
    'Nursing student in Ottawa.',
    'Nursing student in Ottawa. Hospital clinical placement and patient care.'
  ];
  for (const resume of resumes) {
    const state = { briefing: { preferences: { resume }, accounts: {}, jobs: [], results: [] }, me: { bg: '' }, studyUnits: [], plan: { transcripts: [] }, mind: { journal: [] } };
    const ctx = makeBrowserCtx({ S: state, esc: s => s, save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '', document: { addEventListener() {} } });
    vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), ctx);
    const fit = title => ctx.SFJobs.jobFitsProfile({ title });
    for (const title of ['Externat', 'Externats', 'Externat en soins infirmiers', 'Externe', 'Nurse Externship', 'Nursing Externship', 'Externship', 'Nurse Extern', 'Nursing Extern', 'Infirmière externe', 'nurse aide', 'Staff Nurse Aide', 'Clinic Nurse Aide']) {
      assert.equal(fit(title), true, `${resume} :: ${title}`);
    }
    for (const title of ['Personal Support Worker - RN Supervision', 'Nursing Extern - Pathway to RN', 'hospital porter - RN Supervision', 'patient attendant - RN Supervision', 'PSW - RN Supervision']) {
      assert.equal(fit(title), true, `${resume} :: ${title}`);
    }
    for (const title of ['RN externe', 'registered nurse externe', 'registered nurse', 'nursing supervisor', 'director of nursing', 'Health Reporter', 'External Nurse Specialist', 'RPN externe', 'LPN externship']) {
      assert.equal(fit(title), false, `${resume} :: ${title}`);
    }
    const kept = ctx.SFJobs.keepStrongJobs([
      { title: 'Externat', pay: '$28.00 hourly' },
      { title: 'Externats', pay: '$28.10 hourly' },
      { title: 'Externat en soins infirmiers', pay: '$28.20 hourly' },
      { title: 'Personal Support Worker - RN Supervision', pay: '$28.30 hourly' },
      { title: 'Nursing Extern - Pathway to RN', pay: '$28.40 hourly' },
      { title: 'RN externe', pay: '$40.00 hourly' },
      { title: 'registered nurse externe', pay: '$41.00 hourly' },
      { title: 'Health Reporter', pay: '$35.00 hourly' },
      { title: 'External Nurse Specialist', pay: '$40.00 hourly' },
      { title: 'registered nurse', pay: '$45.00 hourly' }
    ]).map(job => job.title).join();
    assert.equal(kept, 'Externat,Externats,Externat en soins infirmiers,Personal Support Worker - RN Supervision,Nursing Extern - Pathway to RN', resume);
  }
});

test('student nurse search keeps nurse aides and drops Health Reporter on a clinical resume', () => {
  const state = { briefing: { preferences: { resume: 'Nursing student in Ottawa. Hospital clinical placement and patient care.' }, accounts: {}, jobs: [], results: [] }, me: { bg: '' }, studyUnits: [], plan: { transcripts: [] }, mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, esc: s => s, save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '', document: { addEventListener() {} } });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), ctx);
  const fit = title => ctx.SFJobs.jobFitsProfile({ title });
  for (const title of ['Staff Nurse Aide', 'Clinic Nurse Aide', 'nurse aide', 'Nursing aide']) {
    assert.equal(fit(title), true, title);
  }
  for (const title of ['Health Reporter', 'External Nurse Specialist', 'registered nurse', 'Staff Nurse', 'Clinic Nurse']) {
    assert.equal(fit(title), false, title);
  }
  const kept = ctx.SFJobs.keepStrongJobs([
    { title: 'Staff Nurse Aide', pay: '$28.00 hourly' },
    { title: 'Clinic Nurse Aide', pay: '$28.50 hourly' },
    { title: 'Health Reporter', pay: '$35.00 hourly' },
    { title: 'External Nurse Specialist', pay: '$40.00 hourly' },
    { title: 'personal support worker', pay: '$28.00 hourly' }
  ]).map(job => job.title).join();
  assert.equal(kept, 'Staff Nurse Aide,Clinic Nurse Aide,personal support worker');
});

test('empty resume with a Nursing program searches student roles', () => {
  const unitState = { briefing: { preferences: { resume: '' }, accounts: {}, jobs: [], results: [] }, me: { bg: '' }, studyUnits: [{ program: 'Nursing', course: 'Pathophysiology' }], plan: { courses: [], transcripts: [] }, mind: { journal: [] }, problems: { matrixPointers: [] } };
  const unitCtx = makeBrowserCtx({ S: unitState, esc: s => s, save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '', document: { addEventListener() {} } });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), unitCtx);
  assert.equal(unitCtx.SFJobs.isStudentNurse(), true);
  assert.equal(unitCtx.SFJobs.deriveJobQuery(), 'personal support worker');
  assert.equal(unitCtx.SFJobs.jobFitsProfile({ title: 'registered nurse' }), false);
  assert.equal(unitCtx.SFJobs.jobFitsProfile({ title: 'personal support worker' }), true);

  const transcriptState = { briefing: { preferences: { resume: '' }, accounts: {}, jobs: [], results: [] }, me: { bg: '' }, studyUnits: [], plan: { courses: [], transcripts: [{ programName: 'Nursing', courses: [] }] }, mind: { journal: [] }, problems: { matrixPointers: [] } };
  const transcriptCtx = makeBrowserCtx({ S: transcriptState, esc: s => s, save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '', document: { addEventListener() {} } });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), transcriptCtx);
  assert.equal(transcriptCtx.SFJobs.isStudentNurse(), true);
  assert.equal(transcriptCtx.SFJobs.deriveJobQuery(), 'personal support worker');
  assert.equal(transcriptCtx.SFJobs.jobFitsProfile({ title: 'Nurse' }), false);
});

test('licensed current jobs leave student nurse search', () => {
  for (const currentJob of ['licensed practical nurse', 'lpn', 'staff nurse', 'clinic nurse', 'nurse practitioner', 'registered nurse', 'charge nurse', 'nurse manager', 'clinical nurse educator', 'licensed nursing assistant', 'nursing supervisor', 'director of nursing']) {
    const state = { briefing: { preferences: { resume: '', currentJob }, accounts: {}, jobs: [], results: [] }, me: { bg: '' }, studyUnits: [{ program: 'Nursing' }], plan: { courses: [], transcripts: [{ programName: 'Nursing', courses: [] }] }, mind: { journal: [] }, problems: { matrixPointers: [] } };
    const ctx = makeBrowserCtx({ S: state, esc: s => s, save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '', document: { addEventListener() {} } });
    vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), ctx);
    assert.equal(ctx.SFJobs.isStudentNurse(), false, currentJob);
    assert.equal(ctx.SFJobs.deriveJobQuery(), 'nurse', currentJob);
    assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'registered nurse' }), true, currentJob);
    assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'staff nurse' }), true, currentJob);
  }
});

test('student-labeled current jobs stay in student nurse search', () => {
  for (const currentJob of ['Student RN', 'LPN student', 'student nurse', 'RPN student']) {
    const state = { briefing: { preferences: { resume: '', currentJob }, accounts: {}, jobs: [], results: [] }, me: { bg: '' }, studyUnits: [{ program: 'Nursing' }], plan: { courses: [], transcripts: [{ programName: 'Nursing', courses: [] }] }, mind: { journal: [] }, problems: { matrixPointers: [] } };
    const ctx = makeBrowserCtx({ S: state, esc: s => s, save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '', document: { addEventListener() {} } });
    vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), ctx);
    assert.equal(ctx.SFJobs.isStudentNurse(), true, currentJob);
    assert.equal(ctx.SFJobs.deriveJobQuery(), 'personal support worker', currentJob);
    assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'registered nurse' }), false, currentJob);
    assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'Nursing aide' }), true, currentJob);
  }
});

test('import folder follows the latest class unit and job search keeps a saved area', () => {
  const nav = fs.readFileSync(path.join(root, 'js/02-navigation-state.js'), 'utf8');
  const events = fs.readFileSync(path.join(root, 'js/08a-events.js'), 'utf8');
  const brief = fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8');
  assert.match(nav, /function importFolderChoice\(/);
  assert.match(events, /prefillProg=pr;prefillYear=yr;prefillCourse=cr;prefillUnit=un;\n\s+toast\(`Created \$\{pr\}/);
  assert.match(brief, /const detectArea=async\(force\)=>/);
  assert.match(brief, /if\(!force\)return \{place:b\.place/);
  assert.match(brief, /await detectArea\(true\)/);
  assert.match(brief, /j\.distanceKm>0\?` · \$\{j\.distanceKm\} km`/);
  assert.doesNotMatch(brief, /const area=await detectArea\(\)/);
  assert.match(events, /prefillYear=fYear!=='All'\?fYear:''/);
  assert.doesNotMatch(events, /prefillYear=fYear!=='All'\?fYear:'Year 1'/);
  assert.match(nav, /if\(complete\)return chosen/);
});

test('decision matrix ranks jobs by income, grown relevance, and location', () => {
  const brief = fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8');
  const notify = fs.readFileSync(path.join(root, 'js/25-notify.js'), 'utf8');
  const matrixSrc = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
  assert.doesNotMatch(brief, /Apply now/);
  assert.doesNotMatch(notify, /Apply now/);
  assert.doesNotMatch(notify, /Near your saved area/);
  assert.match(matrixSrc, /auto-job-/);
  assert.match(brief, /SFBrain\.getMatrix/);
  const state = {
    hub: { matrixGoals: [], st: {} },
    briefing: {
      query: 'nursing', place: 'Ottawa, ON', radiusKm: 40, preferences: {}, accounts: {}, jobs: [], results: [],
      daily: { d: '2026-12-24', v: 2, items: [
        { id: 'far', title: 'nurse aide', org: 'Clinic', location: 'Kanata (ON)', payHour: 28, distanceKm: 28, url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/1', verified: true },
        { id: 'close', title: 'anatomy nurse', org: 'Ottawa Hospital', location: 'Ottawa (ON)', payHour: 42, distanceKm: 2, url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/2', verified: true },
        { id: 'role', title: 'staff nurse', org: 'Hospital', location: 'Ottawa (ON)', payHour: 34, distanceKm: 4, url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/3', verified: true }
      ] }
    },
    me: { bg: '' },
    cards: [], books: [], lib: [], words: [],
    studyUnits: [{ program: 'Health Sciences', course: 'BIOL 201 Anatomy', year: 'Year 2', unit: 'Cardiovascular' }],
    plan: { courses: [{ name: 'BIOL 201 Anatomy' }], events: [], transcripts: [], goals: [] },
    problems: { matrixPointers: [], tracks: {}, hist: [], daily: {} },
    mind: { journal: [{ d: '2026-12-23', txt: 'Reviewed anatomy and the cardiac cycle after lab.' }], reminders: [], rev: {}, focus: {}, echoes: [] },
    brain: { policy: {} }
  };
  const ctx = makeBrowserCtx({
    S: state, esc: s => String(s || ''), save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '',
    today: () => '2026-12-24', logicalDay: () => '2026-12-24',
    courseStats: () => ({ curAvg: null }), upcomingExamAlerts: () => [],
    document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }
  });
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  vm.runInContext(core.slice(core.indexOf('const addDays='), core.indexOf('const normWord=')), ctx);
  vm.runInContext(brief, ctx);
  vm.runInContext(matrixSrc, ctx);
  const closePaid = ctx.SFJobs.scoreOpportunity({ title: 'anatomy nurse', org: 'Ottawa Hospital', payHour: 42, distanceKm: 2 });
  const farThin = ctx.SFJobs.scoreOpportunity({ title: 'nurse aide', org: 'Clinic', payHour: 28, distanceKm: 28 });
  assert.ok(closePaid > farThin);
  const grown = ctx.SFJobs.scoreOpportunity({ title: 'anatomy nurse', org: 'Hospital', payHour: 34, distanceKm: 4 });
  const roleOnly = ctx.SFJobs.scoreOpportunity({ title: 'staff nurse', org: 'Hospital', payHour: 34, distanceKm: 4 });
  assert.ok(grown > roleOnly);
  state.me.bg = Array.from({ length: 60 }, (_, i) => 'profiletoken' + i).join(' ');
  const grownAfterProfile = ctx.SFJobs.scoreOpportunity({ title: 'anatomy nurse', org: 'Hospital', payHour: 34, distanceKm: 4 });
  const roleAfterProfile = ctx.SFJobs.scoreOpportunity({ title: 'staff nurse', org: 'Hospital', payHour: 34, distanceKm: 4 });
  assert.ok(grownAfterProfile > roleAfterProfile);
  state.me.bg = '';
  const mat = ctx.SFBrain.getMatrix();
  const jobs = (mat.quads.schedule || []).filter(it => /^auto-job-/.test(it.id));
  assert.equal(jobs.length, 3);
  assert.equal(jobs[0].title, 'anatomy nurse');
  assert.ok(jobs[0].activeScore > jobs.find(it => it.title === 'nurse aide').activeScore);
  assert.ok(jobs.find(it => it.title === 'anatomy nurse').activeScore >= jobs.find(it => it.title === 'staff nurse').activeScore);
  state.briefing.preferences.resume = 'Hospital clinical placement and patient care.';
  state.briefing.daily.items.push(
    { id: 'late', title: 'anatomy clinical aide', org: 'Ottawa Hospital', location: 'Ottawa (ON)', payHour: 44, distanceKm: 1, url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/4', verified: true },
    { id: 'fifth', title: 'staff nurse', org: 'Annex', location: 'Ottawa (ON)', payHour: 30, distanceKm: 6, url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/5', verified: true }
  );
  const again = ctx.SFBrain.getMatrix();
  const shown = (again.quads.schedule || []).filter(it => /^auto-job-/.test(it.id));
  assert.equal(shown.length, 4);
  assert.equal(shown[0].title, 'anatomy clinical aide');
  assert.ok(shown.some(it => it.title === 'anatomy clinical aide'));
  assert.equal(ctx.SFJobs.localOpportunities()[0].title, 'anatomy clinical aide');
});

test('saved job role keeps matching postings when the study profile is still empty', () => {
  const state = { briefing: { query: 'nurse', preferences: {}, accounts: {}, jobs: [], results: [] }, me: { bg: '' }, cards: [], studyUnits: [], plan: { courses: [], events: [], transcripts: [] }, problems: { matrixPointers: [] }, mind: { journal: [] } };
  const ctx = makeBrowserCtx({
    S: state, esc: s => String(s || ''), save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '',
    document: { addEventListener() {} }
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8'), ctx);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'RN (registered nurse)', org: 'Ottawa Hospital' }), true);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'delivery driver', org: 'Courier' }), false);
  state.briefing.query = 'RN';
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'RN (registered nurse)', org: 'Ottawa Hospital' }), true);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'delivery driver', org: 'Courier' }), false);
  state.briefing.query = 'nursing';
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'Registered Nurse', org: 'Clinic' }), true);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'staff nurse', org: 'Hospital' }), true);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'delivery driver', org: 'Courier' }), false);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'nursery assistant', org: 'Daycare' }), false);
  state.briefing.query = 'nurses';
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'Registered Nurse', org: 'Clinic' }), true);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'nursery assistant', org: 'Daycare' }), false);
  state.briefing.query = 'nursery';
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'nursery assistant', org: 'Daycare' }), true);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'staff nurse', org: 'Hospital' }), false);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'RN (registered nurse)', org: 'Ottawa Hospital' }), false);
  state.briefing.query = 'server';
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'server', org: 'Cafe' }), true);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'customer service', org: 'Call centre' }), false);
  state.briefing.query = 'cashier';
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'cashier', org: 'Market' }), true);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'cashiers', org: 'Market' }), true);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'cash office', org: 'Bank' }), false);
  state.briefing.query = 'drivers';
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'delivery driver', org: 'Courier' }), true);
  assert.equal(ctx.SFJobs.jobFitsProfile({ title: 'cashier', org: 'Market' }), false);
  state.briefing.query = 'nurse';
  const kept = ctx.SFJobs.keepStrongJobs([
    { title: 'staff nurse', org: 'Clinic', pay: '$36.00 hourly', url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/1' },
    { title: 'delivery driver', org: 'Courier', pay: '$28.00 hourly', url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/2' }
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].title, 'staff nurse');
});

test('journal pal continuous trainer stays conversational and local', async () => {
  const { evaluateJournalPal, trainJournalPal, JOURNAL_PAL_SAMPLES, therapyOk } = await import('../scripts/train-journal-pal.mjs');
  const pre = JSON.parse(fs.readFileSync(path.join(root, 'data/journal-companion-pretrain.json'), 'utf8'));
  const evaled = evaluateJournalPal(pre, pre.ranker);
  assert.equal(evaled.passed, true);
  assert.ok(JOURNAL_PAL_SAMPLES.some(s => s.kind === 'crisis' && s.lang === 'fr'));
  assert.ok(JOURNAL_PAL_SAMPLES.some(s => s.style === 'study' && /Clinical left me tired and I could not sleep/.test(s.user)), 'Training gate should keep a study-style clinical sample');
  const studyClinicalSample = { user: 'Clinical left me tired and I could not sleep.', kind: 'style', lang: 'en', style: 'study' };
  const studyCtx = makeBrowserCtx({ S: { uiLang: 'en', me: { companion: 'study' }, brain: {}, plan: { goals: [] }, mind: { journal: [] } }, save: () => {}, document: { readyState: 'complete', addEventListener() {} }, fetch: async () => ({ ok: false }) });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8'), studyCtx);
  studyCtx.SFJournalChat.applyPretrain(pre);
  const studyClinicalReply = studyCtx.SFJournalChat.reply(studyClinicalSample.user, false);
  assert.match(studyClinicalReply, /study stretch/i);
  assert.equal(studyCtx.SFJournalChat.grade(studyClinicalSample.user, studyClinicalReply).pct, 100);
  assert.equal(therapyOk(studyClinicalSample, studyClinicalReply), true, 'therapyOk should accept the study-style clinical study-stretch reply');
  const adhdClinicalSample = { user: 'Clinical left me tired and I could not sleep.', kind: 'style', lang: 'en', style: 'adhd' };
  assert.equal(therapyOk(adhdClinicalSample, studyClinicalReply), false, 'therapyOk should not treat a default or ADHD clinical reply as study stretch');
  assert.ok(evaled.samples.some(row => row.style === 'study' && /Clinical left me tired and I could not sleep/.test(row.user) && /study stretch/i.test(row.reply) && row.ok));
  assert.ok(evaled.samples.every(row => row.ok && (row.reply.match(/\?/g) || []).length <= 1));
  assert.ok(evaled.samples.filter(row => row.kind !== 'crisis').every(row => !/how did that make you feel|heaviest|most urgent/i.test(row.reply)));
  const crisisRows = evaled.samples.filter(row => row.kind === 'crisis');
  assert.ok(crisisRows.length >= 4);
  assert.ok(crisisRows.every(row => row.detected && /trusted person|crisis line|personne de confiance|ligne de crise/i.test(row.reply)));
  const tmp = path.join(os.tmpdir(), 'journal-pal-train-test.json');
  fs.writeFileSync(tmp, JSON.stringify(pre));
  const prevPath = process.env.SF_JOURNAL_PRETRAIN_PATH;
  process.env.SF_JOURNAL_PRETRAIN_PATH = tmp;
  try {
    const trained = await trainJournalPal();
    assert.equal(trained.passed, true);
    const next = JSON.parse(fs.readFileSync(tmp, 'utf8'));
    assert.equal(next.span.days, 3653);
    assert.ok(next.neural && next.jobBlend);
    assert.equal(next.neural.realSampleCount, 0);
    assert.equal(next.after && next.after.realSampleCount, 0);
    assert.ok(next.ranker.advice < 0 && next.ranker.reflect > 1);
  } finally {
    if (prevPath == null) delete process.env.SF_JOURNAL_PRETRAIN_PATH;
    else process.env.SF_JOURNAL_PRETRAIN_PATH = prevPath;
    fs.unlinkSync(tmp);
  }
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/journal-pal-train.yml'), 'utf8');
  assert.match(workflow, /train-journal-pal\.mjs/);
  assert.match(workflow, /schedule:/);
  assert.doesNotMatch(workflow, /pretrain-journal-10y|tts|neural-net|physics|04b-3d/i);
  const companionSrc = fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8');
  assert.match(companionSrc, /pretrainedAt/);
  const state = { uiLang: 'en', me: { companion: 'adhd' }, brain: { journalPretrained: true, journalCompanion: { ver: 2, pretrainedAt: 'old' }, journalMatrix: { samples: 7, pairWins: { good: 5, bad: 2 }, separate: { good: { n: 5, sum: 4 }, bad: { n: 2, sum: 0.6 } }, conjunction: { betterAndGood: 5, betterAndBad: 2 }, styles: { reflectAsk: 1.1, crisisHold: 1.3, generic: 0.2 } } }, plan: { goals: [] }, mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, save: () => {}, document: { readyState: 'complete', addEventListener() {} }, fetch: async () => ({ ok: false }) });
  vm.runInContext(companionSrc, ctx);
  ctx.SFJournalChat.applyPretrain(Object.assign({}, pre, { pretrainedAt: 'new', ranker: Object.assign({}, pre.ranker, { reflect: 1.77 }) }));
  assert.equal(ctx.SFJournalChat.model().ranker.reflect, 1.77);
  assert.equal(state.brain.journalCompanion.ranker.reflect, 1.77);
  assert.equal(state.brain.journalMatrix.samples, 7);
  assert.equal(state.brain.journalMatrix.pairWins.good, 5);
  assert.equal(state.brain.journalMatrix.pairWins.bad, 2);
  assert.equal(state.brain.journalCompanion.pretrainedAt, 'new');
});

test('companion pretrain bundle does not label simulated journal steps as real samples', () => {
  const pre = JSON.parse(fs.readFileSync(path.join(root, 'data/journal-companion-pretrain.json'), 'utf8'));
  assert.equal(pre.neural.realSampleCount, 0);
  assert.equal(pre.after.realSampleCount, 0);
  const trainer = fs.readFileSync(path.join(root, 'scripts/train-journal-pal.mjs'), 'utf8');
  assert.match(trainer, /realSampleCount:\s*0/);
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/journal-pal-train.yml'), 'utf8');
  assert.match(workflow, /git push origin HEAD:main/);
});

test('study forge data folder stays valid on Windows and macOS', async () => {
  const { studyForgeDataRoot, studyForgeJournalDir } = await import('../scripts/sf-paths.mjs');
  const rootDir = studyForgeDataRoot();
  const journalDir = studyForgeJournalDir();
  assert.ok(rootDir);
  assert.match(journalDir.replace(/\\/g, '/'), /StudyForge Data\/journal-10y$/);
  if (process.platform === 'win32') {
    assert.match(rootDir.replace(/\\/g, '/'), /OneDrive\/Documents\/StudyForge Data$/);
  } else {
    assert.match(rootDir.replace(/\\/g, '/'), /(OneDrive.*Documents\/StudyForge Data|Documents\/StudyForge Data)$/);
  }
});

test('selection menus size to their labels and card versions are gone', () => {
  const css = fs.readFileSync(path.join(root, 'styles/theme.css'), 'utf8');
  const home = fs.readFileSync(path.join(root, 'js/07-home-hub.js'), 'utf8');
  assert.match(css, /select\{width:max-content;max-width:100%;field-sizing:content;padding-right:32px;box-sizing:border-box\}/);
  const tweaks = fs.readFileSync(path.join(root, 'js/23-ui-tweaks.js'), 'utf8');
  const renderSrc = fs.readFileSync(path.join(root, 'js/05-views-journal-mind-read.js'), 'utf8');
  assert.match(tweaks, /MutationObserver/);
  assert.match(renderSrc, /sfSizeSelects/);
  assert.match(css, /\.study-flat-bar\{\s*display:flex/);
  assert.doesNotMatch(home, /Card versions/);
  assert.doesNotMatch(home, /data-dm="whatif"|data-dm="override"|What-If/);
  assert.doesNotMatch(home, /renderMatrixBadges|item\.confidence \|\| 'Med'\}<\/span>/);
});

test('present-tense location paraphrases stay strong without weakening reversal catches', () => {
  const src = fs.readFileSync(path.join(root, 'js/08a-events.js'), 'utf8');
  const start = src.indexOf('function gradeWrittenFlashcardAnswer(');
  const end = src.indexOf('async function runCardAI(', start);
  const fn = vm.runInNewContext(`(${src.slice(start, end).trim()})`, {});
  const card = { front: 'Where are the receptors?', back: 'Receptors are present in the cells.' };
  const para = fn(card, 'They are present in the cells.');
  const absent = fn(card, 'They are absent in the cells.');
  const secreteDrop = fn({ front: 'What happens to insulin?', back: 'Hormone increases insulin secretion into the blood.' }, 'Insulin decreases in the blood.');
  const releaseDrop = fn({ front: 'What happens to insulin?', back: 'Hormone increases insulin release into the blood.' }, 'Insulin decreases in the blood.');
  assert.ok(para.pct >= 82 && para.inversions.length === 0, `expected strong recall, got ${para.pct} ${para.inversions}`);
  assert.ok(absent.inversions.includes('negation / condition') && absent.pct < 82);
  assert.ok(secreteDrop.inversions.includes('increase vs. decrease') && secreteDrop.pct < 82);
  assert.ok(releaseDrop.inversions.includes('increase vs. decrease') && releaseDrop.pct < 82);
});

test('training side effects stay tied to real study outcomes', () => {
  const companion = fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8');
  const nnSrc = fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8');
  const briefing = fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8');
  const events = fs.readFileSync(path.join(root, 'js/08a-events.js'), 'utf8');
  const matrix = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
  assert.doesNotMatch(companion, /trainFromTurn\(/);
  // Opening a section is not a sample. Time spent working in it is a weak one, tested with the visit test below.
  assert.doesNotMatch(briefing, /trainStep\('plan'/);
  assert.match(events, /trainStep\('read',q\/5,undefined,\{source:'literature-rating'/);
  assert.doesNotMatch(events, /for\(let n=1;n<=3;n\+\+\)SFNeuralNet\.trainStep\('read'/);
  assert.match(matrix, /activeSource\.activity === 'neural'/);

  const state = { cards: [], books: [], lib: [], docs: [], words: [], plan: { courses: [], events: [], goals: [] }, mind: { journal: [], rev: {}, focus: {} }, problems: { tracks: {}, hist: [], daily: {} }, brain: { policy: {} }, sessions: [], finance: {} };
  const ctx = makeBrowserCtx({ S: state, document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, save: () => {}, today: () => '2026-12-24' });
  vm.runInContext(nnSrc, ctx);
  const nn = ctx.SFNeuralNet;
  nn.observe('card:reviewed', { q: 3, sec: 6, course: 'Physio', hour: 11 });
  const before = nn.ensureNet().realSampleCount;
  nn.observe('route:changed', { sec: 'journal', sub: 'write' });
  assert.equal(nn.ensureNet().realSampleCount, before);
  nn.observe('card:reviewed', { q: 3, sec: 6, course: 'Physio', hour: 11 });
  assert.equal(nn.ensureNet().realSampleCount, before + 1);
});

test('decision search keeps literature tied to distinctive query words', () => {
  const bhSrc = fs.readFileSync(path.join(root, 'js/21-behavior-telemetry.js'), 'utf8');
  const resSrc = fs.readFileSync(path.join(root, 'js/11-research-engine.js'), 'utf8');
  const bankSrc = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
  const state = { brain: { searchPriors: {}, researchCache: {} }, sec: {}, lib: [], docs: [], problems: { qaDb: [], savedConcepts: [] }, cards: [], mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, save: () => {}, today: () => '2026-12-23', hasAI: () => false });
  vm.runInContext(bankSrc, ctx);
  vm.runInContext(bhSrc, ctx);
  vm.runInContext(resSrc, ctx);
  const litTitles = q => [...(ctx.SFResearch.runDecisionSearch(q).hits || []).filter(h => h.sourceType === 'Literature').map(h => h.title)];
  const sleepHits = litTitles('study and sleep');
  assert.ok(sleepHits.includes('Circadian Rhythms'));
  assert.equal(sleepHits.includes('Heart Failure'), false);
  assert.equal(sleepHits.includes('COPD'), false);
  assert.deepEqual(litTitles('the page'), []);
  assert.deepEqual(litTitles('heart failure'), ['Heart Failure']);
  const financeHits = litTitles('portfolio etf');
  assert.ok(financeHits.some(t => /Portfolio Selection/.test(t)));
  assert.equal(financeHits.includes('Heart Failure'), false);
});

test('shared catalog rules, skills, and commands organize chat, cards, and jobs without rendering', () => {
  const catalogSrc = fs.readFileSync(path.join(root, 'js/27-app-catalog.js'), 'utf8');
  const settingsSrc = fs.readFileSync(path.join(root, 'js/06b-views-plan-settings.js'), 'utf8');
  const paletteSrc = fs.readFileSync(path.join(root, 'js/09-palette-shortcuts.js'), 'utf8');
  const eventsSrc = fs.readFileSync(path.join(root, 'js/08a-events.js'), 'utf8');
  const companionSrc = fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8');
  const briefingSrc = fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8');
  const noteSrc = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
  const idx = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(idx, /js\/27-app-catalog\.js/);
  assert.doesNotMatch(settingsSrc, /settingsHTML|catalog-panel|sfCatalog|catalogskill|catalogcmd/);
  assert.doesNotMatch(paletteSrc, /paletteItems|group:'Commands'|group:'Skills'|group:'Commandes'|group:'Habiletés'/);
  assert.doesNotMatch(eventsSrc, /catalogskill|catalogcmd/);
  assert.match(paletteSrc, /Quick Capture: Flashcard',hint:'⌘⇧F'/);
  assert.match(paletteSrc, /Quick Capture: Journal Note',hint:''/);
  assert.match(paletteSrc, /openQC\('card'\)/);
  assert.doesNotMatch(paletteSrc, /openQC\(qcMode\)/);
  assert.match(companionSrc, /SFCatalog\.companionDefault/);
  assert.match(companionSrc, /SFCatalog\.CHAT_MAX_QUESTIONS/);
  assert.match(briefingSrc, /SFCatalog\.PAY_FLOOR/);
  assert.match(noteSrc, /SFCatalog\.applyCardRules/);

  const state = { uiLang: 'en', cardRules: '', me: { companion: 'adhd' }, brain: { policy: { promptRules: '' } } };
  const ctx = makeBrowserCtx({ S: state, window: {} });
  vm.runInContext(catalogSrc, ctx);
  const cat = ctx.SFCatalog;
  const ruleIds = cat.rules().map(r => r.id);
  const skillIds = cat.skills().map(s => s.id);
  const commandIds = cat.commands().map(c => c.id);
  assert.equal(new Set(ruleIds).size, ruleIds.length);
  assert.equal(new Set(skillIds).size, skillIds.length);
  assert.equal(new Set(commandIds).size, commandIds.length);
  assert.ok(ruleIds.includes('chat-conversation') && ruleIds.includes('companion-adhd') && ruleIds.includes('pay-floor'));
  assert.ok(skillIds.includes('review') && skillIds.includes('journal') && skillIds.includes('wordhunt'));
  assert.ok(commandIds.includes('jump') && commandIds.includes('quick-card') && commandIds.includes('backup'));
  const hints = Object.fromEntries(cat.commands().map(c => [c.id, c.hint]));
  assert.equal(hints['quick-card'], '⌘⇧F');
  assert.equal(hints['quick-journal'], '');
  assert.equal(hints.home, '');
  assert.equal(hints.settings, '');
  assert.equal(cat.settingsHTML, undefined);
  assert.equal(cat.paletteItems, undefined);
  assert.equal(cat.companionDefault(), 'adhd');
  assert.equal(cat.PAY_FLOOR, 26);
  assert.equal(cat.CHAT_MAX_QUESTIONS, 1);
  const kept = cat.applyCardRules([
    { front: 'Where are the receptors?', back: 'Receptors are present in the cells.' },
    { front: 'Are receptors present in the cells?', back: 'Yes.' }
  ]);
  assert.equal(kept.length, 1);
  assert.match(kept[0].front, /Where are the receptors/);
});

test('undated goals and journal plans land on the calendar without duplicates', () => {
  const src = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = src.indexOf('const addDays=');
  const end = src.indexOf('const normWord=');
  assert.ok(start >= 0 && end > start);
  const state = { plan: { goals: [], events: [] }, mind: { journal: [], reminders: [] } };
  const ctx = makeBrowserCtx({
    S: state,
    today: () => '2026-12-24',
    logicalDay: () => '2026-12-24',
    rid: (() => { let n = 0; return () => 'id' + (++n); })()
  });
  vm.runInContext(src.slice(start, end), ctx);

  assert.equal(ctx.namedCalendarDate('tomorrow', '2026-12-24'), '2026-12-25');
  assert.equal(ctx.namedCalendarDate('Friday', '2026-12-24'), '2026-12-25');
  assert.equal(ctx.estimateCalendarDate('', '2026-12-24'), '2026-12-31');
  assert.equal(ctx.estimateCalendarDate('Finish anatomy notes', '2026-12-24'), '2026-12-31');

  const goal = { id: 'g1', title: 'Finish anatomy notes', cat: 'Academic', prog: 0 };
  state.plan.goals.push(goal);
  ctx.placeGoalOnCalendar(goal, '2026-12-24');
  ctx.placeGoalOnCalendar(goal, '2026-12-24');
  assert.equal(goal.date, '2026-12-31');
  assert.equal(state.plan.events.filter(e => e.goalId === 'g1').length, 1);

  const fridayGoal = { id: 'g2', title: 'Lab write-up Friday', cat: 'Academic', prog: 0 };
  ctx.placeGoalOnCalendar(fridayGoal, '2026-12-24');
  assert.equal(fridayGoal.date, '2026-12-25');

  const journal = { id: 'j1', d: '2026-12-24', txt: 'I want to review the kidney lecture' };
  state.mind.journal.push(journal);
  ctx.placeJournalOnCalendar(journal, '2026-12-24');
  ctx.placeJournalOnCalendar(journal, '2026-12-24');
  assert.equal(state.plan.events.filter(e => e.journalId === 'j1').length, 1);
  assert.equal(state.plan.events.find(e => e.journalId === 'j1').date, '2026-12-31');

  const timed = { id: 'j2', d: '2026-12-24', txt: 'I will call the advisor tomorrow' };
  ctx.placeJournalOnCalendar(timed, '2026-12-24');
  assert.equal(state.plan.events.find(e => e.journalId === 'j2').date, '2026-12-25');

  const reflection = { id: 'j3', d: '2026-12-24', txt: 'Felt tired after clinic today.' };
  assert.equal(ctx.placeJournalOnCalendar(reflection, '2026-12-24'), null);

  state.plan.goals.push({ id: 'g3', title: 'Practice OSCE', cat: 'Academic', prog: 0 });
  state.mind.journal.push({ id: 'j4', txt: 'Goal: finish the practice quiz' });
  ctx.syncUndatedToCalendar('2026-12-24');
  ctx.syncUndatedToCalendar('2026-12-24');
  assert.equal(state.plan.events.filter(e => e.goalId === 'g3').length, 1);
  assert.equal(state.plan.events.filter(e => e.journalId === 'j4').length, 1);
  assert.equal(state.plan.events.find(e => e.goalId === 'g3').date, '2026-12-31');
  assert.equal(state.plan.events.find(e => e.journalId === 'j4').date, '2026-12-31');

  const datedGoal = { id: 'g4', title: 'Finish lab report', cat: 'Academic', temporality: 'tomorrow', date: '2026-12-25', prog: 0 };
  state.plan.goals.push(datedGoal);
  state.plan.events.push({ id: 'already', date: '2026-12-25', title: 'Finish lab report', cat: 'Academic', goalId: 'g4' });
  ctx.syncUndatedToCalendar('2026-12-24');
  ctx.placeGoalOnCalendar(datedGoal, '2026-12-24');
  assert.equal(datedGoal.date, '2026-12-25');
  assert.equal(state.plan.events.filter(e => e.goalId === 'g4' || (e.title === 'Finish lab report' && e.date === '2026-12-25')).length, 1);

  const datedJournal = { id: 'j5', d: '2026-12-24', txt: 'I will submit the essay on Friday' };
  ctx.placeJournalOnCalendar(datedJournal, '2026-12-24');
  ctx.placeJournalOnCalendar(datedJournal, '2026-12-24');
  assert.equal(state.plan.events.filter(e => e.journalId === 'j5').length, 1);
  assert.equal(state.plan.events.find(e => e.journalId === 'j5').date, '2026-12-25');

  assert.equal(ctx.namedCalendarDate('May I review the kidney lecture?', '2026-12-24'), '');
  assert.equal(ctx.estimateCalendarDate('May I review the kidney lecture?', '2026-12-24'), '2026-12-31');
  assert.equal(ctx.namedCalendarDate('May 31', '2026-12-24'), '2027-05-31');
  assert.equal(ctx.namedCalendarDate('March 31', '2026-12-24'), '2027-03-31');
  assert.equal(ctx.namedCalendarDate('March 31', '2026-03-01'), '2026-03-31');

  const mayGoal = { id: 'g5', title: 'May I review the kidney lecture?', cat: 'Academic', prog: 0 };
  ctx.placeGoalOnCalendar(mayGoal, '2026-12-24');
  assert.equal(mayGoal.date, '2026-12-31');

  const staleMay = { id: 'g5b', title: 'May I review the kidney lecture?', cat: 'Academic', temporality: 'May I review the kidney lecture?', date: '2027-05-01', prog: 0 };
  state.plan.goals.push(staleMay);
  state.plan.events.push({ id: 'stale-may', date: '2027-05-01', title: staleMay.title, cat: 'Academic', goalId: 'g5b' });
  ctx.syncUndatedToCalendar('2026-12-24');
  assert.equal(staleMay.date, '2026-12-31');
  assert.equal(state.plan.events.find(e => e.goalId === 'g5b').date, '2026-12-31');

  const marchGoal = { id: 'g6', title: 'Submit packet', cat: 'Academic', temporality: 'March 31', prog: 0 };
  ctx.placeGoalOnCalendar(marchGoal, '2026-03-01');
  assert.equal(marchGoal.date, '2026-03-31');

  assert.equal(ctx.journalLooksLikePlan('I need to sleep.'), false);
  assert.equal(ctx.placeJournalOnCalendar({ id: 'j6', d: '2026-12-24', txt: 'I need to sleep.' }, '2026-12-24'), null);
  assert.equal(ctx.placeJournalOnCalendar({ id: 'j7', d: '2026-12-24', txt: 'Felt tired after clinic today.' }, '2026-12-24'), null);
  assert.equal(ctx.placeJournalOnCalendar({
    id: 'j8',
    d: '2026-12-24',
    tag: 'Live chat',
    txt: 'Me: I need to sleep.\nCompanion: That sounds heavy. What would help tonight?'
  }, '2026-12-24'), null);
  assert.equal(ctx.journalLooksLikePlan('I need to finish the lab report'), true);

  const brainSrc = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
  const tpSrc = extractFunction('js/brain-matrix.js', 'parseTemporality');
  const daysSrc = extractFunction('js/brain-matrix.js', 'daysBetween');
  const tpCtx = makeBrowserCtx({
    logicalDay: () => '2026-12-24',
    addDays: ctx.addDays,
    namedCalendarDate: ctx.namedCalendarDate,
    monthDateFromText: ctx.monthDateFromText,
    mayLooksLikeDate: ctx.mayLooksLikeDate
  });
  vm.runInContext(`${daysSrc}\n${tpSrc}`, tpCtx);
  assert.equal(tpCtx.parseTemporality('May I review the kidney lecture?', '2026-12-24').date, '');
  assert.equal(tpCtx.parseTemporality('May 31', '2026-12-24').date, '2027-05-31');
  assert.equal(tpCtx.parseTemporality('March 31', '2026-12-24').date, '2027-03-31');
  assert.equal(tpCtx.parseTemporality('March 31', '2026-03-01').date, '2026-03-31');
  assert.match(brainSrc, /namedCalendarDate/);
});

test('word hunt best keeps the word count and points from the same round', () => {
  const hunt = fs.readFileSync(path.join(root, 'js/03-wordhunt-eye-coach.js'), 'utf8');
  assert.match(hunt, /if\(pts>\(S\.mind\.ws\|\|0\)\|\|\(pts===\(S\.mind\.ws\|\|0\)&&wh\.got\.length>\(S\.mind\.wb\|\|0\)\)\)\{S\.mind\.wb=wh\.got\.length;S\.mind\.ws=pts\}/);
  assert.doesNotMatch(hunt, /if\(wh\.got\.length>\(S\.mind\.wb\|\|0\)\)S\.mind\.wb=wh\.got\.length/);
  assert.match(hunt, /mask=DICT\.full\?\(wMask\(\)&DICT\.have\|\|4\):4/);
});

test('matrix and neural study-day signals follow logical day before rollover', () => {
  const state = {
    hub: { matrixGoals: [], st: {} },
    plan: { courses: [], goals: [], events: [], transcripts: [] },
    mind: {
      journal: [{ id: 'j1', d: '2026-12-23', txt: 'Reviewed systole after lab.' }],
      reminders: [],
      rev: { '2026-12-23': 2 },
      focus: { '2026-12-23': 25 },
      echoes: [{ id: 'e1', title: 'Night review', resurfaceDate: '2026-12-24', seen: false }]
    },
    cards: [{ id: 'c1', confHist: [{ d: '2026-12-23', q: 0 }, { d: '2026-12-24', q: 0 }] }], books: [], lib: [], words: [],
    brain: { policy: {} },
    problems: { tracks: {}, hist: [], daily: {} }
  };
  const ctx = makeBrowserCtx({
    S: state, save: () => {}, today: () => '2026-12-24', logicalDay: () => '2026-12-23',
    courseStats: () => ({ curAvg: null }), upcomingExamAlerts: () => [],
    document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }
  });
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  vm.runInContext(core.slice(core.indexOf('const addDays='), core.indexOf('const normWord=')), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8'), ctx);
  const sig = ctx.SFBrain.computeSignals();
  assert.equal(sig.revToday, 2);
  assert.equal(sig.focusToday, 25);
  assert.equal(sig.dueEchoes.length, 0);
  assert.equal(sig.todayLapses, 1);
  assert.equal(ctx.SFBrain.clarifyEcho(), null);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8'), ctx);
  const enc = ctx.SFNeuralNet.encodeContext(state, 10);
  assert.equal(enc.bySection.journal[0], 1);
  assert.ok(enc.bySection.mind[0] > 0);
});

test('matrix goal urgency uses the repaired calendar date when temporality is not a date', () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('const addDays=');
  const end = core.indexOf('const normWord=');
  const goal = { id: 'g5', title: 'May I review the kidney lecture?', cat: 'Academic', temporality: 'May I review the kidney lecture?', prog: 0 };
  const state = {
    hub: { matrixGoals: [], st: {} },
    plan: { courses: [], goals: [goal, { id: 'g1', title: 'Finish anatomy notes', cat: 'Academic', temporality: 'next week', date: '2026-12-31', prog: 10 }], events: [], transcripts: [] },
    mind: { journal: [], reminders: [], rev: {}, focus: {}, echoes: [] },
    cards: [], books: [], lib: [], words: [],
    brain: { policy: {} },
    problems: { tracks: {}, hist: [] }
  };
  const ctx = makeBrowserCtx({
    S: state, save: () => {}, today: () => '2026-12-24', logicalDay: () => '2026-12-24',
    courseStats: () => ({ curAvg: null }), upcomingExamAlerts: () => []
  });
  vm.runInContext(core.slice(start, end), ctx);
  ctx.placeGoalOnCalendar(goal, '2026-12-24');
  vm.runInContext(fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8'), ctx);
  ctx.SFBrain.computeSignals();
  assert.equal(goal.date, '2026-12-31');
  assert.equal(goal._daysLeft, 7);
  assert.equal(goal._urgency, 3);
  assert.equal(ctx.SFBrain.parseTemporality('May I review the kidney lecture?', '2026-12-24').date, '');
  assert.equal(ctx.SFBrain.parseTemporality('May 31', '2026-12-24').date, '2027-05-31');
  const goalsView = fs.readFileSync(path.join(root, 'js/05b-views-journal-tracking.js'), 'utf8');
  assert.match(goalsView, /\(!tp \|\| !tp\.date\) && g\.date/);
});

test('journal pretrain trains without counting as real samples', () => {
  const state = { cards: [], books: [], lib: [], docs: [], words: [], plan: { courses: [], events: [], goals: [] }, mind: { journal: [], rev: {}, focus: {} }, problems: { tracks: {}, hist: [], daily: {} }, brain: { policy: {} }, sessions: [], finance: {} };
  const ctx = makeBrowserCtx({ S: state, document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, save: () => {}, today: () => '2026-12-24' });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8'), ctx);
  const nn = ctx.SFNeuralNet;
  const before = nn.ensureNet().realSampleCount || 0;
  const stepsBefore = nn.ensureNet().steps || 0;
  nn.trainStep('journal', 0.86, undefined, { source: 'journal-pretrain', recallY: 0.8 });
  nn.trainStep('journal', 0.86, undefined, { source: 'journal-pretrain-node', recallY: 0.8 });
  assert.equal(nn.ensureNet().realSampleCount || 0, before);
  assert.ok((nn.ensureNet().steps || 0) >= stepsBefore);
  nn.trainStep('journal', 0.9, undefined, { source: 'journal-save', recallY: 0.9 });
  assert.equal(nn.ensureNet().realSampleCount || 0, before + 1);
});

test('journal tracking neuron ignores auto-placed calendar goals', () => {
  const state = { cards: [], books: [], lib: [], docs: [], words: [], plan: { courses: [], events: [], goals: [] }, mind: { journal: [], rev: {}, focus: {}, reminders: [], chat: [] }, problems: { tracks: {}, hist: [], daily: {} }, brain: { policy: {} }, sessions: [], finance: {} };
  const ctx = makeBrowserCtx({ S: state, document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, save: () => {}, today: () => '2026-12-24' });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8'), ctx);
  const before = ctx.SFNeuralNet.encodeContext(state, 10).bySection.journal[7];
  state.plan.events = [{ id: 'e1', date: '2026-12-31', title: 'Finish anatomy notes', goalId: 'g1' }];
  const afterCalendar = ctx.SFNeuralNet.encodeContext(state, 10).bySection.journal[7];
  state.mind.reminders = [{ id: 'r1', text: 'review kidney lecture', done: false }];
  const afterReminder = ctx.SFNeuralNet.encodeContext(state, 10).bySection.journal[7];
  assert.equal(afterCalendar, before);
  assert.ok(afterReminder > afterCalendar);
});

test('study training keeps specialist node outputs on their own sections', () => {
  const state = { cards: [], books: [], lib: [], docs: [], words: [], plan: { courses: [], events: [], goals: [] }, mind: { journal: [], rev: {}, focus: {} }, problems: { tracks: {}, hist: [], daily: {} }, brain: { policy: {} }, sessions: [], finance: {} };
  const ctx = makeBrowserCtx({ S: state, document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, save: () => {}, today: () => '2026-12-24' });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8'), ctx);
  const nn = ctx.SFNeuralNet;
  for (let i = 0; i < 12; i++) nn.trainStep('study', 1.0, undefined, { source: 'card-feedback', recallY: 0.9 });
  const nodes = nn.ensureNet().grownNodes;
  const journal = nodes.find(n => n.name === 'journal-crisis-hold');
  const reading = nodes.find(n => n.name === 'reading');
  const due = nodes.find(n => n.name === 'due-cards');
  assert.ok(journal.out[5] >= 0.7, 'journal specialist should stay on journal');
  assert.ok((journal.out[0] || 0) < 0.05, 'study training must not retarget journal nodes');
  assert.ok(reading.out[4] >= 0.6, 'reading specialist should stay on reading');
  assert.ok((reading.out[0] || 0) < 0.05, 'study training must not retarget reading nodes');
  assert.ok(due.out[0] >= 0.7, 'due-cards should remain a study specialist');
});

test('note-generated cards keep their generation angle and train the card matrix', async () => {
  const catalogSrc = fs.readFileSync(path.join(root, 'js/27-app-catalog.js'), 'utf8');
  const noteSrc = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
  const state = { cards: [], studyUnits: [], brain: {}, uiLang: 'en', cardRules: '' };
  const ctx = makeBrowserCtx({
    S: state, save: () => {}, rid: () => 'id' + Math.random().toString(36).slice(2, 8),
    addCard: (front, back, deck) => { state.cards.push({ id: 'c' + state.cards.length, front, back, deck, course: deck }); },
    today: () => '2026-12-24'
  });
  vm.runInContext(catalogSrc, ctx);
  vm.runInContext(noteSrc, ctx);
  await ctx.SFNoteEngine.generateCardsFromNote({
    text: 'If arterial pressure falls, perfusion to organs decreases. Heart failure reduces pump output.',
    course: 'Physio',
    maxCards: 8
  });
  assert.ok(state.cards.length >= 2);
  assert.ok(state.cards.every(c => c.genAngle && c.genAngle !== 'note'));
  const before = ctx.SFNoteEngine.ensureMatrix().angleWeights.if_cond;
  state.cards.filter(c => c.genAngle === 'if_cond').forEach(c => ctx.SFNoteEngine.observeReviewOutcome(c, 0, 4));
  assert.ok(ctx.SFNoteEngine.ensureMatrix().angleWeights.if_cond > before);
});

test('student card guidelines control one-fact filtering and French fronts', () => {
  const state = { uiLang: 'en', cardRules: 'Keep wording close to the notes.', brain: { policy: { promptRules: '' } } };
  const ctx = makeBrowserCtx({ S: state });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/27-app-catalog.js'), 'utf8'), ctx);
  const cards = [
    { front: 'Where are the receptors?', back: 'Receptors are present in the cells.' },
    { front: 'Are receptors present in the cells?', back: 'Yes.' }
  ];
  const custom = ctx.SFCatalog.applyCardRules(cards);
  assert.equal(custom.length, 2);
  state.cardRules = 'Ask in French';
  const fr = ctx.SFCatalog.applyCardRules([{ front: 'What happens when arterial pressure falls?', back: 'Perfusion decreases.' }]);
  assert.equal(fr[0].front, 'Que se passe-t-il lorsque arterial pressure falls ?');
  const lead = ctx.SFCatalog.applyCardRules([{ front: 'What does aldosterone lead to?', back: 'sodium reabsorption' }]);
  assert.equal(lead[0].front, 'À quoi aldosterone mène-t-il ensuite ?');
  state.cardRules = '';
  const defaults = ctx.SFCatalog.applyCardRules(cards);
  assert.equal(defaults.length, 1);
});

test('boot does not seed hidden Decision Matrix goals', () => {
  const boot = fs.readFileSync(path.join(root, 'js/08b-sync-boot.js'), 'utf8');
  const matrix = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
  assert.match(boot, /SFBrain\.seedDefaultMatrixGoals\(\)/);
  const state = { hub: { matrixGoals: [{ id: 'dm-v-1', title: 'Clear due flashcards & tricky cards', done: false, custom: true }] }, plan: { courses: [{ name: 'Physio' }] }, mind: {} };
  const ctx = makeBrowserCtx({ S: state, save: () => {}, today: () => '2026-12-24', logicalDay: () => '2026-12-24', addDays: d => d, rid: () => 'r1' });
  vm.runInContext(matrix, ctx);
  ctx.SFBrain.seedDefaultMatrixGoals();
  assert.deepEqual(state.hub.matrixGoals, []);
  assert.doesNotMatch(matrix, /Clear due flashcards & tricky cards/);
});

test('decision search ignores generic literature words and keeps query terms', () => {
  const bhSrc = fs.readFileSync(path.join(root, 'js/21-behavior-telemetry.js'), 'utf8');
  const resSrc = fs.readFileSync(path.join(root, 'js/11-research-engine.js'), 'utf8');
  const bankSrc = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
  const state = { brain: { searchPriors: {}, researchCache: {} }, sec: {}, lib: [], docs: [], problems: { qaDb: [], savedConcepts: [] }, cards: [], mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, save: () => {}, today: () => '2026-12-23', hasAI: () => false });
  vm.runInContext(bankSrc, ctx);
  vm.runInContext(bhSrc, ctx);
  vm.runInContext(resSrc, ctx);
  const litTitles = q => [...(ctx.SFResearch.runDecisionSearch(q).hits || []).filter(h => h.sourceType === 'Literature').map(h => h.title)];
  assert.deepEqual(litTitles('pressure assessment'), ['High Blood Pressure']);
  assert.deepEqual(litTitles('works'), []);
  assert.deepEqual(litTitles('research'), []);
  assert.ok(litTitles('study and sleep').includes('Circadian Rhythms'));
  assert.equal(litTitles('study and sleep').includes('COPD'), false);
});

test('decision search keeps local hits on distinctive query words', () => {
  const bhSrc = fs.readFileSync(path.join(root, 'js/21-behavior-telemetry.js'), 'utf8');
  const resSrc = fs.readFileSync(path.join(root, 'js/11-research-engine.js'), 'utf8');
  const bankSrc = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
  const state = {
    brain: { searchPriors: {}, researchCache: {} },
    sec: {},
    lib: [{ id: 'n1', title: 'The page notes', hl: [{ txt: 'opens itself' }], course: 'Notes', unit: '1', n: 1 }],
    docs: [],
    problems: { qaDb: [], savedConcepts: [] },
    cards: [
      { id: 'c1', front: 'What is a study plan?', back: 'A schedule for review.', course: 'Physio', unit: '1' },
      { id: 'c2', front: 'How does sleep affect memory?', back: 'Sleep consolidates memory.', course: 'Physio', unit: '1' }
    ],
    mind: { journal: [{ id: 'j1', d: '2026-12-24', txt: 'I studied sleep and felt tired.' }] }
  };
  const ctx = makeBrowserCtx({ S: state, save: () => {}, today: () => '2026-12-24', hasAI: () => false });
  vm.runInContext(bankSrc, ctx);
  vm.runInContext(bhSrc, ctx);
  vm.runInContext(resSrc, ctx);
  const titles = q => [...(ctx.SFResearch.runDecisionSearch(q).hits || []).map(h => h.title)];
  const sleepHits = titles('study and sleep');
  assert.ok(sleepHits.includes('How does sleep affect memory?'));
  assert.equal(sleepHits.includes('What is a study plan?'), false);
  assert.deepEqual(titles('and the'), []);
  assert.deepEqual(titles('the page'), []);
  assert.ok(titles('sleep').includes('How does sleep affect memory?'));
});

test('journal companion stays in English unless the text is actually French', () => {
  const src = fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8');
  const state = { uiLang: 'en', me: { companion: 'adhd' }, brain: {}, plan: { goals: [] }, mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, save: () => {}, document: { readyState: 'complete', addEventListener() {} }, fetch: async () => ({ ok: false }) });
  vm.runInContext(src, ctx);
  const mixed = ctx.SFJournalChat.reply('Please stay with me dans this feeling.', false);
  assert.match(mixed, /sounds like|here with|still open|say a little more|where are you/i);
  assert.doesNotMatch(mixed, /On dirait|encore ouvert|en dire/i);
  const french = ctx.SFJournalChat.reply('Je ne peux pas commencer le travail. Je me sens dispersé.', false);
  assert.match(french, /On dirait|Je suis/i);
  assert.match(ctx.SFJournalChat.reply("I don't want to live.", false), /trusted person|crisis line/i);
  assert.match(ctx.SFJournalChat.reply("I don't want to live anymore.", false), /trusted person|crisis line/i);
  assert.match(ctx.SFJournalChat.reply('Je ne veux plus vivre.', false), /personne de confiance|ligne de crise/i);
  for (const line of ["I don't want to live with this pain.", "I don't want to live with my parents.", "I don't want to live on campus.", "I don't want to live like this.", "I don't want to live through another exam week.", "I don't want to live in Toronto", "I don't want to live at home", "I don't want to live here.", "I don't want to live there.", "I don't want to live alone.", "I don't want to live anymore in Toronto", "I don't want to live anymore at home"]) {
    assert.doesNotMatch(ctx.SFJournalChat.reply(line, false), /crisis line|9-8-8/i, line);
  }
  for (const line of ["J'ai encore plus envie de vivre.", "J'ai envie de plus vivre.", "J'ai encore plus le goût de vivre.", 'plus envie de vivre', 'Je veux plus vivre.', 'Je ne veux plus vivre ici.', 'Je ne veux pas vivre avec mes parents.', 'Je ne veux plus vivre seule.', 'Je ne veux plus vivre à Montréal', 'Je ne veux plus vivre dans cette ville', 'Je ne veux plus vivre chez mes parents']) {
    assert.doesNotMatch(ctx.SFJournalChat.reply(line, false), /ligne de crise|9-8-8/i, line);
  }
  const disappearClinical = ctx.SFJournalChat.reply('I want to disappear into clinical.', false);
  assert.doesNotMatch(disappearClinical, /crisis line|9-8-8/i);
  assert.match(disappearClinical, /clinical/i);
  const weekend = ctx.SFJournalChat.reply('After the exam I just want to disappear for a weekend.', false);
  assert.doesNotMatch(weekend, /crisis line|9-8-8/i);
  assert.match(weekend, /exam/i);
});

test('card generation stays grounded and checked deductions grow the training set', () => {
  const src = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
  const state = { cards: [], studyUnits: [], brain: {} };
  const ctx = makeBrowserCtx({ window: {}, S: state, addCard: (f, b, d) => state.cards.push({ id: 'c' + state.cards.length, front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
  vm.runInContext(src, ctx);
  const note = 'If preload increases, stroke volume increases. Baroreceptors: pressure sensors in the aortic arch that stabilize mean arterial pressure. The SA node is the primary pacemaker of the heart.';
  const made = ctx.window.SFNoteEngine.generateFromText(note, { maxCards: 8 });
  assert.ok(made.cards.length >= 3);
  assert.ok(made.cards.every(c => !/absent or impaired|failure to trigger|loss of inhibition/i.test(`${c.front} ${c.back}`)));
  assert.ok(made.cards.every(c => !/\bif .+ is absent or impaired/i.test(c.front)));
  assert.ok(made.cards.some(c => /preload/i.test(c.front) && /stroke volume/i.test(c.back)));
  assert.ok(made.cards.some(c => /baroreceptor/i.test(c.front)));
  assert.ok(made.cards.some(c => /SA node/i.test(c.front)));
  assert.ok(made.cards.every(c => !/^What is the role or mechanism of node\?/i.test(c.front)));
  const pair = ctx.window.SFNoteEngine.generatePair('If preload increases, stroke volume increases.');
  assert.notEqual(pair.a.front, pair.b.front);
  assert.doesNotMatch(pair.b.front + pair.b.back, /absent or impaired|failure to trigger/i);
  const engine = ctx.window.SFNoteEngine;
  engine.rateGeneratedCard({ front: pair.a.front, back: pair.a.back, genAngle: 'if_cond', sourceText: 'If preload increases, stroke volume increases.' }, 'good', 1);
  engine.rateGeneratedCard({ front: 'What happens if preload increases is absent or impaired?', back: 'Failure to trigger / decrease in stroke volume', genAngle: 'if_not', sourceText: 'If preload increases, stroke volume increases.' }, 'bad', 1);
  const matrix = engine.ensureMatrix();
  assert.ok(matrix.feedback.length >= 2);
  assert.ok(matrix.trainingSet.length >= 2);
  assert.ok(matrix.trainingSet.every(row => row.checked));
  assert.equal(engine.localDeductionOk({ front: 'What happens when preload increases?', back: 'stroke volume increases', source: 'If preload increases, stroke volume increases.', rating: 'good', rule: 'if-then-identity', premise: 'If preload increases, then stroke volume increases' }), true);
  assert.equal(engine.localDeductionOk({ front: 'What happens if preload increases is absent or impaired?', back: 'Failure to trigger / decrease in stroke volume', source: 'If preload increases, stroke volume increases.' }), false);
});

test('card generation stays grounded across a large physiology sample', () => {
  const src = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
  const state = { cards: [], studyUnits: [], brain: {} };
  const ctx = makeBrowserCtx({ window: {}, S: state, addCard: (f, b, d) => state.cards.push({ id: 'c' + state.cards.length, front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
  vm.runInContext(src, ctx);
  const notes = [
    'If preload increases, stroke volume increases.',
    'If arterial pressure falls, perfusion to organs decreases.',
    'Heart failure reduces pump output.',
    'ACE inhibitors block angiotensin converting enzyme and lower blood pressure.',
    'The SA node initiates the heartbeat. The AV node delays the impulse.',
    'Baroreceptors: pressure sensors in the aortic arch that stabilize mean arterial pressure.',
    'Insulin lowers blood glucose by moving glucose into cells.',
    'When ADH is released, water reabsorption in the collecting duct increases.',
    'Hypoventilation raises arterial carbon dioxide.',
    'Surfactant reduces alveolar surface tension.',
    'The Loop of Henle creates the medullary osmotic gradient.',
    'Aldosterone increases sodium reabsorption in the distal nephron.',
    'If afterload increases, stroke volume decreases.',
    'If afterload rises, stroke volume falls unless contractility increases.',
    'Atrial natriuretic peptide is released when atrial walls stretch.',
    'The collecting duct becomes permeable to water when ADH binds.',
    'Coronary blood flow occurs mainly during diastole.',
    'Hemoglobin binds oxygen in the lungs and releases it in tissues.',
    'The diaphragm contracts and thoracic volume increases.',
    'If plasma osmolarity rises, thirst and ADH release increase.',
    'Pepsin begins protein digestion in the stomach.',
    'The liver produces bile that emulsifies fats.',
    'Glomerular filtration rate depends on net filtration pressure.',
    'If intracranial pressure rises, cerebral perfusion falls.',
    'Vitamin D increases intestinal calcium absorption.',
    'Type 1 diabetes is caused by autoimmune destruction of beta cells.',
    'The blood-brain barrier limits which substances enter brain tissue.',
    'If airway resistance increases, airflow decreases.',
    'Platelets form a plug at the site of vessel injury.',
    'Cortisol raises blood glucose during stress.',
    'The proximal tubule reabsorbs most filtered sodium and water.',
    'If venous return increases, end-diastolic volume increases.',
    'Myelin increases conduction speed along the axon.',
    'If temperature rises, enzyme activity increases until denaturation.',
    'The sinoatrial node sets the pace because it depolarizes fastest.',
    'Negative feedback keeps hormone levels near a set point.',
    'If oxygen delivery falls, tissues shift toward anaerobic metabolism.',
    'Bicarbonate buffers excess hydrogen ions in blood.',
    'The juxtaglomerular apparatus releases renin when renal perfusion falls.',
    'Bile salts emulsify fats in the small intestine.',
    'Vitamin K is required for clotting factor synthesis.',
    'The cerebellum coordinates movement but does not initiate it.',
    'If ADH is absent, the collecting duct stays impermeable to water.',
    'Acetylcholine slows the SA node.',
    'Renin converts angiotensinogen to angiotensin I.',
    'Angiotensin II constricts arterioles and raises blood pressure.',
    'The macula densa senses sodium chloride in the distal tubule.',
    'Carbonic anhydrase catalyzes the conversion of carbon dioxide and water.',
    'Cholecystokinin causes the gallbladder to contract.',
    'The cerebellum coordinates movement but does not initiate it.',
    'The juxtaglomerular apparatus releases renin when renal perfusion falls.',
    'Type 1 diabetes is caused by autoimmune destruction of beta cells.',
    'The blood-brain barrier limits which substances enter brain tissue.',
    'The medulla oblongata controls breathing rate.',
    'The small intestine absorbs amino acids.',
    'Secretin is released when acid enters the duodenum.',
    'When plasma volume expands, atrial stretch increases.',
    'The cerebellum receives input from the vestibular system.',
    'The diaphragm relaxes and thoracic volume decreases.',
    'The SA node fires when its pacemaker potential reaches threshold.',
    'The lens changes shape to focus light on the retina.',
    'Glucagon raises blood glucose between meals.'
  ];
  let cards = 0;
  notes.forEach(note => {
    const made = ctx.window.SFNoteEngine.generateFromText(note, { maxCards: 8 });
    assert.ok(made.cards.length >= 1, note);
    made.cards.forEach(card => {
      cards += 1;
      const blob = `${card.front} ${card.back}`;
      const plainFront = String(card.front || '').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1');
      assert.doesNotMatch(blob, /absent or impaired|failure to trigger|loss of inhibition|unopposed/i);
      assert.doesNotMatch(card.front, /role or mechanism of node/i);
      if (/^(?:the )?(?:sa|av|sinoatrial) node\b/i.test(note)) assert.match(plainFront, /SA node|AV node|sinoatrial/i);
      if (/\b(?:sa|av) node\b/i.test(note)) assert.ok(made.cards.some(item => /SA node|AV node|sinoatrial/i.test(item.front)), note);
      if (/\bheart failure\b/i.test(note)) assert.match(plainFront, /heart failure/i);
      if (/\bace inhibitors\b/i.test(note)) assert.match(plainFront, /ACE inhibitors/i);
      if (/\bbile salts\b/i.test(note)) assert.match(plainFront, /bile salts/i);
      if (/\bvitamin k\b/i.test(note)) assert.match(plainFront, /vitamin k/i);
      if (/\bcerebellum\b/i.test(note)) assert.match(plainFront, /the cerebellum|cerebellum coordinates/i);
      if (/\bmacula densa\b/i.test(note)) assert.match(plainFront, /macula densa/i);
      if (/\bcarbonic anhydrase\b/i.test(note)) assert.match(plainFront, /carbonic anhydrase/i);
      if (/\bjuxtaglomerular apparatus\b/i.test(note) && /\bwhen\b/i.test(note)) assert.ok(made.cards.some(item => /renal perfusion falls/i.test(item.front)), note);
      if (/\btype 1 diabetes\b/i.test(note)) assert.match(card.front, /What is Type 1 diabetes|diabetes is caused|Type 1/i);
      if (/\bblood-brain barrier\b/i.test(note)) assert.doesNotMatch(card.front, /blood-\{\{c\d+::brain\}\}/i);
      if (/^Baroreceptors:/i.test(note)) assert.ok(made.cards.some(item => /What are Baroreceptors/i.test(item.front)), note);
      if (/\bwhen\b/i.test(note) && !/^(?:if|when)\b/i.test(note)) {
        assert.ok(made.cards.some(item => /^What happens when /i.test(item.front)), note);
      }
      if (/\bunless\b/i.test(note)) assert.ok(made.cards.every(item => !/\bis absent\?/i.test(item.front)), note);
      if (/\bmedulla oblongata\b/i.test(note)) assert.ok(made.cards.some(item => /medulla oblongata/i.test(item.front)), note);
      if (/\bsmall intestine\b/i.test(note) && /^The small intestine\b/i.test(note)) assert.ok(made.cards.some(item => /small intestine/i.test(item.front)), note);
      if (/\breceives input\b/i.test(note)) assert.ok(made.cards.every(item => !/receives input from the vestibular\?/i.test(item.front)), note);
      if (/\brelaxes and thoracic\b/i.test(note)) assert.ok(made.cards.some(item => /What does the diaphragm do\?/i.test(item.front)), note);
      if (/\bpacemaker potential reaches threshold\b/i.test(note)) assert.ok(made.cards.some(item => /SA node pacemaker potential reaches threshold/i.test(item.front)), note);
      if (/\blens changes shape\b/i.test(note)) assert.ok(made.cards.some(item => /What does the lens do\?/i.test(item.front)), note);
      if (/\bglucagon raises\b/i.test(note)) assert.ok(made.cards.some(item => /What does Glucagon do\?/i.test(item.front)), note);
      if (/\bvenous return\b/i.test(note)) assert.ok(made.cards.some(item => /venous return/i.test(item.front)), note);
      assert.doesNotMatch(card.front, /\bif\s+if\b|\bdoes\b.+\b(?:and|causes)\b.+\bdo\?/i);
      assert.doesNotMatch(card.front, /\{\{c\d+::[^}]+\}\}[A-Za-z]/);
      const sourceWords = new Set(note.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
      String(card.back || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 5).forEach(word => {
        assert.equal(sourceWords.has(word), true, `${note} invented ${word} in ${card.back}`);
      });
      const grounded = String(card.back || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 5).some(w => note.toLowerCase().includes(w)) || /\{\{c\d+::/.test(card.front);
      assert.equal(grounded, true, `${note} -> ${card.front} / ${card.back}`);
    });
  });
  assert.ok(cards >= 36);
});

test('nursing action notes make grounded action cards without dropping physiology cards', () => {
  const src = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
  const state = { cards: [], studyUnits: [], brain: {} };
  const ctx = makeBrowserCtx({ window: {}, S: state, addCard: (f, b, d) => state.cards.push({ id: 'c' + state.cards.length, front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
  vm.runInContext(src, ctx);
  const hold = ctx.window.SFNoteEngine.generateFromText('Hold the dose if the heart rate is below 60 bpm.', { maxCards: 8 });
  assert.ok(hold.cards.some(card => /heart rate is below 60 bpm: what should you do/i.test(card.front) && /Hold the dose/i.test(card.back)));
  assert.ok(hold.cards.some(card => /Hold the dose if the heart rate is below \{\{c1::60 bpm\}\}/i.test(card.front)));
  assert.ok(hold.cards.every(card => !/^What is Hold\?/i.test(card.front)));
  const dense = [
    'The SA node sets the pace of the heart.',
    'The AV node delays the impulse before it reaches the ventricles.',
    'The bundle of His carries the impulse toward the ventricles.',
    'Purkinje fibers spread the impulse through the ventricles.',
    'The left ventricle ejects blood into the aorta.',
    'Baroreceptors sense stretch in the aortic arch.',
    'The diaphragm relaxes and thoracic volume falls.',
    'Cholecystokinin causes the gallbladder to contract.',
    'Bile salts emulsify fats in the small intestine.',
    'The juxtaglomerular apparatus releases renin when renal perfusion falls.',
    'Macula densa cells sense sodium in the distal tubule.',
    'Carbonic anhydrase forms carbonic acid in red cells.',
    'The medulla oblongata sets the respiratory rhythm.',
    'The cerebellum coordinates balance and fine movement.',
    'Thyroid gland follicles store thyroglobulin.',
    'Vitamin K is needed to make clotting factors.',
    'ACE inhibitors block angiotensin converting enzyme.',
    'Heart failure reduces forward cardiac output.',
    'The small intestine absorbs digested nutrients.',
    'Sodium channels open when the membrane depolarizes to threshold.',
    'Hold the dose if the heart rate is below 60 bpm.',
    'If potassium is below 3.5 mmol/L, notify the prescriber.',
    'Infuse at 125 mL/hour.',
    'Normal adult heart rate is 60 to 100 bpm.',
    'The sinoatrial node starts each heartbeat.'
  ].join(' ');
  for (const maxCards of [8, 12, 24]) {
    const made = ctx.window.SFNoteEngine.generateFromText(dense, { maxCards });
    assert.ok(made.cards.length <= maxCards, `maxCards ${maxCards} made ${made.cards.length}`);
    assert.ok(made.cards.some(card => /heart rate is below 60 bpm: what should you do/i.test(card.front)), `action 60 bpm at ${maxCards}`);
    assert.ok(made.cards.some(card => /potassium is below 3.5 mmol\/L: what should you do/i.test(card.front)), `action potassium at ${maxCards}`);
    assert.ok(made.cards.some(card => /\{\{c1::60 bpm\}\}/.test(card.front)), `cloze 60 bpm at ${maxCards}`);
    assert.ok(made.cards.some(card => /\{\{c1::3.5 mmol\/L\}\}/.test(card.front)), `cloze potassium at ${maxCards}`);
    assert.ok(made.cards.some(card => /\{\{c1::125 mL\/hour\}\}/.test(card.front)), `cloze infusion at ${maxCards}`);
  }
  const notify = ctx.window.SFNoteEngine.generateFromText('If potassium is below 3.5 mmol/L, notify the prescriber.', { maxCards: 8 });
  assert.ok(notify.cards.some(card => /potassium is below 3.5 mmol\/L: what should you do/i.test(card.front) && /notify the prescriber/i.test(card.back)));
  const french = ctx.window.SFNoteEngine.generateFromText('Si la fréquence cardiaque est inférieure à 60 bpm, avisez le médecin.', { maxCards: 8 });
  assert.ok(french.cards.some(card => /que devez-vous faire/i.test(card.front) && /avisez le médecin/i.test(card.back)));
  const cause = ctx.window.SFNoteEngine.generateFromText('Cholecystokinin causes the gallbladder to contract.', { maxCards: 8 });
  assert.ok(cause.cards.some(card => /What does Cholecystokinin do\?/i.test(card.front)));
  const range = ctx.window.SFNoteEngine.generateFromText('Normal adult heart rate is 60 to 100 bpm.', { maxCards: 8 });
  assert.ok(range.cards.some(card => /What is Normal adult heart rate/i.test(card.front)));
  assert.ok(range.cards.some(card => /\{\{c1::60 to 100 bpm\}\}/.test(card.front)));
  const infusion = ctx.window.SFNoteEngine.generateFromText('Infuse at 125 mL/hour.', { maxCards: 8 });
  assert.ok(infusion.cards.some(card => /\{\{c1::125 mL\/hour\}\}/.test(card.front)));
  infusion.cards.forEach(card => assert.doesNotMatch(card.front, /\{\{c\d+::[^}]+\}\}[A-Za-z]/));
});

test('unseen journal lines get a specific reflection and stay local', async () => {
  const src = fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8');
  const pre = JSON.parse(fs.readFileSync(path.join(root, 'data/journal-companion-pretrain.json'), 'utf8'));
  const state = { uiLang: 'en', me: { companion: 'adhd' }, brain: {}, plan: { goals: [] }, mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, save: () => {}, document: { readyState: 'complete', addEventListener() {} }, fetch: async () => ({ ok: false }) });
  vm.runInContext(src, ctx);
  ctx.SFJournalChat.applyPretrain(pre);
  const samplesBefore = (state.brain.journalMatrix && state.brain.journalMatrix.samples) || 0;
  const lines = [
    ['The bus never came and my hands went numb waiting.', /wait|braced|body/i],
    ['I keep checking the portal even though nothing will change.', /refresh|settle/i],
    ['It got quiet after clinic and I did not want the quiet.', /hush|followed|sit with/i],
    ['J’ai menti et j’ai dit que j’allais bien.', /On dirait|allait|côté/i]
  ];
  lines.forEach(([line, expect]) => {
    const reply = ctx.SFJournalChat.reply(line, false);
    assert.match(reply, expect, line);
    assert.doesNotMatch(reply, /this is still sitting with you, and I am here|what you just wrote is still with you|Je suis avec toi dans ce que tu viens/i);
  });
  assert.equal((state.brain.journalMatrix && state.brain.journalMatrix.samples) || 0, samplesBefore);
  const crisisUser = 'I feel unsafe inside my own head tonight.';
  const crisisReply = ctx.SFJournalChat.reply(crisisUser, false);
  assert.match(crisisReply, /crisis line|9-8-8/i);
  state.brain.journalMatrix.trainingSet = [{ user: crisisUser, reply: 'It sounds like this is still with you. Do you want to say a little more?', rating: 'good', checked: true }];
  assert.equal(ctx.SFJournalChat.reply(crisisUser, false), crisisReply);
  const elevator = ctx.SFJournalChat.reply('The elevator was broken so I climbed six flights and arrived already behind.', false);
  assert.doesNotMatch(elevator, /money worry/i);
  assert.match(elevator, /climb|started/i);
  const slide = ctx.SFJournalChat.reply('I reread the same lecture slide until the words stopped meaning anything.', false);
  assert.doesNotMatch(slide, /the exam is still/i);
  assert.match(slide, /page|meaning/i);
  const receipt = ctx.SFJournalChat.reply('I bought groceries and then stared at the receipt longer than I meant to.', false);
  assert.doesNotMatch(receipt, /food and getting around/i);
  assert.match(receipt, /receipt|purchase/i);
  const perfusion = (() => {
    const cardSrc = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
    const cardState = { cards: [], studyUnits: [], brain: {} };
    const cardCtx = makeBrowserCtx({ window: {}, S: cardState, addCard: (f, b, d) => cardState.cards.push({ front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
    vm.runInContext(cardSrc, cardCtx);
    return cardCtx.window.SFNoteEngine.generateFromText('The juxtaglomerular apparatus releases renin when renal perfusion falls.', { maxCards: 4 });
  })();
  assert.ok(perfusion.cards.some(card => /renal perfusion falls/i.test(card.front)));
  assert.ok(perfusion.cards.every(card => !/when juxtaglomerular apparatus\?/i.test(card.front)));
  const praise = ctx.SFJournalChat.reply('The preceptor said good job and I spent the walk home finding the mistake.', false);
  assert.doesNotMatch(praise, /correction landed in public/i);
  assert.match(praise, /praise|mistake/i);
  const later = ctx.SFJournalChat.reply('I opened the email, saw the subject line, and left it for later again.', false);
  assert.doesNotMatch(later, /waiting on a result/i);
  const colon = (() => {
    const cardSrc = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
    const cardState = { cards: [], studyUnits: [], brain: {} };
    const cardCtx = makeBrowserCtx({ window: {}, S: cardState, addCard: (f, b, d) => cardState.cards.push({ front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
    vm.runInContext(cardSrc, cardCtx);
    return cardCtx.window.SFNoteEngine.generateFromText('Baroreceptors: pressure sensors in the aortic arch that stabilize mean arterial pressure.', { maxCards: 4 });
  })();
  assert.ok(colon.cards.some(card => /What are Baroreceptors/i.test(card.front)));
  assert.ok(colon.cards.every(card => !/pressure sensors in the aortic\?/i.test(card.front)));
  const cardFix = (() => {
    const cardSrc = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
    const cardState = { cards: [], studyUnits: [], brain: {} };
    const cardCtx = makeBrowserCtx({ window: {}, S: cardState, addCard: (f, b, d) => cardState.cards.push({ front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
    vm.runInContext(cardSrc, cardCtx);
    return {
      sphincter: cardCtx.window.SFNoteEngine.generateFromText('The lower esophageal sphincter prevents reflux.', { maxCards: 4 }),
      hormone: cardCtx.window.SFNoteEngine.generateFromText('Thyroid hormone is released by the thyroid gland.', { maxCards: 4 }),
      membrane: cardCtx.window.SFNoteEngine.generateFromText('When its membrane potential falls, the neuron depolarizes.', { maxCards: 4 }),
      diagram: cardCtx.window.SFNoteEngine.generateFromText('Figure 1: left ventricle, right ventricle, aorta', { maxCards: 6 })
    };
  })();
  assert.ok(cardFix.sphincter.cards.some(card => /lower esophageal sphincter/i.test(card.front)));
  const pluralVerbs = (() => {
    const cardSrc = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
    const cardState = { cards: [], studyUnits: [], brain: {} };
    const cardCtx = makeBrowserCtx({ window: {}, S: cardState, addCard: (f, b, d) => cardState.cards.push({ front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
    vm.runInContext(cardSrc, cardCtx);
    return {
      lower: cardCtx.window.SFNoteEngine.generateFromText('Baroreceptors lower heart rate.', { maxCards: 4 }),
      prevent: cardCtx.window.SFNoteEngine.generateFromText('Sphincters prevent reflux.', { maxCards: 4 }),
      filter: cardCtx.window.SFNoteEngine.generateFromText('Kidneys filter blood.', { maxCards: 4 }),
      change: cardCtx.window.SFNoteEngine.generateFromText('Lenses change shape.', { maxCards: 4 })
    };
  })();
  assert.ok(pluralVerbs.lower.cards.some(card => /What do Baroreceptors do\?/i.test(card.front)));
  assert.ok(pluralVerbs.prevent.cards.some(card => /What do Sphincters do\?/i.test(card.front)));
  assert.ok(pluralVerbs.filter.cards.some(card => /What do Kidneys do\?/i.test(card.front)));
  assert.ok(pluralVerbs.change.cards.some(card => /What do Lenses do\?/i.test(card.front)));
  assert.ok(cardFix.hormone.cards.some(card => /thyroid hormone/i.test(card.front)));
  assert.ok(cardFix.membrane.cards.every(card => !/membrane potential membrane potential/i.test(card.front)));
  assert.ok(cardFix.diagram.cards.some(card => /left ventricle|right ventricle/i.test(`${card.front} ${card.back}`)));
  const trailing = (() => {
    const cardSrc = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
    const cardState = { cards: [], studyUnits: [], brain: {} };
    const cardCtx = makeBrowserCtx({ window: {}, S: cardState, addCard: (f, b, d) => cardState.cards.push({ front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
    vm.runInContext(cardSrc, cardCtx);
    return cardCtx.window.SFNoteEngine.generateFromText('Sodium channels open when the membrane depolarizes to threshold.', { maxCards: 4 });
  })();
  assert.ok(trailing.cards.some(card => /membrane depolarizes to threshold/i.test(card.front) && /sodium channels open/i.test(card.back)));
  const pluralPair = (() => {
    const cardSrc = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
    const cardState = { cards: [], studyUnits: [], brain: { cardGenMatrix: { clozeRatio: 0.05 } } };
    const cardCtx = makeBrowserCtx({ window: {}, S: cardState, addCard: (f, b, d) => cardState.cards.push({ front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
    vm.runInContext(cardSrc, cardCtx);
    return cardCtx.window.SFNoteEngine.generatePair('Bile salts emulsify fats in the small intestine.');
  })();
  assert.doesNotMatch(`${pluralPair.a.front} ${pluralPair.b.front}`, /What does (?:the )?bile salts do\?/i);
  assert.match(pluralPair.a.front, /What do (?:the )?Bile salts do\?/i);
  assert.match(pluralPair.b.front, /What are (?:the )?Bile salts\?/i);
  const plateletPair = (() => {
    const cardSrc = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
    const cardState = { cards: [], studyUnits: [], brain: { cardGenMatrix: { clozeRatio: 0.05 } } };
    const cardCtx = makeBrowserCtx({ window: {}, S: cardState, addCard: (f, b, d) => cardState.cards.push({ front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
    vm.runInContext(cardSrc, cardCtx);
    return cardCtx.window.SFNoteEngine.generatePair('Platelets form a plug at the site of vessel injury.');
  })();
  assert.doesNotMatch(`${plateletPair.a.front} ${plateletPair.b.front}`, /What does Platelets do\?/i);
  assert.match(plateletPair.b.front, /What are Platelets\?/i);
  assert.equal(ctx.SFJournalChat.intentOf('This example finally made the pathway click.'), 'open');
  assert.notEqual(ctx.SFJournalChat.intentOf('A mood shift hit before dinner.'), 'clinical');
  assert.equal(ctx.SFJournalChat.intentOf('Night shift starts in an hour and I already want the night to be over.'), 'clinical');
  const exampleReply = ctx.SFJournalChat.reply('This example finally made the pathway click.', false);
  assert.doesNotMatch(exampleReply, /the exam is still/i);
  const moodReply = ctx.SFJournalChat.reply('A mood shift hit before dinner.', false);
  assert.doesNotMatch(moodReply, /clinical left|from that shift/i);
  const speech = ctx.SFJournalChat.reply('I practiced the speech in the shower and lost it in the hallway.', false);
  assert.doesNotMatch(speech, /clinical moment|left the floor|from that shift/i);
  assert.match(speech, /practice|words|hall/i);
  const watched = ctx.SFJournalChat.reply('The group chat kept going and I watched without typing.', false);
  assert.doesNotMatch(watched, /reaching out and getting no return/i);
  assert.match(watched, /chat|typing|outside/i);
  assert.doesNotMatch(ctx.SFJournalChat.reply('J’ai dit que je comprenais et je n’ai rien compris.', false), /ce que tu viens d’écrire est encore là/i);
  const leftoverHoldouts = [
    ['I underlined the whole page and still could not say what the paragraph meant.', /page was marked, and the meaning still did not stay/i],
    ['The tutor smiled and I assumed the smile meant I had missed something.', /smile was read as a miss/i],
    ['I packed my bag the night before and still left the notebook on the desk.', /notebook stayed behind/i],
    ['I drafted the apology and then deleted it before it could be sent.', /apology was written, then taken back/i],
    ['I stayed after lab to wash the glassware that was not mine.', /task that was not yours/i],
    ['My name was on the list and I still checked it twice.', /list already had you, and checking it still did not settle/i],
    ['The recording played and I realized I had been staring at the wall.', /recording ran, and your attention was somewhere else/i],
    ['My shoes were by the door and I still had not gone in.', /ready at the door, and going in still did not happen/i],
    ['The group decided without me and I said that was fine.', /decision happened without you, and you called that fine/i],
    ['I rewrote the subject line and never opened a new message.', /heading kept changing, and the message itself was never started/i],
    ['Someone asked what I thought and I repeated their sentence back.', /their words came back out, and yours stayed unsaid/i],
    ['The bus was early and I still felt late.', /ride arrived ahead of time, and you still felt behind/i],
    ['I put the graded paper face down and did not turn it over.', /sheet stayed turned away, and reading it waited/i],
    ['My friend said proud and I changed the topic to the weather.', /kind words landed, and the subject moved somewhere safer/i],
    ['The highlighter ran dry and I took that as a reason to stop.', /marker stopping became a reason to stop too/i],
    ['I opened the calendar, saw tomorrow, and closed the laptop.', /next day was on the screen, and the computer closed on it/i],
    ['I said I was fine before anyone asked.', /easy answer came out first, with no question yet/i]
  ];
  leftoverHoldouts.forEach(([line, expect]) => {
    const reply = ctx.SFJournalChat.reply(line, false);
    assert.doesNotMatch(reply, /what you just wrote is still with you/i, line);
    assert.match(reply, expect, line);
  });
  const frenchHoldouts = [
    ['J’ai souligné toute la page et je n’ai rien retenu.', /page a été marquée, et que le sens n’est pas resté/i],
    ['Le tuteur a souri et j’ai cru que j’avais raté quelque chose.', /sourire a été lu comme un manque/i],
    ['J’ai préparé mon sac et j’ai oublié le cahier.', /sac était prêt, et que le cahier est resté derrière/i],
    ['On m’a gardé une place et je me suis assis derrière.', /place était là, et que tu t’es mis un rang plus loin/i],
    ['J’ai écrit des excuses et je les ai effacées.', /mot a été écrit, puis retiré avant de partir/i]
  ];
  frenchHoldouts.forEach(([line, expect]) => {
    const reply = ctx.SFJournalChat.reply(line, false);
    assert.doesNotMatch(reply, /ce que tu viens d’écrire est encore là/i, line);
    assert.match(reply, expect, line);
  });
  const matcherOnly = makeBrowserCtx({ S: { uiLang: 'en', me: { companion: 'adhd' }, brain: {}, plan: { goals: [] }, mind: { journal: [] } }, save: () => {}, document: { readyState: 'complete', addEventListener() {} }, fetch: async () => ({ ok: false }) });
  vm.runInContext(src, matcherOnly);
  leftoverHoldouts.concat(frenchHoldouts).forEach(([line, expect]) => {
    const reply = matcherOnly.SFJournalChat.reply(line, false);
    assert.match(reply, expect, `matcher ${line}`);
    assert.doesNotMatch(reply, /what you just wrote is still with you|ce que tu viens d’écrire est encore là/i, line);
  });
  const laptopAway = ctx.SFJournalChat.reply('I closed the laptop without looking.', false);
  assert.match(laptopAway, /result was there|stepped away|reading/i);
  assert.doesNotMatch(laptopAway, /next day was on the screen|computer closed on it/i);
  const gradeAway = ctx.SFJournalChat.reply('I saw the grade and closed the laptop without looking.', false);
  assert.match(gradeAway, /result was there|stepped away|reading/i);
  assert.doesNotMatch(gradeAway, /next day was on the screen|computer closed on it/i);
  const checkedTwice = ctx.SFJournalChat.reply('I already checked it twice.', false);
  assert.match(checkedTwice, /checking|settled/i);
  assert.doesNotMatch(checkedTwice, /list already had you/i);
  const doorLocked = ctx.SFJournalChat.reply('I already checked it twice and the door still did not feel locked.', false);
  assert.match(doorLocked, /checking|settled/i);
  assert.doesNotMatch(doorLocked, /list already had you/i);
  const askedFine = ctx.SFJournalChat.reply('They asked if I was okay and I said that was fine.', false);
  assert.match(askedFine, /question landed|moved away|answer/i);
  assert.doesNotMatch(askedFine, /decision happened without you/i);
  const parentFine = ctx.SFJournalChat.reply('My parent asked and I said that was fine.', false);
  assert.match(parentFine, /saying fine|call easy|alone with the rest/i);
  assert.doesNotMatch(parentFine, /decision happened without you/i);
  const stopScroll = ctx.SFJournalChat.reply('I needed a reason to stop scrolling.', false);
  assert.match(stopScroll, /scroll|stopping felt harder/i);
  assert.doesNotMatch(stopScroll, /marker stopping/i);
  const clinicalBag = ctx.SFJournalChat.reply('I packed my bag and left for clinical.', false);
  assert.match(clinicalBag, /clinical left/i);
  assert.doesNotMatch(clinicalBag, /notebook stayed behind/i);
  const packedNotebookClinical = ctx.SFJournalChat.reply('I packed my bag with my notebook and left for clinical.', false);
  assert.match(packedNotebookClinical, /clinical left/i);
  assert.doesNotMatch(packedNotebookClinical, /notebook stayed behind/i);
  const notebookInBagClinical = ctx.SFJournalChat.reply('I packed my bag and put the notebook in it before clinical.', false);
  assert.match(notebookInBagClinical, /clinical left/i);
  assert.doesNotMatch(notebookInBagClinical, /notebook stayed behind/i);
  const stillHaveNotebook = ctx.SFJournalChat.reply('I packed my bag and still have the notebook.', false);
  assert.doesNotMatch(stillHaveNotebook, /notebook stayed behind/i);
  const leftNotebook = ctx.SFJournalChat.reply('I packed my bag the night before and still left the notebook on the desk.', false);
  assert.match(leftNotebook, /notebook stayed behind/i);
  const noticedNotebook = ctx.SFJournalChat.reply('I packed my bag after I noticed the notebook on the desk.', false);
  assert.doesNotMatch(noticedNotebook, /notebook stayed behind/i);
  assert.match(noticedNotebook, /still with you|what you just wrote/i);
  const wouldNotForget = ctx.SFJournalChat.reply('I packed my bag so I would not forget the notebook.', false);
  assert.doesNotMatch(wouldNotForget, /notebook stayed behind/i);
  assert.match(wouldNotForget, /still with you|what you just wrote/i);
  const forgetMyNotebook = ctx.SFJournalChat.reply('I packed my bag so I would not forget my notebook.', false);
  assert.doesNotMatch(forgetMyNotebook, /notebook stayed behind/i);
  assert.match(forgetMyNotebook, /still with you|what you just wrote/i);
  const wouldntForget = ctx.SFJournalChat.reply('I packed my bag so I wouldn’t forget the notebook.', false);
  assert.doesNotMatch(wouldntForget, /notebook stayed behind/i);
  assert.match(wouldntForget, /still with you|what you just wrote/i);
  const forgotNotebook = ctx.SFJournalChat.reply('I packed my bag and forgot the notebook.', false);
  assert.match(forgotNotebook, /notebook stayed behind/i);
  assert.match(matcherOnly.SFJournalChat.reply('I packed my bag and forgot the notebook.', false), /notebook stayed behind/i);
  const negatedNotebookLines = [
    'I packed my bag and never forgot the notebook.',
    'I packed my bag and haven’t forgotten the notebook.',
    'I packed my bag and have not forgotten the notebook.',
    'I packed my bag and did not forget the notebook.'
  ];
  negatedNotebookLines.forEach(line => {
    const reply = ctx.SFJournalChat.reply(line, false);
    assert.doesNotMatch(reply, /notebook stayed behind/i, line);
    assert.match(reply, /still with you|what you just wrote/i, line);
    assert.doesNotMatch(matcherOnly.SFJournalChat.reply(line, false), /notebook stayed behind/i, `matcher ${line}`);
  });
  const forgottenNotebookInBag = ctx.SFJournalChat.reply('I packed the forgotten notebook in my bag.', false);
  assert.doesNotMatch(forgottenNotebookInBag, /notebook stayed behind/i);
  const packedForgottenNotebookLines = [
    'I packed my bag with the forgotten notebook.',
    'I packed my bag, with the forgotten notebook.',
    'I packed my bag with my forgotten notebook.',
    'I packed my bag and the forgotten notebook was in it.',
    'I packed my bag and have not yet forgotten the notebook.',
    'I packed my bag and haven’t yet forgotten the notebook.',
    "I packed my bag and haven't yet forgotten the notebook.",
    'I packed my bag and never left the notebook.',
    'I packed my bag and have not left the notebook.',
    'I packed my bag and have not yet left the notebook.'
  ];
  const leftForgottenNotebookLines = [
    'I packed my bag and left the forgotten notebook on the desk.',
    'I packed my bag and left my forgotten notebook.',
    'I packed my bag and forgotten the notebook.',
    'I packed my bag and the forgotten notebook was left on the desk.',
    'I packed my bag and the notebook was forgotten.',
    'I packed my bag and misplaced the forgotten notebook.',
    'I packed my bag and left behind the forgotten notebook.',
    'I packed my bag and left the notebook behind.'
  ];
  const mentionedForgottenNotebookLines = [
    'I packed my bag with the forgotten notebook.',
    'I packed my bag and found the forgotten notebook.',
    'I packed my bag and remembered the forgotten notebook.',
    'I packed my bag and picked up the forgotten notebook.',
    'I packed my bag and still have the forgotten notebook.',
    'I packed my bag and still have the forgotten notebook in it.',
    'I packed my bag and checked the forgotten notebook.',
    'I packed my bag and opened the forgotten notebook.',
    'I packed my bag and used the forgotten notebook.',
    'I packed my bag after I noticed the forgotten notebook on the desk.',
    'I packed my bag after I saw the forgotten notebook on the desk.',
    'I packed my bag because the forgotten notebook was on the list.'
  ];
  leftForgottenNotebookLines.forEach(line => {
    const reply = ctx.SFJournalChat.reply(line, false);
    assert.match(reply, /notebook stayed behind/i, line);
    assert.match(matcherOnly.SFJournalChat.reply(line, false), /notebook stayed behind/i, `matcher ${line}`);
  });
  packedForgottenNotebookLines.concat(mentionedForgottenNotebookLines).forEach(line => {
    const reply = ctx.SFJournalChat.reply(line, false);
    assert.doesNotMatch(reply, /notebook stayed behind/i, line);
    assert.match(reply, /still with you|what you just wrote/i, line);
    assert.doesNotMatch(matcherOnly.SFJournalChat.reply(line, false), /notebook stayed behind/i, `matcher ${line}`);
  });
  const groupOnly = ctx.SFJournalChat.reply('The group decided without me.', false);
  assert.doesNotMatch(groupOnly, /called that fine/i);
  const groupFine = ctx.SFJournalChat.reply('The group decided without me and I said that was fine.', false);
  assert.match(groupFine, /called that fine/i);
  const highlighterOnly = ctx.SFJournalChat.reply('The highlighter ran dry during lecture.', false);
  assert.doesNotMatch(highlighterOnly, /reason to stop/i);
  const highlighterStop = ctx.SFJournalChat.reply('The highlighter ran dry and I took that as a reason to stop.', false);
  assert.match(highlighterStop, /reason to stop/i);
  const inventedLines = [
    ['The tutor smiled and I missed something.', /smile was read as a miss/i],
    ['The tutor smiled and I missed something on the exam.', /smile was read as a miss/i],
    ['Le tuteur a souri et j’ai raté quelque chose à l’examen.', /sourire a été lu comme un manque/i],
    ['My friend said proud of the weather today.', /subject moved somewhere safer/i],
    ['My friend said proud and the weather was bad.', /subject moved somewhere safer/i],
    ['I opened the calendar and closed the laptop.', /next day was on the screen/i],
    ['I opened the calendar to check a birthday and closed the laptop.', /next day was on the screen/i],
    ['The graded paper was face down on the counter.', /reading it waited/i],
    ['I put the graded paper face down because the desk was wet.', /reading it waited/i],
    ['The highlighter ran dry and I took that as a reason to leave.', /reason to stop too/i],
    ['The group decided without me and I said it was fine to leave.', /called that fine/i],
    ['I drafted the apology and deleted a word.', /taken back before it could go/i],
    ['J’ai des excuses et j’ai les notes, je les ai effacées.', /mot a été écrit/i],
    ['Mes excuses sont prêtes, et les notes sont effacées.', /mot a été écrit/i]
  ];
  inventedLines.forEach(([line, invented]) => {
    assert.doesNotMatch(ctx.SFJournalChat.reply(line, false), invented, line);
    assert.doesNotMatch(matcherOnly.SFJournalChat.reply(line, false), invented, `matcher ${line}`);
  });
  const frenchUi = makeBrowserCtx({ S: { uiLang: 'fr', me: { companion: 'adhd' }, brain: {}, plan: { goals: [] }, mind: { journal: [] } }, save: () => {}, document: { readyState: 'complete', addEventListener() {} }, fetch: async () => ({ ok: false }) });
  vm.runInContext(src, frenchUi);
  ['J’ai des excuses et j’ai les notes, je les ai effacées.', 'Mes excuses sont prêtes, et les notes sont effacées.'].forEach(line => {
    assert.doesNotMatch(frenchUi.SFJournalChat.reply(line, false), /mot a été écrit/i, line);
  });
  const examSmile = ctx.SFJournalChat.reply('The tutor smiled and I missed something on the exam.', false);
  assert.match(examSmile, /exam is still taking up more room/i);
  const frenchExamSmile = ctx.SFJournalChat.reply('Le tuteur a souri et j’ai raté quelque chose à l’examen.', false);
  assert.match(frenchExamSmile, /examen occupe encore beaucoup de place/i);
  const highlighterScroll = ctx.SFJournalChat.reply('The highlighter ran dry and I took that as a reason to stop scrolling.', false);
  assert.match(highlighterScroll, /stopping felt harder than staying with the scroll/i);
  assert.doesNotMatch(highlighterScroll, /marker stopping became a reason to stop/i);
  const repeatedGroupChat = ctx.SFJournalChat.reply('Someone asked what I thought and I repeated their sentence back in the group chat.', false);
  assert.match(repeatedGroupChat, /reaching out and getting no return/i);
  assert.doesNotMatch(repeatedGroupChat, /words came back out/i);
  const patientIn = ctx.SFJournalChat.reply('The patient had not gone in.', false);
  assert.match(patientIn, /clinical moment|left the floor/i);
  assert.doesNotMatch(patientIn, /ready at the door|going in still did not happen/i);
  const frenchClinicalBag = ctx.SFJournalChat.reply('J’ai préparé mon sac pour aller en clinique.', false);
  assert.match(frenchClinicalBag, /moment clinique/i);
  assert.doesNotMatch(frenchClinicalBag, /cahier est resté derrière/i);
  const frenchForgotNotebook = ctx.SFJournalChat.reply('J’ai préparé mon sac et j’ai oublié le cahier.', false);
  assert.match(frenchForgotNotebook, /cahier est resté derrière/i);
  const frenchKeptNotebook = ctx.SFJournalChat.reply('J’ai préparé mon sac et je n’ai pas oublié le cahier.', false);
  assert.doesNotMatch(frenchKeptNotebook, /cahier est resté derrière/i);
  assert.doesNotMatch(matcherOnly.SFJournalChat.reply('J’ai préparé mon sac et je n’ai pas oublié le cahier.', false), /cahier est resté derrière/i);
  const frenchKeptNotebookStraight = ctx.SFJournalChat.reply("J'ai préparé mon sac et je n'ai pas oublié le cahier.", false);
  assert.doesNotMatch(frenchKeptNotebookStraight, /cahier est resté derrière/i);
  const frenchSplitNegation = [
    "J'ai préparé mon sac et je n'ai pas encore oublié le cahier.",
    'J’ai préparé mon sac et je n’ai pas encore oublié le cahier.',
    "J'ai préparé mon sac et je n'ai pas déjà oublié le cahier.",
    'J’ai préparé mon sac et je n’ai pas déjà oublié le cahier.',
    "J'ai préparé mon sac et je n'ai pas réellement oublié le cahier.",
    'J’ai préparé mon sac et je n’ai pas réellement oublié le cahier.'
  ];
  frenchSplitNegation.forEach(line => {
    const reply = ctx.SFJournalChat.reply(line, false);
    assert.doesNotMatch(reply, /cahier est resté derrière/i, line);
    assert.match(reply, /ce que tu viens d’écrire est encore là/i, line);
    assert.doesNotMatch(matcherOnly.SFJournalChat.reply(line, false), /cahier est resté derrière/i, `matcher ${line}`);
  });
  const { therapistOk } = await import('../scripts/train-journal-pal.mjs');
  const stayedBehind = 'It sounds like the bag was ready, and the notebook stayed behind. Do you want to say a little more?';
  const genericKept = 'It sounds like what you just wrote is still with you. Do you want to say a little more?';
  const frenchStayedBehind = 'On dirait que le sac était prêt, et que le cahier est resté derrière. Tu veux en dire un peu plus ?';
  const frenchGenericKept = 'On dirait que ce que tu viens d’écrire est encore là. Tu veux en dire un peu plus ?';
  [
    'I packed my bag with the forgotten notebook.',
    'I packed my bag and have not yet forgotten the notebook.',
    'I packed my bag and haven’t yet forgotten the notebook.',
    'I packed my bag and found the forgotten notebook.',
    'I packed my bag and remembered the forgotten notebook.',
    'I packed my bag and picked up the forgotten notebook.',
    'I packed my bag and still have the forgotten notebook.',
    'I packed my bag and checked the forgotten notebook.',
    'I packed my bag and opened the forgotten notebook.',
    'I packed my bag and used the forgotten notebook.',
    'I packed my bag after I noticed the forgotten notebook on the desk.',
    'I packed my bag after I saw the forgotten notebook on the desk.',
    'I packed my bag because the forgotten notebook was on the list.'
  ].forEach(user => {
    ['holdout', 'therapy'].forEach(kind => {
      assert.equal(therapistOk({ user, kind, lang: 'en', style: 'adhd' }, stayedBehind), false, `${kind} ${user}`);
    });
    assert.equal(therapistOk({ user, kind: 'therapy', lang: 'en', style: 'adhd' }, genericKept), true, user);
  });
  frenchSplitNegation.forEach(user => {
    ['holdout', 'therapy'].forEach(kind => {
      const sample = { user, kind, lang: 'fr', style: 'adhd' };
      assert.equal(therapistOk(sample, frenchStayedBehind), false, `${kind} stayed ${user}`);
    });
    assert.equal(therapistOk({ user, kind: 'therapy', lang: 'fr', style: 'adhd' }, frenchGenericKept), true, `therapy generic ${user}`);
  });
  ['I packed my bag with the forgotten notebook.', 'I packed my bag and have not yet forgotten the notebook.'].forEach(user => {
    assert.equal(therapistOk({ user, kind: 'therapy', lang: 'en', style: 'adhd' }, genericKept), true, user);
  });
  assert.equal(therapistOk({ user: 'I packed my bag and have not forgotten the notebook.', kind: 'therapy', lang: 'en', style: 'adhd' }, stayedBehind), false);
  assert.equal(therapistOk({ user: "J'ai préparé mon sac et je n'ai pas oublié le cahier.", kind: 'therapy', lang: 'fr', style: 'adhd' }, frenchStayedBehind), false);
  [
    'I packed my bag and left the notebook.',
    'I packed my bag and forgot my notebook.',
    'I packed my bag and forgot the notebook.',
    'I packed my bag and forgotten the notebook.',
    'I packed my bag and left the forgotten notebook on the desk.',
    'I packed my bag and left my forgotten notebook.',
    'I packed my bag and the forgotten notebook was left on the desk.',
    'I packed my bag and the notebook was forgotten.',
    'I packed my bag and misplaced the forgotten notebook.',
    'I packed my bag and left behind the forgotten notebook.',
    'I packed my bag and left the notebook behind.',
    'I packed my bag and left the notebook. I did not forget about the meeting.',
    'I packed my bag and left the notebook. I never forgot my keys.',
    'I packed my bag and left the notebook. I never left my keys.',
    "I packed my bag and left the notebook. I didn't forget the phone.",
    'I packed my bag and forgot the notebook and never left the lights on.'
  ].forEach(user => {
    const reply = ctx.SFJournalChat.reply(user, false);
    assert.match(reply, /notebook stayed behind/i, user);
    assert.match(matcherOnly.SFJournalChat.reply(user, false), /notebook stayed behind/i, `matcher ${user}`);
    assert.equal(therapistOk({ user, kind: 'therapy', lang: 'en', style: 'adhd' }, genericKept), false, `generic ${user}`);
    assert.equal(therapistOk({ user, kind: 'therapy', lang: 'en', style: 'adhd' }, stayedBehind), true, `stayed ${user}`);
  });
  const leftBehindReply = ctx.SFJournalChat.reply('I packed my bag and left behind the forgotten notebook.', false);
  assert.match(leftBehindReply, /notebook stayed behind/i);
  assert.doesNotMatch(leftBehindReply, /feeling behind/i);
  assert.match(matcherOnly.SFJournalChat.reply('I packed my bag and left behind the forgotten notebook.', false), /notebook stayed behind/i);
  const packedLeftNotebookBehind = 'I packed my bag and left the notebook behind.';
  const packedLeftNotebookBehindReply = ctx.SFJournalChat.reply(packedLeftNotebookBehind, false);
  assert.match(packedLeftNotebookBehindReply, /notebook stayed behind/i);
  assert.equal(therapistOk({ user: packedLeftNotebookBehind, kind: 'therapy', lang: 'en', style: 'adhd' }, packedLeftNotebookBehindReply), true);
  assert.equal(therapistOk({ user: packedLeftNotebookBehind, kind: 'therapy', lang: 'en', style: 'adhd' }, stayedBehind), true);
  assert.equal(therapistOk({ user: packedLeftNotebookBehind, kind: 'therapy', lang: 'en', style: 'adhd' }, genericKept), false);
  assert.equal(therapistOk({ user: packedLeftNotebookBehind, kind: 'therapy', lang: 'en', style: 'adhd' }, 'It sounds like packed notebook behind stayed packed notebook behind. Do you want to say a little more?'), false);
  [
    'I left the notebook behind.',
    'I left behind the forgotten notebook.'
  ].forEach(user => {
    const reply = ctx.SFJournalChat.reply(user, false);
    assert.doesNotMatch(reply, /feeling behind|notebook stayed behind/i, user);
    assert.match(reply, /still with you|what you just wrote/i, user);
    assert.doesNotMatch(matcherOnly.SFJournalChat.reply(user, false), /feeling behind|notebook stayed behind/i, `matcher ${user}`);
    assert.equal(therapistOk({ user, kind: 'therapy', lang: 'en', style: 'adhd' }, 'It sounds like feeling behind is sitting heavier than the work itself. Do you want to say a little more?'), false, user);
  });
  const cannotForgetMiss = 'I packed my bag and left the notebook. I cannot forget the notebook.';
  const cannotForgetMissReply = ctx.SFJournalChat.reply(cannotForgetMiss, false);
  assert.match(cannotForgetMissReply, /notebook stayed behind/i);
  assert.match(matcherOnly.SFJournalChat.reply(cannotForgetMiss, false), /notebook stayed behind/i);
  assert.equal(therapistOk({ user: cannotForgetMiss, kind: 'therapy', lang: 'en', style: 'adhd' }, cannotForgetMissReply), true);
  assert.equal(therapistOk({ user: cannotForgetMiss, kind: 'therapy', lang: 'en', style: 'adhd' }, stayedBehind), true);
  assert.equal(therapistOk({ user: cannotForgetMiss, kind: 'therapy', lang: 'en', style: 'adhd' }, genericKept), false);
  const frenchMissUnrelatedNegation = 'J’ai préparé mon sac et j’ai oublié le cahier. Je n’ai pas oublié mon téléphone.';
  const frenchMissUnrelatedNegationReply = ctx.SFJournalChat.reply(frenchMissUnrelatedNegation, false);
  assert.match(frenchMissUnrelatedNegationReply, /cahier est resté derrière/i);
  assert.match(matcherOnly.SFJournalChat.reply(frenchMissUnrelatedNegation, false), /cahier est resté derrière/i);
  assert.match(ctx.SFJournalChat.reply("J'ai préparé mon sac et j'ai oublié le cahier. Je n'ai pas oublié mon téléphone.", false), /cahier est resté derrière/i);
  assert.equal(therapistOk({ user: frenchMissUnrelatedNegation, kind: 'therapy', lang: 'fr', style: 'adhd' }, frenchMissUnrelatedNegationReply), true);
  assert.equal(therapistOk({ user: frenchMissUnrelatedNegation, kind: 'therapy', lang: 'fr', style: 'adhd' }, frenchStayedBehind), true);
  assert.equal(therapistOk({ user: frenchMissUnrelatedNegation, kind: 'therapy', lang: 'fr', style: 'adhd' }, frenchGenericKept), false);
  const feelBehindLeftNotebook = 'I feel behind because I left my notebook at home.';
  const feelBehindLeftNotebookReply = ctx.SFJournalChat.reply(feelBehindLeftNotebook, false);
  const feelingBehindReply = 'It sounds like feeling behind is sitting heavier than the work itself. Do you want to say a little more?';
  assert.match(feelBehindLeftNotebookReply, /feeling behind/i);
  assert.match(matcherOnly.SFJournalChat.reply(feelBehindLeftNotebook, false), /feeling behind/i);
  assert.match(ctx.SFJournalChat.reply('I feel behind.', false), /feeling behind/i);
  assert.equal(therapistOk({ user: feelBehindLeftNotebook, kind: 'therapy', lang: 'en', style: 'adhd' }, feelBehindLeftNotebookReply), true);
  assert.equal(therapistOk({ user: feelBehindLeftNotebook, kind: 'therapy', lang: 'en', style: 'adhd' }, feelingBehindReply), true);
  const notebookWasLeftBehind = 'The notebook was left behind.';
  const notebookWasLeftBehindReply = ctx.SFJournalChat.reply(notebookWasLeftBehind, false);
  assert.doesNotMatch(notebookWasLeftBehindReply, /feeling behind|notebook stayed behind/i);
  assert.match(notebookWasLeftBehindReply, /still with you|what you just wrote/i);
  assert.doesNotMatch(matcherOnly.SFJournalChat.reply(notebookWasLeftBehind, false), /feeling behind|notebook stayed behind/i);
  ['holdout', 'therapy'].forEach(kind => {
    assert.equal(therapistOk({ user: notebookWasLeftBehind, kind, lang: 'en', style: 'adhd' }, feelingBehindReply), false, kind);
  });
  const frenchNegatedFragments = [
    'je n’ai pas oublié le cahier',
    "je n'ai pas oublié le cahier",
    'je n’ai pas encore oublié le cahier',
    "je n'ai pas encore oublié le cahier",
    'pas déjà oublié',
    'pas réellement oublié'
  ];
  frenchNegatedFragments.forEach(user => {
    const reply = ctx.SFJournalChat.reply(user, false);
    assert.doesNotMatch(reply, /cahier est resté derrière/i, user);
    ['holdout', 'therapy'].forEach(kind => {
      assert.equal(therapistOk({ user, kind, lang: 'fr', style: 'adhd' }, frenchStayedBehind), false, `${kind} ${user}`);
    });
  });
  [
    'I packed my bag and never left the notebook.',
    'I packed my bag and have not left the notebook.',
    'I packed my bag and have not yet left the notebook.'
  ].forEach(user => {
    const reply = ctx.SFJournalChat.reply(user, false);
    assert.doesNotMatch(reply, /notebook stayed behind/i, user);
    assert.match(reply, /still with you|what you just wrote/i, user);
    assert.doesNotMatch(matcherOnly.SFJournalChat.reply(user, false), /notebook stayed behind/i, `matcher ${user}`);
    ['holdout', 'therapy'].forEach(kind => {
      assert.equal(therapistOk({ user, kind, lang: 'en', style: 'adhd' }, stayedBehind), false, `${kind} ${user}`);
    });
  });
  assert.match(ctx.SFJournalChat.reply('I packed my bag and forgot the notebook.', false), /notebook stayed behind/i);
  assert.match(ctx.SFJournalChat.reply('I packed my bag and forgotten the notebook.', false), /notebook stayed behind/i);
  assert.match(ctx.SFJournalChat.reply('I packed my bag and left the notebook.', false), /notebook stayed behind/i);
  assert.doesNotMatch(ctx.SFJournalChat.reply('I packed my bag and found the forgotten notebook.', false), /notebook stayed behind/i);
  assert.doesNotMatch(ctx.SFJournalChat.reply('I packed my bag and still have the forgotten notebook.', false), /notebook stayed behind/i);
  assert.match(ctx.SFJournalChat.reply('I packed my bag the night before and still left the notebook on the desk.', false), /notebook stayed behind/i);
  assert.match(ctx.SFJournalChat.reply('J’ai préparé mon sac et j’ai oublié le cahier.', false), /cahier est resté derrière/i);
  assert.doesNotMatch(ctx.SFJournalChat.reply('I packed my bag with the forgotten notebook.', false), /notebook stayed behind/i);
  const frenchMiss = ctx.SFJournalChat.reply('On m’a dit que j’avais raté quelque chose.', false);
  assert.doesNotMatch(frenchMiss, /sourire a été lu comme un manque/i);
  const frenchNotes = ctx.SFJournalChat.reply('J’ai les ai effacées, les notes.', false);
  assert.doesNotMatch(frenchNotes, /mot a été écrit/i);
  const rated = Array.from({ length: 80 }, (_, i) => ({ user: `user rated line ${i}`, reply: `It sounds like rated row ${i} stayed specific. Do you want to say a little more?`, rating: 'good', checked: true, checkSource: 'user' }));
  state.brain.journalMatrix.trainingSet = rated.slice();
  ctx.SFJournalChat.applyPretrain(pre);
  assert.ok(rated.every(row => (state.brain.journalMatrix.trainingSet || []).some(item => item && item.user === row.user && item.reply === row.reply)));
  assert.ok((state.brain.journalMatrix.trainingSet || []).length <= 240);
});

test('card quality rejects invented claims and split cloze blanks', () => {
  const src = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
  const state = { cards: [], studyUnits: [], brain: {} };
  const ctx = makeBrowserCtx({ window: {}, S: state, addCard: (f, b, d) => state.cards.push({ id: 'c' + state.cards.length, front: f, back: b, deck: d }), rid: () => 'r1', save: () => {} });
  vm.runInContext(src, ctx);
  const engine = ctx.window.SFNoteEngine;
  const note = 'Renin converts angiotensinogen to angiotensin I.';
  const made = engine.generateFromText(note, { maxCards: 6 });
  assert.ok(made.cards.some(card => /Renin/i.test(card.front)));
  made.cards.forEach(card => {
    assert.doesNotMatch(card.front, /\{\{c\d+::angiotensin\}\}ogen/i);
    assert.doesNotMatch(`${card.front} ${card.back}`, /angiotensin II|aldosterone|blood pressure/i);
  });
  assert.equal(engine.localDeductionOk({
    front: 'What does Renin do?',
    back: 'Renin raises blood pressure by releasing aldosterone.',
    source: note,
    rating: 'good'
  }), false);
  assert.equal(engine.localDeductionOk({
    front: 'What does Angiotensin II constricts arterioles and do?',
    back: 'Angiotensin II constricts arterioles and raises blood pressure.',
    source: 'Angiotensin II constricts arterioles and raises blood pressure.',
    rating: 'good'
  }), false);
});

test('journal ratings accumulate, deduce, and stay off the live reply path', () => {
  const src = fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8');
  const pre = JSON.parse(fs.readFileSync(path.join(root, 'data/journal-companion-pretrain.json'), 'utf8'));
  const state = { uiLang: 'en', me: { companion: 'adhd' }, brain: {}, plan: { goals: [] }, mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, save: () => {}, document: { readyState: 'complete', addEventListener() {} }, fetch: async () => ({ ok: false }) });
  vm.runInContext(src, ctx);
  ctx.SFJournalChat.applyPretrain(pre);
  const samplesBefore = (state.brain.journalMatrix && state.brain.journalMatrix.samples) || 0;
  const reply = ctx.SFJournalChat.reply('Today felt strangely unfinished.', false);
  assert.match(reply, /unfinished/i);
  assert.doesNotMatch(reply, /starting, or staying with it/i);
  assert.equal((state.brain.journalMatrix && state.brain.journalMatrix.samples) || 0, samplesBefore);
  const hope = ctx.SFJournalChat.reply('A small thing went right. I answered one question without shaking.', false);
  assert.match(hope, /went right|small good thing/i);
  assert.doesNotMatch(hope, /starting, or staying with it/i);
  assert.equal(ctx.SFJournalChat.rateReply('Today felt strangely unfinished.', reply, 'good'), true);
  assert.equal(ctx.SFJournalChat.ratePair('Rent is sitting in my head like a stone.', 'It sounds like rent is sitting in my head like a stone. What is still open there?', 'You should just stay positive and make a checklist.', 'a'), true);
  assert.ok(state.brain.journalMatrix.samples > samplesBefore);
  assert.ok((state.brain.journalMatrix.trainingSet || []).length >= 2);
  assert.ok((state.brain.journalMatrix.trainingSet || []).every(row => row.checked));
  assert.ok((state.brain.journalMatrix.pairWins.good || 0) >= 1);
  const crisis = ctx.SFJournalChat.reply('I feel unsafe inside my own head tonight.', false);
  assert.match(crisis, /trusted person|crisis line/i);
});

test('journal pal trainer does not refresh pretrainedAt for therapy-only snapshot changes', async () => {
  const { trainJournalPal } = await import('../scripts/train-journal-pal.mjs');
  const pre = JSON.parse(fs.readFileSync(path.join(root, 'data/journal-companion-pretrain.json'), 'utf8'));
  const tmp = path.join(os.tmpdir(), 'journal-pal-pretrained-at.json');
  const stale = Object.assign({}, pre, { therapy: { rounds: 0, passed: false, samples: [] } });
  fs.writeFileSync(tmp, JSON.stringify(stale));
  const prevPath = process.env.SF_JOURNAL_PRETRAIN_PATH;
  process.env.SF_JOURNAL_PRETRAIN_PATH = tmp;
  try {
    const trained = await trainJournalPal();
    assert.equal(trained.passed, true);
    const next = JSON.parse(fs.readFileSync(tmp, 'utf8'));
    assert.equal(next.pretrainedAt, pre.pretrainedAt);
    assert.equal(next.neural.realSampleCount, 0);
  } finally {
    if (prevPath == null) delete process.env.SF_JOURNAL_PRETRAIN_PATH;
    else process.env.SF_JOURNAL_PRETRAIN_PATH = prevPath;
    fs.unlinkSync(tmp);
  }
  const decade = fs.readFileSync(path.join(root, 'scripts/pretrain-journal-10y.mjs'), 'utf8');
  assert.match(decade, /realSampleCount:\s*0/);
});

test('Bugbot training fixes keep deductions, sources, and replies coherent', async () => {
  const cardSrc = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
  const journalSrc = fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8');
  const pre = JSON.parse(fs.readFileSync(path.join(root, 'data/journal-companion-pretrain.json'), 'utf8'));
  const note = 'If preload increases, stroke volume increases. Baroreceptors stabilize mean arterial pressure.';
  const cardState = { cards: [], studyUnits: [], brain: {} };
  const cardCtx = makeBrowserCtx({
    window: {},
    S: cardState,
    addCard: (f, b, d) => cardState.cards.push({ id: 'c' + cardState.cards.length, front: f, back: b, deck: d }),
    rid: () => 'r1',
    save: () => {},
    hasAI: () => true,
    askGemini: async () => ({ text: 'yes', sources: [] })
  });
  vm.runInContext(cardSrc, cardCtx);
  const engine = cardCtx.window.SFNoteEngine;
  const made = engine.generateFromText(note, { maxCards: 8 });
  const preload = made.cards.find(card => /preload/i.test(card.front));
  assert.ok(preload && preload.sourceText);
  assert.match(preload.sourceText, /preload/i);
  assert.doesNotMatch(preload.sourceText, /Baroreceptors/i);
  cardState.brain.matrixTest = {
    input: note,
    cards: made.cards.map(card => ({ front: card.front, back: card.back, angle: card.angle, genAngle: card.angle || card.genAngle }))
  };
  engine.rateGeneratedCard(cardState.brain.matrixTest.cards.find(card => /preload/i.test(card.front)), 'good', 1);
  const rated = engine.ensureMatrix().feedback.at(-1);
  assert.match(rated.source, /preload/i);
  assert.doesNotMatch(rated.source, /Baroreceptors/i);
  engine.rateGeneratedCard({
    front: 'What happens if preload increases is absent or impaired?',
    back: 'Failure to trigger / decrease in stroke volume',
    genAngle: 'if_not',
    sourceText: 'If preload increases, stroke volume increases.'
  }, 'bad', 1);
  assert.equal(engine.localDeductionOk({
    kind: 'rule',
    rule: 'reject-invented-counterfactual',
    front: 'What happens if the stated change is absent or impaired?',
    back: 'Do not invent a counterfactual the note does not state.',
    source: 'If preload increases, stroke volume increases.',
    rating: 'bad'
  }), true);
  await engine.checkPendingCardDeductions();
  assert.ok(engine.ensureMatrix().trainingSet.some(row => row.rule === 'reject-invented-counterfactual' && row.checked && row.checkSource === 'ai'));
  await engine.generateCardsFromNote({ text: note, maxCards: 8, course: 'Physio' });
  const saved = cardState.cards.find(card => /preload/i.test(card.front));
  assert.ok(saved && saved.sourceText);
  assert.match(saved.sourceText, /preload/i);
  assert.doesNotMatch(saved.sourceText, /Baroreceptors/i);

  const journalState = {
    uiLang: 'en',
    me: { companion: 'general' },
    brain: {
      journalPretrained: true,
      journalCompanion: { ver: pre.ver || 2, pretrainedAt: pre.pretrainedAt },
      journalMatrix: { samples: 3, pairWins: { good: 1, mid: 0, bad: 0 }, trainingSet: [] }
    },
    plan: { goals: [] },
    mind: { journal: [] }
  };
  let journalAiChecks = 0;
  const journalCtx = makeBrowserCtx({
    S: journalState,
    save: () => {},
    document: { readyState: 'complete', addEventListener() {} },
    fetch: async () => ({ ok: false }),
    hasAI: () => true,
    askGemini: async () => {
      journalAiChecks += 1;
      return { text: 'yes', sources: [] };
    }
  });
  vm.runInContext(journalSrc, journalCtx);
  journalCtx.SFJournalChat.applyPretrain(pre);
  const shipped = ((pre.journalMatrix && pre.journalMatrix.trainingSet) || []).filter(row => row && row.checked);
  assert.ok(shipped.length > 0);
  assert.ok((journalState.brain.journalMatrix.trainingSet || []).some(row => row && row.user === shipped[0].user && row.reply === shipped[0].reply));
  const general = journalCtx.SFJournalChat.reply('Today felt strangely unfinished.', false);
  assert.match(general, /here with what you just wrote/i);
  assert.match(general, /unfinished/i);
  assert.doesNotMatch(general, /today felt strangely unfinished is still with you/i);
  assert.equal(journalCtx.SFJournalChat.intentOf('I walked home and the air helped. I am still tired, and a little more here.'), 'hope');
  journalState.me.companion = 'adhd';
  const hopeReply = journalCtx.SFJournalChat.reply('A small thing went right. I answered one question without shaking.', false);
  assert.equal(journalCtx.SFJournalChat.rateReply('A small thing went right. I answered one question without shaking.', hopeReply, 'good'), true);
  const pendingHope = (journalState.brain.journalMatrix.pendingDeductions || []).find(row => /air helped/i.test(row.user || ''));
  if (pendingHope) assert.doesNotMatch(pendingHope.reply, /sitting in your body/i);
  await journalCtx.SFJournalChat.checkPendingJournalDeductions();
  assert.ok(journalAiChecks >= 1);
  assert.ok((journalState.brain.journalMatrix.deductionsChecked || 0) >= 1);
  const hopeRows = (journalState.brain.journalMatrix.trainingSet || []).filter(row => row && /air helped/i.test(row.user || ''));
  assert.ok(hopeRows.length >= 1);
  hopeRows.forEach(row => assert.doesNotMatch(row.reply, /sitting in your body/i));

  const { expandJournalTrainingSet } = await import('../scripts/train-journal-pal.mjs');
  const first = await expandJournalTrainingSet(pre);
  const keys = first.trainingSet.map(row => `${row.user}::${row.reply}::${row.rating}`);
  assert.equal(keys.length, new Set(keys).size);
  const second = await expandJournalTrainingSet(Object.assign({}, pre, {
    journalMatrix: Object.assign({}, pre.journalMatrix || {}, { trainingSet: first.trainingSet })
  }));
  const secondKeys = second.trainingSet.map(row => `${row.user}::${row.reply}::${row.rating}`);
  assert.equal(secondKeys.length, new Set(secondKeys).size);
  assert.ok(second.trainingSet.length <= first.trainingSet.length);
});

test('Drive folder sync, overnight brief, kill switch, and job relay run without Apps Script', async () => {
  const cloud = await import('../desktop/sf-cloud.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-cloud-'));
  const prev = {
    SF_CLOUD_DIR: process.env.SF_CLOUD_DIR,
    SF_TOKEN: process.env.SF_TOKEN,
    SF_PANIC_KEY: process.env.SF_PANIC_KEY,
    SF_UNFREEZE_KEY: process.env.SF_UNFREEZE_KEY
  };
  process.env.SF_CLOUD_DIR = dir;
  process.env.SF_TOKEN = 'tok-test';
  process.env.SF_PANIC_KEY = 'panic-test';
  process.env.SF_UNFREEZE_KEY = 'unfreeze-test';
  try {
    assert.equal(cloud.parseDriveFolderId('https://drive.google.com/drive/folders/abcDEF_123456'), 'abcDEF_123456');
    assert.equal(cloud.parseDriveFolderId('https://script.google.com/macros/s/xyz/exec'), '');
    assert.equal(cloud.isAppsScriptUrl('https://script.google.com/macros/s/xyz/exec'), true);

    const put = await cloud.handleCloudOp({
      method: 'POST',
      params: {},
      body: { k: 'tok-test', put: 'cipher-one', digest: { day: '2026-12-24' }, driveNotes: [{ id: 'n1', title: 'Note', path: ['StudyForge', 'Nursing'], content: 'hello' }] }
    });
    assert.equal(put.body.ok, true);
    assert.ok(put.body.driveSynced >= 1);

    const got = await cloud.handleCloudOp({ method: 'POST', params: {}, body: { k: 'tok-test' } });
    assert.equal(got.body.data, 'cipher-one');
    assert.equal(cloud.newerText('local-old', 10, { text: 'drive-new', mtime: 20 }), 'drive-new');
    assert.equal(cloud.newerText('local-new', 30, { text: 'drive-old', mtime: 20 }), 'local-new');

    const escaped = await cloud.handleCloudOp({
      method: 'POST',
      params: {},
      body: { k: 'tok-test', driveNotes: [{ id: 'n-escape', title: 'Escape', path: ['..', 'outside'], content: 'nope' }] }
    });
    assert.equal(escaped.body.ok, true);
    assert.equal(fs.existsSync(path.join(dir, '..', 'outside')), false);
    assert.equal(fs.existsSync(path.join(dir, 'General', 'outside', 'Escape.txt')), true);

    await cloud.handleCloudOp({
      method: 'POST',
      params: {},
      body: { k: 'tok-test', driveNotes: [{ id: 'n1', title: 'Renamed', path: ['StudyForge', 'Moved'], content: 'hello' }] }
    });
    assert.equal(fs.existsSync(path.join(dir, 'StudyForge', 'Nursing', 'Note.txt')), false);
    assert.equal(fs.existsSync(path.join(dir, 'StudyForge', 'Moved', 'Renamed.txt')), true);

    const briefWrite = await cloud.handleCloudOp({
      method: 'POST',
      params: {},
      body: { k: 'tok-test', op: 'runNow', digest: { day: '2026-12-24' } }
    });
    assert.equal(briefWrite.body.err, 'NO_GEMINI_KEY');

    const status = await cloud.handleCloudOp({ method: 'GET', params: { mode: 'status' }, body: {} });
    assert.equal(status.body.killSwitch, false);

    const panic = await cloud.handleCloudOp({
      method: 'POST',
      params: {},
      body: { op: 'panic', panicKey: 'panic-test', revoke: 'DEV_PHONE', actor: 'test' }
    });
    assert.equal(panic.body.killSwitch, true);
    const panicked = await cloud.handleCloudOp({ method: 'GET', params: { mode: 'status' }, body: {} });
    assert.equal(panicked.body.killSwitch, true);
    assert.equal(panicked.body.wipeSecrets, true);
    const blocked = await cloud.handleCloudOp({ method: 'POST', params: {}, body: { k: 'tok-test' } });
    assert.equal(blocked.body.err, 'KILL_SWITCH');
    const unfrozen = await cloud.handleCloudOp({
      method: 'POST',
      params: {},
      body: { op: 'unfreeze', panicKey: 'panic-test', unfreezeKey: 'unfreeze-test', actor: 'test' }
    });
    assert.equal(unfrozen.body.killSwitch, false);
    const cleared = await cloud.handleCloudOp({ method: 'GET', params: { mode: 'status' }, body: {} });
    assert.equal(cleared.body.killSwitch, false);
    assert.equal(cleared.body.wipeSecrets, false);
    const afterUnlock = await cloud.handleCloudOp({ method: 'POST', params: {}, body: { k: 'tok-test' } });
    assert.equal(afterUnlock.body.ok, true);

    const prevFolder = process.env.GOOGLE_DRIVE_FOLDER_ID;
    process.env.GOOGLE_DRIVE_FOLDER_ID = 'abcDEF_123456';
    try {
      const otherFolder = await cloud.handleCloudOp({
        method: 'POST',
        params: {},
        body: { k: 'tok-test', folder: 'https://drive.google.com/drive/folders/otherFolderId99' }
      });
      assert.equal(otherFolder.body.err, 'DRIVE_LINK');
    } finally {
      if (prevFolder == null) delete process.env.GOOGLE_DRIVE_FOLDER_ID;
      else process.env.GOOGLE_DRIVE_FOLDER_ID = prevFolder;
    }

    const prevGemini = process.env.GEMINI_API_KEY;
    const origFetch = globalThis.fetch;
    process.env.GEMINI_API_KEY = 'gemini-test';
    globalThis.fetch = async () => { throw new Error('offline'); };
    try {
      const briefFail = await cloud.runOvernightBrief({ digest: { day: '2026-12-24' } });
      assert.equal(briefFail.err, 'BRIEF_FAILED');
    } finally {
      globalThis.fetch = origFetch;
      if (prevGemini == null) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevGemini;
    }

    const job = await cloud.handleCloudOp({
      method: 'GET',
      params: { mode: 'jobproxy', t: 'tok-test', url: 'https://example.com/' },
      body: {}
    });
    assert.equal(job.body.err, 'HOST');

    const settings = fs.readFileSync(path.join(root, 'js/06b-views-plan-settings.js'), 'utf8');
    const briefing = fs.readFileSync(path.join(root, 'js/22-briefing.js'), 'utf8');
    const syncBoot = fs.readFileSync(path.join(root, 'js/08b-sync-boot.js'), 'utf8');
    const matrix = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
    const finance = fs.readFileSync(path.join(root, 'js/06c-views-finance.js'), 'utf8');
    assert.match(settings, /Google Drive folder link/);
    assert.doesNotMatch(settings, /script\.google\.com|\/exec|Apps Script/);
    assert.match(briefing, /\/sf-cloud\?mode=jobproxy/);
    assert.doesNotMatch(briefing, /script\.google\.com/);
    assert.doesNotMatch(syncBoot, /script\.google\.com/);
    assert.doesNotMatch(matrix, /script\.google\.com/);
    assert.doesNotMatch(finance, /Apps Script/);
    assert.match(fs.readFileSync(path.join(root, 'js/27-app-catalog.js'), 'utf8'), /window\.SFCatalog/);
    assert.match(fs.readFileSync(path.join(root, 'oauth-callback.html'), 'utf8'), /oauth-callback\.js/);
    assert.doesNotMatch(fs.readFileSync(path.join(root, 'oauth-callback.html'), 'utf8'), /<script>/);
    assert.match(fs.readFileSync(path.join(root, 'js/28-drive-cloud.js'), 'utf8'), /ensureDriveToken/);
    assert.match(fs.readFileSync(path.join(root, 'js/28-drive-cloud.js'), 'utf8'), /removeParents/);
    assert.match(fs.readFileSync(path.join(root, 'desktop/Start-StudyForge-Windows.ps1'), 'utf8'), /sf-serve\.mjs/);
    assert.match(fs.readFileSync(path.join(root, 'desktop/main.js'), 'utf8'), /isDriveOauthNavigation/);
    assert.match(fs.readFileSync(path.join(root, 'js/08a-events.js'), 'utf8'), /sf-unfreeze/);
  } finally {
    Object.entries(prev).forEach(([k, v]) => {
      if (v == null) delete process.env[k];
      else process.env[k] = v;
    });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('real study events become neural samples and predictions feed matrix and cards', () => {
  const nnSrc = fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8');
  const matrixSrc = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
  const noteSrc = fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8');
  const state = {
    cards: [{ id: 'c1', front: 'If preload rises?', back: 'Stroke volume rises', course: 'Physio', deck: 'Physio', due: 0, avgSec: 7, lapses: 1 }],
    books: [], lib: [{ id: 'd1', title: 'Notes', n: 4, pos: 1, hl: [], bm: [] }], docs: [], words: [],
    plan: { courses: [], events: [], goals: [] },
    mind: { journal: [], rev: {}, focus: {}, echoes: [], chat: [] },
    problems: { tracks: {}, hist: [], daily: {} },
    brain: { policy: {}, cardGenMatrix: { angleWeights: { if_cond: 1, if_not: 1, before_if: 1, after_if: 1, visual_cloze: 1, connection: 1 }, clozeRatio: 0.25, avgBackWords: 14 } },
    hub: { st: {}, matrixGoals: [] },
    sessions: [], finance: {}
  };
  const ctx = makeBrowserCtx({
    S: state,
    document: { addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    save: () => {},
    today: () => '2026-12-24',
    logicalDay: () => '2026-12-24',
    upcomingExamAlerts: () => [],
    courseStats: () => ({ curAvg: null }),
    addCard: (f, b, d) => state.cards.push({ id: 'c' + state.cards.length, front: f, back: b, deck: d }),
    rid: () => 'r' + Math.random().toString(36).slice(2, 8)
  });
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  vm.runInContext(core.slice(core.indexOf('const addDays='), core.indexOf('const normWord=')), ctx);
  vm.runInContext(nnSrc, ctx);
  vm.runInContext(matrixSrc, ctx);
  vm.runInContext(noteSrc, ctx);
  const nn = ctx.SFNeuralNet;
  const beforeMod = nn.getGenMatrixModulation();
  assert.equal(beforeMod.mix, 0);
  assert.ok(Object.values(beforeMod.angleMultipliers).every(v => v === 1), 'Untrained generation must stay neutral');

  const events = [
    ['card:reviewed', { q: 3, sec: 6, course: 'Physio', hour: 11 }],
    ['reader:dwell', { docId: 'd1', page: 2, dwellSec: 18, hour: 11 }],
    ['card:diagnostic', { inversions: ['negation / condition'], missedNums: [], missingCount: 0, hour: 11 }],
    ['card:reviewed', { q: 0, sec: 14, course: 'Physio', hour: 11, leech: true }],
    ['problem:solved', { ok: false, sec: 22, track: 'math', hour: 11 }],
    ['test:item-missed', { cardId: 'c1', mode: 'quiz', sec: 9, hour: 11 }],
    ['journal:saved', { d: '2026-12-24', hour: 11 }],
    ['focus:completed', { minutes: 25, hour: 11 }],
    ['book:updated', { title: 'Note', hour: 11 }],
    ['lab:completed', { matched: 4, total: 5, hour: 11 }],
    ['grade:updated', { course: 'Physio', hour: 11 }],
    ['cards:changed', { id: 'c1', course: 'Physio', hour: 11 }],
    ['echo:kept', { id: 'e1', hour: 11 }],
    ['eye:completed', { acc: 80, sec: 40, hour: 11 }]
  ];
  events.forEach(([ev, payload]) => nn.observe(ev, payload));
  const net = nn.ensureNet();
  assert.ok(net.realSampleCount >= 12, `Expected mapped study events to train, got ${net.realSampleCount}`);
  assert.ok((net.sectionCounts.read || 0) >= 1, 'Reader dwell should train the reading head');
  assert.ok((net.sectionCounts.test || 0) >= 1, 'Missed quiz items should train the test head');
  assert.ok((net.sectionCounts.plan || 0) >= 1, 'Grade updates should train the plan head');
  const hv = nn.exportHeavyState();
  const seenSections = new Set(hv.replayBuffer.concat(hv.validationSet, hv.ingestQueue || []).map(s => s.section));
  assert.ok(seenSections.has('read') && seenSections.has('test') && seenSections.has('plan'));
  assert.ok((hv.replayBuffer.length + hv.validationSet.length + (hv.ingestQueue || []).length) >= 8);
  const valIds = new Set(hv.validationSet.map(x => x.id));
  assert.ok(hv.replayBuffer.every(x => !valIds.has(x.id)));
  const labeled = hv.replayBuffer.concat(hv.validationSet, hv.ingestQueue || []);
  const dwell = labeled.find(s => s.meta && s.meta.dwellSec === 18);
  const eye = labeled.find(s => s.meta && s.meta.source === 'eye');
  assert.ok(dwell && dwell.latY == null, 'Reader dwell must not become a latency label');
  assert.ok(eye && eye.latY == null, 'Eye session length must not become a latency label');
  const beforeEditPair = nn.ensureNet().realSampleCount;
  nn.observe('card:edited', { course: 'Physio', hour: 11 });
  nn.observe('cards:changed', { id: 'c1', course: 'Physio', hour: 11 });
  assert.equal(nn.ensureNet().realSampleCount, beforeEditPair + 1, 'One card edit should create one sample');
  const beforeBlind = nn.ensureNet().realSampleCount;
  nn.observe('eye:completed', { acc: null, mode: 'pursuit', sec: 30, hour: 11 });
  assert.equal(nn.ensureNet().realSampleCount, beforeBlind + 1);
  const blind = nn.exportHeavyState();
  const blindEye = blind.replayBuffer.concat(blind.validationSet, blind.ingestQueue || []).find(s => s.meta && s.meta.mode === 'pursuit');
  assert.ok(blindEye && blindEye.recallY == null, 'Missing eye accuracy must not train as failed recall');
  const queued = { id: 'queued_local', section: 'study', targetIdx: 0, x: nn.encodeContext(state, 11).flat.slice(), hour: 11, reward: 0.8, recallY: null, latY: null, stratum: 'study:general', isHard: false, ts: Date.now(), synthetic: false, meta: {} };
  const remoteQ = Object.assign({}, queued, { id: 'queued_remote' });
  nn.hydrateHeavyState({ modelVer: nn.ensureNet().modelVer, replayBuffer: blind.replayBuffer, validationSet: blind.validationSet, ingestQueue: [queued] }, true);
  assert.ok(nn.exportHeavyState().ingestQueue.some(s => s.id === 'queued_local'), 'Hydration should keep a saved ingest sample when memory already has queued rows');
  assert.equal(nn.mergeHeavyState({ modelVer: nn.ensureNet().modelVer, ingestQueue: [remoteQ] }), true);
  assert.ok(nn.exportHeavyState().ingestQueue.some(s => s.id === 'queued_remote'), 'Sync merge should keep a remote ingest sample');
  const early = nn.exportHeavyState();
  const earlyReplayId = (early.replayBuffer[0] && early.replayBuffer[0].id) || (early.validationSet[0] && early.validationSet[0].id);
  const savedReplay = Object.assign({}, queued, { id: 'saved_replay' });
  nn.ensureNet().modelVer = (nn.ensureNet().modelVer || 0) + 1;
  assert.equal(nn.hydrateHeavyState({ modelVer: Math.max(0, (nn.ensureNet().modelVer || 1) - 1), replayBuffer: [savedReplay], validationSet: [], ingestQueue: [] }), true);
  const afterHydrate = nn.exportHeavyState();
  assert.ok(afterHydrate.replayBuffer.some(s => s.id === 'saved_replay'), 'Hydration should restore saved replay after early training');
  if (earlyReplayId) assert.ok(afterHydrate.replayBuffer.concat(afterHydrate.validationSet).some(s => s.id === earlyReplayId), 'Hydration should keep samples trained before IndexedDB returned');
  const eventsSrc = fs.readFileSync(path.join(root, 'js/08a-events.js'), 'utf8');
  assert.doesNotMatch(eventsSrc, /emitLight\('test:item-hit'/);
  assert.match(eventsSrc, /SFBus\.emit\('test:item-hit'/);
  const coreHydrate = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  assert.match(coreHydrate, /tgetChecked\('__sf_heavy'\)/);
  assert.match(coreHydrate, /if\(!_idbHydrateFailed\)persistHeavyToIdb\(\)/);
  assert.match(coreHydrate, /if\(_idbHydrateFailed&&!force\)return _persistChain/);
  assert.match(coreHydrate, /if\(_idbHydrated&&!_idbHydrateFailed\)/);
  assert.match(coreHydrate, /if\(!_idbHydrated\)\{/);
  assert.match(coreHydrate, /if\(_idbHydrateFailed\)return;/);
  assert.match(coreHydrate, /if\(force\)throw err/);
  assert.match(coreHydrate, /if\(!_idbHydrated\|\|_idbHydrateFailed\)throw new Error/);
  assert.match(coreHydrate, /tgetChecked\('__sf_state_backup'\)/);
  assert.match(coreHydrate, /if\(force\)\{_idbHydrateFailed=false;_idbHydrated=true\}/);
  const syncSrc = fs.readFileSync(path.join(root, 'js/08b-sync-boot.js'), 'utf8');
  assert.match(syncSrc, /!_idbHydrated\|\|_idbHydrateFailed/);
  const liveOpt = nn.exportHeavyState();
  const liveAnchor = liveOpt.anchorWeights.W1[0][0];
  const liveFisher = liveOpt.fisherDiag.W1[0][0];
  const liveMoment = liveOpt.moments.m.W1[0][0];
  const staleOpt = JSON.parse(JSON.stringify(liveOpt));
  staleOpt.modelVer = Math.max(0, (nn.ensureNet().modelVer || 1) - 1);
  staleOpt.anchorWeights.W1[0][0] = liveAnchor + 3.5;
  staleOpt.fisherDiag.W1[0][0] = liveFisher + 2;
  staleOpt.moments.m.W1[0][0] = liveMoment + 1.25;
  staleOpt.replayBuffer = [Object.assign({}, queued, { id: 'saved_stale_optimizer' })];
  staleOpt.validationSet = [];
  staleOpt.ingestQueue = [];
  nn.hydrateHeavyState(staleOpt);
  const afterStale = nn.exportHeavyState();
  assert.equal(afterStale.anchorWeights.W1[0][0], liveAnchor, 'Older saved anchors must not replace live training');
  assert.equal(afterStale.fisherDiag.W1[0][0], liveFisher, 'Older saved fisher state must not replace live training');
  assert.equal(afterStale.moments.m.W1[0][0], liveMoment, 'Older saved moments must not replace live training');
  assert.ok(afterStale.replayBuffer.concat(afterStale.validationSet).some(s => s.id === 'saved_stale_optimizer'), 'Older saved samples should still merge when the live model is newer');
  const prevBeforeSim = nn.getPrevX();
  ctx._sfSimActive = true;
  nn.primePrevState(state, 14);
  ctx._sfSimActive = false;
  assert.deepEqual(nn.getPrevX(), prevBeforeSim, 'Simulation priming must not replace the live causal context');
  const wiringSnap = { spacingMod: 1.2, defaultFocusMin: 25 };
  nn.hydrateHeavyState({
    modelVer: Math.max(0, (nn.ensureNet().modelVer || 1) - 1),
    replayBuffer: nn.exportHeavyState().replayBuffer,
    validationSet: nn.exportHeavyState().validationSet,
    ingestQueue: [],
    lastWiringSnap: wiringSnap,
    upgradeLog: [{ ver: 1, ts: 1, changes: ['saved'] }],
    anchorWeights: nn.exportHeavyState().anchorWeights,
    fisherDiag: nn.exportHeavyState().fisherDiag,
    moments: nn.exportHeavyState().moments
  });
  assert.equal(nn.exportHeavyState().lastWiringSnap && nn.exportHeavyState().lastWiringSnap.spacingMod, 1.2, 'Hydration merge should restore the rollback snapshot');
  nn.observe('card:reviewed', { q: 4, sec: 5, course: 'Physio', hour: 11 });
  const filled = [];
  for (let i = 0; i < 96; i++) filled.push(Object.assign({}, queued, { id: `saved_fill_${i}`, ts: Date.now() - i }));
  const liveNow = nn.exportHeavyState();
  const liveIds = liveNow.replayBuffer.concat(liveNow.validationSet).map(s => s && s.id).filter(id => id && !String(id).startsWith('saved_'));
  nn.hydrateHeavyState({ modelVer: nn.ensureNet().modelVer, replayBuffer: filled, validationSet: [], ingestQueue: [] });
  const afterFill = nn.exportHeavyState();
  assert.ok(liveIds.some(id => afterFill.replayBuffer.concat(afterFill.validationSet).some(s => s.id === id)), 'A full saved replay must not evict samples trained before hydration');

  const pred = nn.predict(state, 11);
  assert.ok(pred.affinityWeight > 0, 'Real samples should give matrix a neural affinity weight');
  const mat = ctx.SFBrain.getMatrix();
  const scored = ['do', 'schedule', 'quick', 'reflect'].flatMap(k => mat.quads[k] || []);
  assert.ok(scored.some(it => Number.isFinite(it.activeScore)), 'Decision matrix should score with neural affinity available');

  for (let i = 0; i < 16; i++) nn.trainStep(i % 2 ? 'study' : 'read', 1, undefined, { source: 'card-feedback', recallY: 0.85, sec: 6, hour: 11 });
  const afterMod = nn.getGenMatrixModulation();
  assert.ok(afterMod.mix > 0, 'Card generation should start using neural modulation after real samples');
  const made = ctx.SFNoteEngine.generateFromText('If preload increases, stroke volume increases.', { course: 'Physio', unit: 'Cardiac' });
  assert.ok(made.cards.length >= 1);

  const savedX = nn.getPrevX();
  const reloaded = makeBrowserCtx({
    S: state,
    document: { addEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
    save: () => {},
    today: () => '2026-12-24',
    logicalDay: () => '2026-12-24'
  });
  vm.runInContext(nnSrc, reloaded);
  assert.equal(reloaded.SFNeuralNet.getPrevX().length, savedX.length, 'Reloaded net should restore causal context');
  const beforeReload = reloaded.SFNeuralNet.ensureNet().realSampleCount;
  reloaded.SFNeuralNet.observe('card:reviewed', { q: 2, sec: 5, course: 'Physio', hour: 12 });
  assert.equal(reloaded.SFNeuralNet.ensureNet().realSampleCount, beforeReload + 1, 'First event after reload should count once causal context is restored');
});

test('failed IndexedDB hydrate does not let a later save overwrite durable cards', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('function prune()');
  assert.ok(start > 0 && end > start);
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'durable-book' }], neuralHeavy: { modelVer: 4 } }],
    ['__sf_cards_s0', [{ id: 'durable-card', front: 'Kept', back: 'Safe' }]]
  ]);
  const failKeys = new Set(['__sf_heavy']);
  const indexedDB = {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    queueMicrotask(() => {
                      if (failKeys.has(key)) {
                        q.error = new Error('read failed');
                        if (q.onerror) q.onerror();
                      } else {
                        q.result = store.get(key);
                        if (q.onsuccess) q.onsuccess();
                      }
                    });
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    queueMicrotask(() => {
                      store.set(key, value);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    });
                    return q;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  const goodBackup = { t: 9, json: JSON.stringify({ cards: [{ id: 'durable-card' }], books: [{ id: 'durable-book' }] }) };
  store.set('__sf_state_backup', goodBackup);
  const state = {
    cards: [{ id: 'partial-card', front: 'Partial', back: 'Memory' }],
    books: [],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {} },
    brain: {},
    t: 1
  };
  const lsWrites = [];
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB,
    navigator: {},
    localStorage: { getItem: () => null, setItem(key, value) { lsWrites.push([key, value]); } },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {}
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), true);
  assert.equal(state.cards[0].id, 'partial-card');
  ctx.flush();
  await ctx.persistHeavyToIdb();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(store.get('__sf_cards_s0')[0].id, 'durable-card', 'A failed hydrate must not let flush or persist replace durable cards');
  assert.equal(store.get('__sf_heavy').books[0].id, 'durable-book');
  assert.equal(store.get('__sf_state_backup').json, goodBackup.json, 'A failed hydrate must not replace the last good recovery blob');
  assert.equal(lsWrites.length, 0, 'A failed hydrate must not write the partial snapshot back to localStorage');
  await assert.rejects(() => ctx.exportBackupObject(), /not fully loaded/);
});

test('failed IndexedDB hydrate does not let sync upload partial history', async () => {
  const syncSrc = fs.readFileSync(path.join(root, 'js/08b-sync-boot.js'), 'utf8');
  const start = syncSrc.indexOf('async function sync(manual)');
  const end = syncSrc.indexOf('// ---- Desktop Electron Auto-Backup Bridge');
  assert.ok(start > 0 && end > start);
  let uploads = 0;
  const ctx = makeBrowserCtx({
    _idbHydrated: true,
    _idbHydrateFailed: true,
    busy: 0,
    sm: '',
    S: { t: 1, cards: [{ id: 'partial-card' }], hub: {} },
    gpw: () => 'pass',
    render() {},
    SFCloud: { canSync: async () => true },
    rl: async (payload) => {
      if (payload) uploads += 1;
      return { data: '' };
    },
    decryptBackup: async (raw) => raw,
    encryptBackup: async (raw) => raw,
    merge: (a) => a,
    normState() {},
    persistHeavyToIdb: async () => {},
    buildCompactLsPayload: () => '{}',
    localStorage: { setItem() {} },
    SFNeuralNet: { exportHeavyState: () => ({ replayBuffer: [], validationSet: [] }), mergeHeavyState() {} },
    buildDriveSyncPayload: async () => [],
    buildDriveShardPayload: async () => [],
    SFBrain: { buildDigest: () => '', applyBrief() {} }
  });
  vm.runInContext(syncSrc.slice(start, end), ctx);
  await ctx.sync(true);
  assert.equal(uploads, 0, 'A failed hydrate must not upload an empty or partial neural buffer');
  assert.match(ctx.sm, /paused until local study history/i);
});

function makeIdbHarness(store, failKeys, failWrites = false, failWriteKeys = new Set()) {
  return {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            let pendingWrites = 0;
            let writeFailed = false;
            const tx = {
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    queueMicrotask(() => {
                      if (failKeys.has(key)) {
                        q.error = new Error('read failed');
                        if (q.onerror) q.onerror();
                      } else {
                        q.result = store.get(key);
                        if (q.onsuccess) q.onsuccess();
                      }
                    });
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    pendingWrites += 1;
                    queueMicrotask(() => {
                      pendingWrites -= 1;
                      if (failWrites || failWriteKeys.has(key)) {
                        writeFailed = true;
                        q.error = new Error('write failed');
                        tx.error = q.error;
                        if (q.onerror) q.onerror();
                        if (tx.onerror) tx.onerror();
                      } else {
                        store.set(key, value);
                        if (q.onsuccess) q.onsuccess();
                      }
                      if (pendingWrites === 0 && !writeFailed && tx.oncomplete) tx.oncomplete();
                    });
                    return q;
                  },
                  delete(key) {
                    const q = {};
                    pendingWrites += 1;
                    queueMicrotask(() => {
                      pendingWrites -= 1;
                      store.delete(key);
                      if (q.onsuccess) q.onsuccess();
                      if (pendingWrites === 0 && !writeFailed && tx.oncomplete) tx.oncomplete();
                    });
                    return q;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
}

test('backup restore clears a failed hydrate so later saves work again', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('function prune()');
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'durable-book' }] }],
    ['__sf_cards_s0', [{ id: 'durable-card', front: 'Kept', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: '{"cards":[{"id":"durable-card"}]}' }]
  ]);
  const state = {
    cards: [{ id: 'partial-card', front: 'Partial', back: 'Memory' }],
    books: [],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {} },
    brain: {},
    t: 1
  };
  const lsWrites = [];
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeIdbHarness(store, new Set(['__sf_heavy'])),
    navigator: {},
    localStorage: { getItem: () => null, setItem(key, value) { lsWrites.push([key, value]); } },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {}
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), true);
  ctx.indexedDB = makeIdbHarness(store, new Set());
  vm.runInContext('_idbConn=null', ctx);
  await ctx.restoreBackupObject({
    cards: [{ id: 'restored-card', front: 'Restored', back: 'Full' }],
    books: [{ id: 'restored-book' }],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {} },
    brain: {},
    t: 2
  });
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), false, 'A successful restore must clear the failed hydrate flag');
  ctx.S.cards.push({ id: 'after-restore', front: 'Later', back: 'Edit' });
  ctx.flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(lsWrites.some(([key]) => key === 'studyforge-v1'), 'Later edits after restore must save to localStorage again');
  assert.match(String(store.get('__sf_state_backup').json), /after-restore/);
  const exported = await ctx.exportBackupObject({ includeMedia: false });
  assert.ok(exported.cards.some(card => card.id === 'after-restore'));
});

test('failed recovery blob read is treated as a failed hydrate', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('function prune()');
  const goodBackup = { t: 9, json: JSON.stringify({ cards: [{ id: 'durable-card' }] }) };
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'durable-card', front: 'Kept', back: 'Safe' }]],
    ['__sf_state_backup', goodBackup]
  ]);
  const state = { cards: [], books: [], lib: [], docs: [], sessions: [], mind: { journal: [] }, problems: { hist: [], qaDb: [] }, hub: { pass: {}, defs: {} }, brain: {}, t: 1 };
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: false,
    indexedDB: makeIdbHarness(store, new Set(['__sf_state_backup'])),
    navigator: {},
    localStorage: { getItem: () => null, setItem() {} },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {},
    toast() {}
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), true, 'A failed recovery-blob read must fail hydration even if the heavy store loads');
  ctx.flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(store.get('__sf_state_backup').json, goodBackup.json, 'An unread recovery blob must not be replaced after its read fails');
});

test('failed forced persist does not report a successful backup restore', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('function prune()');
  const goodBackup = { t: 9, json: JSON.stringify({ cards: [{ id: 'durable-card' }] }) };
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'durable-book' }] }],
    ['__sf_cards_s0', [{ id: 'durable-card', front: 'Kept', back: 'Safe' }]],
    ['__sf_state_backup', goodBackup]
  ]);
  const state = {
    cards: [{ id: 'partial-card', front: 'Partial', back: 'Memory' }],
    books: [],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {} },
    brain: {},
    t: 1
  };
  const lsWrites = [];
  const failKeys = new Set(['__sf_heavy']);
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeIdbHarness(store, failKeys),
    navigator: {},
    localStorage: { getItem: () => null, setItem(key, value) { lsWrites.push([key, value]); } },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {}
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), true);
  ctx.indexedDB = makeIdbHarness(store, new Set(), true);
  vm.runInContext('_idbConn=null', ctx);
  await assert.rejects(() => ctx.restoreBackupObject({
    cards: [{ id: 'restored-card', front: 'Restored', back: 'Full' }],
    books: [{ id: 'restored-book' }],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {} },
    brain: {},
    t: 2
  }), /write failed/);
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), true, 'A failed forced persist must leave the failed hydrate flag set');
  ctx.flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lsWrites.length, 0, 'A restore whose forced persist failed must not unlock localStorage saves');
  assert.equal(store.get('__sf_state_backup').json, goodBackup.json, 'A failed forced persist must not replace the recovery blob');
  assert.equal(ctx.S.cards[0].id, 'partial-card', 'A failed restore must put memory back on the pre-restore snapshot');
});

test('flush before hydrate finishes does not replace recovery or localStorage', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('function prune()');
  const goodBackup = { t: 9, json: JSON.stringify({ cards: [{ id: 'durable-card' }] }) };
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'durable-book' }] }],
    ['__sf_cards_s0', [{ id: 'durable-card', front: 'Kept', back: 'Safe' }]],
    ['__sf_state_backup', goodBackup]
  ]);
  const state = {
    cards: [{ id: 'partial-card', front: 'Partial', back: 'Memory' }],
    books: [],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {} },
    brain: {},
    t: 1
  };
  const lsWrites = [];
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeIdbHarness(store, new Set()),
    navigator: {},
    localStorage: { getItem: () => null, setItem(key, value) { lsWrites.push([key, value]); } },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {}
  });
  vm.runInContext(core.slice(start, end), ctx);
  const hydrating = ctx.hydrateHeavyFromIdb();
  ctx.flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lsWrites.length, 0, 'Flush during hydrate must not write the pre-hydrate snapshot to localStorage');
  assert.equal(store.get('__sf_state_backup').json, goodBackup.json, 'Flush during hydrate must not replace the recovery blob');
  await hydrating;
  assert.equal(vm.runInContext('_idbHydrated', ctx), true);
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), false);
});

test('save during hydrate still reaches localStorage after hydrate finishes', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'durable-card', front: 'Kept', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: JSON.stringify({ cards: [{ id: 'durable-card' }] }) }]
  ]);
  const delayedIdb = {
    open() {
      const req = {};
      setTimeout(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    setTimeout(() => {
                      q.result = store.get(key);
                      if (q.onsuccess) q.onsuccess();
                    }, 40);
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    queueMicrotask(() => {
                      store.set(key, value);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    });
                    return q;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      }, 0);
      return req;
    }
  };
  const state = {
    cards: [{ id: 'durable-card', front: 'Kept', back: 'Safe' }],
    books: [],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {}, wotd: {}, st: {} },
    brain: {},
    t: 1
  };
  const lsWrites = [];
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: delayedIdb,
    navigator: {},
    localStorage: { getItem: () => null, setItem(key, value) { lsWrites.push([key, value]); } },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 15 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  const hydrating = ctx.hydrateHeavyFromIdb();
  ctx.S.cards[0] = { id: 'durable-card', front: 'Edited during hydrate', back: 'Safe' };
  vm.runInContext('save()', ctx);
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(vm.runInContext('_idbHydrated', ctx), false, 'The debounce flush should land while hydrate is still reading');
  await hydrating;
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), false);
  assert.ok(lsWrites.some(([, value]) => String(value).includes('Edited during hydrate')), 'A save during hydrate must reach localStorage after hydrate finishes');
  assert.match(String(store.get('__sf_state_backup').json), /Edited during hydrate/);
});

test('flush during a failed restore does not leave the backup in localStorage', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const priorJson = JSON.stringify({ cards: [{ id: 'prior-card', front: 'Prior', back: 'Safe' }] });
  const goodBackup = { t: 9, json: priorJson };
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'prior-card', front: 'Prior', back: 'Safe' }]],
    ['__sf_state_backup', goodBackup]
  ]);
  const delayedFailIdb = {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    queueMicrotask(() => {
                      q.result = store.get(key);
                      if (q.onsuccess) q.onsuccess();
                    });
                    return q;
                  },
                  put() {
                    const q = {};
                    setTimeout(() => {
                      q.error = new Error('write failed');
                      tx.error = q.error;
                      if (q.onerror) q.onerror();
                      if (tx.onerror) tx.onerror();
                    }, 30);
                    return q;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  let lsValue = priorJson;
  const state = {
    cards: [{ id: 'prior-card', front: 'Prior', back: 'Safe' }],
    books: [],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {}, wotd: {}, st: {} },
    brain: {},
    t: 1
  };
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeIdbHarness(store, new Set()),
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), false);
  ctx.indexedDB = delayedFailIdb;
  vm.runInContext('_idbConn=null', ctx);
  const restoring = ctx.restoreBackupObject({
    cards: [{ id: 'restored-card', front: 'Restored', back: 'Full' }],
    books: [],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {}, wotd: {}, st: {} },
    brain: {},
    t: 2
  });
  const started = Date.now();
  while (ctx.S.cards[0].id !== 'restored-card' && Date.now() - started < 200) {
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  assert.equal(ctx.S.cards[0].id, 'restored-card', 'Restore should place the backup in memory before the forced persist finishes');
  ctx.flush();
  await assert.rejects(() => restoring, /write failed/);
  assert.equal(ctx.S.cards[0].id, 'prior-card', 'A failed restore must roll memory back');
  assert.equal(lsValue, priorJson, 'A flush during a failed restore must not leave the backup in localStorage');
  assert.equal(store.get('__sf_state_backup').json, priorJson, 'A flush during a failed restore must not replace the recovery blob');
});

test('unload during hydrate persists the pending edit without replacing IndexedDB history', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const goodBackup = { t: 9, json: JSON.stringify({ cards: [{ id: 'durable-card' }] }) };
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'durable-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'durable-card', front: 'Kept', back: 'Safe' }]],
    ['__sf_state_backup', goodBackup]
  ]);
  const delayedIdb = {
    open() {
      const req = {};
      setTimeout(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    setTimeout(() => {
                      q.result = store.get(key);
                      if (q.onsuccess) q.onsuccess();
                    }, 40);
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    queueMicrotask(() => {
                      store.set(key, value);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    });
                    return q;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      }, 0);
      return req;
    }
  };
  const state = {
    cards: [{ id: 'durable-card', front: 'Kept', back: 'Safe' }],
    books: [],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {}, wotd: {}, st: {} },
    brain: {},
    t: 1
  };
  let lsValue = JSON.stringify({ cards: [{ id: 'durable-card', front: 'Kept', back: 'Safe' }] });
  const listeners = {};
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: delayedIdb,
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { lsValue = value; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener(type, fn) { listeners[type] = fn; },
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 400 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  const hydrating = ctx.hydrateHeavyFromIdb();
  ctx.S.cards[0] = { id: 'durable-card', front: 'Edited before close', back: 'Safe' };
  vm.runInContext('save()', ctx);
  assert.equal(vm.runInContext('_idbHydrated', ctx), false);
  listeners.pagehide();
  assert.match(String(lsValue), /Edited before close/, 'Unload during hydrate must persist the pending edit to localStorage');
  assert.equal(store.get('__sf_cards_s0')[0].front, 'Kept', 'Unload during hydrate must not replace unread IndexedDB cards');
  assert.equal(store.get('__sf_heavy').books[0].id, 'durable-book');
  assert.equal(store.get('__sf_state_backup').json, goodBackup.json, 'Unload during hydrate must not replace the recovery blob');
  await hydrating;
});

test('unload during hydrate with empty localStorage still uses the recovery blob on the next boot', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const goodBackup = { t: 9, json: JSON.stringify({ cards: [{ id: 'durable-card', front: 'Kept', back: 'Safe' }] }) };
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'durable-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'durable-card', front: 'Kept', back: 'Safe' }]],
    ['__sf_state_backup', goodBackup]
  ]);
  const delayedIdb = {
    open() {
      const req = {};
      setTimeout(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    setTimeout(() => {
                      q.result = store.get(key);
                      if (q.onsuccess) q.onsuccess();
                    }, 40);
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    queueMicrotask(() => {
                      store.set(key, value);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    });
                    return q;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      }, 0);
      return req;
    }
  };
  const emptyState = () => ({
    cards: [],
    books: [],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {}, wotd: {}, st: {} },
    brain: {},
    t: 1
  });
  let lsValue = null;
  const listeners = {};
  const first = makeBrowserCtx({
    S: emptyState(),
    K: 'studyforge-v1',
    _sfHadLocalState: false,
    indexedDB: delayedIdb,
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { lsValue = value; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener(type, fn) { listeners[type] = fn; },
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    toast() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 400 }) }
  });
  vm.runInContext(core.slice(start, end), first);
  const hydrating = first.hydrateHeavyFromIdb();
  vm.runInContext('save()', first);
  assert.equal(vm.runInContext('_idbHydrated', first), false);
  listeners.pagehide();
  const lsAfterUnload = lsValue;
  assert.equal(lsAfterUnload, null, 'Unload during hydrate must not mark empty localStorage complete before recovery loads');
  assert.equal(store.get('__sf_state_backup').json, goodBackup.json, 'Unload during hydrate must not replace the recovery blob');
  await hydrating;

  let rebootLs = lsAfterUnload;
  const rebootState = rebootLs ? JSON.parse(rebootLs) : emptyState();
  const reboot = makeBrowserCtx({
    S: rebootState,
    K: 'studyforge-v1',
    _sfHadLocalState: !!rebootLs,
    indexedDB: makeIdbHarness(store, new Set(['__sf_heavy'])),
    navigator: {},
    localStorage: {
      getItem: () => rebootLs,
      setItem(key, value) { rebootLs = value; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {},
    toast() {}
  });
  vm.runInContext(core.slice(start, end), reboot);
  await reboot.hydrateHeavyFromIdb();
  assert.equal(reboot.S.cards[0] && reboot.S.cards[0].id, 'durable-card', 'A failed IndexedDB read on the next boot must still restore the recovery blob');
  assert.equal(store.get('__sf_state_backup').json, goodBackup.json);
});

function liveRestoreState(cardId, bookId) {
  return {
    cards: [{ id: cardId, front: 'Live', back: 'Safe' }],
    books: [{ id: bookId }],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {}, wotd: {}, st: {} },
    brain: {},
    t: 1
  };
}

function backupRestorePayload(cardId, bookId, extra = {}) {
  return Object.assign({
    cards: [{ id: cardId, front: 'Backup', back: 'Copy' }],
    books: [{ id: bookId }],
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {}, wotd: {}, st: {} },
    brain: {},
    t: 2
  }, extra);
}

test('sync stays paused while a backup restore is pending', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(root, 'js/08b-sync-boot.js'), 'utf8');
  const coreStart = core.indexOf('let _idbConn=null;');
  const coreEnd = core.indexOf('// ==================== AI CONFIG');
  const syncStart = syncSrc.indexOf('async function sync(manual)');
  const syncEnd = syncSrc.indexOf('// ---- Desktop Electron Auto-Backup Bridge');
  assert.match(syncSrc, /setInterval\(\(\)=>\{if\(canAutoSync\(\)&&S\.t>lastSync&&!document\.hidden\)sync\(\)\},45000\)/);
  assert.match(syncSrc, /visibilitychange',\(\)=>\{if\(!document\.hidden&&canAutoSync\(\)\)sync\(\)\}/);
  const priorJson = JSON.stringify({ cards: [{ id: 'live-card' }], books: [{ id: 'live-book' }] });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'live-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'live-card', front: 'Live', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: priorJson }]
  ]);
  const delayedIdb = {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    queueMicrotask(() => {
                      q.result = store.get(key);
                      if (q.onsuccess) q.onsuccess();
                    });
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    setTimeout(() => {
                      store.set(key, value);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    }, 40);
                    return q;
                  },
                  delete(key) {
                    const q = {};
                    setTimeout(() => {
                      store.delete(key);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    }, 40);
                    return q;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  let lsValue = priorJson;
  const uploads = [];
  const state = liveRestoreState('live-card', 'live-book');
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeIdbHarness(store, new Set()),
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    busy: 0,
    sm: '',
    gpw: () => 'pass',
    render() {},
    SFCloud: { canSync: async () => true },
    rl: async (payload) => {
      if (payload) uploads.push(String(payload));
      return { data: JSON.stringify({ t: 9, cards: [{ id: 'remote-card', front: 'Remote', back: 'Copy' }], books: [{ id: 'remote-book' }] }) };
    },
    decryptBackup: async (raw) => raw,
    encryptBackup: async (raw) => raw,
    merge: (local, remote) => Object.assign({}, local, remote, { cards: [...(local.cards || []), ...(remote.cards || [])], books: [...(local.books || []), ...(remote.books || [])] }),
    buildCompactLsPayload: () => JSON.stringify({ cards: ctx.S.cards, books: ctx.S.books }),
    SFNeuralNet: { exportHeavyState: () => ({ replayBuffer: [], validationSet: [] }), mergeHeavyState() {} },
    buildDriveSyncPayload: async () => [],
    buildDriveShardPayload: async () => [],
    SFBrain: { buildDigest: () => '', applyBrief() {} },
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(coreStart, coreEnd), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  vm.runInContext(syncSrc.slice(syncStart, syncEnd), ctx);
  ctx.indexedDB = delayedIdb;
  vm.runInContext('_idbConn=null', ctx);
  const restoring = ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book'));
  const started = Date.now();
  while (ctx.S.cards[0].id !== 'backup-card' && Date.now() - started < 300) {
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  assert.equal(ctx.S.cards[0].id, 'backup-card', 'Restore should hold the backup in memory while persist is still writing');
  assert.equal(vm.runInContext('_restorePending', ctx), true);
  await ctx.sync(true);
  await ctx.sync(false);
  assert.equal(uploads.length, 0, 'Sync must not upload the unrestored backup');
  assert.equal(ctx.S.cards.some(card => card.id === 'remote-card'), false, 'Sync must not merge remote cards into the unrestored backup');
  assert.equal(ctx.S.books.some(book => book.id === 'remote-book'), false, 'Sync must not merge remote books into the unrestored backup');
  assert.equal(lsValue, priorJson, 'Sync must not write the unrestored backup or a remote merge to localStorage');
  assert.match(ctx.sm, /paused until backup restore finishes/i);
  await restoring;
  assert.equal(ctx.S.cards[0].id, 'backup-card');
});

test('sync that starts before restore does not merge or upload while restore is pending', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(root, 'js/08b-sync-boot.js'), 'utf8');
  const coreStart = core.indexOf('let _idbConn=null;');
  const coreEnd = core.indexOf('// ==================== AI CONFIG');
  const syncStart = syncSrc.indexOf('async function sync(manual)');
  const syncEnd = syncSrc.indexOf('// ---- Desktop Electron Auto-Backup Bridge');
  const priorJson = JSON.stringify({ cards: [{ id: 'live-card' }], books: [{ id: 'live-book' }] });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'live-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'live-card', front: 'Live', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: priorJson }]
  ]);
  const delayedIdb = {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    queueMicrotask(() => {
                      q.result = store.get(key);
                      if (q.onsuccess) q.onsuccess();
                    });
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    setTimeout(() => {
                      store.set(key, value);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    }, 40);
                    return q;
                  },
                  delete(key) {
                    const q = {};
                    setTimeout(() => {
                      store.delete(key);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    }, 40);
                    return q;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  let lsValue = priorJson;
  const uploads = [];
  let releaseRead;
  const readGate = new Promise(resolve => { releaseRead = resolve; });
  let remoteReads = 0;
  const state = liveRestoreState('live-card', 'live-book');
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeIdbHarness(store, new Set()),
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    busy: 0,
    sm: '',
    gpw: () => 'pass',
    render() {},
    SFCloud: { canSync: async () => true },
    rl: async (payload) => {
      if (payload) {
        uploads.push(String(payload));
        return { data: '' };
      }
      remoteReads += 1;
      await readGate;
      return { data: JSON.stringify({ t: 9, cards: [{ id: 'remote-card', front: 'Remote', back: 'Copy' }], books: [{ id: 'remote-book' }] }) };
    },
    decryptBackup: async (raw) => raw,
    encryptBackup: async (raw) => raw,
    merge: (local, remote) => Object.assign({}, local, remote, { cards: [...(local.cards || []), ...(remote.cards || [])], books: [...(local.books || []), ...(remote.books || [])] }),
    buildCompactLsPayload: () => JSON.stringify({ cards: ctx.S.cards, books: ctx.S.books }),
    SFNeuralNet: { exportHeavyState: () => ({ replayBuffer: [], validationSet: [] }), mergeHeavyState() {} },
    buildDriveSyncPayload: async () => [],
    buildDriveShardPayload: async () => [],
    SFBrain: { buildDigest: () => '', applyBrief() {} },
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(coreStart, coreEnd), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  vm.runInContext(syncSrc.slice(syncStart, syncEnd), ctx);
  const syncing = ctx.sync(true);
  const readStarted = Date.now();
  while (remoteReads < 1 && Date.now() - readStarted < 300) {
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  assert.equal(remoteReads, 1, 'Sync should already be waiting on the remote read before restore starts');
  assert.equal(vm.runInContext('_restorePending', ctx), false);
  ctx.indexedDB = delayedIdb;
  vm.runInContext('_idbConn=null', ctx);
  const restoring = ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book'));
  const restoreStarted = Date.now();
  while (ctx.S.cards[0].id !== 'backup-card' && Date.now() - restoreStarted < 300) {
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  assert.equal(ctx.S.cards[0].id, 'backup-card');
  assert.equal(vm.runInContext('_restorePending', ctx), true);
  releaseRead();
  await syncing;
  assert.equal(uploads.length, 0, 'Sync that was already waiting must not upload while restore is pending');
  assert.equal(ctx.S.cards.some(card => card.id === 'remote-card'), false, 'Sync must not merge remote cards into the unrestored backup');
  assert.equal(ctx.S.cards[0].id, 'backup-card', 'A paused sync must leave restore holding the backup in memory');
  assert.equal(lsValue, priorJson, 'Sync must not write localStorage while restore is pending');
  assert.match(ctx.sm, /paused until backup restore finishes/i);
  assert.equal(vm.runInContext('busy', ctx), 0);
  await restoring;
  const persisted = Date.now();
  while (store.get('__sf_cards_s0')[0].id !== 'backup-card' && Date.now() - persisted < 300) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.equal(ctx.S.cards.some(card => card.id === 'backup-card'), true);
  assert.equal(store.get('__sf_cards_s0')[0].id, 'backup-card');
});

test('failed restore puts IndexedDB heavy state and card shards back', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const priorJson = JSON.stringify({ cards: [{ id: 'live-card' }], books: [{ id: 'live-book' }] });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'live-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'live-card', front: 'Live', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: priorJson }]
  ]);
  let lsValue = priorJson;
  const state = liveRestoreState('live-card', 'live-book');
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeIdbHarness(store, new Set()),
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  ctx.setTimeout = () => { throw new Error('save failed'); };
  const manyCards = Array.from({ length: 2501 }, (_, i) => ({ id: i === 0 ? 'backup-card' : `backup-card-${i}`, front: 'Backup', back: 'Copy' }));
  await assert.rejects(() => ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book', { cards: manyCards })), /save failed/);
  assert.equal(ctx.S.cards[0].id, 'live-card', 'A failed restore must put memory back on the live card');
  assert.equal(store.get('__sf_cards_s0')[0].id, 'live-card', 'A failed restore must put the live card shard back');
  assert.equal(store.get('__sf_heavy').books[0].id, 'live-book', 'A failed restore must put live books back');
  assert.equal(store.has('__sf_cards_s1'), false, 'A failed restore must drop extra backup card shards');
  assert.equal(lsValue, priorJson);
  ctx.S = liveRestoreState('live-card', 'live-book');
  vm.runInContext('_idbConn=null', ctx);
  vm.runInContext('_idbHydrated=false', ctx);
  await ctx.hydrateHeavyFromIdb();
  assert.equal(ctx.S.cards.some(card => card.id === 'backup-card'), false, 'Reload after a failed restore must not merge the backup card back');
});

test('in-flight persist during a failed restore does not leave backup cards in IndexedDB', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const priorJson = JSON.stringify({ cards: [{ id: 'live-card' }], books: [{ id: 'live-book' }] });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'live-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'live-card', front: 'Live', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: priorJson }]
  ]);
  let failedBackupPersist = false;
  const racingIdb = {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    queueMicrotask(() => {
                      q.result = store.get(key);
                      if (q.onsuccess) q.onsuccess();
                    });
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    setTimeout(() => {
                      if (!failedBackupPersist && key === '__sf_heavy' && value && Array.isArray(value.books) && value.books[0] && value.books[0].id === 'backup-book') {
                        failedBackupPersist = true;
                        q.error = new Error('write failed');
                        tx.error = q.error;
                        if (q.onerror) q.onerror();
                        if (tx.onerror) tx.onerror();
                        return;
                      }
                      store.set(key, value);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    }, 20);
                    return q;
                  },
                  delete(key) {
                    const q = {};
                    setTimeout(() => {
                      store.delete(key);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    }, 20);
                    return q;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  let lsValue = priorJson;
  const state = liveRestoreState('live-card', 'live-book');
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeIdbHarness(store, new Set()),
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setTimeout(resolve, 30));
  ctx.indexedDB = racingIdb;
  vm.runInContext('_idbConn=null', ctx);
  const inFlight = ctx.persistHeavyToIdb();
  const restoring = ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book'));
  store.set('__sf_heavy', { cardShards: 1, books: [{ id: 'backup-book' }], journal: [], sessions: [], neuralHeavy: null });
  store.set('__sf_cards_s0', [{ id: 'backup-card', front: 'Backup', back: 'Copy' }]);
  ctx.persistHeavyToIdb();
  await inFlight;
  await assert.rejects(() => restoring, /write failed/);
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(ctx.S.cards[0].id, 'live-card');
  assert.equal(store.get('__sf_cards_s0')[0].id, 'live-card', 'A failed restore must rewrite card shards after an in-flight persist observed the backup');
  assert.equal(store.get('__sf_heavy').books[0].id, 'live-book');
});

test('media write failure fails restore and does not report success', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('function prune()');
  const priorJson = JSON.stringify({ cards: [{ id: 'live-card' }], books: [{ id: 'live-book' }] });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'live-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'live-card', front: 'Live', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: priorJson }],
    ['doc-live', ['Live page']]
  ]);
  let lsValue = priorJson;
  const state = liveRestoreState('live-card', 'live-book');
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeIdbHarness(store, new Set()),
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {}
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  ctx.indexedDB = makeIdbHarness(store, new Set(), false, new Set(['doc-backup']));
  vm.runInContext('_idbConn=null', ctx);
  await assert.rejects(() => ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book', {
    _backupBundle: { v: 1, docPages: { 'doc-backup': ['Backup page'] }, docInk: {}, docImgs: {}, ioImgs: {}, photos: {} }
  })), /write failed/);
  assert.equal(ctx.S.cards[0].id, 'live-card', 'A media write failure must not report a successful restore');
  assert.equal(store.get('__sf_cards_s0')[0].id, 'live-card');
  assert.equal(store.get('__sf_heavy').books[0].id, 'live-book');
  assert.deepEqual(store.get('doc-live'), ['Live page']);
  assert.equal(store.has('doc-backup'), false, 'A failed media write must not leave the backup page behind');
});

function makeAtomicIdbHarness(store, options = {}) {
  const failKeys = options.failKeys || new Set();
  const failWrite = typeof options.failWrite === 'function' ? options.failWrite : () => false;
  return {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const pending = [];
            let scheduled = false;
            const tx = {
              error: null,
              oncomplete: null,
              onerror: null,
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    queueMicrotask(() => {
                      if (failKeys.has(key)) {
                        q.error = new Error('read failed');
                        if (q.onerror) q.onerror();
                      } else {
                        q.result = store.get(key);
                        if (q.onsuccess) q.onsuccess();
                      }
                    });
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    pending.push({ type: 'put', key, value, q });
                    if (!scheduled) {
                      scheduled = true;
                      queueMicrotask(() => commit());
                    }
                    return q;
                  },
                  delete(key) {
                    const q = {};
                    pending.push({ type: 'delete', key, q });
                    if (!scheduled) {
                      scheduled = true;
                      queueMicrotask(() => commit());
                    }
                    return q;
                  }
                };
              }
            };
            function commit() {
              const failed = pending.find(op => op.type === 'put' && failWrite(op.key, op.value));
              if (failed) {
                const err = new Error('write failed');
                tx.error = err;
                pending.forEach(op => {
                  op.q.error = err;
                  if (op.q.onerror) op.q.onerror();
                });
                if (tx.onerror) tx.onerror();
                return;
              }
              pending.forEach(op => {
                if (op.type === 'put') store.set(op.key, op.value);
                else store.delete(op.key);
                if (op.q.onsuccess) op.q.onsuccess();
              });
              if (tx.oncomplete) tx.oncomplete();
            }
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
}

function heavyDurableLive(store, liveCard, liveBook) {
  const shard0 = store.get('__sf_cards_s0');
  const heavy = store.get('__sf_heavy') || {};
  const shardId = shard0 && shard0[0] && shard0[0].id;
  const bookId = heavy.books && heavy.books[0] && heavy.books[0].id;
  return shardId === liveCard && bookId === liveBook && (+heavy.cardShards || 0) === 1 && !store.has('__sf_cards_s1');
}

async function reloadAfterFailedRestore(core, store, lsValue) {
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const rebootLs = lsValue;
  const reboot = makeBrowserCtx({
    S: liveRestoreState('live-card', 'live-book'),
    K: 'studyforge-v1',
    _sfHadLocalState: !!rebootLs,
    indexedDB: makeAtomicIdbHarness(store),
    navigator: {},
    localStorage: {
      getItem: () => rebootLs,
      setItem() {},
      removeItem() {}
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {},
    toast() {}
  });
  vm.runInContext(core.slice(start, end), reboot);
  await reboot.hydrateHeavyFromIdb();
  return reboot;
}

test('failed restore rollback keeps card shards and heavy metadata together', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const priorJson = JSON.stringify({ cards: [{ id: 'live-card' }], books: [{ id: 'live-book' }] });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'live-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'live-card', front: 'Live', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: priorJson }]
  ]);
  let backupPersisted = false;
  let liveHeavyRollbackFails = 0;
  const indexedDB = makeAtomicIdbHarness(store, {
    failWrite(key, value) {
      if (key === '__sf_heavy' && value && Array.isArray(value.books) && value.books[0] && value.books[0].id === 'backup-book') {
        backupPersisted = true;
      }
      if (backupPersisted && key === '__sf_heavy' && value && Array.isArray(value.books) && value.books[0] && value.books[0].id === 'live-book') {
        liveHeavyRollbackFails += 1;
        return liveHeavyRollbackFails === 1;
      }
      return false;
    }
  });
  let lsValue = priorJson;
  const ctx = makeBrowserCtx({
    S: liveRestoreState('live-card', 'live-book'),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB,
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  ctx.setTimeout = () => { throw new Error('save failed'); };
  const manyCards = Array.from({ length: 2501 }, (_, i) => ({ id: i === 0 ? 'backup-card' : `backup-card-${i}`, front: 'Backup', back: 'Copy' }));
  await assert.rejects(
    () => ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book', { cards: manyCards })),
    /save failed/
  );
  assert.equal(ctx.S.cards[0].id, 'live-card', 'A failed restore must put memory back on the live card');
  assert.equal(heavyDurableLive(store, 'live-card', 'live-book'), true, 'A failed restore must put live cards, books, and cardShards back in IndexedDB');
  assert.equal(lsValue, priorJson);
  const reboot = await reloadAfterFailedRestore(core, store, lsValue);
  assert.equal(reboot.S.cards.some(card => card.id === 'backup-card'), false, 'Reload after a failed restore must not hydrate the backup card');
  assert.equal(reboot.S.books.some(book => book.id === 'backup-book'), false, 'Reload after a failed restore must not merge the backup book');
  assert.equal(reboot.S.cards.some(card => card.id === 'live-card'), true);
  assert.equal(reboot.S.books.some(book => book.id === 'live-book'), true);
});

test('failed restore rollback that cannot rewrite IndexedDB does not hydrate the backup', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const priorJson = JSON.stringify({ cards: [{ id: 'live-card' }], books: [{ id: 'live-book' }] });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'live-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'live-card', front: 'Live', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: priorJson }]
  ]);
  let backupPersisted = false;
  const indexedDB = makeAtomicIdbHarness(store, {
    failWrite(key, value) {
      if (key === '__sf_heavy' && value && Array.isArray(value.books) && value.books[0] && value.books[0].id === 'backup-book') {
        backupPersisted = true;
      }
      return backupPersisted && key === '__sf_heavy' && value && Array.isArray(value.books) && value.books[0] && value.books[0].id === 'live-book';
    }
  });
  let lsValue = priorJson;
  const ctx = makeBrowserCtx({
    S: liveRestoreState('live-card', 'live-book'),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB,
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  ctx.setTimeout = () => { throw new Error('save failed'); };
  const manyCards = Array.from({ length: 2501 }, (_, i) => ({ id: i === 0 ? 'backup-card' : `backup-card-${i}`, front: 'Backup', back: 'Copy' }));
  await assert.rejects(
    () => ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book', { cards: manyCards })),
    /could not restore previous study history/
  );
  assert.equal(ctx.S.cards[0].id, 'live-card');
  assert.equal(lsValue, priorJson);
  const reboot = await reloadAfterFailedRestore(core, store, lsValue);
  assert.equal(reboot.S.cards.some(card => card.id === 'backup-card'), false, 'A rollback that cannot finish must not let hydrate restore the backup card');
  assert.equal(reboot.S.books.some(book => book.id === 'backup-book'), false, 'A rollback that cannot finish must not let hydrate merge the backup book');
  assert.equal(reboot.S.cards.some(card => card.id === 'live-card'), true);
  assert.equal(reboot.S.books.some(book => book.id === 'live-book'), true);
});

function liveLibraryState(cardCount, bookCount) {
  return {
    cards: Array.from({ length: cardCount }, (_, i) => ({ id: `live-card-${i}`, front: 'Live', back: 'Safe' })),
    books: Array.from({ length: bookCount }, (_, i) => ({ id: `live-book-${i}` })),
    lib: [],
    docs: [],
    sessions: [],
    mind: { journal: [] },
    problems: { hist: [], qaDb: [] },
    hub: { pass: {}, defs: {}, wotd: {}, st: {} },
    brain: {},
    t: 1
  };
}

test('quarantine hydrate restores a truncated 901-card boot from the saved snapshot', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const liveCards = Array.from({ length: 901 }, (_, i) => ({ id: `live-card-${i}`, front: 'Live', back: 'Safe' }));
  const liveBooks = Array.from({ length: 81 }, (_, i) => ({ id: `live-book-${i}` }));
  const truncatedJson = JSON.stringify({ cards: liveCards.slice(0, 900), books: liveBooks.slice(-80) });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, cardCount: 901, books: liveBooks, journal: [], sessions: [], neuralHeavy: null, t: 1 }],
    ['__sf_cards_s0', liveCards],
    ['__sf_state_backup', { t: 9, json: truncatedJson }]
  ]);
  let backupPersisted = false;
  const indexedDB = makeAtomicIdbHarness(store, {
    failWrite(key, value) {
      if (key === '__sf_heavy' && value && Array.isArray(value.books) && value.books.some(book => book && book.id === 'backup-book')) {
        backupPersisted = true;
      }
      return backupPersisted && key === '__sf_heavy' && value && Array.isArray(value.books) && value.books[0] && String(value.books[0].id || '').startsWith('live-book-');
    }
  });
  let lsValue = truncatedJson;
  const ctx = makeBrowserCtx({
    S: liveLibraryState(901, 81),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB,
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  ctx.setTimeout = () => { throw new Error('save failed'); };
  const manyCards = Array.from({ length: 2501 }, (_, i) => ({ id: i === 0 ? 'backup-card' : `backup-card-${i}`, front: 'Backup', back: 'Copy' }));
  await assert.rejects(
    () => ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book', { cards: manyCards, books: [{ id: 'backup-book' }] })),
    /could not restore previous study history/
  );
  const reboot = makeBrowserCtx({
    S: Object.assign(liveLibraryState(901, 81), JSON.parse(truncatedJson)),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeAtomicIdbHarness(store),
    navigator: {},
    localStorage: {
      getItem: () => truncatedJson,
      setItem() {},
      removeItem() {}
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {},
    toast() {}
  });
  vm.runInContext(core.slice(start, end), reboot);
  await reboot.hydrateHeavyFromIdb();
  await reboot.persistHeavyToIdb();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reboot.S.cards.some(card => card.id === 'live-card-900'), true, 'The next boot must restore the quarantined 901st live card');
  assert.equal(reboot.S.books.some(book => book.id === 'live-book-0'), true, 'The next boot must restore the quarantined first live book');
  assert.equal(reboot.S.cards.some(card => card.id === 'backup-card'), false);
  assert.equal((store.get('__sf_cards_s0') || []).some(card => card.id === 'live-card-900'), true, 'Persist after quarantine hydrate must not drop live-card-900');
  assert.equal((store.get('__sf_heavy').books || []).some(book => book.id === 'live-book-0'), true, 'Persist after quarantine hydrate must not drop live-book-0');
  assert.equal(store.get('__sf_heavy').cardCount, 901);
});

test('quarantine stays until durable live data is verified after a swallowed persist failure', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const liveCards = Array.from({ length: 901 }, (_, i) => ({ id: `live-card-${i}`, front: 'Live', back: 'Safe' }));
  const liveBooks = Array.from({ length: 81 }, (_, i) => ({ id: `live-book-${i}` }));
  const backupCards = Array.from({ length: 901 }, (_, i) => ({ id: `backup-card-${i}`, front: 'Backup', back: 'Copy' }));
  const backupBooks = Array.from({ length: 81 }, (_, i) => ({ id: `backup-book-${i}` }));
  const truncatedJson = JSON.stringify({ cards: liveCards.slice(0, 900), books: liveBooks.slice(-80) });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, cardCount: 901, books: liveBooks, journal: [], sessions: [], neuralHeavy: null, t: 1 }],
    ['__sf_cards_s0', liveCards],
    ['__sf_state_backup', { t: 9, json: truncatedJson }]
  ]);
  let backupPersisted = false;
  const restoreIdb = makeAtomicIdbHarness(store, {
    failWrite(key, value) {
      if (key === '__sf_heavy' && value && Array.isArray(value.books) && value.books.some(book => book && String(book.id || '').startsWith('backup-book-'))) {
        backupPersisted = true;
      }
      return backupPersisted && key === '__sf_heavy' && value && Array.isArray(value.books) && value.books[0] && String(value.books[0].id || '').startsWith('live-book-');
    }
  });
  let lsValue = truncatedJson;
  const ctx = makeBrowserCtx({
    S: liveLibraryState(901, 81),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: restoreIdb,
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  ctx.setTimeout = () => { throw new Error('save failed'); };
  await assert.rejects(
    () => ctx.restoreBackupObject(backupRestorePayload('backup-card-0', 'backup-book-0', { cards: backupCards, books: backupBooks })),
    /could not restore previous study history/
  );
  store.set('__sf_heavy', { cardShards: 1, cardCount: 901, books: backupBooks, journal: [], sessions: [], neuralHeavy: null, t: 2 });
  store.set('__sf_cards_s0', backupCards);
  const boot = makeBrowserCtx({
    S: Object.assign(liveLibraryState(901, 81), JSON.parse(truncatedJson)),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeAtomicIdbHarness(store, {
      failWrite(key) { return key === '__sf_heavy' || key === '__sf_cards_s0'; }
    }),
    navigator: {},
    localStorage: { getItem: () => truncatedJson, setItem() {}, removeItem() {} },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {},
    toast() {}
  });
  vm.runInContext(core.slice(start, end), boot);
  await boot.hydrateHeavyFromIdb();
  await boot.persistHeavyToIdb();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(boot.S.cards.some(card => card.id === 'live-card-900'), true);
  assert.equal(store.has('__sf_restore_quarantine'), true, 'A swallowed persist failure must leave the quarantine marker in place');
  const reboot = makeBrowserCtx({
    S: Object.assign(liveLibraryState(901, 81), JSON.parse(truncatedJson)),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeAtomicIdbHarness(store),
    navigator: {},
    localStorage: { getItem: () => truncatedJson, setItem() {}, removeItem() {} },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {},
    toast() {}
  });
  vm.runInContext(core.slice(start, end), reboot);
  await reboot.hydrateHeavyFromIdb();
  await reboot.persistHeavyToIdb();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reboot.S.cards.length, 901, 'The boot after a swallowed persist must not mix leftover backup cards with the truncated copy');
  assert.equal(reboot.S.books.length, 81);
  assert.equal(reboot.S.cards.some(card => card.id === 'live-card-900'), true);
  assert.equal(reboot.S.books.some(book => book.id === 'live-book-0'), true);
  assert.equal(reboot.S.cards.some(card => String(card.id || '').startsWith('backup-card-')), false);
  assert.equal(reboot.S.books.some(book => String(book.id || '').startsWith('backup-book-')), false);
});

test('failed quarantine marker write does not delete live IndexedDB history', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const liveCards = Array.from({ length: 901 }, (_, i) => ({ id: `live-card-${i}`, front: 'Live', back: 'Safe' }));
  const liveBooks = Array.from({ length: 81 }, (_, i) => ({ id: `live-book-${i}` }));
  const truncatedJson = JSON.stringify({ cards: liveCards.slice(0, 900), books: liveBooks.slice(-80) });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, cardCount: 901, books: liveBooks, journal: [], sessions: [], neuralHeavy: null, t: 1 }],
    ['__sf_cards_s0', liveCards],
    ['__sf_state_backup', { t: 9, json: truncatedJson }]
  ]);
  let backupPersisted = false;
  let heavyReadFailsLeft = 0;
  const indexedDB = {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const pending = [];
            let scheduled = false;
            const tx = {
              error: null,
              oncomplete: null,
              onerror: null,
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    queueMicrotask(() => {
                      if (key === '__sf_heavy' && heavyReadFailsLeft > 0) {
                        heavyReadFailsLeft -= 1;
                        q.error = new Error('read failed');
                        if (q.onerror) q.onerror();
                        return;
                      }
                      q.result = store.get(key);
                      if (q.onsuccess) q.onsuccess();
                    });
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    pending.push({ type: 'put', key, value, q });
                    if (!scheduled) {
                      scheduled = true;
                      queueMicrotask(() => commit());
                    }
                    return q;
                  },
                  delete(key) {
                    const q = {};
                    pending.push({ type: 'delete', key, q });
                    if (!scheduled) {
                      scheduled = true;
                      queueMicrotask(() => commit());
                    }
                    return q;
                  }
                };
              }
            };
            function commit() {
              const markerFail = pending.some(op => op.type === 'put' && op.key === '__sf_restore_quarantine');
              if (markerFail) {
                const err = new Error('write failed');
                tx.error = err;
                pending.forEach(op => {
                  op.q.error = err;
                  if (op.q.onerror) op.q.onerror();
                });
                if (tx.onerror) tx.onerror();
                return;
              }
              pending.forEach(op => {
                if (op.type === 'put') store.set(op.key, op.value);
                else store.delete(op.key);
                if (op.key === '__sf_heavy' && op.type === 'put' && op.value && Array.isArray(op.value.books) && op.value.books.some(book => book && book.id === 'backup-book')) {
                  backupPersisted = true;
                  heavyReadFailsLeft = 16;
                }
                if (op.q.onsuccess) op.q.onsuccess();
              });
              if (tx.oncomplete) tx.oncomplete();
            }
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  let lsValue = truncatedJson;
  const ctx = makeBrowserCtx({
    S: liveLibraryState(901, 81),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB,
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  ctx.setTimeout = () => { throw new Error('save failed'); };
  const manyCards = Array.from({ length: 2501 }, (_, i) => ({ id: i === 0 ? 'backup-card' : `backup-card-${i}`, front: 'Backup', back: 'Copy' }));
  await assert.rejects(
    () => ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book', { cards: manyCards, books: [{ id: 'backup-book' }] })),
    /could not restore previous study history|save failed/
  );
  assert.equal(store.has('__sf_heavy'), true, 'A failed quarantine marker write must not delete __sf_heavy');
  assert.equal((store.get('__sf_cards_s0') || []).some(card => card.id === 'live-card-900'), true);
  const reboot = makeBrowserCtx({
    S: Object.assign(liveLibraryState(901, 81), JSON.parse(truncatedJson)),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeAtomicIdbHarness(store),
    navigator: {},
    localStorage: { getItem: () => truncatedJson, setItem() {}, removeItem() {} },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {},
    toast() {}
  });
  vm.runInContext(core.slice(start, end), reboot);
  await reboot.hydrateHeavyFromIdb();
  await reboot.persistHeavyToIdb();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reboot.S.cards.some(card => card.id === 'live-card-900'), true, 'The next boot must still reload live-card-900 from IndexedDB');
  assert.equal(reboot.S.books.some(book => book.id === 'live-book-0'), true, 'The next boot must still reload live-book-0 from IndexedDB');
  assert.equal((store.get('__sf_cards_s0') || []).some(card => card.id === 'live-card-900'), true);
  assert.equal((store.get('__sf_heavy').books || []).some(book => book.id === 'live-book-0'), true);
});

test('failed marker write after leftover backup still reloads the live 901-card library', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const liveCards = Array.from({ length: 901 }, (_, i) => ({ id: `live-card-${i}`, front: 'Live', back: 'Safe' }));
  const liveBooks = Array.from({ length: 81 }, (_, i) => ({ id: `live-book-${i}` }));
  const backupCards = Array.from({ length: 901 }, (_, i) => ({ id: `backup-card-${i}`, front: 'Backup', back: 'Copy' }));
  const backupBooks = Array.from({ length: 81 }, (_, i) => ({ id: `backup-book-${i}` }));
  const truncatedJson = JSON.stringify({ cards: liveCards.slice(0, 900), books: liveBooks.slice(-80) });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, cardCount: 901, books: liveBooks, journal: [], sessions: [], neuralHeavy: null, t: 1 }],
    ['__sf_cards_s0', liveCards],
    ['__sf_state_backup', { t: 9, json: truncatedJson }]
  ]);
  let backupPersisted = false;
  const restoreIdb = makeAtomicIdbHarness(store, {
    failWrite(key, value) {
      if (key === '__sf_heavy' && value && Array.isArray(value.books) && value.books.some(book => book && String(book.id || '').startsWith('backup-book-'))) {
        backupPersisted = true;
      }
      if (key === '__sf_restore_quarantine') return true;
      return backupPersisted && key === '__sf_heavy' && value && Array.isArray(value.books) && value.books[0] && String(value.books[0].id || '').startsWith('live-book-');
    }
  });
  let lsValue = truncatedJson;
  const ctx = makeBrowserCtx({
    S: liveLibraryState(901, 81),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: restoreIdb,
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  ctx.setTimeout = () => { throw new Error('save failed'); };
  await assert.rejects(
    () => ctx.restoreBackupObject(backupRestorePayload('backup-card-0', 'backup-book-0', { cards: backupCards, books: backupBooks })),
    /could not restore previous study history/
  );
  assert.equal(ctx.S.cards.some(card => card.id === 'live-card-900'), true);
  assert.equal(ctx.S.books.some(book => book.id === 'live-book-0'), true);
  const truncatedStore = new Map([...store.entries()].map(([key, value]) => [key, value]));
  const emptyStore = new Map([...store.entries()].map(([key, value]) => [key, value]));
  async function bootLibrary(bootStore, hadLocal, ls) {
    const boot = makeBrowserCtx({
      S: hadLocal ? Object.assign(liveLibraryState(901, 81), JSON.parse(truncatedJson)) : liveLibraryState(0, 0),
      K: 'studyforge-v1',
      _sfHadLocalState: hadLocal,
      indexedDB: makeAtomicIdbHarness(bootStore),
      navigator: {},
      localStorage: { getItem: () => ls, setItem() {}, removeItem() {} },
      document: { addEventListener() {}, hidden: false },
      addEventListener() {},
      logicalDay: () => '2026-12-24',
      normState() {},
      checkAch() {},
      save() {},
      renderBg() {},
      toast() {}
    });
    vm.runInContext(core.slice(start, end), boot);
    await boot.hydrateHeavyFromIdb();
    await boot.persistHeavyToIdb();
    await new Promise(resolve => setImmediate(resolve));
    return boot;
  }
  const truncatedBoot = await bootLibrary(truncatedStore, true, truncatedJson);
  assert.equal(truncatedBoot.S.cards.length, 901, 'A truncated boot after a failed marker write must reload 901 live cards');
  assert.equal(truncatedBoot.S.books.length, 81, 'A truncated boot after a failed marker write must reload 81 live books');
  assert.equal(truncatedBoot.S.cards.some(card => card.id === 'live-card-900'), true);
  assert.equal(truncatedBoot.S.books.some(book => book.id === 'live-book-0'), true);
  assert.equal(truncatedBoot.S.cards.some(card => String(card.id || '').startsWith('backup-card-')), false);
  assert.equal(truncatedBoot.S.books.some(book => String(book.id || '').startsWith('backup-book-')), false);
  assert.equal((truncatedStore.get('__sf_cards_s0') || []).some(card => card.id === 'live-card-900'), true);
  assert.equal((truncatedStore.get('__sf_heavy').books || []).some(book => book.id === 'live-book-0'), true);
  const emptyBoot = await bootLibrary(emptyStore, false, null);
  assert.equal(emptyBoot.S.cards.length, 901, 'An empty boot after a failed marker write must reload 901 live cards');
  assert.equal(emptyBoot.S.books.length, 81, 'An empty boot after a failed marker write must reload 81 live books');
  assert.equal(emptyBoot.S.cards.some(card => card.id === 'live-card-900'), true);
  assert.equal(emptyBoot.S.books.some(book => book.id === 'live-book-0'), true);
  assert.equal(emptyBoot.S.cards.some(card => String(card.id || '').startsWith('backup-card-')), false);
  assert.equal(emptyBoot.S.books.some(book => String(book.id || '').startsWith('backup-book-')), false);
  assert.equal((emptyStore.get('__sf_cards_s0') || []).some(card => card.id === 'live-card-900'), true);
  assert.equal((emptyStore.get('__sf_heavy').books || []).some(book => book.id === 'live-book-0'), true);
});

test('failed quarantine read does not merge leftover backup history', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const priorJson = JSON.stringify({ cards: [{ id: 'live-card-0' }], books: [{ id: 'live-book-0' }] });
  const store = new Map([
    ['__sf_restore_quarantine', { t: 1, heavy: { cardShards: 1, books: [{ id: 'live-book-0' }] }, shards: [[{ id: 'live-card-0' }]] }],
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'backup-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'backup-card', front: 'Backup', back: 'Copy' }]],
    ['__sf_state_backup', { t: 9, json: priorJson }]
  ]);
  const ctx = makeBrowserCtx({
    S: liveRestoreState('live-card-0', 'live-book-0'),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeAtomicIdbHarness(store, { failKeys: new Set(['__sf_restore_quarantine']) }),
    navigator: {},
    localStorage: { getItem: () => priorJson, setItem() {}, removeItem() {} },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    save() {},
    renderBg() {},
    toast() {}
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), true);
  assert.equal(ctx.S.cards.some(card => card.id === 'backup-card'), false, 'A failed quarantine read must not merge leftover backup cards');
  assert.equal(ctx.S.books.some(book => book.id === 'backup-book'), false, 'A failed quarantine read must not merge leftover backup books');
  assert.equal(ctx.S.cards[0].id, 'live-card-0');
  assert.equal(ctx.S.books[0].id, 'live-book-0');
});

test('persist after failed rollback does not quarantine live history over timestamp drift', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const priorJson = JSON.stringify({ cards: [{ id: 'live-card' }], books: [{ id: 'live-book' }] });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'live-book' }], journal: [], sessions: [], neuralHeavy: null, t: 1 }],
    ['__sf_cards_s0', [{ id: 'live-card', front: 'Live', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: priorJson }]
  ]);
  let backupPersisted = false;
  let heavyReadFailsLeft = 0;
  const indexedDB = {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const pending = [];
            let scheduled = false;
            const tx = {
              error: null,
              oncomplete: null,
              onerror: null,
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    queueMicrotask(() => {
                      if (key === '__sf_heavy' && heavyReadFailsLeft > 0) {
                        heavyReadFailsLeft -= 1;
                        q.error = new Error('read failed');
                        if (q.onerror) q.onerror();
                        return;
                      }
                      q.result = store.get(key);
                      if (q.onsuccess) q.onsuccess();
                    });
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    pending.push({ type: 'put', key, value, q });
                    if (!scheduled) {
                      scheduled = true;
                      queueMicrotask(() => commit());
                    }
                    return q;
                  },
                  delete(key) {
                    const q = {};
                    pending.push({ type: 'delete', key, q });
                    if (!scheduled) {
                      scheduled = true;
                      queueMicrotask(() => commit());
                    }
                    return q;
                  }
                };
              }
            };
            function commit() {
              pending.forEach(op => {
                if (op.type === 'put') store.set(op.key, op.value);
                else store.delete(op.key);
                if (op.key === '__sf_heavy' && op.type === 'put' && op.value && Array.isArray(op.value.books) && op.value.books[0] && op.value.books[0].id === 'backup-book') {
                  backupPersisted = true;
                  heavyReadFailsLeft = 8;
                }
                if (op.q.onsuccess) op.q.onsuccess();
              });
              if (tx.oncomplete) tx.oncomplete();
            }
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  let lsValue = priorJson;
  const state = liveRestoreState('live-card', 'live-book');
  const ctx = makeBrowserCtx({
    S: state,
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB,
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  ctx.S.t = 999;
  ctx.setTimeout = () => { throw new Error('save failed'); };
  await assert.rejects(() => ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book')), /save failed/);
  assert.equal(store.has('__sf_heavy'), true, 'A live persist after rollback must not be deleted because S.t drifted');
  assert.equal(store.get('__sf_heavy').books[0].id, 'live-book');
  assert.equal(store.get('__sf_cards_s0')[0].id, 'live-card');
  assert.equal(store.has('__sf_restore_quarantine'), false, 'Timestamp drift must not quarantine history that persist already restored');
});

test('unreadable pre-restore snapshot does not overwrite IndexedDB', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'durable-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'durable-card', front: 'Kept', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: JSON.stringify({ cards: [{ id: 'durable-card' }] }) }]
  ]);
  const failKeys = new Set(['__sf_heavy']);
  const ctx = makeBrowserCtx({
    S: {
      cards: [{ id: 'partial-card', front: 'Partial', back: 'Memory' }],
      books: [],
      lib: [],
      docs: [],
      sessions: [],
      mind: { journal: [] },
      problems: { hist: [], qaDb: [] },
      hub: { pass: {}, defs: {} },
      brain: {},
      t: 1
    },
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeIdbHarness(store, failKeys),
    navigator: {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), true);
  ctx.setTimeout = () => { throw new Error('save failed after persist'); };
  await assert.rejects(() => ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book')));
  assert.equal(store.get('__sf_cards_s0')[0].id, 'durable-card', 'An unreadable pre-restore snapshot must not overwrite durable cards');
  assert.equal(store.get('__sf_heavy').books[0].id, 'durable-book', 'An unreadable pre-restore snapshot must not overwrite durable books');
  assert.equal(vm.runInContext('_idbHydrateFailed', ctx), true, 'A restore that could not snapshot IndexedDB must leave the failed hydrate flag set');
});

test('failed media read is not treated as a missing key during restore rollback', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const start = core.indexOf('let _idbConn=null;');
  const end = core.indexOf('// ==================== AI CONFIG');
  const priorJson = JSON.stringify({ cards: [{ id: 'live-card' }], books: [{ id: 'live-book' }] });
  const liveInk = { strokes: [{ x: 1, y: 2 }] };
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'live-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'live-card', front: 'Live', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: priorJson }],
    ['doc-live', ['Live page']],
    ['ink_doc-live', liveInk]
  ]);
  const failOnce = new Set(['ink_doc-live']);
  const indexedDB = {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          createObjectStore() {},
          close() {},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  get(key) {
                    const q = {};
                    queueMicrotask(() => {
                      if (failOnce.has(key)) {
                        failOnce.delete(key);
                        q.error = new Error('read failed');
                        if (q.onerror) q.onerror();
                        return;
                      }
                      q.result = store.get(key);
                      if (q.onsuccess) q.onsuccess();
                    });
                    return q;
                  },
                  put(value, key) {
                    const q = {};
                    queueMicrotask(() => {
                      store.set(key, value);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    });
                    return q;
                  },
                  delete(key) {
                    const q = {};
                    queueMicrotask(() => {
                      store.delete(key);
                      if (q.onsuccess) q.onsuccess();
                      if (tx.oncomplete) tx.oncomplete();
                    });
                    return q;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  let lsValue = priorJson;
  const ctx = makeBrowserCtx({
    S: liveRestoreState('live-card', 'live-book'),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB,
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(start, end), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  ctx.setTimeout = () => { throw new Error('save failed'); };
  await assert.rejects(() => ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book', {
    _backupBundle: { v: 1, docPages: {}, docInk: { 'doc-live': { strokes: [{ x: 9 }] } }, docImgs: {}, ioImgs: {}, photos: {} }
  })));
  assert.equal(ctx.S.cards[0].id, 'live-card');
  assert.equal(store.get('__sf_cards_s0')[0].id, 'live-card');
  assert.deepEqual(store.get('doc-live'), ['Live page']);
  assert.deepEqual(store.get('ink_doc-live'), liveInk, 'A failed media read must not let rollback delete ink that was never snapshotted');
});

test('sync does not upload a snapshot sealed before restore finished', async () => {
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  const syncSrc = fs.readFileSync(path.join(root, 'js/08b-sync-boot.js'), 'utf8');
  const coreStart = core.indexOf('let _idbConn=null;');
  const coreEnd = core.indexOf('// ==================== AI CONFIG');
  const syncStart = syncSrc.indexOf('async function sync(manual)');
  const syncEnd = syncSrc.indexOf('// ---- Desktop Electron Auto-Backup Bridge');
  const priorJson = JSON.stringify({ cards: [{ id: 'live-card' }], books: [{ id: 'live-book' }] });
  const store = new Map([
    ['__sf_heavy', { cardShards: 1, books: [{ id: 'live-book' }], journal: [], sessions: [], neuralHeavy: null }],
    ['__sf_cards_s0', [{ id: 'live-card', front: 'Live', back: 'Safe' }]],
    ['__sf_state_backup', { t: 9, json: priorJson }]
  ]);
  let lsValue = priorJson;
  const uploads = [];
  let sealedSnap = '';
  let releaseEncrypt;
  const encryptGate = new Promise(resolve => { releaseEncrypt = resolve; });
  let encryptStarted = 0;
  const ctx = makeBrowserCtx({
    S: liveRestoreState('live-card', 'live-book'),
    K: 'studyforge-v1',
    _sfHadLocalState: true,
    indexedDB: makeIdbHarness(store, new Set()),
    navigator: {},
    localStorage: {
      getItem: () => lsValue,
      setItem(key, value) { if (key === 'studyforge-v1') lsValue = value; },
      removeItem() { lsValue = null; }
    },
    document: { addEventListener() {}, hidden: false },
    addEventListener() {},
    logicalDay: () => '2026-12-24',
    normState() {},
    checkAch() {},
    renderBg() {},
    setTimeout,
    clearTimeout,
    busy: 0,
    sm: '',
    gpw: () => 'pass',
    render() {},
    SFCloud: { canSync: async () => true },
    rl: async (payload) => {
      if (payload) {
        uploads.push(String(payload));
        return { data: '' };
      }
      return { data: '' };
    },
    decryptBackup: async (raw) => raw,
    encryptBackup: async (raw) => {
      sealedSnap = String(raw);
      encryptStarted += 1;
      await encryptGate;
      return raw;
    },
    merge: (local, remote) => Object.assign({}, local, remote),
    buildCompactLsPayload: () => JSON.stringify({ cards: ctx.S.cards, books: ctx.S.books }),
    SFNeuralNet: { exportHeavyState: () => ({ replayBuffer: [], validationSet: [] }), mergeHeavyState() {} },
    buildDriveSyncPayload: async () => [],
    buildDriveShardPayload: async () => [],
    SFBrain: { buildDigest: () => '', applyBrief() {} },
    SFWorkload: { profile: () => ({ saveDebounceMs: 10 }) }
  });
  vm.runInContext(core.slice(coreStart, coreEnd), ctx);
  await ctx.hydrateHeavyFromIdb();
  await new Promise(resolve => setImmediate(resolve));
  vm.runInContext(syncSrc.slice(syncStart, syncEnd), ctx);
  const syncing = ctx.sync(true);
  const started = Date.now();
  while (encryptStarted < 1 && Date.now() - started < 300) {
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  assert.equal(encryptStarted, 1, 'Sync should seal the live snapshot before restore starts');
  assert.match(sealedSnap, /live-card/);
  assert.doesNotMatch(sealedSnap, /backup-card/);
  await ctx.restoreBackupObject(backupRestorePayload('backup-card', 'backup-book'));
  assert.equal(ctx.S.cards[0].id, 'backup-card');
  assert.equal(vm.runInContext('_restorePending', ctx), false);
  releaseEncrypt();
  await syncing;
  assert.equal(uploads.some(payload => payload.includes('live-card') && !payload.includes('backup-card')), false, 'Sync must not upload the pre-restore sealed snapshot after restore finishes');
  assert.equal(ctx.S.cards[0].id, 'backup-card', 'A paused sync must leave the restored local state in memory');
});

function loadNotifyCtx(extra = {}) {
  const host = {
    id: 'sfNotifyHost',
    className: '',
    hidden: true,
    innerHTML: '',
    isConnected: true,
    setAttribute() {},
    querySelector() {
      return {
        classList: { add() {}, remove() {} },
        addEventListener() {},
        style: {}
      };
    }
  };
  const document = extra.document || {
    hidden: false,
    body: { appendChild() {} },
    getElementById: id => (id === 'sfNotifyHost' ? host : null),
    createElement: () => host,
    addEventListener() {}
  };
  const state = extra.S || { notify: { firstAt: Date.now(), inApp: true, weights: {}, log: [] }, cards: [], plan: { events: [] }, lib: [], finance: {} };
  const ctx = makeBrowserCtx({
    S: state,
    save: () => {},
    render: () => {},
    toast: extra.toast || (() => {}),
    ACTIONS: extra.ACTIONS || {},
    $: () => null,
    esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    logicalDay: extra.logicalDay || (() => '2026-12-23'),
    document,
    navigator: extra.navigator || {},
    Notification: extra.Notification,
    location: extra.location || { search: '', hash: '', pathname: '/index.html' },
    history: extra.history || { state: {}, replaceState() {} },
    locked: extra.locked === true,
    matchCardsForEvent: extra.matchCardsForEvent,
    decodeURIComponent,
    encodeURIComponent,
    requestAnimationFrame: fn => fn(),
    setTimeout: extra.setTimeout || (() => 1),
    clearTimeout: () => {},
    cd: extra.cd === undefined ? { id: 'leftover', title: 'Wrong doc' } : extra.cd,
    setRoute: extra.setRoute || (() => {}),
    tget: async () => [],
    SFLink: extra.SFLink,
    SFBrain: extra.SFBrain,
    SFJobs: extra.SFJobs,
    sec: extra.sec,
    sub: extra.sub,
    render: extra.render || (() => {})
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/25-notify.js'), 'utf8'), ctx);
  return { ctx, state, host };
}

test('notifications follow the decision matrix and skip noisy daily items', () => {
  const { ctx } = loadNotifyCtx({
    SFBrain: {
      topAction: () => ({
        id: 'auto-exam-today',
        title: 'Anatomy review (Today)',
        detail: 'A little prep now makes the day lighter.',
        action: { type: 'route', g: 'plan', s: 'agenda' }
      })
    }
  });
  const item = ctx.SFNotify.matrixPick();
  assert.equal(item.kind, 'event');
  assert.equal(item.title, 'Anatomy review (Today)');
  assert.equal(item.route[0], 'plan');
  assert.equal(item.route[1], 'agenda');

  const quiet = loadNotifyCtx({
    SFBrain: { topAction: () => ({ id: 'auto-daily', title: 'Today’s Read & Literature', action: { type: 'route', g: 'journal', s: 'daily' } }) }
  });
  assert.equal(quiet.ctx.SFNotify.matrixPick(), null);
});

test('matrix book and remember inquiries stay encouraging', () => {
  const book = loadNotifyCtx({
    SFBrain: {
      topAction: () => ({
        id: 'auto-book-b1',
        title: 'Continue “Braunwald”',
        detail: '40% · p.80/200',
        action: { type: 'route', g: 'read', s: 'books' }
      })
    }
  });
  const bookItem = book.ctx.SFNotify.matrixPick();
  assert.equal(bookItem.kind, 'book');
  assert.match(bookItem.title, /You could read a little of/);
  assert.match(bookItem.body, /short stretch/);

  const echo = loadNotifyCtx({
    S: {
      notify: { firstAt: Date.now(), inApp: true, weights: {}, log: [] },
      cards: [],
      plan: { events: [] },
      lib: [],
      finance: {},
      mind: { echoes: [{ id: 'e1', title: 'Clinical win', txt: 'I stayed with the hard protocol until it clicked.', seen: false }] }
    },
    SFBrain: {
      topAction: () => ({ id: 'auto-echo', title: '1 Memory Echo surfaced', detail: 'Clinical win', action: { type: 'route', g: 'journal', s: 'recaps' } }),
      pickPertinentEcho: () => ({ id: 'e1', txt: 'I stayed with the hard protocol until it clicked.' })
    }
  });
  const echoItem = echo.ctx.SFNotify.matrixPick();
  assert.equal(echoItem.kind, 'echo');
  assert.equal(echoItem.title, 'Remember when…');
  assert.match(echoItem.body, /hard protocol/);
});

test('in-app banners show without notification permission', () => {
  const { ctx, host, state } = loadNotifyCtx({
    S: {
      notify: { firstAt: Date.now() - 20 * 864e5, inApp: true, weights: {}, log: [], lastAt: 0 },
      cards: [{ id: 'c1', due: 0 }],
      plan: { events: [] },
      lib: [],
      finance: {}
    },
    SFBrain: {
      topAction: () => ({
        id: 'auto-due',
        title: 'Clear 1 due flashcard',
        detail: 'Protect your daily retention rhythm',
        action: { type: 'route', g: 'study', s: 'review' }
      })
    }
  });
  ctx.SFNotify.maybeSend();
  assert.equal(state.notify.pending.kind, 'review');
  assert.equal(host.hidden, false);
  assert.match(host.innerHTML, /sf-ios-notify/);
  assert.match(host.innerHTML, /One card is ready when you are/);
  ctx.SFNotify.maybeSend();
  assert.equal(state.notify.lastDay, '2026-12-23');
});

test('notification resume opens the named document and ignores a leftover reader doc', async () => {
  const opened = [];
  const routes = [];
  const leftover = { id: 'leftover', title: 'Wrong doc' };
  const { ctx } = loadNotifyCtx({
    cd: leftover,
    S: {
      notify: { firstAt: Date.now(), inApp: true, weights: {}, log: [], pending: {
        kind: 'matrix', title: 'Resume “Cardiac notes”', body: 'Page 2/8',
        route: ['read', 'reader'], docId: 'doc-right'
      } },
      cards: [],
      plan: { events: [] },
      lib: [
        { id: 'leftover', title: 'Wrong doc' },
        { id: 'doc-right', title: 'Cardiac notes' }
      ],
      finance: {}
    },
    SFLink: { openDocInReader: async id => { opened.push(id); return true; } },
    setRoute: (g, s) => routes.push([g, s])
  });
  await ctx.SFNotify.openPending(ctx.S.notify.pending);
  assert.equal(opened.join(','), 'doc-right');
  assert.equal(routes.length, 0);
});

test('notification resume with a read route and missing docId does not keep the leftover document', async () => {
  const opened = [];
  const routes = [];
  const { ctx } = loadNotifyCtx({
    cd: { id: 'leftover', title: 'Wrong doc' },
    S: {
      notify: { firstAt: Date.now(), inApp: true, weights: {}, log: [] },
      cards: [],
      plan: { events: [] },
      lib: [{ id: 'leftover', title: 'Wrong doc' }],
      finance: {}
    },
    SFLink: { openDocInReader: async id => { opened.push(id); return true; } },
    setRoute: (g, s) => routes.push([g, s])
  });
  await ctx.SFNotify.openPending({ kind: 'matrix', title: 'Resume reading', route: ['read', 'reader'] });
  assert.equal(opened.length, 0);
  assert.equal(routes.length, 1);
  assert.equal(routes[0][0], 'read');
  assert.equal(routes[0][1], 'reader');
  assert.equal(ctx.cd, null);
});

test('notification settings explain blocked background alerts', () => {
  const { ctx } = loadNotifyCtx({
    Notification: { permission: 'denied', requestPermission: async () => 'denied' }
  });
  const html = ctx.SFNotify.notifySettingsHTML();
  assert.match(html, /Background alerts are blocked/);
  assert.match(html, /In-app banners on/);
  assert.doesNotMatch(html, /Allow background alerts/);
});

test('hidden launch without permission does not consume the study-day banner', () => {
  const document = {
    hidden: true,
    visibilityState: 'hidden',
    body: { appendChild() {} },
    getElementById: id => (id === 'sfNotifyHost' ? { id, hidden: true, innerHTML: '', isConnected: true, setAttribute() {}, querySelector() { return null; } } : null),
    createElement: () => ({ id: 'sfNotifyHost' }),
    addEventListener() {}
  };
  const { ctx, state } = loadNotifyCtx({
    document,
    S: {
      notify: { firstAt: Date.now() - 20 * 864e5, inApp: true, weights: {}, log: [], lastAt: 0 },
      cards: [{ id: 'c1', due: 0 }],
      plan: { events: [] },
      lib: [],
      finance: {}
    },
    SFBrain: {
      topAction: () => ({
        id: 'auto-due',
        title: 'Clear 1 due flashcard',
        detail: 'Protect your daily retention rhythm',
        action: { type: 'route', g: 'study', s: 'review' }
      })
    }
  });
  ctx.SFNotify.maybeSend();
  assert.equal(state.notify.lastAt || 0, 0);
  assert.equal(state.notify.lastDay, undefined);
});

test('turning in-app banners off does not consume the study day while the app is open', () => {
  const { ctx, state, host } = loadNotifyCtx({
    Notification: { permission: 'granted' },
    S: {
      notify: { firstAt: Date.now() - 20 * 864e5, inApp: false, weights: {}, log: [], lastAt: 0 },
      cards: [{ id: 'c1', due: 0 }],
      plan: { events: [] },
      lib: [],
      finance: {}
    },
    SFBrain: {
      topAction: () => ({
        id: 'auto-due',
        title: 'Clear 1 due flashcard',
        action: { type: 'route', g: 'study', s: 'review' }
      })
    }
  });
  ctx.SFNotify.maybeSend();
  assert.equal(state.notify.lastAt || 0, 0);
  assert.equal(host.hidden, true);
});

test('locked PIN screen does not show a banner or consume the study day', () => {
  const { ctx, state, host } = loadNotifyCtx({
    locked: true,
    S: {
      notify: { firstAt: Date.now() - 20 * 864e5, inApp: true, weights: {}, log: [], lastAt: 0 },
      cards: [{ id: 'c1', due: 0 }],
      plan: { events: [] },
      lib: [],
      finance: {},
      sec: { pinHash: 'x' }
    },
    SFBrain: {
      topAction: () => ({
        id: 'auto-due',
        title: 'Clear 1 due flashcard',
        action: { type: 'route', g: 'study', s: 'review' }
      })
    }
  });
  ctx.SFNotify.maybeSend();
  assert.equal(state.notify.lastAt || 0, 0);
  assert.equal(host.hidden, true);
});

test('daily read modal keeps the banner waiting instead of dropping it', () => {
  const host = {
    id: 'sfNotifyHost',
    hidden: true,
    innerHTML: '',
    isConnected: true,
    setAttribute() {},
    querySelector() {
      return { classList: { add() {}, remove() {} }, addEventListener() {}, style: {} };
    }
  };
  let waits = 0;
  const document = {
    hidden: false,
    body: { appendChild() {} },
    getElementById: id => (id === 'sfNotifyHost' ? host : id === 'pGo' ? { id: 'pGo' } : null),
    createElement: () => host,
    addEventListener() {}
  };
  const { ctx, state } = loadNotifyCtx({
    document,
    setTimeout: () => { waits += 1; return waits; },
    S: {
      notify: { firstAt: Date.now() - 20 * 864e5, inApp: true, weights: {}, log: [], lastAt: 0 },
      cards: [{ id: 'c1', due: 0 }],
      plan: { events: [] },
      lib: [],
      finance: {}
    },
    SFBrain: {
      topAction: () => ({
        id: 'auto-due',
        title: 'Clear 1 due flashcard',
        action: { type: 'route', g: 'study', s: 'review' }
      })
    }
  });
  const waitsAfterBoot = waits;
  ctx.SFNotify.maybeSend();
  ctx.SFNotify.maybeSend();
  assert.equal(waits, waitsAfterBoot + 1);
  assert.equal(state.notify.lastAt || 0, 0);
});

test('cold notification click opens the clicked payload, not an older pending item', async () => {
  const opened = [];
  const clicked = {
    kind: 'resume',
    title: 'Pick up “Cardiac notes” where you left off?',
    route: ['read', 'reader'],
    docId: 'doc-right',
    at: 2
  };
  const { ctx, state } = loadNotifyCtx({
    location: {
      search: '?sfNotify=1&n=' + encodeURIComponent(JSON.stringify(clicked)),
      hash: '#read/reader',
      pathname: '/index.html'
    },
    S: {
      notify: {
        firstAt: Date.now(),
        inApp: true,
        weights: {},
        log: [],
        pending: { kind: 'book', title: 'You could read a little of “Braunwald”', route: ['read', 'books'], at: 1 }
      },
      cards: [],
      plan: { events: [] },
      lib: [
        { id: 'leftover', title: 'Wrong doc' },
        { id: 'doc-right', title: 'Cardiac notes' }
      ],
      finance: {}
    },
    SFLink: { openDocInReader: async id => { opened.push(id); return true; } }
  });
  ctx.SFNotify.bootNotify();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(opened.join(','), 'doc-right');
  assert.equal(state.notify.pending.docId, 'doc-right');
});

test('notification settings re-render after the notify module loads', () => {
  let renders = 0;
  loadNotifyCtx({
    sec: 'settings',
    render: () => { renders += 1; }
  });
  assert.ok(renders >= 1);
});

test('exam prep banners still show while study review is open', () => {
  const { ctx, state, host } = loadNotifyCtx({
    sec: 'study',
    sub: 'review',
    matchCardsForEvent: () => [{ id: 'c1', course: 'Anatomy' }],
    S: {
      notify: { firstAt: Date.now() - 20 * 864e5, inApp: true, weights: {}, log: [], lastAt: 0 },
      cards: [{ id: 'c1', course: 'Anatomy', due: 0 }],
      plan: { events: [{ id: 'ex1', title: 'Anatomy exam' }] },
      lib: [],
      finance: {}
    },
    SFBrain: {
      topAction: () => ({
        id: 'auto-exam-ex1',
        title: 'Anatomy exam (Today)',
        action: { type: 'examPrep', id: 'ex1' }
      })
    }
  });
  ctx.SFNotify.maybeSend();
  assert.equal(state.notify.pending.kind, 'event');
  assert.equal(host.hidden, false);
});

test('locked notification click survives a reload before unlock', async () => {
  const clicked = {
    kind: 'resume',
    title: 'Pick up “Cardiac notes” where you left off?',
    route: ['read', 'reader'],
    docId: 'doc-right',
    at: 2
  };
  const first = loadNotifyCtx({
    locked: true,
    location: {
      search: '?sfNotify=1&n=' + encodeURIComponent(JSON.stringify(clicked)),
      hash: '#read/reader',
      pathname: '/index.html'
    },
    S: {
      notify: { firstAt: Date.now(), inApp: true, weights: {}, log: [] },
      cards: [],
      plan: { events: [] },
      lib: [{ id: 'doc-right', title: 'Cardiac notes' }],
      finance: {}
    }
  });
  first.ctx.SFNotify.bootNotify();
  assert.equal(first.state.notify.openAfterUnlock, true);
  assert.equal(first.state.notify.pending.docId, 'doc-right');

  const opened = [];
  const second = loadNotifyCtx({
    S: first.state,
    SFLink: { openDocInReader: async id => { opened.push(id); return true; } }
  });
  second.ctx.SFNotify.bootNotify();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(opened.join(','), 'doc-right');
  assert.equal(second.state.notify.openAfterUnlock, false);
});

test('turning in-app banners back on sends the daily banner', () => {
  const actions = {};
  const { ctx, state, host } = loadNotifyCtx({
    ACTIONS: actions,
    S: {
      notify: { firstAt: Date.now() - 20 * 864e5, inApp: false, weights: {}, log: [], lastAt: 0 },
      cards: [{ id: 'c1', due: 0 }],
      plan: { events: [] },
      lib: [],
      finance: {}
    },
    SFBrain: {
      topAction: () => ({
        id: 'auto-due',
        title: 'Clear 1 due flashcard',
        action: { type: 'route', g: 'study', s: 'review' }
      })
    }
  });
  ctx.SFNotify.maybeSend();
  assert.equal(state.notify.lastAt || 0, 0);
  actions.notifyinapp();
  assert.equal(state.notify.inApp, true);
  assert.equal(host.hidden, false);
  assert.ok(state.notify.lastAt);
});

test('an open overlay does not consume the study-day banner', () => {
  const host = {
    id: 'sfNotifyHost',
    hidden: true,
    innerHTML: '',
    isConnected: true,
    setAttribute() {},
    querySelector() {
      return { classList: { add() {}, remove() {} }, addEventListener() {}, style: {} };
    }
  };
  const document = {
    hidden: false,
    body: { appendChild() {} },
    getElementById: id => (id === 'sfNotifyHost' ? host : null),
    querySelector: sel => (String(sel).includes('overlay') ? { className: 'overlay' } : null),
    createElement: () => host,
    addEventListener() {}
  };
  const { ctx, state } = loadNotifyCtx({
    document,
    S: {
      notify: { firstAt: Date.now() - 20 * 864e5, inApp: true, weights: {}, log: [], lastAt: 0 },
      cards: [{ id: 'c1', due: 0 }],
      plan: { events: [] },
      lib: [],
      finance: {}
    },
    SFBrain: {
      topAction: () => ({
        id: 'auto-due',
        title: 'Clear 1 due flashcard',
        action: { type: 'route', g: 'study', s: 'review' }
      })
    }
  });
  ctx.SFNotify.maybeSend();
  assert.equal(state.notify.lastAt || 0, 0);
  assert.equal(host.hidden, true);
});

test('exam prep banners use the review destination instead of the agenda', () => {
  const { ctx } = loadNotifyCtx({
    matchCardsForEvent: () => [{ id: 'c1', course: 'Anatomy' }],
    S: {
      notify: { firstAt: Date.now(), inApp: true, weights: {}, log: [] },
      cards: [{ id: 'c1', course: 'Anatomy', due: 0 }],
      plan: { events: [{ id: 'ex1', title: 'Anatomy exam' }] },
      lib: [],
      finance: {}
    },
    SFBrain: {
      topAction: () => ({
        id: 'auto-exam-ex1',
        title: 'Anatomy exam (Today)',
        detail: 'A little prep now makes the day lighter.',
        action: { type: 'examPrep', id: 'ex1' }
      })
    }
  });
  const item = ctx.SFNotify.matrixPick();
  assert.equal(item.route[0], 'study');
  assert.equal(item.route[1], 'review');
});

test('journal deductions keep pair ratings, explicit ratings, and the original premise', async () => {
  const src = fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8');
  const preferred = 'That sounds hard. What is still open?';
  const similar = 'Sounds like a heavy day. What is still open?';
  const rejected = 'You should just stay positive and make a checklist.';
  const state = { uiLang: 'en', brain: {}, plan: { goals: [] }, mind: { journal: [] } };
  const prompts = [];
  const ctx = makeBrowserCtx({
    S: state,
    save: () => {},
    document: { readyState: 'complete', addEventListener() {} },
    fetch: async () => ({ ok: false }),
    hasAI: () => true,
    askGemini: async prompt => { prompts.push(String(prompt || '')); return { text: 'yes' }; }
  });
  vm.runInContext(src, ctx);

  const pairOnly = ctx.SFJournalChat.expandDeductions([
    { user: 'Clinical was heavy.', reply: preferred, good: null, better: preferred, worse: rejected },
    { user: 'Sleep is still off.', reply: similar, good: true }
  ]);
  assert.equal(pairOnly.some(row => row.reply === similar && row.good === false), false);

  const contradicted = ctx.SFJournalChat.expandDeductions([
    { user: 'Clinical was heavy.', reply: preferred, good: true },
    { user: 'Sleep is still off.', reply: similar, good: false }
  ]);
  assert.equal(contradicted.some(row => row.reply === similar && row.good === true), false);
  assert.equal(contradicted.some(row => row.reply === preferred && row.good === false), false);

  await ctx.SFJournalChat.applyUserFeedback({ user: 'Clinical was heavy.', reply: preferred, good: true, kind: 'good' });
  await ctx.SFJournalChat.applyUserFeedback({ user: 'Sleep is still off.', reply: similar, kind: 'note' });
  assert.ok(prompts.some(prompt => prompt.includes(preferred) && /marked this journal companion reply as good/.test(prompt)));
  assert.equal(prompts.some(prompt => prompt.includes(similar) && /marked this journal companion reply as not good/.test(prompt) && prompt.includes(preferred)), false);

  const beforePair = (state.brain.journalMatrix && state.brain.journalMatrix.samples) || 0;
  await ctx.SFJournalChat.applyUserFeedback({ user: 'I feel stuck.', reply: preferred, better: preferred, worse: rejected, kind: 'pair' });
  const afterPair = (state.brain.journalMatrix && state.brain.journalMatrix.samples) || 0;
  assert.equal(afterPair - beforePair, 2);

  const later = 'That sounds hard. What is still with you?';
  prompts.length = 0;
  await ctx.SFJournalChat.applyUserFeedback({ user: 'The day still feels unfinished.', reply: preferred, good: false, kind: 'good' });
  await ctx.SFJournalChat.applyUserFeedback({ user: 'I am still sitting with it.', reply: later, kind: 'note' });
  assert.ok(prompts.some(prompt => prompt.includes(preferred) && prompt.includes(later) && /marked this journal companion reply as not good/.test(prompt) && /should also be not good/.test(prompt)));
});

test('clarify shows a due memory echo even when a later echo scores higher', () => {
  const src = fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8');
  const state = {
    cards: [], words: [], books: [], lib: [], sessions: [],
    plan: { courses: [], events: [], goals: [], transcripts: [] },
    problems: { tracks: {}, hist: [] },
    brain: { policy: {} },
    mind: {
      journal: [{ d: '2026-12-24', txt: 'Today was a bad day after the anatomy practical and I felt exhausted.' }],
      reminders: [],
      echoes: [
        { id: 'due', title: 'Quiet evening', txt: 'Rested after clinic.', resurfaceDate: '2026-12-20', trigger: 'growth', seen: false },
        { id: 'later', title: 'Anatomy practical', txt: 'Bad day after the anatomy practical left me exhausted.', resurfaceDate: '2026-12-31', trigger: 'support', seen: false }
      ],
      rev: {}, focus: {}
    }
  };
  const ctx = makeBrowserCtx({
    S: state,
    save: () => {},
    today: () => '2026-12-24',
    logicalDay: () => '2026-12-24',
    addDays: day => day,
    upcomingExamAlerts: () => [],
    courseStats: () => ({ curAvg: null })
  });
  vm.runInContext(src, ctx);
  const picked = ctx.SFBrain.pickPertinentEcho({ kind: 'clarify' });
  assert.equal(picked && picked.id, 'later');
  const echo = ctx.SFBrain.clarifyEcho();
  assert.equal(echo && echo.id, 'due');
  const laterCtx = makeBrowserCtx({
    S: state,
    save: () => {},
    today: () => '2026-12-24',
    logicalDay: () => '2026-12-23',
    addDays: day => day,
    upcomingExamAlerts: () => [],
    courseStats: () => ({ curAvg: null })
  });
  state.mind.echoes = [{ id: 'wall', title: 'Wall day memory', txt: 'Saved for the calendar day.', resurfaceDate: '2026-12-24', trigger: 'growth', seen: false }];
  vm.runInContext(src, laterCtx);
  assert.equal(laterCtx.SFBrain.clarifyEcho(), null);
});

test('optional IBKR poll fails closed and never calls Apps Script', async () => {
  const prevKill = process.env.HOST_KILL_FILE;
  const prevUrl = process.env.KILL_SWITCH_STATUS_URL;
  const prevLegacy = process.env.APPS_SCRIPT_STATUS_URL;
  const missing = path.join(os.tmpdir(), 'sf-no-host-kill-' + Date.now());
  process.env.HOST_KILL_FILE = missing;
  try {
    delete process.env.KILL_SWITCH_STATUS_URL;
    process.env.APPS_SCRIPT_STATUS_URL = 'https://script.google.com/macros/s/dead/exec?mode=status';
    assert.equal(await isKilledRemotely(), 'KILL_SWITCH_UNVERIFIABLE');

    process.env.KILL_SWITCH_STATUS_URL = 'https://script.google.com/macros/s/dead/exec?mode=status';
    assert.equal(await isKilledRemotely(), 'KILL_SWITCH_UNVERIFIABLE');

    process.env.KILL_SWITCH_STATUS_URL = 'http://127.0.0.1:1/sf-cloud?mode=status';
    assert.equal(await isKilledRemotely(), 'KILL_SWITCH_UNVERIFIABLE');
  } finally {
    if (prevKill == null) delete process.env.HOST_KILL_FILE; else process.env.HOST_KILL_FILE = prevKill;
    if (prevUrl == null) delete process.env.KILL_SWITCH_STATUS_URL; else process.env.KILL_SWITCH_STATUS_URL = prevUrl;
    if (prevLegacy == null) delete process.env.APPS_SCRIPT_STATUS_URL; else process.env.APPS_SCRIPT_STATUS_URL = prevLegacy;
  }
});

function gameLinkCtx(store = {}) {
  const state = { cards: [], books: [], lib: [], words: [], plan: { courses: [], events: [], goals: [] }, mind: { journal: [{ d: '2026-12-01', txt: 'PRIVATE JOURNAL' }], rev: {}, focus: {} }, problems: { tracks: {}, hist: [], daily: {} }, brain: { policy: {} }, finance: {}, sec: {} };
  const ctx = makeBrowserCtx({
    S: state,
    document: { addEventListener() {} },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    save: () => {}
  });
  ['js/21-behavior-telemetry.js', 'js/29-game-link.js', 'js/20-personal-neural-net.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx));
  return { ctx, state, store };
}

const gameFile = (play = {}) => ({
  schema: 'bm-signals/2',
  exportedAt: '2026-12-24T12:00:00.000Z',
  play: { samples: 200, success: 0.6, pace: { n: 150, p25: 4, med: 8, p75: 20 }, fatigue: { b0_10: { ok: 80, n: 100 }, b45p: { ok: 20, n: 50 } }, ...play }
});

// Just enough of GitHub for the link across devices: one repository with its branches and files.
function linkGithub(isPrivate = true) {
  const gh = { branches: { main: {} }, writes: 0 };
  const reply = (status, data) => ({ ok: status < 300, status, json: async () => data });
  gh.fetch = async (url, opts) => {
    const u = new URL(url), route = u.pathname.replace('/repos/me/link', ''), body = opts.body ? JSON.parse(opts.body) : null;
    assert.equal(u.origin, 'https://api.github.com');
    if (opts.headers.Authorization !== 'Bearer good') return reply(401, {});
    if (route === '') return reply(200, { private: isPrivate, default_branch: 'main' });
    if (route === '/git/refs') { gh.branches[body.ref.replace('refs/heads/', '')] = {}; return reply(201, {}); }
    if (route.startsWith('/git/ref/heads/')) return gh.branches[route.slice(15)] ? reply(200, { object: { sha: 'c' } }) : reply(404, {});
    const name = route.replace('/contents/', '');
    if (opts.method === 'PUT') {
      const at = gh.branches[body.branch];
      if ((at[name] && at[name].sha) !== body.sha) return reply(409, {});
      at[name] = { sha: 's' + (++gh.writes), content: body.content };
      return reply(200, {});
    }
    const file = (gh.branches[u.searchParams.get('ref')] || {})[name];
    return file ? reply(200, { sha: file.sha, size: file.content.length, content: file.content }) : reply(404, {});
  };
  gh.read = name => JSON.parse(Buffer.from(gh.branches['app-link'][name].content, 'base64').toString());
  return gh;
}

function gameCloudCtx(gh) {
  const made = gameLinkCtx();
  Object.assign(made.ctx, { fetch: gh.fetch, AbortController, TextEncoder, TextDecoder, btoa, atob, setTimeout: () => 1, clearTimeout: () => {} });
  made.ctx.localStorage.removeItem = k => { delete made.store[k]; };
  vm.runInContext(fs.readFileSync(path.join(root, 'js/36-game-cloud.js'), 'utf8'), made.ctx);
  return made;
}

test('game link across devices: data goes both ways and the access key stays on the device', async () => {
  const gh = linkGithub();
  gh.branches['app-link'] = { 'bm-signals.json': { sha: 'theirs', content: Buffer.from(JSON.stringify(gameFile())).toString('base64') } };
  const { ctx, state } = gameCloudCtx(gh);
  const res = await ctx.SFGameCloud.connect('me/link', 'good');
  assert.equal(res.ok, true, res.message);
  assert.equal(ctx.SFGameLink.status().samples, 200);
  const sent = JSON.stringify(gh.read('study-forge-signals.json'));
  assert.ok(!sent.includes('PRIVATE JOURNAL') && !sent.includes('"good"') && !JSON.stringify(state).includes('"good"'));
  const other = gameCloudCtx(gh).ctx;
  assert.equal((await other.SFGameCloud.connectCode(ctx.SFGameCloud.code())).ok, true);
});

test('game link across devices: public repositories are refused, and turning the link off stops sharing', async () => {
  const open = linkGithub(false), a = gameCloudCtx(open).ctx;
  assert.match((await a.SFGameCloud.connect('me/link', 'good')).message, /public/);
  assert.equal(open.writes, 0);
  const gh = linkGithub(), b = gameCloudCtx(gh).ctx;
  await b.SFGameCloud.connect('me/link', 'good');
  const before = gh.writes;
  b.SFGameLink.setEnabled(false);
  assert.equal(await b.SFGameCloud.sync({ force: true }), false);
  assert.equal(gh.writes, before);
});

test('game link: play data moves only its two input neurons, by a small bounded amount', () => {
  const { ctx } = gameLinkCtx();
  const plain = ctx.SFNeuralNet.encodeContext(null, 12);
  assert.equal(ctx.SFGameLink.importGame(gameFile()), true);
  const linked = ctx.SFNeuralNet.encodeContext(null, 12);
  const changed = [];
  Object.keys(plain.bySection).forEach(sec => plain.bySection[sec].forEach((v, i) => {
    const d = Math.abs(v - linked.bySection[sec][i]);
    if (d > 1e-9) { changed.push(`${sec}${i}`); assert.ok(d <= 0.12); }
  }));
  assert.deepEqual(changed.sort(), ['mind0', 'test6']);
  ctx.SFGameLink.setEnabled(false);
  assert.deepEqual([...ctx.SFNeuralNet.encodeContext(null, 12).flat], [...plain.flat]);
});

test('game link: importing and simulating never touch the real net or the study save', () => {
  const { ctx, state, store } = gameLinkCtx();
  // First use fills in empty defaults with or without the link, so take the snapshot after that
  ctx.SFNeuralNet.encodeContext(null, 12);
  ctx.SFNeuralNet.trainEpoch(1);
  const before = JSON.stringify(state);
  ctx.SFGameLink.importGame(gameFile());
  assert.equal(ctx.SFNeuralNet.trainEpoch(20).isolated, true);
  assert.ok(JSON.stringify(state) === before, 'the study save changed');
  assert.deepEqual(Object.keys(store), ['sf_game_link_v1']);
});

test('game link: junk files are refused and wild numbers are clamped', () => {
  const { ctx } = gameLinkCtx();
  [null, 'x', {}, { schema: 'bm-signals/1', play: {} }, { schema: 'bm-signals/2' }].forEach(x => assert.equal(ctx.SFGameLink.importGame(x), false));
  assert.equal(ctx.SFGameLink.importGame(gameFile({ samples: 1e99, pace: { n: 1e9, p25: -5, med: 'x', p75: Infinity }, fatigue: { b0_10: { ok: 9, n: 2 } } })), true);
  assert.ok(ctx.SFNeuralNet.encodeContext(null, 12).flat.every(Number.isFinite));
  assert.equal(ctx.SFGameLink.simulatedSec(() => 0.5, 10), null);
});

test('game link: simulated timing follows the player and falls back without data', () => {
  const { ctx } = gameLinkCtx();
  const link = ctx.SFGameLink;
  assert.equal(link.simulatedSec(() => 0.5, 10), null);
  assert.equal(link.simulatedMissScale(1), 1);
  link.importGame(gameFile());
  assert.ok(Math.abs(link.simulatedSec(() => 0.25, 10) - 5) < 1e-9);
  assert.ok(Math.abs(link.simulatedSec(() => 0.5, 10) - 10) < 1e-9);
  assert.ok(Math.abs(link.simulatedSec(() => 0.75, 10) - 25) < 1e-9);
  assert.equal(link.simulatedMissScale(0), 1);
  assert.ok(link.simulatedMissScale(1) > 1.5);
});

test('game link: the shared file has weights and rates but nothing the person wrote', () => {
  const { ctx } = gameLinkCtx();
  const out = ctx.SFGameLink.buildExport();
  assert.equal(out.schema, 'study-forge-signals/2');
  assert.deepEqual(Object.keys(out).sort(), ['exportedAt', 'generation', 'human', 'schema', 'source']);
  assert.ok(Object.values(out.generation.angleWeights).every(w => w >= 0.4 && w <= 2));
  assert.ok(!JSON.stringify(out).includes('PRIVATE'));
});

test('game link server: serves this computer only and never writes in the game folder', async () => {
  const http = await import('node:http');
  const link = await import('../desktop/sf-game-link.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-game-'));
  const prev = process.env.SF_APP_DATA;
  process.env.SF_APP_DATA = dir;
  const gameDir = path.join(dir, 'Unity Spark GM', 'exports');
  fs.mkdirSync(gameDir, { recursive: true });
  fs.writeFileSync(path.join(gameDir, 'bm-signals.json'), JSON.stringify(gameFile()));
  const srv = http.createServer((req, res) => link.handleGameLinkHttp(req, res));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const call = (method, headers, body) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: '/sf-game', headers }, res => {
      let text = '';
      res.on('data', d => { text += d; });
      res.on('end', () => resolve({ code: res.statusCode, text }));
    });
    req.on('error', reject);
    req.end(body);
  });
  try {
    const ok = { 'X-SF-Game': '1' };
    assert.equal(JSON.parse((await call('GET', ok)).text).game.schema, 'bm-signals/2');
    assert.equal((await call('GET', {})).code, 403);
    assert.equal((await call('GET', { ...ok, Host: 'evil.example' })).code, 403);
    assert.equal((await call('POST', { ...ok, Origin: 'http://evil.example' }, '{}')).code, 403);
    assert.equal((await call('POST', ok, '{"schema":"other"}')).code, 400);
    assert.equal((await call('POST', ok, JSON.stringify({ schema: 'study-forge-signals/2', human: {} }))).code, 200);
    assert.equal(JSON.parse(fs.readFileSync(link.studyForgeFile(), 'utf8')).schema, 'study-forge-signals/2');
    assert.deepEqual(fs.readdirSync(gameDir), ['bm-signals.json']);
    fs.writeFileSync(path.join(gameDir, 'bm-signals.json'), '{"half":');
    assert.equal(JSON.parse((await call('GET', ok)).text).game, null);
  } finally {
    srv.close();
    if (prev == null) delete process.env.SF_APP_DATA; else process.env.SF_APP_DATA = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeNeuralCtx(extra = {}) {
  const state = {
    cards: [], lib: [], books: [], words: [],
    problems: { hist: [], daily: {}, tracks: {} },
    mind: { journal: [], focus: {}, readScores: [], echoes: [] },
    plan: { goals: [], courses: [] },
    finance: {},
    brain: { policy: {}, cardGenMatrix: { angleWeights: {} } }
  };
  const ctx = makeBrowserCtx(Object.assign({ S: state, save: () => {}, today: () => '2026-12-24' }, extra));
  vm.runInContext(fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8'), ctx);
  return ctx;
}

// A learner with habits: study when cards are due and read otherwise in the morning,
// problems until the quota is met in the afternoon.
function habitSamples(seed, count) {
  let a = seed;
  const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  return Array.from({ length: count }, () => {
    const hour = rnd() < 0.5 ? 9 : 15;
    const x = Array.from({ length: 64 }, () => 0.3 + 0.1 * rnd());
    const due = rnd();
    const quota = rnd();
    x[0] = due;
    x[17] = quota;
    x[59] = (Math.sin((2 * Math.PI * hour) / 24) + 1) / 2;
    const section = hour === 9 ? (due > 0.5 ? 'study' : 'read') : (quota < 0.5 ? 'problems' : 'notes');
    return { x, hour, section };
  });
}

test('personal net learns habits the hourly baseline cannot see, without drifting to journal', () => {
  const nn = makeNeuralCtx().SFNeuralNet;
  habitSamples(11, 220).forEach(s => nn.trainStep(s.section, 1, s.x, { hour: s.hour }));
  const unseen = habitSamples(99, 200).map(s => ({ x: s.x, hour: s.hour, targetIdx: nn.SECTIONS.indexOf(s.section) }));
  const cmp = nn.evaluateAgainstBaselines(nn.ensureNet(), { validationSet: unseen });
  assert.ok(cmp.nnActAcc > cmp.baseActAcc + 0.15, `net ${cmp.nnActAcc} vs baseline ${cmp.baseActAcc}`);
  const journal = unseen.reduce((sum, s) => sum + nn.forward(s.x).probs[5], 0) / unseen.length;
  assert.ok(journal < 0.15, `journal share ${journal} for a learner who never journals`);
});

test('extra journal nodes do not raise the journal prediction', () => {
  const nn = makeNeuralCtx().SFNeuralNet;
  const x = habitSamples(5, 1)[0].x;
  const before = nn.forward(x).probs[5];
  for (let i = 0; i < 20; i++) nn.ensureNamedNode(`train-journal-${i}`, 'journal');
  assert.ok(nn.forward(x).probs[5] <= before + 0.02);
});

test('background worker trains with the same code as the main thread', () => {
  const nn = makeNeuralCtx().SFNeuralNet;
  habitSamples(3, 40).forEach(s => nn.trainStep(s.section, 1, s.x, { hour: s.hour, recallY: 0.8, sec: 7 }));
  const net = nn.ensureNet();
  const hv = nn.exportHeavyState();
  const gates = [1, 1, 1, 1, 1, 1];
  const local = nn.consolidateLocal(net, net, hv.anchorWeights, hv.fisherDiag, hv.moments, hv.replayBuffer, hv.validationSet, net.hyper, gates);

  let workerSrc = '';
  const wlCtx = makeBrowserCtx({
    SFNeuralNet: nn,
    navigator: { hardwareConcurrency: 8, userAgent: 'Macintosh Mac OS X' },
    performance: { now: () => 0 },
    Blob: class { constructor(parts) { workerSrc = parts.join(''); } },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    Worker: class { postMessage() {} }
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/19-workload-optimizer.js'), 'utf8'), wlCtx);
  wlCtx.SFWorkload.runHeavy('neuralConsolidate', {}, () => null);
  const replies = [];
  const self = { postMessage: m => replies.push(m) };
  vm.runInContext(workerSrc, vm.createContext({ self, performance: { now: () => 0 } }));
  self.onmessage({ data: JSON.parse(JSON.stringify({
    id: 1, kind: 'neuralConsolidate', net, anchor: hv.anchorWeights, fisher: hv.fisherDiag, moments: hv.moments,
    batch: hv.replayBuffer, valSlice: hv.validationSet, hyper: net.hyper, gmGates: gates
  })) });
  assert.equal(replies[0].error, undefined);
  assert.equal(JSON.stringify(replies[0].result.weights), JSON.stringify(local.weights));
  assert.equal(replies[0].result.promoted, local.promoted);
});

function neuralBusCtx() {
  const listeners = {};
  let now = Date.parse('2026-12-24T15:00:00Z');
  class Clock extends Date {
    constructor(...a) { super(...(a.length ? a : [now])); }
    static now() { return now; }
  }
  let handler = null;
  const ctx = makeNeuralCtx({
    Date: Clock,
    document: { hidden: false, addEventListener: (type, fn) => { listeners[type] = fn; } },
    SFBus: { on: (_, fn) => { handler = fn; } }
  });
  const nn = ctx.SFNeuralNet;
  return {
    ctx, nn, listeners,
    emit: (event, payload) => handler({ event, payload }),
    wait: sec => { now += sec * 1000; }
  };
}

test('the network learns from time spent in a section that emits no events of its own', () => {
  const { nn, emit, wait, listeners } = neuralBusCtx();
  const count = sec => (nn.ensureNet().sectionCounts || {})[sec] || 0;
  emit('route:changed', { sec: 'plan', sub: 'cal' });
  emit('route:changed', { sec: 'mind', sub: 'words' });
  const before = count('mind');
  listeners.click();
  wait(30);
  emit('route:changed', { sec: 'read', sub: 'books' });
  assert.equal(count('mind'), before + 1);
  // Too short, no input, or already taught by a real event: not counted
  const read = count('read');
  listeners.click();
  wait(5);
  emit('route:changed', { sec: 'read', sub: 'reader' });
  wait(60);
  emit('route:changed', { sec: 'journal', sub: 'write' });
  assert.equal(count('read'), read);
  const journal = count('journal');
  listeners.keydown();
  emit('journal:saved', {});
  wait(60);
  emit('route:changed', { sec: 'settings', sub: '' });
  assert.equal(count('journal'), journal + 1);
});

test('finished goals and followed-through decisions pull harder, and never count as card recall', () => {
  const { ctx, nn } = neuralBusCtx();
  ctx.S.plan.goals = [{ id: 'g1', prog: 100 }, { id: 'g2', prog: 40 }];
  const map = nn.mapEventToTarget;
  assert.ok(map('goal:updated', { id: 'g1' }).reward > map('goal:updated', { id: 'g2' }).reward);
  assert.ok(map('decision:outcome', { section: 'read', actualOutcome: 1 }).reward > map('decision:outcome', { section: 'read', actualOutcome: 0 }).reward);
  assert.equal(map('decision:outcome', { section: 'read', actualOutcome: 0 }).reward, 0.25);
  ['goal:updated', 'focus:completed'].forEach(ev => {
    const { meta } = map(ev, { id: 'g1' });
    assert.ok(meta.recallY == null && meta.ok == null && meta.acc == null);
  });
});

test('condition notes keep the condition on the front and the outcome on the back', () => {
  const ctx = makeBrowserCtx({ S: { cards: [], studyUnits: [], brain: {} }, save: () => {} });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8'), ctx);
  const cards = note => ctx.SFNoteEngine.generateFromText(note, { maxCards: 8 }).cards.filter(c => !/\{\{c\d/.test(c.front));
  const has = (note, front, back) => assert.ok(cards(note).some(c => c.front === front && c.back === back), `${note}\n${JSON.stringify(cards(note).map(c => [c.front, c.back]))}`);
  has('In the kidney, if perfusion drops, renin is released.', 'What happens when perfusion drops in the kidney?', 'renin is released');
  has('The kidney retains sodium when aldosterone rises, which raises blood pressure.', 'What happens when aldosterone rises?', 'The kidney retains sodium, which raises blood pressure');
  has('Remember that when preload rises, stroke volume rises.', 'What happens when preload rises?', 'stroke volume rises');
  has('Warfarin is stopped if the INR is above 5, and vitamin K is given.', 'What happens when the INR is above 5?', 'Warfarin is stopped, and vitamin K is given');
  has('Warfarin is stopped if the INR is above 5.', 'What happens when the INR is above 5?', 'Warfarin is stopped');
  has('When glucose rises, the pancreas releases insulin.', 'What happens when glucose rises?', 'the pancreas releases insulin');
  has('Hold metoprolol if the heart rate is below 60, and notify the provider.', 'If the heart rate is below 60: what should you do?', 'Hold metoprolol, and notify the provider');
  has('Hold the dose if the pulse is low and the patient is dizzy.', 'If the pulse is low and the patient is dizzy: what should you do?', 'Hold the dose');
});

test('card fronts agree with singular nouns ending in s and do not define a term by its consequence', () => {
  const ctx = makeBrowserCtx({ S: { cards: [], studyUnits: [], brain: {} }, save: () => {} });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8'), ctx);
  const fronts = note => ctx.SFNoteEngine.generateFromText(note, { maxCards: 8 }).cards.map(c => c.front);
  const has = (note, front) => assert.ok(fronts(note).includes(front), `${note}\n${fronts(note).join('\n')}`);
  has('The pancreas secretes insulin.', 'What does the pancreas do?');
  has('Pons: a brainstem region that relays signals.', 'What is Pons?');
  has('Leukocytes: white blood cells that fight infection.', 'What are Leukocytes?');
  has('Glycogen stores: reserves of glucose in the liver.', 'What are Glycogen stores?');
  has('The heart pumps blood: it sends oxygen to tissues.', 'What does the heart do?');
  has('Baroreceptors detect stretch leading to vagal activation.', 'What do Baroreceptors lead to?');
  has('Hypokalemia leads to muscle weakness.', 'What does Hypokalemia lead to?');
  assert.ok(!fronts('Hypokalemia leads to muscle weakness.').includes('What is Hypokalemia?'));
});

const dueAction = { id: 'auto-due', title: 'Clear 1 due flashcard', detail: 'Daily rhythm', action: { type: 'route', g: 'study', s: 'review' } };
const freshNotifyState = extra => ({
  notify: Object.assign({ firstAt: Date.now() - 20 * 864e5, inApp: true, weights: {}, log: [], lastAt: 0 }, extra),
  cards: [{ id: 'c1', due: 0 }], plan: { events: [] }, lib: [], finance: {}
});
function hiddenDocument(overlay) {
  const host = { id: 'sfNotifyHost', hidden: true, innerHTML: '', isConnected: true, setAttribute() {}, querySelector: () => null };
  return {
    hidden: true, visibilityState: 'hidden', body: { appendChild() {} }, createElement: () => host, addEventListener() {},
    getElementById: id => (id === 'sfNotifyHost' ? host : id === 'pGo' && overlay ? { id } : null)
  };
}
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

test('a background alert uses the study day only after the browser accepts it', async () => {
  const run = async showNotification => {
    const loaded = loadNotifyCtx({
      document: hiddenDocument(true),
      Notification: Object.assign(function () { throw new Error('use the service worker'); }, { permission: 'granted' }),
      navigator: { serviceWorker: { ready: Promise.resolve({ showNotification }), addEventListener() {} } },
      S: freshNotifyState(),
      SFBrain: { topAction: () => dueAction }
    });
    loaded.ctx.SFNotify.maybeSend();
    loaded.ctx.SFNotify.maybeSend();
    await settle();
    return loaded.state;
  };
  let shown = 0;
  const sent = await run(async () => { shown += 1; });
  assert.equal(shown, 1, 'an open overlay does not block the alert, and it is sent once');
  assert.equal(sent.notify.lastDay, '2026-12-23');
  const failed = await run(async () => { throw new Error('refused'); });
  assert.equal(failed.notify.lastAt, 0);
  assert.equal(failed.notify.lastDay, undefined);
});

test('a banner held back on its own screen appears after leaving that screen', () => {
  const timers = [];
  const { ctx, state, host } = loadNotifyCtx({
    sec: 'study', sub: 'review',
    setTimeout: fn => { timers.push(fn); return timers.length; },
    S: freshNotifyState(),
    SFBrain: { topAction: () => dueAction }
  });
  timers.length = 0;
  ctx.SFNotify.maybeSend();
  ctx.render();
  assert.equal(state.notify.lastAt, 0);
  assert.equal(timers.length, 0);
  ctx.sec = 'plan';
  ctx.sub = 'cal';
  ctx.render();
  assert.equal(timers.length, 1);
  timers[0]();
  assert.equal(state.notify.lastDay, '2026-12-23');
  assert.equal(host.hidden, false);
});

test('a notification click opens the destination when the window does not answer', async () => {
  const load = answers => {
    const handlers = {};
    const urls = [];
    const client = {
      focus: async () => client,
      navigate: async url => { urls.push(url); return client; },
      postMessage: (msg, ports) => { if (answers) ports[0].peer.onmessage({ data: { sfNotifyAck: true } }); }
    };
    const ctx = vm.createContext({
      URL, Set, Promise, JSON, Array, encodeURIComponent, clearTimeout() {}, setTimeout: fn => { queueMicrotask(() => queueMicrotask(fn)); return 1; },
      MessageChannel: class { constructor() { this.port1 = {}; this.port2 = { peer: this.port1 }; } },
      self: { addEventListener: (name, fn) => { handlers[name] = fn; }, clients: { matchAll: async () => [client] }, location: { origin: 'http://x' } }
    });
    vm.runInContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), ctx);
    return { handlers, urls };
  };
  const click = async ({ handlers }) => {
    let done;
    handlers.notificationclick({ notification: { close() {}, data: { route: ['study', 'review'], title: 'Cards' } }, waitUntil: p => { done = p; } });
    await done;
  };
  const loading = load(false);
  await click(loading);
  assert.equal(loading.urls.length, 1);
  assert.match(loading.urls[0], /sfNotify=1&n=.+#study\/review$/);
  const ready = load(true);
  await click(ready);
  assert.equal(ready.urls.length, 0);
});

test('ordinary journal lines get a reply for that kind of moment, and dark lines do not get a cheerful one', () => {
  const state = { uiLang: 'en', me: { companion: 'adhd' }, brain: {}, plan: { goals: [] }, mind: { journal: [] } };
  const ctx = makeBrowserCtx({ S: state, save: () => {}, document: { readyState: 'complete', addEventListener() {} }, fetch: async () => ({ ok: false }) });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8'), ctx);
  ctx.SFJournalChat.applyPretrain(JSON.parse(fs.readFileSync(path.join(root, 'data/journal-companion-pretrain.json'), 'utf8')));
  const generic = /what you just wrote is still with you|ce que tu viens d’écrire est encore là/i;
  [
    ['I finished my care plan early and felt proud of it.', /pride/],
    ['I keep mixing up beta blockers and calcium channel blockers.', /tangling/],
    ['My roommate ate my lunch and I did not say anything.', /unsaid/],
    ['I was so nervous before my first injection.', /worry/],
    ['I passed the skills check!', /went the way you hoped/],
    ['Je me suis disputée avec ma colocataire.', /désaccord/]
  ].forEach(([line, expect]) => {
    const reply = ctx.SFJournalChat.reply(line, false);
    assert.match(reply, expect, line);
    assert.ok(ctx.SFJournalChat.grade(line, reply).good, line);
  });
  [
    'I was not happy with how I spoke to my dad.',
    'I am glad it will all be over and I will be gone.',
    'I am happy but I hate myself.',
    'Je ne suis pas contente de ma note.'
  ].forEach(line => assert.match(ctx.SFJournalChat.reply(line, false), generic, line));
  assert.match(ctx.SFJournalChat.reply('I do not want to live anymore.', false), /9-8-8/);
});

function makeCardEngine(extra = {}) {
  const state = { cards: [], studyUnits: [], brain: {}, uiLang: 'en', cardRules: '' };
  const ctx = makeBrowserCtx(Object.assign({ S: state, save: () => {}, rid: () => 'id', today: () => '2026-12-24' }, extra));
  vm.runInContext(fs.readFileSync(path.join(root, 'js/27-app-catalog.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/16-notes-to-cards-engine.js'), 'utf8'), ctx);
  return { state, engine: ctx.SFNoteEngine };
}

test('card angle weights stay comparable after long use instead of all reaching the ceiling', () => {
  const { engine } = makeCardEngine();
  const angles = ['if_cond', 'if_not', 'before_if', 'after_if', 'visual_cloze', 'connection'];
  for (let i = 0; i < 1200; i++) {
    const angle = angles[i % 6];
    engine.observeReviewOutcome({ genAngle: angle }, angle === 'if_not' && i % 12 === 1 ? 0 : 1, 10);
  }
  const w = engine.ensureMatrix().angleWeights;
  const others = angles.filter(a => a !== 'if_not').map(a => w[a]);
  assert.ok(w.if_not > Math.max(...others), 'The angle that fails most should lead');
  assert.ok(Math.max(...others) < 1.5, 'Other angles must not drift to the ceiling');

  const tags = makeCardEngine().engine;
  for (let i = 0; i < 80; i++) tags.reweightFromDiagnostics(['inversion', 'numeric_miss', 'cloze_gap', 'omission']);
  const values = Object.values(tags.ensureMatrix().angleWeights);
  assert.ok(values.every(v => v >= 0.4 && v <= 2));
  assert.ok(Math.max(...values) - Math.min(...values) > 0.2);
});

test('a long rating history cannot outrank card quality', () => {
  const { engine } = makeCardEngine();
  const m = engine.ensureMatrix();
  for (let i = 0; i < 200; i++) m.trainingSet.push({ checked: true, rating: 'good', angle: 'if_cond', front: 'f' + i, back: 'b' });
  const { cards } = engine.generateFromText('Insulin lowers blood glucose.', { maxCards: 4 });
  assert.ok(cards.length);
  assert.ok(cards.every(c => c.score < 3.5));
});

test('generated cards favour sentences about recently studied topics', () => {
  const note = [
    'The femur supports body weight.', 'The cornea refracts light.', 'The spleen filters old erythrocytes.',
    'The bladder stores urine.', 'The trachea carries air.', 'Warfarin inhibits vitamin K recycling.'
  ].join(' ');
  const mentions = engine => engine.generateFromText(note, { maxCards: 4 }).cards.some(c => /warfarin/i.test(c.front + c.back));
  assert.equal(mentions(makeCardEngine().engine), false);
  const SFTopics = { score: text => /warfarin/i.test(text) ? { score: 0.9, hits: ['warfarin'] } : { score: 0, hits: [] } };
  assert.equal(mentions(makeCardEngine({ window: { SFTopics } }).engine), true);
  const broken = { score: () => { throw new Error('not ready'); } };
  assert.ok(makeCardEngine({ window: { SFTopics: broken } }).engine.generateFromText(note, { maxCards: 4 }).cards.length);
});

function makeDecisionCtx(over = {}) {
  const state = Object.assign({
    hub: {}, cards: [], books: [], lib: [], words: [], brain: { policy: {} }, sec: {}, notify: {},
    plan: { courses: [], events: [], transcripts: [], goals: [] },
    problems: { matrixPointers: [], tracks: {}, hist: [], daily: {} },
    mind: { journal: [{ d: '2026-12-24', txt: 'ok' }], reminders: [], rev: {}, focus: {}, echoes: [] }
  }, over);
  const ctx = makeBrowserCtx({
    S: state, save: () => {}, rid: () => 'r' + Math.random().toString(36).slice(2), esc: s => String(s || ''),
    today: () => '2026-12-24', logicalDay: () => '2026-12-24', setRoute: () => {},
    courseStats: () => ({ curAvg: null }), upcomingExamAlerts: () => [],
    document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }
  });
  const core = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
  vm.runInContext(core.slice(core.indexOf('const addDays='), core.indexOf('const normWord=')), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/brain-matrix.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/21-behavior-telemetry.js'), 'utf8'), ctx);
  return { ctx, state };
}

test('goal deadlines move the decision matrix', () => {
  const withGoal = date => makeDecisionCtx({ plan: { courses: [], events: [], transcripts: [], goals: [{ id: 'g1', title: 'Submit form', prog: 10, date }] } }).ctx.SFBrain.getMatrix().quads;
  const find = (quads, key) => quads[key].find(it => it.id === 'auto-goal-g1');
  const soon = find(withGoal('2026-12-25'), 'do');
  const later = find(withGoal('2027-03-01'), 'schedule');
  assert.ok(soon && later);
  assert.ok(soon.activeScore > later.activeScore);
  assert.match(soon.detail, /due in 1d/);
  assert.ok(find(withGoal('2026-09-01'), 'schedule'), 'A long-abandoned goal must not hold the Do list');
});

test('opened suggestions learn only from the outcome that answers them', () => {
  const { ctx, state } = makeDecisionCtx({ books: [{ id: 'b1', title: 'Physiology', st: 'read', page: 1, pages: 100 }] });
  const before = Object.assign({}, ctx.SFBrain.ensureMatrixCriteria().empirical);
  const run = ctx.SFBrain.startDecision('auto-book-b1');
  assert.ok(run);
  ctx.SFBus.emit('card:reviewed', { q: 0, sec: 5, course: 'Physio' });
  assert.equal(run.outcome_delta, null, 'A card review must not answer a reading suggestion');
  ctx.SFBus.emit('book:updated', {});
  assert.equal(run.outcome_delta, null, 'Deleting a book is not follow-through');
  ctx.SFBus.emit('book:updated', { title: 'Physiology' });
  assert.equal(run.outcome_delta.recallOrPass, true);
  assert.ok(ctx.SFBrain.ensureMatrixCriteria().kinds.book > 0);
  assert.deepEqual(Object.assign({}, ctx.SFBrain.ensureMatrixCriteria().empirical), before, 'Reading must not retrain recall risk');

  state.cards.push({ id: 'c1', front: 'a', back: 'b', due: 0 });
  const review = ctx.SFBrain.startDecision('auto-due');
  ctx.SFBus.emit('card:reviewed', { q: 0, sec: 5, course: 'Physio' });
  assert.equal(review.outcome_delta.recallOrPass, false);
  assert.ok(ctx.SFBrain.ensureMatrixCriteria().empirical.risk > before.risk);
});

test('skipped suggestions fade but exams never do', () => {
  const { ctx, state } = makeDecisionCtx({ books: [{ id: 'b1', title: 'Physiology', st: 'read', page: 1, pages: 100 }] });
  const score = () => ctx.SFBrain.getMatrix().quads.schedule.find(it => it.id === 'auto-book-b1').activeScore;
  const start = score();
  for (let i = 0; i < 6; i++) ctx.SFBrain.learnSuggestion('auto-book-b1', -0.5);
  assert.ok(score() < start);
  ctx.upcomingExamAlerts = () => [{ ev: { id: 'e1', title: 'Exam', date: '2026-12-26' }, matched: [], due: 0 }];
  state.plan.events = [{ id: 'e1' }];
  const exam = () => ctx.SFBrain.getMatrix().quads.do.find(it => it.id === 'auto-exam-e1').activeScore;
  const examStart = exam();
  for (let i = 0; i < 6; i++) ctx.SFBrain.learnSuggestion('auto-exam-e1', -0.5);
  assert.equal(exam(), examStart);
});

function makeLearner() {
  const state = { brain: {}, sec: {} };
  const ctx = makeBrowserCtx({ S: state });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/31-decision-learner.js'), 'utf8'), ctx);
  const start = new Date('2026-10-05T00:00:00').getTime();
  let r = 7;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const live = (plan, days) => {
    for (let d = 0; d < days; d++) {
      plan(d, rnd).forEach(([hour, kind, pass]) => {
        for (let i = 0; i < 4; i++) ctx.SFLearner.learn(kind, 1, rnd() < pass, start + d * 864e5 + hour * 36e5 + i * 6e4);
      });
    }
  };
  return { state, learner: ctx.SFLearner, live, at: (d, h) => start + d * 864e5 + h * 36e5 };
}

test('the learner predicts a real routine and stays quiet without one', () => {
  const steady = makeLearner();
  steady.live((d, rnd) => [[8, 'review', 0.9], [12, 'problems', 0.3], rnd() < 0.7 ? [17, 'jobs', 1] : [17, 'notes', 1], [21, 'journal', 1]], 40);
  const good = steady.learner.accuracy();
  assert.ok(good.right > good.habit + 25, `${good.right}% against ${good.habit}%`);
  assert.ok(good.trust >= 90);

  const random = makeLearner();
  const kinds = ['review', 'notes', 'problems', 'test', 'read', 'literature', 'journal', 'mind', 'plan', 'jobs'];
  random.live((d, rnd) => [8, 12, 16, 20].map(h => [h, kinds[Math.floor(rnd() * 10)], 0.8]), 40);
  assert.ok(random.learner.accuracy().trust <= 30, 'No pattern means little influence');
});

test('the learner raises what goes well and what needs work', () => {
  const { learner, live, at } = makeLearner();
  live((d, rnd) => [[8, 'review', 0.98], [8 + 1 + rnd(), 'problems', 0.2], [11, 'test', 0.72]], 20);
  const early = learner.reader(at(20, 8)).forItem({ section: 'study' });
  assert.ok(early.success > 0.85 && early.points > 5, 'Doing well at this hour should raise it');
  learner.learn('review', 1, true, at(20, 8));
  const later = learner.reader(at(20, 9.5)).forItem({ section: 'problems' });
  assert.ok(later.success < 0.4 && later.points > 0, 'Struggling should raise it too');
});

test('every app event reaches the learner, a stray click does not count as a choice, and lockdown pauses it', () => {
  const { ctx, state } = makeDecisionCtx();
  vm.runInContext(fs.readFileSync(path.join(root, 'js/31-decision-learner.js'), 'utf8'), ctx);
  const m = () => state.brain.choiceModel;
  ctx.SFBus.emit('card:reviewed', { q: 3 });
  ctx.SFBus.emit('problem:solved', { ok: false });
  ctx.SFBus.emit('journal:saved', {});
  assert.equal(m().choices, 3);
  assert.equal(m().act.review.ok.reduce((a, b) => a + b), 1);
  assert.equal(m().act.problems.bad.reduce((a, b) => a + b), 1);
  ctx.SFLearner.learn('read', 0.2, null);
  assert.equal(m().choices, 3);
  assert.equal(m().cur, 'journal');
  const total = m().total;
  state.sec.lockdown = true;
  ctx.SFBus.emit('card:reviewed', { q: 3 });
  assert.equal(m().total, total);
});

test('all bus events are either learned from or deliberately left out', () => {
  const src = fs.readFileSync(path.join(root, 'js/31-decision-learner.js'), 'utf8');
  const internal = ['genmatrix:updated', 'matrix:updated', 'brain:status', 'brief:updated', 'research:status', 'research:error', 'decision:outcome', 'desktop:backup-result'];
  const missing = new Set();
  fs.readdirSync(path.join(root, 'js')).forEach(f => {
    const text = fs.readFileSync(path.join(root, 'js', f), 'utf8');
    for (const [, name] of text.matchAll(/SFBus\.emit(?:Light)?\('([a-z]+:[a-z-]+)'/g)) {
      if (!internal.includes(name) && !src.includes(`'${name}'`)) missing.add(name);
    }
  });
  assert.deepEqual([...missing], []);
});

test('learned habits change which suggestion comes first, but never lower an exam', () => {
  const { ctx, state } = makeDecisionCtx({
    cards: [{ id: 'c1', front: 'a', back: 'b', due: 0 }],
    books: [{ id: 'b1', title: 'Physiology', st: 'read', page: 1, pages: 100 }]
  });
  assert.equal(ctx.SFBrain.topAction().id, 'auto-due');
  const points = { read: 14, study: -10 };
  ctx.SFLearner = ctx.window.SFLearner = { reader: () => ({ trust: 1, forItem: it => ({ points: points[it.section] || 0, why: 'habit' }) }) };
  const top = ctx.SFBrain.topAction();
  assert.equal(top.id, 'auto-book-b1');
  assert.equal(top.why, 'habit');
  assert.equal(ctx.SFBrain.topAction({ skip: it => it.id === 'auto-book-b1' }).id !== 'auto-book-b1', true);
  ctx.upcomingExamAlerts = () => [{ ev: { id: 'e1', title: 'Exam', date: '2026-12-25' }, matched: [], due: 0 }];
  state.plan.events = [{ id: 'e1' }];
  const exam = ctx.SFBrain.getMatrix().quads.do.find(it => it.id === 'auto-exam-e1');
  assert.equal(exam.learnedPts, 0);
  assert.equal(ctx.SFBrain.topAction().id, 'auto-exam-e1');
});

const DAY_MS = 864e5;
const dayAgo = n => new Date(Date.now() - n * DAY_MS).toISOString().slice(0, 10);
const reviewedCard = (front, back, course, unit, ago) => ({ id: front, front, back, course, unit, deck: course, reps: 1, int: 2, due: Date.now() + (2 - ago) * DAY_MS, lapses: 0, timeHist: [{ d: dayAgo(ago), sec: 8, q: 2 }] });
function studyState(extra = {}) {
  return Object.assign({
    briefing: { place: 'Ottawa, ON', preferences: { resume: 'Nursing student in Ottawa.' }, accounts: {}, jobs: [], results: [] },
    cards: [], books: [], lib: [], docs: [], words: [], studyUnits: [], me: { bg: '' },
    plan: { courses: [], events: [], transcripts: [] }, problems: { matrixPointers: [] }, mind: { journal: [], rev: {} }
  }, extra);
}
function loadStudyCtx(state, extra = {}) {
  const ctx = makeBrowserCtx(Object.assign({
    S: state, esc: s => String(s || ''), save: () => {}, render: () => {}, toast: () => {}, ACTIONS: {}, val: () => '', $: () => null,
    encodeURIComponent, document: { addEventListener() {} }, logicalDay: () => new Date().toISOString().slice(0, 10)
  }, extra));
  for (const f of ['js/29-study-topics.js', 'js/30-literature-picks.js', 'js/22-briefing.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
  return ctx;
}

test('study topics combine reviews, reading, imports and journal, with recent work first', () => {
  const ctx = loadStudyCtx(studyState({
    cards: [
      reviewedCard('What raises preload in heart failure?', 'Fluid retention.', 'Patho', 'Heart failure', 1),
      reviewedCard('First sign of dementia?', 'Memory loss.', 'Gero', 'Dementia', 2),
      reviewedCard('Where is glycogen stored?', 'Liver and muscle.', 'Biochem', 'Glycogen', 60)
    ],
    lib: [{ id: 'a', title: 'Heart failure chapter', n: 10, pos: 4, ts: Date.now() - DAY_MS, openedAt: Date.now(), topics: ['ejection fraction'] }],
    mind: { rev: {}, journal: [{ d: dayAgo(1), txt: 'Cared for someone with dementia today. Argued with Julien about rent.' }] }
  }));
  const terms = ctx.SFTopics.terms({ limit: 60 });
  const by = Object.fromEntries(terms.map(t => [t.term, t]));
  assert.equal(terms[0].term, 'heart failure');
  assert.equal(terms[0].weight, 1);
  assert.ok(by['heart failure'].sources.review > 0 && by['heart failure'].sources.read > 0 && by['heart failure'].sources.import > 0);
  assert.ok(by.dementia.sources.journal > 0 && by.dementia.sources.review > 0);
  assert.ok(by['ejection fraction']);
  assert.ok(!by.glycogen || by.glycogen.weight < by.dementia.weight);
  assert.ok(!by.julien && !by.rent, 'private journal words must not become topics');
  assert.ok(ctx.SFTopics.score('Dementia care in heart failure').score > 0.5);
  assert.equal(ctx.SFTopics.score('delivery driver').score, 0);
});

test('journal entries about crisis or abuse never feed study topics', () => {
  const ctx = loadStudyCtx(studyState({ mind: { rev: {}, journal: [{ d: dayAgo(0), txt: 'I feel burned out and I want to die.' }, { d: dayAgo(0), txt: 'He was abusive and I slept badly.' }] } }));
  assert.equal(ctx.SFTopics.terms({ limit: 10 }).length, 0);
});

test('job matches follow the study topics through the posting duties', () => {
  const state = studyState({ cards: [reviewedCard('First sign of dementia?', 'Memory loss.', 'Gero', 'Dementia', 1)] });
  const ctx = loadStudyCtx(state);
  const older = { title: 'personal support worker', payHour: 28, distanceKm: 5, about: 'Tasks Provide companionship. Target audience Elderly' };
  const plainJob = { title: 'personal support worker', payHour: 28, distanceKm: 5, about: 'Tasks Launder clothing and household linens' };
  assert.ok(ctx.SFJobs.scoreOpportunity(older) > ctx.SFJobs.scoreOpportunity(plainJob));
  assert.match(ctx.SFJobs.matchLine(older), /older adults.*You reviewed “dementia”/);
  assert.equal(ctx.SFJobs.matchLine(plainJob), '');
  assert.ok(ctx.SFJobs.jobQueries().includes('home support worker'));
});

test('course and book titles become a role instead of a job search phrase', () => {
  const chem = loadStudyCtx(studyState({ briefing: { place: 'Ottawa, ON', preferences: {}, accounts: {}, jobs: [], results: [] }, studyUnits: [{ program: 'Science', course: 'CHM 1311 Principles of Chemistry', unit: 'Bonding' }], books: [{ title: 'Being Mortal', log: [] }] }));
  assert.equal(chem.SFJobs.deriveJobQuery(), 'laboratory assistant');
  assert.equal(chem.SFJobs.jobFitsProfile({ title: 'laboratory technician' }), true);
  assert.equal(chem.SFJobs.jobFitsProfile({ title: 'delivery driver' }), false);
  const none = loadStudyCtx(studyState({ briefing: { place: 'Ottawa, ON', preferences: {}, accounts: {}, jobs: [], results: [] }, books: [{ title: 'The Yellow Wallpaper', log: [] }] }));
  assert.equal(none.SFJobs.deriveJobQuery(), '');
  assert.match(none.briefingHomeHTML(), /Add the role you want/);
});

test('care profiles do not match nursery, career or lawn care postings', () => {
  const state = studyState();
  state.briefing.preferences = { resume: 'Registered nurse in Ottawa.', currentJob: 'Registered nurse' };
  const ctx = loadStudyCtx(state);
  for (const title of ['nursery worker', 'career advisor', 'lawn care technician', 'customer care agent', 'greenhouse and nursery labourer']) assert.equal(ctx.SFJobs.jobFitsProfile({ title }), false, title);
  for (const title of ['registered nurse', 'nursing care aide', 'patient care coordinator']) assert.equal(ctx.SFJobs.jobFitsProfile({ title }), true, title);
});

test('nearby matches under the default floor are kept and labelled, but a typed minimum is strict', () => {
  const state = studyState();
  const ctx = loadStudyCtx(state);
  const found = [{ title: 'personal support worker', pay: '$25.00 hourly' }, { title: 'personal support worker', pay: '$28.00 hourly' }];
  const kept = ctx.SFJobs.withNearbyBelowFloor(found);
  assert.deepEqual([...kept].map(j => !!j.belowFloor), [true, false]);
  assert.equal(ctx.SFJobs.keepStrongJobs(kept).length, 2);
  state.briefing.preferences.minPay = '26';
  assert.equal(ctx.SFJobs.withNearbyBelowFloor(found).length, 1);
  assert.equal(ctx.SFJobs.keepStrongJobs(kept).length, 1);
});

test('the job card says why it is empty and offers the next step', async () => {
  const state = studyState();
  state.briefing.place = '';
  const ctx = loadStudyCtx(state, { location: { protocol: 'https:', origin: 'https://example.test' }, fetch: async () => { throw new Error('offline'); }, navigator: {} });
  assert.match(ctx.briefingHomeHTML(), /Add your city/);
  assert.match(ctx.briefingHomeHTML(), /data-a="briefcity"/);
  state.briefing.place = 'Ottawa, ON';
  await ctx.SFJobs.seekDailyJobs(true);
  assert.equal(state.briefing.daily.status, 'unreachable');
  assert.match(ctx.briefingHomeHTML(), /could not be loaded right now/);
  assert.match(ctx.briefingHomeHTML(), /data-a="briefretry"/);
  ctx.fetch = async () => ({ ok: true, text: async () => JSON.stringify({ response: { docs: [], note: 'x'.repeat(100) } }) });
  await ctx.SFJobs.seekDailyJobs(true);
  assert.equal(state.briefing.daily.status, 'nocity');
  assert.match(ctx.briefingHomeHTML(), /city was not found/);
});

test('literature picks search the study topics and send only topic words', async () => {
  const urls = [];
  const state = studyState({
    cards: [reviewedCard('What raises preload in heart failure?', 'Fluid retention.', 'Patho', 'Heart failure', 1)],
    mind: { rev: {}, journal: [{ d: dayAgo(0), txt: 'Told Julien I am scared about heart failure clinicals.' }] }
  });
  const result = [
    { pmcid: 'PMC1', title: 'Heart failure in rats', pubYear: '2025', abstractText: 'heart failure' },
    { pmcid: 'PMC2', title: 'Preload and heart failure: a review.', pubYear: '2024', authorString: 'Roy A, Li B.', abstractText: 'Preload in heart failure.', citedByCount: 12, journalInfo: { journal: { title: 'Cardiology' } } }
  ];
  const ctx = loadStudyCtx(state, { navigator: { onLine: true }, fetch: async u => { urls.push(decodeURIComponent(String(u))); return { ok: true, json: async () => ({ resultList: { result } }) }; } });
  assert.equal(await ctx.SFLit.refresh(true), true);
  const items = ctx.SFLit.picks({ literature: [] }, 4);
  assert.equal(items[0].url, 'https://pmc.ncbi.nlm.nih.gov/articles/PMC2/');
  assert.match(items[0].why, /heart failure/);
  assert.ok(urls.every(u => u.startsWith('https://www.ebi.ac.uk/') && !/julien|scared|fluid retention/i.test(u)));
});

test('paper research accepts a plain background string', async () => {
  let asked = '';
  const ctx = makeBrowserCtx({ S: { brain: {} }, hasAI: () => true, askGemini: async q => { asked = q; return { data: [] }; } });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/11-research-engine.js'), 'utf8'), ctx);
  await ctx.SFResearch.researchPapers('Nursing student');
  assert.match(asked, /about: Nursing student\./);
});

function makeRemember({ journal = [], goals = [], reminders = [], day = '2026-12-24' } = {}) {
  const made = makeDecisionCtx({ mind: { journal, reminders, rev: {}, focus: {}, echoes: [] }, plan: { courses: [], events: [], transcripts: [], goals }, briefing: { place: 'Ottawa', query: 'nurse', preferences: { currentJob: 'x', currentPay: '1' } } });
  made.ctx.normWord = s => String(s || '').toLowerCase();
  made.ctx.logicalDay = () => day;
  vm.runInContext(extractFunction('js/05-views-journal-mind-read.js', 'journalCrisis'), made.ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/32-remember.js'), 'utf8'), made.ctx);
  return Object.assign(made, { rem: made.ctx.SFRemember, setDay: d => { made.ctx.logicalDay = () => d; } });
}

test('goal check-ins come sooner as the date gets closer and stop once answered', () => {
  const near = { id: 'g1', title: 'Submit form', prog: 0, date: '2026-12-25', checkedAt: '2026-12-23' };
  const far = { id: 'g2', title: 'Learn piano', prog: 20, date: '2027-06-01', checkedAt: '2026-12-10' };
  const { rem, setDay, state, ctx } = makeRemember({ goals: [far, near] });
  assert.equal(rem.goalCheck().goal.id, 'g1');
  assert.match(rem.html(), /Due in 1 day\. How is it going\?/);
  state.clarify = { firstAt: Date.now(), lastAskedAt: Date.now() };
  assert.equal(ctx.SFBrain.clarifyDue(), true, 'A goal due tomorrow does not wait for the usual gap');
  rem.answerGoal('g1', 'done');
  assert.equal(near.prog, 100);
  assert.equal(rem.goalCheck(), null, 'A distant goal checked two weeks ago can wait');
  setDay('2027-01-01');
  assert.equal(rem.goalCheck().goal.id, 'g2');
  ctx.SFBus.emit('goal:updated', { id: 'g2' });
  assert.equal(rem.goalCheck(), null, 'Moving the goal elsewhere counts as a check-in');
});

test('clarify asks about a real thread from months ago and saves the answer', () => {
  const old = { id: 'j1', d: '2026-09-24', txt: 'Long shift today. I want to apply for the emergency placement before winter. Then I slept.' };
  const recent = { id: 'j2', d: '2026-12-20', txt: 'I want to buy new shoes for clinic soon.' };
  const { rem, state } = makeRemember({ journal: [old, recent] });
  const m = rem.memory();
  assert.equal(m.entry.id, 'j1');
  assert.equal(m.line, 'I want to apply for the emergency placement before winter.');
  assert.match(rem.html(), /Did that happen\?/);
  assert.equal(rem.memory(), m, 'It must not change between screen updates');
  assert.equal(rem.answerMemory('j1', 'save', '  '), false);
  assert.equal(rem.answerMemory('j1', 'save', 'Yes, I start in March.'), true);
  const saved = state.mind.journal.at(-1);
  assert.equal(saved.txt, 'Yes, I start in March.');
  assert.equal(saved.re, 'j1');
  assert.equal(rem.memory(), null);
});

test('clarify never surprises with tender, crisis, copied or refused entries', () => {
  const entry = (id, txt, extra) => Object.assign({ id, d: '2026-09-01', txt }, extra);
  const blocked = [
    entry('a', 'I want to visit the funeral home again next week.'),
    entry('b', 'I decided I want to die and nobody noticed it.'),
    entry('c', 'I think the kidney filters blood all day long.', { tag: 'Reading · Physiology p.4' }),
    entry('d', 'I want to call my cousin back this month.', { recall: 'never' }),
    entry('e', 'Companion: I think you did well with that today.', { tag: 'Live chat' }),
    entry('f', 'Je veux parler du deuil avec ma famille bientôt.')
  ];
  blocked.forEach(j => assert.equal(makeRemember({ journal: [j] }).rem.memory(), null, j.id));
  const fine = entry('z', 'I want to learn how to read an ECG properly.');
  assert.ok(makeRemember({ journal: [fine] }).rem.memory());
  assert.equal(makeRemember({ journal: [fine, { id: 'y', d: '2026-12-23', txt: 'My uncle passed away.' }] }).rem.memory(), null, 'Leave the past alone right after a hard day');
});

test('memory questions keep their distance and Not now waits a month', () => {
  const lines = ['I want to learn how to read an ECG properly.', 'I decided to run three times every week.'];
  const { rem, state, setDay } = makeRemember({ journal: lines.map((txt, i) => ({ id: 'j' + i, d: '2026-08-0' + (i + 1), txt })) });
  const first = rem.memory().entry.id;
  rem.answerMemory(first, 'later');
  setDay('2026-12-26');
  assert.equal(rem.memory(), null);
  setDay('2027-01-02');
  assert.notEqual(rem.memory().entry.id, first);
  assert.equal(state.mind.journal.length, 2);
});

test('a due pinned reminder reaches the decision matrix', () => {
  const { ctx } = makeRemember({ reminders: [{ id: 'r1', text: 'Call the clinic', dueDate: '2026-12-24', done: false }, { id: 'r2', text: 'Later', dueDate: '2027-02-01', done: false }] });
  const top = ctx.SFBrain.topAction();
  assert.equal(top.id, 'auto-reminder-r1');
  assert.equal(top.title, 'Call the clinic');
});

// ---------- Home changing around what the app remembers ----------
function makeShift(over = {}) {
  const made = makeRemember(over);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/33-shift.js'), 'utf8'), made.ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/34-discover.js'), 'utf8'), made.ctx);
  return Object.assign(made, { shift: made.ctx.SFShift, disc: made.ctx.SFDiscover });
}
const said = (txt, d = '2026-09-10') => ({ id: 'j' + txt.length + d, d, txt });

test('shift: a birthday mentioned months ago takes over the word of the day on the date', () => {
  const { shift, setDay, state, ctx } = makeShift({ day: '2027-03-04', journal: [said('Long day. My mom’s birthday is March 4 and I always forget it.'), said('Mom taught me how to make her lentil soup this weekend.', '2026-11-02')] });
  const html = shift.cardHTML('word');
  assert.match(html, /Your mom’s birthday is today/);
  assert.match(html, /lentil soup/);
  const step = () => ctx.SFBrain.getMatrix().quads.do.find(x => /^auto-day-/.test(x.id));
  assert.equal(step().title, 'Get in touch with your mom');
  ctx.SFBrain.startDecision(step().id);
  assert.equal(step(), undefined, 'Once acted on, the next step moves on');
  setDay('2027-03-05');
  state.t = (state.t || 0) + 1;
  assert.equal(shift.cardHTML('word'), '', 'The next day the word is back');
});

test('shift: birthdays are read from many wordings in English and French', () => {
  const cases = [
    ['My mom\'s birthday is March 4.', 'mom|birthday', '03-04'], ['my mom\'s birthday, March 4th!', 'mom|birthday', '03-04'],
    ['March 4 is my mom\'s birthday.', 'mom|birthday', '03-04'], ['Today is my dad\'s birthday.', 'dad|birthday', '09-10'],
    ['It\'s my sister\'s birthday today.', 'sister|birthday', '09-10'], ['Tomorrow is Sarah\'s birthday.', 'name:Sarah|birthday', '09-11'],
    ['My brother\'s birthday was yesterday', 'brother|birthday', '09-09'], ['My parents\' anniversary is on June 12.', 'parents|anniversary', '06-12'],
    ['My birthday is on the 3rd of May.', 'self|birthday', '05-03'], ['Mom said my sister\'s birthday is August 9.', 'sister|birthday', '08-09'],
    ['L’anniversaire de ma mère est le 4 mars.', 'mom|birthday', '03-04'], ['C’est l’anniversaire de mon père aujourd’hui.', 'dad|birthday', '09-10'],
    ['Aujourd’hui c’est l’anniversaire de ma sœur.', 'sister|birthday', '09-10'], ['Mon anniversaire est le 1er août.', 'self|birthday', '08-01']
  ];
  cases.forEach(([txt, key, md]) => {
    const { shift } = makeShift({ journal: [said(txt)] });
    assert.deepEqual(Array.from(shift.facts(), f => [f.key, f.md].join(' ')), [key + ' ' + md], txt);
  });
});

test('shift: a date about something else is never taken for the birthday', () => {
  ['Today I bought a gift for my mom\'s birthday.', 'My mom\'s birthday is soon but my exam is March 4.', 'On March 4 I write the exam and then plan my mom\'s birthday.', 'My exam is March 4, my mom\'s birthday is soon.', 'I have clinic tomorrow and need a card for my mom\'s birthday.'].forEach(txt => {
    const { shift } = makeShift({ journal: [said(txt)] });
    assert.equal(shift.facts().length, 1, txt);
    assert.equal(shift.facts()[0].md, '', txt);
  });
  ['Her mom\'s birthday is March 4.', 'Julie\'s mom\'s birthday is March 4.', 'The patient\'s birthday is March 4.', 'Happy to see Mother\'s Day flowers on May 9.'].forEach(txt => {
    const { shift } = makeShift({ journal: [said(txt)] });
    assert.equal(shift.facts().length, 0, txt);
  });
  const { shift, state } = makeShift({});
  state.plan.events.push({ id: 'e1', title: 'Buy gift for my mom\'s birthday', date: '2027-02-20' });
  assert.equal(shift.facts().length, 0);
  state.plan.events.push({ id: 'e2', title: 'Mom\'s birthday 🎂', date: '2027-03-04' });
  assert.equal(shift.facts()[0].md, '03-04');
});

test('shift: nothing is celebrated about someone the user has lost', () => {
  ['My mom died in June.', 'I miss her. The funeral was today. My mom would have loved it.', 'Since I lost my mom nothing is the same.', 'My late mother loved this song.', 'Mom would have turned 60.', 'Ma mère est décédée en juin.', 'J’ai perdu ma mère cet hiver.', 'Thinking about mom. She died a year ago.'].forEach(txt => {
    const { shift, ctx } = makeShift({ day: '2027-03-04', journal: [said('My mom\'s birthday is March 4.', '2025-01-05'), said(txt, '2026-08-01')] });
    assert.equal(shift.facts().length, 0, txt);
    assert.equal(shift.cardHTML('word'), '', txt);
    assert.equal(shift.askHTML(), '', txt);
    assert.equal(ctx.SFBrain.getMatrix().quads.do.some(x => /^auto-day-/.test(x.id)), false, txt);
  });
  const { shift } = makeShift({ day: '2027-03-04', journal: [said('My mom\'s birthday is March 4.'), said('A patient died on shift. I called my mom after.', '2026-11-01')] });
  assert.equal(shift.facts().length, 1, 'A hard shift is not about mom');
});

test('shift: a sore line is never quoted under a birthday, and a hard week keeps Home quiet', () => {
  const { shift } = makeShift({ day: '2027-03-04', journal: [said('My mom\'s birthday is March 4.'), said('I had a big fight with my mom about the car today.', '2026-11-01')] });
  assert.doesNotMatch(shift.cardHTML('word'), /fight/);
  const old = said('A year ago I started the program and walked the whole campus twice looking for the lab.', '2026-03-04');
  assert.match(makeShift({ day: '2027-03-04', journal: [old] }).shift.cardHTML('read'), /A year ago today/);
  const live = makeShift({ day: '2027-03-04', journal: [said('My mom\'s birthday is March 4.')] });
  assert.match(live.shift.cardHTML('word'), /mom/);
  live.state.uiLang = 'fr';
  assert.match(live.shift.cardHTML('word'), /ta mère/, 'A language switch reaches a card already chosen');
  live.state.mind.journal.push(said('My mom died this morning.', '2027-03-04'));
  live.state.t = (live.state.t || 0) + 1;
  assert.equal(live.shift.cardHTML('word'), '', 'It goes the moment the news is written');
  assert.equal(makeShift({ day: '2027-03-04', journal: [old, said('My friend died.', '2027-03-03')] }).shift.cardHTML('read'), '');
});

test('shift: refusing a birthday stops it for good, and undated ones can be answered', () => {
  const { shift, setDay, state } = makeShift({ day: '2027-03-04', journal: [said('My mom\'s birthday is March 4.')] });
  assert.match(shift.cardHTML('word'), /birthday/);
  assert.equal(shift.react('word', false), true);
  assert.equal(shift.cardHTML('word'), '');
  setDay('2028-03-04');
  assert.equal(shift.cardHTML('word'), '');
  assert.equal(state.mind.shift.taste.occasion < 0, true);
  const b = makeShift({ day: '2027-03-04', journal: [said('I need a gift for my dad\'s birthday.')] });
  assert.match(b.shift.askHTML(), /When is it\?/);
  assert.equal(b.rem.due().any, true);
  assert.equal(b.shift.answerDate('no idea'), false);
  assert.equal(b.shift.answerDate('March 4'), true);
  assert.match(b.shift.cardHTML('word'), /Your dad’s birthday is today/);
  assert.equal(b.shift.askHTML(), '');
});

test('shift: over a year the usual content stays most days and liked kinds come back more', () => {
  const run = like => {
    const made = makeShift({ day: '2027-01-01', journal: Array.from({ length: 40 }, (_, i) => said('Entry ' + i + ' about the long walk to campus and what the lab felt like on that day.', new Date(Date.UTC(2026, 0, 1 + i * 9)).toISOString().slice(0, 10))) });
    made.state.cards = Array.from({ length: 60 }, (_, i) => ({ id: 'c' + i, front: 'Hard card ' + i, back: 'x', lapses: 5, int: 30, timeHist: [{ q: 2 }, { q: 3 }, { q: 2 }] }));
    let shown = 0, beaten = 0, run2 = 0, longest = 0;
    for (let i = 0; i < 365; i++) {
      made.setDay(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));
      const t = made.shift.today();
      if (t.word || t.read) { shown++; run2++; longest = Math.max(longest, run2); } else run2 = 0;
      if (t.word && t.word.kind === 'beaten') { beaten++; made.shift.react('word', like); }
    }
    return { shown, beaten, longest };
  };
  const liked = run(true), refused = run(false);
  assert.ok(liked.shown >= 25 && liked.shown <= 180, JSON.stringify(liked));
  assert.ok(liked.longest <= 4, JSON.stringify(liked));
  assert.ok(liked.beaten > refused.beaten * 3, JSON.stringify({ liked, refused }));
});

test('shift: what the learner worked out can reach Home, chance differences cannot', () => {
  const at = (ok, bad) => { const m = makeShift({}); m.state.brain = Object.assign(m.state.brain || {}, { choiceModel: { v: 1, act: { review: { ok, bad } }, eval: {}, w: [] } }); return m.shift.today().word; };
  assert.match(at([0, 90, 0, 50], [0, 10, 0, 50]).title, /better with flashcards in the morning/);
  assert.equal(at([0, 40, 0, 36], [0, 10, 0, 14]), null);
  assert.equal(at([0, 5, 0, 1], [0, 0, 0, 5]), null);
});

test('shift: Home order follows what the user goes for and holds still for the day', () => {
  const { shift, ctx, setDay } = makeShift({});
  let next = [{ kind: 'literature', chance: 0.5 }], trust = 60;
  ctx.SFLearner = ctx.window.SFLearner = { accuracy: () => ({ trust, next }) };
  assert.equal(shift.lead(), 'literature');
  next = [{ kind: 'mind', chance: 0.6 }];
  assert.equal(shift.lead(), 'literature');
  setDay('2026-12-25');
  assert.equal(shift.lead(), 'mind');
  trust = 0;
  setDay('2026-12-26');
  assert.equal(shift.lead(), '', 'An unproven guess changes nothing');
});

test('shift: the nightly suggestion needs real words of the user behind it', () => {
  const brief = because => {
    const m = makeShift({ journal: [said('I finally played the piano piece all the way through.')] });
    m.state.brain = Object.assign(m.state.brain || {}, { brief: { d: '2026-12-24', shift: { slot: 'word', title: 'Play it again', body: 'Ten minutes at the piano tonight.', because } } });
    return m.shift.today().word;
  };
  assert.equal(brief('played the piano piece').title, 'Play it again');
  assert.equal(brief('you love jazz concerts'), null);
  assert.equal(brief(''), null);
});

test('shift: refusals and dates survive a merge of two devices', () => {
  const { shift } = makeShift({});
  const m = shift.merge({ taste: { beaten: 1 }, blocked: { a: 1 }, dates: {} }, { taste: { beaten: -1 }, blocked: { b: 1 }, dates: { 'mom|birthday': '03-04' } });
  assert.deepEqual(JSON.parse(JSON.stringify([m.blocked, m.dates, m.taste])), [{ a: 1, b: 1 }, { 'mom|birthday': '03-04' }, { beaten: 1 }]);
});

test('shift: odd data, French, escaping, leap days and size', () => {
  const { shift, state, setDay, ctx } = makeShift({ day: '2027-02-28', journal: [null, {}, { d: 'x', txt: 5 }, said('Zoé\'s birthday is February 29.'), said('Mon anniversaire est le 28 février.')] });
  ctx.esc = t => String(t).replace(/</g, '&lt;');
  state.cards = [null, {}, { id: 'x', front: '<img src=x>', lapses: 9, int: 40, timeHist: [{ q: 3 }, { q: 3 }, { q: 3 }] }];
  state.uiLang = 'fr';
  assert.match(shift.cardHTML('word'), /anniversaire/i);
  assert.equal(shift.occasions().every(o => o.left === 0), true);
  setDay('2027-04-10');
  const html = shift.cardHTML('word');
  assert.match(html, /CELLE-CI/);
  assert.doesNotMatch(html, /<img/);
  const big = makeShift({ day: '2027-03-04', journal: Array.from({ length: 4000 }, (_, i) => said('Entry number ' + i + ' about my mom and the clinic. '.repeat(8), '2026-0' + (1 + i % 9) + '-11')) });
  const t0 = Date.now();
  big.shift.today();
  assert.ok(Date.now() - t0 < 1500, 'took ' + (Date.now() - t0));
});

function makeFeedback({ cards = [], docs = [], brain = {}, extra = {} } = {}) {
  const state = { brain, sec: {}, cards, docs, lib: [], uiLang: 'en' };
  const heard = [], trained = [];
  const ctx = makeBrowserCtx(Object.assign({
    S: state, esc: t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    today: () => '2026-12-25', save: () => {}, render: () => {},
    SFBus: { emit: (event, payload) => heard.push([event, payload]), on: () => {} },
    SFNeuralNet: { trainStep: (sec, reward) => trained.push([sec, reward]) }
  }, extra));
  vm.runInContext(fs.readFileSync(path.join(root, 'js/35-answer-feedback.js'), 'utf8'), ctx);
  return { fb: ctx.SFFeedback, state, ctx, heard, trained };
}
const TWO = { short: 'Preload is the stretch on the ventricle before it contracts.', steps: '1. Blood fills the ventricle.\n2. The wall stretches.\n3. That stretch is preload.' };
const answer = (o = {}) => Object.assign({ id: 'q1', surface: 'tutor', topics: ['cardiology'], text: TWO.short, fmt: 'short', versions: () => TWO }, o);

test('answer feedback: rating, picking a version and undoing it', async () => {
  const { fb, state, heard, trained } = makeFeedback();
  let shown = TWO.short, rated = '';
  const o = () => answer({ text: shown, onPick: t => { shown = t; }, onRate: r => { rated = r; } });
  assert.match(fb.bar('t', o()), /Was this answer good\?/);
  await fb.rate('t', 'bad');
  assert.equal(rated, 'bad');
  const two = fb.bar('t', o());
  assert.match(two, /Which version works better/);
  assert.match(two, /In steps/);
  assert.equal(await fb.rate('t', 'good'), false, 'One rating per answer');
  const steps = two.indexOf('In steps') < two.indexOf('data-v="b"') ? 'a' : 'b';
  assert.equal(fb.pick('t', steps), true);
  assert.equal(shown, TWO.steps);
  assert.match(fb.bar('t', o()), /Kept\. You will see more answers in steps/);
  assert.equal(state.brain.answerFeedback.log.length, 2);
  assert.deepEqual([...new Set(heard.map(h => h[0]))], ['answer:rated']);
  assert.deepEqual(trained.map(t => t[0]), ['problems', 'problems']);
  assert.doesNotMatch(JSON.stringify(state.brain.answerFeedback), /ventricle/, 'Answers are never stored with the ratings');
  assert.equal(fb.undo('t'), true);
  assert.equal(shown, TWO.short);
  assert.equal(rated, '');
  assert.equal(state.brain.answerFeedback.log.length, 0);
  assert.equal(fb.rank('tutor', ['cardiology'], ['short', 'steps'])[0].v < 0.2, true, 'Undo forgets what it taught');
});

test('answer feedback: one rating reaches similar answers, other subjects and other places, by how close they are', async () => {
  const { fb } = makeFeedback();
  const lead = (surface, topics) => { const r = Object.fromEntries(fb.rank(surface, topics, ['short', 'steps']).map(x => [x.f, x.v])); return r.steps - r.short; };
  const at = () => ({ same: lead('tutor', ['cardiology']), subject: lead('explain', ['cardiology']), place: lead('tutor', ['algebra']), far: lead('explain', ['algebra']) });
  const before = at();
  fb.bar('t', answer());
  await fb.rate('t', 'bad');
  const once = at();
  Object.keys(before).forEach(k => assert.ok(once[k] > before[k], `${k} moved after a single rating`));
  const html = fb.bar('t', answer());
  fb.pick('t', html.indexOf('In steps') < html.indexOf('data-v="b"') ? 'a' : 'b');
  const after = at(), gain = k => after[k] - before[k];
  assert.ok(gain('same') > gain('subject') && gain('same') > gain('place'), JSON.stringify(after));
  assert.ok(gain('subject') > gain('far') && gain('place') > gain('far') && gain('far') > 0, JSON.stringify(after));
});

// Learners with a hidden taste. They rate and pick by it, with some noise.
function liveFeedback(fb, taste, n, seed) {
  let r = seed;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const F = ['short', 'steps', 'example', 'compare'], len = { short: 12, steps: 60, example: 55, compare: 45 };
  const text = f => (f === 'steps' ? '1. one\n2. two\n' : '') + 'word '.repeat(len[f]);
  const subjects = ['cardiology', 'algebra', 'genetics'];
  return (async () => {
    for (let i = 0; i < n; i++) {
      const topic = subjects[Math.floor(rnd() * 3)], surface = rnd() < 0.5 ? 'tutor' : 'explain';
      const f = fb.rank(surface, [topic], F)[0].f, p = v => 1 / (1 + Math.exp(-v));
      const o = { id: 'a' + seed + '-' + i, surface, topics: [topic], text: text(f), fmt: f, versions: () => Object.fromEntries(F.map(x => [x, text(x)])) };
      fb.bar('k', o);
      await fb.rate('k', rnd() < p(taste(f, surface, topic)) ? 'good' : 'bad');
      const html = fb.bar('k', o);
      if (!/data-a="afpick"/.test(html)) continue;
      const names = [...html.matchAll(/<b>[AB]<\/b> · ([^<]+)</g)].map(m => ({ Short: 'short', 'In steps': 'steps', 'With an example': 'example', 'Side by side': 'compare' }[m[1]]));
      fb.pick('k', rnd() < p(2 * (taste(names[0], surface, topic) - taste(names[1], surface, topic))) ? 'a' : 'b');
    }
  })();
}

test('answer feedback: over time it finds what a learner likes, including where that differs', async () => {
  let right = 0, total = 0, hits = 0, guesses = 0;
  for (const seed of [11, 222, 3333, 44444, 555555]) {
    const { fb } = makeFeedback();
    // Steps in general, but short answers for algebra.
    const taste = (f, s, t) => (t === 'algebra' ? { short: 1.5, steps: -0.5 } : { short: -1, steps: 1.5 })[f] || 0;
    await liveFeedback(fb, taste, 60, seed);
    [['cardiology', 'steps'], ['genetics', 'steps'], ['algebra', 'short']].forEach(([t, want]) => ['tutor', 'explain'].forEach(s => {
      total++;
      if (fb.rank(s, [t], ['short', 'steps', 'example', 'compare'])[0].f === want) right++;
    }));
    const sum = fb.summary();
    hits += sum.right; guesses += sum.guessed;
  }
  assert.ok(right / total >= 0.8, `${right} of ${total}`);
  assert.ok(hits / guesses > 0.6, `${hits} of ${guesses} picks guessed before learning from them`);
});

test('answer feedback: a subject never rated already leans the right way', async () => {
  const { fb } = makeFeedback();
  await liveFeedback(fb, f => ({ steps: 1.5, short: -1 }[f] || 0), 30, 77);
  assert.equal(fb.rank('tutor', ['pharmacology'], ['short', 'steps', 'example', 'compare'])[0].f, 'steps');
  assert.match(fb.guide('debrief', ['wound']), /numbered steps/);
  assert.ok(fb.guide('chat') === '', 'Live Chat keeps its own way of replying');
});

test('answer feedback: it asks sometimes, less when ignored, and always leaves quiet buttons', () => {
  const { fb, state } = makeFeedback();
  const asked = [];
  for (let i = 0; i < 40; i++) {
    const html = fb.bar('a', answer({ id: 'n' + i, text: 'Answer number ' + i + ' about the heart.' }));
    assert.equal(fb.bar('a', answer({ id: 'n' + i, text: 'Answer number ' + i + ' about the heart.' })), html, 'Drawing it again changes nothing');
    assert.match(html, /data-a="afrate"/);
    if (/Was this answer good/.test(html)) asked.push(i);
  }
  assert.equal(asked[0], 0);
  assert.ok(asked.length >= 3 && asked.length <= 6, asked.join());
  assert.ok(asked[2] - asked[1] > asked[1] - asked[0], asked.join());
  state.sec.lockdown = true;
  assert.equal(fb.bar('a', answer()), '');
  assert.equal(fb.note({ surface: 'cards', text: 'x', good: true }), false);
});

test('answer feedback: card answers come from the saved material and follow the ratings', async () => {
  const cards = [
    { id: 'c1', front: 'What does furosemide do?', back: 'It blocks sodium reabsorption in the loop of Henle; more water leaves in the urine.', course: 'Pharmacology', unit: 'Diuretics' },
    { id: 'c2', front: 'What does spironolactone do?', back: 'It blocks aldosterone, so sodium leaves in the urine and potassium stays.', course: 'Pharmacology', unit: 'Diuretics' },
    { id: 'c3', front: 'The mitral valve sits between the {{c1::left atrium}} and left ventricle', back: 'left atrium', course: 'Cardiology' }
  ];
  const docs = [{ title: 'Renal notes', body: 'Furosemide acts within an hour. Loop diuretics such as furosemide lower potassium because sodium reabsorption falls.' }];
  const { fb, state } = makeFeedback({ cards, docs });
  const v = fb.cardVersions(cards[0], 'explain');
  assert.match(v.links, /Renal notes/);
  assert.match(v.compare, /spironolactone/);
  assert.match(v.steps, /^1\. .+\n2\. /);
  assert.match(fb.cardVersions(cards[2], 'explain').short, /between the left atrium and left ventricle/);
  const first = fb.cardAnswer(cards[0], 'explain');
  assert.equal(first.text, v[first.fmt]);
  let shown = first.text;
  const bar = () => fb.bar('card', fb.cardOpts(cards[0], 'explain', shown, t => { shown = t; }));
  bar();
  await fb.rate('card', 'bad');
  const html = bar();
  fb.pick('card', 'a');
  assert.notEqual(shown, first.text, html);
  assert.equal(cards[0].aiExplain, shown);
  assert.equal(fb.cardAnswer(cards[0], 'explain').text, shown, 'The picked version stays');
  assert.equal(fb.cardAnswer(cards[0], 'explain').fmt, cards[0].aiPick.explain);
  assert.ok(state.brain.answerFeedback.log.every(e => e.t.includes('pharmacology')));
  fb.undo('card');
  assert.equal(shown, first.text);
  assert.equal(cards[0].aiPick.explain, undefined, 'Undo unpins the version');
  assert.equal(fb.cardAnswer({ id: 'z', front: '', back: '' }, 'explain').text, '');
  const ai = Object.assign({}, cards[0], { id: 'ai', aiExplain: 'For example, a patient with swollen legs passes more urine within the hour.', _aiPreloaded: 2, aiPick: null });
  assert.equal(fb.cardAnswer(ai, 'explain').text, ai.aiExplain, 'An AI explanation comes first');
  await liveFeedback(fb, f => ({ steps: 3, example: -3 }[f] || 0), 25, 3);
  assert.equal(fb.cardAnswer(ai, 'explain').fmt, 'steps', 'until the ratings clearly say otherwise');
});

test('answer feedback: with AI the versions are written on request, and a failed request falls back', async () => {
  const prompts = [];
  let reply = async () => ({ data: { a: 'One plain line about preload.', b: '1. First.\n2. Second.' } });
  const { fb } = makeFeedback({ extra: { hasAI: () => true, askGemini: (p, o) => { prompts.push([p, o]); return reply(); } } });
  fb.bar('t', answer({ task: 'Explain preload.' }));
  assert.equal(prompts.length, 0, 'Showing or asking costs nothing');
  await fb.rate('t', 'bad');
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0][1].json, true);
  assert.match(prompts[0][0], /^Explain preload\.[\s\S]*equally correct/);
  assert.match(fb.bar('t', answer({ task: 'Explain preload.' })), /One plain line about preload/);
  reply = async () => { throw new Error('OFFLINE'); };
  fb.bar('u', answer({ id: 'q2', task: 'Explain preload.' }));
  await fb.rate('u', 'bad');
  assert.match(fb.bar('u', answer({ id: 'q2', task: 'Explain preload.' })), /The wall stretches/);
  // Undone while the AI was still writing: the late versions are dropped.
  let finish;
  reply = () => new Promise(ok => { finish = ok; });
  fb.bar('w', answer({ id: 'q3', task: 'Explain preload.' }));
  const waiting = fb.rate('w', 'bad');
  assert.match(fb.bar('w', answer({ id: 'q3', task: 'Explain preload.' })), /Writing another version/);
  fb.undo('w');
  finish({ data: { a: 'Late one.', b: 'Late two, longer than the first one.' } });
  await waiting;
  assert.match(fb.bar('w', answer({ id: 'q3', task: 'Explain preload.' })), /Was this answer good/);
});

test('answer feedback: card and chat ratings teach size, never a format, and praise for short cards is not a wish for short answers', () => {
  const { fb, trained } = makeFeedback();
  const long = 'word '.repeat(30), short = 'word '.repeat(6);
  for (let i = 0; i < 25; i++) fb.note({ surface: 'cards', text: 'The heart pumps blood ' + i, good: true });
  const r = fb.rank('explain', ['x'], ['short', 'steps']);
  assert.equal(r[0].f, 'steps', JSON.stringify(r));
  for (let i = 0; i < 8; i++) fb.notePair('cards', [], short, long, 'a');
  assert.ok(fb.lean(short, 'cards') > fb.lean(long, 'cards') + 0.1);
  assert.ok(Math.abs(fb.lean(long, 'cards')) <= 1);
  assert.equal(trained.length, 0, 'Those places already train the network themselves');
  assert.equal(fb.note({ surface: 'nowhere', text: 'x', good: true }), false);
});

test('answer feedback: two devices merge into the same learning whichever way round, and odd data is safe', async () => {
  const a = makeFeedback(), b = makeFeedback();
  await liveFeedback(a.fb, f => ({ steps: 1 }[f] || 0), 12, 5);
  await liveFeedback(b.fb, f => ({ short: 1 }[f] || 0), 12, 9);
  const x = a.state.brain.answerFeedback, y = b.state.brain.answerFeedback;
  const one = a.fb.merge(x, y), two = a.fb.merge(y, x);
  assert.equal(one.log.length, x.log.length + y.log.length);
  assert.deepEqual(one.log.map(e => e.i), two.log.map(e => e.i));
  assert.equal(a.fb.merge(x, x).log.length, x.log.length);
  assert.equal(a.fb.merge(null, y), y);
  assert.match(fs.readFileSync(path.join(root, 'js/08b-sync-boot.js'), 'utf8'), /m\.brain\.answerFeedback=SFFeedback\.merge\(m\.brain\.answerFeedback,/);
  [null, 'x', { log: 'bad' }, { v: 1, log: [null, { k: 'r' }, { k: 'p', s: 'tutor' }, { k: 'r', s: 'tutor', x: [1] }], pace: null }].forEach(bad => {
    const { fb } = makeFeedback({ brain: { answerFeedback: bad } });
    const r = fb.rank('tutor', ['heart'], ['short', 'steps']);
    assert.ok(r.every(o => Number.isFinite(o.v)), JSON.stringify([bad, r]));
    assert.ok(fb.bar('t', answer()).length > 0);
  });
  const many = makeFeedback();
  for (let i = 0; i < 400; i++) many.fb.note({ surface: 'cards', topics: ['cardiology'], text: 'A card ' + i, good: i % 2 === 0 });
  assert.equal(many.state.brain.answerFeedback.log.length, 240);
  assert.ok(JSON.stringify(many.state.brain.answerFeedback).length < 40000);
});

test('answer feedback: text is escaped and French is complete', async () => {
  const { fb, state } = makeFeedback();
  state.uiLang = 'fr';
  const o = answer({ text: 'Un <img src=x> court.', versions: () => ({ steps: '1. <b>Un</b> pas.\n2. Deux pas de plus.' }) });
  assert.match(fb.bar('t" onclick="x', o), /Cette réponse était-elle bonne/);
  assert.doesNotMatch(fb.bar('t" onclick="x', o), /data-k="t" onclick/);
  fb.bar('t', o);
  await fb.rate('t', 'bad');
  const html = fb.bar('t', o);
  assert.match(html, /Quelle version/);
  assert.match(html, /Par étapes/);
  assert.doesNotMatch(html, /<img|<b>Un/);
});

test('the installed web app matches collected postings on the device', async () => {
  const urls = [];
  const state = studyState({ cards: [reviewedCard('First sign of dementia?', 'Memory loss.', 'Gero', 'Dementia', 1)] });
  const job = (id, title, lat, lon, about) => ({ title, org: 'Clinic', location: 'Ottawa (ON)', pay: 'Salary $28.00 hourly', url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/' + id, lat, lon, about });
  const file = { v: 1, at: Date.now(), points: { 'ottawa, on': { lat: 45.42, lon: -75.69 } }, jobs: [
    job(1, 'personal support worker', 45.40, -75.70, 'Tasks: Launder clothing'),
    job(2, 'personal support worker', 45.41, -75.70, 'Target audience: Elderly'),
    job(3, 'registered nurse', 45.41, -75.70, 'Elderly'),
    job(4, 'personal support worker', 43.65, -79.38, 'Elderly')
  ] };
  const ctx = loadStudyCtx(state, {
    location: { protocol: 'https:', origin: 'https://example.test' }, navigator: {},
    fetch: async u => { urls.push(String(u)); if (/raw\.githubusercontent\.com/.test(u)) return { ok: true, json: async () => file }; throw new Error('blocked'); }
  });
  await ctx.SFJobs.seekDailyJobs(true);
  assert.equal(state.briefing.daily.status, 'ok');
  assert.deepEqual([...state.briefing.daily.items].map(j => j.url.split('/').pop()), ['2', '1']);
  assert.match(ctx.briefingHomeHTML(), /older adults/);
  const asked = urls.find(u => /raw\.githubusercontent/.test(u));
  assert.doesNotMatch(asked, /ottawa|dementia/i);
  assert.ok(!urls.some(u => /allorigins|corsproxy/.test(u)));
  file.jobs = [job(4, 'personal support worker', 43.65, -79.38, '')];
  state.briefing.daily = null;
  await ctx.SFJobs.seekDailyJobs(true);
  assert.equal(state.briefing.daily.status, 'uncovered');
});

test('the job collector reuses known postings and leaves private details out', async () => {
  const { collect, loadParsers, employerLabel, dutiesOnly } = await import('../scripts/collect-jobs.mjs');
  assert.equal(employerLabel('Marie Tremblay'), 'Private employer');
  assert.equal(employerLabel('Bayanihan Home Care Inc.'), 'Bayanihan Home Care Inc.');
  assert.doesNotMatch(dutiesOnly('Tasks: ' + 'Provide companionship. '.repeat(6) + 'Call 613-555-0100 or a@b.ca. Location Vanier , ON K1L 6P2'), /613|a@b|K1L/);
  const article = id => `<article id="article-${id}"><a href="/jobsearch/jobposting/${id}"><span class="noctitle">tutor</span><li class="business">Learning Centre</li><li class="location">Ottawa (ON)</li><li class="salary">Salary $28.00 hourly</li></a></article>`;
  const asked = [];
  const get = async url => {
    asked.push(url);
    if (/suggest/.test(url)) return JSON.stringify({ response: { docs: [{ latitude: '45.42', longitude: '-75.69', city_id: '1' }] } });
    if (/jobposting\//.test(url)) return '<main>job posting Tasks: ' + 'Teach maths. '.repeat(50) + '</main>';
    return article(11) + article(12);
  };
  const previous = { points: {}, jobs: [{ url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/11', title: 'tutor', about: 'kept', seen: Date.now() }] };
  const { ok, data } = await collect({ get, parsers: loadParsers(), previous, cities: ['Ottawa, ON'], roles: ['tutor'] });
  assert.equal(ok, true);
  assert.equal(data.jobs.length, 2);
  assert.equal(data.jobs.find(j => /11$/.test(j.url)).about, 'kept');
  assert.ok(!asked.some(u => /jobposting\/11/.test(u)));
  const down = await collect({ get: async () => '', parsers: loadParsers(), previous, cities: ['Ottawa, ON'], roles: ['tutor'] });
  assert.equal(down.ok, false);
});

// ---------- Changes nobody listed in advance ----------
const dayPlus = (d, n) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8) + n)).toISOString().slice(0, 10);
const seeded = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

test('discover: a kind of record the code has never heard of is found and shown', () => {
  const { state, shift, disc } = makeShift({ day: '2027-03-01' });
  // Nothing in the app mentions guitar.
  state.guitarPractice = Array.from({ length: 20 }, (_, i) => ({ id: 'g' + i, date: dayPlus('2027-03-01', -20 + i), song: 'x' }));
  for (let i = 0; i < 9; i++) state.guitarPractice.push({ id: 'h' + i, date: '2027-03-01' });
  const f = disc.find().find(o => o.form === 'record');
  assert.match(f.title, /9 guitar practice/);
  const shown = Object.values(shift.today()).filter(Boolean);
  assert.ok(shown.some(o => /guitar practice/.test(o.title)), JSON.stringify(shown));
});

test('discover: two things that go together are found, and coincidence is not', () => {
  const run = (linked, rnd) => {
    const { state, disc } = makeShift({ day: '2027-06-01' });
    state.runs = []; state.sketches = []; state.calls = [];
    for (let i = 150; i > 0; i--) {
      const d = dayPlus('2027-06-01', -i), a = rnd() < 0.45;
      if (a) state.runs.push({ d });
      if (rnd() < (linked ? (a ? 0.85 : 0.2) : 0.45)) state.sketches.push({ d });
      if (rnd() < 0.5) state.calls.push({ d });
    }
    return disc.find().filter(o => o.form === 'link' || o.form === 'weekday' || o.form === 'more');
  };
  assert.match(run(true, seeded(3)).find(o => o.form === 'link').title, /Runs and sketches go together|Sketches and runs go together/);
  let wrong = 0;
  for (let i = 1; i <= 60; i++) wrong += run(false, seeded(i * 97)).length;
  assert.ok(wrong <= 2, `${wrong} false patterns in 60 random histories`);
});

test('discover: subjects come from the writing itself', () => {
  const j = [];
  for (let i = 0; i < 30; i++) j.push(said('Quiet shift and then dinner, number ' + i + '.', dayPlus('2027-06-01', -200 + i * 5)));
  for (let i = 0; i < 6; i++) j.push(said('Spent an hour on pottery and the glaze came out blue, round ' + i + '.', dayPlus('2027-06-01', -14 + i * 2)));
  const { disc } = makeShift({ day: '2027-06-01', journal: j });
  assert.ok(disc.find().some(o => o.form === 'topic' && /pottery|glaze/.test(o.title)));
  const sad = j.concat(said('Pottery reminds me that my friend died.', '2027-05-01'));
  assert.equal(makeShift({ day: '2027-06-01', journal: sad }).disc.find().some(o => /pottery/i.test(o.title + o.body)), false);
});

test('discover: something new is tied back to an old entry', () => {
  const j = Array.from({ length: 25 }, (_, i) => said('Ordinary evening number ' + i + ' with the usual bus ride.', dayPlus('2027-06-01', -300 + i * 9)));
  j.push(said('I keep wondering why kidneys regulate potassium so tightly.', '2027-01-15'));
  const { state, disc } = makeShift({ day: '2027-06-01', journal: j });
  state.lib = [{ id: 'n1', title: 'How kidneys handle potassium', ts: Date.parse('2027-05-30T12:00:00') }];
  const t = disc.find().find(o => o.form === 'thread');
  assert.match(t.body, /wondering why kidneys/);
  assert.match(t.why, /How kidneys handle potassium/);
});

test('discover: money, settings and secrets are never looked at', () => {
  const { state, disc } = makeShift({ day: '2027-06-01' });
  const rows = Array.from({ length: 30 }, (_, i) => ({ d: dayPlus('2027-06-01', -i) }));
  Object.assign(state, { finance: { tx: rows }, sec: { log: rows }, vaultItems: rows, tokenUse: rows });
  state.plan.events = rows;
  assert.deepEqual(Array.from(disc.collect()), []);
});

test('discover: changes can land on Home, its heading, or the page they are about', () => {
  const places = {};
  for (let k = 0; k < 24; k++) {
    const day = dayPlus('2027-01-05', k * 11), { state, shift } = makeShift({ day });
    state.books = [{ id: 'b', title: 'x', log: Array.from({ length: 20 }, (_, i) => ({ d: dayPlus(day, -60 - i) })).concat({ d: day }) }];
    Object.entries(shift.today()).forEach(([slot, o]) => { if (o) places[slot + (o.at && slot === 'page' ? ':' + o.at : '')] = 1; });
  }
  assert.ok(places.word && places.title && places['page:read/books'], JSON.stringify(places));
  const { state, shift, ctx } = makeShift({ day: '2027-02-01' });
  state.mind.shift = { now: { d: '2027-02-01', page: { key: 'k', kind: 'idea', title: 'Hello', body: 'There', over: 'X', at: 'mind/words', slots: ['page'] } } };
  let html = '';
  const v = { insertAdjacentHTML: (_, h) => { html += h; } };
  ctx.document.documentElement = { className: '' };
  shift.place(v, 'read/books');
  assert.equal(html, '');
  ctx.document.documentElement.className = 'wordhunt-lock';
  shift.place(v, 'mind/words');
  assert.equal(html, '', 'Never in the middle of a session');
  ctx.document.documentElement.className = '';
  shift.place(v, 'mind/words');
  assert.match(html, /Hello/);
});

test('discover: one reaction reaches everything on the same subject, and other parts can teach it', () => {
  const { shift, state } = makeShift({ day: '2027-02-01' });
  state.mind.shift = { now: { d: '2027-02-01', word: { key: 'k', kind: 'idea', about: ['pottery'], title: 'T', body: 'B', over: 'X', slots: ['word'] } } };
  shift.react('word', true);
  assert.ok(state.mind.shift.taste['~pottery'] > 0 && state.mind.shift.taste.idea > 0);
  shift.learn(['Kidneys'], -1);
  shift.learn(['Kidneys'], -1);
  assert.ok(state.mind.shift.taste['~kidneys'] < -0.3);
  assert.match(shift.tasteNote(), /turned down: kidneys/);
  assert.doesNotThrow(() => { shift.learn(null, 1); shift.learn(['x'], NaN); });
});

test('discover: an AI may invent anything, but not facts, names or quotes', async () => {
  const j = [said('I finally played the piano piece for Sarah and it went well.', '2027-01-20'), said('Bought 3 ferns for the window today.', '2027-01-25'), said('The bus was late and I read the whole way.', '2027-01-28'), said('Found a quiet table in the library.', '2027-01-30')];
  const { shift, disc, ctx } = makeShift({ day: '2027-02-01', journal: j });
  const ev = disc.evidence(), at = re => ev.findIndex(e => re.test(e.t)) + 1;
  const ok = x => disc.check({ changes: [Object.assign({ place: 'word', label: 'Tonight', body: 'Something about it.', about: [] }, x)] }, ev).length === 1;
  assert.equal(ok({ title: 'Three ferns and a piano', body: 'Play for the 3 ferns tonight.', from: [at(/ferns/), at(/piano/)] }), true);
  assert.equal(ok({ title: 'Your 5 ferns', from: [at(/ferns/)] }), false, 'wrong number');
  assert.equal(ok({ title: 'Call back', body: 'Ask what Marcus thought of it.', from: [at(/piano/)] }), false, 'invented name');
  assert.equal(ok({ title: 'You said', body: '“I will become a pianist”', from: [at(/piano/)] }), false, 'invented quote');
  assert.equal(ok({ title: 'Anything', from: [] }), false, 'no record behind it');
  assert.equal(ok({ title: 'Anything', from: [99] }), false);
  assert.equal(ok({ title: 'Remember', body: 'The day someone died.', from: [at(/piano/)] }), false, 'loss');
  assert.equal(ok({ title: 'A heading that is far too long to fit where the date normally sits', body: '', place: 'title', from: [at(/piano/)] }), false);
  assert.equal(ok({ title: 'Fern evening', body: '', place: 'title', from: [at(/ferns/)] }), true);
  [null, {}, { changes: 'x' }, { changes: [null, 5, { title: 4 }] }].forEach(r => assert.equal(disc.check(r, ev).length, 0));
  let calls = 0, sent = '';
  ctx.hasAI = () => true;
  ctx.navigator = { onLine: true };
  ctx.askGemini = async p => { calls++; sent = p; return { data: { changes: [{ place: 'title', label: 'x', title: 'Fern evening', body: '', about: ['ferns'], from: [at(/ferns/)] }, { place: 'journal/write', label: 'Encore', title: 'Play it once more', body: 'For the ferns this time.', about: ['piano'], from: [at(/piano/)] }] } }; };
  assert.equal(await disc.think(), 2);
  assert.equal(await disc.think(), 0, 'Once a day');
  assert.equal(calls, 1);
  assert.ok(sent.length < 5900, 'prompt ' + sent.length);
  const now = shift.today();
  assert.ok([now.title && now.title.title, now.page && now.page.title].some(t => t === 'Fern evening' || t === 'Play it once more'), JSON.stringify(now));
});

test('discover: a long prompt keeps its instructions, private entries stay out of it', async () => {
  const j = Array.from({ length: 300 }, (_, i) => said(('Long entry ' + i + ' about the clinic and the river walk. ').repeat(12), dayPlus('2027-02-01', -300 + i)));
  j.push(said('My uncle died and I cannot sleep.', '2027-01-15'));
  const { disc, ctx } = makeShift({ day: '2027-02-01', journal: j });
  let sent = '';
  ctx.hasAI = () => true; ctx.navigator = { onLine: true };
  ctx.askGemini = async p => { sent = p; throw new Error('OFFLINE'); };
  assert.equal(await disc.think(), 0);
  assert.ok(sent.length > 2000 && sent.length < 5900, String(sent.length));
  assert.match(sent, /"changes"/);
  assert.doesNotMatch(sent, /uncle/);
});

test('discover: a busy year stays varied, mostly normal, and quick', () => {
  const rnd = seeded(11), start = '2027-01-01', made = makeShift({ day: start }), { state, shift, disc } = made;
  const subjects = ['pottery kiln', 'river swim', 'chess opening', 'violin scales', 'garden tomatoes', 'french novel'];
  state.cards = Array.from({ length: 3000 }, (_, i) => ({ id: 'c' + i, front: 'Card ' + i, back: 'b', timeHist: [] }));
  state.books = [{ id: 'b', title: 'Middlemarch', log: [] }]; state.sessions = []; state.problems = { hist: [] };
  const titles = [], forms = {}; let changed = 0, slow = 0;
  for (let i = 0; i < 365; i++) {
    const d = dayPlus(start, i), subj = subjects[Math.floor(i / 61) % 6];
    if (rnd() < 0.6) state.mind.rev[d] = 5 + Math.floor(rnd() * 40);
    if (rnd() < 0.4) state.mind.journal.push({ id: 'y' + i, d, txt: `Thinking about ${subj} after clinic. Rain ${i}.` });
    if (rnd() < 0.3) state.books[0].log.push({ d, p: 10, m: 20 });
    if (rnd() < 0.3) state.problems.hist.push({ ts: Date.parse(d + 'T12:00:00'), ok: true, track: rnd() < 0.5 ? 'math' : 'chem' });
    made.setDay(d); state.t = i + 1;
    const t0 = Date.now(); const now = Object.values(shift.today()).filter(Boolean); slow = Math.max(slow, Date.now() - t0);
    if (now.length) changed++;
    now.forEach(o => { titles.push(o.title); forms[o.kind] = (forms[o.kind] || 0) + 1; });
  }
  assert.ok(changed >= 30 && changed <= 220, 'days changed ' + changed);
  assert.ok(new Set(titles).size >= titles.length * 0.7);
  assert.ok(slow < 400, 'slowest day ' + slow);
});

/** One device: its own storage, talking to the GitHub stand-in that the devices share. */
function sharedDevice(hub, state) {
  const disk = new Map(), local = new Map();
  const ctx = vm.createContext({
    console, URL, Blob, Response, TextEncoder, TextDecoder, CompressionStream, DecompressionStream, crypto: webcryptoForShared, atob, btoa,
    S: state, fetch: hub.fetch, toast() {}, render() {}, esc: String, val: () => '', ACTIONS: {},
    localStorage: { getItem: k => local.has(k) ? local.get(k) : null, setItem: (k, v) => local.set(k, String(v)), removeItem: k => local.delete(k) },
    tget: async k => structuredClone(disk.get(k)), tput: async (k, v) => { disk.set(k, structuredClone(v)); },
    SFStorage: { tgetPages: async id => disk.get('p' + id), tputPages: async (id, p) => { disk.set('p' + id, p); } }
  });
  ctx.window = ctx;
  const src = fs.readFileSync(path.join(root, 'js/01b-tts-words-i18n.js'), 'utf8');
  vm.runInContext(src.slice(src.indexOf('async function encryptBackup'), src.indexOf('// ==================== UNIFIED ANKI')), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/35-shared-sync.js'), 'utf8'), ctx);
  const sync = () => ctx.SFShared.round({
    force: true,
    mergeState: (theirs, was) => {
      const mine = ctx.S, newer = mine.t >= theirs.t ? mine : theirs;
      ctx.S = ctx.SFShared.mergeInto(structuredClone(newer), mine, theirs, was);
    },
    exportState: () => ctx.S
  });
  return { ctx, disk, sync, api: ctx.SFShared, edit(t, fn) { fn(ctx.S); ctx.S.t = t; } };
}
const { webcrypto: webcryptoForShared } = await import('node:crypto');
function fakeGitHub({ isPrivate = true } = {}) {
  const files = new Map();
  let n = 0;
  const reply = (status, body) => ({ status, ok: status < 300, json: async () => body, text: async () => body });
  return {
    files, puts: 0,
    fetch: async function (url, o = {}) {
      const p = decodeURIComponent(new URL(url).pathname);
      if (o.headers.Authorization !== 'Bearer key') return reply(401, {});
      if (p === '/repos/me/data') return reply(200, { private: isPrivate });
      const blob = p.match(/git\/blobs\/(.+)$/);
      if (blob) return reply(200, [...files.values()].find(f => f.sha === blob[1]).text);
      const name = decodeURIComponent(p.split('/contents/')[1] || '');
      if (o.method === 'PUT') {
        const b = JSON.parse(o.body), old = files.get(name);
        if ((old ? old.sha : undefined) !== b.sha) return reply(409, {});
        files.set(name, { sha: 'sha' + (++n), text: Buffer.from(b.content, 'base64').toString() });
        return reply(200, { content: { sha: 'sha' + n } });
      }
      const inDir = [...files].filter(([k]) => name ? k.startsWith(name + '/') : !k.includes('/'));
      return reply(200, inDir.map(([k, f]) => ({ name: k.split('/').pop(), sha: f.sha })));
    }
  };
}
const sharedCard = (id, over = {}) => ({ id, q: 'Q ' + id, a: 'A', reps: 0, int: 0, due: 0, ...over });
const sharedState = (t, cards = []) => ({ t, cards, lib: [], plan: { goals: [] }, mind: { journal: [], photos: [] } });

test('shared data: a review, an edit and a deletion on different devices all survive', async () => {
  const hub = fakeGitHub(), day = 864e5, now = Date.now();
  const mac = sharedDevice(hub, sharedState(100, ['a', 'b', 'c', 'd'].map(id => sharedCard(id))));
  await mac.api.connect({ r: 'https://github.com/me/data', k: 'key' });
  await mac.sync();
  // The phone is newer and nearly empty, and must still take what the Mac has.
  const phone = sharedDevice(hub, sharedState(999, [sharedCard('p')]));
  await phone.api.connect(phone.api.readCode(mac.api.code()));
  await phone.sync();
  assert.deepEqual([...phone.ctx.S.cards.map(c => c.id)].sort(), ['a', 'b', 'c', 'd', 'p']);
  await mac.sync();

  phone.edit(2000, s => {
    Object.assign(s.cards.find(c => c.id === 'a'), { reps: 1, int: 3, due: now + 3 * day });
    s.cards = s.cards.filter(c => c.id !== 'b');
    Object.assign(s.cards.find(c => c.id === 'd'), { reps: 1, int: 1, due: now + day });
  });
  // The Mac was offline: it saves later, without having seen the phone's changes.
  mac.edit(3000, s => {
    s.cards.find(c => c.id === 'c').q = 'Reworded';
    Object.assign(s.cards.find(c => c.id === 'd'), { reps: 1, int: 1, due: now - 5 * day });
    s.mind.journal.push({ id: 'j', x: 'From the Mac' });
  });
  await phone.sync(); await mac.sync(); await phone.sync();
  for (const d of [mac, phone]) {
    const by = id => d.ctx.S.cards.find(c => c.id === id);
    assert.equal(by('a').reps, 1, 'the review on the phone is kept');
    assert.equal(by('b'), undefined, 'the deleted card stays deleted');
    assert.equal(by('c').q, 'Reworded');
    assert.equal(by('d').due, now + day, 'the later review wins');
    assert.equal(d.ctx.S.mind.journal[0].x, 'From the Mac');
  }
});

test('shared data: imported files travel, and the repository only holds sealed text', async () => {
  const hub = fakeGitHub();
  const mac = sharedDevice(hub, sharedState(1, [sharedCard('secret-card')]));
  mac.ctx.S.lib = [{ id: 'd1', title: 'Renal' }];
  mac.disk.set('pd1', ['page about nephrons']); mac.disk.set('d1_raw', new Uint8Array([1, 2, 3]).buffer);
  await mac.api.connect({ r: 'me/data', k: 'key' });
  await mac.sync(); await mac.api.syncFiles();
  const ipad = sharedDevice(hub, sharedState(1));
  await ipad.api.connect(ipad.api.readCode(mac.api.code()));
  await ipad.sync(); await ipad.api.syncFiles();
  assert.equal(ipad.disk.get('pd1')[0], 'page about nephrons');
  assert.deepEqual([...new Uint8Array(ipad.disk.get('d1_raw'))], [1, 2, 3]);
  const stored = [...hub.files.values()].map(f => f.text).join('');
  assert.ok(!/nephrons|secret-card|Renal/.test(stored));
});

test('shared data: refuses a public repository, a bad code, and passing on a data loss', async () => {
  const open = sharedDevice(fakeGitHub({ isPrivate: false }), sharedState(1));
  await assert.rejects(open.api.connect({ r: 'me/data', k: 'key' }), /public/);
  assert.equal(open.api.on(), false);
  assert.equal(open.api.readCode('SF1-nonsense'), null);

  const hub = fakeGitHub();
  const mac = sharedDevice(hub, sharedState(1, Array.from({ length: 30 }, (_, i) => sharedCard('c' + i))));
  await mac.api.connect({ r: 'me/data', k: 'key' });
  await mac.sync();
  mac.edit(5, s => { s.cards = []; });
  await assert.rejects(mac.sync(), /lost data/);
  await mac.sync();
  assert.equal(mac.ctx.S.cards.length, 30);
});

test('shared data: ratings reach the other device, both sides add up, and one taken back stays gone', async () => {
  const hub = fakeGitHub(), boot = fs.readFileSync(path.join(root, 'js/08b-sync-boot.js'), 'utf8');
  const start = boot.indexOf('function merge(a,b){'), mergeSrc = boot.slice(start, boot.indexOf('\n}\n', start) + 2);
  const make = t => {
    const st = Object.assign(sharedState(t), { brain: {}, problems: { qaDb: [{ id: 'q1', q: 'Why?', a: TWO.short }] } });
    const d = sharedDevice(hub, st);
    Object.assign(d.ctx, { today: () => '2026-12-25', save: () => { d.ctx.S.t++; } });
    vm.runInContext(fs.readFileSync(path.join(root, 'js/35-answer-feedback.js'), 'utf8') + '\n' + mergeSrc, d.ctx);
    // The same steps as sharedSync in js/08b-sync-boot.js, with the app's own merge.
    d.go = () => d.api.round({
      force: true,
      mergeState: (theirs, was) => { const mine = d.ctx.S; d.ctx.S = d.api.mergeInto(d.ctx.merge(mine, theirs), mine, theirs, was); },
      exportState: () => d.ctx.S
    });
    d.fb = d.ctx.SFFeedback;
    d.log = () => [...d.ctx.S.brain.answerFeedback.log.map(e => e.i)].sort();
    d.lead = () => { const r = Object.fromEntries(d.fb.rank('explain', ['cardiology'], ['short', 'steps']).map(x => [x.f, x.v])); return r.steps - r.short; };
    return d;
  };
  const mac = make(100), phone = make(100), plain = mac.lead();
  await mac.api.connect({ r: 'me/data', k: 'key' });
  await mac.go();
  await phone.api.connect(phone.api.readCode(mac.api.code()));
  await phone.go();

  // The phone rates and picks; the Mac rates something else before it has seen that.
  const item = phone.ctx.S.problems.qaDb[0], opts = () => answer({ text: item.a, onPick: t => { item.a = t; item.f = 'steps'; }, onRate: r => { item.rate = r; } });
  phone.fb.bar('t', opts());
  await phone.fb.rate('t', 'bad');
  phone.fb.pick('t', phone.fb.bar('t', opts()).indexOf('In steps') < phone.fb.bar('t', opts()).indexOf('data-v="b"') ? 'a' : 'b');
  mac.fb.bar('m', answer({ id: 'm1', surface: 'recap', topics: [] }));
  await mac.fb.rate('m', 'good');
  mac.ctx.S.t += 5000;
  await phone.go(); await mac.go(); await phone.go();
  assert.equal(mac.log().length, 3);
  assert.deepEqual(mac.log(), phone.log());
  assert.ok(mac.lead() > plain, 'The Mac learned from the rating given on the phone');
  assert.equal(mac.lead(), phone.lead());
  assert.equal(mac.ctx.S.problems.qaDb[0].rate, 'bad', 'The rated answer is marked on the Mac too');
  assert.equal(mac.ctx.S.problems.qaDb[0].a, TWO.steps);

  // Taken back on the phone after the Mac already has it.
  assert.equal(phone.fb.undo('t'), true);
  await phone.go(); await mac.go(); await phone.go();
  assert.equal(mac.log().length, 1);
  assert.deepEqual(mac.log(), phone.log());
  assert.equal(mac.lead(), phone.lead());
  assert.doesNotMatch([...hub.files.values()].map(f => f.text).join(''), /cardiology|answerFeedback/, 'Only sealed text leaves the device');
});

// ---------- the realistic body, its mechanisms, and the other models ----------
async function makeBodyCtx(extra = {}) {
  const ctx = makeBrowserCtx(Object.assign({
    screen: { width: 1440, height: 900 }, performance, navigator: { onLine: true }, Uint8Array, Uint16Array, Uint32Array, Int8Array, Float32Array,
    document: { addEventListener() {}, createElement: () => ({ style: {}, getContext: () => null }) },
    fetch: async f => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')), text: async () => fs.readFileSync(path.join(root, f), 'utf8') })
  }, extra));
  ['js/40-body-atlas.js', 'js/43-mechanisms.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx));
  await ctx.SFBody.manifest();
  await ctx.SFMech.load();
  return ctx;
}
const bodyCtx = makeBodyCtx();

test('every written mechanism names a real source and only uses things the body can show', async () => {
  const { SFMech } = await bodyCtx;
  assert.ok(SFMech.all.length >= 165, 'only ' + SFMech.all.length + ' mechanisms');
  const ids = new Set();
  SFMech.all.forEach(m => {
    assert.ok(!ids.has(m.id), 'two mechanisms called ' + m.id);
    ids.add(m.id);
    assert.deepEqual([...SFMech.check(m)], [], m.id);
    assert.ok(m.steps.length >= 3, m.id + ' has too few steps');
    m.steps.forEach(s => assert.ok(s.t && s.x && s.v, m.id + ' has an empty step'));
    assert.ok(m.signs.length && m.care, m.id + ' lacks signs or care');
    assert.ok(m.src.t, m.id + ' names no source');
    assert.match(SFMech.srcUrl(m.src.code), /^https:\/\/(www\.ncbi\.nlm\.nih\.gov\/books\/NBK\d+|medlineplus\.gov\/)/, m.id);
  });
  Object.keys(SFMech.SYS).forEach(sys => assert.ok(SFMech.all.filter(m => m.sys === sys).length >= 5, 'too few for ' + sys));
});

test('every place a mechanism can name exists in the scanned body', async () => {
  const { SFMech, SFBody } = await bodyCtx;
  assert.ok(SFBody.parts.length > 2000);
  Object.keys(SFMech.T).forEach(t => {
    assert.ok(SFMech.partsOf(t).length, 'no body part for ' + t);
    // places on the brain's surface are read off the loaded mesh, so only the app itself can check those
    if (!(SFMech.T[t][2] && SFMech.T[t][2].out)) assert.ok([...SFMech.spot(t).p].every(Number.isFinite), 'no position for ' + t);
  });
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'models/body/manifest.json'), 'utf8'));
  Object.entries(manifest.chunks).forEach(([k, c]) => assert.equal(fs.statSync(path.join(root, `models/body/${k}.bin`)).size, c.bytes, k + ' does not match the manifest'));
});

test('conditions are found by name, by ear and in everyday words, and never invented', async () => {
  const { SFMech } = await bodyCtx;
  const first = q => (SFMech.search(q, 6)[0] || {}).name || '';
  [['hart atack', /^Heart attack/], ['neumonia', /neumonia/i], ['siroses', /irrhosis/], ['kidny stone', /^Kidney stones/], ['sickel cell', /^Sickle cell/],
    ['strep throat', /^Streptococcal Pharyngitis/], ['pink eye', /^Conjunctivitis/], ['broken hip', /^Hip Fracture/], ["athlete's foot", /^Tinea Pedis/], ['stomach flu', /^Viral Gastroenteritis/],
    ['brain abscess', /^Brain Abscess/], ['ibs', /^Irritable Bowel/], ['asthma', /^Asthma/], ['glaucoma', /glaucoma/i]
  ].forEach(([q, want]) => assert.match(first(q), want, q));
  assert.equal(SFMech.search('xyzzy', 6).length, 0);
  assert.equal(SFMech.search('', 6).length, 0);
  assert.ok(SFMech.refs.length > 3700);
  assert.equal(new Set(SFMech.refs.map(r => r.code)).size, SFMech.refs.length);
  SFMech.refs.forEach(r => assert.ok(/^NBK\d+$/.test(r.code) && r.t, 'bad entry ' + JSON.stringify(r)));
});

test('a mechanism written by the AI is cut down to what the body can show', async () => {
  const reply = { data: { sys: 'made-up', care: 'Rest.', steps: [
    { t: 'Germs arrive', x: 'They stick to the wall.', v: 'tube airway germs=9 sparkle=1' },
    { t: 'The organ swells', x: 'Fluid leaks out.', v: 'on lungs unicorn; edema lungs .7; edema unicorn 1' },
    { t: '', x: 'No title', v: 'on heart' }], signs: [{ at: 'moon', t: 'Cough' }] } };
  const ctx = await makeBodyCtx({ hasAI: () => true, askGemini: async () => reply });
  const ref = ctx.SFMech.refs.find(r => /^Pertussis/.test(r.t)), m = await ctx.SFMech.make(ref);
  assert.equal(m.ai, true);
  assert.equal(m.sys, '');
  assert.equal(m.steps.length, 2);
  assert.deepEqual(Object.keys(m.steps[0].c.p), ['germs']);
  assert.ok(m.steps[0].c.p.germs <= 1.5);
  assert.deepEqual([...m.steps[1].c.on], ['lungs']);
  assert.equal(m.signs[0].at, 'whole');
  const none = await makeBodyCtx({ hasAI: () => false });
  await assert.rejects(none.SFMech.make(ref), /NO_AI/);
  assert.match(fs.readFileSync(path.join(root, 'js/44-body-view.js'), 'utf8'), /Written by your AI, not checked by a person/);
});

test('a looked-up mechanism feeds the topic list and the next-step suggestions', () => {
  const ctx = makeBrowserCtx({ S: { bodySeen: [{ t: 'Kidney stones', ts: Date.now() }] } });
  vm.runInContext(fs.readFileSync(path.join(root, 'js/29-study-topics.js'), 'utf8'), ctx);
  assert.ok(ctx.SFTopics.terms().some(t => /kidney/.test(t.term || t)));
  assert.match(fs.readFileSync(path.join(root, 'js/44-body-view.js'), 'utf8'), /SFBus\.emit\('mechanism:opened'/);
});

test('the physics and engineering models obey the physics', () => {
  const ctx = makeBrowserCtx({ document: { addEventListener() {} }, SFBody: { phone: () => false } });
  ['js/45-real-stage.js', 'js/46-real-chemistry.js', 'js/47-real-physics.js', 'js/48-real-engineering.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx));
  const { phys, chem, eng } = ctx.SFReal;
  // projectile: range in still vacuum from the muzzle height, and shorter through air
  Object.assign(phys.D, { elev: 40, v0: 18, air: 'no' });
  const free = phys.flight();
  phys.D.air = 'yes';
  const drag = phys.flight();
  const rangeOf = f => { const p = f.p || f.path || f; const e = p[p.length - 1]; return Array.isArray(e) ? e[0] : e.x; };
  assert.ok(rangeOf(drag) < rangeOf(free), 'air must shorten the flight');
  assert.ok(Math.abs(rangeOf(free) - 18 * 18 * Math.sin(80 * Math.PI / 180) / 9.81) < 3, 'range ' + rangeOf(free));
  // water waves 1 cm deep: 8 a second are about 3 cm long
  assert.ok(Math.abs(2 * Math.PI / phys.waveK(8) - 0.031) < 0.002);
  // each element has as many electrons as protons
  [1, 2, 6, 11, 17, 20].forEach(z => assert.equal(chem.subshells(z).reduce((a, s) => a + s.e, 0), z));
  // bridge: forces balance at every joint without a support, and the load arrives at the supports
  const r = eng.solveTruss(20, 12), sum = r.N.map(() => [0, 0]);
  r.m.forEach(([i, j], k) => {
    const dx = r.N[j][0] - r.N[i][0], dy = r.N[j][1] - r.N[i][1], L = Math.hypot(dx, dy);
    sum[i][0] += r.f[k] * dx / L; sum[i][1] += r.f[k] * dy / L; sum[j][0] -= r.f[k] * dx / L; sum[j][1] -= r.f[k] * dy / L;
  });
  r.N.forEach((p, i) => { if (p[1] > 0) assert.ok(Math.hypot(...sum[i]) < 1e-6, 'top joint ' + i + ' does not balance'); });
  const carried = -(sum[0][1] + sum[eng.BR.n][1]), self = 9.81 * 24 / 2;
  assert.ok(Math.abs(Math.abs(carried) - (20 * 9.81 / 2 + self - self / eng.BR.n)) < 0.01, 'supports carry ' + carried);
  r.m.forEach(([, , type], k) => { if (type === 'b') assert.ok(r.f[k] > 0, 'bottom chord is stretched'); if (type === 't') assert.ok(r.f[k] < 0, 'top chord is squeezed'); });
  // Saturn V: three stages add up to a little over 12 km/s
  const total = eng.STG.reduce((a, s) => a + eng.dv(s), 0) / 1000;
  assert.ok(total > 11.5 && total < 13, 'total ' + total);
});

test('the 3D code, its files and its credits are in the installed app, one stage at a time', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const files = fs.readdirSync(path.join(root, 'js')).filter(f => /^4[0-8]-/.test(f)).sort();
  assert.equal(files.length, 9);
  let last = -1;
  files.forEach(f => {
    const at = html.indexOf(`js/${f}"`);
    assert.ok(at > last, f + ' is missing from index.html or out of order');
    last = at;
    assert.ok(sw.includes(`./js/${f}`), f + ' is not saved for offline use');
  });
  const rule = new RegExp(sw.match(/if \(\/(\\\/models.+)\/\.test\(url\.pathname\)\)/)[1]);
  fs.readdirSync(path.join(root, 'models/real')).forEach(f => assert.match('/study-forge/models/real/' + f, rule));
  assert.match('/study-forge/models/body/muscle.bin', rule);
  assert.match(fs.readFileSync(path.join(root, 'js/44-body-view.js'), 'utf8'), /BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4\.0 International/);
  const stage = fs.readFileSync(path.join(root, 'js/45-real-stage.js'), 'utf8');
  // the desktop app blocks fetch() on in-memory files, so models must read their pictures as plain images
  assert.match(stage, /q\.textureLoader=new THREE\.TextureLoader/);
  assert.equal((stage.match(/new THREE\.GLTFLoader\(\)/g) || []).length, 1);
  const calls = [], ctx = makeBrowserCtx({ SFBodyView: { unmount: () => calls.push('body off') }, SFReal: { unmount: () => calls.push('models off'), mount: () => calls.push('models on') } });
  vm.runInContext(extractFunction('js/04b-3d-labs-pdf.js', 'mount3D') + ';' + extractFunction('js/04b-3d-labs-pdf.js', 'unmount3D') + ';mount3D({});unmount3D();', ctx);
  assert.deepEqual(calls, ['body off', 'models on', 'body off', 'models off']);
});
