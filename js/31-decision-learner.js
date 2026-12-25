// ==================== DECISION LEARNER ====================
// Lets the decision matrix learn from every interaction in the app.
//   1. Which activity comes next: a small choice model over ten activities.
//   2. How an activity is likely to go: success rates by time of day.
// Each prediction is scored before the model trains on the answer, so accuracy() is
// honest, and the model only moves suggestions as far as it beats a plain habit count.
// Stores counts and weights only, never text the user wrote.
window.SFLearner = (() => {
  const KINDS = ['review', 'notes', 'problems', 'test', 'read', 'literature', 'journal', 'mind', 'plan', 'jobs'];
  const LABELS = { review: 'flashcards', notes: 'notes', problems: 'problems', test: 'tests', read: 'reading', literature: 'papers', journal: 'journaling', mind: 'words and focus', plan: 'planning', jobs: 'jobs' };
  const NET_SECTIONS = ['study', 'notes', 'problems', 'test', 'read', 'journal', 'mind', 'plan'];
  const SECTION_KIND = { study: 'review', notes: 'notes', problems: 'problems', test: 'test', read: 'read', journal: 'journal', mind: 'mind', plan: 'plan' };
  const EVENT_KIND = {
    'card:reviewed': 'review', 'card:diagnostic': 'review', 'card:edited': 'review', 'lab:added': 'review', 'lab:completed': 'review',
    'cards:changed': 'notes', 'notes:imported': 'notes', 'ink:stroke': 'notes',
    'problem:solved': 'problems', 'problem:question': 'problems',
    'test:completed': 'test', 'test:item-hit': 'test', 'test:item-missed': 'test',
    'book:updated': 'read', 'reader:dwell': 'read', 'link:reader': 'read', 'research:done': 'literature', 'mechanism:opened': 'read',
    'journal:saved': 'journal', 'echo:kept': 'journal', 'reminder:pinned': 'journal',
    'focus:completed': 'mind', 'eye:completed': 'mind', 'coach:graded': 'mind', 'words:changed': 'mind',
    'goal:updated': 'plan', 'event:added': 'plan', 'grade:updated': 'plan', 'screentime:logged': 'plan', 'finance:updated': 'plan'
  };
  // Rating an answer shows what is being worked on. A poor answer is not the user's miss.
  const ANSWER_KIND = { explain: 'review', mnemonic: 'review', cards: 'review', debrief: 'review', tutor: 'problems', chat: 'journal', recap: 'journal', finance: 'plan' };
  const HOUR = 3600e3, DAY = 24 * HOUR;
  const HALF_LIFE = 21 * DAY;   // older behaviour counts for less
  const NEW_SITTING = 30 * 60e3; // after this long, returning to the same activity is a fresh choice
  const CTX = 7, SHARED = 6;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
  let pending = { kind: '', weight: 0 };
  let netProbs = null, netAt = 0;

  function fresh() {
    return {
      v: 1, total: 0, choices: 0, cur: '', at: 0, decayedAt: 0, seeded: false,
      act: {}, freq: {}, next: {}, bias: {}, w: [0.2, 1, 0, 0, 0.3, 0.6],
      eval: { n: 0, hit: 0, hit3: 0, habit: 0, loss: 0, habitLoss: 0, seen: 0 }
    };
  }
  function model() {
    if (typeof S === 'undefined' || !S) return fresh();
    S.brain = S.brain && typeof S.brain === 'object' ? S.brain : {};
    const m = S.brain.choiceModel;
    if (!m || m.v !== 1 || !Array.isArray(m.w) || m.w.length !== SHARED || !m.eval) S.brain.choiceModel = fresh();
    return S.brain.choiceModel;
  }
  const actOf = (m, k) => (m.act[k] = m.act[k] || { n: 0, last: 0, ok: [0, 0, 0, 0], bad: [0, 0, 0, 0] });
  const biasOf = (m, k) => (m.bias[k] = Array.isArray(m.bias[k]) ? m.bias[k] : new Array(CTX).fill(0));
  const sum = a => a.reduce((x, y) => x + y, 0);
  const bucket = now => Math.floor(new Date(now).getHours() / 6);
  const paused = () => (typeof window !== 'undefined' && window._sfSimActive) || (typeof S !== 'undefined' && S && S.sec && (S.sec.lockdown || S.sec.fullFreeze));

  function decay(m, now) {
    if (!m.decayedAt) { m.decayedAt = now; return; }
    if (now - m.decayedAt < DAY) return;
    const f = Math.pow(0.5, (now - m.decayedAt) / HALF_LIFE);
    m.decayedAt = now;
    Object.values(m.act).forEach(a => { a.n *= f; a.ok = a.ok.map(x => x * f); a.bad = a.bad.map(x => x * f); });
    Object.keys(m.freq).forEach(k => { m.freq[k] *= f; });
    Object.values(m.next).forEach(row => Object.keys(row).forEach(k => { row[k] *= f; }));
  }

  // ---- Next activity ----
  function context(m, now) {
    const d = new Date(now), a = (d.getHours() + d.getMinutes() / 60) / 24 * 2 * Math.PI;
    const weekend = d.getDay() === 0 || d.getDay() === 6;
    return [0.5, Math.sin(a), Math.cos(a), Math.sin(2 * a), Math.cos(2 * a), weekend ? 1 : 0, now - m.at > 4 * HOUR ? 1 : 0];
  }
  function options(m, now) {
    return now - m.at > NEW_SITTING ? KINDS : KINDS.filter(k => k !== m.cur);
  }
  function habitProbs(m, opts) {
    const total = opts.reduce((a, k) => a + (m.freq[k] || 0) + 0.5, 0);
    return opts.map(k => ((m.freq[k] || 0) + 0.5) / total);
  }
  function successRate(m, k, b) {
    const a = m.act[k];
    if (!a) return { p: 0.7, n: 0 };
    const ok = sum(a.ok), n = ok + sum(a.bad);
    const overall = (ok + 2.1) / (n + 3);
    if (b == null) return { p: overall, n };
    return { p: (a.ok[b] + 4 * overall) / (a.ok[b] + a.bad[b] + 4), n };
  }
  function features(m, opts, now) {
    const habit = habitProbs(m, opts);
    const row = m.next[m.cur] || {};
    const rowSum = opts.reduce((a, k) => a + (row[k] || 0), 0);
    return opts.map((k, i) => {
      const a = m.act[k];
      const s = successRate(m, k);
      const net = netProbs && netProbs[k] ? Math.log(netProbs[k] * KINDS.length) * netProbs.weight : 0;
      return [
        a && a.last ? Math.exp(-(now - a.last) / DAY) : 0,
        Math.log(habit[i]),
        s.n >= 3 ? s.p - 0.7 : 0,
        a && a.last ? Math.min(1, (now - a.last) / (7 * DAY)) : 0,
        clamp(net, -2, 2),
        Math.log(((row[k] || 0) + 3 * habit[i]) / (rowSum + 3) / habit[i])
      ];
    });
  }
  function distribution(m, now) {
    const opts = options(m, now), x = context(m, now), f = features(m, opts, now);
    const z = opts.map((k, i) => {
      const b = m.bias[k] || [];
      return f[i].reduce((a, v, j) => a + v * m.w[j], 0) + x.reduce((a, v, j) => a + v * (b[j] || 0), 0);
    });
    const top = Math.max(...z), e = z.map(v => Math.exp(v - top)), t = sum(e);
    return { opts, x, f, p: e.map(v => v / t) };
  }
  function scoreGuess(m, dist, idx) {
    const habit = habitProbs(m, dist.opts), ev = m.eval, keep = 0.99;
    const rank = p => p.filter(v => v > p[idx]).length;
    const add = { n: 1, hit: rank(dist.p) === 0 ? 1 : 0, hit3: rank(dist.p) < 3 ? 1 : 0, habit: rank(habit) === 0 ? 1 : 0, loss: -Math.log(Math.max(1e-6, dist.p[idx])), habitLoss: -Math.log(habit[idx]) };
    Object.keys(add).forEach(k => { ev[k] = ev[k] * keep + add[k]; });
    ev.seen += 1;
  }
  function trainChoice(m, dist, idx) {
    const lr = Math.max(0.03, 0.15 / (1 + m.choices / 150));
    const dw = new Array(SHARED).fill(0);
    dist.opts.forEach((k, i) => {
      const err = (i === idx ? 1 : 0) - dist.p[i];
      dist.f[i].forEach((v, j) => { dw[j] += err * v; });
      const b = biasOf(m, k);
      dist.x.forEach((v, j) => { b[j] = clamp(b[j] * 0.999 + lr * err * v, -4, 4); });
    });
    m.w = m.w.map((w, j) => clamp(w + lr * 0.4 * dw[j], -3, 3));
  }
  function choose(m, kind, now) {
    const dist = distribution(m, now), idx = dist.opts.indexOf(kind);
    if (idx >= 0) {
      scoreGuess(m, dist, idx);
      trainChoice(m, dist, idx);
      if (m.cur) { const row = (m.next[m.cur] = m.next[m.cur] || {}); row[kind] = (row[kind] || 0) + 1; }
      m.freq[kind] = (m.freq[kind] || 0) + 1;
      m.choices += 1;
    }
    m.cur = kind;
  }

  // ---- Learning from interactions ----
  // weight: 1 for something done, less for a click or a visit. ok: true, false, or null when it can't be judged.
  function learn(kind, weight, ok, now = Date.now()) {
    if (!KINDS.includes(kind) || paused()) return;
    const m = model();
    decay(m, now);
    m.total += 1;
    const freshSitting = now - m.at > NEW_SITTING;
    if (kind !== m.cur || freshSitting) {
      pending = pending.kind === kind ? { kind, weight: pending.weight + weight } : { kind, weight };
      // A stray click is not a change of activity.
      if (pending.weight < 0.9) return;
      choose(m, kind, now);
      refreshNet();
    }
    pending = { kind: '', weight: 0 };
    m.at = now;
    const a = actOf(m, kind);
    a.n += weight;
    a.last = now;
    if (ok != null) a[ok ? 'ok' : 'bad'][bucket(now)] += 1;
  }

  // The network's view is stored after each choice, so it is never asked about an
  // action it has already seen.
  function refreshNet() {
    if (typeof window === 'undefined' || !window.SFNeuralNet || !SFNeuralNet.predict) return;
    try {
      const p = SFNeuralNet.predict();
      if (!p || !Array.isArray(p.nnProbs)) return;
      const out = { weight: clamp(+p.affinityWeight, 0, 1) };
      NET_SECTIONS.forEach((s, i) => { out[SECTION_KIND[s]] = Math.max(1e-3, +p.nnProbs[i] || 0); });
      netProbs = out;
      netAt = Date.now();
    } catch (_) {}
  }

  function outcomeOf(ev, p) {
    if (ev === 'card:reviewed') return (+p.q || 0) >= 2;
    if (ev === 'words:changed') return p.q == null ? null : +p.q >= 2;
    if (ev === 'problem:solved') return p.ok !== false;
    if (ev === 'test:item-hit') return true;
    if (ev === 'test:item-missed') return false;
    if (ev === 'eye:completed' || ev === 'coach:graded') return p.acc == null || p.acc === '' ? null : +p.acc >= 70;
    if (ev === 'lab:completed') return +p.total > 0 ? (+p.matched || 0) / +p.total >= 0.7 : null;
    return null;
  }
  function routeKind(g, s) {
    if (g === 'study') return s === 'problems' ? 'problems' : s === 'qm' ? 'test' : s === 'notes' || s === 'library' ? 'notes' : 'review';
    if (g === 'journal') return s === 'daily' ? 'literature' : 'journal';
    if (g === 'read' || g === 'mind') return g;
    if (g === 'finance' || g === 'tracking') return 'plan';
    // Home is where every visit starts, so being there says nothing yet.
    if (g === 'plan') return !s || s === 'cal' ? '' : 'plan';
    return '';
  }
  function clickKind(el) {
    const a = String((el.dataset && el.dataset.a) || '');
    if (/^(?:job|brief)/.test(a)) return 'jobs';
    if (/^lit|^bradd$/.test(a)) return 'literature';
    if (/^(?:nav|notify)/.test(a) || typeof sec === 'undefined') return '';
    return routeKind(sec, typeof sub === 'undefined' ? '' : sub);
  }

  // Past study days give a starting point, so a new model is not blank.
  function seed(now = Date.now()) {
    const m = model();
    if (m.seeded || paused()) return;
    const days = {};
    const add = (kind, day, ok) => {
      const t = typeof day === 'number' ? day : new Date(String(day).slice(0, 10) + 'T12:00:00').getTime();
      const age = now - t;
      if (!Number.isFinite(t) || age > 60 * DAY || age < -DAY) return;
      const f = Math.pow(0.5, Math.max(0, age) / HALF_LIFE), a = actOf(m, kind);
      a.n += f;
      a.last = Math.max(a.last, Math.min(t, now));
      if (ok != null) { const side = a[ok ? 'ok' : 'bad']; for (let i = 0; i < 4; i++) side[i] += f / 4; }
      days[kind + '|' + new Date(t).toDateString()] = [kind, f];
    };
    (S.cards || []).forEach(c => (c && (c.timeHist && c.timeHist.length ? c.timeHist : c.confHist) || []).forEach(h => h && add('review', h.d, +h.q >= 2)));
    ((S.problems && S.problems.hist) || []).forEach(h => h && add('problems', h.ts || h.d, h.ok !== false));
    ((S.mind && S.mind.journal) || []).forEach(j => j && add('journal', j.d, null));
    (S.books || []).forEach(b => ((b && b.log) || []).forEach(l => l && add('read', l.d, null)));
    Object.keys((S.mind && S.mind.focus) || {}).forEach(d => { if (+S.mind.focus[d] > 0) add('mind', d, null); });
    Object.values(days).forEach(([kind, f]) => { m.freq[kind] = (m.freq[kind] || 0) + f; });
    m.seeded = true;
    m.decayedAt = now;
  }

  // ---- What the matrix asks ----
  function itemKind(it) {
    const id = String((it && it.id) || '');
    if (/^auto-job/.test(id)) return 'jobs';
    if (id === 'auto-daily') return 'literature';
    return SECTION_KIND[it && it.section] || 'review';
  }
  // 0 to 1: how much its measured record has earned.
  function trust(m = model()) {
    const ev = m.eval;
    if (ev.n < 5) return 0;
    const gain = (ev.habitLoss - ev.loss) / ev.n;
    return Math.min(1, ev.seen / 40) * clamp(0.1 + gain * 2.5, 0.05, 1);
  }
  // Call once per matrix build, then pass each item through .points(item).
  function reader(now = Date.now()) {
    const m = model(), t = trust(m);
    if (now - netAt > 10 * 60e3) refreshNet();
    const dist = distribution(m, now), b = bucket(now);
    const judged = KINDS.map(k => successRate(m, k)).filter(s => s.n >= 5);
    const usual = judged.length ? sum(judged.map(s => s.p)) / judged.length : 0.7;
    const look = kind => {
      const i = dist.opts.indexOf(kind), chance = i < 0 ? 0 : dist.p[i];
      const s = successRate(m, kind, b), proof = Math.min(1, s.n / 20);
      const likely = i < 0 ? 0 : 10 * t * Math.tanh(Math.log(Math.max(1e-3, chance) * dist.opts.length) / 1.5);
      // Going well at this hour and needing work both raise a suggestion. The middle does not.
      const well = proof * clamp((s.p - usual) * 20, 0, 5);
      const needs = proof * clamp((0.6 - s.p) * 20, 0, 5);
      const parts = [
        [likely, `Going by your habits, ${LABELS[kind]} would come next`],
        [well, `You tend to do well with ${LABELS[kind]} at this hour`],
        [needs, `You have had a harder time with ${LABELS[kind]} lately`]
      ].sort((a, c) => c[0] - a[0]);
      return { kind, chance, success: s.n >= 5 ? s.p : null, points: likely + well + needs, why: parts[0][0] >= 1.5 ? parts[0][1] : '' };
    };
    const cache = {};
    return { trust: t, forItem: it => { const k = itemKind(it); return (cache[k] = cache[k] || look(k)); } };
  }
  function accuracy() {
    const m = model(), ev = m.eval, pct = v => ev.n ? Math.round(v / ev.n * 100) : 0;
    const dist = distribution(m, Date.now());
    const next = dist.opts.map((k, i) => ({ kind: k, label: LABELS[k], chance: dist.p[i] })).sort((a, b) => b.chance - a.chance).slice(0, 3);
    return { interactions: m.total, scored: ev.seen, right: pct(ev.hit), rightTop3: pct(ev.hit3), habit: pct(ev.habit), trust: Math.round(trust(m) * 100), next };
  }
  function merge(a, b) {
    if (!a || !b) return a || b;
    return (+b.total || 0) > (+a.total || 0) ? b : a;
  }

  if (typeof window !== 'undefined' && window.SFBus && SFBus.on) {
    SFBus.on('*', ({ event, payload }) => {
      const p = payload && typeof payload === 'object' ? payload : {};
      if (event === 'route:changed') { learn(routeKind(p.sec, p.sub), 0.3, null); return; }
      if (event === 'answer:rated') { learn(ANSWER_KIND[p.surface], 0.3, null); return; }
      if (EVENT_KIND[event]) learn(EVENT_KIND[event], 1, outcomeOf(event, p));
    });
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', e => {
      const el = e.isTrusted && e.target && e.target.closest && e.target.closest('[data-a],[data-h]');
      if (el) learn(clickKind(el), 0.2, null);
    }, true);
  }
  // Saved history finishes loading a little after start-up.
  setTimeout(() => { try { seed(); } catch (_) {} }, 4000);

  return { learn, seed, reader, accuracy, trust, merge, itemKind };
})();
