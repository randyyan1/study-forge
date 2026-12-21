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

  return {
    RESEARCH_MODELS,
    search,
    researchInvestments,
    isBusy: () => busy,
    getStatus: () => lastStatus
  };
})();
