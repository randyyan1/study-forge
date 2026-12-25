// ==================== BACKGROUND RESEARCH & SEARCH ENGINE ====================
// Separate from SFBrain (decision/multimodal engine). Uses deep-research-pro-preview
// with web search grounding for Finance market research, Daily Passages, and Literature.
window.SFResearch = (() => {
  const RESEARCH_MODELS = ['deep-research-pro-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
  let busy = false, lastStatus = '';

  async function search(query, opts = {}) {
    if (typeof S !== 'undefined' && S && S.sec && (S.sec.lockdown || S.sec.fullFreeze)) {
      lastStatus = 'Paused during security lockdown.';
      throw new Error(lastStatus);
    }
    if (!hasAI()) {
      lastStatus = 'Configure Gemini or Ollama in Settings → AI & Voice.';
      throw new Error(lastStatus);
    }
    busy = true;
    lastStatus = 'Researching…';
    if (window.SFBus) SFBus.emit('research:status', { busy: true, query });
    try {
      const model = opts.model || RESEARCH_MODELS[0];
      const res = await askGemini(query, {
        json: !!opts.json,
        search: opts.search !== false,
        model,
        maxOut: opts.maxOut || 900,
        surface: opts.surface || ''
      });
      lastStatus = 'Updated ' + new Date().toLocaleTimeString();
      if (window.SFBus) SFBus.emit('research:done', { query, topic: opts.topic || 'general', data: res.data || res.text });
      return res;
    } catch (e) {
      lastStatus = 'Research failed: ' + (e.message || e);
      if (window.SFBus) SFBus.emit('research:error', { query, error: lastStatus });
      throw e;
    } finally {
      busy = false;
    }
  }

  async function researchInvestments(holdings = []) {
    const tickers = holdings.map(h => h.ticker).filter(Boolean).join(', ') || 'broad market ETFs (SPY, QQQ, XEQT, VFV)';
    const prompt = `Provide a concise, educational market overview and risk-aware research summary for: ${tickers}.
Include 1) Current macro trend / key drivers, 2) Practical diversification note for a student investor, 3) 3 educational watch-items.
Add a brief disclaimer that this is educational research, not personalized financial advice. Keep under 160 words.`;
    return search(prompt, { topic: 'finance', search: true, maxOut: 450, surface: 'finance' });
  }

  async function researchQuotes(holdings = []) {
    const tickers = holdings.map(h => h.ticker).filter(Boolean);
    if (!tickers.length) throw new Error('Add at least one holding ticker first.');
    const prompt = `Look up the latest approximate stock/ETF share prices in USD/CAD for: ${tickers.join(', ')}.
Return ONLY a JSON array: [{"ticker":"...","price":0,"note":"1-line note"}]`;
    return search(prompt, { topic: 'quotes', json: true, search: true, maxOut: 320 });
  }

  async function researchPapers(interests = ['Chemistry', 'Physics', 'Medicine', 'Nursing', 'Research']) {
    const topics = (Array.isArray(interests) ? interests : [interests]).filter(Boolean).join(', ') || 'Chemistry, Physics, Medicine, Nursing, Research';
    const prompt = `Find 4 high-impact recent or foundational open-access papers/reviews about: ${topics}.
Each one must be about at least one of those topics, and "why" must say which.
Use ONLY trusted domains (NIH, NHLBI, NIDDK, PMC article pages, Mayo Clinic, Nature, NEJM).
Each url must open that paper or article directly. Do not return search pages, ?term= queries, or homepages.
Return ONLY a JSON array: [{"type":"Research Paper","title":"","author":"","source":"","url":"https://...","why":"1 concise sentence"}]`;
    return search(prompt, { topic: 'literature', json: true, search: true, maxOut: 650 });
  }

  const PUBLIC_FINANCE_PAPERS = [
    {
      title: 'Portfolio Selection (Modern Portfolio Theory)',
      author: 'Harry Markowitz (1952)',
      source: 'Journal of Finance / JSTOR',
      url: 'https://www.jstor.org/stable/2975974',
      why: 'Shows why broad diversification across uncorrelated assets lowers portfolio volatility for a given expected return.'
    },
    {
      title: 'Common Risk Factors in the Returns on Stocks and Bonds',
      author: 'Eugene Fama & Kenneth French (1993)',
      source: 'Journal of Financial Economics / SSRN',
      url: 'https://papers.ssrn.com/sol3/papers.cfm?abstract_id=227731',
      why: 'Establishes market, size, and value risk premia that underpin low-cost global index ETF portfolios.'
    },
    {
      title: 'The Arithmetic of Active Management',
      author: 'William F. Sharpe (1991)',
      source: 'Financial Analysts Journal / Stanford',
      url: 'https://web.stanford.edu/~wfsharpe/art/active/active.htm',
      why: 'Proves mathematically that after fees, low-cost passive indexing outperforms the average active dollar.'
    },
    {
      title: 'Save More Tomorrow: Using Behavioral Economics to Increase Employee Saving',
      author: 'Richard H. Thaler & Shlomo Benartzi (2004)',
      source: 'Journal of Political Economy / UChicago',
      url: 'https://www.journals.uchicago.edu/doi/10.1086/380085',
      why: 'Demonstrates automatic percentage-based savings escalation outperforms willpower-based budgeting.'
    }
  ];

  function getRecommendations(fin) {
    const f = fin || (S && S.finance) || {};
    const catKeys = f.cats && typeof f.cats === 'object' ? Object.keys(f.cats).length : 0;
    const rev = `${+f.cash||0}|${+f.savingsSaved||0}|${+f.monthlyBudget||0}|${+f.spent||0}|${+f.invested||0}|${(f.holdings||[]).length}|${catKeys}|${String(f.researchNote||'').length}`;
    if (window.SFWorkload && SFWorkload.memo) {
      return SFWorkload.memo('research:recs', rev, () => getRecommendationsUncached(f));
    }
    return getRecommendationsUncached(f);
  }

  function getRecommendationsUncached(f) {
    const cash = Math.max(0, +f.cash || 0);
    const saved = Math.max(0, +f.savingsSaved || 0);
    const bud = Math.max(100, +f.monthlyBudget || 1500);
    const spent = Math.max(0, +f.spent || 0);
    const holdings = Array.isArray(f.holdings) ? f.holdings : [];
    const hVal = holdings.reduce((a, h) => a + (+h.shares || 0) * (+h.price || 0), 0);
    const invested = hVal > 0 ? hVal : Math.max(0, +f.invested || 0);
    const cats = f.cats && typeof f.cats === 'object' ? f.cats : {};

    // 1. Where to cut spending
    const cuts = [];
    const burnPct = Math.round((spent / bud) * 100);
    const sortedCats = Object.entries(cats).filter(([, v]) => +v > 0).sort((a, b) => b[1] - a[1]);
    if (burnPct > 85) {
      cuts.push(`Monthly spend is at ${burnPct}% ($${spent.toFixed(0)}/$${bud.toFixed(0)}). Cap discretionary outlays by ~$${Math.max(50, Math.round(spent - bud * 0.8)).toFixed(0)} to restore a 20% margin.`);
    } else if (burnPct > 0) {
      cuts.push(`Burn rate is ${burnPct}% ($${spent.toFixed(0)}/$${bud.toFixed(0)}). Automating $${Math.round(Math.max(50, (bud - spent) * 0.5))} directly into savings protects your surplus.`);
    } else {
      cuts.push(`Import a CSV statement in Budget & Cash or enter monthly spend to quantify exact category leaks.`);
    }
    if (sortedCats.length) {
      const [topCat, topAmt] = sortedCats[0];
      const trim = Math.round(topAmt * 0.15);
      cuts.push(`Top category: ${topCat} ($${Number(topAmt).toFixed(0)}). A realistic 15% reduction frees ~$${trim}/month ($${trim * 12}/year) for compounding.`);
    }
    if (cats.Food && cats.Food > bud * 0.25) {
      cuts.push(`Food exceeds 25% of monthly budget ($${Number(cats.Food).toFixed(0)}). Shifting 2 delivery meals/week to home prep typically saves $140–$220/month.`);
    }

    // 2. Where to invest & why
    const emergencyTarget = bud * 3;
    const invest = [];
    if (cash + saved < emergencyTarget) {
      const gap = Math.round(emergencyTarget - (cash + saved));
      invest.push(`Priority 1 — Emergency Cash Buffer: Hold 3 months of expenses (~$${emergencyTarget.toFixed(0)}) in a high-yield cash account or T-bill ETF before increasing equity risk (gap: $${gap}).`);
    } else {
      invest.push(`Emergency buffer funded ($${(cash + saved).toFixed(0)} ≥ 3-month floor of $${emergencyTarget.toFixed(0)}). Surplus cash can systematically compound in equities.`);
    }
    if (!holdings.length) {
      invest.push(`Core Diversified Anchor: Consider an all-in-one low-MER global equity ETF (e.g., XEQT/VEQT in CAD or VT/VOO+VXUS in USD) inside tax-advantaged accounts first (TFSA/RRSP or Roth/401k).`);
    } else {
      const topH = holdings.slice().sort((a, b) => (b.shares * b.price) - (a.shares * a.price))[0];
      const conc = invested > 0 ? Math.round(((topH.shares * topH.price) / invested) * 100) : 0;
      if (conc > 45 && holdings.length > 1) {
        invest.push(`Concentration Alert: ${topH.ticker} represents ${conc}% of tracked holdings. Direct new monthly contributions to underweight broad-market ETFs to lower single-asset variance.`);
      } else {
        invest.push(`Current portfolio holds ${holdings.length} position${holdings.length === 1 ? '' : 's'} totaling $${invested.toFixed(0)}. Rebalance quarterly using new contributions rather than taxable selling.`);
      }
    }
    invest.push(`Automated DCA: Schedule a fixed recurring transfer on payday so compounding is independent of market headlines. Educational synthesis — not personalized financial advice.`);

    return {
      updatedAt: (f.recommendations && f.recommendations.updatedAt) || new Date().toLocaleDateString('en-CA'),
      cuts,
      invest,
      papers: PUBLIC_FINANCE_PAPERS,
      aiSummary: f.researchNote || ''
    };
  }

  let _bgFinBusy = false;
  function finMaterialSig(f) {
    const bud = Math.max(100, +f.monthlyBudget || 1500);
    const burnBucket = Math.floor(((+f.spent || 0) / bud) / 0.15);
    const cats = Object.entries(f.cats || {}).sort((a, b) => b[1] - a[1]);
    const topCat = cats[0] ? `${cats[0][0]}:${Math.round((+cats[0][1] || 0) / 100)}` : 'none';
    const tickers = (Array.isArray(f.holdings) ? f.holdings : []).map(h => h.ticker).sort().join(',');
    return `${burnBucket}|${topCat}|${tickers}`;
  }
  async function refreshRecommendationsBg(force = false) {
    if (_bgFinBusy || !S) return;
    if (S.sec && (S.sec.lockdown || S.sec.fullFreeze)) return;
    S.finance = S.finance || {};
    const sig = finMaterialSig(S.finance);
    const cachedTs = (S.brain && S.brain.researchCache && S.brain.researchCache.finance && +S.brain.researchCache.finance.ts) || 0;
    const isStale = (Date.now() - cachedTs) > 24 * 3600 * 1000;
    const materialChanged = sig !== S.finance._lastFinSig;
    if (!force && !isStale && !materialChanged && S.finance._lastRecDay === today()) return;
    S.finance.recommendations = getRecommendations(S.finance);
    S.finance._lastRecDay = today();
    S.finance._lastFinSig = sig;
    if (!hasAI() || !navigator.onLine || (!force && !isStale && !materialChanged)) return;
    _bgFinBusy = true;
    try {
      const r = await researchInvestments(S.finance.holdings || []);
      if (r && r.text) {
        S.finance.researchNote = r.text;
        S.finance.recommendations = getRecommendations(S.finance);
        save();
        if (sec === 'finance' && sub === 'research' && typeof renderBg === 'function') renderBg();
      }
    } catch (_) {}
    _bgFinBusy = false;
  }

  // Feed completed research findings quietly into SFBrain context
  if (window.SFBus) {
    SFBus.on('research:done', payload => {
      if (!S || !payload) return;
      S.brain = S.brain || {};
      S.brain.researchCache = Object.assign({}, S.brain.researchCache || {}, {
        [payload.topic || 'general']: { ts: Date.now(), query: payload.query }
      });
    });
  }

  let _extReranker = null;
  function registerReranker(fn) {
    _extReranker = typeof fn === 'function' ? fn : null;
  }

  function ageLabelFromTs(ts) {
    const t = Number(ts) || 0;
    if (!t) return { ageMs: 0, ageLabel: 'Local', isStale: false };
    const ageMs = Math.max(0, Date.now() - t);
    const hrs = ageMs / 36e5;
    if (hrs < 6) return { ageMs, ageLabel: 'Fresh', isStale: false };
    if (hrs <= 24) return { ageMs, ageLabel: `${Math.round(hrs)}h`, isStale: false };
    return { ageMs, ageLabel: `Stale ${Math.floor(hrs / 24)}d`, isStale: true };
  }

  function expandDecisionQuery(rawQuery, ctx = {}) {
    const clean = String(rawQuery || '').trim();
    const qLow = clean.toLowerCase();
    const failureTagsUsed = (typeof window !== 'undefined' && window.SFBehavior && SFBehavior.getActiveFailureTags)
      ? SFBehavior.getActiveFailureTags(ctx.topic || '')
      : [];
    const priors = (typeof S !== 'undefined' && S && S.brain && S.brain.searchPriors) || {};
    let intentTag = 'evidence_synthesis';
    if (/fail|wrong|miss|trap|leech|error/.test(qLow) || failureTagsUsed.length) intentTag = 'error_remediation';
    else if (/before|prereq|order|depend|block/.test(qLow)) intentTag = 'prerequisite_audit';
    else if (/vs|compare|choose|tradeoff|risk|cost/.test(qLow)) intentTag = 'tradeoff_check';

    const angles = [
      { key: 'counterEvidence', label: 'counter-evidence', w: +priors.counterEvidence || 1.0 },
      { key: 'failureModes', label: 'failure modes', w: +priors.failureModes || 1.0 },
      { key: 'numericBounds', label: 'boundary thresholds', w: +priors.numericBounds || 1.0 },
      { key: 'prerequisites', label: 'switching friction & prerequisites', w: +priors.prerequisites || 1.0 },
      { key: 'journalBridge', label: 'journal and lived-context links', w: +priors.journalBridge || 1.05 },
      { key: 'crossSection', label: 'cross-section connections', w: +priors.crossSection || 1.0 }
    ].sort((a, b) => b.w - a.w).map(x => x.label);

    const tagHint = failureTagsUsed.length ? ` (${failureTagsUsed.join(', ')})` : '';
    const expandedQuery = `${clean} — check: ${angles.slice(0, 6).join('; ')}${tagHint}`.trim();
    return { query: clean, expandedQuery, intentTag, tradeoffAngles: angles, failureTagsUsed };
  }

  function detectContradictions(hits) {
    const POS_RE = /\b(increase|increases|elevate|elevates|rise|rises|activate|activates|improve|improves|higher|up)\b/i;
    const NEG_RE = /\b(decrease|decreases|lower|lowers|drop|drops|inhibit|inhibits|reduce|reduces|worse|down|block|blocks)\b/i;
    const NUM_RE = /(\d+(?:\.\d+)?)\s*(mmhg|mg|ml|%|min|hr|days|d|s|bpm|meq|mmol|g|kg)/gi;
    const STOP = new Set(['the','and','for','with','from','that','this','what','when','how','why','does','are','not','into','more','less']);
    const terms = s => [...new Set(String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 4 && !STOP.has(w)))];

    let conflictsCount = 0;
    const conflictPairs = [];
    for (let i = 0; i < Math.min(hits.length, 14); i++) {
      const a = hits[i];
      const ta = terms(a.title + ' ' + a.snippet);
      const aPos = POS_RE.test(a.snippet), aNeg = NEG_RE.test(a.snippet);
      const aNums = [...String(a.snippet || '').matchAll(NUM_RE)].map(m => ({ v: m[1], u: m[2].toLowerCase() }));

      for (let j = i + 1; j < Math.min(hits.length, 14); j++) {
        const b = hits[j];
        const tb = terms(b.title + ' ' + b.snippet);
        const shared = ta.filter(t => tb.includes(t));
        if (shared.length < 1) continue;
        const bPos = POS_RE.test(b.snippet), bNeg = NEG_RE.test(b.snippet);
        let reason = '';
        if ((aPos && !aNeg && bNeg && !bPos) || (aNeg && !aPos && bPos && !bNeg)) {
          reason = `Polarity conflict on “${shared[0]}”`;
        } else if (aNums.length) {
          const bNums = [...String(b.snippet || '').matchAll(NUM_RE)].map(m => ({ v: m[1], u: m[2].toLowerCase() }));
          const mismatch = aNums.find(x => bNums.some(y => y.u === x.u && y.v !== x.v));
          if (mismatch) reason = `Threshold mismatch (${mismatch.u}) on “${shared[0]}”`;
        }
        if (reason) {
          a.conflictFlag = true;
          b.conflictFlag = true;
          a.conflictDetail = reason;
          b.conflictDetail = reason;
          conflictsCount++;
          conflictPairs.push({ reason, aTitle: a.title, bTitle: b.title, unit: shared[0] });
          if (conflictPairs.length >= 6) return { conflictsCount, conflictPairs };
        }
      }
    }
    return { conflictsCount, conflictPairs };
  }

  function runDecisionSearch(rawQuery, ctx = {}) {
    const expansion = expandDecisionQuery(rawQuery, ctx);
    const LIT_STOP = new Set(['the','and','for','with','from','that','this','what','when','how','why','does','are','not','into','more','less','your','you','our','about','page','opens','itself','used','where','text','full','have','has','was','were','been','should','would','could','study','review','paper','article','research','works','assessment','notes','card','cards']);
    const queryToks = expansion.query.toLowerCase().replace(/[^a-z0-9à-ÿ\s]/g, ' ').split(/\s+/).filter(Boolean);
    const matchToks = queryToks.filter(w => w.length >= 3 && !LIT_STOP.has(w));
    const litToks = queryToks.filter(w => w.length >= 4 && !LIT_STOP.has(w));
    const tokenInHay = (hay, token) => {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp('(?:^|[^a-z0-9à-ÿ])' + escaped + '(?:$|[^a-z0-9à-ÿ])').test(hay);
    };
    const literatureFitsQuery = item => {
      if (!litToks.length) return false;
      const titleField = `${item.title || ''} ${item.field || ''}`.toLowerCase();
      const hay = `${titleField} ${item.why || ''}`.toLowerCase();
      const titleHits = litToks.filter(t => titleField.includes(t)).length;
      const hayHits = litToks.filter(t => hay.includes(t)).length;
      if (titleHits) return true;
      if (litToks.length === 1) return hayHits === 1;
      return hayHits >= 2;
    };
    const rawCandidates = [];
    const seenFp = new Set();

    const pushHit = (item) => {
      const title = String(item.title || 'Source').trim().slice(0, 96);
      const snippet = String(item.snippet || '').trim().slice(0, 220);
      const hay = `${title} ${snippet} ${item.topic || ''}`.toLowerCase();
      if (!matchToks.length) return;
      const overlap = matchToks.filter(t => tokenInHay(hay, t)).length / matchToks.length;
      if (overlap === 0 && !item.alwaysInclude) return;

      const fp = (typeof window !== 'undefined' && window.SFNoteEngine && SFNoteEngine.fingerprint)
        ? SFNoteEngine.fingerprint(title, snippet, item.sourceType)
        : `${item.sourceType}:${title.toLowerCase().slice(0, 32)}`;
      const isDup = seenFp.has(fp);
      seenFp.add(fp);

      const age = ageLabelFromTs(item.ts);
      const gapMatch = [];
      if (expansion.failureTagsUsed.includes('inversion') && /\b(increase|decrease|inhibit|activate|vs|contrast|not|unless)\b/i.test(snippet)) gapMatch.push('inversion');
      if (expansion.failureTagsUsed.includes('numeric_miss') && /\d/.test(snippet)) gapMatch.push('numeric_miss');
      if (expansion.failureTagsUsed.includes('cloze_gap') && /\{\{c\d+::/.test(item.raw || '')) gapMatch.push('cloze_gap');
      const weakBoost = item.isWeak ? 0.25 : 0;
      let score = (overlap + gapMatch.length * 0.22 + weakBoost + (item.priorityBoost || 0)) * (isDup ? 0.35 : 1.0) * (age.isStale ? 0.85 : 1.0);

      rawCandidates.push({
        id: item.id || ('hit_' + Math.random().toString(36).slice(2, 8)),
        title,
        snippet,
        sourceType: item.sourceType || 'Local',
        ageLabel: age.ageLabel,
        isStale: age.isStale,
        gapMatch,
        isDup,
        polarity: item.polarity || 'pro',
        conflictFlag: false,
        conflictDetail: '',
        url: item.url || '',
        score: Math.round(score * 1000) / 1000
      });
    };

    const st = typeof S !== 'undefined' && S ? S : {};
    // 1. Cards (mark leeches as counter-evidence/risk items)
    (st.cards || []).slice(-200).forEach(c => {
      const isWeak = !!(c.leech || (c.lapses || 0) >= 2);
      pushHit({
        id: c.id,
        title: String(c.front || '').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1'),
        snippet: String(c.back || ''),
        raw: c.front,
        topic: `${c.course || ''} ${c.unit || ''}`,
        sourceType: 'Card',
        isWeak,
        polarity: isWeak && /\b(fail\w*|wrong|miss(?:es|ed|ing)?|trap\w*|leech\w*|error\w*)\b/.test(String(expansion.query || '').toLowerCase()) ? 'con' : 'pro',
        ts: c.due || 0
      });
    });
    ((st.mind && st.mind.journal) || []).slice(-40).forEach(j => {
      pushHit({ id: j.id, title: 'Journal ' + (j.d || ''), snippet: j.txt || '', sourceType: 'Journal', polarity: 'pro', ts: j.ts || Date.now(), priorityBoost: 0.08 });
    });
    // 2. Local notes & documents
    (st.lib || []).slice(-100).forEach(d => {
      const hl = Array.isArray(d.hl) ? d.hl.map(h => h.txt).join(' · ') : '';
      pushHit({
        id: d.id,
        title: d.title || 'Note',
        snippet: hl || `${d.course || 'Notes'} · ${d.unit || ''} (${d.n || 1}p)`,
        topic: `${d.program || ''} ${d.course || ''} ${d.unit || ''}`,
        sourceType: 'Note',
        polarity: 'pro',
        ts: d.ts || Date.now()
      });
    });
    (st.docs || []).slice(-60).forEach(d => {
      pushHit({ id: d.id, title: d.title || 'Quick Note', snippet: d.body || '', sourceType: 'Note', polarity: 'pro', ts: d.ts || Date.now() });
    });
    // 3. Problems Q&A & Saved Concepts
    const probs = st.problems || {};
    (probs.qaDb || []).slice(0, 80).forEach(qa => {
      pushHit({
        id: qa.id,
        title: `${qa.track || 'Problems'}: ${qa.q || ''}`,
        snippet: qa.a || '',
        topic: `${qa.track || ''} ${qa.unit || ''}`,
        sourceType: 'Problems',
        isWeak: true,
        polarity: /\b(fail\w*|wrong|miss(?:es|ed|ing)?|trap\w*|leech\w*|error\w*)\b/.test(String(expansion.query || '').toLowerCase()) ? 'con' : 'pro',
        ts: qa.ts || Date.now()
      });
    });
    (probs.savedConcepts || []).slice(0, 60).forEach(sc => {
      pushHit({
        id: sc.id,
        title: `${sc.label || 'Concept'}: ${sc.unit || ''}`,
        snippet: sc.prompt + ' — ' + (sc.keyAns || sc.sol || ''),
        topic: `${sc.label || ''} ${sc.unit || ''}`,
        sourceType: 'Problems',
        polarity: 'pro',
        ts: sc.ts || Date.now()
      });
    });
    // 4. Research cache & public literature
    const rc = (st.brain && st.brain.researchCache) || {};
    Object.entries(rc).forEach(([k, v]) => {
      if (!v) return;
      pushHit({ title: `Cached Research: ${k}`, snippet: String(v.query || k), sourceType: 'Cache', ts: v.ts || 0, polarity: 'pro' });
    });
    if (/\b(financ\w*|invest\w*|budget\w*|portfolio\w*|etf|saving\w*|money|markets?)\b/i.test(expansion.query || '')) {
      PUBLIC_FINANCE_PAPERS.forEach(p => {
        pushHit({ title: p.title, snippet: p.why, sourceType: 'Literature', url: p.url, polarity: 'pro', ts: Date.now() });
      });
    }
    if (typeof window !== 'undefined' && window.SFContentBank && Array.isArray(SFContentBank.LITERATURE)) {
      SFContentBank.LITERATURE.forEach(l => {
        if (!literatureFitsQuery(l)) return;
        pushHit({ title: l.title, snippet: l.why, topic: l.field, sourceType: 'Literature', url: l.url, polarity: 'pro', ts: Date.now() });
      });
    }

    // Optional external/distilled reranker hook
    if (_extReranker && !(st.sec && (st.sec.lockdown || st.sec.fullFreeze))) {
      try {
        const rr = _extReranker(expansion.query, rawCandidates);
        if (Array.isArray(rr) && rr.length) {
          rr.forEach(item => {
            const h = rawCandidates.find(c => c.id === item.id);
            if (h && Number.isFinite(Number(item.score))) h.score = Math.round((h.score * 0.6 + Number(item.score) * 0.4) * 1000) / 1000;
          });
          if (typeof window !== 'undefined' && window.SFNeuralNet && SFNeuralNet.consumeExternalInference) {
            SFNeuralNet.consumeExternalInference({ modelTag: 'search-reranker' });
          }
        }
      } catch (err) {
        if (typeof window !== 'undefined' && window.sfLogBgError) window.sfLogBgError('reranker', err);
      }
    }

    rawCandidates.sort((a, b) => b.score - a.score);
    const hits = rawCandidates.slice(0, 24);
    const { conflictsCount, conflictPairs } = detectContradictions(hits);

    const pros = hits.filter(h => h.polarity === 'pro' && !h.conflictFlag).slice(0, 4);
    const cons = hits.filter(h => h.polarity === 'con' || h.conflictFlag).slice(0, 4);
    const unknowns = [];
    conflictPairs.forEach(cp => {
      unknowns.push({ title: cp.reason, snippet: `Compare “${cp.aTitle.slice(0, 42)}” vs “${cp.bTitle.slice(0, 42)}”`, sourceType: 'Conflict', ageLabel: 'Verify', conflictFlag: true });
    });
    const staleCount = hits.filter(h => h.isStale).length;
    if (staleCount > 0) {
      unknowns.push({ title: `${staleCount} stale cached source${staleCount === 1 ? '' : 's'}`, snippet: 'Re-verify thresholds older than 24h before committing.', sourceType: 'Cache', ageLabel: 'Stale >24h' });
    }
    if (pros.length < 2) {
      unknowns.push({ title: 'Limited supporting evidence', snippet: `Missing direct notes/cards covering “${expansion.query}”.`, sourceType: 'Gap', ageLabel: 'Missing' });
    }
    if (!cons.length) {
      unknowns.push({ title: 'No counter-evidence found yet', snippet: `Check angle: ${expansion.tradeoffAngles[0] || 'failure modes'}.`, sourceType: 'Check', ageLabel: 'Audit' });
    }

    const srcDiversity = new Set(hits.map(h => h.sourceType)).size;
    const evidenceCoverage = Math.round(Math.max(0, Math.min(1, (Math.min(4, hits.length) * 0.16 + Math.min(3, srcDiversity) * 0.12) - (staleCount > 0 ? 0.08 : 0))) * 100) / 100;
    const search_context = {
      query: expansion.query,
      intentTag: expansion.intentTag,
      failureTagsUsed: expansion.failureTagsUsed,
      evidenceCoverage,
      conflictsCount
    };
    if (typeof window !== 'undefined' && window.SFBehavior && SFBehavior.recordSearchRun) {
      SFBehavior.recordSearchRun(search_context, ctx.optionId || '');
    }
    return { expansion, hits, pros, cons, unknowns, evidenceCoverage, conflictsCount, search_context };
  }

  return {
    RESEARCH_MODELS,
    PUBLIC_FINANCE_PAPERS,
    search,
    researchInvestments,
    researchQuotes,
    researchPapers,
    getRecommendations,
    refreshRecommendationsBg,
    expandDecisionQuery,
    runDecisionSearch,
    registerReranker,
    isBusy: () => busy || _bgFinBusy,
    getStatus: () => lastStatus
  };
})();
