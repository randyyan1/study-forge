// ==================== HOME HUB: SIMPLISTIC TODAY, DECISION MATRIX & AGENDA ====================
let matrixLaneFilter = 'all';
let matrixAddOpen = false;

function hubTabsHTML() {
  const isToday = sec === 'plan' && (!sub || sub === 'cal');
  const isMatrix = sec === 'plan' && sub === 'matrix';
  const isAgenda = sec === 'plan' && sub === 'agenda';
  const isGoals = sec === 'tracking' && sub === 'goals';
  const isST = sec === 'tracking' && sub === 'screentime';
  const isGPA = sec === 'plan' && sub === 'grades';
  const dateLabel = new Date().toLocaleDateString((S.uiLang === 'fr' ? 'fr-CA' : 'en-US'), {
    weekday: 'long', month: 'short', day: 'numeric'
  });
  return `<div class="hub-tabs-bar">
    <h2 class="hub-date-title">${esc(dateLabel)}</h2>
    <div class="hub-tab-strip">
      <button class="b sm${isToday ? ' pri' : ''}" data-a="navgo" data-g="plan" data-s="cal">${esc(tr('today'))}</button>
      <button class="b sm${isMatrix ? ' pri' : ''}" data-a="navgo" data-g="plan" data-s="matrix">Matrix</button>
      <button class="b sm${isAgenda ? ' pri' : ''}" data-a="navgo" data-g="plan" data-s="agenda">${esc(tr('calendar'))}</button>
      <button class="b sm${isGoals ? ' pri' : ''}" data-a="navgo" data-g="tracking" data-s="goals">${esc(tr('goals'))}</button>
      <button class="b sm${isGPA ? ' pri' : ''}" data-a="navgo" data-g="plan" data-s="grades">GPA</button>
      <button class="b sm${isST ? ' pri' : ''}" data-a="navgo" data-g="tracking" data-s="screentime">${esc(tr('screentime'))}</button>
    </div>
  </div>`;
}

function renderMatrixCardItem(item, quadKey) {
  if (item.auto) {
    return `<div class="dm-item dm-auto">
      <div class="dm-item-main">
        <div class="dm-item-meta"><span class="badge info">${esc(item.source)}</span></div>
        <div class="dm-item-title">${esc(item.title)}</div>
        ${item.detail ? `<div class="m">${esc(item.detail)}</div>` : ''}
      </div>
      <button class="b sm pri" data-dm="exec" data-q="${quadKey}" data-id="${esc(item.id)}">${esc(item.cta || 'Open')}</button>
    </div>`;
  }
  return `<div class="dm-item${item.done ? ' is-done' : ''}">
    <label class="dm-check">
      <input type="checkbox" data-dm-toggle="${esc(item.id)}"${item.done ? ' checked' : ''}>
      <span class="dm-item-main">
        <span class="dm-item-title">${esc(item.title)}</span>
        ${item.detail ? `<span class="m dm-item-sub">${esc(item.detail)}</span>` : ''}
      </span>
    </label>
    <div class="dm-item-tools">
      <span class="badge">${esc(item.source)}</span>
      <button class="b sm" data-dm="del" data-id="${esc(item.id)}" aria-label="Remove">✕</button>
    </div>
  </div>`;
}

function renderDecisionMatrixView(v) {
  const { signals, quads } = SFBrain.getMatrix();
  const defs = [
    ['do', 'Do Now', 'Urgent · Important', 'err'],
    ['schedule', 'Schedule', 'Important · Plan', 'info'],
    ['quick', 'Quick Wins', 'Short · Momentum', 'warn'],
    ['reflect', 'Reflect / Later', 'Steady · Low Rush', 'ok']
  ];
  const filterItem = it => {
    if (matrixLaneFilter === 'all') return true;
    if (matrixLaneFilter === 'auto') return !!it.auto;
    return !it.auto && it.lane === matrixLaneFilter;
  };
  v.innerHTML = hubTabsHTML() + `
    <div class="c dm-hero">
      <div class="pillbar">
        <div>
          <h2>Decision Matrix Brain</h2>
          <div class="m">Live hub connecting Study, Reading, Journal, Mind, Calendar, Goals, and GPA.</div>
        </div>
        <div class="sf-actions-tight">
          <button class="b sm pri" data-dm="toggleadd">${matrixAddOpen ? 'Close' : '+ Add Task'}</button>
          <button class="b sm" data-a="runsynth"${SFBrain.isBusy() ? ' disabled' : ''}>${SFBrain.isBusy() ? 'Syncing…' : 'Refresh Brief'}</button>
        </div>
      </div>
      <div class="sf-actions-tight" style="margin-top:10px">
        ${[['all', 'All'], ['auto', 'Live Signals'], ['academic', 'Academic'], ['personal', 'Personal']].map(([k, lbl]) =>
          `<button class="b sm${matrixLaneFilter === k ? ' pri' : ''}" data-dm="lane" data-v="${k}">${lbl}</button>`
        ).join('')}
        <span class="m" style="margin-left:auto">${signals.dueCardsCount} due · ${signals.weakWords.length} weak words · ${signals.booksActive.length} active read${signals.booksActive.length === 1 ? '' : 's'}</span>
      </div>
      ${matrixAddOpen ? `<div class="dm-add-form">
        <input id="dmTitle" placeholder="Task or focus item…">
        <select id="dmQuad">
          <option value="do">Do Now</option>
          <option value="schedule">Schedule</option>
          <option value="quick">Quick Win</option>
          <option value="reflect">Reflect / Later</option>
        </select>
        <select id="dmLane">
          <option value="academic">Academic</option>
          <option value="personal">Personal</option>
        </select>
        <button class="b pri sm" data-dm="add">Add</button>
      </div>` : ''}
    </div>
    <div class="matrix-board">
      ${defs.map(([key, title, subLbl, tone]) => {
        const items = quads[key].filter(filterItem);
        return `<section class="matrix-quad">
          <div class="pillbar" style="margin-bottom:8px">
            <div>
              <h3>${title}</h3>
              <div class="m" style="font-size:12.5px">${subLbl}</div>
            </div>
            <span class="badge ${tone}">${items.length}</span>
          </div>
          <div class="dm-list">
            ${items.map(it => renderMatrixCardItem(it, key)).join('') || '<div class="m">Clear for now.</div>'}
          </div>
        </section>`;
      }).join('')}
    </div>`;
}

function renderTodayHomeView(v) {
  const { signals } = SFBrain.getMatrix();
  const top = SFBrain.topAction();
  const br = (S.brain && S.brain.brief) || null;

  const bookLabel = signals.primaryBook
    ? `${signals.primaryBook.title.slice(0, 28)}${signals.primaryBook.title.length > 28 ? '…' : ''}`
    : (signals.primaryDoc ? `${signals.primaryDoc.title.slice(0, 28)}` : 'No active book');
  const readDetail = signals.primaryBook
    ? (signals.primaryBook.pages ? `p.${signals.primaryBook.page}/${signals.primaryBook.pages}` : `p.${signals.primaryBook.page || 0} logged`)
    : (signals.primaryDoc ? `Page ${(signals.primaryDoc.pos || 0) + 1} of ${signals.primaryDoc.n}` : 'Open Reader or Book Log to start');
  const examLabel = signals.examPace && signals.examPace.perDay > 0
    ? `${signals.examPace.daysLeft}d · ${signals.examPace.perDay}/d`
    : (signals.nextExam ? signals.nextExam.ev.date.slice(5) : 'Clear');

  v.innerHTML = hubTabsHTML() + `
    <section class="c sf-focus-card">
      <div class="sf-focus-top">
        ${top.id === 'auto-fatigue'
          ? '<span class="badge warn">Load Guard</span>'
          : `<span class="sf-kicker">${esc(top.source || 'Today’s Focus')}</span>`}
        ${br && br.d ? `<span class="m">Brief · ${esc(br.d)}</span>` : ''}
      </div>
      <h2 class="sf-focus-title">${esc(top.title)}</h2>
      <div class="m">${esc(top.detail || (br && br.studyCue) || '')}</div>
      <div class="sf-actions" style="margin-top:14px">
        <button class="b pri" data-dm="top">${esc(top.cta || 'Start Now')} →</button>
        <button class="b" data-a="navgo" data-g="study" data-s="add">+ Add Card</button>
        <button class="b" data-a="navgo" data-g="journal" data-s="write">Quick Journal</button>
      </div>
    </section>

    <div class="mgrid m4 sf-kpi-strip">
      <button class="mbox sf-kpi-btn" data-a="navgo" data-g="study" data-s="review"><b>${signals.dueCardsCount}</b><span>Due Cards</span></button>
      <button class="mbox sf-kpi-btn" data-a="navgo" data-g="read" data-s="books"><b>${signals.primaryBook && signals.primaryBook.pages ? Math.min(100, Math.round(signals.primaryBook.page / signals.primaryBook.pages * 100)) + '%' : '—'}</b><span>${esc(signals.primaryBook ? 'Active Read' : 'Reading')}</span></button>
      <button class="mbox sf-kpi-btn" data-a="navgo" data-g="mind" data-s="focus"><b>${signals.focusToday}m</b><span>Focus Today</span></button>
      <button class="mbox sf-kpi-btn" data-a="navgo" data-g="plan" data-s="agenda"><b>${esc(examLabel)}</b><span>Next Exam</span></button>
    </div>

    <div class="grid-asym">
      <section class="c">
        <div class="pillbar" style="margin-bottom:6px">
          <h3>Today’s Agenda</h3>
          <span class="m">${signals.revToday || 0} reviewed today</span>
        </div>
        <div class="row">
          <div class="row-body">
            <b>Next Exam</b>
            <div class="m">${esc(signals.examPace ? signals.examPace.summary : 'No exams scheduled in the next 7 days')}</div>
          </div>
          ${signals.nextExam && signals.nextExam.matched && signals.nextExam.matched.length
            ? `<button class="b sm pri" style="margin:0" data-a="examprep" data-id="${signals.nextExam.ev.id}">Study</button>`
            : '<button class="b sm" style="margin:0" data-a="navgo" data-g="plan" data-s="agenda">Schedule</button>'}
        </div>
        <div class="row">
          <div class="row-body">
            <b>Flashcards</b>
            <div class="m">${signals.dueCardsCount > 0 ? `${signals.dueCardsCount} card${signals.dueCardsCount === 1 ? '' : 's'} due for review` : (signals.totalCards ? 'All caught up for now' : 'No flashcards yet')}</div>
          </div>
          <button class="b sm${signals.dueCardsCount > 0 ? ' pri' : ''}" style="margin:0" data-a="navgo" data-g="study" data-s="${signals.totalCards ? 'review' : 'add'}">${signals.totalCards ? 'Review' : 'Add Card'}</button>
        </div>
        <div class="row">
          <div class="row-body">
            <b>Active Read · ${esc(bookLabel)}</b>
            <div class="m">${esc(readDetail)}</div>
          </div>
          <button class="b sm" style="margin:0" data-a="navgo" data-g="read" data-s="${signals.primaryBook ? 'books' : 'reader'}">${signals.primaryBook ? 'Log Pages' : 'Open Reader'}</button>
        </div>
        <div class="sf-quick-row">
          <button class="b sm" data-a="navgo" data-g="study" data-s="problems">Problems (${signals.probToday||0}/${signals.probGoal||3})</button>
          <button class="b sm" data-a="navgo" data-g="mind" data-s="words">Words (${signals.dueWords.length})</button>
          <button class="b sm" data-a="navgo" data-g="study" data-s="labs">Labs</button>
          <button class="b sm" data-a="navgo" data-g="study" data-s="anat">3D Models</button>
          <button class="b sm" data-a="navgo" data-g="mind" data-s="focus">Focus Timer</button>
        </div>
      </section>

      <section class="c">
        <div class="pillbar" style="margin-bottom:8px">
          <h3>Today’s Pulse</h3>
          <button class="b sm" style="margin:0" data-a="navgo" data-g="plan" data-s="agenda">Calendar →</button>
        </div>
        ${signals.todayEvents.length
          ? signals.todayEvents.map(ev => `<div class="row"><div class="row-body"><b>${esc(ev.title)}</b><div class="m">${ev.time ? esc(ev.time) + ' · ' : ''}${esc(ev.cat)}</div></div></div>`).join('')
          : '<div class="m" style="padding:4px 0 10px">No events scheduled for today.</div>'}
        <div class="row">
          <div class="row-body">
            <b>Daily Passage</b>
            <div class="m">Curated non-writing reading &amp; literature</div>
          </div>
          <button class="b sm" style="margin:0" data-a="navgo" data-g="journal" data-s="daily">Open</button>
        </div>
        <div class="row">
          <div class="row-body">
            <b>Journal</b>
            <div class="m">${signals.journaledToday ? 'Checked in today' : 'Waiting for a quick check-in'}</div>
          </div>
          <button class="b sm" style="margin:0" data-a="navgo" data-g="journal" data-s="write">${signals.journaledToday ? 'Open' : 'Write'}</button>
        </div>
        ${signals.wotd ? `<div class="row">
          <div class="row-body">
            <b>Word of the Day · ${esc(signals.wotd.w)}</b>
            <div class="m">${esc(signals.wotd.def || '')}</div>
          </div>
          <button class="b sm" style="margin:0" data-h="fav">${signals.wotd.fav ? '♥' : '♡'}</button>
        </div>` : ''}
        <div class="sf-inline-add">
          <input id="quickEvTitle" placeholder="Quick add event for today…">
          <button class="b pri sm" data-dm="quickev">+</button>
        </div>
      </section>
    </div>`;
}

function renderAgendaCalendarView(v) {
  const H = (S.hub = Object.assign({ roll: 4, wotd: {}, st: {}, defs: {}, pass: {}, last: '' }, S.hub || {}));
  const d = logicalDay(), ev = S.plan.events || [], n = new Date(calYear, calMonth + 1, 0).getDate();
  const pad = x => String(x).padStart(2, '0');
  const evDue = x => {
    if (!/^(Exam|Deadline)$/i.test(x.cat || '')) return '';
    const m = matchCardsForEvent(x); if (!m.length) return '';
    const dueC = m.filter(c => (c.due || 0) <= Date.now()).length;
    return `<span class="cal-due-badge" data-a="examprep" data-id="${x.id}" title="Study linked cards">📚 ${dueC} due</span>`;
  };
  const evl = x => `<div>${x.time ? `<small>${x.time}</small> ` : ''}<b>${esc(x.title)}</b> <span class="badge info">${esc(x.cat)}</span>${evDue(x)}</div>`;
  let rows = '', hrs = '';
  for (let i = 1; i <= n; i++) {
    const ds = `${calYear}-${pad(calMonth + 1)}-${pad(i)}`;
    rows += `<div class="dayr${ds === d ? ' today' : ''}${ds === calSel ? ' sel' : ''}" data-a="calsel" data-d="${ds}"><div class="dn">${new Date(ds + 'T12:00').toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' })}</div><div class="row-body">${ev.filter(x => x.date === ds).sort((a, b) => (a.time || '').localeCompare(b.time || '')).map(evl).join('')}</div><div>${S.mind.journal.some(j => j.d === ds) ? '📝' : ''}${S.mind.rev[ds] ? '📚' : ''}</div></div>`;
  }
  const de = ev.filter(x => x.date === calSel), ad = de.filter(x => !x.time);
  for (let i = 0; i < 24; i++) {
    const hh = pad(i);
    hrs += `<div class="hr"><i>${hh}:00</i><div class="row-body">${de.filter(x => (x.time || '').slice(0, 2) === hh).map(x => `<div><b>${esc(x.title)}</b> <small>${x.time}</small> <button class="b sm" data-a="evdel" data-id="${x.id}">✕</button></div>`).join('')}</div></div>`;
  }
  const w = H.wotd[d];
  const surl = localStorage.getItem('sf-surl') || '';
  v.innerHTML = hubTabsHTML() + `
    <div class="grid-asym">
      <div class="c">
        <div class="pillbar">
          <button class="b sm" style="margin:0" data-a="calprev">‹</button>
          <h2>${new Date(calYear, calMonth, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2>
          <button class="b sm" style="margin:0" data-a="calnext">›</button>
        </div>
        <div class="hscroll" id="mScroll">${rows}</div>
      </div>
      <div class="c">
        <h3>${esc(calSel)}</h3>
        ${ad.length ? `<div class="m">All day: ${ad.map(x => `${esc(x.title)} <button class="b sm" data-a="evdel" data-id="${x.id}">✕</button>`).join(' · ')}</div>` : ''}
        <div class="hscroll" id="hrs" style="max-height:40vh">${hrs}</div>
        <div class="hub-event-form">
          <input id="hTitle" placeholder="Event">
          <input id="hTime" type="time">
          <select id="hCat"><option>Exam</option><option>Clinical</option><option>Deadline</option><option>Personal</option></select>
          <button class="b pri sm" data-h="add">+ Add</button>
        </div>
      </div>
    </div>
    <div class="c">
      <div class="pillbar">
        <h3>Word of the day</h3>
        <div class="sf-actions-tight">
          ${w ? `<button class="b sm" data-h="fav">${w.fav ? '♥' : '♡'}</button>` : (hasAI() ? '<button class="b sm" data-h="wotd">Load word</button>' : '')}
          ${surl ? '<button class="b sm" data-a="runsynth">Run Brief</button>' : ''}
          <button class="b sm" data-h="quiz">Quiz recent</button>
        </div>
      </div>
      ${w ? `<div style="margin-top:6px"><b style="font-size:19px">${esc(w.w)}</b><div class="m">${esc(w.def)}<br><i>${esc(w.ex || '')}</i></div></div>` : '<div class="m" style="margin-top:6px">Populated automatically by your overnight Matrix brief, or load on demand.</div>'}
      ${(H.qz || []).map(q => `<details style="margin-top:6px"><summary>${esc(q.q)}</summary>${esc(q.a)}</details>`).join('')}
    </div>`;
  setTimeout(() => {
    const m = $('mScroll'), t = m && m.querySelector('.dayr.sel,.dayr.today');
    if (t) m.scrollTop = t.offsetTop - 40;
    const q = $('hrs'); if (q) q.scrollTop = 7 * 34;
  }, 0);
}

// Decision Matrix & Quick-Add click/change delegation
document.addEventListener('click', e => {
  const t = e.target.closest('[data-dm]');
  if (!t) return;
  const act = t.dataset.dm;
  if (act === 'top') {
    SFBrain.executeAction(SFBrain.topAction().action);
  } else if (act === 'exec') {
    const qk = t.dataset.q, id = t.dataset.id;
    const item = (SFBrain.getMatrix().quads[qk] || []).find(x => x.id === id);
    if (item && item.action) SFBrain.executeAction(item.action);
  } else if (act === 'lane') {
    matrixLaneFilter = t.dataset.v;
    render();
  } else if (act === 'toggleadd') {
    matrixAddOpen = !matrixAddOpen;
    render();
    if (matrixAddOpen) setTimeout(() => { const i = $('dmTitle'); if (i) i.focus(); }, 0);
  } else if (act === 'add') {
    const title = val('dmTitle').trim();
    if (!title) return;
    SFBrain.addGoal(title, val('dmQuad') || 'do', val('dmLane') || 'academic');
    matrixAddOpen = false;
    toast('Added to Decision Matrix');
    render();
  } else if (act === 'del') {
    SFBrain.removeGoal(t.dataset.id);
    render();
  } else if (act === 'quickev') {
    const ti = val('quickEvTitle').trim();
    if (!ti) return;
    S.plan.events.push({ id: rid(), title: ti, cat: 'Personal', date: logicalDay(), time: '' });
    save();
    SFBus.emit('event:added', { title: ti });
    toast('Added to today');
    render();
  }
});

document.addEventListener('change', e => {
  if (e.target.dataset.dmToggle) {
    SFBrain.toggleGoal(e.target.dataset.dmToggle);
    render();
  }
});

// Override renderPlan cleanly without monkey-patch chaining
window.sfRenderHub = function(v) {
  if (sub === 'matrix') { renderDecisionMatrixView(v); return; }
  if (sub === 'agenda') { renderAgendaCalendarView(v); return; }
  if (sub === 'grades') { renderPlan(v); v.insertAdjacentHTML('afterbegin', hubTabsHTML()); return; }
  renderTodayHomeView(v);
};
