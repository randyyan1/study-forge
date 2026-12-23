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
          const { net, x, gmGates, gmTarget, targetIdx, lr, l2, coupling, gradScale } = msg;
          const I = x.length, H1 = net.b1.length, H2 = net.b2.length, G = net.b3.length, O = net.b4.length;
          const clamp = v => Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
          const round4 = v => Math.round((Number.isFinite(v) ? v : 0) * 10000) / 10000;
          const sig = v => 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, v))));
          const lrelu = v => (v >= 0 ? v : 0.1 * v);
          const h1 = new Array(H1);
          for (let j = 0; j < H1; j++) { let s = net.b1[j]; const r = net.W1[j]; for (let i = 0; i < I; i++) s += r[i] * x[i]; h1[j] = Math.tanh(s); }
          const z2 = new Array(H2), h2 = new Array(H2);
          for (let j = 0; j < H2; j++) { let s = net.b2[j]; const r = net.W2[j]; for (let i = 0; i < H1; i++) s += r[i] * h1[i]; z2[j] = s; h2[j] = lrelu(s); }
          const gmRaw = new Array(G), gmGated = new Array(G);
          for (let m = 0; m < G; m++) { let s = net.b3[m]; const r = net.W3[m]; for (let j = 0; j < H2; j++) s += r[j] * h2[j]; gmRaw[m] = sig(s); const gate = 1 + ((gmGates[m] || 1) - 1) * (coupling || 0.65); gmGated[m] = Math.tanh(gmRaw[m] * gate); }
          const l4in = gmGated.concat(h2);
          const logits = new Array(O); let maxL = -Infinity;
          for (let k = 0; k < O; k++) { let s = net.b4[k]; const r = net.W4[k]; for (let i = 0; i < l4in.length; i++) s += r[i] * l4in[i]; logits[k] = s; if (s > maxL) maxL = s; }
          let sumE = 0; const probs = new Array(O);
          for (let k = 0; k < O; k++) { probs[k] = Math.exp(Math.max(-30, Math.min(30, logits[k] - maxL))); sumE += probs[k]; }
          for (let k = 0; k < O; k++) probs[k] /= (sumE || 1);
          const dLog = probs.map((p, k) => clamp((p - (k === targetIdx ? 1 : 0)) * (gradScale || 1)));
          const dL4In = new Array(l4in.length).fill(0);
          const W4 = net.W4.map((row, k) => row.map((w, i) => { dL4In[i] += w * dLog[k]; return round4(w - lr * (dLog[k] * l4in[i] + l2 * w)); }));
          const b4 = net.b4.map((b, k) => round4(b - lr * dLog[k]));
          let genLoss = 0;
          const dGm = new Array(G);
          for (let m = 0; m < G; m++) {
            const gate = 1 + ((gmGates[m] || 1) - 1) * (coupling || 0.65);
            const aux = gmTarget ? (gmRaw[m] - gmTarget[m]) : 0;
            genLoss += aux * aux;
            const dSig = gmRaw[m] * (1 - gmRaw[m]);
            dGm[m] = clamp(dL4In[m] * (1 - gmGated[m] * gmGated[m]) * gate * dSig + 0.35 * aux * dSig);
          }
          genLoss /= G;
          const dH2 = new Array(H2); for (let j = 0; j < H2; j++) dH2[j] = dL4In[G + j];
          const W3 = net.W3.map((row, m) => row.map((w, j) => { dH2[j] += w * dGm[m]; return round4(w - lr * (dGm[m] * h2[j] + l2 * w)); }));
          const b3 = net.b3.map((b, m) => round4(b - lr * dGm[m]));
          const dH1 = new Array(H1).fill(0);
          const W2 = net.W2.map((row, j) => { const dz = clamp(dH2[j] * (z2[j] >= 0 ? 1 : 0.1)); return row.map((w, i) => { dH1[i] += w * dz; return round4(w - lr * (dz * h1[i] + l2 * w)); }); });
          const b2 = net.b2.map((b, j) => round4(b - lr * clamp(dH2[j] * (z2[j] >= 0 ? 1 : 0.1))));
          const W1 = net.W1.map((row, j) => { const dz = clamp(dH1[j] * (1 - h1[j] * h1[j])); return row.map((w, i) => round4(w - lr * (dz * x[i] + l2 * w))); });
          const b1 = net.b1.map((b, j) => round4(b - lr * clamp(dH1[j] * (1 - h1[j] * h1[j]))));
          const loss = -Math.log(Math.max(1e-6, probs[targetIdx] || 1e-6));
          result = { W1, b1, W2, b2, W3, b3, W4, b4, loss, genLoss, probs, gmGated };
        } else if (msg.kind === 'neuralConsolidate') {
          const { baseModelVer, net, anchor, fisher, moments, batch, valSlice, hyper, gmGates } = msg;
          const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
          const round4 = v => Math.round((Number.isFinite(v) ? v : 0) * 10000) / 10000;
          const sig = v => 1 / (1 + Math.exp(-clamp(v, -20, 20)));
          const lrelu = v => (v >= 0 ? v : 0.1 * v);
          const cloneMat = m => m.map(r => r.slice());
          const zMat = (r, c) => Array.from({ length: r }, () => new Array(c).fill(0));
          const H1 = net.b1.length, I = net.W1[0].length, H2 = net.b2.length, G = net.b3.length, O = net.b4.length, L4I = G + H2;
          const coup = clamp(hyper.genCoupling != null ? +hyper.genCoupling : 0.65, 0, 1);
          const fastB = (net.fastState && Array.isArray(net.fastState.sectionBias)) ? net.fastState.sectionBias : new Array(O).fill(0);
          const temp = 1 + 1.5 * clamp((net.telemetry && net.telemetry.calibError) || 0, 0, 0.6) + 0.8 * clamp((net.telemetry && net.telemetry.driftScore) || 0, 0, 0.6);
          const w = { W1: cloneMat(net.W1), b1: net.b1.slice(), W2: cloneMat(net.W2), b2: net.b2.slice(), W3: cloneMat(net.W3), b3: net.b3.slice(), W4: cloneMat(net.W4), b4: net.b4.slice(), wRecall: net.wRecall.slice(), bRecall: net.bRecall, wLatency: net.wLatency.slice(), bLatency: net.bLatency };
          const fwd = (x, ww) => {
            const h1 = new Array(H1); for (let j = 0; j < H1; j++) { let s = ww.b1[j]; const r = ww.W1[j]; for (let i = 0; i < I; i++) s += r[i] * x[i]; h1[j] = Math.tanh(s); }
            const z2 = new Array(H2), h2 = new Array(H2); for (let j = 0; j < H2; j++) { let s = ww.b2[j]; const r = ww.W2[j]; for (let i = 0; i < H1; i++) s += r[i] * h1[i]; z2[j] = s; h2[j] = lrelu(s); }
            const gmRaw = new Array(G), gmGated = new Array(G); for (let m = 0; m < G; m++) { let s = ww.b3[m]; const r = ww.W3[m]; for (let j = 0; j < H2; j++) s += r[j] * h2[j]; gmRaw[m] = sig(s); const gate = 1 + ((gmGates[m] || 1) - 1) * coup; gmGated[m] = Math.tanh(gmRaw[m] * gate); }
            const l4in = gmGated.concat(h2);
            const logits = new Array(O); let maxL = -Infinity;
            for (let k = 0; k < O; k++) { let s = ww.b4[k] + (fastB[k] || 0); const r = ww.W4[k]; for (let i = 0; i < L4I; i++) s += r[i] * l4in[i]; logits[k] = s / temp; if (logits[k] > maxL) maxL = logits[k]; }
            let sumE = 0; const probs = new Array(O); for (let k = 0; k < O; k++) { probs[k] = Math.exp(clamp(logits[k] - maxL, -30, 30)); sumE += probs[k]; }
            for (let k = 0; k < O; k++) probs[k] /= (sumE || 1);
            let rS = ww.bRecall + ((net.fastState && net.fastState.recallOffset) || 0); for (let i = 0; i < L4I; i++) rS += ww.wRecall[i] * l4in[i];
            let lS = ww.bLatency + ((net.fastState && net.fastState.latencyOffset) || 0); for (let i = 0; i < L4I; i++) lS += ww.wLatency[i] * l4in[i];
            return { x, h1, z2, h2, gmRaw, gmGated, l4in, probs, recallProb: sig(rS), latNorm: sig(lS) };
          };
          const evalS = (ww, sl) => { if (!sl || !sl.length) return 0; let ls = 0; for (let i = 0; i < sl.length; i++) { const f = fwd(sl[i].x, ww); ls += -Math.log(Math.max(1e-6, f.probs[sl[i].targetIdx] || 1e-6)); } return ls / sl.length; };
          const N = batch.length;
          const prevBL = evalS(w, batch), oldBL = evalS(w, valSlice);
          const f = { W1: cloneMat(fisher.W1), W2: cloneMat(fisher.W2), W3: cloneMat(fisher.W3), W4: cloneMat(fisher.W4), wRecall: fisher.wRecall.slice(), wLatency: fisher.wLatency.slice() };
          const mo = { t: (moments.t || 0) + 1, m: { W1: cloneMat(moments.m.W1), W2: cloneMat(moments.m.W2), W3: cloneMat(moments.m.W3), W4: cloneMat(moments.m.W4), wRecall: moments.m.wRecall.slice(), wLatency: moments.m.wLatency.slice() }, v: { W1: cloneMat(moments.v.W1), W2: cloneMat(moments.v.W2), W3: cloneMat(moments.v.W3), W4: cloneMat(moments.v.W4), wRecall: moments.v.wRecall.slice(), wLatency: moments.v.wLatency.slice() } };
          const gW1 = zMat(H1, I), gb1 = new Array(H1).fill(0), gW2 = zMat(H2, H1), gb2 = new Array(H2).fill(0), gW3 = zMat(G, H2), gb3 = new Array(G).fill(0), gW4 = zMat(O, L4I), gb4 = new Array(O).fill(0), gwR = new Array(L4I).fill(0), gwL = new Array(L4I).fill(0);
          let gbR = 0, gbL = 0, rLS = 0, rN = 0, lLS = 0, lN = 0;
          for (let bi = 0; bi < N; bi++) {
            const s = batch[bi], fw = fwd(s.x, w);
            const dLog = fw.probs.map((p, k) => (p - (k === s.targetIdx ? 1 : 0)) * (s.reward || 1));
            const dL4I = new Array(L4I).fill(0);
            for (let k = 0; k < O; k++) { for (let i = 0; i < L4I; i++) { dL4I[i] += w.W4[k][i] * dLog[k]; gW4[k][i] += dLog[k] * fw.l4in[i]; } gb4[k] += dLog[k]; }
            if (s.recallY != null) { const dR = (fw.recallProb - s.recallY) * 0.6; rLS += -(s.recallY * Math.log(Math.max(1e-6, fw.recallProb)) + (1 - s.recallY) * Math.log(Math.max(1e-6, 1 - fw.recallProb))); rN++; for (let i = 0; i < L4I; i++) { gwR[i] += dR * fw.l4in[i]; dL4I[i] += w.wRecall[i] * dR; } gbR += dR; }
            if (s.latY != null) { const err = fw.latNorm - s.latY, ae = Math.abs(err); lLS += ae <= 0.15 ? 0.5 * err * err : 0.15 * (ae - 0.075); lN++; const dh = ae <= 0.15 ? err : 0.15 * Math.sign(err); const dL = dh * fw.latNorm * (1 - fw.latNorm) * 0.8; for (let i = 0; i < L4I; i++) { gwL[i] += dL * fw.l4in[i]; dL4I[i] += w.wLatency[i] * dL; } gbL += dL; }
            const dGm = new Array(G); for (let m = 0; m < G; m++) { const gate = 1 + ((gmGates[m] || 1) - 1) * coup; const ds = fw.gmRaw[m] * (1 - fw.gmRaw[m]); dGm[m] = dL4I[m] * (1 - fw.gmGated[m] * fw.gmGated[m]) * gate * ds; }
            const dH2 = new Array(H2); for (let j = 0; j < H2; j++) dH2[j] = dL4I[G + j];
            for (let m = 0; m < G; m++) { for (let j = 0; j < H2; j++) { dH2[j] += w.W3[m][j] * dGm[m]; gW3[m][j] += dGm[m] * fw.h2[j]; } gb3[m] += dGm[m]; }
            const dH1 = new Array(H1).fill(0);
            for (let j = 0; j < H2; j++) { const dz = dH2[j] * (fw.z2[j] >= 0 ? 1 : 0.1); for (let i = 0; i < H1; i++) { dH1[i] += w.W2[j][i] * dz; gW2[j][i] += dz * fw.h1[i]; } gb2[j] += dz; }
            for (let j = 0; j < H1; j++) { const dz = dH1[j] * (1 - fw.h1[j] * fw.h1[j]); for (let i = 0; i < I; i++) gW1[j][i] += dz * fw.x[i]; gb1[j] += dz; }
          }
          const invN = 1 / N, ewcL = Math.max(0, Number(hyper.ewcLambda) || 0);
          let sq = 0;
          const addE = (ga, wa, aa, fa) => { for (let i = 0; i < ga.length; i++) { ga[i] = ga[i] * invN + ewcL * fa[i] * (wa[i] - aa[i]); sq += ga[i] * ga[i]; } };
          gW1.forEach((r, j) => addE(r, w.W1[j], anchor.W1[j], f.W1[j])); gW2.forEach((r, j) => addE(r, w.W2[j], anchor.W2[j], f.W2[j])); gW3.forEach((r, j) => addE(r, w.W3[j], anchor.W3[j], f.W3[j])); gW4.forEach((r, j) => addE(r, w.W4[j], anchor.W4[j], f.W4[j]));
          addE(gwR, w.wRecall, anchor.wRecall, f.wRecall); addE(gwL, w.wLatency, anchor.wLatency, f.wLatency);
          const gradNorm = Math.sqrt(sq), clip = gradNorm > (hyper.maxGradNorm || 1) ? (hyper.maxGradNorm || 1) / gradNorm : 1;
          const warmup = Math.min(1, mo.t / 12), dDamp = (net.telemetry && net.telemetry.driftScore > 0.35) ? 0.65 : 1;
          const lr = clamp((Number(hyper.lr) || 0.028) * (0.35 + 0.65 * warmup) / Math.sqrt(1 + 0.018 * (baseModelVer || 0)) * dDamp, 0.001, 0.12);
          const b1 = clamp(Number(hyper.momentum) || 0.9, 0, 0.95), b2 = clamp(Number(hyper.beta2) || 0.99, 0.5, 0.999), l2 = Math.max(0, Number(hyper.l2) || 0.0004);
          const bc1 = 1 - Math.pow(b1, mo.t), bc2 = 1 - Math.pow(b2, mo.t);
          const adam = (wa, ga, ma, va, fa) => { for (let i = 0; i < wa.length; i++) { const g = ga[i] * clip; ma[i] = b1 * ma[i] + (1 - b1) * g; va[i] = b2 * va[i] + (1 - b2) * g * g; wa[i] = round4(clamp(wa[i] - lr * ((ma[i] / (bc1 || 1)) / (Math.sqrt(va[i] / (bc2 || 1)) + 1e-6) + l2 * wa[i]), -4, 4)); fa[i] = round4(clamp(fa[i] * 0.92 + g * g * 0.08, 0, 5)); } };
          w.W1.forEach((r, j) => adam(r, gW1[j], mo.m.W1[j], mo.v.W1[j], f.W1[j])); w.W2.forEach((r, j) => adam(r, gW2[j], mo.m.W2[j], mo.v.W2[j], f.W2[j])); w.W3.forEach((r, j) => adam(r, gW3[j], mo.m.W3[j], mo.v.W3[j], f.W3[j])); w.W4.forEach((r, j) => adam(r, gW4[j], mo.m.W4[j], mo.v.W4[j], f.W4[j]));
          adam(w.wRecall, gwR, mo.m.wRecall, mo.v.wRecall, f.wRecall); adam(w.wLatency, gwL, mo.m.wLatency, mo.v.wLatency, f.wLatency);
          for (let j = 0; j < H1; j++) w.b1[j] = round4(clamp(w.b1[j] - lr * gb1[j] * invN * clip, -3, 3));
          for (let j = 0; j < H2; j++) w.b2[j] = round4(clamp(w.b2[j] - lr * gb2[j] * invN * clip, -3, 3));
          for (let m = 0; m < G; m++) w.b3[m] = round4(clamp(w.b3[m] - lr * gb3[m] * invN * clip, -3, 3));
          for (let k = 0; k < O; k++) w.b4[k] = round4(clamp(w.b4[k] - lr * gb4[k] * invN * clip, -3, 3));
          w.bRecall = round4(clamp(w.bRecall - lr * gbR * invN * clip, -3, 3)); w.bLatency = round4(clamp(w.bLatency - lr * gbL * invN * clip, -3, 3));
          const fin = w.W1.flat().every(Number.isFinite) && w.W2.flat().every(Number.isFinite) && w.W3.flat().every(Number.isFinite) && w.W4.flat().every(Number.isFinite);
          const candBL = evalS(w, batch), oldAL = evalS(w, valSlice);
          const forgettingGap = round4(Math.max(0, oldAL - oldBL)), lossDelta = round4(candBL - prevBL);
          const promoted = fin && forgettingGap <= (Number(hyper.maxForgettingGap) || 0.08);
          result = { ok: true, promoted, baseModelVer, nextModelVer: baseModelVer + (promoted ? 1 : 0), weights: w, fisher: f, moments: mo, telemetry: { lossAfter: round4(candBL), lossDelta, forgettingGap, gradNorm: round4(gradNorm), recallLoss: rN ? round4(rLS / rN) : null, latencyLoss: lN ? round4(lLS / lN) : null }, updatedAt: Date.now() };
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
        } else if (msg.kind === 'cardLatencyStats') {
          const secs = Array.isArray((msg.payload && msg.payload.secs) || msg.secs) ? ((msg.payload && msg.payload.secs) || msg.secs).filter(x => Number.isFinite(x) && x > 0) : [];
          const avg = secs.length ? secs.reduce((a, b) => a + b, 0) / secs.length : 0;
          const slow = secs.filter(x => x >= 12).length;
          result = { count: secs.length, avg, slow };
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
    // Defer background training/consolidation while active 60fps loops (Eye Training / Apple Pencil ink) run
    if ((typeof eyeRunning !== 'undefined' && eyeRunning) || (typeof window !== 'undefined' && window.SFInk && SFInk.isDrawing && SFInk.isDrawing())) {
      setTimeout(scheduleIdleFlush, 250);
      return;
    }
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

  let busCoalesceScale = 1.0;
  let memoLimit = 64;
  let hotSection = '';

  function tuneRuntime(patch = {}) {
    if (patch.busCoalesceScale != null && Number.isFinite(+patch.busCoalesceScale)) {
      busCoalesceScale = Math.max(0.75, Math.min(1.35, +patch.busCoalesceScale));
    }
    if (patch.memoLimit != null && Number.isFinite(+patch.memoLimit)) {
      memoLimit = Math.max(64, Math.min(128, Math.round(+patch.memoLimit)));
    }
    if (patch.hotSection) hotSection = String(patch.hotSection);
    return { busCoalesceScale, memoLimit, hotSection };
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
      busFlushMs: Math.round(cachedProfile.busFlushMs * busCoalesceScale),
      busCoalesceScale,
      memoLimit,
      hotSection,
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
    tuneRuntime,
    stats
  };
})();
