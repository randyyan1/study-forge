// ==================== ANSWER FEEDBACK ====================
// Asks now and then whether an answer was good, and sometimes shows the same answer in two
// formats to pick from. Each rating teaches three levels at once: every answer in the app,
// that kind of answer, and that subject. So one rating also moves answers nobody rated.
// Everything learned is worked out from the list of ratings, so undoing one or joining two
// devices is exact. The list holds formats, sizes and subject words, never the answer itself.
window.SFFeedback = (() => {
  const FORMATS = ['short', 'steps', 'example', 'compare', 'picture', 'links'];
  const NAME = {
    short: ['Short', 'Court'], steps: ['In steps', 'Par étapes'], example: ['With an example', 'Avec un exemple'],
    compare: ['Side by side', 'Côte à côte'], picture: ['As a picture', 'En image'], links: ['Tied to your notes', 'Lié à tes notes']
  };
  const LEAN = {
    short: ['short answers', 'des réponses courtes'], steps: ['answers in steps', 'des réponses par étapes'],
    example: ['answers with an example', 'des réponses avec un exemple'], compare: ['side by side answers', 'des réponses côte à côte'],
    picture: ['answers you can picture', 'des réponses en image'], links: ['answers tied to your notes', 'des réponses liées à tes notes']
  };
  const DIRECTIVE = {
    short: 'Answer in one or two plain sentences, under 35 words.',
    steps: 'Answer as 3 to 5 short numbered steps, one per line.',
    example: 'Give the answer in one sentence, then one concrete example.',
    compare: 'Explain it by contrasting it with the thing it is most easily confused with.',
    picture: 'Explain it with one vivid image or everyday analogy. Never use initials or acronyms.',
    links: 'Connect it to one closely related idea, from their notes when a line is given.'
  };
  // Formats an answer can take in each place, what comes first before anything is learned,
  // and the part of the app the rating belongs to.
  const SURFACES = {
    explain: { formats: FORMATS, prior: { links: 0.3, compare: 0.2, steps: 0.1 }, section: 'study' },
    mnemonic: { formats: ['picture', 'short', 'compare'], prior: { picture: 0.6 }, section: 'study' },
    tutor: { formats: ['short', 'steps', 'example', 'compare'], prior: { steps: 0.1 }, section: 'problems' },
    debrief: { formats: ['short', 'steps', 'example'], prior: { short: 0.1 }, section: 'study' },
    recap: { formats: ['short', 'steps'], prior: { short: 0.1 }, section: 'journal' },
    finance: { formats: ['short', 'steps'], prior: {}, section: 'plan' },
    cards: { formats: [], prior: {}, section: 'study' },
    chat: { formats: [], prior: {}, section: 'journal' }
  };
  const EXTRA = ['len', 'plain', 'asks'];
  const DIM = FORMATS.length + EXTRA.length;
  const KEEP = 240;
  const DAILY_ASKS = 6;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : 0));
  const r2 = v => Math.round(v * 100) / 100;
  const L = (en, f) => (typeof S !== 'undefined' && S && S.uiLang === 'fr' ? f : en);
  const words = t => (String(t || '').match(/[A-Za-zÀ-ÿ0-9%'’-]+/g) || []);
  const paused = () => window._sfSimActive || !S || (S.sec && (S.sec.lockdown || S.sec.fullFreeze));
  const slots = new Map();

  function store() {
    S.brain = S.brain && typeof S.brain === 'object' ? S.brain : {};
    let s = S.brain.answerFeedback;
    if (!s || typeof s !== 'object' || !Array.isArray(s.log)) s = S.brain.answerFeedback = { v: 1, log: [], pace: {} };
    if (!s.pace || typeof s.pace !== 'object') s.pace = {};
    return s;
  }

  // ---- What an answer looks like ----
  function formatOf(text) {
    const t = String(text || '');
    if ((t.match(/^\s*(?:\d+[.)]|[-•*])\s+\S/gm) || []).length >= 2) return 'steps';
    if (/\b(?:for example|for instance|e\.g\.|par exemple)/i.test(t)) return 'example';
    if (/\b(?:whereas|unlike|in contrast|compared (?:with|to)|tandis que|contrairement)\b/i.test(t)) return 'compare';
    if (/\b(?:picture|imagine|visualise|visualize)\b/i.test(t)) return 'picture';
    return words(t).length <= 35 ? 'short' : '';
  }
  function sizes(text) {
    const w = words(text), avg = w.length ? w.reduce((a, x) => a + x.length, 0) / w.length : 5;
    return [r2(Math.tanh(Math.log((w.length + 1) / 40))), r2(clamp((5.2 - avg) / 1.5, -1, 1)), /\?\s*$/.test(String(text || '').trim()) ? 1 : 0];
  }
  const TYPICAL = { short: [-0.6, 0, 0], steps: [0.2, 0, 0], example: [0.2, 0, 0], compare: [0.1, 0, 0], picture: [0, 0, 0], links: [0.2, 0, 0] };
  const vec = (fmt, x) => FORMATS.map(f => (f === fmt ? 1 : 0)).concat(x || TYPICAL[fmt] || [0, 0, 0]);

  const PLAIN_TOPIC = /^(?:general|unit|year|week|chapter|lecture|module|course|deck|part|section|intro|introduction|notes?|cards?|generated|matrix|problems?|practice|study|labs?|all|and|the|for|with|from|into|imported|sample)$/;
  function topicWords(...parts) {
    const out = [];
    parts.forEach(p => (String(p || '').toLowerCase().match(/[a-zà-ÿ]{4,}/g) || []).forEach(w => {
      const one = w.length > 4 && /[^sui]s$/.test(w) ? w.slice(0, -1) : w;
      if (!PLAIN_TOPIC.test(w) && !PLAIN_TOPIC.test(one) && !out.includes(one)) out.push(one);
    }));
    return out.slice(0, 4);
  }

  // ---- Learning ----
  const LEVEL = { all: 0.22, kind: 0.35, topic: 0.3 };
  const blank = () => ({ w: new Array(DIM).fill(0), g: new Array(DIM).fill(0), b: 0 });
  function levels(m, surface, topics, make) {
    const get = k => m.at[k] || (make ? (m.at[k] = blank()) : null);
    const list = [[get('all'), LEVEL.all, 1], [get('kind:' + surface), LEVEL.kind, 1]];
    const t = Array.isArray(topics) ? topics : [];
    t.forEach(name => list.push([get('topic:' + name), LEVEL.topic, 1 / t.length]));
    return list.filter(x => x[0]);
  }
  const dot = (w, x) => w.reduce((a, v, i) => a + v * x[i], 0);
  const value = (m, surface, topics, x) => levels(m, surface, topics).reduce((a, [l, , share]) => a + share * dot(l.w, x), 0);
  const sig = z => 1 / (1 + Math.exp(-z));

  // Cards and chat replies are not made in a chosen format, so only their size and wording
  // count, measured against what is usual there. Otherwise liking cards would mean liking short.
  function usual(m, surface) { return m.usual[surface] || { n: 1, x: surface === 'cards' ? [-0.55, 0, 0] : surface === 'chat' ? [-0.35, 0, 0.5] : [0, 0, 0] }; }
  function seen(m, surface, x) {
    const u = usual(m, surface), n = u.n + 1;
    m.usual[surface] = { n, x: u.x.map((v, i) => v + ((x && x[i] || 0) - v) / n) };
  }
  function input(m, surface, fmt, x) {
    const u = usual(m, surface).x, v = vec(SURFACES[surface] && SURFACES[surface].formats.length ? fmt : '', x);
    return v.map((n, i) => (i < FORMATS.length ? n : n - u[i - FORMATS.length]));
  }
  function step(m, surface, topics, dx, err, scale) {
    levels(m, surface, topics, true).forEach(([l, rate, share]) => {
      for (let i = 0; i < DIM; i++) {
        const g = err * dx[i];
        if (!g) continue;
        l.g[i] += g * g;
        l.w[i] = clamp(l.w[i] * 0.995 + rate * scale * (share < 1 ? Math.sqrt(share) : 1) * g / Math.sqrt(0.12 + l.g[i]), -4, 4);
      }
    });
  }
  function apply(m, e) {
    if (!e || !SURFACES[e.s]) return;
    const topics = Array.isArray(e.t) ? e.t : [];
    seen(m, e.s, e.x);
    if (e.k === 'r') {
      const x = input(m, e.s, e.f, e.x);
      const bias = levels(m, e.s, topics, true).reduce((a, [l, , share]) => a + share * l.b, 0);
      const err = (e.y ? 1 : 0) - sig(0.6 + bias + value(m, e.s, topics, x));
      step(m, e.s, topics, x, err, 0.8);
      levels(m, e.s, topics, true).forEach(([l, rate, share]) => { l.b = clamp(l.b + rate * share * err, -2, 2); });
      m.rated++;
      if (e.y) m.good++;
    } else if (e.k === 'p') {
      const win = input(m, e.s, e.f, e.x), lose = input(m, e.s, e.g, e.z);
      const lead = value(m, e.s, topics, win) - value(m, e.s, topics, lose);
      // Guess first, then learn, so the hit rate is honest.
      if (m.picks) { m.guess.n++; m.guess.hit += lead > 1e-9 ? 1 : lead < -1e-9 ? 0 : 0.5; }
      step(m, e.s, topics, win.map((v, i) => v - lose[i]), 1 - sig(lead), 1);
      m.picks++;
      seen(m, e.s, e.z);
    } else if (e.k === 'n') {
      // Neither version helped, so the problem was mostly not the format.
      [[e.f, e.x], [e.g, e.z]].forEach(([f, x]) => step(m, e.s, topics, input(m, e.s, f, x), -0.5, 0.25));
    }
    [e.f, e.g].forEach(f => { if (f) { const k = e.s + ':' + f; m.shown[k] = (m.shown[k] || 0) + 1; } });
  }
  function replay(log) {
    const m = { at: {}, usual: {}, shown: {}, rated: 0, good: 0, picks: 0, guess: { n: 0, hit: 0 } };
    log.forEach(e => apply(m, e));
    return m;
  }
  let memo = { key: null, m: null };
  function model() {
    const log = store().log, last = log[log.length - 1], first = log[0];
    const key = log.length + '|' + (first ? first.i : '') + '|' + (last ? last.i : '');
    if (memo.key !== key || memo.log !== log) memo = { key, log, m: replay(log) };
    return memo.m;
  }

  // How well a format or an answer should land here. Zero means no idea yet.
  function score(surface, topics, fmt, x) {
    const m = model(), prior = (SURFACES[surface] && SURFACES[surface].prior) || {};
    return (prior[fmt] || 0) + value(m, surface, topics, input(m, surface, fmt, x));
  }
  function rank(surface, topics, options) {
    const list = Array.isArray(options) ? options.map(f => [f, null]) : Object.entries(options).map(([f, t]) => [f, sizes(t)]);
    return list.map(([f, x]) => ({ f, v: score(surface, topics, f, x) })).sort((a, b) => b.v - a.v);
  }
  // -1 to 1, for places that already have their own ranking and only need a nudge.
  function lean(text, surface, topics) {
    if (typeof S === 'undefined' || !S || !store().log.length) return 0;
    const m = model(), f = SURFACES[surface] && SURFACES[surface].formats.length ? formatOf(text) : '';
    return Math.tanh(value(m, surface, topics || [], input(m, surface, f, sizes(text))));
  }
  // A line for AI prompts. Empty until there is enough to go on.
  function guide(surface, topics) {
    if (typeof S === 'undefined' || !S || paused() || store().log.length < 3) return '';
    const kind = SURFACES[surface] ? surface : '', formats = kind ? SURFACES[kind].formats : ['short', 'steps', 'example', 'compare'];
    if (!formats.length) return '';
    const m = model(), at = f => value(m, kind, topics || [], vec(f, [0, 0, 0]));
    const order = formats.map(f => ({ f, v: at(f) })).sort((a, b) => b.v - a.v), out = [];
    if (order[0].v > 0.25 && order[0].v - (order[1] ? order[1].v : 0) > 0.15) out.push(DIRECTIVE[order[0].f]);
    const low = order[order.length - 1];
    if (low.v < -0.45) out.push({ short: 'One-line answers have not helped this learner.', steps: 'Avoid numbered lists.', example: 'Skip examples unless asked.', compare: 'Avoid explaining by contrast.', picture: 'Avoid analogies.', links: 'Stay on this topic only.' }[low.f]);
    const len = value(m, kind, topics || [], vec('', [1, 0, 0]));
    if (len < -0.35 && !out.includes(DIRECTIVE.short)) out.push('Keep it brief.');
    else if (len > 0.35 && order[0].f !== 'short') out.push('Give enough detail to stand on its own.');
    return out.length ? 'What has worked for this learner: ' + out.join(' ') : '';
  }

  // ---- Offline versions of a card's answer, built only from what the user has saved ----
  const bare = s => String(s || '').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1').replace(/\s+/g, ' ').trim();
  const clip = (t, n) => (t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, '') + '…');
  const sentences = t => String(t || '').replace(/\s+/g, ' ').split(/(?<=[.!?;])\s+(?=\S)/).map(x => x.trim()).filter(x => x.length > 3);
  const STOP = new Set('what when where which that this with from into have does been were they them their there these those then than your about after before because between while would could should most more less very also only over under each other such some many much'.split(' '));
  const terms = t => new Set((bare(t).toLowerCase().match(/[a-zà-ÿ0-9]{4,}/g) || []).filter(w => !STOP.has(w)).map(w => (w.length > 4 && /[^sui]s$/.test(w) ? w.slice(0, -1) : w)));
  const shared = (a, b) => { let n = 0; a.forEach(w => { if (b.has(w)) n++; }); return n; };
  const isAsk = t => /\?\s*$/.test(t);

  function fromNotes(card, want) {
    const mine = terms(card.front + ' ' + card.back), own = bare(card.back).toLowerCase();
    let best = null;
    const look = (text, title) => sentences(text).slice(0, 400).forEach(s => {
      const low = s.toLowerCase();
      if (s.length < 25 || s.length > 260 || isAsk(s) || own.includes(low.replace(/[.;]$/, '')) || (want && !want.test(s))) return;
      const n = shared(mine, terms(s));
      if (n >= 2 && (!best || n > best.n)) best = { n, s, title };
    });
    if (card.whyNote) look(card.whyNote, L('your note on this card', 'ta note sur cette carte'));
    (S.docs || []).slice(-60).forEach(d => d && look(String(d.body || d.text || '').slice(0, 20000), d.title));
    (S.lib || []).slice(-80).forEach(d => d && d.body && look(String(d.body).slice(0, 20000), d.title));
    return best;
  }
  function sibling(card) {
    const mine = terms(card.front + ' ' + card.back), back = bare(card.back).toLowerCase();
    let best = null;
    (S.cards || []).slice(-1500).forEach(c => {
      if (!c || c === card || c.id === card.id || c.io || !c.back || bare(c.back).toLowerCase() === back) return;
      const other = terms(c.front + ' ' + c.back), n = shared(mine, other);
      if (n < 2) return;
      const v = n / (mine.size + other.size - n);
      if (v >= 0.12 && v < 0.8 && (!best || v > best.v)) best = { v, c };
    });
    return best && best.c;
  }
  function cardVersions(card, surface) {
    const front = bare(card.front), back = bare(card.back), out = {};
    if (!front && !back) return out;
    const cloze = /\{\{c\d+::/i.test(String(card.front || ''));
    const fact = cloze ? front : back;
    if (!fact) return out;
    const twin = sibling(card);
    if (surface === 'mnemonic') {
      if (window.SFBrain && SFBrain.buildOfflineCardMnemonic) out.picture = SFBrain.buildOfflineCardMnemonic(card);
      if (!cloze && back) out.short = L(`Say it as one breath, three times: “${clip(front.replace(/\?+$/, ''), 80)}… ${clip(back, 90)}”`, `Dis-le d’un souffle, trois fois : « ${clip(front.replace(/\?+$/, ''), 80)}… ${clip(back, 90)} »`);
      if (twin) out.compare = L(`Hook it to one you already have:\n${clip(bare(twin.front), 110)}\n→ ${clip(bare(twin.back), 110)}\nThis one is different:\n→ ${clip(fact, 140)}`, `Accroche-la à une carte que tu as déjà :\n${clip(bare(twin.front), 110)}\n→ ${clip(bare(twin.back), 110)}\nCelle-ci est différente :\n→ ${clip(fact, 140)}`);
      return out;
    }
    const first = sentences(fact)[0] || fact;
    out.short = clip(cloze || isAsk(front) || !front ? first : `${front}: ${first}`, 220);
    const note = fromNotes(card);
    if (note) out.links = `${clip(fact, 260)}\n\n${L('From', 'Dans')} ${note.title ? '“' + clip(String(note.title), 60) + '”' : L('your notes', 'tes notes')}: ${note.s}`;
    const parts = fact.split(/(?<=[.;])\s+|\s*(?:→|->|⇒)\s*|,\s+(?:then|which then|leading to|so|puis|ce qui)\s+/i).map(x => x.trim().replace(/[;,.]$/, '')).filter(x => x.length > 2);
    if (note && parts.length < 4) parts.push(note.s.replace(/[;,.]$/, ''));
    if (parts.length >= 2) out.steps = parts.slice(0, 5).map((p, i) => `${i + 1}. ${p.charAt(0).toUpperCase() + p.slice(1)}.`).join('\n');
    if (twin) out.compare = L(`This card:\n${clip(front, 140)}\n→ ${clip(fact, 160)}\n\nEasy to mix up with:\n${clip(bare(twin.front), 140)}\n→ ${clip(bare(twin.back), 160)}`, `Cette carte :\n${clip(front, 140)}\n→ ${clip(fact, 160)}\n\nFacile à confondre avec :\n${clip(bare(twin.front), 140)}\n→ ${clip(bare(twin.back), 160)}`);
    const eg = fromNotes(card, /\b(?:for example|for instance|e\.g\.|such as|par exemple|comme)\b/i);
    if (eg && (!note || eg.s !== note.s)) out.example = `${clip(fact, 260)}\n\n${eg.s}`;
    return out;
  }
  const cardTopics = c => topicWords(c && (c.course || c.deck), c && c.unit);
  const FIELD = { explain: 'aiExplain', mnemonic: 'aiMnemonic' };
  const chosen = (card, surface) => !!(card.aiPick && card.aiPick[surface] && card[FIELD[surface]]);

  // The answer to show for a card: the version the user picked, else the one most likely to help.
  function cardAnswer(card, surface) {
    const saved = String(card[FIELD[surface]] || '');
    if (chosen(card, surface)) return { text: saved, fmt: card.aiPick[surface] };
    const made = cardVersions(card, surface), ai = saved && card._aiPreloaded === 2 ? formatOf(saved) : null;
    if (ai != null) made[ai] = saved;
    // An AI answer knows more than the offline ones, so only a clear preference passes it over.
    const best = rank(surface, cardTopics(card), made).map(r => ({ f: r.f, v: r.v + (r.f === ai ? 0.9 : 0) })).sort((a, b) => b.v - a.v)[0];
    if (best) return { text: made[best.f], fmt: best.f };
    return { text: saved || bare(card.back), fmt: formatOf(saved || card.back) };
  }
  function cardTask(card, surface) {
    const sides = `Front: ${bare(card.front).slice(0, 400)}\nBack: ${bare(card.back).slice(0, 600)}`;
    if (surface === 'mnemonic') return `Write a memory aid for this flashcard, tied to its actual meaning. Never use initials, acronyms or acrostics.\n${sides}`;
    const near = fromNotes(card), twin = sibling(card);
    return `Explain this flashcard to the learner. Stay with what the card supports.\n${sides}${near ? `\nFrom their notes: ${near.s}` : ''}${twin ? `\nA similar card they have: ${clip(bare(twin.front), 160)} → ${clip(bare(twin.back), 200)}` : ''}`;
  }
  function cardOpts(card, surface, text, onPick) {
    // A sync can swap in a newer copy of the card while its answer is on screen.
    const copies = () => new Set([card, (S.cards || []).find(c => c && c.id === card.id) || card]);
    return {
      id: surface + ':' + card.id, surface, topics: cardTopics(card), text, fmt: () => cardFormat(card, surface, text),
      task: () => cardTask(card, surface),
      versions: () => cardVersions(card, surface),
      onPick: (t, f) => {
        copies().forEach(c => {
          c[FIELD[surface]] = t;
          c.aiPick = Object.assign({}, c.aiPick, { [surface]: f || formatOf(t) });
        });
        if (onPick) onPick(t);
      },
      onUndo: t => {
        copies().forEach(c => {
          c[FIELD[surface]] = t;
          if (c.aiPick) delete c.aiPick[surface];
        });
        if (onPick) onPick(t);
      }
    };
  }
  function cardFormat(card, surface, text) {
    if (chosen(card, surface) && card[FIELD[surface]] === text) return card.aiPick[surface];
    if (card._aiPreloaded === 2 && card[FIELD[surface]] === text) return formatOf(text);
    const hit = Object.entries(cardVersions(card, surface)).find(([, t]) => t === text);
    return hit ? hit[0] : formatOf(text);
  }

  // ---- When to ask ----
  function askNow() {
    const p = store().pace, day = typeof today === 'function' ? today() : '';
    if (p.day !== day) { p.day = day; p.asked = 0; }
    p.since = (p.since == null ? 9 : p.since) + 1;
    if (p.open) { p.gap = Math.min(10, (p.gap || 2) + 2); p.open = 0; } // the last question was ignored
    if (p.since < (p.gap || 2) || p.asked >= DAILY_ASKS) return false;
    p.since = 0; p.asked++; p.open = 1;
    return true;
  }
  function answered(s) {
    const p = store().pace;
    if (s.asked) p.open = 0;
    p.gap = Math.min(6, 2 + Math.floor(store().log.length / 12));
  }

  // ---- Two versions ----
  const same = (a, b) => {
    const k = t => words(t).join(' ').toLowerCase();
    if (k(a) === k(b)) return true;
    const x = new Set(words(a).map(w => w.toLowerCase())), y = new Set(words(b).map(w => w.toLowerCase()));
    return shared(x, y) / Math.max(1, x.size + y.size - shared(x, y)) > 0.92 && formatOf(a) === formatOf(b);
  };
  const online = () => typeof hasAI === 'function' && hasAI() && typeof askGemini === 'function' && (typeof navigator === 'undefined' || navigator.onLine !== false);
  function wantsPair(s, good) {
    if (!good) return true;
    const p = store().pace, n = store().log.length;
    p.goods = (p.goods || 0) + 1;
    return (p.goods - 1) % (n < 10 ? 2 : n < 30 ? 3 : 5) === 0;
  }
  // Prefer likely winners, with a push toward formats that have hardly been tried here.
  function candidates(s, formats) {
    const m = model(), base = {};
    rank(s.surface, s.topics, formats).forEach(r => { base[r.f] = r.v; });
    return formats.filter(f => f !== s.fmt).sort((a, b) => {
      const v = f => base[f] + 0.6 / Math.sqrt(1 + (m.shown[s.surface + ':' + f] || 0));
      return v(b) - v(a);
    });
  }
  async function buildPair(s, good) {
    const mine = { f: s.fmt, t: s.text };
    const all = SURFACES[s.surface].formats;
    if (online() && s.opts.task && all.length > 1) {
      const pick = candidates(s, all), a = good ? s.fmt : pick[1], b = pick[0];
      const need = good ? { b: DIRECTIVE[b] } : { a: DIRECTIVE[a], b: DIRECTIVE[b] };
      if (b && (good || a)) {
        try {
          const keys = Object.keys(need);
          const r = await askGemini(`${typeof s.opts.task === 'function' ? s.opts.task() : s.opts.task}\n\nWrite ${keys.length === 2 ? 'the same answer in two formats' : 'the answer once'}, equally correct${good ? '' : '. The learner did not find this version helpful: "' + s.text.slice(0, 400) + '"'}.\n${keys.map(k => `"${k}": ${need[k]}`).join('\n')}\n${L('', 'Écris en français. ')}Return ONLY a JSON object with the string ${keys.length === 2 ? 'fields "a" and "b"' : 'field "b"'}.`, { json: true, bg: false, maxOut: 700 });
          const d = r && r.data && !Array.isArray(r.data) ? r.data : {};
          const clean = v => (Array.isArray(v) ? v.join('\n') : typeof v === 'string' ? v : '').trim().slice(0, 1500);
          const ta = good ? s.text : clean(d.a), tb = clean(d.b);
          if (ta && tb && !same(ta, tb)) return [good ? mine : { f: a, t: ta }, { f: b, t: tb }];
        } catch (_) {}
      }
    }
    const made = s.opts.versions ? s.opts.versions() || {} : {};
    const pool = candidates(s, all.filter(f => made[f] && !same(made[f], s.text)));
    if (!pool.length) return null;
    const second = !good && pool.find(f => f !== pool[0] && !same(made[f], made[pool[0]]));
    return [second ? { f: second, t: made[second] } : mine, { f: pool[0], t: made[pool[0]] }];
  }

  // ---- Recording ----
  function record(e) {
    const s = store();
    e.i = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    e.d = Date.now();
    s.log.push(e);
    if (s.log.length > KEEP) s.log = s.log.slice(-KEEP);
    return e.i;
  }
  // The rest of the app hears about it too: the neural network, the decision matrix and Home.
  function spread(surface, topics, good, opts) {
    const sec = SURFACES[surface].section;
    if (!(opts && opts.quiet) && window.SFNeuralNet && SFNeuralNet.trainStep) {
      try { SFNeuralNet.trainStep(sec, good ? 0.9 : 0.35, undefined, { source: 'answer-feedback', surface }); } catch (_) {}
    }
    if (window.SFBus) SFBus.emit('answer:rated', { surface, good: !!good });
    if (good && topics.length && window.SFShift && SFShift.learn) { try { SFShift.learn(topics, 0.2); } catch (_) {} }
  }
  // For places with their own buttons and training: generated cards and Live Chat.
  function note(o) {
    if (!o || !SURFACES[o.surface] || paused()) return false;
    const topics = o.topics || [];
    if (o.better != null && o.worse != null) record({ k: 'p', s: o.surface, t: topics, f: '', x: sizes(o.better), g: '', z: sizes(o.worse) });
    else if (o.text) record({ k: 'r', s: o.surface, t: topics, y: o.good ? 1 : 0, f: '', x: sizes(o.text) });
    else return false;
    spread(o.surface, topics, o.better != null || o.good, { quiet: true });
    return true;
  }

  function notePair(surface, topics, a, b, choice) {
    if (choice === 'a' || choice === 'b') return note({ surface, topics, better: choice === 'a' ? a : b, worse: choice === 'a' ? b : a });
    return [a, b].map(text => note({ surface, topics, text, good: false })).every(Boolean);
  }

  // Drawing the page again can send it back to the top, so the rating is kept in sight.
  function redraw(key) {
    if (typeof render !== 'function') return;
    render();
    const el = typeof document !== 'undefined' && document.querySelector && document.querySelector(`[data-fb="${key}"]`);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }
  const keepSaved = () => { if (typeof save === 'function') save(); };
  async function rate(key, v) {
    const s = slots.get(key);
    if (!s || s.rate || paused()) return false;
    const good = v === 'good';
    s.rate = good ? 'good' : 'bad';
    s.before = { text: s.text, fmt: s.fmt };
    answered(s);
    s.events = [record({ k: 'r', s: s.surface, t: s.topics, y: good ? 1 : 0, f: s.fmt, x: sizes(s.text) })];
    spread(s.surface, s.topics, good);
    if (s.opts.onRate) s.opts.onRate(s.rate);
    if (wantsPair(s, good)) {
      const wait = online() && !!s.opts.task;
      if (wait) { s.busy = true; keepSaved(); redraw(key); }
      const turn = s.turn = (s.turn || 0) + 1;
      const pair = await buildPair(s, good);
      // The answer may have moved on, or the rating been undone, while this was written.
      if (slots.get(key) !== s || !s.rate || s.turn !== turn) return true;
      s.busy = false;
      if (pair) s.pair = store().log.length % 2 ? pair : pair.reverse();
    }
    keepSaved();
    redraw(key);
    return true;
  }
  function pick(key, v) {
    const s = slots.get(key);
    if (!s || !s.pair || s.picked || paused()) return false;
    const [a, b] = s.pair, row = (w, l) => ({ s: s.surface, t: s.topics, f: w.f, x: sizes(w.t), g: l.f, z: sizes(l.t) });
    if (v === 'neither') {
      s.events.push(record(Object.assign({ k: 'n' }, row(a, b))));
      s.picked = 'neither';
    } else {
      const win = v === 'b' ? b : a, lose = v === 'b' ? a : b;
      s.events.push(record(Object.assign({ k: 'p' }, row(win, lose))));
      s.picked = win.f || 'other';
      use(s, win.t, win.f);
      spread(s.surface, s.topics, true);
    }
    s.pair = null;
    keepSaved();
    redraw(key);
    return true;
  }
  function use(s, text, fmt, back) {
    s.text = text;
    s.fmt = fmt;
    const tell = back && s.opts.onUndo ? s.opts.onUndo : s.opts.onPick;
    if (tell) tell(text, fmt);
  }
  function undo(key) {
    const s = slots.get(key);
    if (!s || !s.rate) return false;
    const st = store();
    const out = s.events || [];
    st.log = st.log.filter(e => !out.includes(e.i));
    // Another device may already hold these, so they are named as taken back.
    if (out.length) st.gone = (Array.isArray(st.gone) ? st.gone : []).concat(out).slice(-KEEP);
    if (s.picked && s.picked !== 'neither') use(s, s.before.text, s.before.fmt, true);
    if (s.opts.onRate) s.opts.onRate('');
    Object.assign(s, { rate: '', picked: '', pair: null, busy: false, events: [], asked: true, turn: (s.turn || 0) + 1 });
    keepSaved();
    redraw(key);
    return true;
  }

  // ---- What shows under an answer ----
  function bar(key, o) {
    if (!o || !String(o.text || '').trim() || !SURFACES[o.surface] || typeof S === 'undefined' || paused()) return '';
    let s = slots.get(key);
    if (!s || s.id !== String(o.id) || s.text !== o.text) {
      s = { id: String(o.id), surface: o.surface, topics: o.topics || [], text: o.text, fmt: typeof o.fmt === 'function' ? o.fmt() : o.fmt == null ? formatOf(o.text) : o.fmt, rate: o.rated || '', old: !!o.rated, events: [] };
      s.asked = !s.rate && askNow();
      slots.delete(key);
      slots.set(key, s);
      if (slots.size > 40) slots.delete(slots.keys().next().value);
    }
    s.opts = o;
    const k = esc(key), btn = (act, v, label, cls, extra) => `<button type="button" class="b sm${cls || ''}" data-a="${act}" data-k="${k}" data-v="${v}"${extra || ''}>${label}</button>`;
    if (s.busy) return `<div class="ans-fb" data-fb="${k}" role="status"><span class="m">${L('Writing another version…', 'Une autre version arrive…')}</span></div>`;
    if (s.pair) {
      const tile = (v, x) => `<button type="button" class="sq-tile ans-opt" data-a="afpick" data-k="${k}" data-v="${v}"><span class="m"><b>${v.toUpperCase()}</b>${NAME[x.f] ? ' · ' + esc(L(...NAME[x.f])) : ''}</span><span class="sf-pre">${esc(x.t)}</span></button>`;
      return `<div class="ans-fb ans-two" data-fb="${k}" role="group" aria-label="${L('Two versions of this answer', 'Deux versions de cette réponse')}"><div><b>${L('Which version works better for you?', 'Quelle version t’aide le plus ?')}</b></div>
        <div class="ans-pair">${tile('a', s.pair[0])}${tile('b', s.pair[1])}</div>${btn('afpick', 'neither', L('Neither', 'Ni l’une ni l’autre'))}</div>`;
    }
    if (s.rate) return `<div class="ans-fb" data-fb="${k}" role="status"><span class="m">${esc(said(s))}</span>${s.old ? '' : btn('afundo', '', L('Undo', 'Annuler'), ' ans-quiet')}</div>`;
    if (s.asked) return `<div class="ans-fb" data-fb="${k}" role="group" aria-label="${L('Rate this answer', 'Évaluer cette réponse')}"><span class="m">${L('Was this answer good?', 'Cette réponse était-elle bonne ?')}</span>${btn('afrate', 'good', L('Good', 'Bonne'))}${btn('afrate', 'bad', L('Not good', 'Pas bonne'))}</div>`;
    const tip = t => ` title="${t}" aria-label="${t}"`;
    return `<div class="ans-fb" data-fb="${k}" role="group" aria-label="${L('Rate this answer', 'Évaluer cette réponse')}">${btn('afrate', 'good', '👍', ' ans-quiet', tip(L('Good answer', 'Bonne réponse')))}${btn('afrate', 'bad', '👎', ' ans-quiet', tip(L('Not a good answer', 'Pas une bonne réponse')))}</div>`;
  }
  // Says only what the rating really changed.
  function said(s) {
    if (s.old) return s.rate === 'good' ? L('Marked good', 'Notée bonne') : L('Marked not good', 'Notée pas bonne');
    if (s.picked === 'neither') return L('Noted. Neither version helped.', 'Noté. Aucune des deux n’a aidé.');
    if (s.picked) {
      const top = rank(s.surface, s.topics, SURFACES[s.surface].formats)[0];
      return top && top.f === s.picked && LEAN[top.f]
        ? L(`Kept. You will see more ${LEAN[top.f][0]}.`, `Gardée. Tu verras plus souvent ${LEAN[top.f][1]}.`)
        : L('Kept. Still learning which versions suit you.', 'Gardée. J’apprends encore ce qui te convient.');
    }
    return s.rate === 'good' ? L('Thanks. More answers like this.', 'Merci. Plus de réponses comme celle-ci.') : L('Thanks. Fewer answers like this.', 'Merci. Moins de réponses comme celle-ci.');
  }

  function summary() {
    const m = model(), at = f => value(m, '', [], vec(f, [0, 0, 0]));
    const top = FORMATS.map(f => ({ f, v: at(f) })).sort((a, b) => b.v - a.v);
    return { ratings: m.rated, good: m.good, picks: m.picks, guessed: m.guess.n, right: m.guess.hit, likes: top.filter(x => x.v > 0.15).slice(0, 2).map(x => L(...NAME[x.f])), avoids: top.filter(x => x.v < -0.15 && m.rated + m.picks >= 6).slice(-1).map(x => L(...NAME[x.f])) };
  }
  function summaryText() {
    const s = summary();
    if (!s.ratings && !s.picks) return L('No answers rated yet.', 'Aucune réponse évaluée pour l’instant.');
    const bits = [L(`Answers rated: ${s.ratings} · versions picked: ${s.picks}`, `Réponses évaluées : ${s.ratings} · versions choisies : ${s.picks}`)];
    if (s.likes.length) bits.push(L('You lean toward: ', 'Tu préfères : ') + s.likes.join(', ').toLowerCase());
    if (s.avoids.length) bits.push(L('Less useful: ', 'Moins utile : ') + s.avoids.join(', ').toLowerCase());
    if (s.guessed >= 3) bits.push(L(`Guessed your pick ${Math.floor(s.right)} of ${s.guessed} times`, `A deviné ton choix ${Math.floor(s.right)} fois sur ${s.guessed}`));
    return bits.join(' · ');
  }

  function merge(a, b) {
    if (!a || !b || !Array.isArray(a.log) || !Array.isArray(b.log)) return a && Array.isArray(a.log) ? a : b;
    const by = new Map(), list = v => (Array.isArray(v) ? v : []);
    const gone = [...new Set(list(b.gone).concat(list(a.gone)))].slice(-KEEP), out = new Set(gone);
    b.log.concat(a.log).forEach(e => { if (e && e.i && !out.has(e.i)) by.set(e.i, e); });
    const all = Object.assign({}, b, a, { log: [...by.values()].sort((x, y) => (x.d || 0) - (y.d || 0) || (x.i < y.i ? -1 : 1)).slice(-KEEP) });
    if (gone.length) all.gone = gone;
    return all;
  }

  return { bar, rate, pick, undo, note, notePair, lean, guide, rank, cardAnswer, cardOpts, cardVersions, cardTopics, topicWords, formatOf, summary, summaryText, merge, FORMATS, DIRECTIVE };
})();
