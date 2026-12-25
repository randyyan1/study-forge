// ==================== STUDY TOPICS: WHAT IS BEING REVIEWED, READ, IMPORTED & JOURNALED ====================
// One recency-weighted topic list, shared by job matching, literature picks and card ranking.
// terms() and score() are synchronous and read S only.
window.SFTopics = (() => {
  const DAY = 864e5;
  const SOURCE = {
    review: { w: 1.0, half: 14 },
    read: { w: 0.9, half: 21 },
    import: { w: 0.6, half: 30 },
    journal: { w: 0.7, half: 14 }
  };
  const STOP = new Set((
    'a an the and or but nor so yet if then than that this these those there here it its he she they them their his her our your you we me my mine i as at by for from in into of off on onto out over to too under up upon with within without about above after again against all almost also always am among any are around away be became because been before being below between both can cannot could did do does doing done down during each either else enough even ever every few first get gets getting give gives given go goes going gone got had has have having how however just keep keeps kept know known last least less let like likely long look made make makes many may maybe might more most much must need needs never next no none not nothing now often once one only other others own per quite rather really right said same say see seem seems seen several shall should show shows since some something still such take takes taken tell than thing things think through thus today together tomorrow toward towards two three four five six until use used uses using usually very via want was way well went were what when where whether which while who whole whom whose why will would yes yesterday ' +
    'answer answers article book books card cards chapter class classes concept course courses deck definition describe describes detail details document example examples exam exams explain explains feature features file final flashcard following front general goal idea important information intro introduction journal key learn learned learning lecture lesson lib library list main mean meaning means method midterm module name names note notes number order page pages paper papers part parts pdf point points practice problem problems program question questions quiz read reading reason record refer result results review reviewed reviews role section session slide slides source sources step steps student students studied studies study studying summary test tests text textbook title topic topics type types unit units version week weeks work working year years untitled scan docx pptx ' +
    'able act acts added adds allow allows amount amounts approach associated available bad based basic become becomes begin better big body bring brings call called care case cases cause caused causes causing change changed changes changing clear close come comes common commonly compare complete contain contains correct current day days decrease decreased decreases determine develop different difference direct directly due early easy effect effects end enter enters especially event events fact factor factors fall far fast feel feeling feels felt find finds form forms found full function functions good great group groups hand happen happens hard help helped helps high higher home hour hours human include includes including increase increased increases indicate indicates kind large late later lead leads leave leaves left level levels life line little low lower lowers major man measure measures minute minutes month moment morning move moves near new night normal occur occurs old open particular passes patient patients people person place places possible present prevent prevents previous primary process produce produced produces provide provides put raise raised raises thick thin range rate reduce reduced reduces related release remain require required requires respond rise rises run second secondary seven severe short side sign signs similar simple single size slow small sometimes special specific start started state stay stop strong sure system systems term terms third time times total tried try trying turn turns typical usual value values vs weak whereas woman women word words world wrong wrote ' +
    'alors après au aussi autre autres aux avant avec avoir bien car ce cela ces cet cette chaque comme comment contre dans de depuis des deux donc du elle elles en encore entre est et être eu fait faire fois il ils jour jours la le les leur leurs lors lui mais me même mes moi moins mon ne nos notre nous on ont ou où par pas pendant peu peut plus pour pourquoi quand que quel quelle qui sans se ses si son sont sous sur ta te tes toi ton tous tout toute toutes très trop tu un une unité chapitre cours examen question réponse votre vos vous étude étudiant'
  ).split(/\s+/));
  // Journal words stay private: only these broad labels, or words already in the study material, count as topics.
  const JOURNAL_THEMES = [
    { term: 'burnout', re: /\bburn(?:ed|t|ing)?[- ]?out\b|\bcompassion fatigue\b|épuisement professionnel/i },
    { term: 'sleep', re: /\b(?:insomnia|sleepless|can'?t sleep|couldn'?t sleep|slept badly|sleep)\b|\binsomnie\b|\bsommeil\b/i },
    { term: 'test anxiety', re: /\b(?:exam|test)[- ](?:anxiety|stress|nerves)\b|\b(?:anxious|nervous|panick\w*)\b[^.\n]{0,40}\b(?:exam|test|midterm|final)\b/i },
    { term: 'clinical placement', re: /\b(?:clinicals?|placement|preceptor)\b|\bstage clinique\b/i },
    { term: 'time management', re: /\b(?:procrastinat\w*|behind on|time management|falling behind)\b/i },
    { term: 'dementia', re: /\b(?:dementia|alzheimer'?s?)\b|\bdémence\b/i },
    { term: 'palliative care', re: /\b(?:palliative|hospice)\b/i }
  ];
  const PRIVATE_ENTRY = /suicid|self[- ]?harm|kill myself|end my life|want to die|don'?t want to live|hurt myself|\babus(?:e|ed|ive)\b|\bassault|\brape|me tuer|en finir|envie de mourir/i;

  const dayStr = () => (typeof logicalDay === 'function') ? logicalDay() : (typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10));
  const dayMs = d => { const t = Date.parse(String(d || '').slice(0, 10) + 'T12:00:00'); return Number.isFinite(t) ? t : 0; };
  const plain = s => String(s || '').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1').replace(/<[^>]+>/g, ' ').replace(/https?:\/\/\S+/g, ' ');
  const KEEP_S = /(?:ss|us|is)$|^(?:diabetes|ascites|herpes|rabies|scabies|series|species|feces|rickets|measles|mumps|sepsis|physics|statistics|genetics|ethics|mathematics|economics|obstetrics|pediatrics|geriatrics|kinetics|dynamics|h[ae]modynamics|pharmacokinetics)$/;
  const singular = w => w.length > 4 && w.endsWith('s') && !KEEP_S.test(w) ? w.slice(0, -1) : w;

  // Ordered tokens; null marks a break, so a phrase never crosses punctuation or a stop word.
  function tokens(text) {
    const src = plain(text);
    const shout = src.length > 12 && src === src.toUpperCase();
    const out = [];
    (src.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’-]*|[.,;:!?()\[\]\n/|→=]|\d+/g) || []).forEach(raw => {
      if (!/^[A-Za-zÀ-ÿ]/.test(raw)) { out.push(null); return; }
      const w = raw.replace(/['’]s$/i, '').replace(/^[-'’]+|[-'’]+$/g, '');
      const low = singular(w.toLowerCase());
      const acronym = !shout && /^[A-Z]{3,5}$/.test(w);
      if (STOP.has(low) || STOP.has(w.toLowerCase()) || (low.length < 4 && !acronym)) { out.push(null); return; }
      out.push(low);
    });
    return out;
  }
  function phrases(text) {
    const toks = tokens(text), uni = new Map(), bi = new Map();
    toks.forEach((t, i) => {
      if (!t) return;
      uni.set(t, (uni.get(t) || 0) + 1);
      const n = toks[i + 1];
      if (n && n !== t) bi.set(t + ' ' + n, (bi.get(t + ' ' + n) || 0) + 1);
    });
    return { uni, bi };
  }

  function lastReview(c) {
    const days = [...(Array.isArray(c.timeHist) ? c.timeHist : []), ...(Array.isArray(c.confHist) ? c.confHist : [])].map(h => dayMs(h && h.d));
    const sched = (c.reps > 0 && c.int > 0 && c.due > 0) ? c.due - c.int * DAY : 0;
    const lapsed = (c.lapses > 0 && !c.reps && c.due > 0) ? c.due - 6e5 : 0;
    return Math.max(0, sched, lapsed, ...days);
  }

  function documents(now) {
    const st = (typeof S !== 'undefined' && S) || {}, out = [];
    const add = (source, ts, text, opt) => {
      if (!String(text || '').trim()) return;
      const o = opt || {}, cfg = SOURCE[source];
      const age = ts > 0 ? Math.max(0, (now - ts) / DAY) : cfg.half;
      if (age > cfg.half * 5) return;
      out.push({ source, w: Math.pow(0.5, age / cfg.half) * (o.w == null ? 1 : o.w), text: String(text), label: o.label || '', terms: o.terms || null });
    };
    const folder = x => [x.course, x.unit].filter(v => v && !/^(?:general|unit \d+|p\.\d+.*)$/i.test(v)).join(' . ');
    (st.cards || []).map(c => ({ c, ts: c ? lastReview(c) : 0 })).filter(x => x.c && !x.c.samplePack)
      .sort((a, b) => b.ts - a.ts).slice(0, 300).forEach(({ c, ts }) => {
        const text = plain(c.front) + '\n' + plain(c.back).slice(0, 200);
        if (ts) add('review', ts, text, { w: 0.5 * (1 + 0.25 * Math.min(4, c.lapses || 0)), label: folder(c) });
        else add('import', 0, text, { w: 0.35, label: folder(c) });
      });
    (st.lib || []).slice(-120).forEach(d => {
      if (!d) return;
      const pages = Math.max(1, +d.n || 1), title = String(d.title || '');
      add('import', +d.ts || 0, title, { label: d.literature ? title : title + ' . ' + folder(d), terms: d.topics });
      if (d.openedAt || d.opened || d.pos > 0) add('read', +d.openedAt || 0, title, { w: 0.6 + 0.4 * Math.min(1, (+d.pos || 0) / pages), label: title, terms: d.topics });
      const hl = (Array.isArray(d.hl) ? d.hl : []).slice(-12).map(h => h && h.txt).filter(Boolean).join('\n');
      if (hl) add('read', +d.openedAt || 0, hl);
    });
    (st.docs || []).slice(-60).forEach(d => d && add('import', +d.ts || 0, (d.title || '') + '\n' + String(d.body || '').slice(0, 600), { label: d.title }));
    (st.books || []).slice(-40).forEach(b => {
      if (!b) return;
      const log = Array.isArray(b.log) ? b.log : [];
      const ts = Math.max(0, dayMs(b.fin), dayMs(b.add), ...log.map(l => dayMs(l && l.d)));
      add('read', ts, b.title, { label: b.title });
    });
    (Array.isArray(st.bodySeen) ? st.bodySeen : []).forEach(m => m && add('read', +m.ts || 0, m.t, { label: m.t }));
    ((st.problems && st.problems.matrixPointers) || []).slice(-10).forEach(p => p && add('review', +p.ts || dayMs(p.d), p.unit, { w: 0.6, label: p.unit }));
    (st.studyUnits || []).slice(-30).forEach(u => u && add('import', +u.ts || 0, folder(u), { w: 0.5, label: folder(u) }));
    ((st.mind && st.mind.journal) || []).slice(-60).forEach(j => {
      if (!j || !j.txt || PRIVATE_ENTRY.test(j.txt)) return;
      add('journal', +j.ts || dayMs(j.d), j.txt);
    });
    return out;
  }

  function build(now) {
    const docs = documents(now), rows = new Map(), named = new Set();
    const put = (term, source, w) => {
      let r = rows.get(term);
      if (!r) rows.set(term, r = { term, docs: 0, raw: {} });
      r.docs++;
      r.raw[source] = (r.raw[source] || 0) + w;
    };
    docs.filter(d => d.source !== 'journal').forEach(d => {
      const p = phrases(d.text), seen = new Set();
      const lab = d.label ? phrases(d.label) : null;
      if (lab) { lab.bi.forEach((_, t) => { named.add(t); seen.add(t); }); lab.uni.forEach((_, t) => { named.add(t); seen.add(t); }); }
      p.uni.forEach((_, t) => seen.add(t));
      p.bi.forEach((_, t) => seen.add(t));
      (Array.isArray(d.terms) ? d.terms : []).forEach(t => { named.add(t); seen.add(t); });
      seen.forEach(t => put(t, d.source, d.w));
    });
    docs.filter(d => d.source === 'journal').forEach(d => {
      const p = phrases(d.text), seen = new Set();
      [...p.uni.keys(), ...p.bi.keys()].forEach(t => { if (rows.has(t)) seen.add(t); });
      JOURNAL_THEMES.forEach(th => { if (th.re.test(d.text)) { seen.add(th.term); named.add(th.term); } });
      seen.forEach(t => put(t, 'journal', d.w));
    });
    const list = [];
    rows.forEach(r => {
      const two = r.term.includes(' ');
      // A phrase needs to repeat, or to be a folder, title or theme, before it counts as a topic.
      if (two && r.docs < 2 && !named.has(r.term)) return;
      let v = 0;
      const sources = {};
      Object.keys(r.raw).forEach(k => {
        const s = SOURCE[k].w * (1 - Math.exp(-r.raw[k]));
        sources[k] = Math.round(s * 1000) / 1000;
        v += s;
      });
      list.push({ term: r.term, v: v * (two ? 1.35 : 1), sources });
    });
    list.sort((a, b) => b.v - a.v || a.term.localeCompare(b.term));
    // "failure" adds nothing next to "heart failure" when it is no stronger alone.
    const top = list.slice(0, 240), pairs = top.filter(x => x.term.includes(' '));
    const kept = top.filter(x => x.term.includes(' ') || !pairs.some(p => p.v >= x.v * 0.9 && p.term.split(' ').includes(x.term)));
    const max = kept.length ? kept[0].v : 1;
    return kept.slice(0, 120).map(x => ({ term: x.term, weight: Math.round((x.v / max) * 1000) / 1000, sources: x.sources }));
  }

  let memo = { key: '', list: [] };
  function rev() {
    const st = (typeof S !== 'undefined' && S) || {}, m = st.mind || {};
    const j = m.journal || [], b = st.books || [], lib = st.lib || [];
    const reviewed = Object.values(m.rev || {}).reduce((a, n) => a + (+n || 0), 0);
    return [dayStr(), st.t || 0, reviewed, (st.cards || []).length, lib.length, lib.filter(d => d && d.topics).length, (st.docs || []).length,
      b.length, b.reduce((a, x) => a + ((x && x.log) || []).length, 0), j.length, String((j[j.length - 1] || {}).txt || '').length,
      (st.studyUnits || []).length].join('|');
  }
  function all() {
    const key = rev();
    if (memo.key !== key) memo = { key, list: build(Date.now()) };
    return memo.list;
  }
  const terms = opts => all().slice(0, Math.max(1, (opts && opts.limit) || 40)).map(t => ({ term: t.term, weight: t.weight, sources: Object.assign({}, t.sources) }));

  const reCache = new Map();
  function has(text, term) {
    let re = reCache.get(term);
    if (!re) {
      const body = term.split(' ').map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:e?s)?').join('[\\s-]+');
      re = new RegExp('(?:^|[^a-zà-ÿ0-9])' + body + '(?=$|[^a-zà-ÿ0-9])', 'i');
      if (reCache.size > 600) reCache.clear();
      reCache.set(term, re);
    }
    return re.test(text);
  }
  function score(text) {
    const src = plain(text);
    if (!src.trim()) return { score: 0, hits: [] };
    const hit = all().filter(t => has(src, t.term));
    const sum = hit.reduce((a, t) => a + t.weight, 0);
    return { score: Math.round((1 - Math.exp(-sum * 0.9)) * 1000) / 1000, hits: hit.slice(0, 8).map(t => t.term) };
  }

  // Weight of any topic matching a pattern, with the strongest matching term and where it came from.
  function match(re) {
    const hit = all().filter(t => re.test(t.term));
    if (!hit.length) return null;
    return { term: hit[0].term, sources: hit[0].sources, weight: Math.min(1, hit.reduce((a, t) => a + t.weight, 0)) };
  }
  const SAID = { review: ['reviewed', 'révisé'], read: ['read', 'lu'], import: ['imported', 'importé'], journal: ['wrote about', 'écrit sur'] };
  function reason(topic) {
    const src = (topic && topic.sources) || {};
    const best = Object.keys(src).sort((a, b) => src[b] - src[a])[0];
    if (!best) return '';
    const fr = typeof S !== 'undefined' && S && S.uiLang === 'fr';
    return fr ? `Vous avez ${SAID[best][1]} « ${topic.term} »` : `You ${SAID[best][0]} “${topic.term}”`;
  }

  // Page text lives in IndexedDB, so each imported file keeps a short list of its own main terms.
  function mainTerms(text, limit) {
    const p = phrases(String(text || '').slice(0, 60000)), out = [];
    p.bi.forEach((n, t) => { if (n >= 2) out.push([t, n * 1.8]); });
    p.uni.forEach((n, t) => { if (n >= 3) out.push([t, n]); });
    return out.sort((a, b) => b[1] - a[1]).slice(0, limit || 14).map(x => x[0]);
  }
  let indexing = false;
  async function indexDocs(max) {
    if (indexing || typeof S === 'undefined' || !S || !(window.SFStorage && SFStorage.tgetPages)) return 0;
    indexing = true;
    let n = 0;
    try {
      for (const d of (S.lib || []).filter(x => x && x.id && !x.literature && !Array.isArray(x.topics)).slice(-(max || 6))) {
        const pages = await SFStorage.tgetPages(d.id);
        // Pages can still be arriving from sync, so an empty read is tried again later.
        if (!Array.isArray(pages) || !pages.length) continue;
        d.topics = mainTerms(pages.map(p => typeof p === 'string' ? p : (p && p.text) || '').join('\n'));
        n++;
      }
      if (n && typeof save === 'function') save();
    } catch (e) {
      if (window.sfLogBgError) sfLogBgError('study-topics', e);
    } finally { indexing = false; }
    return n;
  }
  if (window.SFBus && SFBus.on) {
    SFBus.on('notes:imported', p => {
      const d = p && ((typeof S !== 'undefined' && S.lib) || []).find(x => x && x.id === p.id);
      if (d && !d.ts) d.ts = Date.now();
      indexDocs(6);
    });
  }

  return { terms, score, match, reason, mainTerms, indexDocs, revision: rev };
})();
