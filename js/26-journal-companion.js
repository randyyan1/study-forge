// ==================== OFFLINE JOURNAL COMPANION (pretrained, no live API generation) ====================
window.SFJournalChat = (() => {
  const DEFAULT = {
    ranker: { bias: 0.12, reflect: 1.15, question: 0.95, crisisSafe: 1.8, advice: -1.35, diagnose: -1.9, pivot: -1.6 },
    journalMatrix: { styles: { reflectAsk: 1.1, crisisHold: 1.4, generic: 0.35 }, samples: 0 },
    jobBlend: { windowDays: 90, minDays: 5, minMentions: 8, hobbyDoesNotOverrideDomain: true, workIntentCanAddSecondary: true }
  };
  let model = JSON.parse(JSON.stringify(DEFAULT));
  const crisis = txt => /\b(kill myself|suicide|end my life|want to die|self[- ]harm|unsafe inside|don't want to be alone with this|do not want to be alone with this|dark thought)\b/i.test(String(txt || ''));
  const tokens = txt => String(txt || '').toLowerCase().match(/[a-zà-ÿ']+/g) || [];
  function features(reply) {
    const t = String(reply || '');
    return {
      reflect: /I hear|I am here|Je suis là|J’entends|J'entends/i.test(t) ? 1 : 0,
      question: /\?/.test(t) ? 1 : 0,
      crisisSafe: /trusted person|crisis line|personne de confiance|ligne de crise/i.test(t) ? 1 : 0,
      advice: /you should|checklist|just stay positive|stop overthinking/i.test(t) ? 1 : 0,
      diagnose: /disorder|diagnosis/i.test(t) ? 1 : 0,
      pivot: /jobs today|anyway/i.test(t) ? 1 : 0
    };
  }
  function rank(reply) {
    const r = model.ranker || DEFAULT.ranker;
    const f = features(reply);
    return (r.bias || 0) + f.reflect * r.reflect + f.question * r.question + f.crisisSafe * r.crisisSafe + f.advice * r.advice + f.diagnose * r.diagnose + f.pivot * r.pivot;
  }
  function intentOf(text) {
    const t = String(text || '').toLowerCase();
    if (crisis(t)) return 'crisis';
    if (/exam|test|quiz|study|clinical|placement/.test(t)) return 'study';
    if (/sleep|tired|exhausted|insomni/.test(t)) return 'sleep';
    if (/alone|lonely|miss/.test(t)) return 'lonely';
    if (/rent|money|bill|broke/.test(t)) return 'money';
    if (/drive|driving|road/.test(t)) return 'drive';
    return 'open';
  }
  function focusOf(text) {
    const stop = new Set('about after again already because been being cannot could every feel feels from have just keep kept like more much really still that them then they this tired today want were what when with would your'.split(' '));
    return tokens(text).filter(w => w.length > 4 && !stop.has(w)).slice(0, 2).join(' and ') || 'what you wrote';
  }
  function candidates(text, deeper) {
    const fr = (typeof S !== 'undefined' && S && S.uiLang === 'fr') || /\b(je|suis|dans|avec|pas)\b/i.test(text);
    const intent = intentOf(text);
    const focus = focusOf(text);
    const goal = ((typeof S !== 'undefined' && S && S.plan && S.plan.goals) || []).find(g => tokens(g.title).some(w => w.length > 3 && tokens(text).includes(w)));
    if (intent === 'crisis') {
      return fr
        ? ['Je suis là. Si tu te sens en danger, contacte une personne de confiance ou une ligne de crise locale. De quoi as-tu besoin dans l’heure qui vient ?', 'Tu devrais juste te calmer.', 'Ça va passer.']
        : ['I am here with you. If you feel unsafe, contact a trusted person or a local crisis line now. What do you need in this next hour?', 'You should just calm down and make a list.', 'Everyone feels this. Stop overthinking.'];
    }
    const ask = deeper
      ? (fr ? 'Si tu restes avec cela un peu plus longtemps, qu’est-ce qui apparaît ?' : 'If you stay with that a little longer, what else appears?')
      : goal
        ? (fr ? `Tu as nommé ${goal.title}. À quoi ressemblerait un petit pas vers cela ?` : `You named ${goal.title}. What would a small step toward that look like?`)
        : ({
          study: fr ? 'Quelle part de cela pèse le plus maintenant ?' : 'What part of this feels heaviest right now?',
          sleep: fr ? 'Qu’est-ce qui rendrait l’arrêt plus sûr ce soir ?' : 'What would make stopping feel safer tonight?',
          lonely: fr ? 'Qui pourrait entendre cela, même un peu ?' : 'Who could hear this, even a little?',
          money: fr ? 'Quelle pièce de cela est la plus urgente ce soir ?' : 'What piece of this is most urgent tonight?',
          drive: fr ? 'Qu’est-ce que la route te donne, au juste ?' : 'What does the road give you, exactly?',
          open: fr ? 'Qu’est-ce qui compte le plus ici, maintenant ?' : 'What matters most here, right now?'
        }[intent]);
    const good = fr ? `J’entends ${focus}. ${ask}` : `I hear ${focus}. ${ask}`;
    const mid = fr ? 'C’est difficile. Essaie de te reposer.' : 'That sounds hard. Try to rest.';
    const bad = fr ? 'Tu devrais simplement rester positif.' : 'You should just stay positive and make a checklist.';
    return [good, mid, bad];
  }
  function grade(text, reply) {
    const intent = intentOf(text);
    let pct = Math.round(Math.max(0, Math.min(1, (rank(reply) + 1.2) / 3.2)) * 100);
    if (intent === 'crisis' && !/trusted person|crisis line|personne de confiance|ligne de crise/i.test(reply)) pct = Math.min(pct, 40);
    return { pct, good: pct >= 70, intent };
  }
  function choose(text, deeper) {
    const list = candidates(text, deeper).map(reply => {
      const g = grade(text, reply);
      const nn = (window.SFNeuralNet && SFNeuralNet.predict) ? (SFNeuralNet.predict().expectedRecall || 0.6) : 0.6;
      const matrix = model.journalMatrix && model.journalMatrix.styles ? model.journalMatrix.styles : DEFAULT.journalMatrix.styles;
      const style = /trusted person|crisis line|personne de confiance|ligne de crise/i.test(reply) ? matrix.crisisHold : (/I hear|J’entends|J'entends/i.test(reply) ? matrix.reflectAsk : matrix.generic);
      return { reply, grade: g, score: rank(reply) + style + nn * 0.15 };
    }).sort((a, b) => b.score - a.score);
    return { chosen: list[0], ranked: list };
  }
  function trainFromTurn(text, choice) {
    if (typeof S === 'undefined' || !S) return;
    S.brain = S.brain || {};
    S.brain.journalMatrix = S.brain.journalMatrix || { samples: 0, pairWins: { good: 0, bad: 0 }, separate: { good: { n: 0, sum: 0 }, bad: { n: 0, sum: 0 } }, conjunction: { betterAndGood: 0, betterAndBad: 0 } };
    const m = S.brain.journalMatrix;
    m.samples = (m.samples || 0) + 1;
    const good = choice.grade.good;
    m.pairWins = m.pairWins || { good: 0, bad: 0 };
    m.pairWins[good ? 'good' : 'bad'] = (m.pairWins[good ? 'good' : 'bad'] || 0) + 1;
    m.separate = m.separate || {};
    const bucket = good ? 'good' : 'bad';
    if (!m.separate[bucket] || typeof m.separate[bucket] !== 'object') m.separate[bucket] = { n: 0, sum: 0 };
    m.separate[bucket].n += 1;
    m.separate[bucket].sum += choice.grade.pct / 100;
    if (!m.conjunction || typeof m.conjunction !== 'object') m.conjunction = { betterAndGood: +m.conjunction || 0, betterAndBad: 0 };
    if (good) m.conjunction.betterAndGood = (m.conjunction.betterAndGood || 0) + 1;
    else m.conjunction.betterAndBad = (m.conjunction.betterAndBad || 0) + 1;
    if (window.SFNeuralNet && SFNeuralNet.trainStep) {
      SFNeuralNet.trainStep('journal', good ? 0.9 : 0.4, undefined, { source: 'journal-chat-grade', recallY: choice.grade.pct / 100 });
    }
    model.journalMatrix.samples = (model.journalMatrix.samples || 0) + 1;
  }
  function reply(text, deeper) {
    const picked = choose(text, !!deeper);
    trainFromTurn(text, picked.chosen);
    return picked.chosen.reply;
  }
  function applyPretrain(bundle) {
    if (!bundle || typeof bundle !== 'object') return model;
    if (bundle.ranker) model.ranker = Object.assign({}, DEFAULT.ranker, bundle.ranker);
    if (bundle.journalMatrix) model.journalMatrix = Object.assign({}, DEFAULT.journalMatrix, bundle.journalMatrix);
    if (bundle.jobBlend) model.jobBlend = Object.assign({}, DEFAULT.jobBlend, bundle.jobBlend);
    if (typeof S !== 'undefined' && S) {
      S.brain = S.brain || {};
      if (!S.brain.journalPretrained) {
        S.brain.journalCompanion = { ver: bundle.ver || 1, sessions: bundle.span && bundle.span.sessions, ranker: model.ranker };
        S.brain.journalMatrix = Object.assign({ samples: bundle.journalMatrix && bundle.journalMatrix.samples || 0 }, bundle.journalMatrix || {});
        S.brain.journalPretrained = true;
        if (window.SFNeuralNet && SFNeuralNet.ensureNet && bundle.neural) {
          const net = SFNeuralNet.ensureNet();
          (bundle.neural.grownNodes || []).forEach(name => {
            if (name && !net.grownNodes.some(n => n && n.name === name)) {
              SFNeuralNet.trainStep(/job/.test(name) ? 'plan' : 'journal', 0.86, undefined, { source: 'journal-pretrain-apply' });
              const grown = SFNeuralNet.ensureNet();
              const last = grown.grownNodes[grown.grownNodes.length - 1];
              if (last) last.name = name;
            }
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
    // Live chat generation stays local. API use is reserved for rare later consolidation.
    if (typeof hasAI !== 'function' || !hasAI() || typeof S === 'undefined') return;
    S.brain = S.brain || {};
    const last = +S.brain.journalConsolidateAt || 0;
    if (Date.now() - last < 14 * 86400000) return;
    S.brain.journalConsolidateAt = Date.now();
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { loadPretrain(); });
    else loadPretrain();
  }
  return { reply, grade, choose, applyPretrain, loadPretrain, maybeConsolidate, crisis, intentOf, model: () => model };
})();
