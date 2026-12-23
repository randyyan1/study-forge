// ==================== JOURNAL -> TRACKING (EMBEDDED LEFT MENU: GOALS, CALENDAR, REMINDERS, RECORD, SCREEN TIME, CONSISTENCY) ====================
const CAL_COLORS = [
  { name: 'Emerald', hex: '#145343' },
  { name: 'Crimson', hex: '#be123c' },
  { name: 'Amber', hex: '#b45309' },
  { name: 'Cobalt', hex: '#1d4ed8' },
  { name: 'Violet', hex: '#6d28d9' },
  { name: 'Slate', hex: '#475569' }
];

function normalizeTimeHHMM(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  // Native HH:MM or H:MM
  const m24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) {
    const hh = Math.min(23, Math.max(0, +m24[1]));
    const mm = Math.min(59, Math.max(0, +m24[2]));
    return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  }
  // 12-hour format like "2:30 pm" or "9am"
  const m12 = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (m12) {
    let hh = +m12[1] % 12;
    if (/pm/i.test(m12[3])) hh += 12;
    const mm = Math.min(59, Math.max(0, +(m12[2] || 0)));
    return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  }
  return '';
}

function renderJournalTracking(v) {
  const tStr = logicalDay();
  const jt = ['goals', 'calendar', 'reminders', 'wins', 'screentime', 'consistency'].includes(journalTrackTab) ? journalTrackTab : 'goals';
  const sideItems = [
    ['goals', 'Goals'],
    ['calendar', 'Calendar'],
    ['reminders', 'Pinned Reminders'],
    ['wins', 'Deliberate Record'],
    ['screentime', 'Screen Time'],
    ['consistency', 'Consistency']
  ];

  let mainHtml = '';
  if (jt === 'goals') {
    const goals = (S.plan.goals || []).filter(g => goalFilter === 'all' || g.cat === goalFilter);
    goals.forEach(g => {
      const tp = window.SFBrain && SFBrain.parseTemporality ? SFBrain.parseTemporality(g.temporality || g.date || '', tStr) : { date: g.date || '', daysLeft: null, horizon: '' };
      g._tp = tp;
    });
    mainHtml = `<div class="grid-asym">
      <div class="c sq-card">
        <h2>Add Goal</h2>
        <input id="glTitle" placeholder="Goal title">
        <div class="grid-2 sf-gap-8">
          <select id="glCat"><option value="Academic">Academic</option><option value="Personal">Personal</option></select>
          <input id="glTemp" placeholder="tomorrow, next week, next month, YYYY-MM-DD" value="next month">
        </div>
        <div class="sf-actions-tight" style="margin:4px 0 8px">
          ${['today','tomorrow','next week','next month','next year'].map(p => `<button class="b sm" data-a="glpreset" data-v="${p}">${p}</button>`).join('')}
        </div>
        <button class="b pri" data-a="gladd">+ Add Goal</button>
      </div>
      <div>
        <div style="margin-bottom:8px;display:flex;gap:6px;flex-wrap:wrap">${['all','Academic','Personal'].map(f => `<button class="b sm${goalFilter === f ? ' pri' : ''}" data-a="glfilt" data-v="${f}">${f === 'all' ? tr('all') : f}</button>`).join('')}</div>
        ${goals.map(g => {
          const tp = g._tp || {};
          const dlTxt = tp.daysLeft != null ? (tp.daysLeft < 0 ? `${Math.abs(tp.daysLeft)}d overdue` : tp.daysLeft === 0 ? 'Due today' : `${tp.daysLeft}d left`) : 'Flexible';
          return `<div class="c sq-card">
            <div class="pillbar"><b>${esc(g.title)}</b><span class="m">${esc(g.cat)} · ${esc(dlTxt)}</span></div>
            <div class="sf-inline-pair" style="margin:8px 0">
              <input data-gltemp="${g.id}" value="${esc(g.temporality || g.date || '')}" placeholder="tomorrow, next month, YYYY-MM-DD…" style="margin:0">
              <button class="b sm" data-a="glpin" data-id="${g.id}" title="Pin as major reminder">Pin</button>
              <button class="b sm" data-a="gldel" data-id="${g.id}">✕</button>
            </div>
            <div class="m">Resolved: <b>${esc(tp.date || g.date || '—')}</b> · Progress: <b>${g.prog}%</b></div>
            <input type="range" data-glprog="${g.id}" min="0" max="100" step="5" value="${g.prog}">
          </div>`;
        }).join('') || '<div class="c sq-card m">No goals recorded yet.</div>'}
      </div>
    </div>`;
  } else if (jt === 'calendar') {
    const ev = S.plan.events || [];
    const n = new Date(calYear, calMonth + 1, 0).getDate();
    const firstDow = new Date(calYear, calMonth, 1).getDay();
    const pad = x => String(x).padStart(2, '0');
    let cells = '';
    for (let b = 0; b < firstDow; b++) cells += '<div class="apple-cal-cell empty"></div>';
    for (let i = 1; i <= n; i++) {
      const ds = `${calYear}-${pad(calMonth + 1)}-${pad(i)}`;
      const dayEvs = ev.filter(x => x.date === ds).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      const hasJr = (S.mind.journal || []).some(j => j.d === ds);
      const chips = dayEvs.slice(0, 3).map(x => {
        const bg = x.color || (x.cat === 'Exam' ? '#be123c' : x.cat === 'Clinical' ? '#0f766e' : x.cat === 'Deadline' ? '#b45309' : '#1d4ed8');
        return `<span class="cal-ev-chip" style="background:${esc(bg)};color:#fff">${x.time ? esc(x.time) + ' ' : ''}${esc(x.title)}</span>`;
      }).join('') + (dayEvs.length > 3 ? `<span class="m" style="font-size:10px">+${dayEvs.length - 3}</span>` : '');
      cells += `<button type="button" class="apple-cal-cell${ds === tStr ? ' today' : ''}${ds === calSel ? ' sel' : ''}" data-a="calsel" data-d="${ds}">
        <span class="pillbar" style="width:100%;margin:0"><span class="cal-num">${i}</span>${hasJr ? '<span class="cal-dot jr"></span>' : ''}</span>
        ${chips}
      </button>`;
    }
    const de = ev.filter(x => x.date === calSel).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    const ad = de.filter(x => !x.time);
    let hrs = '';
    for (let i = 0; i < 24; i++) {
      const hh = pad(i);
      const items = de.filter(x => normalizeTimeHHMM(x.time).slice(0, 2) === hh);
      hrs += `<div class="hr"><i>${hh}:00</i><div class="row-body">${items.map(x => {
        const col = x.color || '#145343';
        return `<div style="border-left:3px solid ${esc(col)};padding-left:6px;margin:2px 0"><b>${esc(x.title)}</b> <small>${esc(normalizeTimeHHMM(x.time))}</small> <button class="b sm" data-a="evdel" data-id="${x.id}">✕</button></div>`;
      }).join('')}</div></div>`;
    }
    mainHtml = `<div class="grid-asym">
      <div class="c sq-card">
        <div class="pillbar">
          <button class="b sm" style="margin:0" data-a="calprev">‹</button>
          <h2>${new Date(calYear, calMonth, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2>
          <button class="b sm" style="margin:0" data-a="calnext">›</button>
        </div>
        <div class="apple-cal-dow"><span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span></div>
        <div class="apple-cal-grid">${cells}</div>
      </div>
      <div class="c sq-card">
        <h3>${esc(calSel)}</h3>
        ${ad.length ? `<div class="m" style="margin-bottom:6px">All day: ${ad.map(x => `<span style="border-left:3px solid ${esc(x.color || '#145343')};padding-left:5px;margin-right:8px">${esc(x.title)} <button class="b sm" data-a="evdel" data-id="${x.id}">✕</button></span>`).join('')}</div>` : ''}
        <div class="hscroll" id="hrs" style="max-height:36vh">${hrs}</div>
        <div style="margin-top:10px;border-top:1px solid var(--bd);padding-top:10px">
          <input id="hTitle" placeholder="Event title">
          <div class="grid-2 sf-gap-6">
            <input id="hTime" type="text" placeholder="Time (e.g. 14:30 or 2:30 PM)">
            <select id="hCat"><option>Exam</option><option>Clinical</option><option>Deadline</option><option>Personal</option></select>
          </div>
          <div class="sf-actions-tight" style="margin:6px 0">
            <span class="m">Color:</span>
            ${CAL_COLORS.map(c => `<button type="button" class="b sm" data-a="calcol" data-v="${c.hex}" title="${c.name}" style="width:24px;height:24px;min-height:24px;padding:0;background:${c.hex};border:${calColor === c.hex ? '2px solid var(--fg)' : '1px solid var(--bd)'}"></button>`).join('')}
            <input id="hColor" type="color" value="${esc(calColor || '#145343')}" style="width:36px;height:26px;padding:1px;margin:0">
          </div>
          <button class="b pri sm" data-h="add">+ Add Event</button>
        </div>
      </div>
    </div>`;
    setTimeout(() => { const q = $('hrs'); if (q) q.scrollTop = 8 * 34; }, 0);
  } else if (jt === 'reminders') {
    const rems = (S.mind.reminders || []).slice().sort((a, b) => Number(!!a.done) - Number(!!b.done) || String(a.dueDate || '').localeCompare(String(b.dueDate || '')));
    mainHtml = `<div class="c sq-card">
      <div class="pillbar" style="margin-bottom:8px">
        <h2>Pinned Reminders</h2>
        <span class="m">${rems.filter(r => !r.done).length} active · Major Pin</span>
      </div>
      <div class="grid-2 sf-gap-8" style="margin-bottom:8px">
        <input id="remTxt" placeholder="Something said or noted to remember…">
        <input id="remTemp" placeholder="tomorrow, next week, next month, YYYY-MM-DD" value="next week">
      </div>
      <button class="b pri sm" data-a="remadd">+ Pin Reminder</button>
      <div style="margin-top:12px">
        ${rems.map(r => `<div class="row" style="${r.done ? 'opacity:.55' : ''}">
          <div class="row-body">
            <b>${esc(r.text)}</b>
            <div class="m">${esc(r.source || 'Pinned')} · ${esc(r.temporality || '')} (${esc(r.dueDate || '')})</div>
          </div>
          <div class="sf-actions-tight">
            ${!r.done ? `<button class="b sm" data-a="remsnooze" data-id="${r.id}" data-v="tomorrow">Tomorrow</button><button class="b sm" data-a="remsnooze" data-id="${r.id}" data-v="next week">+1w</button><button class="b sm pri" data-a="remdone" data-id="${r.id}">Done</button>` : ''}
            <button class="b sm" data-a="remdel" data-id="${r.id}">✕</button>
          </div>
        </div>`).join('') || '<div class="m">No pinned reminders yet. Mention “remember to…” in Journal or pin above.</div>'}
      </div>
    </div>`;
  } else if (jt === 'wins') {
    mainHtml = `<div class="c sq-card">
      <h2>Deliberate Record</h2>
      <div class="sf-inline-pair" style="margin-bottom:10px">
        <input id="winTxt" placeholder="Meaningful moment, breakthrough, or lesson" style="margin:0">
        <button class="b pri sm" data-a="winadd">+ Record</button>
      </div>
      ${(S.mind.wins || []).slice().reverse().map(w => `<div class="row"><div style="flex:1"><b>${esc(w.txt)}</b> <span class="m">· ${esc(w.d)}</span></div><button class="b sm" data-a="windel" data-id="${w.id}">✕</button></div>`).join('') || '<div class="m">Nothing recorded yet.</div>'}
    </div>`;
  } else if (jt === 'screentime') {
    const H = (S.hub && S.hub.st) || {};
    const sx = H[tStr] || [];
    const avg = Math.round([...Array(7)].reduce((s, _, i) => s + (H[addDays(tStr, -i)] || []).reduce((a, x) => a + x.m, 0), 0) / 7);
    mainHtml = `<div class="c sq-card">
      <h2>Screen Time</h2>
      <div class="m" style="margin-bottom:8px">Logical day: <b>${esc(tStr)}</b> · 7-day avg: <b>${avg} min/day</b></div>
      <div class="st-form"><input id="sA" list="sApps" placeholder="App"><datalist id="sApps">${['Instagram','TikTok','YouTube','Safari','Messages','Reddit','Netflix','Games'].map(a => `<option>${a}`).join('')}</datalist><input id="sM" type="number" inputmode="numeric" placeholder="min"><button class="b pri sm" data-h="st">+</button></div>
      <div class="m" style="margin-top:8px">${sx.map((x, i) => `${esc(x.a)} ${x.m}m <button class="b sm" data-h="stx" data-i="${i}">✕</button>`).join(' ') || '—'}</div>
      <div style="margin-top:10px"><button class="b sm" data-h="stg">Suggest Goal</button></div>
      ${S.hub && S.hub.sg ? `<div class="row" style="margin-top:8px"><span class="row-body">${esc(S.hub.sg)}</span><button class="b sm pri" data-h="sga">+ Goals</button></div>` : ''}
    </div>`;
  } else {
    const rev7 = Object.entries(S.mind.rev || {}).filter(([d]) => d >= addDays(tStr, -7)).reduce((a, [, n]) => a + n, 0);
    const foc7 = Object.entries(S.mind.focus || {}).filter(([d]) => d >= addDays(tStr, -7)).reduce((a, [, n]) => a + n, 0);
    const B = bookStats();
    const timedC = (S.cards || []).filter(c => +c.avgSec > 0);
    const avgPace = timedC.length ? (timedC.reduce((a, c) => a + (+c.avgSec || 0), 0) / timedC.length).toFixed(1) + 's' : '—';
    const leeches = (S.cards || []).filter(c => c.leech || (c.lapses || 0) >= 4);
    mainHtml = `<div class="grid-2">
      <div class="c sq-card">
        <h2>Consistency</h2>
        <div class="mgrid m4">
          <div class="mbox"><b>${rev7}</b><span>7d Reviews</span></div>
          <div class="mbox"><b>${foc7}m</b><span>7d Focus</span></div>
          <div class="mbox"><b>${B.streak}d</b><span>Read Streak</span></div>
          <div class="mbox"><b>${avgPace}</b><span>Avg Latency</span></div>
        </div>
        <div class="m">Mastered words: <b>${(S.words || []).filter(w => w.lvl === 4).length}/${(S.words || []).length}</b></div>
      </div>
      <div class="c sq-card">
        <h2>Tricky Cards (${leeches.length})</h2>
        ${leeches.slice(0, 12).map(c => `<div class="row"><div class="row-body"><b>${esc(c.front)}</b><div class="m">${esc(c.course || c.deck)} · ${c.lapses || 0} lapses</div></div><button class="b sm" data-a="leechreset" data-id="${c.id}">Reset</button></div>`).join('') || '<div class="m">No tricky cards flagged.</div>'}
      </div>
    </div>`;
  }

  v.innerHTML = `${typeof hubTabsHTML==='function'?hubTabsHTML():''}<div class="models-shell">
    <aside class="models-sidebar">
      <b>Tracking</b>
      ${sideItems.map(([k, lbl]) => `<button class="b sm models-nav-btn${jt === k ? ' pri' : ''}" data-a="jtrack" data-v="${k}">${esc(lbl)}</button>`).join('')}
      <div style="border-top:1px solid var(--bd);margin:8px 0 4px;padding-top:8px" class="m"><b>Data Pathways</b></div>
      <div class="m" style="font-size:11.5px;line-height:1.45">Journal → Temporality → Goals → Decision Matrix · Pinned Reminders → Home</div>
    </aside>
    <div>${mainHtml}</div>
  </div>`;
}
