// ==================== NATIVE MULTI-ANGLE NOTES-TO-CARDS ENGINE & ADAPTIVE USER MATRIX ====================
// Zero-API local algorithm combining:
// 1. Wozniak / SuperMemo 20 Minimum-Information & Atomic Recall rules
// 2. Rhetorical Structure Theory (RST) discourse markers (cause, condition, inhibition, prerequisite, sequence)
// 3. Multi-Angle Proposition Interrogation: IF, IF NOT, BEFORE IF, AFTER IF, PICTURE/DIAGRAM CLOZE, CONNECTIONS
// 4. Online Self-Improving User Matrix (S.brain.cardGenMatrix) updated from cards the user creates, edits, imports & rates
window.SFNoteEngine = (() => {
  const STOP = new Set([
    'the','and','for','with','that','from','are','this','into','than','then','when','where','which','while',
    'have','has','had','been','being','will','would','could','should','their','there','these','those','also',
    'both','each','such','only','more','most','very','over','under','upon','about','after','before','because',
    'thus','therefore','however','between','within','without','through','during','using','used','causes','cause',
    'leads','lead','results','result','requires','require','prevents','prevent','inhibits','inhibit','blocks'
  ]);

  const DEFAULT_ANGLES = {
    if_cond: 1.0,
    if_not: 1.0,
    before_if: 0.9,
    after_if: 0.95,
    visual_cloze: 1.0,
    connection: 0.85
  };

  function defaultMatrix() {
    return {
      samples: 0,
      clozeRatio: 0.25,
      ioRatio: 0.08,
      avgFrontWords: 11,
      avgBackWords: 14,
      preferredAlign: 'center',
      alignCounts: { center: 1, left: 0 },
      angleWeights: Object.assign({}, DEFAULT_ANGLES),
      stemCounts: {},
      termFreq: {}
    };
  }

  function ensureMatrix() {
    if (!S.brain || typeof S.brain !== 'object') S.brain = { policy: {}, brief: null, proposals: [], appliedEvo: [] };
    const m = S.brain.cardGenMatrix;
    if (!m || typeof m !== 'object') {
      S.brain.cardGenMatrix = defaultMatrix();
      if (Array.isArray(S.cards) && S.cards.length) {
        S.cards.slice(-120).forEach(c => observeUserCard(c, 'bootstrap', true));
      }
      return S.brain.cardGenMatrix;
    }
    m.angleWeights = Object.assign({}, DEFAULT_ANGLES, m.angleWeights || {});
    m.alignCounts = Object.assign({ center: 1, left: 0 }, m.alignCounts || {});
    m.stemCounts = m.stemCounts && typeof m.stemCounts === 'object' ? m.stemCounts : {};
    m.termFreq = m.termFreq && typeof m.termFreq === 'object' ? m.termFreq : {};
    if (!Number.isFinite(+m.samples)) m.samples = 0;
    if (!Number.isFinite(+m.clozeRatio)) m.clozeRatio = 0.25;
    if (!Number.isFinite(+m.ioRatio)) m.ioRatio = 0.08;
    if (!Number.isFinite(+m.avgFrontWords)) m.avgFrontWords = 11;
    if (!Number.isFinite(+m.avgBackWords)) m.avgBackWords = 14;
    if (m.preferredAlign !== 'left') m.preferredAlign = 'center';
    return m;
  }

  function wordCount(s) {
    const t = String(s || '').trim();
    return t ? t.split(/\s+/).length : 0;
  }

  function extractEntities(text, limit = 6) {
    const raw = String(text || '').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1');
    const toks = raw.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9\-]{2,}/g) || [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const w = toks[i];
      const lw = w.toLowerCase();
      if (STOP.has(lw) || seen.has(lw)) continue;
      seen.add(lw);
      out.push(w);
      if (out.length >= limit) break;
    }
    return out;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function observeUserCard(card, source = 'add', silent = false) {
    if (!card || typeof card !== 'object') return null;
    const m = silent && S.brain && S.brain.cardGenMatrix ? S.brain.cardGenMatrix : ensureMatrix();
    const alpha = m.samples < 5 ? 0.35 : 0.14;
    const front = String(card.front || '');
    const back = String(card.back || '');
    const isCloze = /\{\{c\d+::/i.test(front);
    const isIo = !!(card.io && card.io.img);
    const fw = clamp(wordCount(front), 2, 48);
    const bw = clamp(wordCount(back), 1, 64);

    m.samples += 1;
    m.clozeRatio = clamp(m.clozeRatio * (1 - alpha) + (isCloze ? 1 : 0) * alpha, 0.05, 0.85);
    m.ioRatio = clamp(m.ioRatio * (1 - alpha) + (isIo ? 1 : 0) * alpha, 0.02, 0.6);
    m.avgFrontWords = Math.round((m.avgFrontWords * (1 - alpha) + fw * alpha) * 10) / 10;
    m.avgBackWords = Math.round((m.avgBackWords * (1 - alpha) + bw * alpha) * 10) / 10;

    if (card.align === 'left') m.alignCounts.left = (m.alignCounts.left || 0) + 1;
    else m.alignCounts.center = (m.alignCounts.center || 0) + 1;
    m.preferredAlign = m.alignCounts.left > m.alignCounts.center ? 'left' : 'center';

    const stem = front.trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase().replace(/[^a-zà-ÿ ]/g, '').trim();
    if (stem.length >= 2) {
      m.stemCounts[stem] = (m.stemCounts[stem] || 0) + 1;
      const sk = Object.keys(m.stemCounts);
      if (sk.length > 40) {
        sk.sort((a, b) => m.stemCounts[a] - m.stemCounts[b]).slice(0, sk.length - 40).forEach(k => delete m.stemCounts[k]);
      }
    }

    extractEntities(front + ' ' + back, 4).forEach(ent => {
      const k = ent.toLowerCase();
      m.termFreq[k] = (m.termFreq[k] || 0) + 1;
    });
    const tk = Object.keys(m.termFreq);
    if (tk.length > 80) {
      tk.sort((a, b) => m.termFreq[a] - m.termFreq[b]).slice(0, tk.length - 80).forEach(k => delete m.termFreq[k]);
    }

    // Reinforce angle weight when user explicitly creates/edits matching style
    if (source === 'io' || isIo) m.angleWeights.visual_cloze = clamp(m.angleWeights.visual_cloze + 0.06, 0.4, 2.0);
    if (/\bif not\b|\bwithout\b|\babsent\b|\bdeficien|\binhibit|\bblock/i.test(front)) {
      m.angleWeights.if_not = clamp(m.angleWeights.if_not + 0.05, 0.4, 2.0);
    } else if (/\bbefore\b|\bprerequisite\b|\bprior\b|\bupstream/i.test(front)) {
      m.angleWeights.before_if = clamp(m.angleWeights.before_if + 0.05, 0.4, 2.0);
    } else if (/\bafter\b|\bnext\b|\bdownstream\b|\bconsequence/i.test(front)) {
      m.angleWeights.after_if = clamp(m.angleWeights.after_if + 0.05, 0.4, 2.0);
    } else if (/\bif\b|\bwhen\b/i.test(front)) {
      m.angleWeights.if_cond = clamp(m.angleWeights.if_cond + 0.05, 0.4, 2.0);
    } else if (/\bconnect|\blink|\brelate|\bcompare|\bdiffer/i.test(front)) {
      m.angleWeights.connection = clamp(m.angleWeights.connection + 0.05, 0.4, 2.0);
    }
    if (!silent && window.SFBus && SFBus.emitLight) {
      SFBus.emitLight('genmatrix:updated', { source, clozeRatio: m.clozeRatio, samples: m.samples });
    }
    return m;
  }

  function observeReviewOutcome(card, q, secSpent) {
    if (!card || !card.genAngle) return;
    const m = ensureMatrix();
    const ang = card.genAngle;
    if (!Number.isFinite(m.angleWeights[ang])) return;
    // Reward angles that create crisp recall (Good/Easy fast) or expose useful gaps (Again/Hard slightly boosts)
    const fast = Number(secSpent) > 0 && Number(secSpent) <= 8;
    const delta = q === 0 ? 0.04 : q === 1 ? 0.02 : (q === 2 && fast ? 0.01 : q === 3 ? -0.02 : 0);
    m.angleWeights[ang] = Math.round(clamp(m.angleWeights[ang] + delta, 0.45, 2.0) * 100) / 100;
    if (window.SFBus && SFBus.emitLight) {
      SFBus.emitLight('genmatrix:updated', { angle: ang, q, samples: m.samples });
    }
  }

  function rateGeneratedCard(card, rating, repeats = 1) {
    if (!card || !card.genAngle || !['good','bad'].includes(rating)) return false;
    const m = ensureMatrix(), ang = card.genAngle;
    const hasAngle=Number.isFinite(m.angleWeights[ang]);
    const n = Math.max(1, Math.min(3, Math.round(+repeats || 1)));
    if (hasAngle) {
      const delta = (rating === 'good' ? 0.04 : -0.06) * n;
      m.angleWeights[ang] = Math.round(clamp(m.angleWeights[ang] + delta, 0.4, 2) * 100) / 100;
    }
    if (rating === 'good') for (let i=0;i<n;i++) observeUserCard(card, 'matrix-feedback', true);
    else m.negativeFeedback = (m.negativeFeedback || 0) + n;
    if (window.SFBus && SFBus.emitLight) SFBus.emitLight('genmatrix:updated', { angle: ang, rating, feedbackCount:n, samples: m.samples });
    return true;
  }

  function shorten(s, maxWords) {
    const clean = String(s || '').replace(/\s+/g, ' ').trim();
    const words = clean.split(' ');
    if (words.length <= maxWords) return clean;
    return words.slice(0, maxWords).join(' ').replace(/[,;:]+$/, '') + '…';
  }

  function splitSentences(rawText) {
    const norm = String(rawText || '')
      .replace(/\r\n/g, '\n')
      .replace(/\b(e\.g|i\.e|vs|Dr|Mr|Mrs|Ms|Fig|Eq|St|approx|cf)\./gi, '$1__DOT__');
    const lines = norm.split(/\n+/).map(x => x.trim()).filter(Boolean);
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (/^#{1,4}\s+/.test(ln) || ln.endsWith(':')) {
        out.push(ln.replace(/__DOT__/g, '.'));
        continue;
      }
      const parts = ln.split(/(?<=[.!?])\s+(?=[A-Z0-9!\[<])/);
      for (let j = 0; j < parts.length; j++) {
        const s = parts[j].replace(/__DOT__/g, '.').trim();
        if (s.length >= 14) out.push(s);
      }
    }
    return out;
  }

  function parsePropositions(rawText) {
    const lines = splitSentences(rawText);
    const props = [];
    let topic = 'General';
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      if (/^#{1,4}\s+/.test(raw)) {
        topic = raw.replace(/^#{1,4}\s+/, '').trim() || topic;
        continue;
      }
      if (raw.length < 70 && raw.endsWith(':') && !/\b(fig|figure|diagram|image|table)\b/i.test(raw)) {
        topic = raw.slice(0, -1).trim() || topic;
        continue;
      }
      // Detect inline Markdown or HTML image tags
      const mdImg = raw.match(/!\[([^\]]*)\]\(([^)]+)\)/);
      const htmlImg = raw.match(/<img[^>]+alt=["']([^"']*)["'][^>]*src=["']([^"']+)["']|<img[^>]+src=["']([^"']+)["']/i);
      const figMatch = raw.match(/^(?:fig(?:ure)?|diagram|image|chart|picture|slide\s+visual)\s*[\d.:–-]*\s*(.+)$/i);
      const arrowPath = raw.includes('->') || raw.includes('→');

      let isVisual = false, imgSrc = '', visualLabels = [];
      if (mdImg) {
        isVisual = true;
        imgSrc = mdImg[2].trim();
        if (mdImg[1]) visualLabels.push(...mdImg[1].split(/[,;|/]+/).map(x => x.trim()).filter(Boolean));
      } else if (htmlImg) {
        isVisual = true;
        imgSrc = (htmlImg[2] || htmlImg[3] || '').trim();
        if (htmlImg[1]) visualLabels.push(...htmlImg[1].split(/[,;|/]+/).map(x => x.trim()).filter(Boolean));
      } else if (figMatch) {
        isVisual = true;
        visualLabels.push(...figMatch[1].split(/[,;|→]|->/).map(x => x.trim()).filter(x => x.length >= 2).slice(0, 6));
      } else if (arrowPath) {
        isVisual = true;
        visualLabels.push(...raw.split(/\s*(?:->|→)\s*/).map(x => x.trim()).filter(x => x.length >= 2).slice(0, 6));
      }

      // Extract RST discourse slots: condition (IF), negation (IF NOT), prerequisite (BEFORE IF), consequence (AFTER IF)
      let condClause = '', anchor = '', mechanism = '', beforeClause = '', afterClause = '', negOutcome = '';

      const mIf = raw.match(/\b(?:if|when|whenever|assuming|suppose|given that)\s+([^,;]+)[,;]\s*(.+)/i);
      const mUnless = raw.match(/\b(.+?)\s+\b(?:unless|except when|without)\s+(.+)/i);
      const mBefore = raw.match(/\b(?:before|prior to|requires|prerequisite for|first)\s+([^,;]+)[,;]\s*(.+)/i);
      const mAfter = raw.match(/\b(.+?)\s+(?:therefore|thus|consequently|leading to|leads to|results in|causing|causes|triggers|then|subsequently)\s+(.+)/i);
      const mColon = raw.match(/^([^:]{3,60}):\s*(.+)$/);

      if (mIf) {
        condClause = mIf[1].trim();
        mechanism = mIf[2].trim().replace(/\.$/, '');
        anchor = condClause;
      } else if (mUnless) {
        mechanism = mUnless[1].trim();
        negOutcome = mUnless[2].trim().replace(/\.$/, '');
        condClause = negOutcome;
        anchor = negOutcome;
      } else if (mBefore) {
        beforeClause = mBefore[1].trim();
        mechanism = mBefore[2].trim().replace(/\.$/, '');
        condClause = beforeClause;
        anchor = beforeClause;
      } else if (mAfter) {
        condClause = mAfter[1].trim();
        afterClause = mAfter[2].trim().replace(/\.$/, '');
        anchor = condClause;
        mechanism = afterClause;
      } else if (mColon) {
        anchor = mColon[1].trim();
        condClause = anchor;
        mechanism = mColon[2].trim().replace(/\.$/, '');
      } else {
        const ents = extractEntities(raw, 4);
        anchor = ents[0] || shorten(raw, 5);
        condClause = anchor;
        mechanism = raw.replace(/\.$/, '');
      }

      if (!negOutcome) {
        if (/\b(?:inhibits?|blocks?|prevents?|decreases?|reduces?|suppresses?|lowers?)\b/i.test(mechanism)) {
          negOutcome = `Loss of inhibition / unopposed ${shorten(mechanism.replace(/\b(?:inhibits?|blocks?|prevents?|decreases?|reduces?|suppresses?|lowers?)\b/i, '').trim() || anchor, 10)}`;
        } else if (/\b(?:increases?|activates?|promotes?|stimulates?|elevates?|drives?|triggers?)\b/i.test(mechanism)) {
          negOutcome = `Failure to trigger / decrease in ${shorten(mechanism.replace(/\b(?:increases?|activates?|promotes?|stimulates?|elevates?|drives?|triggers?)\b/i, '').trim() || anchor, 10)}`;
        } else {
          negOutcome = `Absent or impaired: ${shorten(mechanism, 12)}`;
        }
      }

      props.push({
        topic,
        raw,
        anchor: shorten(anchor, 10),
        mechanism: mechanism || raw,
        condClause: shorten(condClause || anchor, 12),
        negOutcome,
        beforeClause: beforeClause ? shorten(beforeClause, 14) : '',
        afterClause: afterClause ? shorten(afterClause, 14) : '',
        entities: extractEntities(raw, 6),
        isVisual,
        visualLabels,
        imgSrc
      });
    }

    // Link sequential propositions to fill missing upstream (BEFORE IF) and downstream (AFTER IF) context
    for (let i = 0; i < props.length; i++) {
      if (!props[i].beforeClause && i > 0) {
        props[i].beforeClause = shorten(props[i - 1].anchor + ' (' + props[i - 1].mechanism + ')', 14);
      }
      if (!props[i].afterClause && i < props.length - 1) {
        props[i].afterClause = shorten(props[i + 1].anchor + ' → ' + props[i + 1].mechanism, 14);
      }
    }
    return props;
  }

  function buildClozeText(text, target) {
    const cleanTarget = String(target || '').trim();
    if (!cleanTarget || cleanTarget.length < 3) return '';
    const idx = text.toLowerCase().indexOf(cleanTarget.toLowerCase());
    if (idx < 0) return '';
    const exact = text.slice(idx, idx + cleanTarget.length);
    return text.slice(0, idx) + `{{c1::${exact}}}` + text.slice(idx + cleanTarget.length);
  }

  function fingerprint(front, back, angle) {
    const clean = s => String(s || '')
      .replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1')
      .toLowerCase()
      .replace(/[^a-z0-9à-ÿ\s]+/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 3 && !STOP.has(w))
      .slice(0, 10)
      .join('_');
    return `${String(angle || 'gen')}:${clean(front)}:${clean(back).slice(0, 32)}`;
  }

  function hasDuplicateFingerprint(fp, course) {
    if (!fp || typeof S === 'undefined' || !Array.isArray(S.cards)) return false;
    const ck = String(course || '').toLowerCase();
    return S.cards.some(c => {
      if (!c) return false;
      if (ck && String(c.course || c.deck || '').toLowerCase() !== ck) return false;
      const cfp = c.promptFp || fingerprint(c.front, c.back, c.genAngle || 'gen');
      return cfp === fp;
    });
  }

  function validateCandidateMatrixOnRecentOutcomes(candWeights) {
    const cards = (typeof S !== 'undefined' && Array.isArray(S.cards)) ? S.cards : [];
    const cur = ensureMatrix().angleWeights;
    const sample = cards.filter(c => c && c.genAngle && ((Array.isArray(c.confHist) && c.confHist.length) || +c.avgSec > 0)).slice(-80);
    if (sample.length < 4) return 0; // neutral pass on cold start
    let curScore = 0, candScore = 0;
    sample.forEach(c => {
      const lastQ = (c.confHist && c.confHist.length) ? (+c.confHist[c.confHist.length - 1].q || 0) : 2;
      const need = (lastQ === 0 ? 1.0 : lastQ === 1 ? 0.55 : +c.avgSec >= 12 ? 0.35 : -0.2);
      curScore += need * (cur[c.genAngle] || 1.0);
      candScore += need * (candWeights[c.genAngle] || 1.0);
    });
    return (candScore - curScore) / sample.length;
  }

  function reweightFromDiagnostics(tags, source = 'diagnostic') {
    const list = Array.isArray(tags) ? tags : [];
    if (!list.length) return { promoted: false, weights: ensureMatrix().angleWeights };
    const m = ensureMatrix();
    const cand = Object.assign({}, m.angleWeights);
    const alpha = source === 'manual' ? 0.16 : 0.08;
    list.forEach(tag => {
      if (tag === 'inversion') {
        cand.if_not = clamp((cand.if_not || 1) + alpha * 1.4, 0.4, 2.5);
        cand.before_if = clamp((cand.before_if || 1) + alpha * 0.6, 0.4, 2.5);
        cand.after_if = clamp((cand.after_if || 1) + alpha * 0.6, 0.4, 2.5);
      } else if (tag === 'numeric_miss') {
        cand.if_cond = clamp((cand.if_cond || 1) + alpha * 1.2, 0.4, 2.5);
      } else if (tag === 'cloze_gap') {
        cand.visual_cloze = clamp((cand.visual_cloze || 1) + alpha * 1.0, 0.4, 2.5);
      } else if (tag === 'omission') {
        cand.connection = clamp((cand.connection || 1) + alpha * 0.8, 0.4, 2.5);
      }
    });
    Object.keys(cand).forEach(k => { cand[k] = Math.round(clamp(cand[k], 0.4, 2.5) * 100) / 100; });
    // Shadow validation gate: never promote a regression against recent review outcomes
    const delta = validateCandidateMatrixOnRecentOutcomes(cand);
    if (delta < -0.01) {
      return { promoted: false, delta, weights: m.angleWeights };
    }
    m.angleWeights = cand;
    if (typeof save === 'function') save();
    return { promoted: true, delta, weights: m.angleWeights };
  }

  function queueMinimalPairCard(card, diag = {}) {
    if (!card || !card.back) return null;
    const inv = Array.isArray(diag.inversions) ? diag.inversions : [];
    const nums = Array.isArray(diag.missedNums) ? diag.missedNums : [];
    if (!inv.length && !nums.length) return null;
    const trap = inv.length ? inv[0] : `exact value (${nums.slice(0, 2).join(', ')})`;
    const cleanF = String(card.front || '').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1').trim().slice(0, 120);
    const front = inv.length
      ? `Which direction holds true for “${cleanF}” (${trap})?`
      : `What exact value(s) apply to “${cleanF}”?`;
    const back = inv.length
      ? `${card.back} (Watch out for ${trap} inversion.)`
      : `Exact value(s): ${nums.join(', ')}\n${card.back}`;
    const fp = fingerprint(front, back, inv.length ? 'if_not' : 'if_cond');
    const cr = card.course || card.deck || 'General';
    if (hasDuplicateFingerprint(fp, cr)) return null;
    if (typeof addCard !== 'function') return null;
    addCard(front, back, cr);
    const nc = S.cards[S.cards.length - 1];
    nc.program = card.program || 'General';
    nc.year = card.year || 'Year 1';
    nc.course = cr;
    nc.unit = card.unit || 'Unit 1';
    nc.align = card.align || 'center';
    nc.genAngle = inv.length ? 'if_not' : 'if_cond';
    nc.sourceDocId = 'contrast:' + (card.id || '');
    nc.promptFp = fp;
    if (typeof save === 'function') save();
    if (window.SFBus && SFBus.emitLight) SFBus.emitLight('cards:changed', { source: 'contrast', deck: cr, count: 1 });
    return nc;
  }

  function synthesizeConceptGapCards(cluster, meta = {}) {
    if (!Array.isArray(cluster) || cluster.length < 2 || typeof addCard !== 'function') return [];
    const made = [];
    const trackLabel = (meta && meta.label) || cluster[0].label || cluster[0].track || 'Problems';
    const unit = cluster[0].unit || 'General';
    cluster.slice(0, 2).forEach(qa => {
      if (!qa || !qa.q || !qa.a) return;
      const front = `${String(qa.q).trim().slice(0, 180)}`;
      const back = String(qa.a).trim().slice(0, 320);
      const fp = fingerprint(front, back, 'connection');
      if (hasDuplicateFingerprint(fp, trackLabel)) return;
      addCard(front, back, trackLabel);
      const nc = S.cards[S.cards.length - 1];
      nc.program = 'Problems';
      nc.year = 'Concept Gaps';
      nc.course = trackLabel;
      nc.unit = unit;
      nc.genAngle = 'connection';
      nc.sourceDocId = `qa:${qa.track || trackLabel}:${unit}`;
      nc.promptFp = fp;
      made.push(nc);
    });
    if (made.length) {
      if (typeof save === 'function') save();
      if (window.SFBus && SFBus.emitLight) SFBus.emitLight('cards:changed', { source: 'qa-cluster', deck: trackLabel, count: made.length });
    }
    return made;
  }

  function generateFromText(rawText, opts = {}) {
    const m = ensureMatrix();
    const nnMod = (typeof window !== 'undefined' && window.SFNeuralNet && SFNeuralNet.isEnabled && SFNeuralNet.isEnabled() && SFNeuralNet.getGenMatrixModulation)
      ? SFNeuralNet.getGenMatrixModulation()
      : null;
    const fat = (typeof window !== 'undefined' && window.SFBehavior && SFBehavior.getSessionFatigue)
      ? SFBehavior.getSessionFatigue().fatigueIndex
      : 0;
    const personaDeep = (typeof window !== 'undefined' && window.SFNeuralNet && SFNeuralNet.ensureNet)
      ? (+SFNeuralNet.ensureNet().persona.deepVsSprint || 0)
      : 0;
    const isSprint = personaDeep < -0.15 || fat > 0.45;
    const isDeep = personaDeep > 0.2 && fat < 0.3;
    const granBackScale = isSprint ? 0.78 : isDeep ? 1.22 : 1.0;
    const clozeBoost = isSprint ? 0.1 : 0;
    const effClozeRatio = clamp(m.clozeRatio + (nnMod ? nnMod.targetClozeShift : 0) + clozeBoost, 0.05, 0.85);
    const effBackWords = clamp(m.avgBackWords * (nnMod ? nnMod.targetBackScale : 1) * granBackScale, 6, 42);
    const effAngleW = ang => (m.angleWeights && m.angleWeights[ang] ? m.angleWeights[ang] : 1.0) * (nnMod && nnMod.angleMultipliers && nnMod.angleMultipliers[ang] ? nnMod.angleMultipliers[ang] : 1.0);
    const course = String(opts.course || 'General').trim() || 'General';
    const unit = String(opts.unit || 'Unit 1').trim() || 'Unit 1';
    const maxCards = clamp(Math.round((+opts.maxCards || 24) * (isSprint ? 0.8 : isDeep ? 1.2 : 1.0)), 4, 80);
    const props = parsePropositions(rawText);
    const candidates = [];
    const seen = new Set();

    const pushCand = (front, back, angle, extra) => {
      const f = String(front || '').trim();
      const b = String(back || '').trim();
      if (!f || !b) return;
      const key = f.toLowerCase().replace(/\s+/g, ' ');
      if (seen.has(key)) return;
      seen.add(key);
      const w = effAngleW(angle);
      candidates.push(Object.assign({
        front: f,
        back: shorten(b, Math.max(10, Math.round(effBackWords * 2.2))),
        angle,
        score: w,
        align: m.preferredAlign
      }, extra || {}));
    };

    const existingTerms = (opts.existingCards || []).slice(-40).map(c => ({
      front: c.front || '',
      entities: extractEntities((c.front || '') + ' ' + (c.back || ''), 3)
    }));

    // Track entity index across propositions for Connections
    const entityMap = {};
    props.forEach((p, idx) => {
      p.entities.forEach(ent => {
        const k = ent.toLowerCase();
        if (!entityMap[k]) entityMap[k] = [];
        entityMap[k].push(idx);
      });
    });

    props.forEach((p, idx) => {
      const label = p.condClause || p.anchor;
      const isColonDef = /^[^:]{3,60}:\s+.+/.test(p.raw);
      const hasExplicitIf = /\b(?:if|when|whenever|assuming|suppose|given that)\b/i.test(p.raw);

      // 1. Direct condition / definition / natural cloze
      if (effClozeRatio >= 0.35 && p.entities.length >= 2 && idx % 2 === 0) {
        const cz = buildClozeText(p.raw, p.entities[p.entities.length - 1]);
        if (cz) pushCand(cz, p.entities[p.entities.length - 1], 'if_cond');
        else pushCand(hasExplicitIf ? `What happens when ${label}?` : `What is ${p.anchor}?`, p.mechanism, 'if_cond');
      } else if (isColonDef) {
        pushCand(`What is ${p.anchor}?`, p.mechanism, 'if_cond');
      } else if (hasExplicitIf) {
        pushCand(`What happens when ${label}?`, p.mechanism, 'if_cond');
      } else {
        pushCand(`What is the role or mechanism of ${p.anchor}?`, p.mechanism, 'if_cond');
      }

      // 2. Counterfactual / negation / consequence of loss
      pushCand(`What happens if ${label} is absent or impaired?`, p.negOutcome, 'if_not');

      // 3. Upstream prerequisite
      if (p.beforeClause) {
        pushCand(`What precedes or triggers ${p.anchor}?`, p.beforeClause, 'before_if');
      }

      // 4. Downstream consequence
      if (p.afterClause) {
        pushCand(`What does ${p.anchor} lead to downstream?`, p.afterClause, 'after_if');
      }

      // 5. Visual / diagram cloze
      if (p.isVisual && p.visualLabels.length) {
        p.visualLabels.slice(0, 3).forEach((vl, li) => {
          const others = p.visualLabels.filter((_, j) => j !== li).slice(0, 3).join(' · ');
          pushCand(
            `${p.topic}: {{c1::${vl}::label ${li + 1}}}${others ? ' (' + others + ')' : ''}`,
            vl,
            'visual_cloze',
            p.imgSrc ? { imgSrc: p.imgSrc, maskIdx: li, maskCount: Math.min(4, p.visualLabels.length) } : null
          );
        });
      }

      // 6. Connections (cross-proposition & cross-deck entity links)
      const linkedIdx = [];
      p.entities.forEach(ent => {
        const hits = entityMap[ent.toLowerCase()] || [];
        hits.forEach(h => { if (h !== idx && !linkedIdx.includes(h)) linkedIdx.push(h); });
      });
      if (linkedIdx.length) {
        const other = props[linkedIdx[0]];
        const shared = p.entities.find(e => other.entities.some(o => o.toLowerCase() === e.toLowerCase())) || p.anchor;
        pushCand(
          `How do ${p.anchor} and ${other.anchor} relate (${shared})?`,
          `${p.mechanism} — ${other.mechanism}`,
          'connection'
        );
      } else {
        const ex = existingTerms.find(ec => ec.entities.some(e => p.entities.some(pe => pe.toLowerCase() === e.toLowerCase())) && !/^if\b.*what follows\??$/i.test(String(ec.front || '').trim()));
        if (ex) {
          const cleanRef = shorten(String(ex.front || '').replace(/[?!.]+$/g, '').trim(), 8);
          if (cleanRef && cleanRef.toLowerCase() !== String(p.anchor || '').toLowerCase()) {
            pushCand(
              `How does ${p.anchor} relate to “${cleanRef}”?`,
              p.mechanism,
              'connection'
            );
          }
        }
      }
    });

    // Prioritize highest-weight angles while ensuring broad angle coverage across the note
    const byAngle = {};
    candidates.forEach(c => { (byAngle[c.angle] = byAngle[c.angle] || []).push(c); });
    const angleOrder = Object.keys(byAngle).sort((a, b) => effAngleW(b) - effAngleW(a));
    const selected = [];
    let round = 0;
    while (selected.length < maxCards && angleOrder.some(a => byAngle[a][round])) {
      for (let i = 0; i < angleOrder.length && selected.length < maxCards; i++) {
        const item = byAngle[angleOrder[i]][round];
        if (item) selected.push(item);
      }
      round++;
    }

    const angleCounts = {};
    selected.forEach(c => { angleCounts[c.angle] = (angleCounts[c.angle] || 0) + 1; });

    return {
      cards: selected,
      propositions: props.length,
      visuals: props.filter(p => p.isVisual).length,
      angleCounts,
      matrixSamples: m.samples
    };
  }

  function cardList(result) {
    if (Array.isArray(result)) return result;
    return result && Array.isArray(result.cards) ? result.cards : [];
  }

  function rewriteVersion(card, sentence) {
    const back = String((card && card.back) || sentence || '').trim();
    const front = String((card && card.front) || '').trim();
    const term = extractEntities(back || sentence, 1)[0] || 'this idea';
    return {
      front: front ? `Why is this true: ${front.replace(/[?]+$/, '')}?` : `Why does ${term} matter here?`,
      back: back || sentence,
      angle: 'connection',
      genAngle: 'connection'
    };
  }

  function generatePair(rawText, opts = {}) {
    const sentence = String(rawText || '').trim();
    const made = cardList(generateFromText(sentence, Object.assign({ maxCards: 6 }, opts)));
    const a = made[0] ? Object.assign({ genAngle: made[0].angle }, made[0]) : rewriteVersion(null, sentence);
    const other = made.find(c => c && a && c.front !== a.front && c.angle !== a.angle) || made[1];
    const b = other ? Object.assign({ genAngle: other.angle }, other) : rewriteVersion(a, sentence);
    if (a && b && a.front === b.front) Object.assign(b, rewriteVersion(a, sentence));
    return { sentence, a, b };
  }

  // Only pairs the note states explicitly. Never invents a question.
  function literalPairs(text) {
    const out = [];
    const lines = String(text || '').split(/\n+/).map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let m;
      if (line.endsWith('?') && lines[i + 1] && !lines[i + 1].endsWith('?')) {
        out.push({ front: line, back: lines[++i] });
      } else if ((m = line.match(/^(.+?\?)\s+(.+)$/))) {
        out.push({ front: m[1], back: m[2] });
      } else if ((m = line.match(/^([^:\t]{2,80})(?:\t|\s*:\s+)(.+)$/))) {
        out.push({ front: m[1].trim(), back: m[2].trim() });
      }
    }
    return out;
  }

  function chunkText(text, size) {
    const chunks = [];
    let cur = '';
    String(text || '').split(/\n/).forEach(line => {
      for (let i = 0; i === 0 || i < line.length; i += size) {
        const part = line.slice(i, i + size);
        if (cur && cur.length + part.length > size) { chunks.push(cur); cur = ''; }
        cur += part + '\n';
      }
    });
    if (cur.trim()) chunks.push(cur);
    return chunks;
  }

  async function draftCards(text, maxCards) {
    if (!(typeof hasAI === 'function' && hasAI())) {
      return { cards: literalPairs(text).slice(0, maxCards), usedAI: false, truncated: false };
    }
    const rules = String(S.cardRules || '').trim().slice(0, 1200);
    const all = chunkText(text, 4000);
    const chunks = all.slice(0, 8);
    const perChunk = Math.max(3, Math.ceil(maxCards / Math.max(1, chunks.length)));
    const cards = [];
    for (const chunk of chunks) {
      const prompt = `Write up to ${perChunk} flashcards from the NOTES below. Use only facts stated in the notes. Write in the language of the notes. Fewer good cards are better than filler.\n`
        + `GUIDELINES (follow these exactly; they override your defaults):\n${rules || 'One fact per card. Clear, specific questions that make sense on their own. Short answers.'}\n`
        + `Return ONLY a JSON array: [{"front":"","back":""}]\nNOTES:\n${chunk}`;
      const r = await askGemini(prompt, { json: true, bg: false, maxOut: 2000 });
      if (!Array.isArray(r.data)) throw new Error('The AI reply was not a card list. Try again.');
      r.data.forEach(c => { if (c && c.front && c.back) cards.push({ front: String(c.front).trim(), back: String(c.back).trim() }); });
    }
    return { cards: cards.slice(0, maxCards), usedAI: true, truncated: all.length > chunks.length };
  }

  async function generateCardsFromNote(opts = {}) {
    const m = ensureMatrix();
    const res = await draftCards(String(opts.text || ''), clamp(+opts.maxCards || 24, 1, 80));
    res.cards.forEach(c => { c.angle = 'note'; c.align = m.preferredAlign; });
    const pr = (opts.program || 'General').trim() || 'General';
    const yr = (opts.year || 'Year 1').trim() || 'Year 1';
    const cr = (opts.course || 'General').trim() || 'General';
    const un = (opts.unit || 'Unit 1').trim() || 'Unit 1';
    const made = [];
    let skippedDupes = 0;
    for (const it of res.cards) {
      const fp = fingerprint(it.front, it.back, it.angle);
      if (!opts.allowDupes && hasDuplicateFingerprint(fp, cr)) { skippedDupes++; continue; }
      addCard(it.front, it.back, cr);
      const nc = S.cards[S.cards.length - 1];
      Object.assign(nc, { program: pr, year: yr, course: cr, unit: un, align: it.align, genAngle: it.angle, promptFp: fp });
      if (opts.sourceDocId) nc.sourceDocId = String(opts.sourceDocId);
      if (opts.sourcePage != null) nc.sourcePage = +opts.sourcePage || 1;
      nc.aiWhyQ = (window.SFBrain && SFBrain.buildOfflineCardWhyQ) ? SFBrain.buildOfflineCardWhyQ(nc) : '';
      made.push(nc);
    }

    S.studyUnits = Array.isArray(S.studyUnits) ? S.studyUnits : [];
    if (!S.studyUnits.some(u => u.program === pr && u.year === yr && u.course === cr && u.unit === un)) {
      S.studyUnits.push({ id: rid(), program: pr, year: yr, course: cr, unit: un });
    }

    return Object.assign({}, res, { created: made, skippedDupes });
  }

  function updateMatrixConfig(patch = {}) {
    const m = ensureMatrix();
    if (patch.angleWeights && typeof patch.angleWeights === 'object') {
      Object.keys(DEFAULT_ANGLES).forEach(k => {
        if (patch.angleWeights[k] != null) m.angleWeights[k] = Math.round(clamp(Number(patch.angleWeights[k]) || 1, 0.4, 2.0) * 100) / 100;
      });
    }
    if (patch.clozeRatio != null) m.clozeRatio = Math.round(clamp(Number(patch.clozeRatio), 0.05, 0.85) * 100) / 100;
    if (patch.avgFrontWords != null) m.avgFrontWords = Math.round(clamp(Number(patch.avgFrontWords) || 11, 3, 40) * 10) / 10;
    if (patch.avgBackWords != null) m.avgBackWords = Math.round(clamp(Number(patch.avgBackWords) || 14, 3, 50) * 10) / 10;
    if (patch.preferredAlign === 'left' || patch.preferredAlign === 'center') m.preferredAlign = patch.preferredAlign;
    if (typeof save === 'function') save();
    return m;
  }

  function resetMatrix() {
    if (!S.brain || typeof S.brain !== 'object') S.brain = { policy: {}, brief: null, proposals: [], appliedEvo: [] };
    S.brain.cardGenMatrix = defaultMatrix();
    if (typeof save === 'function') save();
    return S.brain.cardGenMatrix;
  }

  let _bgNoteQueue = [];
  let _bgNoteScheduled = false;
  function scheduleBackgroundNoteSynthesis(notePayload) {
    if (!notePayload || !notePayload.text) return;
    if (typeof S !== 'undefined' && S && S.sec && (S.sec.lockdown || S.sec.fullFreeze)) return;
    _bgNoteQueue.push(notePayload);
    if (_bgNoteQueue.length > 8) _bgNoteQueue.shift();
    if (_bgNoteScheduled) return;
    _bgNoteScheduled = true;
    const runNext = () => {
      _bgNoteScheduled = false;
      const item = _bgNoteQueue.shift();
      if (!item) return;
      Promise.resolve(generateCardsFromNote(Object.assign({ maxCards: 10 }, item)))
        .then(res => {
          if (res && res.created && res.created.length && typeof save === 'function') save();
          if (_bgNoteQueue.length) scheduleBackgroundNoteSynthesis(_bgNoteQueue.shift());
        })
        .catch(err => { if (typeof window !== 'undefined' && window.sfLogBgError) window.sfLogBgError('bg-note-gen', err); });
    };
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(runNext, { timeout: 2500 });
    } else {
      setTimeout(runNext, 250);
    }
  }

  return {
    ensureMatrix,
    updateMatrixConfig,
    resetMatrix,
    fingerprint,
    hasDuplicateFingerprint,
    reweightFromDiagnostics,
    queueMinimalPairCard,
    synthesizeConceptGapCards,
    observeUserCard,
    observeReviewOutcome,
    rateGeneratedCard,
    parsePropositions,
    generateFromText,
    generatePair,
    cardList,
    generateCardsFromNote,
    scheduleBackgroundNoteSynthesis
  };
})();
