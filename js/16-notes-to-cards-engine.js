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
      termFreq: {},
      feedback: [],
      pendingDeductions: [],
      trainingSet: [],
      deductionsChecked: 0,
      deductionsRejected: 0,
      rules: { groundedOnly: true, specificAnchor: true, noInventedCounterfactual: true }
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
    m.feedback = Array.isArray(m.feedback) ? m.feedback : [];
    m.pendingDeductions = Array.isArray(m.pendingDeductions) ? m.pendingDeductions : [];
    m.trainingSet = Array.isArray(m.trainingSet) ? m.trainingSet : [];
    if (!Number.isFinite(+m.deductionsChecked)) m.deductionsChecked = 0;
    if (!Number.isFinite(+m.deductionsRejected)) m.deductionsRejected = 0;
    m.rules = Object.assign({ groundedOnly: true, specificAnchor: true, noInventedCounterfactual: true }, m.rules || {});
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
    const toks = raw.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9\-]{1,}/g) || [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const w = toks[i];
      const lw = w.toLowerCase();
      if (w.length < 2) continue;
      if (w.length === 2 && w !== w.toUpperCase()) continue;
      if (STOP.has(lw) || seen.has(lw)) continue;
      seen.add(lw);
      out.push(w);
      if (out.length >= limit) break;
    }
    return out;
  }

  function contentTokens(text) {
    return (String(text || '').toLowerCase().match(/[a-zà-ÿ0-9]{3,}/g) || []).filter(w => !STOP.has(w));
  }

  const SUBJECT_VERB = /^(?:is|are|was|were|increases?|decreases?|reduces?|lowers|raises?|falls?|blocks?|inhibits?|prevents|stimulates?|allows?|causes?|caused|stabilizes?|moves?|initiates?|delays?|sets?|creates?|produces?|begins?|releases?|binds?|limits?|forms?|buffers?|reabsorbs?|contracts?|depends?|emulsif(?:y|ies)|coordinates?|slows?|depolarizes?|requires?|stays?|occurs?|converts?|constricts?|opens?|catalyz(?:e|es)|senses?|keeps?|controls|secretes?|receives?|ejects?|conducts?|stores|filters|breaks?|absorbs?|maintains?|refracts?|acts|returns|relax(?:es)?|fires?|enters?|reaches?|expands?|changes|carries|pumps|works|focuses|narrows|widens|dilates|detects?|supports|relays|regulates|transports|activates|synthesizes|protects|contains|removes|provides|delivers|transmits|treats)$/i;
  const ACTION_VERB = /\b(?:increases?|decreases?|reduces?|lowers|raises?|blocks?|inhibits?|stimulates?|allows?|causes?|slows?|emulsif(?:y|ies)|coordinates?|releases?|initiates?|converts?|constricts?|opens?|catalyz(?:e|es)|senses?|delays?|reabsorbs?|begins?|buffers?|produces?|limits?|keeps?|creates?|forms?|depends?|binds?|contracts?|controls|secretes?|receives?|ejects?|conducts?|stores|filters|breaks?|absorbs?|maintains?|refracts?|acts|returns|relax(?:es)?|fires?|changes|prevents|carries|pumps|works|focuses|narrows|widens|dilates|detects?|supports|relays|regulates|transports|activates|synthesizes|protects|contains|removes|provides|delivers|transmits|treats)\b/i;
  // Plural notes use the bare verb. Those bare forms also appear inside subjects
  // such as "lower esophageal sphincter" and "venous return", so they count as verbs
  // only after a plural subject has already been read.
  const PLURAL_VERB = /^(?:lower|prevent|control|store|filter|act|return|change|carry|pump|work|focus|detect|support|relay|regulate|transport|activate|synthesize|protect|contain|remove|provide|deliver|transmit|treat|narrow|widen|dilate)$/i;
  const PLURAL_ACTION_VERB = /\b(?:lower|prevent|control|store|filter|act|return|change|carry|pump|work|focus|detect|support|relay|regulate|transport|activate|synthesize|protect|contain|remove|provide|deliver|transmit|treat|narrow|widen|dilate)\b/i;
  // Verbs that are never nouns in a heading. "The heart pumps blood: ..." is a clause,
  // while "Glycogen stores: ..." and "Common causes of edema: ..." are terms.
  const CLAUSE_VERB = /^(?:is|are|was|were|has|have|pumps|secretes|produces|inhibits|stimulates|prevents|allows|binds|carries|converts|absorbs|reabsorbs|requires|depends|occurs|maintains|receives|ejects|conducts|relaxes|reaches|keeps|senses|constricts|coordinates|transports|regulates)$/i;
  // Singular nouns that end in s, checked against the head noun of the subject.
  const SINGULAR_S = /(?:ss|us|is|['’]s|diabetes|pancreas|pons|atlas|lens|biceps|triceps|quadriceps|forceps|herpes|rabies|scabies|measles|mumps|ascites|caries|series|gas|bias|graves|aids|physics|genetics|ethics|statistics|mathematics|economics|obstetrics|pediatrics)$/i;

  function subjectOf(sentence) {
    const raw = String(sentence || '').replace(/[.]+$/, '').trim();
    const stripped = raw
      .replace(/^(?:if|when|whenever|assuming|suppose|given that)\s+/i, '')
      .replace(/^(?:the|a|an)\s+/i, '');
    const colonHead = colonSubject(raw);
    if (colonHead) return colonHead;
    const words = stripped.split(/\s+/).filter(Boolean);
    let cut = 0;
    while (cut < words.length && cut < 8) {
      const word = words[cut].replace(/[^A-Za-zÀ-ÿ0-9-]/g, '');
      const subjectSoFar = words.slice(0, cut).join(' ');
      if (SUBJECT_VERB.test(word) || (subjectSoFar && pluralSubject(subjectSoFar) && PLURAL_VERB.test(word))) break;
      cut += 1;
    }
    if (cut > 0 && cut < words.length) {
      const subject = words.slice(0, cut).join(' ').replace(/[,:;]+$/, '');
      if (/^(?:sa|av|sinoatrial|atrioventricular)$/i.test(subject) && /\bnode\b/i.test(raw)) return `${subject} node`;
      return subject;
    }
    const colon = raw.match(/^([^:]{2,60}):\s+/);
    if (colon) return colon[1].replace(/^(?:the|a|an)\s+/i, '').trim();
    return '';
  }

  function colonSubject(sentence) {
    const colon = String(sentence || '').match(/^([^:]{2,60}):\s+/);
    if (!colon) return '';
    const head = colon[1].replace(/^(?:the|a|an)\s+/i, '').trim();
    return head.split(/\s+/).slice(1).some(word => CLAUSE_VERB.test(word)) ? '' : head;
  }

  // Splits "if/when" sentences into the condition and its outcome. The condition can open
  // the sentence, follow a short lead-in ("In the kidney, if ..."), or trail the outcome.
  function parseCondition(sentence) {
    const raw = String(sentence || '').replace(/\.\s*$/, '').trim();
    const m = raw.match(/^(.*?)\b(?:if|when|whenever|assuming|suppose|given that)\s+([^,;]+)([,;])\s*(.+)$/i);
    if (m) {
      const lead = m[1].trim();
      const cond = m[2].trim();
      const rest = m[4].trim();
      if (!lead) return { cond, outcome: rest };
      if (/:/.test(lead)) return null;
      if (/[,;]$/.test(lead) || /^(?:and|but|so|then|also|however|thus|therefore)$/i.test(lead) || /\bthat$/i.test(lead)) {
        const place = lead.replace(/[,;]+$/, '').trim();
        const scoped = /^(?:in|during|at|with|after|within|for|on|under)\s/i.test(place) && wordCount(place) <= 5;
        return { cond: scoped ? `${cond} ${place.charAt(0).toLowerCase()}${place.slice(1)}` : cond, outcome: rest };
      }
      return { cond, outcome: `${lead}${m[3]} ${rest}` };
    }
    const trailing = raw.match(/^([^:]+?)\s+when\s+(.+)$/i);
    if (trailing) return { cond: trailing[2].trim(), outcome: trailing[1].trim() };
    // "Check if ..." and "even if ..." do not state a condition with an outcome.
    const trailingIf = raw.match(/^([^:]+?)\s+if\s+(.+)$/i);
    if (!trailingIf || wordCount(trailingIf[1]) < 3 || /\b(?:ask|assess|check|determine|see|know|wonder|decide|confirm|verify|as|even|only|what)$/i.test(trailingIf[1])) return null;
    return { cond: trailingIf[2].trim(), outcome: trailingIf[1].trim() };
  }

  function pluralSubject(subject) {
    const value = String(subject || '').trim();
    if (/\b(?:receptors|inhibitors|baroreceptors|cells|organs|salts|platelets)\b/i.test(value)) return true;
    const head = value.split(/\s+(?:of|in|for|with|from)\s+/i)[0];
    return /s$/i.test(head) && !SINGULAR_S.test(head);
  }

  function sourceHasWord(source, token) {
    const raw = String(token || '').trim();
    if (/\s/.test(raw)) {
      const phrase = raw.toLowerCase().replace(/\s+/g, ' ');
      return String(source || '').toLowerCase().includes(phrase);
    }
    const word = raw.toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, '');
    if (!word) return false;
    return new RegExp(`(?:^|[^a-z0-9à-ÿ])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9à-ÿ])`, 'i').test(String(source || ''));
  }

  function groundedIn(text, source) {
    const need = contentTokens(text);
    if (!need.length) return false;
    const hits = need.filter(tok => sourceHasWord(source, tok)).length;
    return hits / need.length >= 0.6;
  }

  function inventedClaim(card, source) {
    const back = String(card && card.back || '').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1');
    const front = String(card && card.front || '');
    if (!source) return false;
    if (/\{\{c\d+::/.test(front)) {
      const blank = (front.match(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/i) || [])[1] || back;
      return !sourceHasWord(source, blank) || new RegExp(`\\{\\{c\\d+::${String(blank).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}\\}[A-Za-zÀ-ÿ]`, 'i').test(front);
    }
    return contentTokens(back).some(tok => tok.length >= 5 && !sourceHasWord(source, tok));
  }

  function inventedCounterfactual(card) {
    const blob = `${card && card.front || ''} ${card && card.back || ''}`;
    return /absent or impaired|failure to trigger|loss of inhibition|unopposed/i.test(blob);
  }

  function ungrammaticalFront(front) {
    const f = String(front || '');
    return /\bif\s+.+\b(?:increases?|falls?|decreases?|reduces?)\s+is absent/i.test(f)
      || /\bif\s+if\b/i.test(f)
      || /\bdoes\b.+\b(?:and|causes|constricts|converts)\b.+\bdo\?/i.test(f)
      || /\bto do\?/i.test(f)
      || /\bwhat are type 1 diabetes\b/i.test(f)
      || /^(?:what is|what are)\s+(?:(?:the|a|an)\s+)?(?:\S+\s+){1,8}(?:receives?|ejects?|conducts?|controls|secretes?|stores|filters|breaks?|absorbs?|maintains?|refracts?|acts|returns|relax(?:es|ed)?|fires?|increases?|decreases?|raises?|lowers|contracts?|changes|prevents|carries|pumps|works|focuses|narrows|widens|dilates|detects?|supports|relays|regulates|transports|activates|synthesizes|protects|contains|removes|provides|delivers|transmits|treats)\s+\w/i.test(f)
      || whenClauseLacksVerb(f);
  }

  function whenClauseLacksVerb(front) {
    const clause = String(front || '').match(/\bwhen\s+(.+)\?/i);
    if (!clause) return false;
    return !/\b(?:is|are|was|were|falls?|rises?|increases?|decreases?|releases?|released|opens?|opened|closes?|closed|narrows?|widens?|contracts?|relaxes?|depolarizes?|drops?|dropped|fails?|failed|begins?|stops?|occurs?|occurred|changes?|changed|absent|impaired|stretch(?:es|ed)?|binds?|bound|exceeds?|exceeded|becomes?|became|stays?|stayed|sets?|moves?|moved|lowers?|raises?|blocks?|slows?|limits?|converts?|requires?|required|enters?|entered|reaches?|reached|expands?|expanded|constricts?|constricted|fires?|fired|conducts?|conducted|controls?|controlled|secretes?|secreted|stores?|stored|absorbs?|absorbed|receives?|received|maintains?|maintained|filters?|filtered|breaks?|acts?|acted|returns?|returned|ejects?|ejected|refracts?|refracted)\b/i.test(clause[1]);
  }

  function weakAnchorFront(front, source) {
    const f = String(front || '').replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1');
    const src = String(source || '');
    if (/\b(?:sa|av) node\b/i.test(src) && /\b(?:sa|av|node)\b/i.test(f) && !/\b(?:sa|av) node\b/i.test(f)) return true;
    if (/\bsinoatrial node\b/i.test(src) && /\bsinoatrial\b/i.test(f) && !/\bsinoatrial node\b/i.test(f)) return true;
    if (/\bheart failure\b/i.test(src) && /\bheart\b/i.test(f) && !/\bheart failure\b/i.test(f)) return true;
    if (/\bace inhibitors\b/i.test(src) && /\bace\b/i.test(f) && !/\bace inhibitors\b/i.test(f)) return true;
    if (/\bHow do node and node\b/i.test(f)) return true;
    if (/\bbile salts\b/i.test(src) && /\bbile\b/i.test(f) && !/\bbile salts\b/i.test(f)) return true;
    if (/\bvitamin k\b/i.test(src) && /\bvitamin\b/i.test(f) && !/\bvitamin k\b/i.test(f)) return true;
    if (/\bcerebellum\b/i.test(src) && /\bcerebellum\b/i.test(f) && !/\bthe cerebellum\b/i.test(f) && !/\bcerebellum coordinates\b/i.test(f)) return true;
    if (/\bmacula densa\b/i.test(src) && /\bmacula\b/i.test(f) && !/\bmacula densa\b/i.test(f)) return true;
    if (/\bcarbonic anhydrase\b/i.test(src) && /\bcarbonic\b/i.test(f) && !/\bcarbonic anhydrase\b/i.test(f)) return true;
    if (/\bmedulla oblongata\b/i.test(src) && /\bmedulla\b/i.test(f) && !/\bmedulla oblongata\b/i.test(f)) return true;
    if (/\bthyroid gland\b/i.test(src) && /\bthyroid\b/i.test(f) && !/\bthyroid gland\b/i.test(f) && !/\bthyroid hormone\b/i.test(f)) return true;
    if (/\bsmall intestine\b/i.test(src) && /\bsmall\b/i.test(f) && !/\bsmall intestine\b/i.test(f)) return true;
    if (/\bleft ventricle\b/i.test(src) && /\bventricle\b/i.test(f) && !/\bleft ventricle\b/i.test(f) && !/\bright ventricle\b/i.test(f)) return true;
    if (/\bbundle of His\b/i.test(src) && /\bbundle\b/i.test(f) && !/\bbundle of His\b/i.test(f)) return true;
    return false;
  }

  function cardQuality(card, source) {
    const front = String(card && card.front || '');
    const back = String(card && card.back || '');
    if (!front || !back) return 0;
    let score = 1;
    if (source && !groundedIn(back.replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1'), source) && !/\{\{c\d+::/.test(front)) score -= 0.7;
    if (source && inventedClaim(card, source)) score -= 0.8;
    if (inventedCounterfactual(card) && source && !/\b(?:absent|impaired|unless|without|if not|deficien)/i.test(source)) score -= 0.8;
    if (ungrammaticalFront(front)) score -= 0.8;
    if (source && weakAnchorFront(front, source)) score -= 0.6;
    if (/\b(?:role or mechanism of)\b/i.test(front) && subjectOf(source || back)) score -= 0.15;
    if (front.split(/\s+/).length >= 4) score += 0.1;
    return score;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // Angle weights only matter relative to each other. Nearly every signal is a small
  // increase, so without this all six drift to the ceiling and stop ranking anything.
  const ANGLE_MIN = 0.4, ANGLE_MAX = 2.0;
  const ANGLE_KEYS = Object.keys(DEFAULT_ANGLES);
  const ANGLE_MEAN = ANGLE_KEYS.reduce((a, k) => a + DEFAULT_ANGLES[k], 0) / ANGLE_KEYS.length;
  function rebalanceAngles(weights) {
    const mean = ANGLE_KEYS.reduce((a, k) => a + (+weights[k] || 1), 0) / ANGLE_KEYS.length;
    ANGLE_KEYS.forEach(k => {
      weights[k] = Math.round(clamp((+weights[k] || 1) * ANGLE_MEAN / mean, ANGLE_MIN, ANGLE_MAX) * 1e4) / 1e4;
    });
    return weights;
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
    rebalanceAngles(m.angleWeights);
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
    m.angleWeights[ang] = clamp(m.angleWeights[ang] + delta, ANGLE_MIN, ANGLE_MAX);
    rebalanceAngles(m.angleWeights);
    if (window.SFBus && SFBus.emitLight) {
      SFBus.emitLight('genmatrix:updated', { angle: ang, q, samples: m.samples });
    }
  }

  function rateGeneratedCard(card, rating, repeats = 1) {
    // Graded answers train the local generation matrix.
    if (!card || !card.genAngle || !['good','bad'].includes(rating)) return false;
    const m = ensureMatrix(), ang = card.genAngle;
    const hasAngle=Number.isFinite(m.angleWeights[ang]);
    const n = Math.max(1, Math.min(3, Math.round(+repeats || 1)));
    if (hasAngle) {
      const delta = (rating === 'good' ? 0.04 : -0.06) * n;
      m.angleWeights[ang] = clamp(m.angleWeights[ang] + delta, ANGLE_MIN, ANGLE_MAX);
      rebalanceAngles(m.angleWeights);
    }
    if (rating === 'good') for (let i=0;i<n;i++) observeUserCard(card, 'matrix-feedback', true);
    else m.negativeFeedback = (m.negativeFeedback || 0) + n;
    accumulateCardFeedback(card, rating, cardSourceText(card));
    if (window.SFBus && SFBus.emitLight) SFBus.emitLight('genmatrix:updated', { angle: ang, rating, feedbackCount:n, samples: m.samples });
    return true;
  }

  function trainingKey(row) {
    return `${String(row.front || '').toLowerCase()}::${String(row.back || '').toLowerCase()}::${row.rating || ''}`;
  }

  function pushTrainingRow(row) {
    const m = ensureMatrix();
    const key = trainingKey(row);
    if (m.trainingSet.some(item => trainingKey(item) === key)) return false;
    m.trainingSet.push(row);
    if (m.trainingSet.length > 240) m.trainingSet = m.trainingSet.slice(-240);
    return true;
  }

  function sentenceSourceFor(card, note) {
    const text = String(note || '').trim();
    if (!card || !text) return '';
    const made = generateFromText(text, { maxCards: 24 });
    const hit = (made.cards || []).find(row => row && row.front === card.front && row.back === card.back && row.sourceText);
    if (hit) return String(hit.sourceText);
    const sentences = text.split(/(?<=[.!?])\s+/).map(part => part.trim()).filter(Boolean);
    const back = String(card.back || '').toLowerCase().replace(/\.$/, '');
    const byBack = sentences.find(part => back && part.toLowerCase().includes(back.slice(0, Math.min(28, back.length))));
    if (byBack) return byBack;
    return sentences.length === 1 ? sentences[0] : '';
  }

  function cardSourceText(card) {
    if (!card) return '';
    if (card.sourceText || card.raw) return String(card.sourceText || card.raw);
    const test = typeof S !== 'undefined' && S && S.brain && S.brain.matrixTest;
    if (test && test.input && Array.isArray(test.cards) && test.cards.some(row => row && row.front === card.front && row.back === card.back)) {
      return sentenceSourceFor(card, test.input) || String(test.input);
    }
    return '';
  }
  function geminiAnswerText(ans) {
    if (ans && typeof ans === 'object') return String(ans.text || '');
    return String(ans || '');
  }

  function localDeductionOk(deduction) {
    if (!deduction || !deduction.front || !deduction.back) return false;
    if (deduction.kind !== 'rule' && (ungrammaticalFront(deduction.front) || inventedCounterfactual(deduction))) return false;
    if (deduction.source && deduction.kind !== 'rule' && inventedClaim(deduction, deduction.source)) return false;
    if (deduction.source && !groundedIn(deduction.back, deduction.source) && deduction.kind !== 'rule') return false;
    if (deduction.fromRating === 'good' && deduction.rating === 'good' && deduction.source && cardQuality(deduction, deduction.source) < 0.7) return false;
    if (deduction.rule === 'same-if-form' && deduction.premise && deduction.source) {
      const premiseIf = /\bif\b|\bwhen\b|\bwhat happens when\b/i.test(deduction.premise);
      const nextIf = /\bif\b|\bwhen\b|\bwhat happens when\b/i.test(`${deduction.source} ${deduction.front}`);
      if (premiseIf && !nextIf) return false;
    }
    return true;
  }

  async function confirmDeductionWithAI(deduction) {
    if (typeof hasAI !== 'function' || !hasAI() || typeof askGemini !== 'function') {
      return { ok: localDeductionOk(deduction), source: 'local' };
    }
    try {
      const prompt = [
        'Check this study-card deduction. Answer yes or no only.',
        'A deduction is valid only if the new card follows from the note and from the earlier rated card.',
        `Earlier card: ${deduction.premise || ''}`,
        `Note: ${deduction.source || ''}`,
        `Deduced card front: ${deduction.front}`,
        `Deduced card back: ${deduction.back}`,
        `Claimed rating: ${deduction.rating}`
      ].join('\n');
      const ans = await askGemini(prompt, { maxOut: 8, bg: true });
      const yes = /^\s*yes\b/i.test(geminiAnswerText(ans));
      return { ok: yes && localDeductionOk(deduction), source: 'ai' };
    } catch (_) {
      return { ok: localDeductionOk(deduction), source: 'local' };
    }
  }

  function expandCardDeductions(seed) {
    const m = ensureMatrix();
    const out = [];
    const rating = seed.rating;
    const front = String(seed.front || '');
    const back = String(seed.back || '');
    const source = String(seed.source || '');
    if (rating === 'bad' && (inventedCounterfactual(seed) || ungrammaticalFront(front))) {
      out.push({
        kind: 'rule',
        rule: 'reject-invented-counterfactual',
        front: 'What happens if the stated change is absent or impaired?',
        back: 'Do not invent a counterfactual the note does not state.',
        rating: 'bad',
        source: source || back,
        premise: `${front} → ${back}`,
        fromRating: 'bad'
      });
    }
    if (rating === 'good' && /\bwhat happens when\b|\bif\b|\bwhen\b/i.test(`${front} ${source}`)) {
      m.feedback.filter(row => row.rating !== 'bad' && row.source && row.source !== source).slice(-12).forEach(row => {
        if (!/\bif\b|\bwhen\b/i.test(row.source)) return;
        const deduced = {
          kind: 'card',
          rule: 'same-if-form',
          front: row.front,
          back: row.back,
          rating: 'good',
          source: row.source,
          premise: `${front} → ${back}`,
          fromRating: 'good',
          angle: row.angle || 'if_cond'
        };
        out.push(deduced);
      });
      const implication = source.match(/\b(?:if|when)\s+([^,;]+)[,;]\s*(.+)/i);
      if (implication) {
        out.push({
          kind: 'card',
          rule: 'if-then-identity',
          front: `What happens when ${implication[1].trim()}?`,
          back: implication[2].trim().replace(/\.$/, ''),
          rating: 'good',
          source,
          premise: `If ${implication[1].trim()}, then ${implication[2].trim()}`,
          fromRating: 'good',
          angle: 'if_cond'
        });
      }
    }
    if (rating === 'good' && /\bwhat (?:is|are|does)\b/i.test(front) && source) {
      out.push({
        kind: 'rule',
        rule: 'prefer-specific-subject',
        front: front,
        back: back,
        rating: 'good',
        source,
        premise: `${front} → ${back}`,
        fromRating: 'good'
      });
    }
    return out;
  }

  function queueCardDeductions(seed) {
    const m = ensureMatrix();
    expandCardDeductions(seed).forEach(deduction => {
      const key = trainingKey(deduction) + '::' + (deduction.rule || '');
      if (m.pendingDeductions.some(item => (trainingKey(item) + '::' + (item.rule || '')) === key)) return;
      if (m.trainingSet.some(item => trainingKey(item) === trainingKey(deduction) && item.checked)) return;
      m.pendingDeductions.push(Object.assign({ at: Date.now(), checked: false }, deduction));
    });
    if (m.pendingDeductions.length > 80) m.pendingDeductions = m.pendingDeductions.slice(-80);
  }

  function storeCheckedDeduction(deduction, check) {
    const m = ensureMatrix();
    if (!check || !check.ok) {
      m.deductionsRejected = (m.deductionsRejected || 0) + 1;
      return false;
    }
    m.deductionsChecked = (m.deductionsChecked || 0) + 1;
    pushTrainingRow({
      front: deduction.front,
      back: deduction.back,
      rating: deduction.rating,
      angle: deduction.angle || '',
      source: deduction.source || '',
      rule: deduction.rule || '',
      checked: true,
      checkSource: check.source || 'local',
      deduced: true
    });
    if (deduction.rule === 'reject-invented-counterfactual') m.rules.noInventedCounterfactual = true;
    if (deduction.rule === 'prefer-specific-subject') m.rules.specificAnchor = true;
    if (deduction.rule === 'if-then-identity' || deduction.rule === 'same-if-form') m.rules.groundedOnly = true;
    return true;
  }

  function promoteLocalDeductions() {
    const m = ensureMatrix();
    const remain = [];
    m.pendingDeductions.forEach(deduction => {
      if (typeof hasAI === 'function' && hasAI() && typeof askGemini === 'function') {
        remain.push(deduction);
        return;
      }
      storeCheckedDeduction(deduction, { ok: localDeductionOk(deduction), source: 'local' });
    });
    m.pendingDeductions = remain;
  }

  let cardDeductionCheck = null;
  async function checkPendingCardDeductions() {
    if (cardDeductionCheck) await cardDeductionCheck;
    if (!ensureMatrix().pendingDeductions.length) {
      const m = ensureMatrix();
      return { checked: m.deductionsChecked, rejected: m.deductionsRejected, training: m.trainingSet.length };
    }
    if (cardDeductionCheck) return checkPendingCardDeductions();
    cardDeductionCheck = (async () => {
      const m = ensureMatrix();
      while (m.pendingDeductions.length) {
        const pending = m.pendingDeductions.slice();
        m.pendingDeductions = [];
        for (let i = 0; i < pending.length; i++) {
          const check = await confirmDeductionWithAI(pending[i]);
          storeCheckedDeduction(pending[i], check);
        }
      }
      if (typeof save === 'function') save();
      return { checked: m.deductionsChecked, rejected: m.deductionsRejected, training: m.trainingSet.length };
    })();
    try {
      return await cardDeductionCheck;
    } finally {
      cardDeductionCheck = null;
    }
  }

  function accumulateCardFeedback(card, rating, source) {
    const m = ensureMatrix();
    const row = {
      at: Date.now(),
      front: String(card.front || ''),
      back: String(card.back || ''),
      angle: card.genAngle || card.angle || '',
      rating,
      source: String(source || cardSourceText(card) || '')
    };
    m.feedback.push(row);
    if (m.feedback.length > 200) m.feedback = m.feedback.slice(-200);
    pushTrainingRow(Object.assign({ checked: true, checkSource: 'rating', deduced: false }, row));
    queueCardDeductions(row);
    promoteLocalDeductions();
    if (typeof hasAI === 'function' && hasAI()) Promise.resolve(checkPendingCardDeductions()).catch(() => {});
  }

  function trainingBoost(card) {
    const m = ensureMatrix();
    let boost = 0;
    (m.trainingSet || []).forEach(row => {
      if (!row || !row.checked) return;
      const sameAngle = row.angle && (card.angle === row.angle || card.genAngle === row.angle);
      const similarFront = row.front && card.front && (card.front.slice(0, 18).toLowerCase() === String(row.front).slice(0, 18).toLowerCase());
      if (row.rating === 'good' && (sameAngle || similarFront)) boost += row.deduced ? 0.08 : 0.12;
      if (row.rating === 'bad' && (sameAngle || similarFront || (row.rule === 'reject-invented-counterfactual' && inventedCounterfactual(card)))) boost -= row.deduced ? 0.1 : 0.16;
    });
    // Ratings add up over months. Cap their pull so they never outrank card quality.
    boost = boost / (1 + Math.abs(boost) / 0.5);
    // What was learned from rating other answers in the app counts here too.
    if (window.SFFeedback) boost += SFFeedback.lean(`${card.front || ''} ${card.back || ''}`, 'cards') * 0.25;
    if (m.rules && m.rules.noInventedCounterfactual && inventedCounterfactual(card)) boost -= 0.5;
    return boost;
  }

  // How closely a note sentence matches what was recently reviewed, read, imported or journaled (0 to 1).
  function topicFit(text) {
    if (typeof window === 'undefined' || !window.SFTopics || !SFTopics.score) return 0;
    try {
      const fit = SFTopics.score(String(text || ''));
      return clamp(+(fit && fit.score) || 0, 0, 1);
    } catch (_) { return 0; }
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

      const condition = parseCondition(raw);
      const mUnless = raw.match(/\b(.+?)\s+\b(?:unless|except when|without)\s+(.+)/i);
      const mBefore = raw.match(/\b(?:before|prior to|requires|prerequisite for|first)\s+([^,;]+)[,;]\s*(.+)/i);
      const mAfter = raw.match(/\b(.+?)\s+(?:therefore|thus|consequently|leading to|leads to|results in|triggers|then|subsequently)\s+(.+)/i);
      const mColon = colonSubject(raw) ? raw.match(/^([^:]{3,60}):\s*(.+)$/) : null;

      if (condition) {
        condClause = condition.cond;
        mechanism = condition.outcome;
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
        const subject = subjectOf(raw);
        const ents = extractEntities(raw, 4);
        anchor = subject || ents[0] || shorten(raw, 5);
        condClause = anchor;
        mechanism = raw.replace(/\.$/, '');
      }

      const statedNegation = /\b(?:unless|except when|without|if not|absent|impaired|deficien)/i.test(raw);
      if (!negOutcome && statedNegation) {
        negOutcome = mechanism || raw.replace(/\.$/, '');
      }

      const subject = subjectOf(raw) || anchor;
      props.push({
        topic,
        raw,
        subject: shorten(subject, 10),
        anchor: shorten(subject || anchor, 10),
        mechanism: mechanism || raw,
        condClause: shorten(condClause || subject || anchor, 12),
        negOutcome: statedNegation ? (negOutcome || '') : '',
        statedNegation,
        beforeClause: beforeClause ? shorten(beforeClause, 14) : '',
        afterClause: afterClause ? shorten(afterClause, 14) : '',
        entities: extractEntities(raw, 6),
        isVisual,
        visualLabels,
        imgSrc
      });
    }
    return props;
  }

  function buildClozeText(text, target) {
    const cleanTarget = String(target || '').trim();
    if (!cleanTarget || cleanTarget.length < 3) return '';
    const re = new RegExp(`(?:^|[^A-Za-zÀ-ÿ0-9])(${cleanTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^A-Za-zÀ-ÿ0-9])`, 'i');
    const hit = re.exec(text);
    if (!hit) return '';
    const idx = hit.index + hit[0].indexOf(hit[1]);
    const exact = text.slice(idx, idx + hit[1].length);
    return text.slice(0, idx) + `{{c1::${exact}}}` + text.slice(idx + exact.length);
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
        cand.if_not = clamp((cand.if_not || 1) + alpha * 1.4, ANGLE_MIN, ANGLE_MAX);
        cand.before_if = clamp((cand.before_if || 1) + alpha * 0.6, ANGLE_MIN, ANGLE_MAX);
        cand.after_if = clamp((cand.after_if || 1) + alpha * 0.6, ANGLE_MIN, ANGLE_MAX);
      } else if (tag === 'numeric_miss') {
        cand.if_cond = clamp((cand.if_cond || 1) + alpha * 1.2, ANGLE_MIN, ANGLE_MAX);
      } else if (tag === 'cloze_gap') {
        cand.visual_cloze = clamp((cand.visual_cloze || 1) + alpha * 1.0, ANGLE_MIN, ANGLE_MAX);
      } else if (tag === 'omission') {
        cand.connection = clamp((cand.connection || 1) + alpha * 0.8, ANGLE_MIN, ANGLE_MAX);
      }
    });
    rebalanceAngles(cand);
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

  // Nursing action and threshold sentences get cards from their own words.
  // Generic "causes" sentences stay on the existing generator so physiology cards are unchanged.
  const ACTION_START = /^(?:do not|don't|never|hold|withhold|stop|discontinue|notify|call|report|check|assess|monitor|verify|ensure|measure|take|give|administer|apply|place|position|elevate|raise|lower|avoid|start|document|ne pas|ne jamais|s'assurer|suspend|arr[êe]t|cess|avis|appel|v[ée]rifi|[ée]valu|surveill|administr|donn|mesur|prendre|prenez|plac|install|positionn|[ée]lev|[ée]vit|reten)[a-zà-ÿ]*(?![a-zà-ÿ])/i;
  const THRESHOLD = /(?<![\w.,])\d+(?:[.,]\d+)?(?:\/\d+)?(?:\s*(?:to|à|-|–)\s*\d+(?:[.,]\d+)?)?\s*(?:(?:bpm|mmol\/L|mEq\/L|mg\/dL|mmHg|mcg|mg|mL(?:\/h(?:ours?|r)?)?|L\/min|kg|g|°C|minutes?|min|seconds?|secondes?|hours?|heures?|units?|unités?|battements(?:\/min| par minute)?|breaths\/min)(?![a-zà-ÿ])|%)/gi;

  function clinicalCards(raw) {
    const text = String(raw || '').trim().replace(/\.$/, '').replace(/’/g, "'");
    if (!text || /^#/.test(text)) return [];
    const fr = /[àâçéèêëîïôûù]|(?:^|\s)(?:si|avant|ne pas|le|la|les|une?|des)\s/i.test(text);
    const out = [];
    const add = (front, back, angle) => out.push({ front, back, angle, sourceText: raw, clinical: true });
    const actionCard = (lead, action, angle) => add(
      fr ? `${lead} : que devez-vous faire ?` : `${lead}: what should you do?`, action, angle);
    let m;
    if ((m = text.match(/^((?:if|when|whenever|si|lorsque|quand|s')\s*[^,]+),\s*(.+)$/i)) && ACTION_START.test(m[2])) {
      actionCard(m[1], m[2], 'if_cond');
    } else if ((m = text.match(/^((?:before|avant)(?![a-zà-ÿ])[^,]+),\s*(.+)$/i)) && ACTION_START.test(m[2])) {
      actionCard(m[1], m[2], 'before_if');
    } else if ((m = text.match(/^(.+?)\s+((?:if|si|when|lorsque)\s+.+)$/i)) && ACTION_START.test(m[1])) {
      // "Hold X if Y, and notify Z" has two actions. Keep the second one in the answer.
      const more = m[2].match(/^(.+?)(,?\s+(?:and|then|et|puis)(?:\s+then)?\s+|[,;]\s+)(.+)$/i);
      const second = more && ACTION_START.test(more[3]) ? more : null;
      const cond = second ? second[1] : m[2];
      actionCard(cond.charAt(0).toUpperCase() + cond.slice(1), second ? m[1] + second[2] + second[3] : m[1], 'if_cond');
    }
    THRESHOLD.lastIndex = 0;
    (text.match(THRESHOLD) || []).forEach(num => {
      add(text.replace(num, () => `{{c1::${num}}}`), num, 'if_cond');
    });
    THRESHOLD.lastIndex = 0;
    return out;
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
    const clinical = props.map(p => clinicalCards(p.raw));
    const hasActionCard = idx => clinical[idx].some(c => !/\{\{c\d+::/.test(c.front));
    props.forEach((p, idx) => {
      if (hasActionCard(idx)) return;
      p.entities.forEach(ent => {
        const k = ent.toLowerCase();
        if (!entityMap[k]) entityMap[k] = [];
        entityMap[k].push(idx);
      });
    });

    props.forEach((p, idx) => {
      if (hasActionCard(idx)) {
        clinical[idx].forEach(c => pushCand(c.front, c.back, c.angle, { sourceText: c.sourceText, clinical: true }));
        return;
      }
      clinical[idx].forEach(c => pushCand(c.front, c.back, c.angle, { sourceText: c.sourceText, clinical: true }));
      const subject = p.subject || p.anchor;
      let label = p.condClause || p.anchor;
      if (/^its\b/i.test(label) && subject) {
        const rest = label.replace(/^its\s+/i, '');
        const restHead = rest.split(/\s+/)[0] || '';
        if (restHead && !new RegExp(`\\b${restHead.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(subject)) {
          label = `${/^(?:the)\s+/i.test(p.raw) ? `the ${subject}` : subject} ${rest}`.replace(/\s+/g, ' ').trim();
        }
      }
      const isColonDef = !!colonSubject(p.raw);
      const hasExplicitIf = /\b(?:if|whenever|assuming|suppose|given that)\b/i.test(p.raw) || /\bwhen\b/i.test(p.raw);
      const plural = pluralSubject(subject);
      const article = /^(?:the)\s+/i.test(String(p.raw || '').replace(/^(?:if|when)\s+/i, '')) || /^(sa|av)\b/i.test(subject) ? 'the ' : '';

      // 1. Direct condition / definition / grounded mechanism
      if (isColonDef) {
        pushCand(`${plural ? 'What are' : 'What is'} ${article}${subject}?`, p.mechanism, 'if_cond', { sourceText: p.raw });
      } else if (hasExplicitIf) {
        pushCand(`What happens when ${label}?`, p.mechanism, 'if_cond', { sourceText: p.raw });
      } else if (subject && (ACTION_VERB.test(p.raw) || (plural && PLURAL_ACTION_VERB.test(p.raw)))) {
        pushCand(`What ${plural ? 'do' : 'does'} ${article}${subject} do?`, p.afterClause ? p.raw.replace(/\.$/, '') : p.mechanism, 'if_cond', { sourceText: p.raw });
      } else if (!p.afterClause) {
        // A consequence is not a definition. The "lead to" card below asks for it instead.
        pushCand(`${plural ? 'What are' : 'What is'} ${article}${subject}?`, p.mechanism, 'if_cond', { sourceText: p.raw });
      }

      if (effClozeRatio >= 0.2 && p.entities.length >= 2) {
        const weakCloze = /^(remember|recall|heart|node|ace|does|increases|decreases|reduces|along|during|into|after|before|which|their|toward|mainly|collecting|return|returns|volume|pressure|impulse|fastest|threshold|output|relaxes|expands|constricts|enters|reaches|absorbs|changes|prevents|carries|pumps|works)$/i;
        const targets = [...p.entities].filter(ent => ent.length >= 5 && !weakCloze.test(ent) && !new RegExp(`${ent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-|-${ent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(p.raw)).sort((a, b) => b.length - a.length);
        if (!targets.length && p.entities.length) targets.push(p.entities[p.entities.length - 1]);
        for (const target of targets) {
          const cz = buildClozeText(p.raw.replace(/\.$/, ''), target);
          if (cz && sourceHasWord(p.raw, target)) {
            pushCand(cz, target, 'if_cond', { sourceText: p.raw });
            break;
          }
        }
      }

      // 2. Counterfactual only when the note itself states the negation
      if (p.statedNegation && p.negOutcome && /\b(?:absent|impaired|without)\b/i.test(p.raw) && !/\b(?:if|when)\b.+\b(?:absent|impaired)\b/i.test(p.raw)) {
        const absentSubject = String(subject || '').replace(/^(?:if|when)\s+/i, '');
        pushCand(`What happens if ${absentSubject} is absent?`, p.negOutcome, 'if_not', { sourceText: p.raw });
      }

      // 3. Upstream / downstream only from markers in this sentence
      if (p.beforeClause) {
        pushCand(`What precedes or triggers ${subject}?`, p.beforeClause, 'before_if', { sourceText: p.raw });
      }
      if (p.afterClause) {
        pushCand(`What ${plural ? 'do' : 'does'} ${subject} lead to?`, p.afterClause, 'after_if', { sourceText: p.raw });
      }

      // 5. Visual / diagram cloze
      if (p.isVisual && p.visualLabels.length) {
        p.visualLabels.slice(0, 3).forEach((vl, li) => {
          const others = p.visualLabels.filter((_, j) => j !== li).slice(0, 3).join(' · ');
          pushCand(
            `${p.topic}: {{c1::${vl}::label ${li + 1}}}${others ? ' (' + others + ')' : ''}`,
            vl,
            'visual_cloze',
            p.imgSrc ? { imgSrc: p.imgSrc, maskIdx: li, maskCount: Math.min(4, p.visualLabels.length), sourceText: p.raw } : { sourceText: p.raw }
          );
        });
      }

      // 6. Connections only when two propositions share a distinctive term
      const linkedIdx = [];
      p.entities.forEach(ent => {
        if (String(ent).length < 5) return;
        const hits = entityMap[ent.toLowerCase()] || [];
        hits.forEach(h => { if (h !== idx && !linkedIdx.includes(h)) linkedIdx.push(h); });
      });
      if (linkedIdx.length) {
        const other = props[linkedIdx[0]];
        const shared = p.entities.find(e => String(e).length >= 5 && other.entities.some(o => o.toLowerCase() === e.toLowerCase()));
        const otherSubject = other.subject || other.anchor;
        const pairKey = [String(subject).toLowerCase(), String(otherSubject).toLowerCase()].sort().join('|');
        if (shared && String(subject).toLowerCase() !== String(otherSubject).toLowerCase() && !seen.has('conn:' + pairKey)) {
          seen.add('conn:' + pairKey);
          pushCand(
            `How do ${subject} and ${otherSubject} relate?`,
            `${p.mechanism} — ${other.mechanism}`,
            'connection',
            { sourceText: `${p.raw} ${other.raw}` }
          );
        }
      } else {
        const ex = existingTerms.find(ec => ec.entities.some(e => String(e).length >= 5 && p.entities.some(pe => pe.toLowerCase() === e.toLowerCase())) && !/^if\b.*what follows\??$/i.test(String(ec.front || '').trim()));
        if (ex) {
          const cleanRef = shorten(String(ex.front || '').replace(/[?!.]+$/g, '').trim(), 8);
          if (cleanRef && cleanRef.toLowerCase() !== String(subject || '').toLowerCase()) {
            pushCand(
              `How does ${subject} relate to “${cleanRef}”?`,
              p.mechanism,
              'connection',
              { sourceText: p.raw }
            );
          }
        }
      }
    });

    const sourceAll = String(rawText || '');
    const fitBySource = new Map();
    const fitOf = src => {
      if (!fitBySource.has(src)) fitBySource.set(src, topicFit(src));
      return fitBySource.get(src);
    };
    const ranked = candidates
      .map(c => Object.assign({}, c, {
        quality: cardQuality(c, c.sourceText || sourceAll),
        score: (c.score || 1) + cardQuality(c, c.sourceText || sourceAll) + trainingBoost(c) + fitOf(c.sourceText || sourceAll) * 0.6
      }))
      .filter(c => c.quality >= 0.55)
      .sort((a, b) => b.score - a.score);
    const selected = [];
    const usedFront = new Set();
    const take = item => {
      if (!item || selected.length >= maxCards) return;
      const key = String(item.front || '').toLowerCase();
      if (usedFront.has(key)) return;
      usedFront.add(key);
      selected.push(item);
    };
    // Grounded clinical cards still land when earlier passes have filled maxCards.
    const takeClinical = item => {
      if (!item) return;
      const key = String(item.front || '').toLowerCase();
      if (usedFront.has(key)) return;
      if (selected.length < maxCards) {
        usedFront.add(key);
        selected.push(item);
        return;
      }
      let worst = -1;
      for (let i = 0; i < selected.length; i++) {
        if (selected[i].clinical) continue;
        if (worst < 0 || (selected[i].score || 0) < (selected[worst].score || 0)) worst = i;
      }
      if (worst < 0) return;
      usedFront.delete(String(selected[worst].front || '').toLowerCase());
      usedFront.add(key);
      selected[worst] = item;
    };
    const seenSource = new Set();
    ranked.forEach(item => {
      const src = String(item.sourceText || '');
      if (!src || seenSource.has(src) || /\{\{c\d+::/.test(item.front)) return;
      seenSource.add(src);
      take(item);
    });
    // The learned cloze ratio sets how many blanks come before other question types get a turn.
    const isClozeCard = item => /\{\{c\d+::/.test(item.front);
    let clozeLeft = Math.max(1, Math.round(effClozeRatio * maxCards));
    ranked.forEach(item => {
      if (isClozeCard(item) && clozeLeft-- <= 0) return;
      take(item);
    });
    ranked.forEach(take);
    // Threshold blanks are phrases such as "60 bpm", which the single-word source check rejects.
    clinical.flat().forEach(c => {
      const blank = (String(c.front || '').match(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/i) || [])[1];
      const source = String(c.sourceText || '');
      const grounded = blank
        ? source.toLowerCase().includes(String(blank).toLowerCase())
        : groundedIn(c.back, source);
      if (!grounded || ungrammaticalFront(c.front)) return;
      takeClinical(Object.assign({}, c, { align: m.preferredAlign, score: 10, quality: 1, clinical: true }));
    });
    if (!selected.length) {
      candidates.filter(c => (groundedIn(c.back, sourceAll) || /\{\{c\d+::/.test(c.front)) && !ungrammaticalFront(c.front) && !weakAnchorFront(c.front, c.sourceText || sourceAll) && !inventedClaim(c, c.sourceText || sourceAll)).slice(0, maxCards).forEach(c => selected.push(c));
    }

    const angleCounts = {};
    selected.forEach(c => { angleCounts[c.angle] = (angleCounts[c.angle] || 0) + 1; });

    let cards = selected;
    if (typeof window !== 'undefined' && window.SFCatalog && SFCatalog.applyCardRules) {
      cards = SFCatalog.applyCardRules(selected, opts.rules);
    }
    return {
      cards,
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
    const subject = subjectOf(sentence) || extractEntities(back || sentence, 1)[0] || 'this idea';
    const implication = String(sentence || '').match(/\b(?:if|when)\s+([^,;]+)[,;]\s*(.+)/i);
    if (implication) {
      return {
        front: `What follows if ${implication[1].trim()}?`,
        back: implication[2].trim().replace(/\.$/, ''),
        angle: 'if_cond',
        genAngle: 'if_cond'
      };
    }
    const plural = pluralSubject(subject);
    const alreadyDo = /^what (?:does|do) /i.test(front);
    return {
      front: front && !alreadyDo
        ? `What ${plural ? 'do' : 'does'} ${subject} do?`
        : `${plural ? 'What are' : 'What is'} ${subject}?`,
      back: back || sentence,
      angle: 'if_cond',
      genAngle: 'if_cond'
    };
  }

  function generatePair(rawText, opts = {}) {
    const sentence = String(rawText || '').trim();
    const made = cardList(generateFromText(sentence, Object.assign({ maxCards: 6 }, opts)))
      .filter(c => cardQuality(c, c.sourceText || sentence) >= 0.55);
    const a = made[0] ? Object.assign({ genAngle: made[0].angle, sourceText: sentence }, made[0]) : rewriteVersion(null, sentence);
    const other = made.find(c => c && a && c.front !== a.front && String(c.back || '') !== String(a.back || ''))
      || made.find(c => c && a && c.front !== a.front)
      || made[1];
    const b = other ? Object.assign({ genAngle: other.angle, sourceText: sentence }, other) : rewriteVersion(a, sentence);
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
    const made = generateFromText(String(text || ''), { maxCards });
    let cards = (made && Array.isArray(made.cards) ? made.cards : []).map(c => ({ front: String(c.front || '').trim(), back: String(c.back || '').trim(), angle: c.angle || c.genAngle || 'if_cond', sourceText: String(c.sourceText || '').trim() })).filter(c => c.front && c.back);
    if (!cards.length) cards = literalPairs(text).slice(0, maxCards).map(c => Object.assign({}, c, { sourceText: sentenceSourceFor(c, text) || String(text || '').slice(0, 400) }));
    if (typeof window !== 'undefined' && window.SFCatalog && SFCatalog.applyCardRules) cards = SFCatalog.applyCardRules(cards);
    return { cards: cards.slice(0, maxCards), usedAI: false, truncated: false };
  }

  async function generateCardsFromNote(opts = {}) {
    const m = ensureMatrix();
    const res = await draftCards(String(opts.text || ''), clamp(+opts.maxCards || 24, 1, 80));
    res.cards.forEach(c => { c.angle = c.angle || c.genAngle || 'if_cond'; c.align = m.preferredAlign; });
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
      Object.assign(nc, { program: pr, year: yr, course: cr, unit: un, align: it.align, genAngle: it.angle, promptFp: fp, sourceText: String(it.sourceText || sentenceSourceFor(it, opts.text) || '').slice(0, 400) });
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
    accumulateCardFeedback,
    checkPendingCardDeductions,
    localDeductionOk,
    parsePropositions,
    generateFromText,
    generatePair,
    cardList,
    generateCardsFromNote,
    scheduleBackgroundNoteSynthesis
  };
})();
