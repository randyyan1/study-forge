// ==================== LITERATURE PICKS: OPEN PAPERS THAT FOLLOW THE STUDY TOPICS ====================
// Finds open-access papers on Europe PMC (no key needed) for the topics in SFTopics.
// Only the topic words are sent, never journal text, card text or file text.
window.SFLit = (() => {
  const API = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search';
  const RETRY = 20 * 60 * 1000, RECHECK = 3 * 3600 * 1000;
  // Course names and broad words make poor searches on their own.
  const BROAD = /^(?:pathophysiology|physiology|anatomy|biology|chemistry|physics|pharmacology|gerontology|nursing|nurse|medicine|psychology|statistics|mathematics|genetics|ethics|fundamental|foundation|acute|chronic|blood|patient|clinical|health|disease|disorder|symptom|treatment|therapy|assessment|sleep|clinical placement|adult|older|child|cell|tissue|pressure|fluid|acid|base|buffer|energy|force|equation|theory|structure|reaction|concentration|solution|temperature)$/i;
  const HEALTH = /nurs|infirm|medic|médec|health|santé|patho|physio|pharma|clinical|gerontolog|anatom/i;
  const NON_HUMAN = /\b(?:rats?|mice|mouse|murine|canine|feline|dogs?|cats?|bovine|equine|porcine|zebrafish|veterinary|broilers?)\b/i;
  let busy = false;

  const day = () => (typeof logicalDay === 'function') ? logicalDay() : new Date().toISOString().slice(0, 10);
  const clean = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const store = () => (typeof S !== 'undefined' && S && S.mind && S.mind.litStudy) || null;
  const inHealth = () => HEALTH.test([...((S.studyUnits || []).map(u => u && [u.program, u.course].join(' '))), ...(((S.plan && S.plan.transcripts) || []).map(t => t && t.programName)),
    ...((S.cards || []).slice(-60).map(c => c && c.course)), (S.me && S.me.bg) || ''].join(' '));

  function topics(limit) {
    if (!window.SFTopics) return [];
    const out = [];
    for (const t of SFTopics.terms({ limit: 60 })) {
      if (BROAD.test(t.term) || t.weight < 0.08) continue;
      if (!t.term.includes(' ') && t.term.length < 5 && !/^[a-z]{3,4}$/.test(t.term)) continue;
      const words = t.term.split(' ');
      if (out.some(o => o.term.split(' ').some(w => words.includes(w)))) continue;
      // A lone word from one source is too thin to search on, unless it is a journal theme or was repeated.
      if (words.length === 1 && Object.keys(t.sources).length < 2 && (t.weight < 0.16 || t.term.length < 7)) continue;
      out.push(t);
      if (out.length >= (limit || 4)) break;
    }
    return out;
  }
  const signature = () => topics(4).map(t => t.term).join('|');

  function queryFor(term, wide) {
    const q = '"' + term.replace(/["\\]/g, '') + '"';
    const health = inHealth() ? ' AND (nursing OR patients OR clinical)' : '';
    return (wide ? `(TITLE:${q} OR ABSTRACT:${q})` : `TITLE:${q} AND PUB_TYPE:"review"`) + health + ' AND OPEN_ACCESS:y AND HAS_FT:y AND (LANG:eng OR LANG:fre)';
  }
  async function lookup(term, wide) {
    const url = `${API}?query=${encodeURIComponent(queryFor(term, wide))}&format=json&resultType=core&pageSize=12`;
    const r = await fetch(url, { credentials: 'omit' });
    if (!r.ok) throw new Error('Europe PMC ' + r.status);
    const d = await r.json();
    return (d && d.resultList && d.resultList.result) || [];
  }
  function rank(results, topic, year) {
    return results.filter(r => r && r.pmcid && r.title).map(r => {
      const title = clean(r.title).replace(/\.$/, ''), abs = clean(r.abstractText);
      const inTitle = title.toLowerCase().includes(topic.term);
      const fit = window.SFTopics ? SFTopics.score(title + ' ' + abs) : { score: 0, hits: [] };
      const titleFit = window.SFTopics ? SFTopics.score(title).score : 0;
      const age = Math.max(0, year - (+r.pubYear || year - 12));
      const cites = Math.min(1, Math.log10(1 + (+r.citedByCount || 0)) / 2.5);
      const value = fit.score * 0.4 + titleFit * 0.25 + (inTitle ? 0.15 : 0) + cites * 0.15 + Math.max(0, 1 - age / 15) * 0.05 - (NON_HUMAN.test(title) ? 0.5 : 0) - (/^(?:correction|erratum|retract)|protocol\b/i.test(title) ? 0.4 : 0);
      return { value, fit, r, title };
    }).sort((a, b) => b.value - a.value);
  }
  function toItem(row, topic) {
    const { r, fit, title } = row;
    const also = fit.hits.filter(h => h !== topic.term && !topic.term.includes(h) && !BROAD.test(h)).slice(0, 2);
    const fr = S.uiLang === 'fr';
    const authors = String(r.authorString || '').split(',')[0].replace(/\.$/, '').trim();
    const journal = clean(((r.journalInfo || {}).journal || {}).title);
    return {
      type: 'Research Paper', field: topic.term, title,
      author: [authors ? authors + (/,/.test(r.authorString || '') ? ' et al.' : '') : '', r.pubYear || ''].filter(Boolean).join(', '),
      source: journal || 'PMC', url: 'https://pmc.ncbi.nlm.nih.gov/articles/' + r.pmcid + '/',
      why: SFTopics.reason(topic) + '. ' + (also.length ? (fr ? 'Aborde aussi : ' : 'Also covers ') + also.join(', ') + '.' : ''),
      topic: topic.term
    };
  }

  async function refresh(force) {
    if (busy || typeof S === 'undefined' || !S || !S.mind || !window.SFTopics) return false;
    if (S.sec && (S.sec.lockdown || S.sec.fullFreeze)) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    busy = true;
    try {
      await SFTopics.indexDocs(6);
      const list = topics(4), sig = list.map(t => t.term).join('|');
      if (!list.length) return false;
      const saved = new Set((S.lib || []).filter(d => d && d.literature).map(d => d.url));
      const poor = new Set((S.mind.litRatings || []).filter(x => x && x.q <= 2).map(x => x.url));
      const prev = store(), shown = new Set(force && prev ? (prev.items || []).map(x => x.url) : []);
      const year = new Date().getFullYear(), used = new Set(), byTopic = [];
      let failed = 0;
      await Promise.all(list.map(async (topic, i) => {
        try {
          let rows = rank(await lookup(topic.term, false), topic, year);
          if (rows.length < 3) rows = rank(await lookup(topic.term, true), topic, year);
          byTopic[i] = rows.map(x => toItem(x, topic)).filter(it => !saved.has(it.url) && !poor.has(it.url));
        } catch (e) { failed++; byTopic[i] = []; }
      }));
      const items = [];
      const take = (rows, fresh) => {
        const it = rows.find(x => !used.has(x.url) && (!fresh || !shown.has(x.url)));
        if (it) { used.add(it.url); items.push(it); }
      };
      byTopic.forEach(rows => take(rows, true));
      for (let n = 0; items.length < 4 && n < 4; n++) byTopic.forEach(rows => { if (items.length < 4) take(rows, false); });
      if (failed === list.length) {
        S.mind.litStudy = Object.assign({ items: [] }, prev || {}, { triedAt: Date.now() });
        return false;
      }
      S.mind.litStudy = { d: day(), sig, at: Date.now(), triedAt: Date.now(), items };
      if (typeof save === 'function') save();
      return items.length > 0;
    } catch (e) {
      if (window.sfLogBgError) sfLogBgError('literature', e);
      return false;
    } finally { busy = false; }
  }

  // Called from the views: refresh once a day, or sooner when the topics themselves have moved.
  function ensure() {
    if (busy || !window.SFTopics || typeof S === 'undefined' || !S || !S.mind) return;
    const cur = store(), now = Date.now();
    if (cur && cur.triedAt && now - cur.triedAt < RETRY) return;
    if (cur && cur.d === day() && (now - cur.at < RECHECK || cur.sig === signature())) return;
    setTimeout(async () => { if (await refresh(false) && typeof renderBg === 'function' && !(typeof isTyping === 'function' && isTyping())) renderBg(); }, 60);
  }

  // Study picks first, then the nightly brief, then the built-in list, each ordered by how well it fits.
  function picks(bank, limit) {
    const brief = (S.mind && S.mind.brec && Array.isArray(S.mind.brec.items)) ? S.mind.brec.items : [];
    const study = (store() && store().items) || [];
    const fit = it => window.SFTopics ? SFTopics.score([it.title, it.why, it.field].join(' ')).score : 0;
    const byFit = arr => arr.map((it, i) => ({ it, i, v: fit(it) })).sort((a, b) => b.v - a.v || a.i - b.i);
    const haveTopics = !!(window.SFTopics && SFTopics.terms({ limit: 1 }).length);
    const isPaper = it => /paper|research|article/i.test(it.type || '');
    const all = (window.SFContentBank && SFContentBank.LITERATURE) || [];
    const today = (bank && bank.literature) || [];
    let rest = byFit(brief).map(x => x.it);
    // With topics known, a built-in paper is offered only when it matches one of them.
    if (haveTopics) rest = rest.concat(byFit(all.filter(isPaper)).filter(x => x.v > 0.15).map(x => x.it), today.filter(it => !isPaper(it)));
    else rest = brief.length ? rest : today;
    const seen = new Set(), out = [];
    study.concat(rest).forEach(it => {
      const k = it && (it.url || it.title);
      if (!k || seen.has(k)) return;
      seen.add(k); out.push(it);
    });
    return (out.length ? out : today).slice(0, limit || 6);
  }
  return { refresh, ensure, picks, topics, queryFor, isBusy: () => busy };
})();
