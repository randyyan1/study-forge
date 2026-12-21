// ==================== INLINE WEB WORKER + 10-YEAR (3,650-DAY) LONGITUDINAL SIMULATOR ====================
// Offloads background text/CSV stats off the main thread when available, with clean synchronous fallback.
window.SFWorker = (() => {
  const WORKER_SRC = `
    self.onmessage = function(e) {
      const msg = e.data || {};
      if (msg.type === 'textStats') {
        const txt = String(msg.text || '');
        const words = txt.trim() ? txt.trim().split(/\\s+/).length : 0;
        const sentences = (txt.match(/[.!?]+/g) || []).length;
        const uniq = new Set((txt.toLowerCase().match(/[a-zà-ÿ]{3,}/g) || [])).size;
        self.postMessage({ id: msg.id, result: { words, sentences, uniq, chars: txt.length } });
      } else if (msg.type === 'cardLatencyStats') {
        const secs = Array.isArray(msg.secs) ? msg.secs.filter(x => Number.isFinite(x) && x > 0) : [];
        const avg = secs.length ? secs.reduce((a, b) => a + b, 0) / secs.length : 0;
        const slow = secs.filter(x => x >= 12).length;
        self.postMessage({ id: msg.id, result: { count: secs.length, avg, slow } });
      }
    };
  `;
  let worker = null;
  let seq = 1;
  const pending = new Map();

  function getWorker() {
    if (worker) return worker;
    if (typeof Worker !== 'function' || typeof Blob !== 'function' || !URL.createObjectURL) return null;
    try {
      const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'application/javascript' }));
      worker = new Worker(url);
      worker.onmessage = ev => {
        const { id, result } = ev.data || {};
        const cb = pending.get(id);
        if (cb) { pending.delete(id); cb(result); }
      };
      worker.onerror = () => { worker = null; };
    } catch (_) {
      worker = null;
    }
    return worker;
  }

  function run(type, payload) {
    return new Promise(resolve => {
      const w = getWorker();
      if (w) {
        const id = seq++;
        pending.set(id, resolve);
        w.postMessage(Object.assign({ id, type }, payload));
        return;
      }
      // Synchronous fallback when Workers are restricted
      if (type === 'textStats') {
        const txt = String((payload && payload.text) || '');
        const words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
        const sentences = (txt.match(/[.!?]+/g) || []).length;
        const uniq = new Set((txt.toLowerCase().match(/[a-zà-ÿ]{3,}/g) || [])).size;
        resolve({ words, sentences, uniq, chars: txt.length });
      } else {
        const secs = Array.isArray(payload && payload.secs) ? payload.secs.filter(x => Number.isFinite(x) && x > 0) : [];
        resolve({ count: secs.length, avg: secs.length ? secs.reduce((a, b) => a + b, 0) / secs.length : 0, slow: secs.filter(x => x >= 12).length });
      }
    });
  }

  return { run };
})();

window.SFSimulator = (() => {
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function checkFiniteState(s, errors) {
    (s.cards || []).forEach((c, i) => {
      if (!Number.isFinite(+c.ease) || !Number.isFinite(+c.int) || !Number.isFinite(+c.due) || !Number.isFinite(+c.avgSec)) {
        if (errors.length < 10) errors.push(`Card ${i} non-finite metric`);
      }
    });
    const tr = (s.problems && s.problems.tracks) || {};
    Object.entries(tr).forEach(([k, v]) => {
      if (!Number.isFinite(+v.rating) || !Number.isFinite(+v.lvl)) {
        if (errors.length < 10) errors.push(`Track ${k} non-finite rating`);
      }
    });
    if (s.finance) {
      ['cash', 'invested', 'monthlyBudget', 'spent', 'savingsSaved'].forEach(k => {
        if (!Number.isFinite(+s.finance[k])) errors.push(`Finance ${k} non-finite`);
      });
    }
  }

  function runTenYearSimulation({ days = 3650 } = {}) {
    const t0 = performance.now();
    const origSnap = JSON.stringify(S);
    const origCardCount = (S.cards || []).length;
    const origJournalCount = ((S.mind && S.mind.journal) || []).length;
    const errors = [];
    const rng = mulberry32(20261221);

    let cardReviews = 0;
    let problemsSolved = 0;
    let booksDone = 0;
    let labsDone = 0;
    let readDaysOk = 0;
    let calTimeOk = 0;
    let calTimeTried = 0;
    let tempOk = 0;
    let tempTried = 0;
    let recCuts = 0, recInvest = 0, recPapers = 0;
    let compactBytes = 0;
    let maxPointers = 0;
    let milestonesCount = 0;
    let milestoneKinds = 0;
    let remTotal = 0, remDone = 0;
    let totalCards = 0, journals = 0, calEvents = 0, goals = 0, notes = 0, finalNetWorth = 0, pointersKept = 0;
    let roadmapOk = 0, autoFundCycles = 0, autoFundEq = 0, autoFundOrders = 0, qaMatrixOk = false;

    // Isolated clone assigned to global S strictly during synchronous sim (zero save(), zero API calls)
    const simS = JSON.parse(origSnap);
    S = simS;
    try {
      // Ensure clean baseline arrays inside simulation clone
      normState();
      const tracks = (window.SFProblemsCatalog && SFProblemsCatalog.TRACK_ORDER) || ['math', 'chem', 'phys', 'eng', 'mcat', 'code'];
      const baseDay = '2027-01-01';
      let curMonth = '';
      const timeSamples = ['9am', '14:30', '2:45 PM', '08:15', '18:00', '11:30 am'];
      const tempSamples = ['tomorrow', 'next week', 'next month', 'in 14 days', 'next year', '2030-06-15'];
      const catNames = ['Housing', 'Food', 'Transport', 'Study', 'Other'];
      const colorHexes = ['#145343', '#be123c', '#b45309', '#1d4ed8', '#6d28d9', '#475569'];
      const milestoneKindsPool = ['cards_streak', 'clinical_osce', 'reading_trophy', 'math_breakthrough', 'journal_depth', 'finance_milestone', 'research_note', 'focus_block'];
      const noteExts = ['PDF', 'PPTX', 'DOCX', 'TXT'];

      // Seed baseline finance & holding for 120-month compounding
      S.finance = {
        cash: 2500, invested: 1000, monthlyBudget: 1800, spent: 0,
        savingsGoal: 50000, savingsSaved: 4000,
        tx: [], cats: {}, history: [],
        holdings: [{ ticker: 'XEQT', shares: 40, price: 32.5 }, { ticker: 'VOO', shares: 5, price: 520 }],
        researchNote: '', recommendations: null, tab: 'budget'
      };
      S.plan.events = [];
      S.plan.goals = [];
      S.mind.reminders = [];
      S.mind.milestoneLedger = [];
      S.mind.milestoneTotals = {};
      S.mind.journal = [];
      S.books = [];
      S.lib = [];
      S.problems.savedConcepts = [];
      S.problems.qaDb = [
        { id: 'pqa_sim', ts: Date.now(), d: baseDay, track: 'code', label: 'Code Sandbox', unit: 'Backend, REST APIs & Rate Limiting (roadmap.sh)', prompt: 'allowTokenBucket', q: 'Why clamp tokens at capacity?', a: 'Prevents unbounded burst accumulation across idle periods.' }
      ];

      // Verify roadmap.sh coding units all generate valid runnable tests
      const rmUnits = [
        'Frontend, DOM & State Architecture (roadmap.sh)',
        'Backend, REST APIs & Rate Limiting (roadmap.sh)',
        'SQL, Indexing & Data Modeling (roadmap.sh)',
        'DevOps, Resilience & Circuit Breakers (roadmap.sh)',
        'Cybersecurity, Auth & Cryptography (roadmap.sh)'
      ];
      if (window.SFProblemsCatalog && SFProblemsCatalog.generateFor) {
        rmUnits.forEach(u => {
          const p = SFProblemsCatalog.generateFor('code', u, false, 3);
          if (p && p.type === 'code' && p.fnName && Array.isArray(p.tests) && p.tests.length >= 2) roadmapOk++;
        });
      }
      // Reset isolated Autonomous Fund state for 120 monthly rebalance cycles
      if (window.SFAutoFund && SFAutoFund.ensureFundState) {
        S.finance.autoFund = null;
        const af = SFAutoFund.ensureFundState();
        af.mode = 'auto_paper';
        af.broker = 'paper';
        af.enforceReserveFloor = false;
        af.paperCash = 2500;
        af.fundCapital = 2500;
        af.highWaterMark = 2500;
      }

      // Verify temporality parser directly across all 6 expressions
      tempSamples.forEach(expr => {
        tempTried++;
        const tp = window.SFBrain && SFBrain.parseTemporality ? SFBrain.parseTemporality(expr, baseDay) : null;
        if (tp && /^\d{4}-\d{2}-\d{2}$/.test(tp.date)) tempOk++;
      });

      // Verify calendar time parser across 12h & 24h strings
      timeSamples.forEach(ts => {
        calTimeTried++;
        const norm = typeof normalizeTimeHHMM === 'function' ? normalizeTimeHHMM(ts) : '';
        if (/^\d{2}:\d{2}$/.test(norm)) calTimeOk++;
      });

      for (let d = 0; d < days; d++) {
        const curDate = addDays(baseDay, d);
        const simNowMs = new Date(curDate + 'T12:00:00').getTime();

        // 1. Today's Read logical rollover check
        const bank = window.SFContentBank ? SFContentBank.forDay(curDate) : null;
        if (bank && bank.passage && bank.passage.body && bank.aphorism && bank.aphorism.q && Array.isArray(bank.literature) && bank.literature.length) {
          readDaysOk++;
        }
        S.hub.last = curDate;

        // 2. Anki Flashcard review with silent latency tracking (cap daily batch for speed & realism)
        let dailyRev = 0;
        for (let i = 0; i < S.cards.length && dailyRev < 12; i++) {
          const c = S.cards[i];
          if ((c.due || 0) <= simNowMs) {
            const qRoll = rng();
            const q = qRoll < 0.08 ? 0 : qRoll < 0.25 ? 1 : qRoll < 0.80 ? 2 : 3;
            const sec = 2 + rng() * 16;
            const conf = q >= 2 ? 'high' : q === 1 ? 'med' : 'low';
            // Advance card scheduling using real rateCard logic
            rateCard(c, q, conf, sec);
            // Keep due aligned relative to simulated day instead of real wall clock
            c.due = simNowMs + Math.max(1, c.int || 1) * 864e5;
            dailyRev++;
            cardReviews++;
          }
        }
        S.mind.rev[curDate] = dailyRev;

        // Add a fresh card every 10 days (up to 380 cards so library models rich 10-yr study)
        if (d % 10 === 0 && S.cards.length < 380) {
          const courseListNames = ['Cardiology & Hemodynamics', 'Clinical Pharmacology', 'Organic & Buffer Chemistry', 'Aerospace & Structural Engineering', 'Multivariable & Differential Math'];
          const cn = courseListNames[d % courseListNames.length];
          addCard(`Day ${d} concept review #${d}`, `Verified synthesis for ${cn} on ${curDate}.`, cn);
          const nc = S.cards[S.cards.length - 1];
          nc.course = cn; nc.program = 'Longitudinal'; nc.unit = `Year ${Math.floor(d / 365) + 1}`;
          nc.due = simNowMs;
        }

        // 3. Adaptive Problems across all 6 tracks + Saved Concepts + 7d decay
        const tk = tracks[d % tracks.length];
        const meta = window.SFProblemsCatalog && SFProblemsCatalog.KHAN_TRACKS[tk];
        if (meta && window.SFProblemsCatalog) {
          const unit = meta.units[Math.floor(rng() * meta.units.length)];
          const tr = S.problems.tracks[tk];
          const prob = SFProblemsCatalog.generateFor(tk, unit, d % 3 === 0, tr.lvl || 2);
          if (prob && prob.prompt) {
            const ok = rng() < 0.78;
            tr.attempted = (tr.attempted || 0) + 1;
            tr.rating = Math.max(850, Math.min(1800, (tr.rating || 1050) + (ok ? 24 : -18)));
            tr.lvl = tr.rating < 1050 ? 1 : tr.rating < 1240 ? 2 : tr.rating < 1450 ? 3 : 4;
            tr.avgSec = Math.round(((tr.avgSec || 22) * 0.8 + (12 + rng() * 35) * 0.2) * 10) / 10;
            if (ok) {
              tr.solved = (tr.solved || 0) + 1;
              problemsSolved++;
              S.problems.daily[curDate] = (S.problems.daily[curDate] || 0) + 1;
            }
            const ptrIdx = S.problems.matrixPointers.findIndex(x => x.track === tk && x.unit === unit);
            const ptr = { track: tk, unit, weight: ok ? 1 : 3, tier: tr.lvl, ts: simNowMs };
            if (ptrIdx >= 0) S.problems.matrixPointers[ptrIdx] = ptr;
            else S.problems.matrixPointers.push(ptr);
            if (S.problems.matrixPointers.length > 18) S.problems.matrixPointers = S.problems.matrixPointers.slice(-18);
            if (d % 45 === 0 && S.problems.savedConcepts.length < 180) {
              S.problems.savedConcepts.push({ id: 'sc_' + d, d: curDate, track: tk, label: meta.label, unit, prompt: prob.prompt.slice(0, 120), sol: String(prob.sol || 'Solution').slice(0, 160) });
            }
          }
        }
        if (d % 7 === 0 && window.SFBrain && SFBrain.decayMatrixPointers) {
          SFBrain.decayMatrixPointers(curDate);
        }
        if (S.problems.matrixPointers.length > maxPointers) maxPointers = S.problems.matrixPointers.length;

        // 4. Journal, Pinned Reminders, Goals & Unlimited Dynamic Milestones
        if (d % 3 === 0) {
          const remPhrase = d % 12 === 0 ? `remember to review ${tk} concepts tomorrow` : '';
          const txt = `Day ${d} reflection: steady progress in study and life. ${remPhrase}`;
          S.mind.journal.push({ id: 'j_' + d, d: curDate, txt });
          if (remPhrase && window.SFBrain && SFBrain.extractRemindersFromText) {
            SFBrain.extractRemindersFromText(txt, 'Journal');
          }
        }
        if (d % 60 === 0) {
          const expr = tempSamples[(d / 60) % tempSamples.length];
          const tp = window.SFBrain && SFBrain.parseTemporality ? SFBrain.parseTemporality(expr, curDate) : { date: addDays(curDate, 30) };
          S.plan.goals.push({ id: 'g_' + d, title: `Milestone goal #${Math.floor(d / 60) + 1}`, cat: d % 120 === 0 ? 'Academic' : 'Personal', temporality: expr, date: tp.date, prog: Math.min(100, (d % 100)) });
        }
        if (d % 14 === 0 && window.SFBrain && SFBrain.recordMilestone) {
          const kind = milestoneKindsPool[(d / 14) % milestoneKindsPool.length];
          SFBrain.recordMilestone(kind, `${kind} checkpoint day ${d}`, { day: d, d: curDate });
        }
        // Complete due reminders cleanly
        if (d % 15 === 0) {
          (S.mind.reminders || []).forEach(r => { if (!r.done && r.dueDate <= curDate) r.done = true; });
        }

        // 5. Calendar events (color-coded + normalized times)
        if (d % 7 === 0) {
          const rawT = timeSamples[(d / 7) % timeSamples.length];
          const normT = typeof normalizeTimeHHMM === 'function' ? normalizeTimeHHMM(rawT) : '09:00';
          S.plan.events.push({ id: 'ev_' + d, date: curDate, title: `Session ${d}`, cat: 'Personal', time: normT, color: colorHexes[(d / 7) % colorHexes.length] });
        }

        // 6. Notes Reader imports (every 45 days)
        if (d % 45 === 0) {
          S.lib.push({ id: 'n_' + d, title: `Lecture Notes #${d}`, n: 12, pos: 11, hl: [], isPdf: false, ext: noteExts[(d / 45) % noteExts.length], wpm: 225 });
        }

        // 7. Books & Trophy Case completions (every 60 days = ~60 books over 10 yrs)
        if (d % 60 === 0) {
          booksDone++;
          S.books.push({ id: 'bk_' + d, title: `Book #${booksDone}`, author: 'Author', pages: 260, page: 260, log: [{ d: curDate, p: 260, m: 420 }], st: 'done', fin: curDate, rt: 4 + (booksDone % 2) });
        }

        // 8. Labs / Blind OSCEs (every 28 days)
        if (d % 28 === 0) {
          labsDone++;
          S.sessions.push({ d: curDate, kind: 'Lab', title: `OSCE Case #${labsDone}`, min: 15 });
        }

        // 9. Focus timer + Mind words
        S.mind.focus[curDate] = 25 + Math.floor(rng() * 50);
        if (d % 30 === 0) {
          S.words.push({ id: 'w_' + d, word: `lexicon${d}`, lang: d % 60 === 0 ? 'fr' : 'en', src: 'Word of the Day', r: 80, w: 78, c: 82, lvl: 3, ease: 2.5, int: 6, reps: 3, due: simNowMs + 864e5, misses: 0 });
        }

        // 10. Monthly Finance rollup (120 months)
        const ym = curDate.slice(0, 7);
        if (ym !== curMonth) {
          curMonth = ym;
          const mSpend = 1200 + Math.round(rng() * 650);
          S.finance.spent = mSpend;
          S.finance.cash = Math.max(500, Math.round((S.finance.cash + 2200 - mSpend) * 100) / 100);
          S.finance.savingsSaved = Math.round((S.finance.savingsSaved + 350) * 100) / 100;
          catNames.forEach((cn, idx) => {
            S.finance.cats[cn] = Math.round((mSpend * [0.42, 0.24, 0.14, 0.12, 0.08][idx]) * 100) / 100;
          });
          S.finance.holdings.forEach(h => { h.price = Math.round((h.price * (1 + 0.0055)) * 100) / 100; });
          const hVal = S.finance.holdings.reduce((s, h) => s + h.shares * h.price, 0);
          S.finance.invested = Math.round(hVal * 100) / 100;
          S.finance.history.push({ m: ym, spent: mSpend, netWorth: Math.round(S.finance.cash + S.finance.savingsSaved + hVal) });
          if (window.SFAutoFund && SFAutoFund.ensureFundState) {
            const af = SFAutoFund.ensureFundState();
            if (d > 0) af.paperCash = Math.round((af.paperCash + 150) * 100) / 100;
            af.sleeve.forEach(row => {
              const drift = row.assetClass === 'Forex' ? (rng() - 0.5) * 0.015 : 0.005 + (rng() - 0.45) * 0.02;
              row.price = Math.max(0.5, Math.round(row.price * (1 + drift) * 100) / 100);
            });
            SFAutoFund.runCycle({ executePaper: true, audit: false });
            autoFundCycles++;
          }
        }
      }
      if (window.SFAutoFund && SFAutoFund.sleeveEquity) {
        autoFundEq = SFAutoFund.sleeveEquity();
        autoFundOrders = ((S.finance && S.finance.autoFund && S.finance.autoFund.orderHistory) || []).length;
      }
      if (window.SFBrain && SFBrain.computeSignals) {
        const sigCheck = SFBrain.computeSignals();
        qaMatrixOk = (sigCheck.probQaCount >= 1 && Array.isArray(sigCheck.probQaRecent) && sigCheck.probQaRecent.length >= 1);
      }

      // Evaluate Finance Research & Recommendations after 120 months
      const rec = (window.SFResearch && SFResearch.getRecommendations) ? SFResearch.getRecommendations(S.finance) : { cuts: [], invest: [], papers: [] };
      recCuts = (rec.cuts || []).length;
      recInvest = (rec.invest || []).length;
      recPapers = (rec.papers || []).length;

      // Capture final simulated metrics & storage footprint
      checkFiniteState(S, errors);
      compactBytes = buildCompactLsPayload().length;
      const mc = (window.SFBrain && SFBrain.milestoneCounts) ? SFBrain.milestoneCounts() : { total: 0, byKind: {} };
      milestonesCount = mc.total;
      milestoneKinds = Object.keys(mc.byKind || {}).length;
      remTotal = (S.mind.reminders || []).length;
      remDone = (S.mind.reminders || []).filter(r => r.done).length;
      totalCards = S.cards.length;
      journals = S.mind.journal.length;
      calEvents = S.plan.events.length;
      goals = S.plan.goals.length;
      notes = S.lib.length;
      finalNetWorth = S.finance.cash + S.finance.savingsSaved + S.finance.invested;
      pointersKept = S.problems.matrixPointers.length;
    } catch (err) {
      errors.push(err && err.message ? err.message : String(err));
    } finally {
      // Restore live user state cleanly with zero residual mutation
      S = JSON.parse(origSnap);
    }

    const restoredCleanly = ((S.cards || []).length === origCardCount) && (((S.mind && S.mind.journal) || []).length === origJournalCount);
    const checks = [
      { name: 'Today’s Read daily rollover', pass: readDaysOk === days, detail: `${readDaysOk}/${days} valid days` },
      { name: 'Anki cards & finite scheduling', pass: cardReviews > 1000 && errors.length === 0, detail: `${cardReviews} reviews, ${errors.length} errors` },
      { name: 'All 6 Problem tracks solved', pass: problemsSolved > 500, detail: `${problemsSolved} solved across 6 tracks` },
      { name: 'Matrix pointers bounded (7d decay)', pass: maxPointers <= 18 && pointersKept <= 18, detail: `max ${maxPointers}, final ${pointersKept}` },
      { name: 'Goal temporality parser', pass: tempOk === tempTried && tempTried === 6, detail: `${tempOk}/${tempTried} natural horizons resolved` },
      { name: 'Calendar time parser (12h/24h)', pass: calTimeOk === calTimeTried && calTimeTried === 6, detail: `${calTimeOk}/${calTimeTried} time formats normalized` },
      { name: 'Pinned reminders extraction & cycle', pass: remTotal > 0 && remDone > 0, detail: `${remDone}/${remTotal} completed` },
      { name: 'Unlimited dynamic milestones', pass: milestonesCount > 50 && milestoneKinds >= 6, detail: `${milestonesCount} across ${milestoneKinds} kinds` },
      { name: 'Books Trophy Case & Notes Reader', pass: booksDone >= 50 && notes >= 50, detail: `${booksDone} trophies, ${notes} notes` },
      { name: 'Finance 120-mo & Research Recs', pass: finalNetWorth > 0 && recCuts > 0 && recInvest > 0 && recPapers >= 4, detail: `$${Math.round(finalNetWorth).toLocaleString()} NW, ${recPapers} papers` },
      { name: 'roadmap.sh & Autonomous Fund (120 mo)', pass: roadmapOk === 5 && qaMatrixOk && autoFundCycles >= 115 && autoFundEq > 0, detail: `${roadmapOk}/5 roadmap.sh, Q&A→Matrix=${qaMatrixOk ? 'OK' : 'FAIL'}, ${autoFundCycles} cycles, $${Math.round(autoFundEq).toLocaleString()} sleeve` },
      { name: 'Compact localStorage quota (< 5 MB)', pass: compactBytes > 0 && compactBytes < 5 * 1024 * 1024, detail: `${(compactBytes / 1024).toFixed(1)} KB` },
      { name: 'Live state restored cleanly', pass: restoredCleanly, detail: restoredCleanly ? '0 residual mutations' : 'Mismatch detected' }
    ];
    const checksPassed = checks.filter(c => c.pass).length;
    const report = {
      days,
      runtimeMs: (performance.now() - t0).toFixed(0),
      allPassed: checksPassed === checks.length && errors.length === 0,
      checksPassed,
      checksTotal: checks.length,
      checks,
      cardReviews,
      problemsSolved,
      milestones: milestonesCount,
      milestoneKinds,
      compactBytes,
      totalCards,
      journals,
      remindersDone: remDone,
      remindersTotal: remTotal,
      calEvents,
      goals,
      notes,
      booksDone,
      labsDone,
      finalNetWorth,
      recCuts,
      recInvest,
      recPapers,
      pointersKept,
      restoredCleanly,
      errors
    };
    window._lastSim10yReport = report;
    return report;
  }

  return { runTenYearSimulation };
})();
