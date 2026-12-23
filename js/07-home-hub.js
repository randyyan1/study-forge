// ==================== HOME HUB: WORD OF THE DAY & LITERATURE RECOMMENDATIONS ====================
// Clean editorial launch view — zero Study/Flashcard/Exam widgets on launch.
let matrixLaneFilter = 'all';
let matrixAddOpen = false;

function hubTabsHTML() {
  const dateLabel = new Date().toLocaleDateString((S.uiLang === 'fr' ? 'fr-CA' : 'en-US'), {
    weekday: 'long', month: 'long', day: 'numeric'
  });
  return `<div class="hub-tabs-bar">
    <h2 class="hub-date-title">${esc(dateLabel)}</h2>
    <span class="m">${esc(logicalDay())}</span>
  </div>`;
}

function renderMatrixCardItem(item, quadKey) {
  if (item.auto) {
    return `<div class="dm-item dm-auto">
      <div class="dm-item-main">
        <div class="dm-item-meta"><span class="m">${esc(item.source)}</span></div>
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
      <span class="m">${esc(item.source)}</span>
      <button class="b sm" data-dm="del" data-id="${esc(item.id)}" aria-label="Remove">✕</button>
    </div>
  </div>`;
}

function renderDecisionMatrixView(v) {
  const { signals, quads } = SFBrain.getMatrix();
  const defs = [
    ['do', 'Do Now', 'Urgent · Important'],
    ['schedule', 'Schedule', 'Important · Plan'],
    ['quick', 'Quick Wins', 'Short · Momentum'],
    ['reflect', 'Reflect / Later', 'Steady · Low Rush']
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
          <h2>Decision Matrix</h2>
          <div class="m">${signals.dueCardsCount} due · ${signals.weakWords.length} weak words · ${(signals.pinnedDue || []).length} pinned reminder${(signals.pinnedDue || []).length === 1 ? '' : 's'}</div>
        </div>
        <div class="sf-actions-tight">
          <button class="b sm pri" data-dm="toggleadd">${matrixAddOpen ? 'Close' : '+ Add Task'}</button>
          <button class="b sm" data-a="runsynth"${SFBrain.isBusy() ? ' disabled' : ''}>${SFBrain.isBusy() ? 'Syncing…' : 'Refresh Brief'}</button>
        </div>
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
      ${defs.map(([key, title, subLbl]) => {
        const items = quads[key].filter(filterItem);
        return `<section class="matrix-quad">
          <div class="pillbar" style="margin-bottom:8px">
            <div><h3>${title}</h3><div class="m" style="font-size:12px">${subLbl}</div></div>
            <span class="m"><b>${items.length}</b></span>
          </div>
          <div class="dm-list">${items.map(it => renderMatrixCardItem(it, key)).join('') || '<div class="m">Clear for now.</div>'}</div>
        </section>`;
      }).join('')}
    </div>`;
}

function renderTodayHomeView(v) {
  const dKey = logicalDay();
  const H = (S.hub = Object.assign({ roll: 4, wotd: {}, st: {}, defs: {}, pass: {}, last: '' }, S.hub || {}));
  const bank = window.SFContentBank ? SFContentBank.forDay(dKey) : null;

  // Deterministic Word of the Day fallback so Home is always populated offline & online
  const fallbackWords = [
    { w: 'Homeostasis', def: 'Maintenance of a stable internal physiological equilibrium despite external shifts.', ex: 'Baroreceptors adjust vascular tone rapidly to preserve arterial homeostasis.' },
    { w: 'Lucidity', def: 'Clear, calm precision of perception, thought, and clinical expression.', ex: 'She wrote the bedside handoff with rare lucidity.' },
    { w: 'Perfusion', def: 'Passage of oxygenated blood or fluid through the capillary bed of a tissue or organ.', ex: 'Mean arterial pressure above 65 mmHg supports end-organ perfusion.' },
    { w: 'Equilibrium', def: 'A dynamic balance where opposing forces or reaction rates remain equal.', ex: 'Buffers dampen sharp pH deviations to sustain acid–base equilibrium.' },
    { w: 'Tenacity', def: 'Steady persistence through complexity or slow progress.', ex: 'Small, spaced repetitions reward tenacity over frantic cramming.' }
  ];
  const dayHash = Math.abs(String(dKey).split('').reduce((a, c) => a + c.charCodeAt(0), 0));
  const weakWord = (Array.isArray(S.words) ? S.words : []).filter(w => (+w.lvl || 1) <= 2).sort((a, b) => (+a.lvl || 1) - (+b.lvl || 1))[0];
  const wObj = H.wotd[dKey] || (weakWord ? { w: weakWord.word, def: weakWord.note || 'Weak vocabulary item from your Word Database.', ex: '' } : fallbackWords[dayHash % fallbackWords.length]);
  const passTxt = (H.pass && H.pass[dKey]) || '';
  const passTitle = passTxt ? passTxt.split('\n')[0].slice(0, 72) : (bank ? bank.passage.title : 'Today’s Read');
  const passBody = passTxt ? passTxt.split('\n').slice(1).join('\n').trim() || passTxt : (bank ? bank.passage.body : '');
  const basePicks = (S.mind && S.mind.brec && Array.isArray(S.mind.brec.items) && S.mind.brec.items.length)
    ? S.mind.brec.items
    : (bank ? bank.literature : []);
  const probWeak = (window.SFProblems && SFProblems.getSummary && SFProblems.getSummary().weak) || [];
  const weakMatchRe = probWeak.length ? new RegExp(probWeak.map(w => String(w.label || w.track || '').replace(/[^a-z]/gi, '')).filter(Boolean).join('|'), 'i') : null;
  const picks = weakMatchRe ? basePicks.slice().sort((a, b) => (weakMatchRe.test(`${b.field || ''} ${b.title || ''} ${b.why || ''}`) ? 1 : 0) - (weakMatchRe.test(`${a.field || ''} ${a.title || ''} ${a.why || ''}`) ? 1 : 0)) : basePicks;
  const qDisplay = (S.mind && S.mind.qai && S.mind.qai.q) ? S.mind.qai : (bank ? bank.aphorism : { q: 'Small, steady steps outlast frantic sprints.', a: 'Study Forge' });
  const dueRems = (window.SFBrain && SFBrain.dueReminders) ? SFBrain.dueReminders(dKey) : [];
  const rBusy = window.SFResearch && SFResearch.isBusy();

  v.innerHTML = hubTabsHTML() + `
    ${dueRems.length ? `<section class="c sq-card" style="margin-bottom:14px">
      <div class="pillbar" style="margin-bottom:6px">
        <h3>Pinned Reminders (${dueRems.length})</h3>
        <button class="b sm" data-a="navgo" data-g="journal" data-s="tracking">Open Tracking</button>
      </div>
      ${dueRems.slice(0, 4).map(r => `<div class="row">
        <div class="row-body">
          <b>${esc(r.text)}</b>
          <div class="m">${esc(r.source || 'Pinned')} · ${esc(r.temporality || r.dueDate || '')}</div>
        </div>
        <button class="b sm" data-a="remdone" data-id="${esc(r.id)}">Done</button>
      </div>`).join('')}
    </section>` : ''}

    <div class="grid-asym">
      <section class="c sq-card">
        <div class="pillbar" style="margin-bottom:8px">
          <span class="m"><b>WORD OF THE DAY</b></span>
          <div class="sf-actions-tight">
            <button class="b sm" data-a="wsay" data-w="${esc(wObj.w)}" data-l="en" title="Pronounce">🔊</button>
            ${H.wotd[dKey] ? `<button class="b sm" data-h="fav">${wObj.fav ? '♥' : '♡'}</button>` : ''}
            <button class="b sm" data-a="wotdadd" data-w="${esc(wObj.w)}" data-d="${esc(wObj.def)}">+ Word DB</button>
          </div>
        </div>
        <h1 style="font-size:clamp(28px,4vw,40px);margin:4px 0 8px;letter-spacing:-0.02em">${esc(wObj.w)}</h1>
        <p style="font-size:16px;line-height:1.55;margin:0 0 8px">${esc(wObj.def)}</p>
        ${wObj.ex ? `<div class="echo-calligraphy" style="font-size:19px;margin:8px 0 0">“${esc(wObj.ex)}”</div>` : ''}
        <div style="border-top:1px solid var(--bd);margin-top:16px;padding-top:14px">
          <div class="echo-calligraphy" style="font-size:20px;margin:0">“${esc(qDisplay.q)}”</div>
          <div class="m" style="margin-top:4px">— ${esc(qDisplay.a)}</div>
        </div>
      </section>

      <section class="c sq-card">
        <div class="pillbar" style="margin-bottom:8px">
          <span class="m"><b>TODAY’S READ</b></span>
          <span class="m">${esc(dKey)}</span>
        </div>
        <h2 style="margin:0 0 8px">${esc(passTitle)}</h2>
        <div class="sf-pre" style="font-size:15px;line-height:1.65">${esc(passBody)}</div>
      </section>
    </div>

    <section class="c sq-card" style="margin-top:14px">
      <div class="pillbar" style="margin-bottom:10px">
        <h2>Literature &amp; Research Recommendations</h2>
        <button class="b sm" data-a="litsearch"${!hasAI() || rBusy ? ' disabled' : ''}>${rBusy ? 'Searching…' : 'Curate Papers'}</button>
      </div>
      <div class="grid-2">
        ${picks.map((it, i) => {
          const isBook = /^book$/i.test(it.type || '');
          const safeUrl = it.url && /^https?:\/\//.test(it.url) ? it.url : '';
          return `<div class="sq-tile">
            <div class="m" style="font-size:11.5px;text-transform:uppercase;letter-spacing:.05em">${esc(it.field || it.source || it.type || 'Reading')}</div>
            <div style="font-weight:600;font-size:16px;margin:4px 0 2px">${esc(it.title)}</div>
            <div class="m">${esc(it.author || '')}</div>
            <p class="m" style="margin:6px 0 10px;line-height:1.5">${esc(it.why || '')}</p>
            <div class="sf-actions-tight">
              ${safeUrl ? `<a class="b sm" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">Open ↗</a>` : ''}
              <button class="b sm pri" data-a="bradd" data-i="${i}">${isBook ? '+ Book Log' : '+ Notes'}</button>
            </div>
          </div>`;
        }).join('')}
      </div>
    </section>`;
}

// Legacy alias kept safe for callers
function renderAgendaCalendarView(v) {
  if (typeof renderJournalTracking === 'function') {
    journalTrackTab = 'calendar';
    renderJournalTracking(v);
  }
}

window.sfRenderHub = function (v) {
  if (sub === 'grades') return renderPlan(v);
  if (sub === 'matrix') return renderDecisionMatrixView(v);
  if (sub === 'agenda') return renderAgendaCalendarView(v);
  return renderTodayHomeView(v);
};

document.addEventListener('click', e => {
  const t = e.target.closest('[data-dm]');
  if (!t) return;
  const act = t.dataset.dm;
  if (act === 'top') SFBrain.executeAction(SFBrain.topAction().action);
  else if (act === 'exec') {
    const qk = t.dataset.q, id = t.dataset.id;
    const item = (SFBrain.getMatrix().quads[qk] || []).find(x => x.id === id);
    if (item && item.action) SFBrain.executeAction(item.action);
  } else if (act === 'lane') {
    matrixLaneFilter = t.dataset.v; render();
  } else if (act === 'toggleadd') {
    matrixAddOpen = !matrixAddOpen; render();
    if (matrixAddOpen) setTimeout(() => { const i = $('dmTitle'); if (i) i.focus(); }, 0);
  } else if (act === 'add') {
    const title = val('dmTitle').trim(); if (!title) return;
    SFBrain.addGoal(title, val('dmQuad') || 'do', val('dmLane') || 'academic');
    matrixAddOpen = false; toast('Added to Decision Matrix'); render();
  } else if (act === 'del') {
    SFBrain.removeGoal(t.dataset.id); render();
  }
});
document.addEventListener('change', e => {
  if (e.target.dataset.dmToggle) {
    SFBrain.toggleGoal(e.target.dataset.dmToggle); render();
  }
});
