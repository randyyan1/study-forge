// ==================== OFFLINE JOURNAL COMPANION (pretrained, no live API generation) ====================
window.SFJournalChat = (() => {
  const DEFAULT = {
    ranker: { bias: 0.1, reflect: 1.2, question: 0.55, crisisSafe: 1.8, advice: -1.5, diagnose: -1.9, pivot: -1.6, feeling: 1.35, interrogate: -1.4 },
    journalMatrix: { styles: { reflectAsk: 1.15, crisisHold: 1.4, generic: 0.3 }, samples: 0 },
    jobBlend: { windowDays: 90, minDays: 5, minMentions: 8, hobbyDoesNotOverrideDomain: true, workIntentCanAddSecondary: true }
  };
  let model = JSON.parse(JSON.stringify(DEFAULT));
  // Safety check: phrases that skip normal replies and show a crisis line.
  // A word list cannot catch everything, so keep a visible crisis line in the chat screen too.
  const URGENT_EN = /\b(kill(ing)? myself|suicid\w*|end(ing)? (my life|it all)|want(ed)? to die|wanna die|no reason to (live|go on)|better off without me|self[- ]?harm\w*|hurt(ing)? myself|unsafe inside|(don't|do not) want to be alone with this|dark thought)\b/i;
  const URGENT_FR = /\b((veux|envie de) mourir|me tuer|en finir avec (la|ma) vie|(veux|envie d'en) finir(?! avec)|(aucune|plus de|pas de) raison de vivre|me faire du mal|idées noires)/i;
  const plain = txt => String(txt || '').replace(/’/g, "'"); // phones type curly apostrophes
  const crisis = txt => URGENT_EN.test(plain(txt)) || URGENT_FR.test(plain(txt));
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
    if (/stuck|can't start|cannot start|overwhelm|too much|time blind|shame|reject|scattered|behind|ashamed/.test(t)) return 'adhd';
    if (/rent|money|bill|broke/.test(t)) return 'money';
    if (/drive|driving|road/.test(t)) return 'drive';
    return 'open';
  }
  function feelingLine(text, intent, fr, style) {
    if (fr) {
      if (style === 'study' && (intent === 'open' || intent === 'study')) return 'On dirait que cette partie de la journée d’étude est encore là.';
      if (style === 'general' && intent === 'open') return 'Je suis avec toi dans ce que tu viens d’écrire.';
      if (intent === 'adhd') return style === 'adhd' ? 'On dirait que commencer, ou rester avec la tâche, a pesé plus que la tâche elle-même.' : 'On dirait que tout est devenu trop lourd à porter d’un coup.';
      if (intent === 'sleep') return 'On dirait que la journée est encore dans ton corps.';
      if (intent === 'study') return 'On dirait que cette journée t’a vraiment traversé.';
      if (intent === 'lonely') return 'On dirait que tu t’es senti loin des autres.';
      if (intent === 'late') return 'On dirait que t’arrêter était plus dur que de rester encore un peu.';
      if (intent === 'money') return 'On dirait que cette pression est restée avec toi.';
      return 'Je suis avec toi dans ce que tu viens d’écrire.';
    }
    if (style === 'study' && (intent === 'open' || intent === 'study')) return 'It sounds like that study stretch is still sitting with you.';
    if (style === 'general' && (intent === 'open' || intent === 'adhd')) return 'I am here with what you just wrote.';
    if (intent === 'adhd') return 'It sounds like starting, or staying with it, felt heavier than the task itself.';
    if (intent === 'late') return 'It sounds like stopping felt harder than staying with the scroll a little longer.';
    if (intent === 'sleep') return 'It sounds like the day is still sitting in your body.';
    if (intent === 'study') return 'It sounds like that stretch of the day stayed with you after it ended.';
    if (intent === 'lonely') return 'It sounds like you felt far from people, even if the room was quiet.';
    if (intent === 'money') return 'It sounds like that pressure stayed close, even after you tried to set it down.';
    if (intent === 'drive') return 'It sounds like the road gave you a little quiet when the rest of the day did not.';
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
      // Only one possible answer: nothing here can be out-ranked by the scoring.
      return fr || URGENT_FR.test(plain(text))
        ? ['Je suis inquiet pour ta sécurité. Appelle ou texte le 9-8-8 maintenant (ligne de crise). En cas de danger immédiat, appelle le 911.']
        : ['I am concerned about your safety. Call or text 9-8-8 now (crisis line). If you are in immediate danger, call 911.'];
    }
    const lineIntent = style === 'adhd' && (intent === 'open' || intent === 'study') ? (intent === 'study' ? 'study' : 'adhd') : intent;
    const line = feelingLine(text, lineIntent, fr, style);
    const ask = followUp(text, deeper, fr, style, hist);
    const good = `${line} ${ask}`;
    const mid = fr ? 'C’est difficile. Essaie de te reposer.' : 'That sounds hard. Try to rest.';
    const bad = fr ? 'Tu devrais simplement rester positif.' : 'You should just stay positive and make a checklist.';
    const interrogate = fr ? 'Quelle part pèse le plus ? Quelle pièce est urgente ? Qui peut aider ?' : 'What part of this feels heaviest right now? What piece is most urgent? Who can help?';
    return [good, mid, bad, interrogate];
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
  function liveMatrix() {
    if (typeof S !== 'undefined' && S && S.brain) {
      if (S.brain.journalCompanion && S.brain.journalCompanion.ranker) {
        model.ranker = Object.assign({}, DEFAULT.ranker, model.ranker || {}, S.brain.journalCompanion.ranker);
      }
      if (S.brain.journalMatrix && typeof S.brain.journalMatrix === 'object') {
        model.journalMatrix = Object.assign({}, DEFAULT.journalMatrix, model.journalMatrix || {}, S.brain.journalMatrix, {
          styles: Object.assign({}, DEFAULT.journalMatrix.styles, (model.journalMatrix && model.journalMatrix.styles) || {}, S.brain.journalMatrix.styles || {})
        });
      }
    }
    return model.journalMatrix && model.journalMatrix.styles ? model.journalMatrix.styles : DEFAULT.journalMatrix.styles;
  }
  function choose(text, deeper, hist) {
    const matrix = liveMatrix();
    const list = candidates(text, deeper, hist).map(reply => {
      const g = grade(text, reply);
      const style = /trusted person|crisis line|personne de confiance|ligne de crise/i.test(reply) ? matrix.crisisHold : (/feel|sounds like|On dirait|still open|still on your mind|stay with/i.test(reply) ? matrix.reflectAsk : matrix.generic);
      return { reply, grade: g, score: rank(reply) + style };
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
    if (bundle.journalMatrix) model.journalMatrix = Object.assign({}, DEFAULT.journalMatrix, bundle.journalMatrix);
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
    if (typeof hasAI !== 'function' || !hasAI() || typeof S === 'undefined') return;
    S.brain = S.brain || {};
    const last = +S.brain.journalConsolidateAt || 0;
    if (Date.now() - last < 14 * 86400000) return;
    S.brain.journalConsolidateAt = Date.now();
  }
  function featureKey(reply) {
    const f = features(reply);
    return [f.reflect, f.question, f.feeling, f.advice, f.interrogate, f.crisisSafe, f.diagnose, f.pivot].join('');
  }
  function bumpRanker(reply, good) {
    model.ranker = Object.assign({}, DEFAULT.ranker, model.ranker || {});
    const f = features(reply);
    const dir = good ? 1 : -1;
    Object.keys(f).forEach(k => {
      if (!f[k]) return;
      model.ranker[k] = Math.max(-3, Math.min(3, (+model.ranker[k] || 0) + dir * 0.04));
    });
    if (typeof S !== 'undefined' && S) {
      S.brain = S.brain || {};
      S.brain.journalCompanion = S.brain.journalCompanion || {};
      S.brain.journalCompanion.ranker = model.ranker;
      S.brain.journalMatrix = S.brain.journalMatrix || { styles: Object.assign({}, DEFAULT.journalMatrix.styles), samples: 0 };
      const jm = S.brain.journalMatrix;
      jm.samples = (+jm.samples || 0) + 1;
      jm.pairWins = jm.pairWins && typeof jm.pairWins === 'object' ? jm.pairWins : { good: 0, bad: 0 };
      jm.separate = jm.separate && typeof jm.separate === 'object' ? jm.separate : { good: { n: 0, sum: 0 }, bad: { n: 0, sum: 0 } };
      jm.conjunction = jm.conjunction && typeof jm.conjunction === 'object' ? jm.conjunction : { betterAndGood: 0, betterAndBad: 0 };
      jm.styles = Object.assign({}, DEFAULT.journalMatrix.styles, jm.styles || {});
      const bucket = good ? 'good' : 'bad';
      jm.pairWins[bucket] = (+jm.pairWins[bucket] || 0) + 1;
      jm.separate[bucket] = jm.separate[bucket] || { n: 0, sum: 0 };
      jm.separate[bucket].n = (+jm.separate[bucket].n || 0) + 1;
      jm.separate[bucket].sum = (+jm.separate[bucket].sum || 0) + (good ? 1 : 0.2);
      const styleKey = /trusted person|crisis line/i.test(reply) ? 'crisisHold' : (/feel|sounds like|still open|still on your mind/i.test(reply) ? 'reflectAsk' : 'generic');
      jm.styles[styleKey] = Math.max(0.15, Math.min(2.2, (+jm.styles[styleKey] || 1) + (good ? 0.04 : -0.05)));
      model.journalMatrix = jm;
    }
  }
  function explicitReplyRating(rows, reply) {
    let rating = null;
    (Array.isArray(rows) ? rows : []).forEach(row => {
      if (!row || row.deduced || !reply) return;
      if (row.reply === reply && (row.good === true || row.good === false)) rating = !!row.good;
      else if (rating == null && row.better === reply) rating = true;
      else if (rating == null && row.worse === reply) rating = false;
    });
    return rating;
  }
  function deductionBase(rows, deduced, fallback) {
    const from = deduced && deduced.from;
    if (deduced && (deduced.fromGood === true || deduced.fromGood === false)) {
      return { reply: from || '', good: !!deduced.fromGood, user: deduced.fromUser || '' };
    }
    const matches = (Array.isArray(rows) ? rows : []).filter(r => r && !r.deduced && from && (r.reply === from || r.better === from));
    for (let i = matches.length - 1; i >= 0; i--) {
      const source = matches[i];
      const rated = source.reply === from && (source.good === true || source.good === false)
        ? !!source.good
        : (source.better === from ? true : null);
      if (rated != null) return { reply: from, good: rated, user: source.user || '' };
    }
    return fallback || { reply: '', good: false, user: '' };
  }
  function expandDeductions(rows) {
    const extra = [];
    const known = Array.isArray(rows) ? rows : [];
    known.forEach(row => {
      if (!row || row.deduced) return;
      if (row.reply && (row.good === true || row.good === false)) {
        const key = featureKey(row.reply);
        const sourceGood = !!row.good;
        known.forEach(other => {
          if (!other || other === row || !other.reply || other.deduced) return;
          if (other.reply === row.reply || featureKey(other.reply) !== key) return;
          if (explicitReplyRating(known, other.reply) != null) return;
          extra.push({
            user: other.user || row.user || '',
            reply: other.reply,
            good: sourceGood,
            deduced: true,
            rule: 'if-features-equal-then-same-rating',
            from: row.reply,
            fromGood: sourceGood,
            fromUser: row.user || ''
          });
        });
      }
      if (row.better && row.worse) {
        extra.push({
          user: row.user || '',
          reply: row.worse,
          good: false,
          deduced: true,
          rule: 'if-better-then-other-worse',
          from: row.better,
          fromGood: true,
          fromUser: row.user || ''
        });
      }
    });
    const seen = new Set(known.map(x => `${x.reply}|${x.good}`));
    return extra.filter(x => {
      const k = `${x.reply}|${x.good}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  async function validateDeduction(base, deduced) {
    const local = grade(deduced.user || base.user || '', deduced.reply);
    const localOk = deduced.good ? local.pct >= 60 : local.pct < 72;
    if (typeof hasAI !== 'function' || !hasAI() || typeof askGemini !== 'function') return localOk;
    try {
      const premise = base && (base.good === true || base.good === false) ? base : { reply: base && base.reply, good: false, user: base && base.user };
      const r = await askGemini(`Check this training deduction. A user marked this journal companion reply as ${premise.good ? 'good' : 'not good'}:\n"${String(premise.reply || '').slice(0, 400)}"\nThe app deduced that this other reply should also be ${deduced.good ? 'good' : 'not good'}:\n"${String(deduced.reply || '').slice(0, 400)}"\nIs the deduction logically sound? Reply yes or no only.`, { maxOut: 8, bg: true });
      return /^y/i.test(String(r && r.text || '').trim());
    } catch (_) {
      return localOk;
    }
  }
  async function applyUserFeedback(entry) {
    if (!entry || typeof S === 'undefined') return null;
    S.brain = S.brain || {};
    S.brain.journalFeedback = Array.isArray(S.brain.journalFeedback) ? S.brain.journalFeedback : [];
    const row = {
      at: Date.now(),
      user: String(entry.user || ''),
      reply: String(entry.reply || ''),
      good: entry.good == null ? null : !!entry.good,
      better: entry.better || '',
      worse: entry.worse || '',
      kind: entry.kind || 'good'
    };
    S.brain.journalFeedback.push(row);
    if (S.brain.journalFeedback.length > 80) S.brain.journalFeedback = S.brain.journalFeedback.slice(-80);
    const trained = new Set();
    if (row.reply && row.good != null && row.reply !== row.better) {
      bumpRanker(row.reply, row.good);
      trained.add(row.reply);
    }
    if (row.better) {
      bumpRanker(row.better, true);
      trained.add(row.better);
    }
    if (row.worse) {
      bumpRanker(row.worse, false);
      trained.add(row.worse);
    }
    if (row.better && row.worse && S.brain.journalMatrix) {
      S.brain.journalMatrix.conjunction = S.brain.journalMatrix.conjunction || { betterAndGood: 0, betterAndBad: 0 };
      S.brain.journalMatrix.conjunction.betterAndGood = (+S.brain.journalMatrix.conjunction.betterAndGood || 0) + 1;
    }
    const deduced = expandDeductions(S.brain.journalFeedback);
    for (const d of deduced) {
      const fallback = row.better ? { reply: row.better, good: true, user: row.user } : row;
      const ok = await validateDeduction(deductionBase(S.brain.journalFeedback, d, fallback), d);
      if (!ok) continue;
      d.validated = true;
      S.brain.journalFeedback.push(d);
      if (!trained.has(d.reply) && explicitReplyRating(S.brain.journalFeedback, d.reply) == null) bumpRanker(d.reply, d.good);
      trained.add(d.reply);
    }
    if (S.brain.journalFeedback.length > 120) S.brain.journalFeedback = S.brain.journalFeedback.slice(-120);
    if (window.SFNeuralNet && SFNeuralNet.trainStep) {
      SFNeuralNet.trainStep('journal', row.good === false ? 0.28 : 0.86, undefined, { source: 'journal-feedback', kind: row.kind });
    }
    if (typeof save === 'function') save();
    return { row, deduced: deduced.length };
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { loadPretrain(); });
    else loadPretrain();
  }
  return { reply, grade, choose, applyPretrain, loadPretrain, maybeConsolidate, applyUserFeedback, expandDeductions, crisis, intentOf, mode, model: () => model };
})();
