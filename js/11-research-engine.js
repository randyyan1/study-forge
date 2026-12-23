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
        maxOut: opts.maxOut || 900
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
    return search(prompt, { topic: 'finance', search: true, maxOut: 450 });
  }

  async function researchQuotes(holdings = []) {
    const tickers = holdings.map(h => h.ticker).filter(Boolean);
    if (!tickers.length) throw new Error('Add at least one holding ticker first.');
    const prompt = `Look up the latest approximate stock/ETF share prices in USD/CAD for: ${tickers.join(', ')}.
Return ONLY a JSON array: [{"ticker":"...","price":0,"note":"1-line note"}]`;
    return search(prompt, { topic: 'quotes', json: true, search: true, maxOut: 320 });
  }

  async function researchPapers(interests = ['Chemistry', 'Physics', 'Medicine', 'Nursing', 'Research']) {
    const topics = interests.filter(Boolean).join(', ') || 'Chemistry, Physics, Medicine, Nursing, Research';
    const prompt = `Find 4 high-impact recent or foundational open-access papers/reviews across: ${topics}.
Use ONLY trusted domains (PubMed, NIH/PMC, Mayo Clinic, Nature, NEJM, ACS, APS).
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

  return {
    RESEARCH_MODELS,
    PUBLIC_FINANCE_PAPERS,
    search,
    researchInvestments,
    researchQuotes,
    researchPapers,
    getRecommendations,
    refreshRecommendationsBg,
    isBusy: () => busy || _bgFinBusy,
    getStatus: () => lastStatus
  };
})();
