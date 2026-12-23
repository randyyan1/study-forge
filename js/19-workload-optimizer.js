// ==================== HARDWARE-ADAPTIVE WORKLOAD & CPU OPTIMIZER ====================
// Separates heavy CPU tasks (matrix scoring, research synthesis, neural training, 10k-card indexing)
// onto a reusable idle-terminated Blob Web Worker / adaptive frame-sliced queue, while coalescing
// lightweight cross-section SFBus transmissions and memoizing hot reads for Mac/desktop vs phone.
window.SFWorkload = (() => {
  const WORKER_SRC = `
    self.onmessage = function(e) {
      const msg = e.data || {};
      const t0 = performance.now();
      let result = null;
      try {
        if (msg.kind === 'scoreCandidates') {
          const items = Array.isArray(msg.items) ? msg.items : [];
          const weights = msg.weights || {};
          result = items.map(it => {
            const base = Number(it.base) || 0;
            const urgency = Number(it.urgency) || 0;
            const affinity = Number(weights[it.section] || 0);
            return Object.assign({}, it, { score: +(base + urgency * 0.65 + affinity * 0.8).toFixed(4) });
          }).sort((a, b) => b.score - a.score);
        } else if (msg.kind === 'neuralStep') {
          const { net, x, targetIdx, lr, l2, gradScale } = msg;
          const H = net.b1.length, I = x.length, O = net.b2.length;
          const h = new Array(H);
          for (let j = 0; j < H; j++) {
            let s = net.b1[j];
            const row = net.W1[j];
            for (let i = 0; i < I; i++) s += row[i] * x[i];
            h[j] = Math.tanh(s);
          }
          const logits = new Array(O);
          let maxL = -Infinity;
          for (let k = 0; k < O; k++) {
            let s = net.b2[k];
            const row = net.W2[k];
            for (let j = 0; j < H; j++) s += row[j] * h[j];
            logits[k] = s;
            if (s > maxL) maxL = s;
          }
          let sumE = 0;
          const probs = new Array(O);
          for (let k = 0; k < O; k++) { probs[k] = Math.exp(logits[k] - maxL); sumE += probs[k]; }
          for (let k = 0; k < O; k++) probs[k] /= (sumE || 1);
          const clamp = v => Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
          const round4 = v => Math.round((Number.isFinite(v) ? v : 0) * 10000) / 10000;
          const dLog = new Array(O);
          const scale = Number.isFinite(gradScale) ? gradScale : 1;
          for (let k = 0; k < O; k++) dLog[k] = clamp((probs[k] - (k === targetIdx ? 1 : 0)) * scale);
          const dH = new Array(H).fill(0);
          const W2 = net.W2.map((row, k) => row.map((w, j) => {
            dH[j] += w * dLog[k];
            const nw = w - lr * (dLog[k] * h[j] + l2 * w);
            return round4(nw);
          }));
          const b2 = net.b2.map((b, k) => round4(b - lr * dLog[k]));
          const W1 = net.W1.map((row, j) => {
            const dh = clamp(dH[j] * (1 - h[j] * h[j]));
            return row.map((w, i) => round4(w - lr * (dh * x[i] + l2 * w)));
          });
          const b1 = net.b1.map((b, j) => {
            const dh = clamp(dH[j] * (1 - h[j] * h[j]));
            return round4(b - lr * dh);
          });
          const loss = -Math.log(Math.max(1e-6, probs[targetIdx] || 1e-6));
          result = { W1, b1, W2, b2, loss, probs };
        } else if (msg.kind === 'indexCards') {
          const cards = Array.isArray(msg.cards) ? msg.cards : [];
          const now = Number(msg.now) || Date.now();
          let due = 0, leech = 0;
          const byDeck = {};
          for (let i = 0; i < cards.length; i++) {
            const c = cards[i] || {};
            const dk = c.course || c.deck || 'General';
            byDeck[dk] = (byDeck[dk] || 0) + 1;
            if ((Number(c.due) || 0) <= now) due++;
            if (c.leech || (Number(c.lapses) || 0) >= 4) leech++;
          }
          result = { total: cards.length, due, leech, deckCount: Object.keys(byDeck).length, byDeck };
        } else if (msg.kind === 'textStats') {
          const txt = String((msg.payload && msg.payload.text) || msg.text || '');
          const words = txt.trim() ? txt.trim().split(/\\s+/).length : 0;
          const sentences = (txt.match(/[.!?]+/g) || []).length;
          const uniq = new Set(txt.toLowerCase().match(/[a-zà-ÿ]{3,}/g) || []).size;
          result = { words, sentences, uniq, chars: txt.length };
        }
      } catch (err) {
        self.postMessage({ id: msg.id, error: String((err && err.message) || err), ms: performance.now() - t0 });
        return;
      }
      self.postMessage({ id: msg.id, result, ms: performance.now() - t0 });
    };
  `;

  function detectProfile(env) {
    const nav = env && env.navigator ? env.navigator : (typeof navigator !== 'undefined' ? navigator : {});
    const ua = String(nav.userAgent || '');
    const cores = Math.max(1, Number(nav.hardwareConcurrency) || 4);
    const memGb = Math.max(1, Number(nav.deviceMemory) || (cores >= 8 ? 8 : 4));
    const saveData = !!(nav.connection && nav.connection.saveData);
    let coarse = false;
    try {
      if (env && typeof env.coarsePointer === 'boolean') coarse = env.coarsePointer;
      else if (typeof matchMedia === 'function') coarse = !!matchMedia('(pointer: coarse)').matches;
    } catch (_) {}
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    const isAndroid = /Android/i.test(ua);
    const isMobile = isIOS || isAndroid || (coarse && cores <= 6);
    const isMac = /Macintosh|Mac OS X/i.test(ua) && !isIOS;
    const platform = isIOS ? 'iPhone/iPad' : isAndroid ? 'Android' : isMac ? 'Mac' : /Win/i.test(ua) ? 'Windows' : 'Device';

    if (cores >= 6 && !isMobile && !saveData) {
      return {
        tier: 'desktop-high',
        platform,
        label: `${platform} High`,
        cores,
        memGb,
        isMobile: false,
        saveData: false,
        frameBudgetMs: 14,
        saveDebounceMs: 400,
        busFlushMs: 16,
        heavyChunkSize: 64,
        workerIdleMs: 180000
      };
    }
    if (isMobile || saveData || cores <= 4) {
      return {
        tier: 'mobile-low',
        platform,
        label: `${platform} Light`,
        cores,
        memGb,
        isMobile,
        saveData,
        frameBudgetMs: 5,
        saveDebounceMs: 900,
        busFlushMs: 32,
        heavyChunkSize: 16,
        workerIdleMs: 45000
      };
    }
    return {
      tier: 'balanced',
      platform,
      label: `${platform} Balanced`,
      cores,
      memGb,
      isMobile,
      saveData,
      frameBudgetMs: 9,
      saveDebounceMs: 600,
      busFlushMs: 24,
      heavyChunkSize: 32,
      workerIdleMs: 90000
    };
  }

  const cachedProfile = detectProfile();
  let worker = null;
  let workerUrl = '';
  let workerIdleTimer = 0;
  let seq = 1;
  const pending = new Map();

  const memoCache = new Map();
  const idleQueue = new Map();
  let idleScheduled = false;

  const lightQueue = new Map();
  let lightTimer = 0;

  let heavyWorkerRuns = 0;
  let heavyIdleRuns = 0;
  let cacheHits = 0;
  let cacheMisses = 0;
  let lightCoalesced = 0;
  let heavyMsTotal = 0;
  let heavyCount = 0;

  function scheduleWorkerTermination() {
    clearTimeout(workerIdleTimer);
    workerIdleTimer = setTimeout(() => {
      if (worker && !pending.size) {
        try { worker.terminate(); } catch (_) {}
        try { if (workerUrl) URL.revokeObjectURL(workerUrl); } catch (_) {}
        worker = null;
        workerUrl = '';
      }
    }, cachedProfile.workerIdleMs);
  }

  function getWorker() {
    if (worker) return worker;
    if (typeof Worker !== 'function' || typeof Blob !== 'function' || typeof URL === 'undefined' || !URL.createObjectURL) {
      return null;
    }
    try {
      workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'application/javascript' }));
      worker = new Worker(workerUrl);
      worker.onmessage = ev => {
        const { id, result, error, ms } = ev.data || {};
        if (Number.isFinite(ms)) { heavyMsTotal += ms; heavyCount++; }
        const rec = pending.get(id);
        if (rec) {
          pending.delete(id);
          if (error) rec.reject(new Error(error));
          else rec.resolve(result);
        }
        if (!pending.size) scheduleWorkerTermination();
      };
      worker.onerror = () => {
        const err = new Error('Worker error');
        pending.forEach(rec => rec.reject(err));
        pending.clear();
        try { if (worker) worker.terminate(); } catch (_) {}
        worker = null;
      };
      scheduleWorkerTermination();
    } catch (_) {
      worker = null;
    }
    return worker;
  }

  function runHeavy(kind, payload, localFallback) {
    const w = getWorker();
    if (w) {
      heavyWorkerRuns++;
      clearTimeout(workerIdleTimer);
      return new Promise((resolve, reject) => {
        const id = seq++;
        pending.set(id, { resolve, reject });
        try {
          w.postMessage(Object.assign({ id, kind }, payload || {}));
        } catch (err) {
          pending.delete(id);
          if (typeof localFallback === 'function') resolve(localFallback());
          else reject(err);
        }
      }).catch(() => (typeof localFallback === 'function' ? localFallback() : null));
    }
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const out = typeof localFallback === 'function' ? localFallback() : null;
    const t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    heavyMsTotal += Math.max(0, t1 - t0);
    heavyCount++;
    return Promise.resolve(out);
  }

  function flushIdleQueue() {
    idleScheduled = false;
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const budget = cachedProfile.frameBudgetMs;
    const entries = Array.from(idleQueue.entries());
    for (let i = 0; i < entries.length; i++) {
      const [key, fn] = entries[i];
      idleQueue.delete(key);
      heavyIdleRuns++;
      try { fn(); } catch (e) { console.warn('SFWorkload idle task error:', key, e); }
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      if (now - t0 >= budget && idleQueue.size > 0) break;
    }
    if (idleQueue.size > 0) scheduleIdleFlush();
  }

  function scheduleIdleFlush() {
    if (idleScheduled) return;
    idleScheduled = true;
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(flushIdleQueue, { timeout: cachedProfile.isMobile ? 1200 : 600 });
    } else {
      setTimeout(flushIdleQueue, cachedProfile.isMobile ? 28 : 12);
    }
  }

  function scheduleHeavyIdle(key, fn) {
    if (typeof fn !== 'function') return;
    idleQueue.set(String(key || 'task'), fn);
    scheduleIdleFlush();
  }

  function runSliced(items, fn, onDone) {
    const arr = Array.isArray(items) ? items : [];
    const chunk = cachedProfile.heavyChunkSize;
    const budget = cachedProfile.frameBudgetMs;
    let idx = 0;
    function step() {
      const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      let n = 0;
      while (idx < arr.length && n < chunk) {
        try { fn(arr[idx], idx); } catch (_) {}
        idx++;
        n++;
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (now - t0 >= budget) break;
      }
      if (idx < arr.length) {
        setTimeout(step, cachedProfile.isMobile ? 16 : 4);
      } else if (typeof onDone === 'function') {
        onDone();
      }
    }
    step();
  }

  function memo(key, revision, computeFn) {
    const k = String(key);
    const rev = String(revision);
    const hit = memoCache.get(k);
    if (hit && hit.rev === rev) {
      cacheHits++;
      return hit.val;
    }
    cacheMisses++;
    const val = computeFn();
    memoCache.set(k, { rev, val });
    if (memoCache.size > 64) {
      const firstKey = memoCache.keys().next().value;
      memoCache.delete(firstKey);
    }
    return val;
  }

  function invalidate(prefix) {
    if (!prefix) { memoCache.clear(); return; }
    const p = String(prefix);
    for (const k of Array.from(memoCache.keys())) {
      if (k.startsWith(p)) memoCache.delete(k);
    }
  }

  function flushLightQueue() {
    lightTimer = 0;
    const batch = Array.from(lightQueue.entries());
    lightQueue.clear();
    if (!batch.length || typeof window === 'undefined' || !window.SFBus || !SFBus.emit) return;
    batch.forEach(([event, payload]) => {
      try { SFBus.emit(event, payload); } catch (_) {}
    });
  }

  function emitLight(event, payload) {
    const ev = String(event || '');
    if (!ev) return;
    if (lightQueue.has(ev)) lightCoalesced++;
    lightQueue.set(ev, payload);
    if (!lightTimer) {
      lightTimer = setTimeout(flushLightQueue, cachedProfile.busFlushMs);
    }
  }

  function scheduleLight(key, fn) {
    if (typeof fn !== 'function') return;
    if (typeof queueMicrotask === 'function') queueMicrotask(fn);
    else Promise.resolve().then(fn);
  }

  function stats() {
    const totalMemo = cacheHits + cacheMisses;
    return {
      tier: cachedProfile.tier,
      platform: cachedProfile.platform,
      label: cachedProfile.label,
      cores: cachedProfile.cores,
      memGb: cachedProfile.memGb,
      frameBudgetMs: cachedProfile.frameBudgetMs,
      saveDebounceMs: cachedProfile.saveDebounceMs,
      busFlushMs: cachedProfile.busFlushMs,
      workerActive: !!worker,
      heavyWorkerRuns,
      heavyIdleRuns,
      cacheHits,
      cacheMisses,
      cacheHitPct: totalMemo ? Math.round((cacheHits / totalMemo) * 100) : 0,
      lightCoalesced,
      avgHeavyMs: heavyCount ? +(heavyMsTotal / heavyCount).toFixed(2) : 0
    };
  }

  return {
    profile: () => Object.assign({}, cachedProfile),
    detectProfile,
    runHeavy,
    scheduleHeavyIdle,
    runSliced,
    memo,
    invalidate,
    emitLight,
    scheduleLight,
    stats
  };
})();
