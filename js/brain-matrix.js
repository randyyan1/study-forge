// ==================== CENTRAL EVENT BUS (CROSS-SECTION COMMUNICATION) ====================
window.SFBus = (() => {
  const listeners = new Map();
  return {
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => listeners.get(event)?.delete(fn);
    },
    emit(event, payload) {
      const set = listeners.get(event);
      if (set) set.forEach(fn => { try { fn(payload); } catch (e) { console.warn('SFBus handler error:', event, e); } });
      const wild = listeners.get('*');
      if (wild) wild.forEach(fn => { try { fn({ event, payload }); } catch (e) {} });
    },
    emitLight(event, payload) {
      if (window.SFWorkload && SFWorkload.emitLight) SFWorkload.emitLight(event, payload);
      else this.emit(event, payload);
    }
  };
})();

window.SF_V8_DECISION_MATRIX_MODELS = {
  decisionPrimary: 'gemini-decision-2',
  researchPrimary: 'deep-research-pro-preview',
  defaultPrimary: 'gemini-decision-2',
  fallbacks: ['deep-research-pro-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash'],
  reasoning: ['gemini-decision-2', 'deep-research-pro-preview', 'gemini-4-neon', 'gemini-4-carbon', 'gemini-helium']
};

// ==================== CENTRAL DECISION MATRIX BRAIN ====================
window.SFBrain = (() => {
  const hub = () => {
    S.hub = S.hub || {};
    if (S.hub.roll == null) S.hub.roll = 4;
    S.hub.wotd = S.hub.wotd || {};
    S.hub.st = S.hub.st || {};
    S.hub.defs = S.hub.defs || {};
    S.hub.pass = S.hub.pass || {};
    S.hub.last = S.hub.last || '';
    S.hub.matrixGoals = Array.isArray(S.hub.matrixGoals) ? S.hub.matrixGoals : [];
    return S.hub;
  };
  const ensureMatrix = () => {
    const H = hub();
    H.nightlyActive = true;
    H.matrixGoals = Array.isArray(H.matrixGoals) ? H.matrixGoals : [];
    return H.matrixGoals;
  };

  function seedDefaultMatrixGoals() {
    const list = ensureMatrix();
    const H = hub();
    // Keep Decision Matrix goals off the student profile. Drop untouched starter items.
    H.matrixGoals = list.filter(x => {
      if (!x) return false;
      if (x.id === 'dm-r-1' && !x.done) return false;
      if ((x.id === 'dm-v-1' || /^dm-c-\d+$/.test(String(x.id || ''))) && !x.done) return false;
      return true;
    });
  }

  function daysBetween(fromStr, toStr) {
    const a = new Date(fromStr + 'T12:00:00').getTime();
    const b = new Date(toStr + 'T12:00:00').getTime();
    return Math.round((b - a) / 864e5);
  }

  // Chronological temporality parser: deciphers natural text ("tomorrow", "next month", "in 10 days", "2027-02-01")
  function parseTemporality(expr, baseDate) {
    const base = baseDate || logicalDay();
    const raw = String(expr || '').trim();
    const low = raw.toLowerCase();
    let targetDate = '';
    if (!low) return { expr: '', date: '', daysLeft: null, urgency: 0, horizon: 'unscheduled' };
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      targetDate = raw;
    } else if (/\b(today|tonight|now)\b/.test(low)) {
      targetDate = base;
    } else if (/\b(tomorrow|demain)\b/.test(low)) {
      targetDate = addDays(base, 1);
    } else if (/\b(this weekend|ce week-end)\b/.test(low)) {
      const dow = new Date(base + 'T12:00:00').getDay();
      targetDate = addDays(base, (6 - dow + 7) % 7 || 1);
    } else if (/\b(next week|semaine prochaine)\b/.test(low)) {
      targetDate = addDays(base, 7);
    } else if (/\b(end of month|fin du mois)\b/.test(low)) {
      const dt = new Date(base + 'T12:00:00');
      const eom = new Date(dt.getFullYear(), dt.getMonth() + 1, 0);
      targetDate = eom.toLocaleDateString('en-CA');
    } else if (/\b(next month|mois prochain)\b/.test(low)) {
      targetDate = addDays(base, 30);
    } else if (/\b(next year|an prochain|année prochaine)\b/.test(low)) {
      targetDate = addDays(base, 365);
    } else if (typeof namedCalendarDate === 'function') {
      targetDate = namedCalendarDate(raw, base) || '';
    } else {
      const mIn = low.match(/(?:in|dans)\s+(\d+)\s*(day|days|jour|jours|week|weeks|semaine|semaines|month|months|mois|year|years|an|ans)/);
      if (mIn) {
        const n = +mIn[1] || 0, u = mIn[2];
        const mul = /year|an/.test(u) ? 365 : /month|mois/.test(u) ? 30 : /week|semaine/.test(u) ? 7 : 1;
        targetDate = addDays(base, n * mul);
      } else {
        if (typeof monthDateFromText === 'function') {
          targetDate = monthDateFromText(low, base) || '';
        } else {
          const months = ['january','february','march','april','may','june','july','august','september','october','november','december'];
          const mName = months.findIndex(mn => {
            if (mn === 'may') return typeof mayLooksLikeDate === 'function' ? mayLooksLikeDate(low) : /^\s*may\s*$/.test(low) || /\bmay\s+\d{1,2}\b/.test(low);
            return low.includes(mn);
          });
          if (mName >= 0) {
            const dt = new Date(base + 'T12:00:00');
            let yr = dt.getFullYear();
            const dayM = low.match(new RegExp('\\b' + months[mName] + '\\s+(\\d{1,2})\\b')) || low.match(new RegExp('\\b(\\d{1,2})\\s+' + months[mName] + '\\b'));
            const last = new Date(yr, mName + 1, 0).getDate();
            const dy = dayM ? Math.min(last, Math.max(1, +dayM[1])) : 1;
            const cand = new Date(yr, mName, dy);
            if (cand.getTime() < dt.getTime() - 864e5) cand.setFullYear(yr + 1);
            targetDate = cand.toLocaleDateString('en-CA');
          }
        }
      }
    }
    if (!targetDate) return { expr: raw, date: '', daysLeft: null, urgency: 1, horizon: 'flexible' };
    const daysLeft = daysBetween(base, targetDate);
    const urgency = daysLeft <= 0 ? 5 : daysLeft <= 2 ? 4 : daysLeft <= 7 ? 3 : daysLeft <= 30 ? 2 : 1;
    const horizon = daysLeft < 0 ? 'overdue' : daysLeft === 0 ? 'today' : daysLeft === 1 ? 'tomorrow' : daysLeft <= 7 ? 'week' : daysLeft <= 31 ? 'month' : 'long-term';
    return { expr: raw, date: targetDate, daysLeft, urgency, horizon };
  }

  // ---- Major-Pinned Reminder System ("things said to remember" across Journals & Goals) ----
  window.SFReminderOutputs = window.SFReminderOutputs || [];
  function pinReminder(text, temporality = 'next week', source = 'Journal') {
    const clean = String(text || '').trim().slice(0, 280);
    if (!clean) return null;
    S.mind = S.mind || {};
    S.mind.reminders = Array.isArray(S.mind.reminders) ? S.mind.reminders : [];
    const parsed = parseTemporality(temporality || 'next week', logicalDay());
    const rem = {
      id: 'rem_' + rid(),
      text: clean,
      source: source || 'Journal',
      temporality: parsed.expr || 'next week',
      dueDate: parsed.date || addDays(logicalDay(), 7),
      pinned: true,
      priority: 'major',
      done: false,
      created: logicalDay()
    };
    S.mind.reminders.push(rem);
    if (S.mind.reminders.length > 250) S.mind.reminders = S.mind.reminders.slice(-250);
    if (typeof placeReminderOnCalendar === 'function') placeReminderOnCalendar(rem);
    save();
    window.SFReminderOutputs.forEach(fn => { try { fn(rem); } catch (_) {} });
    SFBus.emit('reminder:pinned', rem);
    return rem;
  }
  function extractRemindersFromText(text, source = 'Journal') {
    const raw = String(text || '').trim();
    if (!raw) return 0;
    const cueRe = /(?:remember to|don't forget to|do not forget|remind me to|need to remember|note to self|ne pas oublier de|rappelle-moi de)\s+([^.!?\n]{4,140})/gi;
    let m, added = 0;
    while ((m = cueRe.exec(raw)) !== null && added < 3) {
      const phrase = m[1].trim();
      const tempMatch = phrase.match(/\b(today|tomorrow|tonight|this weekend|next week|next month|end of month|next year|in \d+ (?:days?|weeks?|months?)|sunday|monday|tuesday|wednesday|thursday|friday|saturday|dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)\b/i);
      const tExpr = tempMatch ? tempMatch[1] : 'next week';
      if (!(S.mind.reminders || []).some(r => !r.done && r.text.toLowerCase() === phrase.toLowerCase())) {
        pinReminder(phrase, tExpr, source);
        added++;
      }
    }
    return added;
  }
  function dueReminders(refDay) {
    const d = refDay || logicalDay();
    return ((S.mind && S.mind.reminders) || [])
      .filter(r => !r.done && (!r.dueDate || r.dueDate <= d))
      .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')));
  }

  // ---- Unlimited Background Milestone Ledger (no preprogrammed achievements, sorted silently by kind) ----
  function recordMilestone(kind, title, meta = {}) {
    const k = String(kind || 'General').trim();
    const ti = String(title || '').trim();
    if (!ti) return null;
    S.mind = S.mind || {};
    S.mind.milestoneLedger = Array.isArray(S.mind.milestoneLedger) ? S.mind.milestoneLedger : [];
    const entry = {
      id: 'ms_' + rid(),
      kind: k,
      title: ti,
      d: meta.d || logicalDay(),
      val: meta.val != null ? meta.val : null,
      src: meta.src || ''
    };
    S.mind.milestoneLedger.push(entry);
    // Keep ledger bounded in compact memory across multi-year usage while counting totals
    S.mind.milestoneTotals = S.mind.milestoneTotals && typeof S.mind.milestoneTotals === 'object' ? S.mind.milestoneTotals : {};
    S.mind.milestoneTotals[k] = (+S.mind.milestoneTotals[k] || 0) + 1;
    if (S.mind.milestoneLedger.length > 400) S.mind.milestoneLedger = S.mind.milestoneLedger.slice(-400);
    return entry;
  }
  function milestoneCounts() {
    const byKind = Object.assign({}, (S.mind && S.mind.milestoneTotals) || {});
    if (!Object.keys(byKind).length && S.mind && Array.isArray(S.mind.milestoneLedger)) {
      S.mind.milestoneLedger.forEach(m => { byKind[m.kind] = (byKind[m.kind] || 0) + 1; });
    }
    const total = Object.values(byKind).reduce((a, n) => a + (+n || 0), 0);
    return { total, byKind };
  }

  // ---- 7-Day Half-Life Decay for Matrix Search Pointers ----
  function decayMatrixPointers(refDay) {
    if (!S.problems || !Array.isArray(S.problems.matrixPointers)) return [];
    const nowMs = refDay ? new Date(refDay + 'T12:00:00').getTime() : Date.now();
    const halfLifeMs = 7 * 864e5;
    S.problems.matrixPointers = S.problems.matrixPointers
      .map(pt => {
        const age = Math.max(0, nowMs - (+pt.ts || nowMs));
        const decayed = (+pt.weight || 1) * Math.pow(0.5, age / halfLifeMs);
        return Object.assign({}, pt, { score: Math.round(decayed * 100) / 100 });
      })
      .filter(pt => pt.score >= 0.08)
      .sort((a, b) => b.score - a.score)
      .slice(0, 24);
    return S.problems.matrixPointers;
  }

  function computeExamPace(al, d) {
    if (!al || !al.ev) return null;
    const daysLeft = Math.max(0, daysBetween(d, al.ev.date));
    const paceDays = Math.max(1, daysLeft);
    const when = daysLeft === 0 ? 'today' : daysLeft === 1 ? 'in 1d' : `in ${daysLeft}d`;
    const remaining = al.due > 0 ? al.due : al.matched.length;
    const perDay = remaining > 0 ? Math.ceil(remaining / paceDays) : 0;

    // Match exam title tokens against S.plan.courses for live courseStats() gap context
    const courses = (S.plan && Array.isArray(S.plan.courses)) ? S.plan.courses : [];
    const q = String(al.ev.title || '').toLowerCase();
    const toks = q.split(/[^a-z0-9à-ÿ]+/i).filter(x => x.length >= 3 && !['exam','test','quiz','midterm','final','deadline','due','paper','lab','review','study','class','course'].includes(x));
    const matchedCourse = courses.find(c => {
      const cn = String(c.name || '').toLowerCase();
      return cn && (q.includes(cn) || toks.some(t => cn.includes(t)));
    }) || null;
    const cStats = matchedCourse ? courseStats(matchedCourse) : null;
    const courseNote = (matchedCourse && cStats && cStats.curAvg != null)
      ? ` · Course ${cStats.curAvg.toFixed(0)}% / ${matchedCourse.target}% target`
      : '';

    const paceNote = perDay > 0
      ? ` · ${perDay} card${perDay === 1 ? '' : 's'}/day to clear linked deck`
      : (al.matched.length ? ' · Linked deck caught up' : ' · Prep checklist & key concepts');

    return {
      daysLeft,
      targetCount: remaining,
      perDay,
      title: al.ev.title,
      date: al.ev.date,
      courseName: matchedCourse ? matchedCourse.name : '',
      courseAvg: cStats ? cStats.curAvg : null,
      courseTarget: matchedCourse ? matchedCourse.target : null,
      summary: `${al.ev.title} ${when}${paceNote}${courseNote}`
    };
  }

  function computeSignals() {
    const rev = `${S.t || 0}|${logicalDay()}|${(S.cards || []).length}|${(S.problems && S.problems.hist || []).length}|${(S.lib || []).length}|${(S.mind && S.mind.journal || []).length}`;
    if (window.SFWorkload && SFWorkload.memo) {
      return SFWorkload.memo('brain:signals', rev, computeSignalsUncached);
    }
    return computeSignalsUncached();
  }

  function computeSignalsUncached() {
    const d = logicalDay();
    const now = Date.now();
    const hr = new Date().getHours();
    const cards = S.cards || [];
    const dueCardsList = cards.filter(c => (c.due || 0) <= now);
    const leeches = cards.filter(c => c.leech || (c.lapses || 0) >= 4);

    const words = S.words || [];
    const dueWords = words.filter(w => (w.due || 0) <= now);
    const weakWords = words.filter(w => w.lvl <= 2);

    const events = (S.plan && S.plan.events) || [];
    const todayEvents = events.filter(e => e.date === d).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    const upcomingExams = upcomingExamAlerts();
    const examPaces = upcomingExams.map(al => computeExamPace(al, d)).filter(Boolean);
    const nextExam = upcomingExams[0] || null;
    const examPace = examPaces[0] || null;

    const booksActive = (S.books || []).filter(b => b.st !== 'done');
    const primaryBook = booksActive[0] || null;
    const readerDocs = S.lib || [];
    const primaryDoc = readerDocs[readerDocs.length - 1] || null;

    const journals = (S.mind && S.mind.journal) || [];
    const journaledToday = journals.some(j => j.d === d);
    const lastJournal = journals.length ? journals[journals.length - 1] : null;
    const daysSinceJournal = lastJournal ? Math.max(0, daysBetween(lastJournal.d, d)) : null;
    const dueEchoes = ((S.mind && S.mind.echoes) || []).filter(e => !e.seen && e.resurfaceDate <= d);
    const jobAccounts = (S.briefing && S.briefing.accounts && typeof S.briefing.accounts === 'object') ? S.briefing.accounts : {};
    const connectedJobAccounts = ['instagram', 'linkedin', 'indeed'].filter(k => jobAccounts[k] && jobAccounts[k].connected);
    const jobAccountText = connectedJobAccounts.map(k => [k, jobAccounts[k].name, jobAccounts[k].summary].filter(Boolean).join(' ')).join('\n');

    const focusToday = ((S.mind && S.mind.focus) || {})[d] || 0;
    const revToday = ((S.mind && S.mind.rev) || {})[d] || 0;
    const probSum = (window.SFProblems && SFProblems.getSummary)
      ? SFProblems.getSummary()
      : { today: 0, goal: +(S.brain && S.brain.policy && S.brain.policy.dailyProblemGoal) || 3, remaining: 3, weak: [], summary: '0/3 solved today' };

    const courses = (S.plan && S.plan.courses) || [];
    const courseGaps = courses.map(c => {
      const st = courseStats(c);
      const gap = st.curAvg != null ? (c.target - st.curAvg) : null;
      return { course: c, st, gap };
    }).filter(x => x.gap != null && x.gap > 0).sort((a, b) => b.gap - a.gap);

    const goals = (S.plan && S.plan.goals) || [];
    const transcripts = (S.plan && Array.isArray(S.plan.transcripts)) ? S.plan.transcripts : [];
    const latestTranscript = transcripts.length ? transcripts[transcripts.length - 1] : null;
    const transcriptPrograms = [...new Set(transcripts.map(t => t && (t.programName || t.programCode)).filter(Boolean))];
    const transcriptCourseRows = transcripts.reduce((n, t) => n + ((t && Array.isArray(t.courses)) ? t.courses.length : 0), 0);
    const transcriptCategories = {};
    transcripts.forEach(t => (t.courses || []).forEach(c => {
      const k = c && (c.categoryLabel || c.category);
      if (k) transcriptCategories[k] = (transcriptCategories[k] || 0) + 1;
    }));
    goals.forEach(g => {
      let tp = g.temporality ? parseTemporality(g.temporality, d) : null;
      if (tp && tp.date) g.date = tp.date;
      else if (g.date) tp = parseTemporality(g.date, d);
      if (!tp) return;
      g._urgency = tp.urgency;
      g._daysLeft = tp.daysLeft;
      g._horizon = tp.horizon;
    });
    const stalledGoals = goals.filter(g => (+g.prog || 0) < 100).sort((a, b) => (b._urgency || 0) - (a._urgency || 0) || (+a.prog || 0) - (+b.prog || 0));
    const pinnedDue = dueReminders(d);
    decayMatrixPointers(d);

    const H = hub();
    const stToday = (H.st && H.st[d] || []).reduce((a, x) => a + (+x.m || 0), 0);
    const stAvg = Math.round([...Array(7)].reduce((s, _, i) => s + ((H.st && H.st[addDays(d, -i)]) || []).reduce((a, x) => a + (+x.m || 0), 0), 0) / 7);
    const wotd = (H.wotd && H.wotd[d]) || null;

    // Card response-time dimension (Anki latency + cognitive load signals)
    const timedCards = cards.filter(c => +c.avgSec > 0);
    const avgCardSec = timedCards.length ? Math.round((timedCards.reduce((a, c) => a + (+c.avgSec || 0), 0) / timedCards.length) * 10) / 10 : 0;
    const slowCards = timedCards.filter(c => (+c.avgSec || 0) >= 18).length;
    const todayLapses = cards.reduce((acc, c) => acc + (c.confHist || []).filter(x => x.d === d && x.q === 0).length, 0);
    const highLapses = cards.filter(c => (c.lapses || 0) >= 3).length;
    const isLateNight = (hr >= 22 || hr < 4);
    const screenSpike = (stToday >= 90 && isLateNight) || (stToday > 0 && stAvg > 0 && stToday > stAvg * 1.25);
    const fatigueRisk = (todayLapses >= 3 && (isLateNight || screenSpike || focusToday >= 60))
      || (highLapses >= 4 && (screenSpike || (isLateNight && stToday >= 45) || focusToday >= 90))
      || (focusToday >= 100 && !journaledToday);

    return {
      day: d,
      dueCardsCount: dueCardsList.length,
      totalCards: cards.length,
      avgCardSec,
      slowCards,
      leeches,
      dueWords,
      weakWords,
      todayEvents,
      upcomingExams,
      examPaces,
      nextExam,
      examPace,
      fatigueRisk,
      todayLapses,
      highLapses,
      isLateNight,
      screenSpike,
      booksActive,
      primaryBook,
      primaryDoc,
      journaledToday,
      daysSinceJournal,
      dueEchoes,
      connectedJobAccounts,
      jobAccountText,
      focusToday,
      revToday,
      probToday: probSum.today,
      probGoal: probSum.goal,
      probRemaining: probSum.remaining,
      probWeak: probSum.weak,
      probSummary: probSum.summary,
      probQaCount: (S.problems && Array.isArray(S.problems.qaDb)) ? S.problems.qaDb.length : 0,
      probQaRecent: (S.problems && Array.isArray(S.problems.qaDb)) ? S.problems.qaDb.slice(0, 8) : [],
      courseGaps,
      latestTranscript,
      transcriptPrograms,
      transcriptCourseRows,
      transcriptCategories,
      stalledGoals,
      pinnedDue,
      milestoneCounts: milestoneCounts(),
      stToday,
      stAvg,
      wotd,
      hasBrief: !!(S.brain && S.brain.brief && (S.brain.brief.studyCue || S.brain.brief.journalThread))
    };
  }

  function getMatrix(opts = {}) {
    const pw = opts && opts.previewWeights ? JSON.stringify(opts.previewWeights) : '';
    const mc = ensureMatrixCriteria();
    const evCount = Object.keys(mc.evidence || {}).length;
    const nnSteps = (S.brain && S.brain.neuralNet && S.brain.neuralNet.steps) || 0;
    const nnOn = (window.SFNeuralNet && SFNeuralNet.isEnabled && SFNeuralNet.isEnabled()) ? 1 : 0;
    const latestTr = (S.plan && Array.isArray(S.plan.transcripts) && S.plan.transcripts.length) ? S.plan.transcripts[S.plan.transcripts.length - 1] : null;
    const daily = S.briefing && S.briefing.daily;
    const jobRev = daily ? `${daily.d || ''}|${(daily.items || []).map(j => j && (j.url || '') + ':' + (j.payHour || j.pay || '') + ':' + (j.distanceKm == null ? '' : j.distanceKm)).join(',')}` : '';
    const accSig = ['instagram', 'linkedin', 'indeed'].map(k => {
      const a = S.briefing && S.briefing.accounts && S.briefing.accounts[k];
      return a && a.connected ? (k + ':' + (a.summary || a.name || '1')) : '';
    }).join(',');
    const learned = (S.brain && S.brain.choiceModel && S.brain.choiceModel.choices) || 0;
    const rev = `${S.t || 0}|${logicalDay()}|${learned}|${new Date().getHours()}|${(S.cards || []).length}|${(S.problems && S.problems.hist || []).length}|${nnOn}|${nnSteps}|${mc.manualOverride ? 1 : 0}|${evCount}|${(S.plan && S.plan.transcripts || []).length}|${latestTr ? (latestTr.gpa || '') + ':' + (latestTr.id || '') : ''}|${jobRev}|${accSig}|${((S.mind && S.mind.journal) || []).length}|${window.SFShift && SFShift.reachOut() ? 1 : 0}|${pw}`;
    if (window.__sfMatrixBuilding) return { signals: {}, quads: { do: [], schedule: [], quick: [], reflect: [] }, criteria: null, stateContext: null, rankFlips: [] };
    if (!pw && window.SFWorkload && SFWorkload.memo) {
      return SFWorkload.memo('brain:matrix', rev, () => getMatrixUncached(opts));
    }
    return getMatrixUncached(opts);
  }

  function deadlineUrgency(daysLeft) {
    if (daysLeft == null) return 0.45;
    if (daysLeft < -14) return 0.4;
    return daysLeft <= 0 ? 0.95 : daysLeft <= 2 ? 0.88 : daysLeft <= 7 ? 0.72 : daysLeft <= 30 ? 0.55 : 0.4;
  }

  function getMatrixUncached(opts = {}) {
    window.__sfMatrixBuilding = true;
    try {
    return buildMatrix(opts);
    } finally {
      window.__sfMatrixBuilding = false;
    }
  }

  function buildMatrix(opts = {}) {
    const sig = computeSignals();
    const quads = { do: [], schedule: [], quick: [], reflect: [] };

    // === AUTO-DERIVED CROSS-SECTION SIGNALS ===
    if (sig.nextExam) {
      const daysLeft = Math.max(0, daysBetween(sig.day, sig.nextExam.ev.date));
      const when = daysLeft === 0 ? 'Today' : daysLeft === 1 ? 'Tomorrow' : `in ${daysLeft}d`;
      quads.do.push({
        id: 'auto-exam-' + sig.nextExam.ev.id,
        hint: { urgency: daysLeft <= 1 ? 0.98 : Math.max(0.6, 0.98 - 0.04 * (daysLeft - 1)) },
        auto: true,
        source: 'Plan ↔ Study',
        title: `${sig.nextExam.ev.title} (${when})`,
        detail: sig.examPace ? sig.examPace.summary : `Prep checklist & key concepts`,
        cta: sig.nextExam.matched.length ? 'Study Linked' : 'Open Plan',
        action: sig.nextExam.matched.length
          ? { type: 'examPrep', id: sig.nextExam.ev.id }
          : { type: 'route', g: 'plan', s: 'agenda' }
      });
    }

    if (sig.leeches.length) {
      const c0 = sig.leeches[0];
      quads.do.push({
        id: 'auto-leech',
        auto: true,
        source: 'Study ↔ Tracking',
        title: `${sig.leeches.length} leech card${sig.leeches.length > 1 ? 's' : ''} stalling`,
        detail: `Hardest: ${String(c0.front || '').slice(0, 52)}`,
        cta: 'Fix Now',
        action: { type: 'leechFix', id: c0.id }
      });
    }

    const near = window.SFShift ? SFShift.reachOut() : null;
    if (near) {
      quads.do.push({
        id: 'auto-day-' + near.fact.key.replace(/[^\w-]+/g, '-'),
        hint: { urgency: 0.96, impact: 0.9, effortMin: 5 },
        auto: true,
        source: 'Remembered',
        title: near.title,
        detail: near.detail,
        cta: 'Open calendar',
        action: { type: 'route', g: 'plan', s: 'agenda' }
      });
    }

    if (sig.pinnedDue.length) {
      const r0 = sig.pinnedDue[0];
      quads.do.push({
        id: 'auto-reminder-' + r0.id,
        hint: { urgency: 0.9, impact: 0.82, effortMin: 5 },
        auto: true,
        source: 'Reminder',
        title: r0.text,
        detail: `You asked to be reminded${sig.pinnedDue.length > 1 ? ` · ${sig.pinnedDue.length - 1} more waiting` : ''}`,
        cta: 'Open reminders',
        action: { type: 'route', g: 'journal', s: 'write' }
      });
    }

    if (sig.dueEchoes.length) {
      quads.do.push({
        id: 'auto-echo',
        auto: true,
        source: 'Journal',
        title: `${sig.dueEchoes.length} Memory Echo surfaced`,
        detail: sig.dueEchoes[0].title || 'Saved moment ready for perspective',
        cta: 'Read Echo',
        action: { type: 'route', g: 'journal', s: 'recaps' }
      });
    }

    if ((sig.connectedJobAccounts || []).length) {
      const names = sig.connectedJobAccounts.map(k => k === 'linkedin' ? 'LinkedIn' : k === 'indeed' ? 'Indeed' : 'Instagram');
      quads.schedule.push({
        id: 'auto-job-accounts',
        auto: true,
        source: 'Jobs ↔ Accounts',
        title: `${names.join(' and ')} connected`,
        detail: String(sig.jobAccountText || 'Connected accounts can refine job search').slice(0, 160),
        cta: 'Open jobs',
        action: { type: 'route', g: 'plan', s: 'cal' }
      });
    }

    if (sig.dueCardsCount > 0 && !sig.nextExam) {
      quads.do.push({
        id: 'auto-due',
        hint: {
          urgency: 0.68 + 0.17 * Math.min(1, sig.dueCardsCount / 60),
          effortMin: Math.max(3, Math.min(45, Math.round(sig.dueCardsCount * (sig.avgCardSec || 9) / 60)))
        },
        auto: true,
        source: 'Study',
        title: `Clear ${sig.dueCardsCount} due flashcard${sig.dueCardsCount > 1 ? 's' : ''}`,
        detail: sig.revToday ? `${sig.revToday} reviewed today` : 'Protect your daily retention rhythm',
        cta: 'Review',
        action: { type: 'route', g: 'study', s: 'review' }
      });
    }

    if (sig.courseGaps.length) {
      const top = sig.courseGaps[0];
      quads.schedule.push({
        id: 'auto-gpa-' + top.course.id,
        hint: { impact: Math.min(0.9, 0.6 + top.gap * 0.02) },
        auto: true,
        source: 'Grades ↔ Study',
        title: `${top.course.name}: ${top.gap.toFixed(1)}% below target`,
        detail: `Now ${top.st.curAvg.toFixed(1)}% / Goal ${top.course.target}%`,
        cta: 'Open GPA',
        action: { type: 'route', g: 'plan', s: 'grades' }
      });
    }

    if (sig.latestTranscript) {
      const tr = sig.latestTranscript;
      quads.schedule.push({
        id: 'auto-transcript-gpa-' + (tr.id || 'latest'),
        auto: true,
        source: 'Transcript ↔ Program',
        title: `${tr.programName || tr.programCode || 'Program'} GPA ${tr.gpa == null ? '—' : Number(tr.gpa).toFixed(2)}`,
        detail: `${sig.transcriptPrograms.length} program${sig.transcriptPrograms.length === 1 ? '' : 's'} · ${sig.transcriptCourseRows} course rows · ${tr.gradedCredits || 0} graded credits · classes stay unapproved until you approve them`,
        cta: 'Open GPA',
        action: { type: 'route', g: 'plan', s: 'grades' }
      });
    }

    if (sig.primaryBook) {
      const pc = sig.primaryBook.pages ? Math.min(100, Math.round(sig.primaryBook.page / sig.primaryBook.pages * 100)) : 0;
      quads.schedule.push({
        id: 'auto-book-' + sig.primaryBook.id,
        auto: true,
        source: 'Reading ↔ Journal',
        title: `Continue “${sig.primaryBook.title}”`,
        detail: sig.primaryBook.pages ? `${pc}% · p.${sig.primaryBook.page}/${sig.primaryBook.pages}` : `p.${sig.primaryBook.page || 0} logged`,
        cta: 'Log Pages',
        action: { type: 'route', g: 'read', s: 'books' }
      });
    } else if (sig.primaryDoc) {
      quads.schedule.push({
        id: 'auto-doc-' + sig.primaryDoc.id,
        auto: true,
        source: 'Reader',
        title: `Resume “${sig.primaryDoc.title}”`,
        detail: `Page ${(sig.primaryDoc.pos || 0) + 1}/${sig.primaryDoc.n}`,
        cta: 'Open Reader',
        action: { type: 'route', g: 'read', s: 'reader', docId: sig.primaryDoc.id }
      });
    }

    if (sig.stalledGoals.length) {
      const g0 = sig.stalledGoals[0];
      const left = Number.isFinite(g0._daysLeft) ? g0._daysLeft : null;
      // A goal due within two days belongs in Do. Long-abandoned ones stay out of the way.
      const dueNow = left != null && left <= 2 && left >= -14;
      quads[dueNow ? 'do' : 'schedule'].push({
        id: 'auto-goal-' + g0.id,
        hint: { urgency: deadlineUrgency(left), impact: dueNow ? 0.82 : 0.65 },
        auto: true,
        source: 'Tracking',
        title: `Advance: ${g0.title}`,
        detail: `${g0.prog || 0}% complete · ${left == null ? (g0.cat || 'Goal') : left < 0 ? `${-left}d overdue` : left === 0 ? 'due today' : `due in ${left}d`}`,
        cta: 'Update Goal',
        action: { type: 'route', g: 'plan', s: 'goals' }
      });
    }

    if (sig.probWeak && sig.probWeak.length) {
      const pw = sig.probWeak[0];
      quads.schedule.push({
        id: 'auto-prob-weak-' + pw.track,
        auto: true,
        source: 'Problems ↔ Brain',
        title: `Remediate ${pw.label}: ${pw.unit}`,
        detail: `Adaptive practice to clear weak unit`,
        cta: 'Practice',
        action: { type: 'problemPractice', track: pw.track, unit: pw.unit }
      });
    }

    if (sig.probQaRecent && sig.probQaRecent.length) {
      const qa0 = sig.probQaRecent[0];
      quads.schedule.push({
        id: 'auto-prob-qa',
        auto: true,
        source: 'Problems Q&A ↔ Matrix',
        title: `Reinforce ${qa0.unit} (${sig.probQaCount} Q&A logged)`,
        detail: `Recent question: "${String(qa0.q || '').slice(0, 68)}"`,
        cta: 'Practice Topic',
        action: { type: 'problemPractice', track: qa0.track, unit: qa0.unit }
      });
    }

    if (sig.probRemaining > 0) {
      quads.quick.push({
        id: 'auto-prob-daily',
        auto: true,
        source: 'Problems',
        title: `Solve ${sig.probRemaining} problem${sig.probRemaining === 1 ? '' : 's'} today`,
        detail: sig.probSummary,
        cta: 'Open Problems',
        action: { type: 'route', g: 'study', s: 'problems' }
      });
    }

    if (!sig.journaledToday) {
      quads.quick.push({
        id: 'auto-journal',
        auto: true,
        source: 'Journal',
        title: '1-minute daily check-in',
        detail: sig.daysSinceJournal ? `Last entry ${sig.daysSinceJournal}d ago` : 'Capture one clear thought or paper photo',
        cta: 'Write',
        action: { type: 'route', g: 'journal', s: 'write' }
      });
    }

    if (sig.dueWords.length) {
      quads.quick.push({
        id: 'auto-words',
        auto: true,
        source: 'Mind ↔ Study',
        title: `${sig.dueWords.length} word${sig.dueWords.length > 1 ? 's' : ''} ready to drill`,
        detail: sig.weakWords.length ? `${sig.weakWords.length} still at Level 1–2` : 'Quick pronunciation & recall check',
        cta: 'Drill',
        action: { type: 'route', g: 'mind', s: 'words' }
      });
    }

    if (sig.focusToday < 25) {
      quads.quick.push({
        id: 'auto-focus',
        auto: true,
        source: 'Mind',
        title: `Start a ${(S.brain && S.brain.policy && S.brain.policy.defaultFocusMin) || 25}m focus sprint`,
        detail: sig.focusToday ? `${sig.focusToday}m logged today` : 'No focus session logged yet today',
        cta: 'Focus',
        action: { type: 'route', g: 'mind', s: 'focus' }
      });
    }

    if (sig.fatigueRisk) {
      const cues = [];
      if (sig.todayLapses) cues.push(`${sig.todayLapses} lapse${sig.todayLapses === 1 ? '' : 's'} today`);
      else if (sig.highLapses) cues.push(`${sig.highLapses} tricky cards`);
      if (sig.focusToday) cues.push(`${sig.focusToday}m focus`);
      if (sig.screenSpike) cues.push(`${sig.stToday}m screen time`);
      if (sig.isLateNight) cues.push('late night');
      quads.quick.unshift({
        id: 'auto-fatigue',
        auto: true,
        source: 'Load Guard',
        title: 'Lighten load: 10m reset or Quick Wins',
        detail: `${cues.join(' · ')} — protect retention with a brief pause before pushing harder.`,
        cta: '10m Reset',
        action: { type: 'route', g: 'mind', s: 'focus' }
      });
    }

    if (sig.stToday > 0 && sig.stAvg > 0 && sig.stToday > sig.stAvg * 1.15) {
      quads.reflect.push({
        id: 'auto-st',
        auto: true,
        source: 'Screen Time',
        title: `Screen time trending high (${sig.stToday}m)`,
        detail: `Above your 7-day avg (${sig.stAvg}m/day)`,
        cta: 'Review',
        action: { type: 'route', g: 'plan', s: 'screentime' }
      });
    }

    quads.reflect.push({
      id: 'auto-daily',
      auto: true,
      source: 'Daily Matrix',
      title: 'Today’s Read & Literature',
      detail: sig.hasBrief ? (S.brain.brief.studyCue || 'Fresh brief ready') : 'Curated reading & research',
      cta: 'Open',
      action: { type: 'route', g: 'journal', s: 'daily' }
    });

    const brief = S.briefing || {};
    const day = typeof logicalDay === 'function' ? logicalDay() : '';
    const raw = brief.daily && brief.daily.d === day ? (brief.daily.items || []) : [];
    const kept = window.SFJobs && SFJobs.keepStrongJobs ? SFJobs.keepStrongJobs(raw.filter(j => j && j.verified)) : [];
    kept.forEach((job, i) => {
      const pay = job.payHour ? `$${Number(job.payHour).toFixed(2).replace(/\.00$/, '')}/hour` : (job.pay || '');
      const dist = job.distanceKm > 0 ? `${job.distanceKm} km` : '';
      quads.schedule.push({
        id: 'auto-job-' + (job.id || i),
        auto: true,
        source: 'Job Search',
        title: String(job.title || ''),
        detail: [job.org, job.location, dist, pay].filter(Boolean).join(' · '),
        cta: 'Open',
        jobUrl: job.url || '',
        job,
        action: job.url ? { type: 'openUrl', url: job.url } : { type: 'route', g: 'settings', s: '' }
      });
    });

    // === USER CUSTOM MATRIX TASKS ===
    ensureMatrix().forEach(item => {
      const q = quads[item.quadrant] ? item.quadrant : 'schedule';
      quads[q].push({
        id: item.id,
        auto: false,
        done: !!item.done,
        lane: item.lane || 'academic',
        source: item.lane === 'personal' ? 'Personal' : 'Academic',
        title: item.title,
        detail: item.rationale || '',
        hint: item.due ? { urgency: deadlineUrgency(daysBetween(sig.day, item.due)) } : null,
        quadrant: q
      });
    });

    // === CALIBRATED MULTI-CRITERIA SCORING, STATE GATING, BLOCKERS & PARETO DOMINANCE ===
    const allItems = [];
    ['do', 'schedule', 'quick', 'reflect'].forEach(qk => {
      quads[qk].forEach(it => { it.quadrant = it.quadrant || qk; allItems.push(it); });
    });
    const scored = scoreMatrixOptions(allItems, sig, opts);
    if (opts && opts.previewWeights) {
      // keep preview ranks computed inside scoreMatrixOptions
    }
    const sortByScore = list => {
      if (list.length <= 1) return list;
      return list.slice().sort((a, b) => {
        if (!!a.done !== !!b.done) return a.done ? 1 : -1;
        return (b.activeScore || 0) - (a.activeScore || 0);
      });
    };
    quads.do = sortByScore(quads.do);
    quads.schedule = sortByScore(quads.schedule);
    quads.quick = sortByScore(quads.quick);
    quads.reflect = sortByScore(quads.reflect);
    const rankedJobs = quads.schedule.filter(it => /^auto-job-/.test(it.id) && it.job);
    if (rankedJobs.length > 4) {
      const keep = new Set(rankedJobs.slice(0, 4).map(it => it.id));
      quads.schedule = quads.schedule.filter(it => !it.job || keep.has(it.id));
    }

    return { signals: sig, quads, criteria: scored.criteria, stateContext: scored.stateContext, rankFlips: scored.rankFlips };
  }

  function ensureMatrixCriteria() {
    const H = hub();
    if (!H.matrixCriteria || typeof H.matrixCriteria !== 'object') {
      H.matrixCriteria = {
        manual: { impact: 0.35, urgency: 0.30, effort: 0.15, risk: 0.20 },
        empirical: { impact: 0.35, urgency: 0.30, effort: 0.15, risk: 0.20 },
        manualOverride: false,
        lastScores: {},
        evidence: {}
      };
    }
    const mc = H.matrixCriteria;
    mc.manual = Object.assign({ impact: 0.35, urgency: 0.30, effort: 0.15, risk: 0.20 }, mc.manual || {});
    mc.empirical = Object.assign({ impact: 0.35, urgency: 0.30, effort: 0.15, risk: 0.20 }, mc.empirical || {});
    mc.manualOverride = !!mc.manualOverride;
    mc.lastScores = mc.lastScores && typeof mc.lastScores === 'object' ? mc.lastScores : {};
    mc.evidence = mc.evidence && typeof mc.evidence === 'object' ? mc.evidence : {};
    mc.kinds = mc.kinds && typeof mc.kinds === 'object' ? mc.kinds : {};
    return mc;
  }

  // ---- Which kinds of suggestion actually get used ----
  // Each kind (book, goal, echo...) keeps a running follow-through value from -1 to 1.
  function suggestionKind(id) {
    const m = String(id || '').match(/^auto-([a-z]+)/);
    return m ? m[1] : '';
  }
  function learnSuggestion(id, signal) {
    const kind = suggestionKind(id);
    if (!kind || !Number.isFinite(+signal)) return null;
    const mc = ensureMatrixCriteria();
    const cur = +mc.kinds[kind] || 0;
    mc.kinds[kind] = Math.round((cur + 0.2 * (Math.max(-1, Math.min(1, +signal)) - cur)) * 1000) / 1000;
    save();
    return mc.kinds[kind];
  }
  function suggestionPoints(id, mc) {
    const kind = suggestionKind(id);
    const pts = (+mc.kinds[kind] || 0) * 8;
    // Ignoring an exam or a rest prompt never makes it matter less.
    return kind === 'exam' || kind === 'fatigue' || kind === 'day' ? Math.max(0, pts) : pts;
  }
  // Call when the user opens a suggestion, so the outcome that follows can train the matrix.
  function startDecision(id) {
    const mat = getMatrix();
    const all = ['do', 'schedule', 'quick', 'reflect'].flatMap(k => mat.quads[k] || []);
    const item = all.find(x => x.id === id);
    if (!item) return null;
    snapshotMatrixScores(all);
    learnSuggestion(id, 0.5);
    if (/^auto-day-/.test(id) && window.SFShift) SFShift.reachedOut();
    if (!window.SFBehavior || !SFBehavior.recordDecisionRun) return null;
    return SFBehavior.recordDecisionRun({
      optionId: item.id,
      criteriaWeights: mat.criteria ? mat.criteria.blended : null,
      estEffortMin: item.calibratedEffortMin || item.estEffortMin || 15,
      confidence: item.confidence || 'Med',
      blockers: item.blockers || [],
      predictedScore: (item.activeScore || 50) / 100,
      section: item.section || 'study',
      topic: item.title
    });
  }

  function skipDecision(id) {
    learnSuggestion(id, -0.5);
    const kind = suggestionKind(id);
    if (!kind || kind === 'exam' || kind === 'fatigue') return;
    const mat = getMatrix();
    const item = ['do', 'schedule', 'quick', 'reflect'].flatMap(k => mat.quads[k] || []).find(x => x.id === id);
    if (item) SFBus.emit('decision:outcome', { optionId: id, section: item.section, actualOutcome: 0.25, success: false });
  }

  function normalizeWeights(w) {
    const keys = ['impact', 'urgency', 'effort', 'risk'];
    const clean = {};
    let sum = 0;
    keys.forEach(k => { clean[k] = Math.max(0.05, Number(w && w[k]) || 0.25); sum += clean[k]; });
    keys.forEach(k => { clean[k] = Math.round((clean[k] / (sum || 1)) * 1000) / 1000; });
    return clean;
  }

  function getCriteriaWeights(previewManual) {
    const mc = ensureMatrixCriteria();
    const manual = normalizeWeights(previewManual || mc.manual);
    const empirical = normalizeWeights(mc.empirical);
    const blended = normalizeWeights({
      impact: manual.impact * 0.55 + empirical.impact * 0.45,
      urgency: manual.urgency * 0.55 + empirical.urgency * 0.45,
      effort: manual.effort * 0.55 + empirical.effort * 0.45,
      risk: manual.risk * 0.55 + empirical.risk * 0.45
    });
    const divergence = {};
    ['impact', 'urgency', 'effort', 'risk'].forEach(k => {
      divergence[k] = Math.round((empirical[k] - manual[k]) * 100);
    });
    return { manual, empirical, blended, divergence, manualOverride: !!mc.manualOverride };
  }

  function inferItemSection(it) {
    const act = it && it.action;
    if (act && act.g === 'study') return act.s === 'problems' ? 'problems' : act.s === 'notes' ? 'notes' : act.s === 'qm' ? 'test' : 'study';
    if (act && act.type === 'problemPractice') return 'problems';
    if (act && act.type === 'examPrep') return 'study';
    if (act && act.type === 'leechFix') return 'study';
    if (act && act.g === 'read') return 'read';
    if (act && act.g === 'journal') return 'journal';
    if (act && act.g === 'mind') return 'mind';
    if (act && (act.g === 'plan' || act.g === 'tracking' || act.g === 'finance')) return 'plan';
    const src = String((it && it.source) || '').toLowerCase();
    if (/problem|qa/.test(src)) return 'problems';
    if (/read|book/.test(src)) return 'read';
    if (/journal|echo/.test(src)) return 'journal';
    if (/mind|word|focus/.test(src)) return 'mind';
    if (/grade|plan|track|screen|job/.test(src)) return 'plan';
    return 'study';
  }

  function scoreMatrixOptions(items, sig, opts = {}) {
    const mc = ensureMatrixCriteria();
    const baseCriteria = getCriteriaWeights(null);
    const activeCriteria = opts && opts.previewWeights ? getCriteriaWeights(opts.previewWeights) : baseCriteria;
    const fatInfo = (window.SFBehavior && SFBehavior.getSessionFatigue) ? SFBehavior.getSessionFatigue() : { elapsedMin: 0, accRatio: 0.8, fatigueIndex: 0 };
    const nnPred = (window.SFNeuralNet && SFNeuralNet.predict) ? SFNeuralNet.predict() : null;
    const useNnAff = !!(nnPred && nnPred.activeSource && nnPred.activeSource.activity === 'neural');
    const nnAffW = nnPred ? (Number(nnPred.affinityWeight) || (useNnAff ? 1 : 0)) : 0;
    const deepVsSprint = (nnPred && nnPred.persona) ? (+nnPred.persona.deepVsSprint || 0) : 0;
    const affMap = {};
    if (nnAffW > 0 && nnPred) {
      const src = Array.isArray(nnPred.nnProbs) ? nnPred.nnProbs : (Array.isArray(nnPred.probs) ? nnPred.probs : []);
      ['study', 'notes', 'problems', 'test', 'read', 'journal', 'mind', 'plan'].forEach((sec, i) => { affMap[sec] = +src[i] || 0; });
      if (Array.isArray(nnPred.ranked) && !src.length) nnPred.ranked.forEach(r => { affMap[r.section] = +r.score || 0; });
    }
    const avgSecAll = (() => {
      const tc = (S.cards || []).filter(c => +c.avgSec > 0);
      return tc.length ? tc.reduce((a, c) => a + (+c.avgSec || 0), 0) / tc.length : 8;
    })();
    const probFailRate = (() => {
      const hist = (S.problems && Array.isArray(S.problems.hist)) ? S.problems.hist.slice(-40) : [];
      return hist.length ? hist.filter(x => x && x.ok === false).length / hist.length : 0.2;
    })();
    const leechCount = Array.isArray(sig.leeches) ? sig.leeches.length : (sig.highLapses || 0);
    const hasUrgentExam = !!(sig.examPace && sig.examPace.daysLeft != null && sig.examPace.daysLeft <= 2);

    const clamp01 = v => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
    // What every interaction in the app has taught so far.
    const learner = window.SFLearner ? SFLearner.reader() : null;

    const computeOne = (it, weightsObj) => {
      const secName = inferItemSection(it);
      const id = String(it.id || '');
      const isExam = /^auto-exam-/.test(id);
      const isLeech = /^auto-leech/.test(id);
      const isDue = /^auto-due/.test(id);
      const isProb = /^auto-prob/.test(id);
      const isFatigueGuard = id === 'auto-fatigue';
      const isQuick = it.quadrant === 'quick';
      const isJob = /^auto-job-/.test(id) && !!it.job;
      const jobFactors = isJob && window.SFJobs && SFJobs.jobFactors ? SFJobs.jobFactors(it.job || {}) : null;
      const isHeavy = isExam || isProb || it.quadrant === 'schedule' || (secName === 'problems');

      // Base 4 criteria. Jobs use income and grown relevance for impact, and location for urgency.
      const hint = it.hint || {};
      const impact = clamp01(jobFactors ? jobFactors.income * 0.5 + jobFactors.relevance * 0.5 : hint.impact != null ? hint.impact : isExam ? 0.96 : isLeech ? 0.88 : isDue ? 0.78 : isProb ? 0.74 : isFatigueGuard ? 0.72 : it.quadrant === 'do' ? 0.8 : it.quadrant === 'schedule' ? 0.65 : isQuick ? 0.45 : 0.38);
      const urgency = clamp01(jobFactors ? jobFactors.location : hint.urgency != null ? hint.urgency : isExam ? (hasUrgentExam ? 0.98 : 0.84) : isFatigueGuard ? 0.86 : isDue ? 0.8 : isLeech ? 0.76 : it.quadrant === 'do' ? 0.78 : isQuick ? 0.62 : it.quadrant === 'schedule' ? 0.5 : 0.28);
      const baseEffortMin = jobFactors ? Math.round(10 + (1 - jobFactors.location) * 18) : hint.effortMin != null ? hint.effortMin : isFatigueGuard ? 10 : isExam ? 35 : isLeech ? 18 : isDue ? 20 : isProb ? 22 : isQuick ? 8 : it.quadrant === 'reflect' ? 12 : 25;
      let riskLapse = clamp01(isLeech ? 0.92 : isExam ? 0.82 : isProb ? (0.45 + probFailRate * 0.5) : isDue ? Math.min(0.85, 0.35 + leechCount * 0.08) : 0.25);
      if (nnAffW > 0 && nnPred && Number.isFinite(+nnPred.expectedRecall)) {
        riskLapse = clamp01(riskLapse * 0.82 + (1 - clamp01(+nnPred.expectedRecall)) * 0.18);
      }

      // Historical effort & risk calibration
      const topicDiff = (window.SFBehavior && SFBehavior.getTopicDifficulty) ? SFBehavior.getTopicDifficulty(secName === 'problems' ? 'math' : secName, it.title || 'Unit 1') : 0;
      const latencyRatio = Math.max(0.85, Math.min(1.4, avgSecAll / 10));
      let effortMult = 1.0;
      if (isLeech || isExam) effortMult += Math.min(0.35, leechCount * 0.06) + (latencyRatio - 0.85) * 0.35;
      else if (isProb) effortMult += probFailRate * 0.45;
      else if (isDue) effortMult += (latencyRatio - 0.85) * 0.3;
      effortMult += Math.min(0.25, topicDiff * 0.03);
      effortMult = Math.round(Math.max(1.0, Math.min(1.8, effortMult)) * 100) / 100;
      const calibratedEffortMin = Math.round(baseEffortMin * effortMult);

      // Attached Search Evidence
      const ev = mc.evidence[id] || null;
      const evidenceCoverage = ev ? clamp01(+ev.evidenceCoverage || 0) : (it.auto ? 0.35 : 0.15);
      const unknownsCount = ev ? Math.max(0, Math.round(+ev.unknownsCount || 0)) : 0;
      const conflictsCount = ev ? Math.max(0, Math.round(+ev.conflictsCount || 0)) : 0;

      // Confidence Band
      let confScore = 0.68 - Math.max(0, effortMult - 1.0) * 0.65 + evidenceCoverage * 0.28 - conflictsCount * 0.18 - unknownsCount * 0.06;
      confScore = clamp01(confScore);
      const confidence = confScore >= 0.7 ? 'High' : confScore >= 0.45 ? 'Med' : 'Low';

      // State-aware gating (fatigue + deepVsSprint + circadian)
      let gatingPct = 0, gatingTag = '';
      if (fatInfo.fatigueIndex >= 0.4 || sig.fatigueRisk) {
        if (isHeavy && !isFatigueGuard) { gatingPct = -16; gatingTag = '-16% late-session load'; }
        else if (isQuick || isFatigueGuard) { gatingPct = 12; gatingTag = '+12% low-load fit'; }
      } else if (deepVsSprint < -0.15) {
        if (baseEffortMin <= 15) { gatingPct = 10; gatingTag = '+10% sprint fit'; }
        else if (baseEffortMin >= 30) { gatingPct = -8; gatingTag = '-8% deep block'; }
      } else if (deepVsSprint > 0.15 && isHeavy) {
        gatingPct = 9; gatingTag = '+9% deep-focus fit';
      }

      // Regret & dependency blockers
      const blockers = [];
      let blockerPenaltyPct = 0;
      if (!isExam && !isLeech && !isFatigueGuard && hasUrgentExam && (it.quadrant === 'reflect' || !it.auto)) {
        blockers.push('overdue exam prereq');
        blockerPenaltyPct += 12;
      } else if (!isLeech && !isExam && !isFatigueGuard && leechCount >= 3 && it.quadrant === 'reflect') {
        blockers.push('unreviewed leeches');
        blockerPenaltyPct += 8;
      }
      if (conflictsCount > 0) {
        blockers.push(`${conflictsCount} source conflict`);
        blockerPenaltyPct += Math.min(18, conflictsCount * 9);
      }
      if (unknownsCount >= 2) {
        blockers.push(`${unknownsCount} unknowns`);
        blockerPenaltyPct += Math.min(12, unknownsCount * 3);
      }

      // Raw (manual weights, uncalibrated) vs Network-Adjusted (blended + calibrated + state + blockers)
      const rawEase = 1 - Math.min(0.95, baseEffortMin / 60);
      const calEase = 1 - Math.min(0.95, calibratedEffortMin / 60);
      const affBoost = nnAffW > 0 ? (affMap[secName] || 0.125) * 6 * nnAffW * (1 - (learner ? learner.trust : 0)) : 0;
      const learned = learner ? learner.forItem({ id, section: secName }) : null;
      // Habit can lift an exam or a rest prompt, never push it down.
      const learnedPts = !learned ? 0 : (isExam || isFatigueGuard) ? Math.max(0, learned.points) : learned.points;
      const mw = weightsObj.manual;
      const bw = weightsObj.blended;
      const rawScore = Math.round(Math.max(0, Math.min(100, (impact * mw.impact + urgency * mw.urgency + rawEase * mw.effort + riskLapse * mw.risk) * 100)));
      const adjBase = (impact * bw.impact + urgency * bw.urgency + calEase * bw.effort + riskLapse * bw.risk) * 100 + affBoost + learnedPts + suggestionPoints(id, mc);
      const adjScore = Math.round(Math.max(0, Math.min(100, adjBase * (1 + gatingPct / 100 - blockerPenaltyPct / 100))));
      const activeScore = mc.manualOverride ? rawScore : adjScore;
      const bottleneck = blockers.length
        ? (conflictsCount > 0 || unknownsCount >= 2 ? 'evidence gap' : 'prerequisite')
        : (effortMult >= 1.3 ? 'error risk' : calibratedEffortMin >= 30 ? 'time' : 'clear');
      const execRisk = Math.round(((effortMult - 1) * 0.5 + blockerPenaltyPct / 100 + (1 - confScore) * 0.5) * 1000) / 1000;
      const benefit = Math.round((0.55 * impact + 0.45 * urgency) * 1000) / 1000;

      return {
        section: secName,
        criteriaVector: { impact: Math.round(impact * 100) / 100, urgency: Math.round(urgency * 100) / 100, effortEase: Math.round(calEase * 100) / 100, risk: Math.round(riskLapse * 100) / 100 },
        estEffortMin: baseEffortMin,
        calibratedEffortMin,
        effortMult,
        confidence,
        confScore: Math.round(confScore * 100) / 100,
        evidenceCoverage: Math.round(evidenceCoverage * 100) / 100,
        hasEvidence: !!ev,
        unknownsCount,
        conflictsCount,
        gatingPct,
        gatingTag,
        blockers,
        blockerPenaltyPct,
        bottleneck,
        rawScore,
        adjScore,
        activeScore,
        scoreDelta: mc.lastScores[id] != null ? Math.round(activeScore - mc.lastScores[id]) : 0,
        execRisk,
        benefit,
        why: learned ? learned.why : '',
        learnedPts: Math.round(learnedPts * 10) / 10,
        dominated: false,
        dominatedBy: '',
        rankShift: 0
      };
    };

    // Baseline scoring (for What-If rank shift calculation)
    const baseRanked = items.filter(it => !it.done).map(it => ({ id: it.id, score: computeOne(it, baseCriteria).activeScore })).sort((a, b) => b.score - a.score);
    const baseRankMap = {};
    baseRanked.forEach((x, idx) => { baseRankMap[x.id] = idx; });

    items.forEach(it => {
      Object.assign(it, computeOne(it, activeCriteria));
    });

    // Pareto Dominance detection among active options in the same lane/quadrant
    const activeItems = items.filter(it => !it.done);
    for (let i = 0; i < activeItems.length; i++) {
      const a = activeItems[i];
      for (let j = 0; j < activeItems.length; j++) {
        if (i === j) continue;
        const b = activeItems[j];
        if (b.quadrant !== a.quadrant) continue;
        const strictlyBetter = (b.benefit > a.benefit || b.calibratedEffortMin < a.calibratedEffortMin || b.execRisk < a.execRisk);
        if (strictlyBetter && b.benefit >= a.benefit && b.calibratedEffortMin <= a.calibratedEffortMin && b.execRisk <= a.execRisk) {
          a.dominated = true;
          a.dominatedBy = b.title;
          break;
        }
      }
    }

    let rankFlips = 0;
    if (opts && opts.previewWeights) {
      const prevRanked = activeItems.slice().sort((a, b) => b.activeScore - a.activeScore);
      prevRanked.forEach((it, idx) => {
        const shift = (baseRankMap[it.id] != null ? baseRankMap[it.id] : idx) - idx;
        it.rankShift = shift;
        if (shift !== 0) rankFlips++;
      });
    }

    return {
      criteria: activeCriteria,
      stateContext: { fatigueIndex: fatInfo.fatigueIndex, elapsedMin: fatInfo.elapsedMin, deepVsSprint },
      rankFlips
    };
  }

  function setManualWeights(w) {
    const mc = ensureMatrixCriteria();
    mc.manual = normalizeWeights(w);
    save();
    return mc.manual;
  }

  function toggleManualOverride() {
    const mc = ensureMatrixCriteria();
    mc.manualOverride = !mc.manualOverride;
    save();
    return mc.manualOverride;
  }

  function snapshotMatrixScores(items) {
    const mc = ensureMatrixCriteria();
    (items || []).forEach(it => {
      if (it && it.id && Number.isFinite(+it.activeScore)) mc.lastScores[it.id] = Math.round(+it.activeScore);
    });
    const keys = Object.keys(mc.lastScores);
    if (keys.length > 80) keys.slice(0, keys.length - 80).forEach(k => delete mc.lastScores[k]);
    save();
  }

  function attachSearchEvidence(optionId, synth) {
    if (!optionId || !synth) return null;
    const mc = ensureMatrixCriteria();
    mc.evidence[optionId] = {
      query: String((synth.search_context && synth.search_context.query) || '').slice(0, 120),
      intentTag: String((synth.search_context && synth.search_context.intentTag) || 'evidence_synthesis'),
      failureTagsUsed: Array.isArray(synth.search_context && synth.search_context.failureTagsUsed) ? synth.search_context.failureTagsUsed.slice(0, 6) : [],
      evidenceCoverage: Math.max(0, Math.min(1, Number(synth.evidenceCoverage) || 0)),
      conflictsCount: Math.max(0, Math.round(Number(synth.conflictsCount) || 0)),
      unknownsCount: Array.isArray(synth.unknowns) ? synth.unknowns.length : 0,
      prosCount: Array.isArray(synth.pros) ? synth.pros.length : 0,
      consCount: Array.isArray(synth.cons) ? synth.cons.length : 0,
      ts: Date.now()
    };
    save();
    if (window.SFBehavior && SFBehavior.recordSearchRun && synth.search_context) {
      SFBehavior.recordSearchRun(synth.search_context, optionId);
    }
    return mc.evidence[optionId];
  }

  function learnFromDecisionOutcome(ledgerEntry) {
    if (!ledgerEntry || !ledgerEntry.outcome_delta || !ledgerEntry.matrix_context) return null;
    learnSuggestion(ledgerEntry.matrix_context.optionId, 1);
    const mc = ensureMatrixCriteria();
    // Only recall and practice results say anything about how to weigh risk against impact.
    if (!['study', 'notes', 'test', 'problems'].includes(ledgerEntry.section || 'study')) return mc.empirical;
    const ok = !!ledgerEntry.outcome_delta.recallOrPass;
    const predicted = Number(ledgerEntry.predictedScore) || 0.5;
    const actual = ok ? 1.0 : 0.2;
    const err = actual - predicted;
    const lr = 0.06;
    const emp = Object.assign({}, mc.empirical);
    const estSec = (ledgerEntry.matrix_context.estEffortMin || 15) * 60;
    const actualSec = Number(ledgerEntry.outcome_delta.actualSecSpent) || 0;
    if (!ok) {
      emp.risk = Math.max(0.08, Math.min(0.55, emp.risk + lr * 0.9));
      emp.effort = Math.max(0.08, Math.min(0.45, emp.effort + (actualSec > estSec * 0.5 ? lr * 0.5 : 0)));
    } else if (err > 0.1) {
      emp.impact = Math.max(0.1, Math.min(0.55, emp.impact + lr * 0.5));
      emp.urgency = Math.max(0.1, Math.min(0.55, emp.urgency + lr * 0.4));
    }
    mc.empirical = normalizeWeights(emp);
    S.brain = S.brain || {};
    S.brain.searchPriors = Object.assign({ counterEvidence: 1.0, failureModes: 1.0, numericBounds: 1.0, prerequisites: 1.0 }, S.brain.searchPriors || {});
    if (!ok) {
      S.brain.searchPriors.failureModes = Math.round(Math.min(2.0, S.brain.searchPriors.failureModes + 0.08) * 100) / 100;
      S.brain.searchPriors.counterEvidence = Math.round(Math.min(2.0, S.brain.searchPriors.counterEvidence + 0.06) * 100) / 100;
    }
    save();
    return mc.empirical;
  }

  // Being in Do still counts for a lot, but what the matrix has learned can outweigh it.
  const QUAD_LEAD = { do: 10, schedule: 4, quick: 0, reflect: -6 };
  function topAction(opts = {}) {
    const { signals, quads } = getMatrix();
    const open = Object.keys(QUAD_LEAD)
      .flatMap(q => quads[q].map(x => ({ x, rank: (x.activeScore || 0) + QUAD_LEAD[q] })))
      .filter(({ x }) => !x.done && !(opts.skip && opts.skip(x)))
      .sort((a, b) => b.rank - a.rank)
      .map(({ x }) => x);
    const guardItem = quads.quick.find(x => x.id === 'auto-fatigue');
    const examToday = !!(signals.examPace && signals.examPace.daysLeft === 0);
    const chosen = (signals.fatigueRisk && guardItem && !examToday)
      ? guardItem
      : (open.find(x => x.action) || open[0]);
    if (chosen) {
      return Object.assign({}, chosen, {
        cta: chosen.cta || 'Start Now',
        action: chosen.action || { type: 'route', g: 'study', s: 'review' }
      });
    }
    return {
      title: 'All clear for today',
      detail: signals.totalCards ? 'Review ahead or read a chapter at your pace.' : 'Add flashcards, a book, or an event to activate cross-section guidance.',
      source: 'StudyForge Brain',
      cta: 'Open Study',
      action: { type: 'route', g: 'study', s: 'review' }
    };
  }

  function addGoal(title, quadrant = 'do', lane = 'academic', rationale = '') {
    const clean = String(title || '').trim();
    if (!clean) return;
    ensureMatrix().push({
      id: 'dm-' + rid(),
      title: clean,
      quadrant: ['do', 'schedule', 'quick', 'reflect'].includes(quadrant) ? quadrant : 'schedule',
      lane: lane === 'personal' ? 'personal' : 'academic',
      rationale: String(rationale || '').trim(),
      due: parseTemporality(clean).date || '',
      done: false,
      custom: true
    });
    save();
    SFBus.emit('matrix:updated');
  }

  function toggleGoal(id) {
    const g = ensureMatrix().find(x => x.id === id);
    if (!g) return;
    g.done = !g.done;
    save();
    SFBus.emit('matrix:updated');
  }

  function moveGoal(id, quadrant) {
    const g = ensureMatrix().find(x => x.id === id);
    if (!g || !['do', 'schedule', 'quick', 'reflect'].includes(quadrant)) return;
    g.quadrant = quadrant;
    save();
    SFBus.emit('matrix:updated');
  }

  function removeGoal(id) {
    const H = hub();
    H.matrixGoals = H.matrixGoals.filter(x => x.id !== id);
    save();
    SFBus.emit('matrix:updated');
  }

  function executeAction(action) {
    if (!action) return;
    if (action.type === 'examPrep') {
      const ev = (S.plan.events || []).find(x => x.id === action.id);
      if (ev) {
        const mc = matchCardsForEvent(ev);
        if (mc.length) {
          const c0 = mc[0];
          fProg = 'All'; fCourse = c0.course || c0.deck || 'All'; fUnit = 'All';
          deck = 'All'; interleaveMode = false; focusCardId = null; curCard = null; cardShown = false;
          setRoute('study', 'review');
          toast('Filtered to ' + fCourse);
          return;
        }
      }
      setRoute('plan', 'cal');
      return;
    }
    if (action.type === 'leechFix') {
      const c = (S.cards || []).find(x => x.id === action.id);
      if (c) {
        focusCardId = c.id; curCard = c; cardShown = false; cardEditOpen = false;
        cardFb = ''; cardAns = ''; curConf = ''; whyNote = '';
        setRoute('study', 'review');
        return;
      }
    }
    if (action.type === 'problemPractice') {
      if (window.SFProblems && SFProblems.selectTrack) {
        SFProblems.selectTrack(action.track || 'math', action.unit || 'all');
      }
      setRoute('study', 'problems');
      return;
    }
    if (action.type === 'openUrl' && /^https:\/\//i.test(action.url || '')) {
      window.open(action.url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (action.type === 'route') {
      if (action.g === 'read' && (!action.s || action.s === 'reader') && action.docId && window.SFNotify && SFNotify.openReaderDoc) {
        SFNotify.openReaderDoc(action.docId);
        return;
      }
      setRoute(action.g, action.s || '');
    }
  }

  // Subtle 1-line exam awareness bar ONLY in Study when an upcoming exam exists
  function contextBanner(section) {
    if (section !== 'study') return '';
    const sig = computeSignals();
    if (!sig.nextExam) return '';
    const msg = `<b>${esc(sig.examPace ? sig.examPace.summary : sig.nextExam.ev.title)}</b>`;
    const cta = sig.nextExam.matched && sig.nextExam.matched.length ? 'Filter & Study' : 'Calendar';
    const actionAttr = sig.nextExam.matched && sig.nextExam.matched.length
      ? `data-a="examprep" data-id="${sig.nextExam.ev.id}"`
      : 'data-a="navgo" data-g="plan" data-s="agenda"';
    return `<div class="sf-ctx-bar"><span>${msg}</span><button class="b sm" ${actionAttr}>${cta} →</button></div>`;
  }

  // ---- Shared Non-Writing Decision Matrix Payload ----
  function buildNonWritingMatrix() {
    const d = logicalDay(), d14 = addDays(d, 14);
    const currentlyReading = (S.books || []).filter(b => b.st !== 'done').map(b => ({
      title: b.title,
      author: b.author || '',
      page: +b.page || 0,
      pages: +b.pages || 0,
      pct: b.pages ? Math.min(100, Math.round((+b.page || 0) / b.pages * 100)) : 0,
      recentSessions: (b.log || []).slice(-3)
    }));
    const finishedBooks = (S.books || []).filter(b => b.st === 'done').slice(-8).map(b => ({
      title: b.title, author: b.author || '', rating: b.rt || 0
    }));
    const activeDocs = (S.lib || []).slice(-5).map(x => ({ title: x.title, page: x.pos + 1, total: x.n }));
    return {
      day: d,
      bg: (S.me && S.me.bg || '').slice(0, 500),
      policy: (S.brain && S.brain.policy) || {},
      matrixGoals: ensureMatrix().filter(g => !g.done).slice(0, 8).map(g => ({ title: g.title, quadrant: g.quadrant, lane: g.lane })),
      currentlyReading,
      finishedBooks,
      activeReaderDocs: activeDocs,
      courses: (S.plan.courses || []).map(c => c.name).filter(Boolean),
      upcomingEvents: (S.plan.events || []).filter(e => e.date >= d && e.date <= d14).slice(0, 10).map(e => ({ d: e.date, title: e.title, cat: e.cat })),
      goals: (S.plan.goals || []).slice(0, 8).map(g => ({ title: g.title, cat: g.cat, prog: g.prog })),
      recentJournals: (S.mind.journal || []).slice(-6).map(j => ({ d: j.d, txt: String(j.txt || '').slice(0, 260) })),
      studyGaps: {
        leeches: (S.cards || []).filter(c => c.leech || (c.lapses || 0) >= 4).slice(0, 8).map(c => c.front),
        slowCards: (S.cards || []).filter(c => (+c.avgSec || 0) >= 18).slice(0, 8).map(c => ({ front: c.front, avgSec: c.avgSec })),
        avgCardSec: (() => { const tc = (S.cards || []).filter(c => +c.avgSec > 0); return tc.length ? Math.round((tc.reduce((a, c) => a + (+c.avgSec || 0), 0) / tc.length) * 10) / 10 : 0; })(),
        weakWords: (S.words || []).filter(w => w.lvl <= 2).slice(0, 15).map(w => ({ w: w.word, lang: w.lang }))
      },
      problemPractice: (window.SFProblems && SFProblems.getSummary) ? SFProblems.getSummary() : null,
      problemQaDatabase: ((S.problems && S.problems.qaDb) || []).slice(0, 8).map(x => ({ track: x.track, unit: x.unit, q: x.q, a: String(x.a || '').slice(0, 140) })),
      matrixPointers: (S.problems && Array.isArray(S.problems.matrixPointers)) ? S.problems.matrixPointers.slice(-10) : [],
      deliberateRecord: (S.mind.wins || []).slice(-5).map(w => ({ d: w.d, txt: w.txt })),
      milestonesReached: Object.keys(S.mind.badges || {})
    };
  }

  function buildDigest() {
    const m = buildNonWritingMatrix();
    return Object.assign({}, m, {
      books: (S.books || []).slice(-10).map(b => ({ title: b.title, author: b.author, st: b.st, page: b.page, pages: b.pages })),
      journals: m.recentJournals,
      leeches: m.studyGaps.leeches,
      weakWords: m.studyGaps.weakWords
    });
  }

  function isOpenLiteratureUrl(url) {
    const u = String(url || '').trim();
    if (!/^https:\/\//i.test(u)) return false;
    if (/[?&](term|q|query|search)=/i.test(u)) return false;
    if (/\/search\/?(\?|$)/i.test(u)) return false;
    if (/pubmed\.ncbi\.nlm\.nih\.gov\/?(\?|$)/i.test(u)) return false;
    if (/pmc\.ncbi\.nlm\.nih\.gov\/?(\?|$)/i.test(u)) return false;
    return true;
  }
  window.isOpenLiteratureUrl = isOpenLiteratureUrl;

  function normalizeLitItems(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.filter(x => x && x.title && isOpenLiteratureUrl(x.url)).slice(0, 6).map(x => ({
      type: x.type || 'Book',
      title: String(x.title).trim(),
      author: String(x.author || '').trim(),
      source: String(x.source || x.type || 'Book').trim(),
      url: String(x.url).trim(),
      why: String(x.why || '').trim()
    }));
  }

  function applyBrief(brief) {
    if (!brief || typeof brief !== 'object') return;
    const H = hub(), d = brief.d || logicalDay();
    S.brain = S.brain || { policy: {}, brief: null, proposals: [], appliedEvo: [] };
    S.brain.brief = brief;
    if (brief.passage) {
      if (typeof brief.passage === 'string') H.pass[d] = brief.passage;
      else if (brief.passage.body) H.pass[d] = (brief.passage.title ? brief.passage.title + '\n\n' : '') + brief.passage.body;
    }
    if (brief.wotd && brief.wotd.w && !H.wotd[d]) {
      H.wotd[d] = { w: brief.wotd.w, def: brief.wotd.def || '', ex: brief.wotd.ex || '', fav: 0 };
      addWord(brief.wotd.w, brief.wotd.lang || 'en', 'Word of the Day', brief.wotd.def || '');
    }
    if (brief.aphorism && brief.aphorism.q) {
      S.mind.qai = { q: brief.aphorism.q, a: brief.aphorism.a || '', p: brief.aphorism.p || '', d };
    }
    const lit = normalizeLitItems(brief.literature || brief.books);
    if (lit.length) S.mind.brec = { d, items: lit };
    if (Array.isArray(brief.targetWords)) {
      brief.targetWords.slice(0, 8).forEach(tw => {
        const word = tw && (tw.word || tw.w);
        if (!word) return;
        const defTxt = String(tw.def || tw.why || '').trim();
        const lang = tw.lang || 'en';
        addWord(word, lang, 'Nightly Matrix', defTxt);
        if (defTxt) {
          const nw = normWord(word);
          H.defs[(lang === 'fr' ? 'fr:' : 'en:') + nw] = defTxt;
          H.defs[nw] = defTxt;
        }
      });
    }
    if (Array.isArray(brief.seedProblems) && window.SFProblems && SFProblems.queueCustomProblem) {
      brief.seedProblems.slice(0, 3).forEach(sp => {
        try { SFProblems.queueCustomProblem(sp); } catch (_) {}
      });
    }
    const seenP = new Set((S.brain.proposals || []).map(x => x.title + '|' + (x.code || '')));
    if (brief.policyPatch && typeof brief.policyPatch === 'object') {
      const { reason, ...patch } = brief.policyPatch;
      if (!seenP.has('Weekly Policy Adjustment|')) {
        S.brain.proposals.push({ id: rid(), kind: 'policy', title: 'Weekly Policy Adjustment', rationale: reason || 'Proposed from your recent study & journal patterns.', patch });
      }
    }
    if (brief.evoProposal && brief.evoProposal.title) {
      const key = brief.evoProposal.title + '|' + (brief.evoProposal.code || '');
      if (!seenP.has(key)) {
        S.brain.proposals.push({ id: rid(), kind: brief.evoProposal.kind === 'widget' ? 'widget' : 'css', title: brief.evoProposal.title, rationale: brief.evoProposal.rationale || '', code: brief.evoProposal.code || '' });
      }
    }
    save();
    SFBus.emit('brief:updated', brief);
  }

  function buildSectionIPrompt(matrix) {
    const d = matrix.day;
    return `You are Study Forge's Nightly Decision Matrix & Research synthesis engine.
Use ALL factors in the matrix below—especially "currentlyReading", courses, upcomingEvents, goals, recentJournals, studyGaps, problemPractice, and learner background—to generate today's cohesive suite.

Decision Matrix:
${JSON.stringify(matrix).slice(0, 4800)}

Requirements:
1. "passage": 115-145 word engaging daily read bridging their courses, research interests (chemistry, physics, medicine, nursing, research), or current reading (plain prose, no markdown).
2. "aphorism": ONE real, verifiable quote fitting their current moment, with author and a 1-sentence grounded reflection note.
3. "wotd": ONE useful uncommon English or French academic/clinical word relevant to their studies or reading.
4. "targetWords": 5 pertinent academic or everyday precision words derived from their courses, weak areas, and journals, each with {"word":"","lang":"en|fr","def":"concise 1-sentence definition","why":"1-phrase link"}.
5. "literature": 4 varied recommendations mixing formats: include at least ONE "Book", at least ONE "Poem" or "Short Story", and at least TWO "Research Paper" items. Each url MUST open the work itself: a full poem, book text, or article page. Never return a search-results URL, a ?term= query, or an empty url.
6. "seedProblems": 2 original extrapolated practice problems matching their "matrixPointers" and "problemPractice" tracks (each: {"track":"math|chem|phys|eng|mcat|code","unit":"topic","lvl":2,"type":"mcq","prompt":"...","options":["...","...","...","..."],"ans":0,"hints":["..."],"sol":"..."}).
7. "shift": if something they wrote deserves to take over a spot on their Home today, offer it. Make it personal, kind and unexpected, never generic advice. "slot" is "word" (a title and one line) or "read" (a title and a short paragraph). "because" MUST copy, word for word, the phrase of theirs it comes from. Never touch on loss, illness, conflict or crisis. Use null when nothing earns it.

Return ONLY valid JSON:
{"d":"${d}","source":"nightly-matrix","shift":{"slot":"word|read","title":"...","body":"...","because":"..."},"journalThread":"1-2 sentences linking recent journals and current reading to today","passage":{"title":"...","body":"..."},"aphorism":{"q":"...","a":"...","p":"..."},"wotd":{"w":"...","lang":"en","def":"...","ex":"..."},"targetWords":[{"word":"...","lang":"en","def":"...","why":"..."}],"literature":[{"type":"Book|Poem|Short Story|Research Paper","title":"...","author":"...","source":"PubMed|NIH/PMC|Mayo Clinic|Nature|Book|Poetry","url":"https://... or empty","why":"..."}],"seedProblems":[],"studyCue":"1 concrete study priority for today"}`;
  }

  // ---- Background AI Pre-Analyzer for Submitted Flashcard Decks ----
  let _preloadQueue = [];
  let _preloadRunning = false;
  function buildOfflineCardExplain(card) {
    const cleanFront = String(card.front || '').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1').trim();
    const cleanBack = String(card.back || '').trim();
    const topic = card.unit || card.course || card.deck || 'General';
    return `${topic}: “${cleanFront}” links directly to ${cleanBack || 'the core mechanism'}. Connect cause -> effect and verify how it differs from look-alike concepts.`;
  }
  function buildOfflineCardMnemonic(card) {
    const clean = s => String(s || '').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1').replace(/\s+/g, ' ').trim();
    const front = clean(card.front).replace(/^(what|why|how|when|where|which|who)\b[^?]{0,80}\?/i, '').trim() || clean(card.front);
    const back = clean(card.back);
    const lead = front.replace(/[?]/g, '').trim();
    if (!lead && !back) return 'Picture the key idea as one vivid action, then say the action aloud once.';
    if (!lead) return `Picture “${back}” as a short scene. Make its main action oversized and unusual, then replay that image to retrieve the answer.`;
    if (!back) return `Turn “${lead}” into a vivid scene and attach the answer you recall to one clear action in that scene.`;
    const asked = lead.match(/^(?:what|how|why|when|where)\s+(?:does|do|did|is|are|was|were|happens\s+(?:to|when|if))\s+(?:the\s+|an?\s+)?(.+?)(?:\s+(?:do|mean|work|cause))?$/i);
    const actor = (asked ? asked[1] : lead).slice(0, 80);
    const result = back.slice(0, 140).replace(/[.;,\s]+$/, '');
    return `Picture ${actor} as a character, physically causing this: ${result}. Freeze that one exaggerated action, then replay the scene out loud to retrieve the answer.`;
  }
  function buildOfflineCardWhyQ(card) {
    const f = String(card.front || '').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1').replace(/\s+/g, ' ').trim().slice(0, 90);
    const topic = card.unit || card.course || card.deck || 'this topic';
    if (!f) return `Why does this matter in ${topic}?`;
    const stem = f.replace(/\?+$/, '');
    return /\?$/.test(f) ? `Why is that the answer to “${stem}”?` : `Why is “${stem}” true in ${topic}?`;
  }
  async function runPreloadWorker() {
    if (_preloadRunning) return;
    _preloadRunning = true;
    try {
      while (_preloadQueue.length) {
        const deckName = _preloadQueue.shift();
        const targets = (S.cards || []).filter(c => (!deckName || deckName === 'All' || c.deck === deckName) && (!c.aiExplain || !c.aiMnemonic || /^Hook \[/.test(String(c.aiMnemonic || '')) || !c.aiWhyQ));
        if (!targets.length) continue;
        // Always fill deterministic instant fallback first so buttons are never dead offline
        targets.forEach(c => {
          if (!c.aiExplain) c.aiExplain = buildOfflineCardExplain(c);
          if (!c.aiMnemonic || /^Hook \[/.test(String(c.aiMnemonic))) c.aiMnemonic = buildOfflineCardMnemonic(c);
          if (!c.aiWhyQ) c.aiWhyQ = buildOfflineCardWhyQ(c);
        });
        save();
        if (typeof hasAI === 'function' && hasAI() && navigator.onLine) {
          const batch = targets.filter(c => (c._aiPreloaded || 0) < 2).slice(0, 8);
          if (!batch.length) continue;
          try {
            const liked = window.SFFeedback ? SFFeedback.guide('explain', SFFeedback.cardTopics(batch[0])) : '';
            const payload = batch.map(c => ({ id: c.id, front: String(c.front || '').slice(0, 180), back: String(c.back || '').slice(0, 180), deck: c.deck }));
            const r = await askGemini(`Pre-analyze these flashcards in concise clinical/academic style. A mnemonic must be a vivid, specific, memorable image or short story tied to the card's actual meaning; never use random initials, acronyms, or acrostics. Return ONLY JSON array [{"id":"","explain":"<45 words","mnemonic":"<25 words","whyq":"one short question (<20 words) that makes the learner explain WHY this card is true, specific to its content"}]${liked ? `\nFor "explain": ${liked}` : ''}:\n${JSON.stringify(payload)}`, { json: true, maxOut: 900 });
            if (r && Array.isArray(r.data)) {
              r.data.forEach(item => {
                const c = batch.find(x => x.id === item.id);
                if (c) {
                  // A version the user picked stays.
                  if (item.explain && !(c.aiPick && c.aiPick.explain)) c.aiExplain = String(item.explain).trim();
                  if (item.mnemonic && !(c.aiPick && c.aiPick.mnemonic)) c.aiMnemonic = String(item.mnemonic).trim();
                  if (item.whyq) c.aiWhyQ = String(item.whyq).trim();
                  c._aiPreloaded = 2;
                }
              });
              save();
            }
          } catch (_) {}
        }
      }
    } finally {
      _preloadRunning = false;
    }
  }
  function preloadDeckOptions(deckName = '') {
    if (!_preloadQueue.includes(deckName)) _preloadQueue.push(deckName);
    setTimeout(runPreloadWorker, 120);
  }
  SFBus.on('cards:changed', meta => { preloadDeckOptions((meta && meta.deck) || ''); });

  // ---- Passive Writing Observer (Journal, Live Chat, Study Answers, Notes) ----
  const COMMON_TYPOS = {
    teh: 'the', recieve: 'receive', seperate: 'separate', definately: 'definitely',
    occured: 'occurred', accomodate: 'accommodate', untill: 'until', thier: 'their',
    wich: 'which', becuase: 'because', symptons: 'symptoms', medicaton: 'medication',
    diagosis: 'diagnosis', chemestry: 'chemistry', calender: 'calendar', remeber: 'remember',
    tounge: 'tongue', rythm: 'rhythm', phisiology: 'physiology', patophysiology: 'pathophysiology'
  };
  const PERTINENT_FALLBACK = [
    { word: 'homeostasis', def: 'Maintenance of a stable internal physiological environment despite external changes.' },
    { word: 'perfusion', def: 'Passage of fluid or blood through the circulatory system to an organ or tissue.' },
    { word: 'titrate', def: 'Adjust a medication dose or reagent gradually until the desired clinical or chemical effect is reached.' },
    { word: 'osmolarity', def: 'Concentration of osmotically active solute particles per liter of solution.' },
    { word: 'entropy', def: 'Measure of molecular disorder or unavailable thermal energy in a thermodynamic system.' },
    { word: 'etiology', def: 'The underlying cause or origin of a disease or clinical condition.' },
    { word: 'efficacy', def: 'Capacity of an intervention or medication to produce a desired clinical effect under controlled conditions.' },
    { word: 'stochastic', def: 'Having a random probability distribution that may be analyzed statistically.' },
    { word: 'catalyst', def: 'A substance that increases the rate of a chemical reaction without itself being consumed.' },
    { word: 'mitigate', def: 'Make a clinical risk, symptom, or error less severe or harmful.' },
    { word: 'synthesis', def: 'Combination of distinct components or ideas to form a coherent whole.' },
    { word: 'empirical', def: 'Based on verifiable observation, measurement, or experiment rather than pure theory.' }
  ];

  function observeWriting(text, source = 'Written') {
    const raw = String(text || '').trim();
    if (!raw || raw.length < 4) return;
    S.brain = S.brain || { policy: {}, brief: null, proposals: [], appliedEvo: [] };
    const ws = (S.brain.writingStats = S.brain.writingStats || { wordsLogged: 0, grammarHits: 0, lastNote: '' });
    const tokens = raw.split(/[^a-zA-ZÀ-ÿ'-]+/).filter(Boolean);
    ws.wordsLogged += tokens.length;

    // Detect simple grammar / spelling slips silently for Brain signals
    const lowRaw = raw.toLowerCase();
    const repeatMatch = lowRaw.match(/\b([a-z]{2,})\s+\1\b/);
    if (repeatMatch) { ws.grammarHits++; ws.lastNote = `Repeated word “${repeatMatch[1]}” (${source})`; }
    if (/\bi\b/.test(raw) && !/\bI\b/.test(raw)) { ws.grammarHits++; ws.lastNote = `Capitalize “I” (${source})`; }

    let added = 0;
    const domainPool = new Set(
      ((S.plan && S.plan.courses) || []).map(c => c.name).concat((S.books || []).map(b => b.title))
        .join(' ').toLowerCase().split(/[^a-zÀ-ÿ]+/).filter(x => x.length >= 5)
    );
    tokens.forEach(tok => {
      const lw = tok.toLowerCase();
      if (COMMON_TYPOS[lw]) {
        ws.grammarHits++;
        ws.lastNote = `Spelling check: “${lw}” → “${COMMON_TYPOS[lw]}”`;
        const w = addWord(COMMON_TYPOS[lw], detectLang(COMMON_TYPOS[lw]), source, `Observed typo: ${tok}`);
        if (w) updateWordMetric(w.word, 'w', 30);
        added++;
        return;
      }
      const clean = normWord(tok);
      if (clean.length < 6 || added >= 3) return;
      const existing = (S.words || []).find(x => normWord(x.word) === clean);
      if (existing) {
        updateWordMetric(existing.word, 'w', 85);
      } else if (domainPool.has(clean) || /(itis|osis|emia|pathy|metry|lysis|kinetic|pharma|cardio|neuro|thermo|quant)/.test(clean)) {
        addWord(tok, detectLang(tok), source);
        added++;
      }
    });
    save();
  }

  function pertinentWords(limit = 14) {
    const H = hub();
    const corpus = [
      ...((S.plan && S.plan.courses) || []).map(c => c.name),
      ...((S.plan && S.plan.goals) || []).map(g => g.title),
      ...((S.books || []).map(b => b.title)),
      ...((S.cards || []).slice(-25).map(c => c.course + ' ' + c.front)),
      ...((S.mind && S.mind.journal) || []).slice(-8).map(j => j.txt)
    ].join(' ').toLowerCase();

    const out = [];
    const seen = new Set();
    const pushW = (word, def, src) => {
      const nw = normWord(word).toUpperCase();
      if (nw.length < 3 || nw.length > 12 || seen.has(nw)) return;
      seen.add(nw);
      out.push({ word: word.toLowerCase(), norm: nw, def: def || H.defs[nw.toLowerCase()] || H.defs['en:' + nw.toLowerCase()] || '', src: src || 'Matrix' });
    };

    // 1. User's due / weak Word Database items first
    if (typeof sortedWords === 'function') {
      sortedWords().forEach(w => pushW(w.word, H.defs[normWord(w.word)] || w.note, w.src));
    }
    // 2. Nightly brief targetWords
    if (S.brain && S.brain.brief && Array.isArray(S.brain.brief.targetWords)) {
      S.brain.brief.targetWords.forEach(tw => pushW(tw.word || tw.w, tw.def || tw.why, 'Nightly'));
    }
    // 3. Matrix-pertinent academic / clinical words matching user's active topics
    PERTINENT_FALLBACK.forEach(item => {
      if (corpus.includes(item.word.slice(0, 5)) || out.length < limit) pushW(item.word, item.def, 'Academic');
    });
    return out.slice(0, limit);
  }

  // ---- Smart Decision Matrix Memory Echo ("Remember when...") Selector ----
  function computeEchoSchedule(txt) {
    const sig = computeSignals();
    const negRe = /\b(hard|tough|tired|exhausted|stressed|overwhelmed|anxious|bad day|failed|burnout|alone|sad|cry|behind|struggling|difficile|épuisé|stressé)\b/i;
    const isHeavy = negRe.test(String(txt || ''));
    // Difficult moments resurface sooner (14d or on next heavy day); wins/insights resurface in 21-35d
    const days = isHeavy ? 14 : (sig.fatigueRisk ? 10 : 28);
    return { days, trigger: isHeavy ? 'support' : 'growth' };
  }

  function pickPertinentEcho({ kind = 'chat', sessionMinutes = 0, query = '', dueOnly = false } = {}) {
    const tStr = logicalDay();
    const echoes = ((S.mind && S.mind.echoes) || []).filter(e => !e.seen && (!dueOnly || !e.resurfaceDate || e.resurfaceDate <= tStr));
    if (!echoes.length) return null;
    const journals = (S.mind && S.mind.journal) || [];
    const recentText = journals.slice(-3).map(j => String(j.txt || '')).join(' ') + ' ' + String(query || '');
    const isBadDay = /\b(bad day|rough|hard|tired|exhausted|overwhelmed|anxious|stressed|failed|burnout|struggling|sad|difficile|fatigué)\b/i.test(recentText);
    const qToks = new Set(String(query || recentText).toLowerCase().split(/[^a-zÀ-ÿ]+/).filter(x => x.length >= 4));
    const sig = computeSignals();

    // Score each echo using Decision Matrix signals (due date, mood support, session length, keyword overlap)
    let best = null, bestScore = 0;
    echoes.forEach(e => {
      let score = 0;
      if (e.resurfaceDate && e.resurfaceDate <= tStr) score += 4;
      if (isBadDay || sig.fatigueRisk) score += (e.trigger === 'support' ? 3 : 2);
      if (kind === 'study_pre' && (sig.dueCardsCount >= 8 || isBadDay)) score += 2;
      if (kind === 'study_post' && sessionMinutes >= 15) score += 3;
      if (kind === 'chat' || kind === 'clarify') {
        const eToks = `${e.title || ''} ${e.txt || ''}`.toLowerCase().split(/[^a-zÀ-ÿ]+/);
        const overlap = eToks.filter(t => t.length >= 4 && qToks.has(t)).length;
        score += overlap * 2;
        if (isBadDay) score += 2;
      }
      if (kind === 'clarify' || kind === 'chat') {
        if (e.resurfaceDate && e.resurfaceDate <= tStr) score += 2;
        if (sig.fatigueRisk) score += 2;
        const pred = (window.SFNeuralNet && SFNeuralNet.predict) ? SFNeuralNet.predict() : ((window.SFNeuralNet && SFNeuralNet.getSummary) ? SFNeuralNet.getSummary() : null);
        if (pred && pred.expectedRecall != null && pred.expectedRecall < 0.72) score += 1;
        if (pred && pred.topSection === 'journal') score += 1;
        const nn = (window.SFNeuralNet && SFNeuralNet.getSummary) ? SFNeuralNet.getSummary() : pred;
        if (nn && nn.sectionGains && +nn.sectionGains.journal >= 1.1) score += 1;
        if (e.help === false) score -= 3;
        if (e.help === true) score += 1;
      }
      if (score > bestScore && score >= 3) { bestScore = score; best = e; }
    });
    return best;
  }

  function clarifyEcho() {
    const echo = pickPertinentEcho({ kind: 'clarify', dueOnly: true });
    if (!echo || echo.seen) return null;
    const due = !echo.resurfaceDate || echo.resurfaceDate <= logicalDay();
    if (!due) return null;
    return echo;
  }

  function decideEyeDifficulty(info = {}) {
    if (typeof S === 'undefined' || !S) return { applied: false };
    S.brain = S.brain || {};
    S.brain.policy = S.brain.policy || {};
    const P = S.brain.policy;
    const curSpeed = Math.max(0.5, Math.min(2.4, +P.eyeSpeed || 1));
    const curSize = Math.max(12, Math.min(34, +P.eyeSize || 20));
    const acc = info.acc != null ? +info.acc : +((S.mind && S.mind.eyeBest && S.mind.eyeBest.acc) || 0);
    const sessions = +((S.mind && S.mind.eyeBest && S.mind.eyeBest.sessions) || 0);
    const nn = (window.SFNeuralNet && SFNeuralNet.getSummary) ? SFNeuralNet.getSummary() : null;
    const visual = nn && nn.persona ? +nn.persona.visualVsVerbal || 0 : 0;
    const recall = nn && nn.expectedRecall != null ? +nn.expectedRecall : 0.7;
    let nextSpeed = curSpeed;
    let nextSize = curSize;
    const ready = sessions >= 2 && acc >= 75;
    if (ready) {
      nextSpeed = Math.min(2.4, Math.round((curSpeed + 0.1) * 10) / 10);
      nextSize = Math.max(12, curSize - 2);
    }
    if (ready && acc >= 90 && sessions >= 4 && (visual > 0.15 || recall >= 0.82)) {
      nextSpeed = Math.min(2.4, Math.round((curSpeed + 0.3) * 10) / 10);
      nextSize = Math.max(12, curSize - 6);
    }
    const speedJump = nextSpeed - curSpeed;
    const sizeJump = curSize - nextSize;
    if (speedJump < 0.05 && sizeJump < 1) return { applied: false, reason: 'hold' };
    const large = speedJump >= 0.29 || sizeJump >= 6;
    const proposal = { speed: nextSpeed, size: nextSize, curSpeed, curSize, large, acc, sessions };
    if (large) {
      S.brain.eyeDiffPending = proposal;
      if (typeof save === 'function') save();
      return { applied: false, confirm: true, proposal };
    }
    P.eyeSpeed = nextSpeed;
    P.eyeSize = nextSize;
    if (typeof eyeSpeed !== 'undefined') eyeSpeed = nextSpeed;
    if (typeof eyeSize !== 'undefined') eyeSize = nextSize;
    S.brain.eyeDiffPending = null;
    if (window.SFNeuralNet && SFNeuralNet.trainStep) SFNeuralNet.trainStep('study', Math.min(1, acc / 100), undefined, { source: 'eye-difficulty', speed: nextSpeed, size: nextSize });
    if (typeof save === 'function') save();
    return { applied: true, proposal };
  }

  // Keep a small live status string for synthesis
  let autoNightDone = '', synthBusy = 0, statusMsg = '';
  const getSyncUrl = () => (window.SFCloud && SFCloud.driveLink) ? SFCloud.driveLink() : '';
  const getSyncTok = () => localStorage.getItem('sf-stok') || '';

  async function ensureSectionIAuto() {
    const H = hub(), d = logicalDay();
    const hasTodayPass = !!H.pass[d];
    const hasTodayQ = !!(S.mind.qai && S.mind.qai.d === d);
    const hasTodayLit = !!(S.mind.brec && S.mind.brec.d === d);
    if ((hasTodayPass && hasTodayQ && hasTodayLit) || autoNightDone === d || synthBusy || !hasAI()) return;
    autoNightDone = d; synthBusy = 1;
    try {
      const res = (await askGemini(buildSectionIPrompt(buildNonWritingMatrix()), {
        json: true,
        search: true,
        model: window.SF_V8_DECISION_MATRIX_MODELS.researchPrimary,
        maxOut: 1200
      })).data;
      applyBrief(res);
      if ($('pTx') && H.pass[d]) $('pTx').textContent = H.pass[d];
      if (!isTyping() && ((sec === 'journal' && sub === 'daily') || sec === 'plan')) render();
    } catch (e) { autoNightDone = ''; }
    synthBusy = 0;
  }

  async function runAdaptiveSynthesis() {
    if (synthBusy) return;
    synthBusy = 1; statusMsg = 'Synthesizing nightly brief…'; SFBus.emit('brain:status', statusMsg); render();
    let cloudErr = '';
    try {
      if (window.SFCloud) {
        try {
          const j = await SFCloud.runNow(buildDigest());
          if (j && j.brief) {
            applyBrief(j.brief);
            statusMsg = 'Cloud brief updated ' + new Date().toLocaleTimeString();
            toast('Daily brief ready');
            synthBusy = 0;
            SFBus.emit('brain:status', statusMsg);
            render();
            return;
          }
          if (j && j.err) cloudErr = j.err;
        } catch (ce) {
          cloudErr = ce.message || String(ce);
        }
      }
      if (hasAI()) {
        const res = (await askGemini(buildSectionIPrompt(buildNonWritingMatrix()), {
          json: true,
          search: true,
          model: window.SF_V8_DECISION_MATRIX_MODELS.researchPrimary,
          maxOut: 1500
        })).data;
        applyBrief(res);
        statusMsg = cloudErr
          ? `Brief generated locally (${new Date().toLocaleTimeString()}) · Cloud fallback: ${cloudErr.slice(0, 80)}`
          : 'Daily brief generated ' + new Date().toLocaleTimeString();
        toast('Daily brief ready');
      } else if (cloudErr) {
        statusMsg = 'Cloud brief failed (' + cloudErr + '). Add a Gemini key in AI & Voice for local fallback.';
      } else {
        statusMsg = 'Add a Gemini API key in Settings first.';
      }
    } catch (e) {
      statusMsg = 'Synthesis failed (' + (e.message || e) + ')' + (cloudErr ? ' · Cloud: ' + cloudErr.slice(0, 60) : '');
    }
    synthBusy = 0;
    SFBus.emit('brain:status', statusMsg);
    render();
  }

  // React to cross-section events quietly so Brain metadata stays current
  ['book:updated','journal:saved','cards:changed','words:changed','lab:added','lab:completed','focus:completed','coach:graded','event:added','goal:updated','grade:updated','screentime:logged','problem:solved'].forEach(ev => {
    SFBus.on(ev, () => { autoNightDone = ''; });
  });

  return {
    seedDefaultMatrixGoals,
    computeSignals,
    parseTemporality,
    pinReminder,
    extractRemindersFromText,
    dueReminders,
    registerReminderOutput: fn => { if (typeof fn === 'function') window.SFReminderOutputs.push(fn); },
    recordMilestone,
    milestoneCounts,
    decayMatrixPointers,
    examPaceFor: al => computeExamPace(al, logicalDay()),
    getMatrix,
    clarifyQuestions: () => {
      const b = (typeof S !== 'undefined' && S.briefing) || {};
      const p = b.preferences || {};
      const c = (typeof S !== 'undefined' && S.clarify) || {};
      const goals = (typeof S !== 'undefined' && S.plan && S.plan.goals) || [];
      const qs = [];
      if (!b.place && !c.area) qs.push({ id: 'area', q: 'City or area', hint: 'City, province', value: '' });
      if (!p.currentJob && !c.job) qs.push({ id: 'job', q: 'Current job', hint: '', value: '' });
      if (!p.currentPay && !c.pay) qs.push({ id: 'pay', q: 'Hourly pay', hint: '', value: '' });
      if (!b.query && !c.role) qs.push({ id: 'role', q: 'Role', hint: '', value: '' });
      if (!goals.length && !c.goal) qs.push({ id: 'goal', q: 'This week’s goal', hint: '', value: '' });
      return qs.slice(0, 4);
    },
    clarifyEcho,
    decideEyeDifficulty,
    clarifyDue: () => {
      const qs = (window.SFBrain && SFBrain.clarifyQuestions) ? SFBrain.clarifyQuestions() : [];
      const echo = clarifyEcho();
      const pending = S.brain && S.brain.eyeDiffPending;
      if (pending) return true;
      const kept = window.SFRemember ? SFRemember.due() : { any: false, now: false };
      if (!qs.length && !echo && !kept.any) return false;
      S.clarify = S.clarify || {};
      if (!S.clarify.firstAt) S.clarify.firstAt = Date.now();
      const age = Date.now() - S.clarify.firstAt;
      const last = S.clarify.lastAskedAt || 0;
      // A goal due today or tomorrow does not wait for the usual gap.
      if (kept.now) return true;
      const gap = age < 14 * 864e5 ? 8 * 3600e3 : 7 * 864e5;
      return !last || (Date.now() - last) >= gap;
    },
    clarifyUrgent: () => {
      const qs = (window.SFBrain && SFBrain.clarifyQuestions) ? SFBrain.clarifyQuestions() : [];
      if (qs.length >= 3) return true;
      const events = (typeof S !== 'undefined' && S.plan && S.plan.events) || [];
      const soon = events.some(ev => {
        const d = ev && (ev.date || ev.d || ev.due);
        if (!d) return false;
        const ms = new Date(d).getTime() - Date.now();
        return ms >= 0 && ms < 3 * 864e5;
      });
      const spent = +(S.finance && S.finance.spent) || 0;
      const bud = +(S.finance && S.finance.monthlyBudget) || 0;
      return soon || (bud > 0 && spent > bud);
    },
    ensureMatrixCriteria,
    getCriteriaWeights,
    setManualWeights,
    toggleManualOverride,
    snapshotMatrixScores,
    attachSearchEvidence,
    learnFromDecisionOutcome,
    learnSuggestion,
    startDecision,
    skipDecision,
    topAction,
    addGoal,
    toggleGoal,
    moveGoal,
    removeGoal,
    executeAction,
    contextBanner,
    buildNonWritingMatrix,
    buildDigest,
    normalizeLitItems,
    applyBrief,
    buildSectionIPrompt,
    observeWriting,
    pertinentWords,
    computeEchoSchedule,
    pickPertinentEcho,
    recordEchoFeedback: (id, useful) => {
      const echo = ((S.mind && S.mind.echoes) || []).find(e => e && e.id === id);
      if (!echo) return false;
      echo.help = !!useful;
      if (useful) echo.seen = true;
      else {
        echo.seen = false;
        echo.resurfaceDate = addDays(today(), 7);
      }
      S.brain = S.brain || {};
      S.brain.echoFeedback = Array.isArray(S.brain.echoFeedback) ? S.brain.echoFeedback : [];
      S.brain.echoFeedback.push({ at: Date.now(), id, useful: !!useful, title: echo.title || '' });
      if (S.brain.echoFeedback.length > 40) S.brain.echoFeedback = S.brain.echoFeedback.slice(-40);
      if (window.SFNeuralNet && SFNeuralNet.trainStep) SFNeuralNet.trainStep('journal', useful ? 0.92 : 0.3, undefined, { source: 'echo-feedback', useful: !!useful });
      learnSuggestion('auto-echo', useful ? 1 : -1);
      if (typeof save === 'function') save();
      return true;
    },
    ensureSectionIAuto,
    runAdaptiveSynthesis,
    preloadDeckOptions,
    buildOfflineCardExplain,
    buildOfflineCardMnemonic,
    buildOfflineCardWhyQ,
    isBusy: () => !!synthBusy,
    getStatus: () => statusMsg
  };
})();

window.SFContentBank = (() => {
  const PASSAGES = [
    {
      title: 'The Quiet Architecture of Clinical Judgment',
      field: 'Nursing & Medicine',
      body: 'Pattern recognition begins long before a monitor alarms. Experienced clinicians notice the slight pause in a sentence, the way a patient shifts to catch a breath, or a lab trend drifting quietly toward a boundary. Mastery is rarely a sudden flash of certainty; it is the accumulation of calm, deliberate observations tested against physiology and refined at the bedside.'
    },
    {
      title: 'Buffers, Equilibrium, and Living Systems',
      field: 'Chemistry & Physiology',
      body: 'Across both flasks and capillaries, stability relies on dynamic equilibrium rather than stillness. The bicarbonate buffer system resists sudden pH shifts by pairing a weak acid with its conjugate base, buying the body time while lungs and kidneys recalibrate. Understanding Le Chatelier’s principle turns acid-base lab values from memorized numbers into readable physiology.'
    },
    {
      title: 'Pressure Gradients and Flow',
      field: 'Physics & Hemodynamics',
      body: 'Fluids move down gradients, whether air entering alveoli or blood returning through deep veins. Poiseuille’s law reveals how sharply radius governs resistance: halving a vessel’s radius multiplies resistance sixteenfold. Seeing vascular tone and airway caliber through physics makes clinical interventions immediately intuitive.'
    },
    {
      title: 'Spacing Against Forgetting',
      field: 'Cognitive Research',
      body: 'Memory strengthens most when recall feels slightly effortful. Revisiting a concept right before it fades forces the brain to reconstruct the pathway rather than merely skim it. Short, spaced reviews compound far more reliably than a single marathon session, turning fragile facts into durable clinical intuition.'
    },
    {
      title: 'Precision in Plain Language',
      field: 'Medicine & Communication',
      body: 'Clarity is a form of kindness. Explaining a complex mechanism in simple, accurate words proves you understand it deeply and helps another person feel safe. When jargon falls away, what remains is the true structure of the idea.'
    }
  ];

  const APHORISMS = [
    { q: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.', a: 'Will Durant', p: '' },
    { q: 'The best way out is always through.', a: 'Robert Frost', p: '' },
    { q: 'Small, steady steps outlast frantic sprints.', a: 'Study Forge', p: '' },
    { q: 'To cure sometimes, to relieve often, to comfort always.', a: 'Edward Livingston Trudeau', p: '' },
    { q: 'Clarity precedes mastery.', a: 'Robin Sharma', p: '' },
    { q: 'Notice what endures when the rush fades.', a: 'Study Forge', p: '' }
  ];

  const LITERATURE = [
    { type: 'Research Paper', field: 'Medicine', title: 'Heart Failure', author: 'NHLBI, NIH', source: 'NHLBI', url: 'https://www.nhlbi.nih.gov/health/heart-failure', why: 'Opens the heart-failure page itself: pump failure, congestion, and why organs lose perfusion.' },
    { type: 'Research Paper', field: 'Chemistry', title: 'Your Digestive System and How It Works', author: 'NIDDK, NIH', source: 'NIDDK', url: 'https://www.niddk.nih.gov/health-information/digestive-diseases/digestive-system-how-it-works', why: 'Opens the digestion page: acids, enzymes, and how nutrients are broken down and absorbed.' },
    { type: 'Research Paper', field: 'Physics', title: 'High Blood Pressure', author: 'NHLBI, NIH', source: 'NHLBI', url: 'https://www.nhlbi.nih.gov/health/high-blood-pressure', why: 'Opens the blood-pressure page, where pressure, flow, and vessel resistance are explained.' },
    { type: 'Research Paper', field: 'Nursing', title: 'COPD', author: 'NHLBI, NIH', source: 'NHLBI', url: 'https://www.nhlbi.nih.gov/health/copd', why: 'Opens the COPD page used for airway assessment, emphysema, and chronic bronchitis.' },
    { type: 'Research Paper', field: 'Research', title: 'Circadian Rhythms', author: 'NIGMS, NIH', source: 'NIGMS', url: 'https://www.nigms.nih.gov/education/fact-sheets/Pages/circadian-rhythms.aspx', why: 'Opens the circadian-rhythm research page on biological clocks and sleep timing.' },
    { type: 'Book', field: 'Literature', title: 'The Yellow Wallpaper', author: 'Charlotte Perkins Gilman', source: 'Project Gutenberg', url: 'https://www.gutenberg.org/files/1952/1952-h/1952-h.htm', why: 'Opens the full public-domain text, not a catalog search.' },
    { type: 'Poem', field: 'Reflection', title: 'The Summer Day', author: 'Mary Oliver', source: 'Poetry', url: 'https://poets.org/poem/summer-day', why: 'Opens the poem itself on the Academy of American Poets page.' }
  ];

  function dayIndex(dKey) {
    return Math.abs(String(dKey || today()).split('').reduce((a, c) => a + c.charCodeAt(0), 0));
  }

  function forDay(dKey) {
    const idx = dayIndex(dKey);
    const passage = PASSAGES[idx % PASSAGES.length];
    const aphorism = APHORISMS[idx % APHORISMS.length];
    // Pick papers aligned to interests/courses + classic literature
    const papers = LITERATURE.filter(x => x.type === 'Research Paper');
    const paper1 = papers[idx % papers.length];
    const paper2 = papers[(idx + 2) % papers.length];
    const lit = [
      paper1,
      paper2,
      LITERATURE.find(x => x.type === 'Book'),
      LITERATURE.find(x => x.type === 'Poem')
    ].filter(Boolean);
    return { passage, aphorism, paper: paper1, literature: lit };
  }

  return { PASSAGES, APHORISMS, LITERATURE, forDay };
})();

window._sfRunSynth = () => SFBrain.runAdaptiveSynthesis();
window.buildDigest = () => SFBrain.buildDigest();
window.ensureSectionIAuto = () => SFBrain.ensureSectionIAuto();
window.applyBrief = b => SFBrain.applyBrief(b);
window.sfV8GoHome = () => setRoute('plan', 'cal');
window.sfV8SeedDecisionMatrixGoals = () => SFBrain.seedDefaultMatrixGoals();
window.sfV8EnsureNightlyMatrix = () => {
  S.hub = S.hub || {};
  S.hub.nightlyActive = true;
  S.hub.matrixGoals = Array.isArray(S.hub.matrixGoals) ? S.hub.matrixGoals : [];
  try { SFBrain.ensureSectionIAuto(); } catch (e) {}
};
