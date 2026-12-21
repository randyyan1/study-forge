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
    if (list.length) return;
    const courses = (S.plan && Array.isArray(S.plan.courses)) ? S.plan.courses : [];
    courses.slice(0, 2).forEach((c, idx) => {
      list.push({
        id: 'dm-c-' + idx,
        title: 'Close gap in ' + (c.name || 'Course'),
        lane: 'academic',
        quadrant: idx === 0 ? 'do' : 'schedule',
        rationale: 'Weighted course target & exam readiness',
        done: false,
        custom: true
      });
    });
    list.push(
      {
        id: 'dm-r-1',
        title: 'Advance active read & log pages',
        lane: 'personal',
        quadrant: 'schedule',
        rationale: 'Keeps Reader & Book Log synced',
        done: false,
        custom: true
      },
      {
        id: 'dm-v-1',
        title: 'Clear due flashcards & tricky cards',
        lane: 'academic',
        quadrant: 'quick',
        rationale: 'Protects retention streak',
        done: false,
        custom: true
      }
    );
  }

  function daysBetween(fromStr, toStr) {
    const a = new Date(fromStr + 'T12:00:00').getTime();
    const b = new Date(toStr + 'T12:00:00').getTime();
    return Math.round((b - a) / 864e5);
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
    const journaledToday = journals.some(j => j.d === d || j.d === today());
    const lastJournal = journals.length ? journals[journals.length - 1] : null;
    const daysSinceJournal = lastJournal ? Math.max(0, daysBetween(lastJournal.d, today())) : null;
    const dueEchoes = ((S.mind && S.mind.echoes) || []).filter(e => !e.seen && e.resurfaceDate <= today());

    const focusToday = ((S.mind && S.mind.focus) || {})[today()] || 0;
    const revToday = ((S.mind && S.mind.rev) || {})[today()] || 0;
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
    const stalledGoals = goals.filter(g => (+g.prog || 0) < 50).sort((a, b) => (+a.prog || 0) - (+b.prog || 0));

    const H = hub();
    const stToday = (H.st && H.st[d] || []).reduce((a, x) => a + (+x.m || 0), 0);
    const stAvg = Math.round([...Array(7)].reduce((s, _, i) => s + ((H.st && H.st[addDays(d, -i)]) || []).reduce((a, x) => a + (+x.m || 0), 0), 0) / 7);
    const wotd = (H.wotd && H.wotd[d]) || null;

    // Cognitive load / burnout guard signals
    const tToday = today();
    const todayLapses = cards.reduce((acc, c) => acc + (c.confHist || []).filter(x => x.d === tToday && x.q === 0).length, 0);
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
      focusToday,
      revToday,
      probToday: probSum.today,
      probGoal: probSum.goal,
      probRemaining: probSum.remaining,
      probWeak: probSum.weak,
      probSummary: probSum.summary,
      courseGaps,
      stalledGoals,
      stToday,
      stAvg,
      wotd,
      hasBrief: !!(S.brain && S.brain.brief && (S.brain.brief.studyCue || S.brain.brief.journalThread))
    };
  }

  function getMatrix() {
    const sig = computeSignals();
    const quads = { do: [], schedule: [], quick: [], reflect: [] };

    // === AUTO-DERIVED CROSS-SECTION SIGNALS ===
    if (sig.nextExam) {
      const daysLeft = Math.max(0, daysBetween(sig.day, sig.nextExam.ev.date));
      const when = daysLeft === 0 ? 'Today' : daysLeft === 1 ? 'Tomorrow' : `in ${daysLeft}d`;
      quads.do.push({
        id: 'auto-exam-' + sig.nextExam.ev.id,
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

    if (sig.dueCardsCount > 0 && !sig.nextExam) {
      quads.do.push({
        id: 'auto-due',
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
        auto: true,
        source: 'Grades ↔ Study',
        title: `${top.course.name}: ${top.gap.toFixed(1)}% below target`,
        detail: `Now ${top.st.curAvg.toFixed(1)}% / Goal ${top.course.target}%`,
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
        action: { type: 'route', g: 'read', s: 'reader' }
      });
    }

    if (sig.stalledGoals.length) {
      const g0 = sig.stalledGoals[0];
      quads.schedule.push({
        id: 'auto-goal-' + g0.id,
        auto: true,
        source: 'Tracking',
        title: `Advance: ${g0.title}`,
        detail: `${g0.prog || 0}% complete · ${g0.cat || 'Goal'}`,
        cta: 'Update Goal',
        action: { type: 'route', g: 'tracking', s: 'goals' }
      });
    }

    if (sig.probWeak && sig.probWeak.length) {
      const pw = sig.probWeak[0];
      quads.schedule.push({
        id: 'auto-prob-weak-' + pw.track,
        auto: true,
        source: 'Problems ↔ Brain',
        title: `Remediate ${pw.label}: ${pw.unit}`,
        detail: `Level ${pw.lvl} adaptive Khan practice to clear weak unit`,
        cta: 'Practice',
        action: { type: 'problemPractice', track: pw.track, unit: pw.unit }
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
        action: { type: 'route', g: 'tracking', s: 'screentime' }
      });
    }

    quads.reflect.push({
      id: 'auto-daily',
      auto: true,
      source: 'Section I Matrix',
      title: 'Today’s Read & Literature Picks',
      detail: sig.hasBrief ? (S.brain.brief.studyCue || 'Fresh brief ready') : 'Auto-curated from active reading & courses',
      cta: 'Open',
      action: { type: 'route', g: 'journal', s: 'daily' }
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
        quadrant: q
      });
    });

    return { signals: sig, quads };
  }

  function topAction() {
    const { signals, quads } = getMatrix();
    const pick = list => list.find(x => !x.done && x.action) || list.find(x => !x.done);
    const guardItem = quads.quick.find(x => x.id === 'auto-fatigue');
    const examToday = !!(signals.examPace && signals.examPace.daysLeft === 0);
    const chosen = (signals.fatigueRisk && guardItem && !examToday)
      ? guardItem
      : (pick(quads.do) || pick(quads.schedule) || pick(quads.quick) || pick(quads.reflect));
    if (chosen) {
      return Object.assign({}, chosen, {
        cta: chosen.cta || (chosen.action ? 'Start Now' : 'Open Matrix'),
        action: chosen.action || { type: 'route', g: 'plan', s: 'matrix' }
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
    if (action.type === 'route') {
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
        weakWords: (S.words || []).filter(w => w.lvl <= 2).slice(0, 15).map(w => ({ w: w.word, lang: w.lang }))
      },
      problemPractice: (window.SFProblems && SFProblems.getSummary) ? SFProblems.getSummary() : null,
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

  function normalizeLitItems(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.filter(x => x && x.title).slice(0, 5).map(x => ({
      type: x.type || 'Book',
      title: String(x.title).trim(),
      author: String(x.author || '').trim(),
      source: String(x.source || x.type || 'Book').trim(),
      url: (x.url && /^https?:\/\//.test(x.url)) ? x.url.trim() : '',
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
      brief.targetWords.slice(0, 5).forEach(tw => { if (tw && tw.word) addWord(tw.word, tw.lang || 'en', 'Adaptive Brain', tw.why || ''); });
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
    return `You are StudyForge's Section I Non-Writing Decision Matrix engine.
Use ALL factors in the matrix below—especially "currentlyReading" (books the learner is reading right now and their progress), plus matrixGoals, finishedBooks, activeReaderDocs, courses, upcomingEvents, goals, recentJournals, studyGaps, and learner background—to generate today's cohesive non-writing suite.

Decision Matrix:
${JSON.stringify(matrix).slice(0, 4800)}

Requirements:
1. "passage": 115-145 word engaging daily read bridging their current reading, courses, or goals (plain prose, no markdown).
2. "aphorism": ONE real, verifiable quote fitting their current moment, with author and a 1-sentence grounded reflection note.
3. "wotd": ONE useful uncommon English or French word relevant to their studies or reading.
4. "literature": EXACTLY 4 varied recommendations mixing formats: include at least ONE "Book" (never duplicate currentlyReading or finishedBooks; complement what they are currently reading), at least ONE "Poem" or "Short Story", and at least ONE "Research Paper" or clinical article from a trusted site ONLY (PubMed pubmed.ncbi.nlm.nih.gov, Mayo Clinic mayoclinic.org, NIH/PMC pmc.ncbi.nlm.nih.gov, Cochrane, or NEJM). Include verified real URLs when available (otherwise empty string). Explicitly connect each "why" to their currentlyReading books, courses, or journals.

Return ONLY valid JSON:
{"d":"${d}","source":"section-I-matrix","journalThread":"1-2 sentences linking recent journals and current reading to today","passage":{"title":"...","body":"..."},"aphorism":{"q":"...","a":"...","p":"..."},"wotd":{"w":"...","lang":"en","def":"...","ex":"..."},"literature":[{"type":"Book|Poem|Short Story|Research Paper","title":"...","author":"...","source":"PubMed|Mayo Clinic|NIH/PMC|Book|Poetry|Short Story","url":"https://... or empty","why":"..."}],"studyCue":"1 concrete study priority for today"}`;
  }

  // Keep a small live status string for synthesis
  let autoNightDone = '', synthBusy = 0, statusMsg = '';
  const getSyncUrl = () => localStorage.getItem('sf-surl') || '';
  const getSyncTok = () => localStorage.getItem('sf-stok') || '';

  async function ensureSectionIAuto() {
    const H = hub(), d = logicalDay();
    const hasTodayPass = !!H.pass[d];
    const hasTodayQ = !!(S.mind.qai && S.mind.qai.d === d);
    const hasTodayLit = !!(S.mind.brec && S.mind.brec.d === d);
    if ((hasTodayPass && hasTodayQ && hasTodayLit) || autoNightDone === d || synthBusy || !hasAI()) return;
    if (getSyncUrl() && !hasTodayPass) return;
    autoNightDone = d; synthBusy = 1;
    try {
      const res = (await askGemini(buildSectionIPrompt(buildNonWritingMatrix()), {
        json: true,
        search: true,
        model: window.SF_V8_DECISION_MATRIX_MODELS.researchPrimary,
        maxOut: 1100
      })).data;
      applyBrief(res);
      if ($('pTx') && H.pass[d]) $('pTx').textContent = H.pass[d];
      if (!isTyping() && ((sec === 'journal' && sub === 'daily') || sec === 'plan')) render();
    } catch (e) { autoNightDone = ''; }
    synthBusy = 0;
  }

  async function runAdaptiveSynthesis() {
    if (synthBusy) return;
    synthBusy = 1; statusMsg = 'Running Section I adaptive synthesis…'; SFBus.emit('brain:status', statusMsg); render();
    try {
      if (getSyncUrl()) {
        const r = await fetch(getSyncUrl(), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ k: getSyncTok(), op: 'runNow' }) });
        const j = await r.json();
        if (j.err) throw new Error(j.err);
        if (j.brief) { applyBrief(j.brief); statusMsg = 'Cloud brief updated ' + new Date().toLocaleTimeString(); toast('Section I brief ready'); }
        else statusMsg = 'Sync once first so Drive has your latest digest.';
      } else if (hasAI()) {
        const res = (await askGemini(buildSectionIPrompt(buildNonWritingMatrix()), {
        json: true,
        search: true,
        model: window.SF_V8_DECISION_MATRIX_MODELS.researchPrimary,
        maxOut: 1100
      })).data;
        applyBrief(res);
        statusMsg = 'Section I brief generated ' + new Date().toLocaleTimeString();
        toast('Section I brief ready');
      } else {
        statusMsg = 'Add a Gemini API key in Settings first.';
      }
    } catch (e) {
      statusMsg = 'Synthesis failed (' + (e.message || e) + ')';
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
    examPaceFor: al => computeExamPace(al, logicalDay()),
    getMatrix,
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
    ensureSectionIAuto,
    runAdaptiveSynthesis,
    isBusy: () => !!synthBusy,
    getStatus: () => statusMsg
  };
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
