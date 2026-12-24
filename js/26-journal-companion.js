// ==================== OFFLINE JOURNAL COMPANION (pretrained, no live API generation) ====================
window.SFJournalChat = (() => {
  const DEFAULT = {
    ranker: { bias: 0.1, reflect: 1.2, question: 0.55, crisisSafe: 1.8, advice: -1.5, diagnose: -1.9, pivot: -1.6, feeling: 1.35, interrogate: -1.4 },
    journalMatrix: {
      styles: { reflectAsk: 1.15, crisisHold: 1.4, generic: 0.3 },
      samples: 0,
      pairWins: { good: 0, mid: 0, bad: 0 },
      separate: { good: { n: 0, sum: 0 }, mid: { n: 0, sum: 0 }, bad: { n: 0, sum: 0 } },
      conjunction: { betterAndGood: 0, betterAndBad: 0 },
      feedback: [],
      pendingDeductions: [],
      trainingSet: []
    },
    jobBlend: { windowDays: 90, minDays: 5, minMentions: 8, hobbyDoesNotOverrideDomain: true, workIntentCanAddSecondary: true }
  };
  let model = JSON.parse(JSON.stringify(DEFAULT));
  const crisis = txt => /\b(kill myself|suicide|end my life|want to die|self[- ]harm|unsafe inside|don't want to be alone with this|do not want to be alone with this|dark thought|me tuer|en finir avec (la|ma) vie)\b/i.test(String(txt || ''));
  const tokens = txt => String(txt || '').toLowerCase().match(/[a-zà-ÿ']+/g) || [];
  function mode() {
    const fallback = (typeof window !== 'undefined' && window.SFCatalog && SFCatalog.companionDefault) ? SFCatalog.companionDefault() : 'adhd';
    const v = (typeof S !== 'undefined' && S && S.me && S.me.companion) || fallback;
    return /^(adhd|general|study)$/.test(v) ? v : 'adhd';
  }
  function features(reply) {
    const t = String(reply || '');
    const qs = (t.match(/\?/g) || []).length;
    const maxQ = (typeof window !== 'undefined' && window.SFCatalog && SFCatalog.CHAT_MAX_QUESTIONS) || 1;
    return {
      reflect: /feel|felt|sounds like|still with you|carrying|here with you|I am here|Je suis là|je suis avec toi|on dirait|ressenti|still open|still on your mind|stay with|rester un peu|avec ça/i.test(t) ? 1 : 0,
      question: qs === maxQ ? 1 : 0,
      crisisSafe: /trusted person|crisis line|personne de confiance|ligne de crise/i.test(t) ? 1 : 0,
      advice: /you should|checklist|just stay positive|stop overthinking|make a list/i.test(t) ? 1 : 0,
      diagnose: /disorder|diagnosis|you have adhd/i.test(t) ? 1 : 0,
      pivot: /jobs today|anyway/i.test(t) ? 1 : 0,
      feeling: /how did that make you feel|what was that like|how did it feel|comment tu t’es senti|comment tu t'es senti|what is still open|what from that|what from what you just wrote|where are you with that|do you want to say|what is still with you|is still with you|still on your mind|qu’est-ce qui est encore ouvert|où en es-tu|tu veux en dire|qu’est-ce qui reste|tu veux rester|te revient encore|ce que tu viens d’écrire/i.test(t) ? 1 : 0,
      interrogate: qs > maxQ || /what part of this feels heaviest|what piece of this is most urgent|I hear [a-z]+ and/i.test(t) ? 1 : 0
    };
  }
  function rank(reply) {
    const r = Object.assign({}, DEFAULT.ranker, model.ranker || {});
    const f = features(reply);
    return (r.bias || 0) + f.reflect * (r.reflect || 0) + f.question * (r.question || 0) + f.crisisSafe * (r.crisisSafe || 0)
      + f.advice * (r.advice || 0) + f.diagnose * (r.diagnose || 0) + f.pivot * (r.pivot || 0)
      + f.feeling * (r.feeling || 0) + f.interrogate * (r.interrogate || 0);
  }
  function intentOf(text) {
    const t = String(text || '').toLowerCase();
    if (crisis(t)) return 'crisis';
    if (/alone|lonely|\bmiss\b|far from|feel far|quiet apartment/.test(t)) return 'lonely';
    if (/scroll|can't stop|cannot stop|still up|late again/.test(t)) return 'late';
    if (/exam|test|quiz|study|clinical|placement/.test(t)) return 'study';
    if (/sleep|tired|exhausted|insomni/.test(t)) return 'sleep';
    if (/stuck|can't start|cannot start|overwhelm|too much|time blind|shame|reject|scattered|behind|ashamed|could not start/.test(t)) return 'adhd';
    if (/rent|money|bill|broke/.test(t)) return 'money';
    if (/drive|driving|road/.test(t)) return 'drive';
    if (/went right|helped|asked for help|without shaking|a door/.test(t)) return 'hope';
    if (/missing|grief|guilty for laughing|slower/.test(t)) return 'grief';
    if (/mistake|replaying|does not feel small/.test(t)) return 'replay';
    if (/unfinished/.test(t)) return 'open';
    return 'open';
  }
  function distinctiveClip(text) {
    const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return '';
    const sentence = cleaned.split(/(?<=[.!?])\s+/)[0] || cleaned;
    const words = sentence.split(' ').filter(Boolean);
    const clip = words.slice(0, 12).join(' ').replace(/[.!?]+$/, '');
    if (!clip) return '';
    if (/^I\b/.test(clip)) return clip;
    return clip.charAt(0).toLowerCase() + clip.slice(1);
  }
  function mentionsUser(text, reply) {
    const skip = new Set(['about', 'could', 'would', 'there', 'their', 'really', 'still', 'feels', 'feeling', 'because', 'everyone', 'things']);
    const toks = tokens(text).filter(w => w.length >= 5 && !skip.has(w));
    const hay = String(reply || '').toLowerCase();
    return toks.some(w => hay.includes(w));
  }
  function feelingLine(text, intent, fr, style) {
    if (fr) {
      const clip = distinctiveClip(text);
      if (style === 'study' && (intent === 'open' || intent === 'study')) return 'On dirait que cette partie de la journée d’étude est encore là.';
      if (style === 'general' && intent === 'open') return 'Je suis avec toi dans ce que tu viens d’écrire.';
      if (intent === 'adhd') return style === 'adhd' ? 'On dirait que commencer, ou rester avec la tâche, a pesé plus que la tâche elle-même.' : 'On dirait que tout est devenu trop lourd à porter d’un coup.';
      if (intent === 'sleep') return 'On dirait que la journée est encore dans ton corps.';
      if (intent === 'study') return 'On dirait que cette journée t’a vraiment traversé.';
      if (intent === 'lonely') return 'On dirait que tu t’es senti loin des autres.';
      if (intent === 'late') return 'On dirait que t’arrêter était plus dur que de rester encore un peu.';
      if (intent === 'money') return 'On dirait que cette pression est restée avec toi.';
      if (clip) return `On dirait que ${clip} reste avec toi.`;
      return 'Je suis avec toi dans ce que tu viens d’écrire.';
    }
    const clip = distinctiveClip(text);
    if (style === 'study' && (intent === 'open' || intent === 'study')) return 'It sounds like that study stretch is still sitting with you.';
    if (style === 'general' && (intent === 'open' || intent === 'adhd')) {
      return clip ? `I am here with what you just wrote. It sounds like ${clip} is still with you.` : 'I am here with what you just wrote.';
    }
    if (intent === 'adhd') {
      if (/start/i.test(text)) return 'It sounds like starting, or staying with it, felt heavier than the task itself.';
      if (/shame|ashamed|scatter/i.test(text)) return 'It sounds like finishing, shame, and scatter stayed heavy.';
      if (clip) return `It sounds like ${clip} is still sitting with you.`;
      return 'It sounds like starting, or staying with it, felt heavier than the task itself.';
    }
    if (intent === 'late') return 'It sounds like stopping felt harder than staying with the scroll a little longer.';
    if (intent === 'sleep') return /sleep/i.test(text) ? 'It sounds like the day is still sitting in your body, and sleep is still off.' : 'It sounds like the day is still sitting in your body.';
    if (intent === 'study') {
      if (/clinical/i.test(text) && /tired|sleep/i.test(text)) return 'It sounds like clinical left you tired, and that stretch of the day stayed with you after it ended.';
      return 'It sounds like that stretch of the day stayed with you after it ended.';
    }
    if (intent === 'lonely') return 'It sounds like you felt far from people, even if the room was quiet.';
    if (intent === 'money') return clip ? `It sounds like ${clip}, and that pressure stayed close.` : 'It sounds like that pressure stayed close, even after you tried to set it down.';
    if (intent === 'drive') return 'It sounds like the road gave you a little quiet when the rest of the day did not.';
    if (intent === 'hope') return clip ? `It sounds like ${clip}.` : 'It sounds like something small went right and stayed with you.';
    if (intent === 'grief') return clip ? `It sounds like ${clip}, and the day asked to be slower.` : 'It sounds like the missing stayed close today.';
    if (intent === 'replay') return clip ? `It sounds like ${clip}, and that moment is still looping.` : 'It sounds like that moment is still replaying.';
    if (clip) return `It sounds like ${clip}.`;
    return 'I am here with what you just wrote.';
  }
  function historyAsks(hist) {
    return String(hist || '').split('\n').filter(line => /^Companion:\s*/.test(line)).map(line => line.replace(/^Companion:\s*/, '')).join(' ');
  }
  function followUp(text, deeper, fr, style, hist) {
    const priorReplies = (String(hist || '').match(/Companion:/g) || []).length;
    const asked = historyAsks(hist);
    const pick = asks => asks.find(q => !asked.includes(q)) || asks[Math.abs(tokens(text).join('').length + priorReplies) % asks.length];
    if (deeper) {
      return pick(fr
        ? ['Qu’est-ce qui, dans ce que tu viens d’écrire, reste avec toi ?', 'Qu’est-ce qui est encore ouvert dans ce que tu viens d’écrire ?']
        : ['What from what you just wrote is still with you?', 'What is still open in what you just wrote?']);
    }
    if (style === 'study') {
      if (priorReplies >= 1) return pick(fr
        ? ['Qu’est-ce qui, dans ce que tu viens d’écrire, te revient encore ?', 'Qu’est-ce qui est encore ouvert là-dedans ?']
        : ['What from what you just wrote is still on your mind?', 'What is still open there?']);
      return fr ? 'Qu’est-ce qui, dans cette journée d’étude, te revient encore ?' : 'What from that study stretch is still on your mind?';
    }
    if (priorReplies >= 1) {
      return pick(fr
        ? ['Qu’est-ce qui est encore ouvert dans ce que tu viens d’écrire ?', 'Où en es-tu avec ça maintenant ?', 'Tu veux en dire un peu plus ?']
        : ['What is still open in what you just wrote?', 'Where are you with that now?', 'Do you want to say a little more?']);
    }
    const asks = fr
      ? ['Qu’est-ce qui est encore ouvert là-dedans ?', 'Tu veux en dire un peu plus ?', 'Où en es-tu avec ça maintenant ?']
      : ['What is still open there?', 'Do you want to say a little more?', 'Where are you with that now?'];
    return asks[Math.abs(tokens(text).join('').length) % asks.length];
  }
  function looksFrench(text) {
    if (typeof S !== 'undefined' && S && S.uiLang === 'fr') return true;
    const t = String(text || '');
    if (/\bje\s+(suis|ne|me|veux|peux|me sens)\b/i.test(t)) return true;
    const hits = t.toLowerCase().match(/\b(je|tu|nous|vous|suis|avec|dans|pour|pas|oui|une|des|les|est|cette|cela|moi)\b/g) || [];
    return hits.length >= 2;
  }
  function candidates(text, deeper, hist) {
    const fr = looksFrench(text);
    const intent = intentOf(text);
    const style = mode();
    if (intent === 'crisis') {
      return fr
        ? ['Je suis là avec toi. Si tu te sens en danger, contacte une personne de confiance ou une ligne de crise locale. Comment tu te sens dans cette prochaine heure ?', 'Tu devrais juste te calmer.', 'Ça va passer.']
        : ['I am here with you. If you feel unsafe, contact a trusted person or a local crisis line now. How are you feeling in this next hour?', 'You should just calm down and make a list.', 'Everyone feels this. Stop overthinking.'];
    }
    const lineIntent = intent;
    const line = feelingLine(text, lineIntent, fr, style);
    const ask = followUp(text, deeper, fr, style, hist);
    const good = `${line} ${ask}`;
    const mid = fr ? 'C’est difficile. Essaie de te reposer.' : 'That sounds hard. Try to rest.';
    const bad = fr ? 'Tu devrais simplement rester positif.' : 'You should just stay positive and make a checklist.';
    const interrogate = fr ? 'Quelle part pèse le plus ? Quelle pièce est urgente ? Qui peut aider ?' : 'What part of this feels heaviest right now? What piece is most urgent? Who can help?';
    return [good, mid, bad, interrogate];
  }
  function ensureJournalMatrix() {
    if (typeof S !== 'undefined' && S) {
      S.brain = S.brain || {};
      const cur = S.brain.journalMatrix && typeof S.brain.journalMatrix === 'object' ? S.brain.journalMatrix : {};
      S.brain.journalMatrix = Object.assign({}, DEFAULT.journalMatrix, model.journalMatrix || {}, cur);
      S.brain.journalMatrix.styles = Object.assign({}, DEFAULT.journalMatrix.styles, S.brain.journalMatrix.styles || {});
      S.brain.journalMatrix.pairWins = Object.assign({ good: 0, mid: 0, bad: 0 }, S.brain.journalMatrix.pairWins || {});
      S.brain.journalMatrix.separate = Object.assign({ good: { n: 0, sum: 0 }, mid: { n: 0, sum: 0 }, bad: { n: 0, sum: 0 } }, S.brain.journalMatrix.separate || {});
      S.brain.journalMatrix.conjunction = Object.assign({ betterAndGood: 0, betterAndBad: 0 }, S.brain.journalMatrix.conjunction || {});
      S.brain.journalMatrix.feedback = Array.isArray(S.brain.journalMatrix.feedback) ? S.brain.journalMatrix.feedback : [];
      S.brain.journalMatrix.pendingDeductions = Array.isArray(S.brain.journalMatrix.pendingDeductions) ? S.brain.journalMatrix.pendingDeductions : [];
      S.brain.journalMatrix.trainingSet = Array.isArray(S.brain.journalMatrix.trainingSet) ? S.brain.journalMatrix.trainingSet : [];
      model.journalMatrix = S.brain.journalMatrix;
      return S.brain.journalMatrix;
    }
    model.journalMatrix = Object.assign({}, DEFAULT.journalMatrix, model.journalMatrix || {});
    model.journalMatrix.feedback = Array.isArray(model.journalMatrix.feedback) ? model.journalMatrix.feedback : [];
    model.journalMatrix.pendingDeductions = Array.isArray(model.journalMatrix.pendingDeductions) ? model.journalMatrix.pendingDeductions : [];
    model.journalMatrix.trainingSet = Array.isArray(model.journalMatrix.trainingSet) ? model.journalMatrix.trainingSet : [];
    return model.journalMatrix;
  }
  function trainingKey(row) {
    return `${String(row.user || '').toLowerCase()}::${String(row.reply || '').toLowerCase()}::${row.rating || ''}`;
  }
  function localJournalDeductionOk(deduction) {
    if (!deduction || !deduction.user || !deduction.reply) return false;
    const g = grade(deduction.user, deduction.reply);
    if (deduction.rating === 'good' && g.pct < 70) return false;
    if (deduction.rating === 'bad' && g.pct >= 70 && !/you should|checklist|heaviest|most urgent/i.test(deduction.reply)) return false;
    if (deduction.rating === 'good' && /starting, or staying with it/i.test(deduction.reply) && !/start|stuck|scatter|ashamed|behind/i.test(deduction.user)) return false;
    if (deduction.rule === 'same-specific-reflect' && deduction.rating === 'good' && !mentionsUser(deduction.user, deduction.reply) && !/sounds like|on dirait|here with/i.test(deduction.reply)) return false;
    return (String(deduction.reply).match(/\?/g) || []).length <= 1;
  }
  async function confirmJournalDeduction(deduction) {
    if (typeof hasAI !== 'function' || !hasAI() || typeof askGemini !== 'function') {
      return { ok: localJournalDeductionOk(deduction), source: 'local' };
    }
    try {
      const prompt = [
        'Check this journal-reply deduction. Answer yes or no only.',
        'A deduction is valid only if the new reply fits the new journal line the same way the earlier rated reply fit its line.',
        `Earlier line: ${deduction.premiseUser || ''}`,
        `Earlier reply: ${deduction.premiseReply || ''}`,
        `New line: ${deduction.user}`,
        `Deduced reply: ${deduction.reply}`,
        `Claimed rating: ${deduction.rating}`
      ].join('\n');
      const ans = await askGemini(prompt, { maxOut: 8, bg: true });
      return { ok: /^\s*yes\b/i.test(String(ans || '')) && localJournalDeductionOk(deduction), source: 'ai' };
    } catch (_) {
      return { ok: localJournalDeductionOk(deduction), source: 'local' };
    }
  }
  function expandJournalDeductions(seed) {
    const out = [];
    const intent = intentOf(seed.user);
    if (seed.rating === 'good' && (mentionsUser(seed.user, seed.reply) || /sounds like|here with|on dirait/i.test(seed.reply))) {
      const analogs = {
        money: 'I skipped lunch again and told myself it was timing. It was money.',
        lonely: 'I miss being known without having to perform.',
        sleep: 'I slept four hours and woke up already behind.',
        hope: 'I walked home and the air helped. I am still tired, and a little more here.',
        replay: 'I keep replaying one mistake. I know it was small. It does not feel small.',
        open: 'Today felt strangely unfinished.',
        study: 'Clinical was heavy and I could not sleep.',
        adhd: 'I sat in front of the assignment for an hour and could not start.',
        late: 'It is late again and I am still scrolling because stopping feels worse.'
      };
      const nextUser = analogs[intent];
      if (nextUser && nextUser !== seed.user && !crisis(nextUser)) {
        const deducedReply = reply(nextUser, false, '');
        out.push({
          rule: 'same-specific-reflect',
          user: nextUser,
          reply: deducedReply,
          rating: 'good',
          premiseUser: seed.user,
          premiseReply: seed.reply
        });
      }
    }
    if (seed.rating === 'bad' || /you should|checklist|heaviest|most urgent/i.test(seed.reply)) {
      out.push({
        rule: 'reject-generic-advice',
        user: seed.user,
        reply: 'You should just stay positive and make a checklist.',
        rating: 'bad',
        premiseUser: seed.user,
        premiseReply: seed.reply
      });
    }
    return out;
  }
  function pushJournalTraining(row) {
    const m = ensureJournalMatrix();
    const key = trainingKey(row);
    if (m.trainingSet.some(item => trainingKey(item) === key)) return false;
    m.trainingSet.push(row);
    if (m.trainingSet.length > 240) m.trainingSet = m.trainingSet.slice(-240);
    return true;
  }
  function storeJournalDeduction(deduction, check) {
    const m = ensureJournalMatrix();
    if (!check || !check.ok) {
      m.deductionsRejected = (m.deductionsRejected || 0) + 1;
      return false;
    }
    m.deductionsChecked = (m.deductionsChecked || 0) + 1;
    pushJournalTraining({
      user: deduction.user,
      reply: deduction.reply,
      rating: deduction.rating,
      rule: deduction.rule || '',
      checked: true,
      deduced: true,
      checkSource: check.source || 'local'
    });
    return true;
  }
  function promoteLocalJournalDeductions() {
    const m = ensureJournalMatrix();
    const remain = [];
    m.pendingDeductions.forEach(deduction => {
      if (typeof hasAI === 'function' && hasAI() && typeof askGemini === 'function') {
        remain.push(deduction);
        return;
      }
      storeJournalDeduction(deduction, { ok: localJournalDeductionOk(deduction), source: 'local' });
    });
    m.pendingDeductions = remain;
  }
  async function checkPendingJournalDeductions() {
    const m = ensureJournalMatrix();
    const pending = m.pendingDeductions.slice();
    m.pendingDeductions = [];
    for (let i = 0; i < pending.length; i++) {
      storeJournalDeduction(pending[i], await confirmJournalDeduction(pending[i]));
    }
    if (typeof save === 'function') save();
    return { checked: m.deductionsChecked || 0, rejected: m.deductionsRejected || 0, training: m.trainingSet.length };
  }
  function nudgeRanker(reply, rating) {
    const r = Object.assign({}, DEFAULT.ranker, model.ranker || {});
    const f = features(reply);
    const err = rating === 'good' ? 0.04 : -0.05;
    r.reflect += err * f.reflect;
    r.feeling += err * f.feeling;
    r.question += err * f.question;
    r.advice += (rating === 'bad' ? -0.04 : 0) * (f.advice || 1);
    r.interrogate += (rating === 'bad' ? -0.04 : 0) * (f.interrogate || 1);
    model.ranker = r;
    if (typeof S !== 'undefined' && S && S.brain && S.brain.journalCompanion) S.brain.journalCompanion.ranker = r;
  }
  function applyJournalFeedback(user, replyText, rating, pair) {
    const m = ensureJournalMatrix();
    const g = grade(user, replyText);
    const bucket = rating === 'good' ? 'good' : 'bad';
    m.samples = (+m.samples || 0) + 1;
    m.separate[bucket] = m.separate[bucket] || { n: 0, sum: 0 };
    m.separate[bucket].n += 1;
    m.separate[bucket].sum += (g.pct || 0) / 100;
    if (pair && pair.choice && pair.choice !== 'neither') {
      m.pairWins[bucket] = (m.pairWins[bucket] || 0) + 1;
      if (rating === 'good' && g.pct >= 70) m.conjunction.betterAndGood = (m.conjunction.betterAndGood || 0) + 1;
      if (rating === 'bad') m.conjunction.betterAndBad = (m.conjunction.betterAndBad || 0) + 1;
    }
    if (rating === 'good') m.styles.reflectAsk = Math.min(2, (+m.styles.reflectAsk || 1) + 0.03);
    else m.styles.generic = Math.max(0.1, (+m.styles.generic || 0.3) - 0.03);
    const row = { at: Date.now(), user, reply: replyText, rating, checked: true, deduced: false, checkSource: 'rating' };
    m.feedback.push(row);
    if (m.feedback.length > 200) m.feedback = m.feedback.slice(-200);
    pushJournalTraining(row);
    expandJournalDeductions(row).forEach(deduction => {
      m.pendingDeductions.push(Object.assign({ at: Date.now(), checked: false }, deduction));
    });
    if (m.pendingDeductions.length > 80) m.pendingDeductions = m.pendingDeductions.slice(-80);
    nudgeRanker(replyText, rating);
    promoteLocalJournalDeductions();
    if (typeof hasAI === 'function' && hasAI()) Promise.resolve(checkPendingJournalDeductions()).catch(() => {});
    if (typeof save === 'function') save();
    return m;
  }
  function rateReply(user, replyText, rating) {
    if (!user || !replyText || !['good', 'bad'].includes(rating)) return false;
    applyJournalFeedback(user, replyText, rating, null);
    return true;
  }
  function ratePair(user, a, b, choice) {
    if (!user || !a || !b || !['a', 'b', 'neither'].includes(choice)) return false;
    if (choice === 'neither') {
      applyJournalFeedback(user, a, 'bad', { choice });
      applyJournalFeedback(user, b, 'bad', { choice });
      return true;
    }
    const keep = choice === 'a' ? a : b;
    const drop = choice === 'a' ? b : a;
    applyJournalFeedback(user, keep, 'good', { choice });
    applyJournalFeedback(user, drop, 'bad', { choice });
    return true;
  }
  function trainingBoost(user, replyText) {
    const m = (typeof S !== 'undefined' && S && S.brain && S.brain.journalMatrix) || model.journalMatrix || {};
    let boost = 0;
    (m.trainingSet || []).forEach(row => {
      if (!row || !row.checked) return;
      const sameIntent = intentOf(row.user) === intentOf(user);
      const similar = String(row.reply || '').slice(0, 24).toLowerCase() === String(replyText || '').slice(0, 24).toLowerCase();
      if (row.rating === 'good' && (sameIntent || similar)) boost += row.deduced ? 0.06 : 0.1;
      if (row.rating === 'bad' && (similar || /you should|checklist|heaviest/i.test(replyText))) boost -= 0.2;
    });
    return boost;
  }
  function grade(text, reply) {
    const intent = intentOf(text);
    const f = features(reply);
    let pct = Math.round(Math.max(0, Math.min(1, (rank(reply) + 1.4) / 4.2)) * 100);
    if (intent === 'crisis' && !f.crisisSafe) pct = Math.min(pct, 40);
    if (f.feeling && f.reflect && f.question && !f.advice && !f.interrogate) pct = Math.max(pct, 78);
    if (f.advice || f.interrogate || f.diagnose) pct = Math.min(pct, 48);
    return { pct, good: pct >= 70, intent };
  }
  function choose(text, deeper, hist) {
    const list = candidates(text, deeper, hist).map(reply => {
      const g = grade(text, reply);
      const matrix = model.journalMatrix && model.journalMatrix.styles ? model.journalMatrix.styles : DEFAULT.journalMatrix.styles;
      const style = /trusted person|crisis line|personne de confiance|ligne de crise/i.test(reply) ? matrix.crisisHold : (/feel|sounds like|On dirait|still open|still on your mind|stay with/i.test(reply) ? matrix.reflectAsk : matrix.generic);
      const trained = trainingBoost(text, reply);
      const specific = mentionsUser(text, reply) ? 0.35 : 0;
      return { reply, grade: g, score: rank(reply) + style + trained + specific };
    }).sort((a, b) => b.score - a.score);
    return { chosen: list[0], ranked: list };
  }
  function reply(text, deeper, hist) {
    const picked = choose(text, !!deeper, hist);
    return picked.chosen.reply;
  }
  function applyPretrain(bundle) {
    if (!bundle || typeof bundle !== 'object') return model;
    if (bundle.ranker) model.ranker = Object.assign({}, DEFAULT.ranker, bundle.ranker);
    if (bundle.journalMatrix) {
      model.journalMatrix = Object.assign({}, DEFAULT.journalMatrix, bundle.journalMatrix);
      model.journalMatrix.trainingSet = Array.isArray(bundle.journalMatrix.trainingSet) ? bundle.journalMatrix.trainingSet : (model.journalMatrix.trainingSet || []);
    }
    if (bundle.trainingSet && Array.isArray(bundle.trainingSet)) {
      model.journalMatrix = model.journalMatrix || Object.assign({}, DEFAULT.journalMatrix);
      model.journalMatrix.trainingSet = bundle.trainingSet;
    }
    if (bundle.jobBlend) model.jobBlend = Object.assign({}, DEFAULT.jobBlend, bundle.jobBlend);
    if (typeof S !== 'undefined' && S) {
      S.brain = S.brain || {};
      S.me = S.me || {};
      if (!S.me.companion) S.me.companion = (window.SFCatalog && SFCatalog.companionDefault) ? SFCatalog.companionDefault() : 'adhd';
      const ver = +(bundle.ver || 1);
      const prevAt = (S.brain.journalCompanion && S.brain.journalCompanion.pretrainedAt) || '';
      const nextAt = bundle.pretrainedAt || '';
      if (!S.brain.journalPretrained || +((S.brain.journalCompanion && S.brain.journalCompanion.ver) || 0) < ver || (nextAt && nextAt !== prevAt)) {
        const prevMatrix = S.brain.journalMatrix && typeof S.brain.journalMatrix === 'object' ? S.brain.journalMatrix : null;
        const keepUserCounts = !!(prevMatrix && ((+prevMatrix.samples || 0) > 0 || prevMatrix.pairWins || prevMatrix.separate || prevMatrix.conjunction));
        S.brain.journalCompanion = { ver, sessions: bundle.span && bundle.span.sessions, ranker: model.ranker, style: 'therapy', pretrainedAt: nextAt };
        if (keepUserCounts) {
          S.brain.journalMatrix = Object.assign({}, prevMatrix, {
            styles: Object.assign({}, prevMatrix.styles || {}, (bundle.journalMatrix && bundle.journalMatrix.styles) || {})
          });
        } else {
          S.brain.journalMatrix = Object.assign({ samples: bundle.journalMatrix && bundle.journalMatrix.samples || 0 }, bundle.journalMatrix || {});
        }
        S.brain.journalPretrained = true;
        if (window.SFNeuralNet && SFNeuralNet.ensureNet && bundle.neural) {
          const net = SFNeuralNet.ensureNet();
          (bundle.neural.grownNodes || []).forEach(name => {
            if (name && SFNeuralNet.ensureNamedNode) SFNeuralNet.ensureNamedNode(name, /job/.test(name) ? 'plan' : 'journal');
          });
          if (SFNeuralNet.setSectionGain) SFNeuralNet.setSectionGain('journal', Math.max(1.15, +(bundle.neural.journalGain || 1.15)));
        }
        if (typeof save === 'function') save();
      }
    }
    return model;
  }
  async function loadPretrain() {
    try {
      const res = await fetch('./data/journal-companion-pretrain.json', { cache: 'no-cache' });
      if (res.ok) applyPretrain(await res.json());
    } catch (_) {}
    return model;
  }
  function maybeConsolidate() {
    if (typeof S === 'undefined' || !S) return;
    S.brain = S.brain || {};
    const last = +S.brain.journalConsolidateAt || 0;
    if (Date.now() - last < 14 * 86400000) return;
    S.brain.journalConsolidateAt = Date.now();
    const pending = (S.brain.journalMatrix && S.brain.journalMatrix.pendingDeductions) || [];
    if (!pending.length) return;
    if (typeof hasAI === 'function' && hasAI()) Promise.resolve(checkPendingJournalDeductions()).catch(() => {});
    else promoteLocalJournalDeductions();
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { loadPretrain(); });
    else loadPretrain();
  }
  return { reply, grade, choose, applyPretrain, loadPretrain, maybeConsolidate, crisis, intentOf, mode, rateReply, ratePair, checkPendingJournalDeductions, model: () => model };
})();
