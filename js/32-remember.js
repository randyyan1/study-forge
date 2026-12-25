// ==================== REMEMBER ====================
// Brings things back in the Clarify pop-up: goals that are due a check-in, and now and
// then a question about something journaled months ago. Runs on this device only.
window.SFRemember = (() => {
  const OLD_DAYS = 60;      // a memory has to be at least this old
  const QUOTE_MAX = 220;
  const TEXT = {
    en: {
      goal: 'Goal check-in', memory: 'You once wrote', done: 'Done', moved: 'Moved forward', notYet: 'Not yet',
      save: 'Save answer', later: 'Not now', never: 'Don’t bring this up', answer: 'A line is enough',
      overdue: n => `${n} day${n === 1 ? '' : 's'} past the date. Still something you want?`,
      today: 'Due today. Did you get to it?', soon: n => `Due in ${n} day${n === 1 ? '' : 's'}. How is it going?`,
      open: 'How is this one going?',
      plan: 'Did that happen?', worry: 'How does that look to you now?', start: 'How has it gone since?', idea: 'Do you still see it that way?'
    },
    fr: {
      goal: 'Point sur un objectif', memory: 'Tu avais écrit', done: 'Fait', moved: 'Ça avance', notYet: 'Pas encore',
      save: 'Enregistrer', later: 'Pas maintenant', never: 'Ne plus en parler', answer: 'Une ligne suffit',
      overdue: n => `Date dépassée de ${n} jour${n === 1 ? '' : 's'}. C’est toujours important pour toi ?`,
      today: 'Prévu pour aujourd’hui. C’est fait ?', soon: n => `Prévu dans ${n} jour${n === 1 ? '' : 's'}. Où en es-tu ?`,
      open: 'Où en es-tu ?',
      plan: 'Est-ce que ça s’est fait ?', worry: 'Comment tu vois ça maintenant ?', start: 'Comment ça s’est passé depuis ?', idea: 'Tu le vois toujours comme ça ?'
    }
  };
  const words = () => TEXT[S.uiLang === 'fr' ? 'fr' : 'en'];
  const dayNo = d => Math.round(new Date(String(d) + 'T12:00:00').getTime() / 864e5);
  const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
  const daysFrom = (a, b) => dayNo(b) - dayNo(a);

  // ---- Goals ----
  function checkEvery(left) {
    if (left == null) return 14;
    if (left < -14) return 21;
    if (left < 0) return 7;
    return left <= 1 ? 1 : left <= 7 ? 3 : left <= 30 ? 7 : 21;
  }
  function goalCheck() {
    const day = logicalDay();
    let best = null;
    ((S.plan && S.plan.goals) || []).forEach(g => {
      if (!g || !g.title || (+g.prog || 0) >= 100) return;
      // A goal starts its clock the first time it is seen.
      if (!isDay(g.checkedAt)) g.checkedAt = day;
      const left = isDay(g.date) ? daysFrom(day, g.date) : null;
      const late = daysFrom(g.checkedAt, day) - checkEvery(left);
      if (late < 0) return;
      const soon = left != null && left <= 1 && left >= -1;
      const rank = (soon ? 1000 : 0) + late;
      if (!best || rank > best.rank) best = { goal: g, left, soon, rank };
    });
    return best;
  }
  function goalQuestion(left) {
    const t = words();
    return left == null ? t.open : left < 0 ? t.overdue(-left) : left === 0 ? t.today : t.soon(left);
  }

  // ---- Old journal entries ----
  // Things nobody should be surprised with. Crisis wording is checked separately.
  const TENDER = /\b(?:died|death|dead|dying|funeral|passed away|grief|grieving|miscarriage|cancer|abus[\wà-ÿ]*|assault[\wà-ÿ]*|rape[\wà-ÿ]*|violen[\wà-ÿ]*|overdose|relapse[\wà-ÿ]*|panic attack|divorce[\wà-ÿ]*|broke up|breakup|cheated|hate myself|worthless|hopeless|d[ée]c[ée]d[\wà-ÿ]*|mort|morte|deuil|fun[ée]railles|fausse couche|viol|agress[\wà-ÿ]*|rechute|rupture|s[ée]par[ée]s?|je me d[ée]teste)(?![\wà-ÿ])/i;
  const CUES = [
    ['plan', 3, /\b(?:i want to|i'd like to|i hope|i will|i'll|i'm going to|i plan to|i decided|i need to|i should|my goal|je veux|j'aimerais|j'esp[èe]re|je vais|j'ai d[ée]cid[ée]|je dois|il faut que je)(?![\wà-ÿ])/i],
    ['worry', 2.5, /\b(?:worried|nervous|scared|afraid|not sure|unsure|confus[\wà-ÿ]*|struggl[\wà-ÿ]*|can't figure|inqui[èe]t[\wà-ÿ]*|stress[ée][\wà-ÿ]*|peur|pas s[ûu]re?)(?![\wà-ÿ])/i],
    ['start', 2, /\b(?:first (?:day|time|week)|started|starting|began|met|applied|signed up|premi[èe]re? (?:jour|fois|semaine)|commenc[ée][\wà-ÿ]*|rencontr[ée][\wà-ÿ]*|postul[ée][\wà-ÿ]*)(?![\wà-ÿ])/i],
    ['idea', 1.5, /\b(?:i realized|i learned|i noticed|i think|i believe|it felt|proud|j'ai compris|j'ai appris|je pense|je crois|fi[èe]re?)(?![\wà-ÿ])/i]
  ];
  const inCrisis = txt => typeof journalCrisis === 'function' && journalCrisis(txt);
  function ownWords(j) {
    const tag = String(j.tag || '');
    // Copied book passages and scanned pages are not the user's own thoughts.
    if (/^(?:Reading ·|Paper Upload)/.test(tag)) return '';
    const txt = String(j.txt || '');
    if (tag !== 'Live chat') return txt;
    return txt.split('\n').filter(l => /^Me: /.test(l)).map(l => l.slice(4)).join('\n');
  }
  function bestLine(j) {
    const txt = ownWords(j).replace(/’/g, "'");
    if (!txt || TENDER.test(txt) || inCrisis(txt)) return null;
    let best = null;
    txt.split(/(?<=[.!?])\s+|\n+/).forEach(raw => {
      const line = raw.replace(/\s+/g, ' ').trim();
      const n = line.split(' ').length;
      if (n < 5 || line.length > QUOTE_MAX || /\?$/.test(line)) return;
      const cue = CUES.find(c => c[2].test(line));
      if (cue && (!best || cue[1] > best.score)) best = { line, kind: cue[0], score: cue[1] };
    });
    return best;
  }
  // The same day always gives the same answer, and gaps between questions vary from 3 to 7 days.
  const mix = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  let memo = { key: '', value: null };
  function memory() {
    const day = logicalDay();
    const list = (S.mind && S.mind.journal) || [];
    const st = S.clarify || {};
    const key = [day, list.length, st.memoryAt || '', st.memoryN || 0, S.uiLang || ''].join('|');
    if (memo.key === key) return memo.value;
    memo = { key, value: null };
    if (isDay(st.memoryAt) && daysFrom(st.memoryAt, day) < 3 + Math.floor(mix(dayNo(st.memoryAt)) * 5)) return null;
    // After a hard day or two, leave the past alone.
    if (list.slice(-3).some(j => j && isDay(j.d) && daysFrom(j.d, day) <= 3 && (inCrisis(j.txt) || TENDER.test(String(j.txt || ''))))) return null;
    const goals = ((S.plan && S.plan.goals) || []).map(g => String((g && g.title) || '')).join(' ').toLowerCase();
    let best = null;
    list.forEach((j, i) => {
      if (!j || !j.id || !isDay(j.d) || j.recall === 'never' || j.recall === 'answered' || j.re) return;
      if (isDay(j.recall) && daysFrom(j.recall, day) < 0) return;
      const age = daysFrom(j.d, day);
      if (age < OLD_DAYS) return;
      const hit = bestLine(j);
      if (!hit) return;
      const toks = hit.line.toLowerCase().match(/[a-zà-ÿ]{5,}/g) || [];
      const related = toks.some(w => goals.includes(w)) ? 1.5 : 0;
      let topic = 0;
      try { topic = window.SFTopics && SFTopics.score ? +SFTopics.score(hit.line).score || 0 : 0; } catch (_) {}
      const score = hit.score + related + topic * 1.5 + mix(dayNo(day) + i * 7) * 2;
      if (!best || score > best.score) best = { entry: j, line: hit.line, kind: hit.kind, age, score };
    });
    memo.value = best;
    return best;
  }

  // ---- Pop-up ----
  function due() {
    const g = goalCheck();
    return { any: !!g || !!memory() || !!(window.SFShift && SFShift.ask()), now: !!(g && g.soon) };
  }
  function when(d) {
    return new Date(d + 'T12:00:00').toLocaleDateString(S.uiLang === 'fr' ? 'fr-CA' : 'en-CA', { month: 'long', day: 'numeric', year: 'numeric' });
  }
  function html({ quiet = false } = {}) {
    const t = words(), g = goalCheck(), m = quiet ? null : memory();
    const goal = !g ? '' : `<div class="clarify-echo"><div class="m"><b>${esc(t.goal)}</b></div>
      <div style="margin:6px 0"><b>${esc(g.goal.title)}</b></div><div class="m">${esc(goalQuestion(g.left))}</div>
      <div class="sf-actions-tight" style="margin-top:8px">${[['done', t.done], ['moved', t.moved], ['notyet', t.notYet]].map(([v, label], i) => `<button class="b sm${i ? '' : ' pri'}" data-a="goalcheck" data-v="${v}" data-id="${esc(g.goal.id)}">${esc(label)}</button>`).join('')}</div></div>`;
    const mem = !m ? '' : `<div class="clarify-echo"><div class="m"><b>${esc(t.memory)}</b> · ${esc(when(m.entry.d))}</div>
      <div class="echo-calligraphy" style="margin:6px 0">“${esc(m.line)}”</div><label class="m"><b>${esc(t[m.kind])}</b>
      <textarea id="memAns" rows="2" placeholder="${esc(t.answer)}"></textarea></label>
      <div class="sf-actions-tight" style="margin-top:8px">${[['save', t.save], ['later', t.later], ['never', t.never]].map(([v, label], i) => `<button class="b sm${i ? '' : ' pri'}" data-a="memask" data-v="${v}" data-id="${esc(m.entry.id)}">${esc(label)}</button>`).join('')}</div></div>`;
    return goal + (window.SFShift ? SFShift.askHTML() : '') + mem;
  }

  function answerGoal(id, v) {
    const g = ((S.plan && S.plan.goals) || []).find(x => x && String(x.id) === String(id));
    if (!g) return false;
    g.checkedAt = logicalDay();
    if (v === 'done') g.prog = 100;
    // Leaves the last step for Done.
    if (v === 'moved') g.prog = Math.max(+g.prog || 0, Math.min(95, (+g.prog || 0) + 10));
    save();
    if (v !== 'notyet' && window.SFBus) SFBus.emit('goal:updated', { id: g.id });
    return true;
  }
  function answerMemory(id, v, text) {
    const j = ((S.mind && S.mind.journal) || []).find(x => x && String(x.id) === String(id));
    if (!j) return false;
    const day = logicalDay(), answer = String(text || '').trim();
    if (v === 'save' && !answer) return false;
    S.clarify = S.clarify || {};
    S.clarify.memoryAt = day;
    S.clarify.memoryN = (S.clarify.memoryN || 0) + 1;
    // A date means "not before then".
    j.recall = v === 'save' ? 'answered' : v === 'never' ? 'never' : addDays(day, 30);
    if (v === 'save') {
      const en = { id: rid(), d: day, tag: 'Looking back · ' + j.d, txt: answer, re: j.id };
      S.mind.journal.push(en);
      if (typeof placeJournalOnCalendar === 'function') placeJournalOnCalendar(en);
      if (window.SFBrain && SFBrain.observeWriting) SFBrain.observeWriting(answer, 'Journal');
      if (window.SFBus) SFBus.emit('journal:saved', { d: day, tag: 'Looking back' });
    }
    save();
    return true;
  }

  if (window.SFBus && SFBus.on) {
    // Moving a goal anywhere in the app counts as a check-in.
    SFBus.on('goal:updated', p => {
      const g = p && p.id && ((S.plan && S.plan.goals) || []).find(x => x && x.id === p.id);
      if (g) g.checkedAt = logicalDay();
    });
  }
  if (typeof ACTIONS !== 'undefined') {
    const reopen = () => { ACTIONS.clarifyclose(); render(); };
    ACTIONS.goalcheck = t => { if (answerGoal(t.dataset.id, t.dataset.v)) { toast(t.dataset.v === 'done' ? 'Goal done' : 'Noted'); reopen(); } };
    ACTIONS.memask = t => {
      if (answerMemory(t.dataset.id, t.dataset.v, val('memAns'))) { if (t.dataset.v === 'save') toast('Saved to your journal'); reopen(); }
      else if (t.dataset.v === 'save') toast('Write a line first');
    };
  }
  const isTender = txt => TENDER.test(String(txt || '')) || inCrisis(String(txt || ''));
  return { ownWords, isTender, goalCheck, memory, due, html, answerGoal, answerMemory };
})();
