// ==================== BACKGROUND RESEARCH & SEARCH ENGINE ====================
// Separate from SFBrain (decision/multimodal engine). Uses deep-research-pro-preview
// with web search grounding for Finance market research, Daily Passages, and Literature.
window.SFResearch = (() => {
  const RESEARCH_MODELS = ['deep-research-pro-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
  let busy = false, lastStatus = '';

  async function search(query, opts = {}) {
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
    search,
    researchInvestments,
    researchQuotes,
    researchPapers,
    isBusy: () => busy,
    getStatus: () => lastStatus
  };
})();
