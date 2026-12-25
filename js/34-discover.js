// ==================== DISCOVER ====================
// Finds things worth showing without being told what to look for. It walks everything dated
// that the app stores, whatever it is called, and every topic in the user's own writing, then
// keeps what stands out from the user's own normal. New features are covered as soon as they
// save dated records. With an AI set up, think() also lets the model invent changes freely,
// and only keeps those that hold up against what is really stored.
window.SFDiscover = (() => {
  const fr = () => S.uiLang === 'fr';
  const L = (en, f) => (fr() ? f : en);
  const DAY = 864e5, WINDOW = 180;
  const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
  const noon = d => new Date(d + 'T12:00:00');
  const daysFrom = (a, b) => Math.round((noon(b) - noon(a)) / DAY);
  const localDay = ms => new Date(ms).toLocaleDateString('en-CA');
  const clip = (t, n) => (t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, '') + '…');
  const pretty = d => noon(d).toLocaleDateString(fr() ? 'fr-CA' : 'en-CA', Object.assign({ month: 'long', day: 'numeric' }, d.slice(0, 4) === logicalDay().slice(0, 4) ? {} : { year: 'numeric' }));
  const num = n => (Math.round(n * 10) / 10).toLocaleString(fr() ? 'fr-CA' : 'en-CA');

  // Settings, secrets, money, the app's own workings, and things that are planned rather than done.
  const SKIP = /^(?:sec|brain|hub|briefing|me|cfg|clarify|finance|_.*|shift|brec|qai|litAsk|photos|reminders|echoes|milestones|milestoneLedger|badges|events|courses|transcripts|studyUnits|qaDb|matrixPointers|customQueue|savedConcepts|seenIds|daily|tracks|roadmapProgress|proposals|confHist|hl|ink|strokes|models3d|vault.*|token.*|key|password)$/i;
  // Friendlier names for what exists today. Anything else uses its own stored name.
  const NAMES = {
    'cards.timeHist': ['cards reviewed', 'cartes révisées'], 'mind.rev': ['cards reviewed', 'cartes révisées'], 'mind.focus': ['focus minutes', 'minutes de concentration'],
    'mind.journal': ['journal entries', 'entrées de journal'], 'mind.wins': ['wins noted', 'victoires notées'], 'problems.hist': ['problems tried', 'problèmes tentés'],
    'books.log': ['reading sessions', 'séances de lecture'], 'mind.readScores': ['eye-training rounds', 'séances d’entraînement visuel'], sessions: ['study sessions', 'séances'],
    words: ['words saved', 'mots enregistrés'], books: ['books added', 'livres ajoutés'], lib: ['notes saved', 'notes enregistrées'], docs: ['notes saved', 'notes enregistrées'], labs: ['labs', 'labos'],
    'hub.st': ['screen minutes', 'minutes d’écran']
  };
  const PAGES = { cards: 'study/review', 'mind.rev': 'study/review', problems: 'study/problems', labs: 'study/labs', lib: 'study/library', docs: 'study/notes', books: 'read/books', words: 'mind/words', 'mind.focus': 'mind/focus', 'mind.readScores': 'mind/eye', 'mind.journal': 'journal/write', 'mind.wins': 'journal/write', 'plan.goals': 'plan/goals', 'hub.st': 'plan/screentime' };
  const human = p => p.split('.').pop().replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  const nameOf = p => (NAMES[p] || [human(p), human(p)])[fr() ? 1 : 0];
  const pageOf = p => { const k = Object.keys(PAGES).filter(x => p === x || p.startsWith(x + '.')).sort((a, b) => b.length - a.length)[0]; return k ? PAGES[k] : ''; };

  // ---- Everything dated, as day-by-day counts ----
  const DATES = ['d', 'date', 'created', 'createdAt', 'add', 'ts', 'at', 't'];
  function dayOf(o) {
    for (const k of DATES) {
      const v = o[k];
      if (isDay(v)) return v;
      if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(0, 10);
      if (typeof v === 'number' && v > 1.4e12 && v < 4e12) return localDay(v);
    }
    return '';
  }
  function collect() {
    const today = logicalDay(), found = {};
    const put = (id, path, facet, d, n) => {
      if (!isDay(d) || d > today || !(n > 0)) return;
      const s = (found[id] = found[id] || { id, path, facet, days: {}, total: 0 });
      s.days[d] = (s.days[d] || 0) + n;
      s.total += n;
    };
    const facets = o => ['track', 'kind', 'cat', 'course', 'lang'].filter(k => typeof o[k] === 'string' && o[k].trim().length > 1 && o[k].length < 32 && !/^general$/i.test(o[k])).map(k => o[k].trim());
    const walk = (node, path, depth, parentFacets) => {
      if (!node || typeof node !== 'object' || depth > 4) return;
      if (Array.isArray(node)) {
        node.forEach(o => {
          if (!o || typeof o !== 'object' || Array.isArray(o) || o.samplePack) return;
          const d = dayOf(o), f = facets(o).concat(parentFacets || []);
          if (d) { put(path, path, '', d, 1); [...new Set(f)].forEach(x => put(path + '=' + x, path, x, d, 1)); }
          Object.keys(o).forEach(k => { if (Array.isArray(o[k]) && o[k].length && typeof o[k][0] === 'object' && !SKIP.test(k)) walk(o[k], path + '.' + k, depth + 1, f); });
        });
        return;
      }
      const keys = Object.keys(node);
      const dated = keys.filter(isDay);
      if (dated.length && dated.length === keys.length) { dated.forEach(d => { if (typeof node[d] === 'number') put(path, path, '', d, node[d]); }); return; }
      keys.forEach(k => { if (!SKIP.test(k)) walk(node[k], path ? path + '.' + k : k, depth + 1); });
    };
    walk(S, '', 0);
    walk(S.hub && S.hub.st, 'hub.st', 1);
    // Card reviews are kept twice. The per-day count is the complete one.
    if (found['mind.rev']) delete found['cards.timeHist'];
    return Object.values(found).map(s => finish(s, today));
  }
  function finish(s, today) {
    s.list = Object.keys(s.days).sort();
    s.first = s.list[0];
    s.last = s.list[s.list.length - 1];
    s.name = s.facet ? `${nameOf(s.path)} (${s.facet})` : nameOf(s.path);
    s.about = [human(s.path), s.facet.toLowerCase()].filter(Boolean);
    s.at = pageOf(s.path);
    s.age = daysFrom(s.first, today);
    return s;
  }

  // ---- What stands out. Each takes any series, so the subject is never decided here ----
  const mid = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
  const share = (list, from, to, s, today) => list.reduce((n, d) => { const g = daysFrom(d, today); return n + (g >= from && g <= to ? s.days[d] : 0); }, 0);
  function standouts(s, today) {
    const out = [], say = (form, pull, title, body, extra) => out.push(Object.assign({ form, key: `${form}|${s.id}`, pull, title, body, about: s.about, at: s.at }, extra));
    const n = s.list.length, ago = daysFrom(s.last, today);
    if (n < 6) return out;
    const cap = s.name.charAt(0).toUpperCase() + s.name.slice(1);
    // The most in one day.
    if (ago <= 1 && n >= 15) {
      const best = s.list.slice(0, -1).reduce((a, d) => (s.days[d] > s.days[a] ? d : a), s.list[0]);
      if (s.days[s.last] >= s.days[best] * 1.25 && s.days[s.last] >= 5) {
        say('record', 40, L(`Your biggest day: ${num(s.days[s.last])} ${s.name}`, `Ta plus grosse journée : ${num(s.days[s.last])} ${s.name}`),
          L(`The most before that was ${num(s.days[best])}, on ${pretty(best)}.`, `Le maximum d’avant était ${num(s.days[best])}, le ${pretty(best)}.`), { once: s.last });
      }
    }
    // Two weeks that don't look like the two months before.
    if (s.age >= 56) {
      const activeNow = s.list.filter(d => daysFrom(d, today) < 14).length, before = s.list.filter(d => { const g = daysFrom(d, today); return g >= 14 && g < 70; });
      const usual = before.length / 4, z = (activeNow - usual) / Math.sqrt(usual + 1);
      if (before.length >= 4 && activeNow >= usual * 1.8 && z >= 2.6) {
        say('more', 32, L(`${cap}: more than usual`, `${cap} : plus que d’habitude`),
          L(`On ${activeNow} of the last 14 days. It is usually about ${num(usual)}.`, `${activeNow} jours sur les 14 derniers. D’habitude, c’est environ ${num(usual)}.`), { once: today.slice(0, 7) });
      }
    }
    if (n >= 8) {
      const gaps = s.list.slice(1).map((d, i) => daysFrom(s.list[i], d)), usual = mid(gaps);
      // Back after a long break.
      const back = gaps[gaps.length - 1];
      if (ago <= 1 && back >= 30 && back >= usual * 5) {
        say('back', 44, L(`Back after ${back} days: ${s.name}`, `De retour après ${back} jours : ${s.name}`), L(`The last time was ${pretty(s.list[n - 2])}.`, `La dernière fois, c’était le ${pretty(s.list[n - 2])}.`), { once: s.last });
      }
      // Something regular that went quiet.
      if (ago >= Math.max(10, usual * 5) && ago <= 90 && usual <= 7) {
        say('quiet', 25, L(`${cap}: quiet since ${pretty(s.last)}`, `${cap} : plus rien depuis le ${pretty(s.last)}`),
          L(usual <= 1 ? 'It used to be nearly every day.' : `It used to be about every ${usual} days.`, usual <= 1 ? 'Avant, c’était presque tous les jours.' : `Avant, c’était environ tous les ${usual} jours.`), { once: s.last });
      }
    }
    // One weekday that carries it.
    const recent = s.list.filter(d => daysFrom(d, today) < WINDOW);
    if (recent.length >= 20) {
      const by = new Array(7).fill(0);
      recent.forEach(d => { by[noon(d).getDay()]++; });
      const top = by.indexOf(Math.max(...by)), p = 1 / 7, z = (by[top] - recent.length * p) / Math.sqrt(recent.length * p * (1 - p));
      if (z >= 4.2) {
        const wd = new Date(2026, 1, 1 + top).toLocaleDateString(fr() ? 'fr-CA' : 'en-CA', { weekday: 'long' });
        say('weekday', 30, L(`${wd} is your day for ${s.name}`, `Le ${wd}, c’est ton jour : ${s.name}`), L(`${by[top]} of the last ${recent.length} days with any fell on a ${wd}.`, `${by[top]} des ${recent.length} derniers jours concernés tombaient un ${wd}.`), {});
      }
    }
    // A round total, reached now.
    if (ago <= 1) {
      const mark = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000].filter(m => s.total >= m && s.total - s.days[s.last] < m).pop();
      if (mark) say('round', 34, `${num(mark)} ${s.name}`, L(`Since ${pretty(s.first)}.`, `Depuis le ${pretty(s.first)}.`), { once: String(mark) });
    }
    return out;
  }

  // Two things that go together, whatever they are. Only days the app was used count, so
  // "both happen when the app is open" is never mistaken for a pattern.
  function links(series, today) {
    const used = new Set();
    series.forEach(s => s.list.forEach(d => { const g = daysFrom(d, today); if (g >= 1 && g < WINDOW) used.add(d); }));
    const days = [...used];
    const pool = series.filter(s => s.list.length >= 12).sort((a, b) => b.list.length - a.list.length).slice(0, 40)
      .map(s => ({ s, start: s.first, on: new Set(s.list) }));
    const out = [];
    pool.forEach((a, i) => pool.slice(i + 1).forEach(b => {
      if (a.s.path === b.s.path || a.s.path.split('.')[0] === b.s.path.split('.')[0] && a.s.path !== 'mind.rev' && !/^mind\./.test(a.s.path)) return;
      const start = a.start > b.start ? a.start : b.start, span = days.filter(d => d >= start);
      if (span.length < 40) return;
      let both = 0, onlyA = 0, onlyB = 0;
      span.forEach(d => { const x = a.on.has(d), y = b.on.has(d); if (x && y) both++; else if (x) onlyA++; else if (y) onlyB++; });
      const n = span.length, na = both + onlyA, nb = both + onlyB;
      if (Math.min(na, nb, n - na, n - nb) < 10) return;
      const z = (both * n - na * nb) / Math.sqrt(na * nb * (n - na) * (n - nb)) * Math.sqrt(n);
      const withA = both / na, without = onlyB / (n - na);
      if (z < 4.5 || withA - without < 0.25) return;
      const pc = v => Math.round(v * 100);
      out.push({
        form: 'link', key: `link|${a.s.id}|${b.s.id}`, pull: 36 + Math.min(8, z), about: a.s.about.concat(b.s.about), at: a.s.at,
        title: L(`${a.s.name.charAt(0).toUpperCase() + a.s.name.slice(1)} and ${b.s.name} go together`, `${a.s.name.charAt(0).toUpperCase() + a.s.name.slice(1)} et ${b.s.name} vont ensemble`),
        body: L(`On days with ${a.s.name}, there are also ${b.s.name} ${pc(withA)}% of the time. On other days, ${pc(without)}%.`, `Les jours avec ${a.s.name}, il y a aussi ${b.s.name} ${pc(withA)} % du temps. Les autres jours, ${pc(without)} %.`)
      });
    }));
    return out.sort((x, y) => y.pull - x.pull).slice(0, 6);
  }

  // ---- Topics in the user's own words ----
  const COMMON = new Set(('about above after again against almost along already also although always among another anyone anything around away because become been before being below better between both came can cannot could did does doing done down during each either else enough even ever every everything feel feeling feels felt finally find first from gave getting give goes going gone good got great had have having hear help here high himself hers hour hours however inside into its itself just keep kept kind knew know last late later least left less like little long look looking lost made make making many maybe mean might minutes month months more morning most much must myself need needed needs never next night nothing often once only other others over own part spent spend round came come comes coming around talked asked used wrote people perhaps please probably put quite rather ready really right said same second see seem seemed seems seen several shall she should since small some someone something sometimes soon start started still stop such sure take taking talk tell than thank that the their them then there these they thing things think thinking this those though thought three through time times today together told tomorrow tonight too took toward tried try trying turn two under until upon used using usually very wait want wanted wants was way week weekend weeks well went were what when where whether which while who whole why will with within without work worked working would year years yesterday yet you your yours monday tuesday wednesday thursday friday saturday sunday entry note notes journal ' +
    'ainsi alors apres après assez aucun aujourd aussi autre autres avait avant avec avoir beaucoup bien bon bonne cela celle celui cette chaque chez chose choses comme comment contre dans demain depuis dernier derniere dernière deux doit donc dont elle elles encore enfin entre etait était etais étais etre être faire fait faut fois hier jamais jour journée jours leur leurs lorsque lundi mardi mercredi jeudi vendredi samedi dimanche maintenant mais matin meme même mieux moins mois moment nous notre parce parfois pas passé pendant peu peut peux plus plusieurs pour pourquoi pouvoir première premier presque puis quand quel quelle quelque quelques rien sans semaine sera seulement soir sont souvent suis sur tellement temps toujours tout toute toutes tous très trop trouve vais vers veux voir vois vous votre vraiment').split(' '));
  const plain = t => String(t || '').replace(/’/g, "'").replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1').replace(/\s+/g, ' ').trim();
  const stem = w => w.replace(/(?:'s|s')$/, '').replace(/(?<=[a-zà-ÿ]{4})(?:ies)$/, 'y').replace(/(?<=[a-zà-ÿ]{3}[^s])s$/, '');
  const terms = t => [...new Set((plain(t).toLowerCase().match(/[a-zà-ÿ][a-zà-ÿ'-]{3,}/g) || []).map(stem).filter(w => w.length >= 4 && !COMMON.has(w) && !/'/.test(w)))];
  const sentences = t => plain(t).split(/(?<=[.!?])\s+/);
  function own() {
    return ((S.mind && S.mind.journal) || []).filter(j => j && isDay(j.d) && window.SFRemember).map(j => ({ d: j.d, id: j.id, t: plain(SFRemember.ownWords(j)) })).filter(j => j.t);
  }
  const heavy = t => !window.SFShift || SFShift.heavy(t);
  const lineWith = (w, term, sore) => sentences(w.t).find(x => terms(x).includes(term) && x.length > 20 && x.length < 220 && !heavy(x) && !terms(x).some(k => sore.has(k)));

  function topics(today, list) {
    const seen = {}, sore = new Set(), said = {}, pairs = {};
    list.forEach(w => {
      terms(w.t).forEach(k => { (seen[k] = seen[k] || []).push(w); });
      // One painful sentence is enough to leave a subject alone.
      sentences(w.t).forEach(x => { if (SFShift.grave(x)) terms(x).forEach(k => sore.add(k)); });
      const raw = plain(w.t).toLowerCase().match(/[a-zà-ÿ][a-zà-ÿ'-]*/g) || [];
      [...new Set(raw.map((r, i) => (i ? raw[i - 1] + ' ' + r : '')))].forEach(p => { pairs[p] = (pairs[p] || 0) + 1; });
      raw.forEach(r => { said[stem(r)] = r; });
    });
    const names = {};
    list.forEach(w => (w.t.match(/(?<=[a-zà-ÿ,] )[A-ZÀ-Ý][a-zà-ÿ]{2,}/g) || []).forEach(x => { names[stem(x.toLowerCase())] = x; }));
    const recentAll = list.filter(w => daysFrom(w.d, today) < 21).length, out = [];
    Object.entries(seen).forEach(([k, ws]) => {
      if (ws.length < 4 || sore.has(k)) return;
      const now = ws.filter(w => daysFrom(w.d, today) < 21), old = ws.filter(w => daysFrom(w.d, today) >= 21);
      const usual = old.length * recentAll / Math.max(1, list.length - recentAll);
      const show = names[k] || said[k] || k, about = [k], at = 'journal/write';
      if (now.length >= 4 && now.length >= recentAll * 0.3 && list.length - recentAll >= 8 && (now.length - usual) / Math.sqrt(usual + 1) >= 2.6) {
        const q = lineWith(now[now.length - 1], k, sore);
        out.push({ form: 'topic', ws: now, key: `topic|${k}`, once: today.slice(0, 7), pull: 38 + now.length, about, at,
          title: L(`“${show}” keeps coming up`, `« ${show} » revient souvent`),
          body: L(`In ${now.length} of your last ${recentAll} entries.`, `Dans ${now.length} de tes ${recentAll} dernières entrées.`) + (q ? L(` Most recently: “${q}”`, ` Dernièrement : « ${q} »`) : '') });
      }
      // People who dropped out of the journal are not the app's business.
      if (!names[k] && ws.length >= 6 && !now.length && old.length / list.length >= 0.08 && recentAll >= 5) {
        const w = old[old.length - 1], gap = daysFrom(w.d, today), q = lineWith(w, k, sore);
        if (gap >= 45 && gap <= 400 && q) out.push({ form: 'faded', ws, key: `faded|${k}`, pull: 33, about, at, title: L(`You used to write about “${show}”`, `Tu parlais souvent de « ${show} »`), body: L(`The last time was ${pretty(w.d)}: “${q}”`, `La dernière fois, le ${pretty(w.d)} : « ${q} »`) });
      }
    });
    // Words that always come together are one subject: "violin scales", not "violin" and "scales".
    const kept = [];
    out.sort((a, b) => b.pull - a.pull || b.about[0].length - a.about[0].length).forEach(o => {
      const twin = kept.find(x => x.form === o.form && o.ws.filter(w => x.ws.includes(w)).length >= 0.7 * Math.min(o.ws.length, x.ws.length));
      if (!twin) { kept.push(o); return; }
      const a = said[twin.about[0]], b = said[o.about[0]], both = [a + ' ' + b, b + ' ' + a].find(p => pairs[p] >= 0.7 * o.ws.length);
      if (both && twin.about.length === 1) { twin.title = twin.title.replace(/([“«]\s?)[^”»]+?(\s?[”»])/, `$1${both}$2`); twin.about.push(o.about[0]); }
    });
    kept.forEach(o => { delete o.ws; });
    return kept.slice(0, 8);
  }

  // Something new that connects to something written long before.
  function threads(today, list) {
    const fresh = [];
    const take = (arr, get, at) => (Array.isArray(arr) ? arr.slice(-400) : []).forEach(o => { const d = o && dayOf(o), t = o && plain(get(o)); if (d && t && daysFrom(d, today) >= 0 && daysFrom(d, today) <= 10 && !o.samplePack) fresh.push({ t: clip(t, 90), k: terms(t), at }); });
    Object.keys(S).forEach(k => { if (Array.isArray(S[k]) && !SKIP.test(k)) take(S[k], o => o.title || o.name || o.word || o.front || '', pageOf(k)); });
    take(S.plan && S.plan.goals, o => o.title, 'plan/goals');
    list.filter(w => daysFrom(w.d, today) <= 7 && !heavy(w.t)).forEach(w => { fresh.push({ t: clip(sentences(w.t)[0], 90), k: terms(w.t), at: 'journal/write' }); });
    const old = list.filter(w => daysFrom(w.d, today) >= 45 && !heavy(w.t)).slice(-600), df = {};
    old.forEach(w => { w.k = terms(w.t); w.k.forEach(x => { df[x] = (df[x] || 0) + 1; }); });
    const best = [];
    fresh.forEach(f => old.forEach(w => {
      const hit = f.k.filter(x => w.k.includes(x) && df[x] <= Math.max(2, old.length * 0.05));
      if (hit.length < 2) return;
      const q = sentences(w.t).find(x => hit.some(h => terms(x).includes(h)) && x.length < 240);
      if (!q) return;
      const words = plain(w.t).split(/[^\wà-ÿ'-]+/), pair = hit.slice(0, 2).map(h => words.find(x => terms(x).includes(h)) || h).join(L(' and ', ' et ')), shown = pair.charAt(0).toUpperCase() + pair.slice(1);
      best.push({ form: 'thread', key: `thread|${w.id || w.d}|${hit.slice().sort().join('+')}`, pull: 40 + hit.length * 3, about: hit, at: f.at,
        title: L(`${shown}, again`, `${shown}, encore`), body: L(`${pretty(w.d)}: “${q}”`, `${pretty(w.d)} : « ${q} »`), why: L(`Connects to “${f.t}”`, `Rejoint « ${f.t} »`) });
    }));
    return best.sort((a, b) => b.pull - a.pull).slice(0, 5);
  }

  let memo = { key: '', value: [] };
  function find() {
    const today = logicalDay(), key = [today, S.uiLang, ((S.mind && S.mind.journal) || []).length, (S.cards || []).length ? 1 : 0, Object.keys((S.mind && S.mind.rev) || {}).length].join('|');
    if (memo.key === key) return memo.value;
    let value = [];
    const part = f => { try { value = value.concat(f()); } catch (_) {} };
    const list = own();
    let series = [];
    part(() => { series = collect(); return []; });
    series.forEach(s => part(() => standouts(s, today)));
    part(() => links(series, today));
    part(() => topics(today, list));
    part(() => threads(today, list));
    // A part of something often says the same as the whole. Keep the clearer one.
    const seen = {};
    value = value.sort((a, b) => b.pull - a.pull || a.key.length - b.key.length).filter(o => { const k = o.form + '|' + o.about[0]; if (o.form !== 'link' && o.form !== 'topic' && o.form !== 'thread' && o.form !== 'faded') { if (seen[k]) return false; seen[k] = 1; } return true; });
    memo = { key, value };
    return value;
  }

  // ---- With an AI: free invention, checked against the record ----
  function evidence() {
    const today = logicalDay(), out = [];
    // The whole request has to stay under 6,000 characters.
    let room = 3700;
    const add = (t, d) => { const x = clip(plain(t), 200); if (x && !heavy(plain(t)) && room > x.length) { room -= x.length + 18; out.push({ t: x, d: d || '' }); } };
    const list = own();
    // Recent entries, plus a spread of older ones that changes every day.
    const old = list.slice(0, -8), step = Math.max(1, Math.floor(old.length / 8)), from = Math.abs(daysFrom('2026-01-01', today)) % step;
    list.slice(-6).forEach(w => add(w.t, w.d));
    old.filter((_, i) => i % step === from).slice(-6).forEach(w => add(w.t, w.d));
    find().slice(0, 6).forEach(o => add(`${o.title}. ${o.body}`, today));
    if (window.SFShift) SFShift.occasions().slice(0, 3).forEach(o => add(SFShift.occasionTitle(o.fact, o.left), today));
    ((S.plan && S.plan.goals) || []).slice(-6).forEach(g => g && add(`Goal: ${g.title} (${+g.prog || 0}% done)`, g.date));
    ((S.plan && S.plan.events) || []).filter(e => e && e.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 5).forEach(e => add(`Coming up: ${e.title}`, e.date));
    (S.books || []).slice(-4).forEach(b => b && add(`Book: ${b.title}${b.author ? ' by ' + b.author : ''}, page ${+b.page || 0} of ${+b.pages || 0}`));
    (S.words || []).slice(-5).forEach(w => w && add(`Saved word: ${w.word}`));
    return out;
  }
  const PLACES = ['word', 'read', 'title', 'study/review', 'study/notes', 'study/problems', 'read/books', 'mind/words', 'journal/write', 'plan/goals'];
  function prompt(ev, taste) {
    return `You quietly reshape one person's study and journal app for a day, using what it remembers about them.
There is no list of allowed ideas. Invent. Connect things that are far apart, notice what they would not, bring something back, turn a detail of theirs into something new, be playful or useful or tender. Avoid generic motivation, praise and study advice: if it could be shown to anyone else, drop it.

Numbered record of what is true:
${ev.map((e, i) => `${i + 1}. ${e.d ? `[${e.d}] ` : ''}${e.t}`).join('\n')}

Today is ${logicalDay()}. ${taste}
Return up to 3 changes that differ from each other, or fewer when nothing earns it.
"place" is where it goes: ${PLACES.join(', ')}. "word" is a small card on Home, "read" is a longer one, "title" replaces Home's heading and must be under 45 characters with an empty body, the others are the top of that page.
"from" lists the record numbers it rests on. State nothing about the person that those records do not say, and copy names, numbers and quotes exactly.
Never touch on loss, illness, conflict or crisis. Write in ${fr() ? 'French' : 'English'}, plain text.
Return ONLY valid JSON: {"changes":[{"place":"...","label":"2-4 words","title":"...","body":"...","about":["topic"],"from":[1]}]}`;
  }
  const norm = t => plain(t).toLowerCase().replace(/[“”«»"]/g, '').replace(/\s+/g, ' ').trim();
  // Numbers, names and quotes must come from the records it points to.
  function holds(x, ev) {
    const refs = (Array.isArray(x.from) ? x.from : []).map(n => ev[+n - 1]).filter(Boolean);
    if (!refs.length) return null;
    const text = `${x.title} ${x.body}`, base = norm(refs.map(r => `${r.d} ${r.t} ${r.d ? noon(r.d).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' }) + ' ' + noon(r.d).toLocaleDateString('fr-CA', { month: 'long', day: 'numeric' }) : ''}`).join(' ') + ' ' + logicalDay());
    const nums = text.match(/\d+(?:[.,]\d+)*/g) || [];
    const has = base.match(/\d+(?:[.,]\d+)*/g) || [];
    if (nums.some(n => !has.some(h => h === n || +h === +n))) return null;
    if ((text.match(/[“"«]([^”"»]{4,})[”"»]/g) || []).some(q => !base.includes(norm(q).replace(/[.,!?…]+$/, '')))) return null;
    const names = String(x.body).match(/(?<=[a-zà-ÿ,;] )[A-ZÀ-Ý][a-zà-ÿ]{2,}/g) || [];
    if (names.some(n => !base.includes(n.toLowerCase()))) return null;
    return refs;
  }
  let busy = false, triedOn = '', tries = 0;
  async function think(force) {
    if (busy || typeof hasAI !== 'function' || !hasAI() || typeof askGemini !== 'function') return 0;
    if (typeof navigator !== 'undefined' && navigator.onLine === false && !(typeof hasOllama === 'function' && hasOllama())) return 0;
    const day = logicalDay(), st = SFShift.ideas();
    if (triedOn !== day) { triedOn = day; tries = 0; }
    if (!force && (st.d === day || tries >= 2)) return 0;
    const ev = evidence();
    if (ev.length < 4) return 0;
    busy = true;
    tries++;
    let kept = [];
    try {
      const res = (await askGemini(prompt(ev, SFShift.tasteNote()), { json: true, maxOut: 1100, bg: false })).data;
      kept = check(res, ev);
      SFShift.setIdeas({ d: day, list: kept });
    } catch (_) {}
    busy = false;
    return kept.length;
  }
  function check(res, ev) {
    return ((res && Array.isArray(res.changes) && res.changes) || []).slice(0, 5).map(x => {
      if (!x || typeof x.title !== 'string') return null;
      const place = PLACES.includes(x.place) ? x.place : 'word';
      const o = { title: plain(x.title), body: plain(x.body), from: x.from };
      const refs = o.title && holds(o, ev);
      if (!refs || heavy(`${o.title} ${o.body}`) || (place === 'title' ? o.title.length > 45 : !o.body)) return null;
      return { place, over: clip(plain(x.label), 32), title: clip(o.title, 90), body: place === 'title' ? '' : clip(o.body, 600),
        about: (Array.isArray(x.about) ? x.about : []).slice(0, 4).map(a => plain(a).toLowerCase().slice(0, 30)).filter(Boolean), why: refs.slice(0, 2).map(r => clip(r.t, 90)) };
    }).filter(Boolean).slice(0, 3);
  }

  return { collect, find, think, check, evidence };
})();
