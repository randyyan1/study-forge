// ==================== HOME HUB: WORD OF THE DAY, LITERATURE & CALIBRATED DECISION MATRIX ====================
// Clean editorial launch view — zero Study/Flashcard/Exam widgets on launch.
let matrixLaneFilter = 'all';
let matrixAddOpen = false;
let matrixWhatIfOpen = false;
let matrixPreviewWeights = null;
let matrixSearchOpen = false;
let matrixSearchQuery = '';
let matrixSearchOptionId = '';
let matrixSearchOptionTitle = '';
let matrixSearchResult = null;

function hubTabsHTML() {
  const isToday=sec==='plan'&&(!sub||sub==='cal'||sub==='matrix');
  const isAgenda=(sec==='plan'&&sub==='agenda')||(sec==='journal'&&sub==='tracking'&&journalTrackTab==='calendar');
  const isGoals=(sec==='journal'&&sub==='tracking'&&journalTrackTab==='goals')||(sec==='tracking'&&sub==='goals');
  const isGPA=sec==='plan'&&sub==='grades';
  const isST=(sec==='journal'&&sub==='tracking'&&journalTrackTab==='screentime')||(sec==='tracking'&&sub==='screentime');
  const dateLabel = new Date().toLocaleDateString((S.uiLang === 'fr' ? 'fr-CA' : 'en-US'), {
    weekday: 'long', month: 'short', day: 'numeric'
  });
  return `<div class="hub-tabs-bar">
    <h2 class="hub-date-title">${esc(dateLabel)}</h2>
    <div class="hub-tab-strip">
      <button class="b sm${isToday?' pri':''}" data-a="navgo" data-g="plan" data-s="cal">${esc(tr('today'))}</button>
      <button class="b sm${isAgenda?' pri':''}" data-a="navgo" data-g="plan" data-s="agenda">${esc(tr('calendar'))}</button>
      <button class="b sm${isGoals?' pri':''}" data-a="navgo" data-g="tracking" data-s="goals">${esc(tr('goals'))}</button>
      <button class="b sm${isGPA?' pri':''}" data-a="navgo" data-g="plan" data-s="grades">GPA</button>
      <button class="b sm${isST?' pri':''}" data-a="navgo" data-g="tracking" data-s="screentime">${esc(tr('screentime'))}</button>
    </div>
  </div>`;
}

function renderMatrixBadges(item) {
  const pills = [];
  if (item.scoreDelta) {
    const cls = item.scoreDelta > 0 ? 'ok' : 'warn';
    pills.push(`<span class="dm-pill ${cls}">Δ${item.scoreDelta > 0 ? '+' : ''}${item.scoreDelta}</span>`);
  }
  if (item.rankShift) {
    pills.push(`<span class="dm-pill info">${item.rankShift > 0 ? '↑' + item.rankShift : '↓' + Math.abs(item.rankShift)}</span>`);
  }
  const confCls = item.confidence === 'High' ? 'ok' : item.confidence === 'Low' ? 'warn' : 'info';
  pills.push(`<span class="dm-pill ${confCls}">${esc(item.confidence || 'Med')}</span>`);
  pills.push(`<span class="dm-pill">${item.calibratedEffortMin || item.estEffortMin || 15}m${item.effortMult > 1.05 ? ` (${item.effortMult}x)` : ''}</span>`);
  if (item.bottleneck && item.bottleneck !== 'clear') {
    pills.push(`<span class="dm-pill warn">${esc(item.bottleneck)}</span>`);
  }
  if (item.gatingTag) {
    pills.push(`<span class="dm-pill ${item.gatingPct < 0 ? 'warn' : 'ok'}">${esc(item.gatingTag)}</span>`);
  }
  if (item.dominated) {
    pills.push(`<span class="dm-pill err" title="Strictly dominated by ${esc(item.dominatedBy || 'another option')}">Dominated</span>`);
  }
  if (item.hasEvidence) {
    pills.push(`<span class="dm-pill ok">Ev ${Math.round((item.evidenceCoverage || 0) * 100)}%</span>`);
  }
  return pills.join('');
}

function renderMatrixCardItem(item, quadKey) {
  const scoreTxt = item.manualOverride
    ? `Raw ${item.rawScore}`
    : `Adj ${item.adjScore} · Raw ${item.rawScore}`;
  if (item.auto) {
    return `<div class="dm-item dm-auto${item.dominated ? ' is-dominated' : ''}">
      <div class="dm-item-main">
        <div class="dm-item-meta">
          <span class="m">${esc(item.source)}</span>
          <span class="m"><b>${scoreTxt}</b></span>
        </div>
        <div class="dm-item-title">${esc(item.title)}</div>
        ${item.detail ? `<div class="m">${esc(item.detail)}</div>` : ''}
        <div class="dm-pill-row">${renderMatrixBadges(item)}</div>
      </div>
      <div class="sf-actions-tight" style="flex-shrink:0">
        <button class="b sm" style="margin:0" data-dm="research" data-q="${quadKey}" data-id="${esc(item.id)}" data-title="${esc(item.title)}">Evidence</button>
        <button class="b sm pri" style="margin:0" data-dm="exec" data-q="${quadKey}" data-id="${esc(item.id)}">${esc(item.cta || 'Open')}</button>
      </div>
    </div>`;
  }
  return `<div class="dm-item${item.done ? ' is-done' : ''}${item.dominated ? ' is-dominated' : ''}">
    <label class="dm-check">
      <input type="checkbox" data-dm-toggle="${esc(item.id)}"${item.done ? ' checked' : ''}>
      <span class="dm-item-main">
        <span class="dm-item-title">${esc(item.title)} <span class="m" style="font-size:12px;font-weight:600">${scoreTxt}</span></span>
        ${item.detail ? `<span class="m dm-item-sub">${esc(item.detail)}</span>` : ''}
        <span class="dm-pill-row">${renderMatrixBadges(item)}</span>
      </span>
    </label>
    <div class="dm-item-tools">
      <button class="b sm" data-dm="research" data-q="${quadKey}" data-id="${esc(item.id)}" data-title="${esc(item.title)}">Evidence</button>
      <button class="b sm" data-dm="del" data-id="${esc(item.id)}" aria-label="Remove">✕</button>
    </div>
  </div>`;
}

function renderMatrixSearchPanel() {
  if (!matrixSearchOpen) return '';
  const r = matrixSearchResult;
  const colHtml = (title, list, cls) => `<div class="sq-tile">
    <div class="m" style="margin-bottom:6px"><b class="${cls}">${esc(title)} (${list.length})</b></div>
    ${list.length ? list.map(h => `<div style="margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid var(--bd)">
      <div style="font-size:13px;font-weight:600;line-height:1.3">${esc(h.title)}</div>
      <div class="m" style="font-size:12px;margin:2px 0">${esc(h.snippet || '')}</div>
      <div class="dm-pill-row">
        <span class="dm-pill">${esc(h.sourceType || 'Local')}</span>
        ${h.ageLabel ? `<span class="dm-pill${h.isStale ? ' warn' : ''}">${esc(h.ageLabel)}</span>` : ''}
        ${(h.gapMatch || []).map(g => `<span class="dm-pill info">${esc(g)}</span>`).join('')}
        ${h.conflictFlag ? `<span class="dm-pill err">${esc(h.conflictDetail || 'Conflict')}</span>` : ''}
      </div>
    </div>`).join('') : '<div class="m" style="font-size:12px">None flagged.</div>'}
  </div>`;
  return `<div class="c sq-card" style="margin-bottom:14px">
    <div class="pillbar" style="margin-bottom:8px;flex-wrap:wrap;gap:8px">
      <div>
        <h3 style="margin:0">Decision Search${matrixSearchOptionTitle ? ` · ${esc(matrixSearchOptionTitle)}` : ''}</h3>
      </div>
      <button class="b sm" style="margin:0" data-dm="closesearch">${esc(tr('close'))}</button>
    </div>
    <div class="sf-inline-pair" style="margin-bottom:10px">
      <input id="dmSearchIn" placeholder="Topic, deck, or decision…" value="${esc(matrixSearchQuery)}" style="margin:0">
      <button class="b pri sm" style="margin:0" data-dm="runsearch">Search</button>
    </div>
    ${r ? `<div style="margin-bottom:10px">
      <div class="dm-pill-row">
        <span class="dm-pill info">${esc(r.expansion.intentTag)}</span>
        <span class="dm-pill ok">Coverage ${Math.round((r.evidenceCoverage || 0) * 100)}%</span>
        <span class="dm-pill${r.conflictsCount ? ' err' : ' ok'}">${r.conflictsCount} conflict${r.conflictsCount === 1 ? '' : 's'}</span>
        ${(r.expansion.failureTagsUsed || []).map(t => `<span class="dm-pill warn">gap: ${esc(t)}</span>`).join('')}
      </div>
      <div class="m" style="font-size:12px;margin-top:4px">${esc(r.expansion.expandedQuery)}</div>
    </div>
    <div class="grid-3 sf-gap-8">
      ${colHtml('Pros', r.pros || [], 'dm-col-ok')}
      ${colHtml('Cons / Failure Modes', r.cons || [], 'dm-col-warn')}
      ${colHtml('Unknowns', r.unknowns || [], 'dm-col-err')}
    </div>
    <div class="sf-actions-tight" style="margin-top:10px">
      ${matrixSearchOptionId ? `<button class="b pri sm" style="margin:0" data-dm="attachev">Attach Evidence</button>` : ''}
      <button class="b sm" style="margin:0" data-dm="spawncontrast">+ Contrast Card</button>
    </div>` : ''}
  </div>`;
}

function decisionMatrixOverviewHTML() {
  const { signals, quads, criteria, stateContext, rankFlips } = SFBrain.getMatrix({ previewWeights: matrixPreviewWeights });
  const mc = SFBrain.ensureMatrixCriteria();
  const activeW = matrixPreviewWeights || mc.manual;
  const defs = [
    ['do', 'Do Now', 'Urgent · Important'],
    ['schedule', 'Schedule', 'Important · Plan'],
    ['quick', 'Quick Wins', 'Short · Momentum'],
    ['reflect', 'Reflect / Later', 'Steady · Low Rush']
  ];
  const filterItem = it => {
    it.manualOverride = !!mc.manualOverride;
    if (matrixLaneFilter === 'all') return true;
    if (matrixLaneFilter === 'auto') return !!it.auto;
    return !it.auto && it.lane === matrixLaneFilter;
  };
  const pct = x => Math.round((Number(x) || 0) * 100);
  const cRow = (k, lbl) => {
    const div = criteria && criteria.divergence ? criteria.divergence[k] : 0;
    return `<span class="dm-pill">${lbl} <b>${pct(criteria.blended[k])}%</b> <span class="m">(M ${pct(criteria.manual[k])} · E ${pct(criteria.empirical[k])}${Math.abs(div) >= 4 ? ` · ${div > 0 ? '+' : ''}${div}` : ''})</span></span>`;
  };
  return `<div class="c dm-hero" style="margin-top:12px">
    <div class="pillbar" style="flex-wrap:wrap;gap:8px">
      <div>
        <h2 style="margin:0">Decision Matrix Overview</h2>
        <div class="m">${signals.dueCardsCount} due · ${signals.weakWords.length} weak words · Fatigue ${Math.round(((stateContext && stateContext.fatigueIndex) || 0) * 100)}%</div>
      </div>
      <div class="sf-actions-tight" style="flex-wrap:wrap">
        <button class="b sm${mc.manualOverride ? ' pri' : ''}" style="margin:0" data-dm="override">${mc.manualOverride ? 'Manual Override ✓' : 'Manual Override'}</button>
        <button class="b sm${matrixWhatIfOpen ? ' pri' : ''}" style="margin:0" data-dm="whatif">What-If</button>
        <button class="b sm${matrixSearchOpen ? ' pri' : ''}" style="margin:0" data-dm="opensearch">Search</button>
      </div>
    </div>
    ${criteria ? `<div class="dm-pill-row" style="margin-top:10px">${cRow('impact','Impact')}${cRow('urgency','Urgency')}${cRow('effort','Effort')}${cRow('risk','Risk')}</div>` : ''}
    ${matrixWhatIfOpen ? `<div class="sq-tile" style="margin-top:10px">
      <div class="grid-2 sf-gap-8">
        ${[['impact','Impact'],['urgency','Urgency'],['effort','Effort'],['risk','Risk']].map(([k, lbl]) => `
          <label class="m"><b>${lbl}: ${Math.round((activeW[k] || 0.25) * 100)}%</b>
            <input type="range" min="5" max="70" step="1" data-dm-slider="${k}" value="${Math.round((activeW[k] || 0.25) * 100)}">
          </label>`).join('')}
      </div>
      <div class="sf-actions-tight" style="margin-top:8px">
        <span class="m">${rankFlips ? `${rankFlips} rank flip${rankFlips === 1 ? '' : 's'} previewed` : 'Drag sliders to preview rank flips'}</span>
        <button class="b pri sm" style="margin:0" data-dm="commitw">Commit Weights</button>
        <button class="b sm" style="margin:0" data-dm="resetw">Reset</button>
      </div>
    </div>` : ''}
  </div>
  ${renderMatrixSearchPanel()}
  <div class="matrix-board" style="margin-bottom:12px">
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
window.sfDecisionMatrixOverviewHTML = decisionMatrixOverviewHTML;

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

    ${S.brain&&S.brain.matrixPair&&!S.brain.matrixPair.choice?`<section class="c sq-card" style="margin-bottom:14px"><div class="pillbar"><h3>Training pair waiting</h3><button class="b sm pri" data-a="matrixpairhome">Review versions</button></div><div class="m">Two card versions are ready. Pick the better one so the local matrix can learn.</div></section>`:''}
    <div class="home-top-grid">
      ${window.briefingHomeHTML ? window.briefingHomeHTML() : '<section class="c sq-card home-briefing"><h2>Briefing</h2><div class="m">Today’s jobs and profiles load with the briefing module.</div></section>'}
      <div class="home-feature-stack">
      <section class="c sq-card">
        <div class="pillbar" style="margin-bottom:8px">
          <span class="m"><b>TODAY’S READ</b></span>
          <span class="m">${esc(dKey)}</span>
        </div>
        <h2 style="margin:0 0 8px">${esc(passTitle)}</h2>
        <div class="sf-pre" style="font-size:15px;line-height:1.65">${esc(passBody)}</div>
      </section>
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
      </div>
    </div>

    ${S.mind&&S.mind.litAsk?`<section class="c sq-card" style="margin-bottom:14px"><div class="m">Was this literature page useful?</div><div class="sf-actions-tight" style="margin-top:6px">${[1,2,3,4,5].map(n=>`<button class="b sm" data-a="litrate" data-q="${n}">${n}</button>`).join('')}</div></section>`:''}
    <section class="c sq-card home-literature">
      <div class="pillbar" style="margin-bottom:10px">
        <h2>Literature &amp; Research Recommendations</h2>
        ${hasAI() ? `<button class="b sm" data-a="litsearch"${rBusy ? ' disabled' : ''}>${rBusy ? 'Searching…' : 'Curate Papers'}</button>` : ''}
      </div>
      <div class="grid-2">
        ${picks.slice(0, 2).map((it, i) => {
          const isBook = /^book$/i.test(it.type || '');
          const safeUrl = window.isOpenLiteratureUrl && isOpenLiteratureUrl(it.url) ? it.url : '';
          return `<div class="sq-tile">
            <div class="m" style="font-size:11.5px;text-transform:uppercase;letter-spacing:.05em">${esc(it.field || it.source || it.type || 'Reading')}</div>
            <div style="font-weight:600;font-size:16px;margin:4px 0 2px">${esc(it.title)}</div>
            <div class="m">${esc(it.author || '')}</div>
            <p class="m" style="margin:6px 0 10px;line-height:1.5">${esc(it.why || '')}</p>
            <div class="sf-actions-tight">
              ${safeUrl ? `<button class="b sm" data-a="litopen" data-url="${esc(safeUrl)}" data-title="${esc(it.title)}">Open ↗</button>` : ''}
              <button class="b sm pri" data-a="bradd" data-i="${i}" data-title="${esc(it.title)}" data-author="${esc(it.author||'')}" data-type="${esc(it.type||'')}" data-url="${esc(it.url||'')}" data-why="${esc(it.why||'')}">${isBook ? '+ Book Log' : '+ Notes'}</button>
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
  if (sub === 'grades') { renderPlan(v); v.insertAdjacentHTML('afterbegin', hubTabsHTML()); return; }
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
    const mat = SFBrain.getMatrix();
    const allItems = ['do', 'schedule', 'quick', 'reflect'].flatMap(k => mat.quads[k] || []);
    const item = (mat.quads[qk] || []).find(x => x.id === id);
    SFBrain.snapshotMatrixScores(allItems);
    if (item && window.SFBehavior && SFBehavior.recordDecisionRun) {
      SFBehavior.recordDecisionRun({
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
    if (item && item.action) SFBrain.executeAction(item.action);
  } else if (act === 'override') {
    const on = SFBrain.toggleManualOverride();
    toast(on ? 'Manual Override active (raw scores)' : 'Network-adjusted scoring active');
    render();
  } else if (act === 'whatif') {
    matrixWhatIfOpen = !matrixWhatIfOpen;
    if (matrixWhatIfOpen && !matrixPreviewWeights) matrixPreviewWeights = Object.assign({}, SFBrain.ensureMatrixCriteria().manual);
    render();
  } else if (act === 'commitw') {
    if (matrixPreviewWeights) SFBrain.setManualWeights(matrixPreviewWeights);
    matrixPreviewWeights = null;
    matrixWhatIfOpen = false;
    toast('Weights committed');
    render();
  } else if (act === 'resetw') {
    matrixPreviewWeights = null;
    toast('Preview reset');
    render();
  } else if (act === 'opensearch') {
    matrixSearchOpen = !matrixSearchOpen;
    if (matrixSearchOpen && !matrixSearchOptionId) {
      matrixSearchOptionTitle = '';
      if (!matrixSearchResult && window.SFResearch && SFResearch.runDecisionSearch) {
        matrixSearchResult = SFResearch.runDecisionSearch(matrixSearchQuery || 'study recall');
      }
    }
    render();
  } else if (act === 'closesearch') {
    matrixSearchOpen = false; render();
  } else if (act === 'research') {
    matrixSearchOptionId = t.dataset.id || '';
    matrixSearchOptionTitle = t.dataset.title || '';
    matrixSearchQuery = matrixSearchOptionTitle;
    matrixSearchOpen = true;
    if (window.SFResearch && SFResearch.runDecisionSearch) {
      matrixSearchResult = SFResearch.runDecisionSearch(matrixSearchQuery, { optionId: matrixSearchOptionId, topic: matrixSearchOptionTitle });
    }
    render();
  } else if (act === 'runsearch') {
    matrixSearchQuery = val('dmSearchIn').trim();
    if (window.SFResearch && SFResearch.runDecisionSearch) {
      matrixSearchResult = SFResearch.runDecisionSearch(matrixSearchQuery, { optionId: matrixSearchOptionId, topic: matrixSearchOptionTitle || matrixSearchQuery });
    }
    render();
  } else if (act === 'attachev') {
    if (matrixSearchOptionId && matrixSearchResult && SFBrain.attachSearchEvidence) {
      SFBrain.attachSearchEvidence(matrixSearchOptionId, matrixSearchResult);
      toast('Evidence attached to matrix option');
      render();
    }
  } else if (act === 'spawncontrast') {
    if (matrixSearchResult && window.SFNoteEngine && SFNoteEngine.queueMinimalPairCard) {
      const src = (matrixSearchResult.cons && matrixSearchResult.cons[0]) || (matrixSearchResult.hits && matrixSearchResult.hits[0]);
      const card = SFNoteEngine.queueMinimalPairCard(
        { id: 'dm_' + (matrixSearchOptionId || 'search'), front: (src && src.title) || matrixSearchQuery, back: (src && src.snippet) || 'Verify rule and boundary conditions.', course: 'Decision Matrix', unit: 'Synthesis' },
        { inversions: matrixSearchResult.conflictsCount ? ['source conflict'] : ['increase vs. decrease'] }
      );
      toast(card ? 'Contrast card added' : 'Contrast card already exists');
    }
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
document.addEventListener('input', e => {
  const sl = e.target && e.target.dataset && e.target.dataset.dmSlider;
  if (sl) {
    if (!matrixPreviewWeights) matrixPreviewWeights = Object.assign({}, SFBrain.ensureMatrixCriteria().manual);
    matrixPreviewWeights[sl] = Math.max(0.05, (+e.target.value || 25) / 100);
    render(true);
  } else if (e.target && e.target.id === 'dmSearchIn') {
    matrixSearchQuery = e.target.value;
  }
}, { passive: true });
document.addEventListener('change', e => {
  if (e.target.dataset.dmToggle) {
    SFBrain.toggleGoal(e.target.dataset.dmToggle); render();
  }
});
