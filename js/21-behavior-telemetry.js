// ==================== PRIVACY-FIRST BEHAVIOR TELEMETRY COLLECTOR ====================
// Aggregates implicit & cross-section signals (latency z-score, self-correction effort,
// structured error taxonomy, fatigue/decay curves, reader dwell, quiz/match misses,
// and problem-to-card bridges). Raw keystrokes & drafts stay strictly ephemeral in RAM.
window.SFBehavior = (() => {
  const MAX_LAT_KEYS = 32;
  const MAX_LAT_SAMPLES = 15;
  const MAX_MISSED_IDS = 100;
  const MAX_TOPIC_KEYS = 40;
  const MAX_DENSE_KEYS = 60;

  // Strictly ephemeral RAM-only trackers (NEVER persisted to localStorage or IndexedDB)
  const _ephemeral = {
    cardEditRevs: 0,
    lastAnsLen: 0,
    sessionStartTs: Date.now(),
    pageEnterTs: Date.now(),
    lastDocPage: '',
    scrollVel: 0,
    lastScrollTs: 0,
    lastTrackError: { track: '', ts: 0 },
    activeDecisionId: ''
  };

  let _busWired = false;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
  const round4 = v => Math.round((Number.isFinite(v) ? v : 0) * 10000) / 10000;

  function isLocked() {
    return typeof S !== 'undefined' && S && S.sec && (S.sec.lockdown || S.sec.fullFreeze);
  }

  function defaultState() {
    return {
      ver: 1,
      totalEvents: 0,
      latReservoirs: {},
      effort: {
        totalReviews: 0,
        fragileCount: 0,
        revisedCount: 0,
        cardEdits: 0,
        whyCount: 0,
        whyDepthEma: 0
      },
      errorTags: {
        inversion: 0,
        numeric_miss: 0,
        cloze_gap: 0,
        omission: 0,
        byTopic: {}
      },
      fatigueBuckets: {
        b0_10: { ok: 0, n: 0 },
        b10_25: { ok: 0, n: 0 },
        b25_45: { ok: 0, n: 0 },
        b45p: { ok: 0, n: 0 }
      },
      dwell: {
        totalSec: 0,
        revisits: 0,
        densePages: {},
        pageVisits: {}
      },
      missedTestIds: [],
      missedHits: {},
      wrongPicks: {},
      unitDifficulty: {},
      coErrors: {}
    };
  }

  function ensureState() {
    if (typeof S === 'undefined' || !S) return defaultState();
    S.brain = S.brain && typeof S.brain === 'object' ? S.brain : {};
    const cur = S.brain.behavior;
    if (!cur || typeof cur !== 'object') {
      S.brain.behavior = defaultState();
      return S.brain.behavior;
    }
    const base = defaultState();
    cur.ver = 1;
    cur.totalEvents = Math.max(0, Number(cur.totalEvents) || 0);
    cur.latReservoirs = cur.latReservoirs && typeof cur.latReservoirs === 'object' ? cur.latReservoirs : {};
    cur.effort = Object.assign(base.effort, cur.effort || {});
    cur.errorTags = Object.assign(base.errorTags, cur.errorTags || {});
    cur.errorTags.byTopic = cur.errorTags.byTopic && typeof cur.errorTags.byTopic === 'object' ? cur.errorTags.byTopic : {};
    cur.fatigueBuckets = Object.assign(base.fatigueBuckets, cur.fatigueBuckets || {});
    cur.dwell = Object.assign(base.dwell, cur.dwell || {});
    cur.dwell.densePages = cur.dwell.densePages && typeof cur.dwell.densePages === 'object' ? cur.dwell.densePages : {};
    cur.dwell.pageVisits = cur.dwell.pageVisits && typeof cur.dwell.pageVisits === 'object' ? cur.dwell.pageVisits : {};
    cur.missedTestIds = Array.isArray(cur.missedTestIds) ? cur.missedTestIds : [];
    cur.missedHits = cur.missedHits && typeof cur.missedHits === 'object' ? cur.missedHits : {};
    cur.wrongPicks = cur.wrongPicks && typeof cur.wrongPicks === 'object' ? cur.wrongPicks : {};
    cur.unitDifficulty = cur.unitDifficulty && typeof cur.unitDifficulty === 'object' ? cur.unitDifficulty : {};
    cur.coErrors = cur.coErrors && typeof cur.coErrors === 'object' ? cur.coErrors : {};
    return cur;
  }

  function trimMap(obj, maxKeys, scoreFn) {
    const keys = Object.keys(obj || {});
    if (keys.length <= maxKeys) return;
    keys.sort((a, b) => scoreFn(obj[a]) - scoreFn(obj[b]))
      .slice(0, keys.length - maxKeys)
      .forEach(k => delete obj[k]);
  }

  function noteAnswerInput(len) {
    const l = Math.max(0, Number(len) || 0);
    if (l < _ephemeral.lastAnsLen) _ephemeral.cardEditRevs += 1;
    _ephemeral.lastAnsLen = l;
  }

  function consumeCardEffort() {
    const revs = _ephemeral.cardEditRevs;
    _ephemeral.cardEditRevs = 0;
    _ephemeral.lastAnsLen = 0;
    return { revisions: revs, edited: revs > 0 };
  }

  function median(arr) {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function computeLatencyZ(key, secSpent) {
    const b = ensureState();
    const k = String(key || 'General').slice(0, 40);
    const sec = clamp(Number(secSpent) || 0, 0.4, 180);
    const arr = Array.isArray(b.latReservoirs[k]) ? b.latReservoirs[k] : [];
    let med = sec, zScore = 0;
    if (arr.length >= 3) {
      med = median(arr) || 6;
      const absDevs = arr.map(v => Math.abs(v - med));
      const mad = Math.max(1.2, median(absDevs) * 1.4826);
      zScore = round4((sec - med) / mad);
    }
    arr.push(round4(sec));
    if (arr.length > MAX_LAT_SAMPLES) arr.shift();
    b.latReservoirs[k] = arr;
    trimMap(b.latReservoirs, MAX_LAT_KEYS, v => (Array.isArray(v) ? v.length : 0));
    const fragile = sec > 4 && zScore > 1.25;
    return { median: round4(med), zScore, fragile };
  }

  function fatigueBucketKey(elapsedMin) {
    if (elapsedMin < 10) return 'b0_10';
    if (elapsedMin < 25) return 'b10_25';
    if (elapsedMin < 45) return 'b25_45';
    return 'b45p';
  }

  function bumpUnitDifficulty(track, unit, delta) {
    const b = ensureState();
    const trk = String(track || 'general').trim() || 'general';
    const un = String(unit || 'general').trim() || 'general';
    const key = `${trk}::${un}`.toLowerCase().slice(0, 64);
    const prev = b.unitDifficulty[key] || { score: 0, ts: Date.now(), track: trk, unit: un };
    prev.score = round4(clamp(prev.score + delta, 0, 10));
    prev.ts = Date.now();
    b.unitDifficulty[key] = prev;
    trimMap(b.unitDifficulty, MAX_TOPIC_KEYS, v => (v && v.score) || 0);
  }

  function recordReview(meta = {}) {
    if (isLocked()) return null;
    const b = ensureState();
    const eff = consumeCardEffort();
    const q = Math.max(0, Math.min(3, Number(meta.q) || 0));
    const sec = Number(meta.sec) || 0;
    const course = String(meta.course || 'General');
    const angle = String(meta.angle || '');
    const key = angle ? `${course}:${angle}` : course;
    const latInfo = sec > 0 ? computeLatencyZ(key, sec) : { median: 0, zScore: 0, fragile: false };
    const fragile = q >= 2 && latInfo.fragile;

    b.totalEvents += 1;
    b.effort.totalReviews += 1;
    if (fragile) b.effort.fragileCount += 1;
    if (eff.edited) b.effort.revisedCount += 1;
    const whyW = Math.max(0, Number(meta.whyWords) || 0);
    if (whyW > 0) {
      b.effort.whyCount += 1;
      b.effort.whyDepthEma = round4(b.effort.whyDepthEma * 0.85 + Math.min(30, whyW) * 0.15);
    }

    const elapsedMin = Math.max(0, (Date.now() - _ephemeral.sessionStartTs) / 60000);
    const bk = fatigueBucketKey(elapsedMin);
    const bucket = b.fatigueBuckets[bk] || { ok: 0, n: 0 };
    bucket.n += 1;
    if (q >= 2 && !fragile) bucket.ok += 1;
    b.fatigueBuckets[bk] = bucket;

    if (meta.cardId && q >= 2 && !fragile) {
      const id = String(meta.cardId);
      b.missedHits[id] = (b.missedHits[id] || 0) + 1;
      if (b.missedHits[id] >= 2) {
        b.missedTestIds = b.missedTestIds.filter(x => x !== id);
        delete b.missedHits[id];
      }
    }
    if (q === 0 || fragile) bumpUnitDifficulty(course, meta.unit || 'Unit 1', q === 0 ? 1.5 : 0.6);
    else if (q >= 2) bumpUnitDifficulty(course, meta.unit || 'Unit 1', -0.4);

    if (typeof save === 'function') save();
    return Object.assign({}, latInfo, { fragile, revisions: eff.revisions });
  }

  function recordDiagnostic(diag = {}) {
    if (isLocked()) return null;
    const b = ensureState();
    const tags = [];
    const inv = Array.isArray(diag.inversions) ? diag.inversions : [];
    const nums = Array.isArray(diag.missedNums) ? diag.missedNums : [];
    const missingCount = Math.max(0, Number(diag.missingCount) || 0);
    if (inv.length) { b.errorTags.inversion += 1; tags.push('inversion'); }
    if (nums.length) { b.errorTags.numeric_miss += 1; tags.push('numeric_miss'); }
    if (diag.isCloze && missingCount > 0) { b.errorTags.cloze_gap += 1; tags.push('cloze_gap'); }
    else if (missingCount >= 2) { b.errorTags.omission += 1; tags.push('omission'); }

    if (tags.length) {
      const tk = String(diag.course || 'General').slice(0, 36);
      const tObj = b.errorTags.byTopic[tk] || { inversion: 0, numeric_miss: 0, cloze_gap: 0, omission: 0 };
      tags.forEach(t => { tObj[t] = (tObj[t] || 0) + 1; });
      b.errorTags.byTopic[tk] = tObj;
      trimMap(b.errorTags.byTopic, MAX_TOPIC_KEYS, v => (v.inversion || 0) + (v.numeric_miss || 0) + (v.cloze_gap || 0) + (v.omission || 0));
      bumpUnitDifficulty(diag.course || 'General', diag.unit || 'Unit 1', inv.length ? 1.8 : 0.9);
      if (typeof window !== 'undefined' && window.SFNoteEngine && SFNoteEngine.reweightFromDiagnostics) {
        SFNoteEngine.reweightFromDiagnostics(tags, 'diagnostic');
      }
      if (typeof save === 'function') save();
    }
    return tags;
  }

  function recordReaderDwell(meta = {}) {
    if (isLocked()) return;
    const b = ensureState();
    const docId = String(meta.docId || '').slice(0, 24);
    const page = Math.max(1, +meta.page || 1);
    const key = docId ? `${docId}:${page}` : '';
    const dwellSec = clamp(Number(meta.dwellSec) || 0, 0, 600);
    if (dwellSec > 0) b.dwell.totalSec = round4(b.dwell.totalSec + dwellSec);
    if (key) {
      const prevVisits = b.dwell.pageVisits[key] || 0;
      if (prevVisits >= 1) b.dwell.revisits += 1;
      b.dwell.pageVisits[key] = prevVisits + 1;
      trimMap(b.dwell.pageVisits, MAX_DENSE_KEYS, v => v || 0);
      if ((+meta.density || 0) >= 2) {
        b.dwell.densePages[key] = Math.min(99, (b.dwell.densePages[key] || 0) + 1);
        trimMap(b.dwell.densePages, MAX_DENSE_KEYS, v => v || 0);
      }
    }
    const now = Date.now();
    const dt = Math.max(0.2, (now - _ephemeral.lastScrollTs) / 1000);
    _ephemeral.scrollVel = clamp(1 / dt, 0, 5);
    _ephemeral.lastScrollTs = now;
    _ephemeral.pageEnterTs = now;
    _ephemeral.lastDocPage = key;
  }

  function recordTestMiss(meta = {}) {
    if (isLocked()) return;
    const b = ensureState();
    const id = String(meta.cardId || '').trim();
    if (!id) return;
    b.totalEvents += 1;
    if (!b.missedTestIds.includes(id)) {
      b.missedTestIds.unshift(id);
      if (b.missedTestIds.length > MAX_MISSED_IDS) b.missedTestIds = b.missedTestIds.slice(0, MAX_MISSED_IDS);
    }
    b.missedHits[id] = 0;
    const wrong = String(meta.chosenWrong || '').trim().slice(0, 140);
    if (wrong) {
      const list = Array.isArray(b.wrongPicks[id]) ? b.wrongPicks[id] : [];
      if (!list.includes(wrong)) list.unshift(wrong);
      b.wrongPicks[id] = list.slice(0, 4);
      trimMap(b.wrongPicks, MAX_MISSED_IDS, v => Array.isArray(v) ? v.length : 0);
    }
    bumpUnitDifficulty(meta.course || 'General', meta.unit || 'Unit 1', meta.mode === 'match' ? 0.9 : 1.3);
    if (typeof save === 'function') save();
  }

  function recordTestHit(cardId) {
    if (isLocked() || !cardId) return;
    const b = ensureState();
    const id = String(cardId);
    if (!b.missedTestIds.includes(id)) return;
    b.missedHits[id] = (b.missedHits[id] || 0) + 1;
    if (b.missedHits[id] >= 2) {
      b.missedTestIds = b.missedTestIds.filter(x => x !== id);
      delete b.missedHits[id];
      if (typeof save === 'function') save();
    }
  }

  function recordProblemSignal(meta = {}) {
    if (isLocked()) return;
    const b = ensureState();
    const trk = String(meta.track || '').trim();
    const un = String(meta.unit || 'General').trim();
    if (!trk) return;
    b.totalEvents += 1;
    if (meta.kind === 'qa' || meta.ok === false) {
      bumpUnitDifficulty(trk, un, meta.kind === 'qa' ? 1.1 : 1.4);
      const now = Date.now();
      if (_ephemeral.lastTrackError.track && _ephemeral.lastTrackError.track !== trk && (now - _ephemeral.lastTrackError.ts) < 6 * 3600 * 1000) {
        const pair = [_ephemeral.lastTrackError.track, trk].sort().join('::');
        b.coErrors[pair] = (b.coErrors[pair] || 0) + 1;
        trimMap(b.coErrors, MAX_TOPIC_KEYS, v => v || 0);
      }
      _ephemeral.lastTrackError = { track: trk, ts: now };
      if (typeof save === 'function') save();
    } else if (meta.ok === true) {
      bumpUnitDifficulty(trk, un, -0.35);
    }
  }

  function getSessionFatigue() {
    const b = ensureState();
    const elapsedMin = Math.max(0, (Date.now() - _ephemeral.sessionStartTs) / 60000);
    const bk = fatigueBucketKey(elapsedMin);
    const cur = b.fatigueBuckets[bk] || { ok: 0, n: 0 };
    const base = b.fatigueBuckets.b0_10 || { ok: 0, n: 0 };
    const curAcc = cur.n >= 3 ? cur.ok / cur.n : 0.78;
    const baseAcc = base.n >= 3 ? base.ok / base.n : 0.82;
    const drop = Math.max(0, baseAcc - curAcc);
    const timeLoad = clamp(elapsedMin / 65, 0, 0.7);
    const fatigueIndex = round4(clamp(timeLoad * 0.65 + drop * 1.1, 0, 1));
    return { elapsedMin: Math.round(elapsedMin), accRatio: round4(curAcc), fatigueIndex };
  }

  function getTopicDifficulty(course, unit) {
    const b = ensureState();
    const k = `${String(course || 'general').trim()}::${String(unit || 'general').trim()}`.toLowerCase().slice(0, 64);
    const entry = b.unitDifficulty[k];
    if (!entry) return 0;
    const ageDays = Math.max(0, (Date.now() - (+entry.ts || 0)) / 864e5);
    return round4(entry.score * Math.exp(-ageDays / 14));
  }

  function getFeatureVector() {
    const b = ensureState();
    const rev = Math.max(1, b.effort.totalReviews || 0);
    const eSum = Math.max(1, (b.errorTags.inversion || 0) + (b.errorTags.numeric_miss || 0) + (b.errorTags.cloze_gap || 0) + (b.errorTags.omission || 0));
    const fat = getSessionFatigue();
    const diffVals = Object.values(b.unitDifficulty || {}).map(x => (+x.score || 0) / 10);
    const topicUrg = diffVals.length ? clamp(diffVals.reduce((s, v) => s + v, 0) / diffVals.length, 0, 1) : 0;
    const visits = Math.max(1, Object.values(b.dwell.pageVisits || {}).reduce((s, v) => s + (+v || 0), 0));
    return [
      round4(clamp((b.effort.fragileCount || 0) / rev, 0, 1)),
      round4(clamp((b.effort.revisedCount || 0) / rev, 0, 1)),
      round4(clamp((b.effort.whyDepthEma || 0) / 25, 0, 1)),
      round4(clamp((b.errorTags.inversion || 0) / eSum, 0, 1)),
      round4(clamp((b.errorTags.numeric_miss || 0) / eSum, 0, 1)),
      round4(clamp((b.errorTags.omission || 0) / eSum, 0, 1)),
      fat.fatigueIndex,
      round4(clamp(_ephemeral.scrollVel / 5, 0, 1)),
      round4(clamp((b.missedTestIds || []).length / 25, 0, 1)),
      round4(topicUrg),
      round4(clamp(1 - (b.effort.fragileCount || 0) / rev, 0, 1)),
      round4(clamp((b.dwell.revisits || 0) / visits, 0, 1))
    ];
  }

  function getErrorQueueItems() {
    const b = ensureState();
    if (!b.missedTestIds.length || typeof allTestModules !== 'function') return [];
    const byId = new Map();
    allTestModules().forEach(m => (m.items || []).forEach(it => { if (it && it.id) byId.set(it.id, it); }));
    return b.missedTestIds.map(id => byId.get(id)).filter(Boolean);
  }

  function getSmartDistractors(card, pool, allItems) {
    const b = ensureState();
    const out = [];
    const push = txt => {
      const s = String(txt || '').trim();
      if (s && s !== card.back && !out.includes(s) && out.length < 3) out.push(s);
    };
    const pastWrong = (b.wrongPicks && card.id && Array.isArray(b.wrongPicks[card.id])) ? b.wrongPicks[card.id] : [];
    pastWrong.forEach(push);
    const missedSet = new Set(b.missedTestIds || []);
    (allItems || []).filter(x => x && x.id !== card.id && missedSet.has(x.id) && x.course === card.course).forEach(x => push(x.back));
    (pool || []).filter(x => x && x.id !== card.id).forEach(x => push(x.back));
    (allItems || []).filter(x => x && x.id !== card.id).forEach(x => push(x.back));
    return out;
  }

  function getCorrelatedWeakTrack(currentTrack) {
    const b = ensureState();
    let bestTrack = '', bestScore = 0;
    Object.entries(b.coErrors || {}).forEach(([pair, cnt]) => {
      const [a, c] = pair.split('::');
      if (a === currentTrack && c && cnt > bestScore) { bestScore = cnt; bestTrack = c; }
      else if (c === currentTrack && a && cnt > bestScore) { bestScore = cnt; bestTrack = a; }
    });
    return bestTrack;
  }

  function computePriorityScore(item, signals) {
    const b = ensureState();
    let lapseRisk = 0.35;
    if (item && /leech|due|card/i.test(`${item.id || ''} ${item.source || ''}`)) {
      lapseRisk += clamp(((signals && signals.highLapses) || 0) / 10, 0, 0.45);
      lapseRisk += clamp((b.effort.fragileCount || 0) / Math.max(5, b.effort.totalReviews || 1) * 0.35, 0, 0.35);
    }
    if (item && /problem|qa/i.test(`${item.id || ''} ${item.source || ''}`)) {
      lapseRisk += clamp((b.missedTestIds || []).length / 20, 0, 0.3);
    }
    let urgency = 1.0;
    if (item && /exam/i.test(item.id || '')) urgency = 2.4;
    else if (signals && signals.examPace && signals.examPace.daysLeft != null) {
      urgency = signals.examPace.daysLeft <= 2 ? 1.9 : signals.examPace.daysLeft <= 7 ? 1.4 : 1.05;
    }
    return round4(lapseRisk * urgency);
  }

  function mergeRemote(localBeh, remoteBeh) {
    const a = localBeh && typeof localBeh === 'object' ? localBeh : defaultState();
    const c = remoteBeh && typeof remoteBeh === 'object' ? remoteBeh : defaultState();
    const m = defaultState();
    m.totalEvents = Math.max(+a.totalEvents || 0, +c.totalEvents || 0);
    // Merge effort using max for monotonic counters and average for EMAs
    ['totalReviews', 'fragileCount', 'revisedCount', 'cardEdits', 'whyCount'].forEach(k => {
      m.effort[k] = Math.max(+(a.effort && a.effort[k]) || 0, +(c.effort && c.effort[k]) || 0);
    });
    m.effort.whyDepthEma = round4((((+(a.effort && a.effort.whyDepthEma)) || 0) + ((+(c.effort && c.effort.whyDepthEma)) || 0)) / 2);
    // Merge errorTags
    ['inversion', 'numeric_miss', 'cloze_gap', 'omission'].forEach(k => {
      m.errorTags[k] = Math.max(+(a.errorTags && a.errorTags[k]) || 0, +(c.errorTags && c.errorTags[k]) || 0);
    });
    const allTopics = new Set([...Object.keys((a.errorTags && a.errorTags.byTopic) || {}), ...Object.keys((c.errorTags && c.errorTags.byTopic) || {})]);
    allTopics.forEach(tk => {
      const ta = (a.errorTags && a.errorTags.byTopic && a.errorTags.byTopic[tk]) || {};
      const tc = (c.errorTags && c.errorTags.byTopic && c.errorTags.byTopic[tk]) || {};
      m.errorTags.byTopic[tk] = {
        inversion: Math.max(+ta.inversion || 0, +tc.inversion || 0),
        numeric_miss: Math.max(+ta.numeric_miss || 0, +tc.numeric_miss || 0),
        cloze_gap: Math.max(+ta.cloze_gap || 0, +tc.cloze_gap || 0),
        omission: Math.max(+ta.omission || 0, +tc.omission || 0)
      };
    });
    // Merge fatigue buckets
    ['b0_10', 'b10_25', 'b25_45', 'b45p'].forEach(k => {
      const fa = (a.fatigueBuckets && a.fatigueBuckets[k]) || { ok: 0, n: 0 };
      const fc = (c.fatigueBuckets && c.fatigueBuckets[k]) || { ok: 0, n: 0 };
      m.fatigueBuckets[k] = { ok: Math.max(+fa.ok || 0, +fc.ok || 0), n: Math.max(+fa.n || 0, +fc.n || 0) };
    });
    // Union missedTestIds & wrongPicks
    m.missedTestIds = [...new Set([...(a.missedTestIds || []), ...(c.missedTestIds || [])])].slice(0, MAX_MISSED_IDS);
    const wpKeys = new Set([...Object.keys(a.wrongPicks || {}), ...Object.keys(c.wrongPicks || {})]);
    wpKeys.forEach(k => {
      m.wrongPicks[k] = [...new Set([...((a.wrongPicks && a.wrongPicks[k]) || []), ...((c.wrongPicks && c.wrongPicks[k]) || [])])].slice(0, 4);
    });
    // Merge unitDifficulty keeping highest decayed difficulty
    const udKeys = new Set([...Object.keys(a.unitDifficulty || {}), ...Object.keys(c.unitDifficulty || {})]);
    udKeys.forEach(k => {
      const ua = a.unitDifficulty && a.unitDifficulty[k];
      const uc = c.unitDifficulty && c.unitDifficulty[k];
      m.unitDifficulty[k] = (ua && uc) ? ((ua.score >= uc.score) ? ua : uc) : (ua || uc);
    });
    // Merge coErrors
    const ceKeys = new Set([...Object.keys(a.coErrors || {}), ...Object.keys(c.coErrors || {})]);
    ceKeys.forEach(k => { m.coErrors[k] = Math.max(+(a.coErrors && a.coErrors[k]) || 0, +(c.coErrors && c.coErrors[k]) || 0); });
    // Merge dwell & latReservoirs
    m.dwell.totalSec = round4(Math.max(+(a.dwell && a.dwell.totalSec) || 0, +(c.dwell && c.dwell.totalSec) || 0));
    m.dwell.revisits = Math.max(+(a.dwell && a.dwell.revisits) || 0, +(c.dwell && c.dwell.revisits) || 0);
    m.dwell.densePages = Object.assign({}, (c.dwell && c.dwell.densePages) || {}, (a.dwell && a.dwell.densePages) || {});
    m.dwell.pageVisits = Object.assign({}, (c.dwell && c.dwell.pageVisits) || {}, (a.dwell && a.dwell.pageVisits) || {});
    m.latReservoirs = Object.assign({}, c.latReservoirs || {}, a.latReservoirs || {});
    return m;
  }

  function getActiveFailureTags(topic) {
    const b = ensureState();
    const src = (topic && b.errorTags.byTopic && b.errorTags.byTopic[String(topic).slice(0, 36)]) || b.errorTags;
    const keys = ['inversion', 'numeric_miss', 'cloze_gap', 'omission'];
    return keys
      .map(k => ({ tag: k, count: +src[k] || +b.errorTags[k] || 0 }))
      .filter(x => x.count > 0)
      .sort((a, b2) => b2.count - a.count)
      .map(x => x.tag);
  }

  function ensureLedger() {
    if (typeof S === 'undefined' || !S) return [];
    S.brain = S.brain && typeof S.brain === 'object' ? S.brain : {};
    if (!Array.isArray(S.brain.decisionLedger)) S.brain.decisionLedger = [];
    return S.brain.decisionLedger;
  }

  function normalizeSearchCtx(raw) {
    const c = raw && typeof raw === 'object' ? raw : {};
    return {
      query: String(c.query || '').trim().slice(0, 140),
      intentTag: String(c.intentTag || 'none').slice(0, 40),
      failureTagsUsed: Array.isArray(c.failureTagsUsed) ? c.failureTagsUsed.slice(0, 6).map(String) : [],
      evidenceCoverage: round4(clamp(Number(c.evidenceCoverage) || 0, 0, 1)),
      conflictsCount: Math.max(0, Math.round(Number(c.conflictsCount) || 0))
    };
  }

  function recordDecisionRun(input = {}) {
    if (isLocked()) return null;
    const ledger = ensureLedger();
    const cw = input.criteriaWeights && typeof input.criteriaWeights === 'object' ? input.criteriaWeights : {};
    const entry = {
      id: 'dl_' + Math.random().toString(36).slice(2, 10),
      ts: Date.now(),
      section: String(input.section || 'study').slice(0, 24),
      topic: String(input.topic || 'General').slice(0, 48),
      predictedScore: round4(clamp(Number(input.predictedScore) || 0.5, 0, 1)),
      matrix_context: {
        optionId: String(input.optionId || ''),
        criteriaWeights: {
          impact: round4(clamp(Number(cw.impact) || 0.35, 0, 1)),
          urgency: round4(clamp(Number(cw.urgency) || 0.30, 0, 1)),
          effort: round4(clamp(Number(cw.effort) || 0.15, 0, 1)),
          risk: round4(clamp(Number(cw.risk) || 0.20, 0, 1))
        },
        estEffortMin: Math.max(1, Math.round(Number(input.estEffortMin) || 15)),
        confidence: String(input.confidence || 'Med'),
        blockers: Array.isArray(input.blockers) ? input.blockers.slice(0, 6).map(String) : []
      },
      search_context: normalizeSearchCtx(input.searchCtx),
      outcome_delta: null
    };
    ledger.push(entry);
    if (ledger.length > 500) ledger.splice(0, ledger.length - 500);
    _ephemeral.activeDecisionId = entry.id;
    if (typeof save === 'function') save();
    return entry;
  }

  function recordSearchRun(searchCtx, optionId) {
    if (isLocked()) return null;
    const ledger = ensureLedger();
    const sc = normalizeSearchCtx(searchCtx);
    const oid = String(optionId || '');
    if (oid) {
      for (let i = ledger.length - 1; i >= Math.max(0, ledger.length - 25); i--) {
        if (ledger[i] && ledger[i].matrix_context && ledger[i].matrix_context.optionId === oid && !ledger[i].outcome_delta) {
          ledger[i].search_context = sc;
          if (typeof save === 'function') save();
          return ledger[i];
        }
      }
    }
    const entry = {
      id: 'dl_' + Math.random().toString(36).slice(2, 10),
      ts: Date.now(),
      section: 'plan',
      topic: sc.query.slice(0, 48) || 'Search',
      predictedScore: 0.5,
      matrix_context: {
        optionId: oid,
        criteriaWeights: { impact: 0.35, urgency: 0.30, effort: 0.15, risk: 0.20 },
        estEffortMin: 15,
        confidence: sc.evidenceCoverage >= 0.65 && !sc.conflictsCount ? 'High' : sc.evidenceCoverage >= 0.35 ? 'Med' : 'Low',
        blockers: sc.conflictsCount ? [`${sc.conflictsCount} source conflict`] : []
      },
      search_context: sc,
      outcome_delta: null
    };
    ledger.push(entry);
    if (ledger.length > 500) ledger.splice(0, ledger.length - 500);
    if (typeof save === 'function') save();
    return entry;
  }

  function resolveActiveDecisionOutcome(outcome = {}) {
    if (isLocked()) return null;
    const ledger = ensureLedger();
    let target = null;
    if (outcome.decisionId) {
      target = ledger.find(x => x && x.id === outcome.decisionId) || null;
    } else if (_ephemeral.activeDecisionId) {
      target = ledger.find(x => x && x.id === _ephemeral.activeDecisionId) || null;
    }
    if (!target) return null;
    const actualSecSpent = round4(clamp(Number(outcome.actualSecSpent) || 0, 0, 7200));
    const recallOrPass = !!outcome.recallOrPass;
    const postMortemTag = String(outcome.postMortemTag || (recallOrPass ? 'confirmed' : 'gap_exposed')).slice(0, 40);
    target.outcome_delta = { actualSecSpent, recallOrPass, postMortemTag };
    const actualOutcome = recallOrPass ? 1.0 : 0.25;
    if (!outcome.keepActive) _ephemeral.activeDecisionId = '';
    if (typeof window !== 'undefined' && window.SFBrain && typeof SFBrain.learnFromDecisionOutcome === 'function') {
      try { SFBrain.learnFromDecisionOutcome(target); } catch (_) {}
    }
    if (typeof window !== 'undefined' && window.SFBus && SFBus.emit) {
      SFBus.emit('decision:outcome', {
        optionId: target.matrix_context.optionId,
        actualOutcome,
        delta: round4(actualOutcome - target.predictedScore),
        section: target.section
      });
    }
    if (typeof save === 'function') save();
    return target;
  }

  function exportTrainingJSONL() {
    const lines = [];
    const countsByKind = { decision_contract: 0, card_behavior: 0, neural_replay: 0 };
    const ledger = ensureLedger();
    ledger.slice(-500).forEach(rec => {
      if (!rec) return;
      lines.push(JSON.stringify({
        kind: 'decision_contract',
        ts: rec.ts || Date.now(),
        predictedScore: rec.predictedScore,
        matrix_context: rec.matrix_context,
        search_context: rec.search_context,
        outcome_delta: rec.outcome_delta
      }));
      countsByKind.decision_contract++;
    });
    const behVec = getFeatureVector();
    const activeTags = getActiveFailureTags();
    const cards = (typeof S !== 'undefined' && Array.isArray(S.cards)) ? S.cards.slice(-500) : [];
    cards.forEach(c => {
      if (!c) return;
      lines.push(JSON.stringify({
        kind: 'card_behavior',
        course: String(c.course || c.deck || 'General').slice(0, 40),
        unit: String(c.unit || 'Unit 1').slice(0, 40),
        genAngle: c.genAngle || 'standard',
        reps: +c.reps || 0,
        lapses: +c.lapses || 0,
        leech: !!c.leech,
        avgSec: +c.avgSec || 0,
        behaviorVec: behVec,
        activeErrorTags: activeTags
      }));
      countsByKind.card_behavior++;
    });
    if (typeof window !== 'undefined' && window.SFNeuralNet && SFNeuralNet.exportHeavyState) {
      const hv = SFNeuralNet.exportHeavyState();
      ((hv && hv.replayBuffer) || []).forEach(sp => {
        if (!sp) return;
        lines.push(JSON.stringify({
          kind: 'neural_replay',
          section: sp.section,
          stratum: sp.stratum,
          x: sp.x,
          targetIdx: sp.targetIdx,
          recallY: sp.recallY,
          latY: sp.latY,
          reward: sp.reward
        }));
        countsByKind.neural_replay++;
      });
    }
    if (!lines.length) {
      lines.push(JSON.stringify({
        kind: 'behavior_snapshot',
        ts: Date.now(),
        behaviorVec: behVec,
        activeErrorTags: activeTags
      }));
    }
    return { jsonl: lines.join('\n'), count: lines.length, countsByKind };
  }

  // An outcome only counts for the suggestion it answers. Opening a book and
  // then reviewing a card says nothing about the book.
  const DECISION_WINDOW_MS = 2 * 3600e3;
  function resolveDecisionFor(matches, outcome) {
    const id = _ephemeral.activeDecisionId;
    const run = id && ensureLedger().find(x => x && x.id === id);
    if (!run) return;
    if (Date.now() - run.ts > DECISION_WINDOW_MS) { _ephemeral.activeDecisionId = ''; return; }
    if (matches(run)) resolveActiveDecisionOutcome(outcome);
  }
  const optionIs = re => run => re.test(run.matrix_context.optionId);

  function initBus() {
    if (_busWired || typeof window === 'undefined' || !window.SFBus || !SFBus.on) return;
    _busWired = true;
    SFBus.on('card:reviewed', p => {
      if (!p) return;
      const res = recordReview(p);
      resolveDecisionFor(run => ['study', 'notes', 'test'].includes(run.section), {
        actualSecSpent: +p.sec || 0,
        recallOrPass: (+p.q || 0) >= 2 && !(res && res.fragile),
        postMortemTag: res && res.fragile ? 'fragile_recall' : (+p.q || 0) === 0 ? 'lapse' : 'recalled'
      });
    });
    SFBus.on('card:diagnostic', p => { if (p) recordDiagnostic(p); });
    SFBus.on('card:edited', () => { if (!isLocked()) { const b = ensureState(); b.effort.cardEdits += 1; } });
    SFBus.on('reader:dwell', p => { if (p) recordReaderDwell(p); });
    SFBus.on('test:item-missed', p => { if (p) recordTestMiss(p); });
    SFBus.on('test:item-hit', p => { if (p && p.cardId) recordTestHit(p.cardId); });
    SFBus.on('problem:solved', p => {
      if (!p) return;
      recordProblemSignal(Object.assign({ kind: 'attempt' }, p));
      resolveDecisionFor(run => run.section === 'problems', {
        actualSecSpent: +p.sec || 0,
        recallOrPass: p.ok !== false,
        postMortemTag: p.ok === false ? 'problem_miss' : 'problem_solved'
      });
    });
    const followed = { recallOrPass: true, postMortemTag: 'followed_through' };
    SFBus.on('journal:saved', () => resolveDecisionFor(optionIs(/^auto-journal/), followed));
    // Removing a book or goal also emits an update, so check it is still there.
    SFBus.on('book:updated', p => { if (p && p.title) resolveDecisionFor(optionIs(/^auto-book-/), followed); });
    SFBus.on('reader:dwell', () => resolveDecisionFor(optionIs(/^auto-doc-/), followed));
    SFBus.on('goal:updated', p => {
      const kept = p && p.id && ((S.plan && S.plan.goals) || []).some(g => g && g.id === p.id);
      if (kept) resolveDecisionFor(run => run.matrix_context.optionId === 'auto-goal-' + p.id, followed);
    });
    SFBus.on('focus:completed', () => resolveDecisionFor(optionIs(/^auto-(?:focus|fatigue)/), followed));
    SFBus.on('problem:question', p => { if (p) recordProblemSignal(Object.assign({ kind: 'qa', ok: false }, p)); });
  }

  initBus();

  return {
    ensureState,
    noteAnswerInput,
    consumeCardEffort,
    computeLatencyZ,
    recordReview,
    recordDiagnostic,
    recordReaderDwell,
    recordTestMiss,
    recordTestHit,
    recordProblemSignal,
    getSessionFatigue,
    getTopicDifficulty,
    getFeatureVector,
    getErrorQueueItems,
    getSmartDistractors,
    getCorrelatedWeakTrack,
    computePriorityScore,
    getActiveFailureTags,
    recordDecisionRun,
    recordSearchRun,
    resolveActiveDecisionOutcome,
    exportTrainingJSONL,
    getActiveDecisionId: () => _ephemeral.activeDecisionId,
    getScrollVelocity: () => _ephemeral.scrollVel,
    mergeRemote
  };
})();
