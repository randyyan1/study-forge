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
  // Safety check: phrases that skip normal replies and show a crisis line.
  // A word list cannot catch everything, so keep a visible crisis line in the chat screen too.
  const URGENT_EN = /\b(don't|do not) (want|wanna) (to )?(live(?!\s+(?:anymore\s+)?(?:in|at|with|on|like|through|here|there|alone)\b)(?:\s+anymore)?|be alive)\b|\b(kill(ing)? myself|suicid\w*|end(ing)? (my life|it all)|want(ed)? to die|wanna die|no reason to (live|go on)|better off without me|self[- ]?harm\w*|hurt(ing)? myself|unsafe inside|(don't|do not) want to be alone with this|dark thought)\b/i;
  const URGENT_FR = /\b(ne\s+veux\s+(?:plus|pas)\s+(?:de\s+)?vivre(?!\s+(?:(?:ici|l[àa]|avec|seule?s?|dans|chez)\b|(?:à|a)(?=\s|$|[^\wà-ÿ])))|n'ai\s+plus\s+(?:envie|le goût)\s+de\s+vivre(?!\s+(?:(?:ici|l[àa]|avec|seule?s?|dans|chez)\b|(?:à|a)(?=\s|$|[^\wà-ÿ])))|(veux|envie de) mourir|me tuer|en finir avec (la|ma) vie|(veux|envie d'en) finir(?! avec)|(aucune|plus de|pas de) raison de vivre|me faire du mal|idées noires)/i;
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
  function clinicalShift(text) {
    return /\b(?:night|day|evening|clinical|work) shifts?\b|\b(?:my|the|that|this) shift\b|\b(?:after|through|during|before) (?:the |my |that |this )?shift\b|\bshift (?:starts|ended|ends|left)\b/i.test(String(text || ''));
  }
  function intentOf(text) {
    const t = String(text || '').toLowerCase();
    if (crisis(t)) return 'crisis';
    if (/\bexams?\b|\bquiz(?:zes)?\b|freeze tomorrow|looks ready|\bexamen\b/.test(t)) return 'exam';
    if (/old kitchen/.test(t)) return 'grief';
    if (/less alone|felt less alone/.test(t)) return 'hope';
    if (/alone|lonely|\bmiss\b|far from|feel far|quiet apartment|nobody asked|being known|group chat|messages with fine|parent asked|said fine|moved here|wanted to call|invited me|seul|seule|loin de/.test(t)) return 'lonely';
    if (/scroll|still up|late again|can't stop scrolling|cannot stop scrolling|défil/.test(t)) return 'late';
    if (/sleep|insomni|slept four|bargaining with tomorrow|asking for rest|tired in my bones|sommeil|dormi/.test(t) && !/clinical|placement|patient|disappear into|clinique/.test(t)) return 'sleep';
    if (/clinical|placement|patient|\bclinic\b|disappear into|clinique|preceptor|attending|mind went white/.test(t) || clinicalShift(t)) return 'clinical';
    if (/\b(?:rent|money|bills?|broke|groceries|grocer|bus pass|loyer|argent)\b/.test(t) || /it was money|skipped lunch/.test(t)) return 'money';
    if (/thin wire|resilient|costs too much|another task|tired, not noble/.test(t)) return 'burnout';
    if (/went right|asked for help|without shaking|a door|air helped|a little more here|grade i wanted/.test(t)) return 'hope';
    if (/missing|grief|guilty for laughing|need the day to be slower|date came back|room felt wrong|old kitchen/.test(t)) return 'grief';
    if (/mistake|replaying|replayed|does not feel small|spoken up/.test(t)) return 'replay';
    if (/tired of pretending|pretending the week|not in crisis/.test(t)) return 'open';
    if (/tired|exhausted|épuisé|fatigué/.test(t) && !/tired of choosing|tired of pretending/.test(t)) return 'sleep';
    if (/stuck|can't start|cannot start|could not start|overwhelm|too much|time blind|shame|reject|scattered|ashamed|feels like a wall|feel stupid|need(?:ing)? so much time|commencer|dispers|honte|bloqu/.test(t)) return 'adhd';
    if (/behind/.test(t) && (/feel(?:s|ing)?\s+behind|felt\s+behind/i.test(t) || !/(?:left(?:\s+behind)?|leave)\s+(?:my |the )?(?:forgotten\s+)?notebook(?:\s+behind)?|left behind\s+(?:my |the )?(?:forgotten\s+)?notebook|(?:my |the )?(?:forgotten\s+)?notebook(?:\s+was)?\s+left behind/i.test(t))) return 'adhd';
    if (/drive|driving|\broad\b/.test(t)) return 'drive';
    if (/\bstudy\b|studying|étudier/.test(t)) return 'study';
    return 'open';
  }
  function priorStudentText(hist) {
    return String(hist || '').split('\n').filter(line => /^Student:\s*/.test(line)).map(line => line.replace(/^Student:\s*/, '')).join(' ');
  }
  function threadIntent(text, hist) {
    const now = intentOf(text);
    if (now !== 'open' && now !== 'study') return now;
    const prior = intentOf(priorStudentText(hist));
    if (prior && prior !== 'open' && prior !== 'crisis') return prior;
    return now;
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
  function echoOverlap(user, reply) {
    const stop = new Set(['about','could','would','there','their','really','still','feels','feeling','because','everyone','things','sounds','like']);
    const u = tokens(user).filter(w => w.length > 3 && !stop.has(w));
    if (!u.length) return 0;
    const hay = String(reply || '').toLowerCase();
    return u.filter(w => hay.includes(w)).length / u.length;
  }
  function inventsStudyStretch(user, reply) {
    const said = String(reply || '');
    const line = String(user || '');
    if (!/study stretch|journée d['’]étude/i.test(said)) return false;
    if (/\bstudy\b|studying|étudier/i.test(line)) return false;
    // Study style intentionally answers clinical lines with the study-stretch matcher.
    // That reply is tone-deaf only outside study style.
    if (mode() === 'study') return false;
    return intentOf(line) === 'clinical';
  }
  function findTrainedReply(text) {
    const rows = journalTrainingRows();
    const key = String(text || '').trim().toLowerCase();
    const hits = rows.filter(row => row && row.checked && row.rating === 'good' && String(row.user || '').trim().toLowerCase() === key && row.reply && echoOverlap(text, row.reply) <= 0.35 && !/you should|checklist|that stretch of the day stayed with you|sounds like I /i.test(row.reply) && !inventsStudyStretch(text, row.reply));
    hits.sort((a, b) => echoOverlap(text, a.reply) - echoOverlap(text, b.reply));
    return hits[0] ? String(hits[0].reply) : '';
  }
  // Everyday lines that match none of the specific replies. Each entry covers a kind of
  // moment, not one sentence, and is skipped when the matched word is negated.
  const EVERYDAY = {
    en: [
      [/\b(?:med(?:ication)? error|wrong (?:dose|patient|answer|room)|messed up|screwed up)\b/i, 'It sounds like the slip is still on your mind, along with what it could have meant.'],
      [/\b(?:mix(?:ed|ing)? up|confus(?:ed|ing)|(?:don['’]t|do not|didn['’]t|did not|can['’]t|cannot) (?:understand|get it|remember))\b/i, 'It sounds like this keeps tangling, even after you have gone over it.', 'any'],
      [/\b(?:argued|argument|fought|yelled|shouted|had a fight)\b/i, 'It sounds like the disagreement did not end when the talking did.'],
      [/\b(?:heard nothing back|no reply|never heard back|haven['’]t heard back|have not heard back|ghosted)\b/i, 'It sounds like you put yourself forward, and the silence is hard to read.', 'any'],
      [/\b(?:rejected|rejection|turned (?:me )?down|did not get the|didn['’]t get the)\b/i, 'It sounds like that no took something out of the day.', 'any'],
      [/\b(?:did not|didn['’]t) say (?:anything|a word)\b|\bkept (?:it )?quiet\b|\bbit my tongue\b/i, 'It sounds like something bothered you, and it went unsaid.', 'any'],
      [/\b(?:nervous|anxious|worried|worrying|dreading|stressed)\b/i, 'It sounds like the worry got there before the thing itself did.'],
      [/\b(?:frustrated|frustrating|annoyed|annoying|irritated|unfair)\b/i, 'It sounds like this rubbed against you, and it has not smoothed out yet.'],
      [/\b(?:sad|cried|crying|heartbroken|upset)\b/i, 'It sounds like the sadness was close to the surface.'],
      [/\b(?:stayed in bed|did nothing all day|wasted the (?:day|evening|weekend))\b/i, 'It sounds like the day stayed small, and that may be all there was room for.'],
      [/\b(?:skipped|missed|put off|procrastinated)\b/i, 'It sounds like the plan slipped, and part of you noticed.'],
      [/\b(?:headache|migraine|nauseous|sick|sore)\b/i, 'It sounds like your body was asking for some of the attention today.'],
      [/\b(?:got|received|scored) (?:an? )?(?:\d{1,3}\s*(?:%|percent)?|[A-F][+-]?)(?=\s+(?:on|in)\b)/, 'It sounds like the number is in, and you are still working out what it means to you.'],
      [/\b(?:finally|actually) (?:understood|understand|got it|clicked|made sense)\b|\bit clicked\b/i, 'It sounds like something came into focus, and that is worth noticing.', 'good'],
      [/\b(?:proud|pleased with)\b/i, 'It sounds like there is some real pride in that.', 'good'],
      [/\b(?:grateful|thankful)\b/i, 'It sounds like something good reached you, and you let it in.', 'good'],
      [/\b(?:excited|can['’]t wait|looking forward)\b/i, 'It sounds like part of you is already leaning toward it.', 'good'],
      [/\b(?:laughed|had fun|great time|good time|enjoyed)\b/i, 'It sounds like that time felt easy, and some of it came with you.', 'good'],
      [/\b(?:happy|glad|passed|went well)\b/i, 'It sounds like that went the way you hoped, and you let yourself notice.', 'good']
    ],
    fr: [
      [/\b(?:erreur de médicament|mauvaise dose|trompée?)(?![a-zà-ÿ])/i, 'On dirait que l’erreur te suit encore, avec ce qu’elle aurait pu vouloir dire.'],
      [/\b(?:je mélange|confond|confus|ne comprends pas)/i, 'On dirait que ça continue de s’emmêler, même après y être revenu.', 'any'],
      [/\b(?:disput|engueul|chicane)/i, 'On dirait que le désaccord ne s’est pas arrêté avec la conversation.'],
      [/\b(?:pas eu de réponse|aucune nouvelle|sans nouvelles)/i, 'On dirait que tu t’es avancé, et que le silence est difficile à lire.', 'any'],
      [/\b(?:nerveu(?:x|se)|anxieu(?:x|se)|inqui[eè]te?|stressée?)(?![a-zà-ÿ])/i, 'On dirait que l’inquiétude est arrivée avant la chose elle-même.'],
      [/\b(?:frustrée?|énervée?|agacée?|injuste)(?![a-zà-ÿ])/i, 'On dirait que ça a frotté, et que ce n’est pas encore apaisé.'],
      [/\b(?:triste|pleuré)(?![a-zà-ÿ])/i, 'On dirait que la tristesse était tout près.'],
      [/\b(?:restée? au lit|rien fait de la journée)/i, 'On dirait que la journée est restée petite, et que c’est peut-être tout ce qu’il y avait de place.', 'any'],
      [/\b(?:sauté|manqué|repoussé)(?![a-zà-ÿ])/i, 'On dirait que le plan a glissé, et qu’une part de toi l’a remarqué.'],
      [/\b(?:enfin compris|vraiment compris)/i, 'On dirait que quelque chose s’est éclairci, et que ça mérite d’être remarqué.', 'good'],
      [/\b(?:fière?)(?![a-zà-ÿ])/i, 'On dirait qu’il y a une vraie fierté là-dedans.', 'good'],
      [/\b(?:hâte|content|contente|heureu(?:x|se)|réussi)(?![a-zà-ÿ])/i, 'On dirait que quelque chose de bon a trouvé sa place aujourd’hui.', 'good'],
      [/\b(?:avons ri|a ri|on a rigolé|bien amusée?s?)(?![a-zà-ÿ])/i, 'On dirait que ce moment était léger, et qu’il en reste un peu.', 'good']
    ]
  };
  // Stay with the plain reply when a line is darker than its everyday words suggest.
  const HEAVY = /\b(?:die|died|dying|dead|death|disappear|gone|worthless|hopeless|pointless|alone|empty|hate|myself|anymore|funeral|mort|morte|mourir|décéd|disparaître|seule?|vide|déteste)/i;
  function everydayScene(text, fr) {
    const t = String(text || '');
    if (HEAVY.test(t)) return '';
    const negated = fr
      ? /(?:\b(?:pas|jamais|plus|rien)(?:\s+[\wà-ÿ]+){0,2}\s*)$/i
      : /(?:\b(?:not|never|no|without|hardly)|n['’]t)(?:\s+\w+){0,2}\s*$/i;
    const rows = fr ? EVERYDAY.fr : EVERYDAY.en;
    const hits = rows.filter(([re, , kind]) => {
      const m = re.exec(t);
      return m && (kind === 'any' || !negated.test(t.slice(0, m.index)));
    });
    return hits.length ? hits[0][1] : '';
  }
  function mentionsUser(text, reply) {
    const skip = new Set(['about', 'could', 'would', 'there', 'their', 'really', 'still', 'feels', 'feeling', 'because', 'everyone', 'things']);
    const toks = tokens(text).filter(w => w.length >= 5 && !skip.has(w));
    const hay = String(reply || '').toLowerCase();
    return toks.some(w => hay.includes(w));
  }
  function feelingLine(text, intent, fr, style, hist) {
    const t = String(text || '');
    const follow = String(hist || '').includes('Companion:');
    if (fr) {
      if (/dit que je comprenais|rien compris/i.test(t)) return 'On dirait que tu as dit comprendre, et que rien n’était vraiment clair.';
      if (/resté devant la salle|devant la salle/i.test(t)) return 'On dirait que rester devant la salle était plus facile que d’y entrer.';
      if (/rangé mon bureau|au lieu d’ouvrir|au lieu d'ouvrir/i.test(t)) return 'On dirait que ranger a pris la place d’ouvrir le chapitre.';
      if (/message du professeur|ne l’ai pas ouvert|ne l'ai pas ouvert/i.test(t)) return 'On dirait que le message est arrivé, et qu’il est resté fermé.';
      if (/souligné toute la page/i.test(t) && /rien retenu/i.test(t)) return 'On dirait que la page a été marquée, et que le sens n’est pas resté.';
      if (/tuteur a souri/i.test(t) && /j['’]ai cru/i.test(t) && /raté quelque chose/i.test(t)) return 'On dirait que le sourire a été lu comme un manque, même sans un mot.';
      if (/préparé mon sac/i.test(t) && /oublié le cahier/i.test(t) && !/(?:pas|jamais)(?:\s+[A-Za-zÀ-ÿ0-9_]+){0,2}\s+oublié(?:\s+le)?\s+cahier/i.test(t)) return 'On dirait que le sac était prêt, et que le cahier est resté derrière.';
      if (/gardé une place/i.test(t) && /assis derrière/i.test(t)) return 'On dirait qu’une place était là, et que tu t’es mis un rang plus loin.';
      if (/écrit des excuses/i.test(t) && /les ai effacées/i.test(t) && !/notes/i.test(t)) return 'On dirait que le mot a été écrit, puis retiré avant de partir.';
      if (style === 'study' && (intent === 'open' || intent === 'study' || intent === 'exam' || intent === 'clinical')) return 'On dirait que cette partie de la journée d’étude est encore là.';
      if (style === 'general' && intent === 'open') return 'Je suis avec toi dans ce que tu viens d’écrire.';
      if (intent === 'adhd') {
        if (/honte|aide/i.test(t)) return 'On dirait que demander de l’aide a laissé de la honte, même si c’était nécessaire.';
        return /commencer|start/i.test(t) ? 'On dirait que commencer, ou rester avec la tâche, a pesé plus que la tâche elle-même.' : 'On dirait que le travail a demandé plus que ce que tu avais de disponible.';
      }
      if (intent === 'exam') return 'On dirait que l’examen occupe encore beaucoup de place, même loin de la page.';
      if (intent === 'clinical') return 'On dirait que ce moment clinique est resté avec toi après le quart.';
      if (intent === 'sleep') return 'On dirait que la journée est encore dans ton corps.';
      if (intent === 'study') return 'On dirait que cette journée t’a vraiment traversé.';
      if (intent === 'lonely') return 'On dirait que le contact a manqué, même s’il y avait des messages autour.';
      if (intent === 'late') return 'On dirait que t’arrêter était plus dur que de rester encore un peu.';
      if (intent === 'money') return 'On dirait que cette pression d’argent est restée tout près.';
      if (intent === 'burnout') return 'On dirait que même les bonnes choses coûtent trop cher en ce moment.';
      if (intent === 'hope') return 'On dirait qu’une petite chose a tenu, même si le reste était lourd.';
      if (intent === 'grief') return 'On dirait que le manque est encore dans la pièce, et que la journée demande à être plus lente.';
      if (intent === 'replay') return 'On dirait que ce moment continue de revenir, même si une part de toi le dit petit.';
      if (intent === 'drive') return 'On dirait que la route t’a donné un peu de calme.';
      if (/menti|allais bien/i.test(t)) return 'On dirait que dire que ça allait a laissé le reste de côté.';
      if (/retard|paniqu/i.test(t)) return 'On dirait que l’attente a fait monter la tension, avant même d’arriver.';
      if (/après le cours|aucune question/i.test(t)) return 'On dirait que la question est restée pour toi, même une fois le cours fini.';
      if (/relu la même page|rien n’est resté|rien n'est resté/i.test(t)) return 'On dirait que relire n’a pas suffi à garder ce que tu venais de lire.';
      if (/sans réponse|me sens loin/i.test(t)) return 'On dirait que le silence après ce message t’a laissé plus à l’écart.';
      if (/assis au fond|rien dit/i.test(t)) return 'On dirait que rester au fond t’a permis de ne rien dire.';
      if (/ouvert le livre|refermé/i.test(t)) return 'On dirait que le livre a été ouvert, puis refermé presque aussitôt.';
      if (/pas faim|dîner était prêt/i.test(t)) return 'On dirait que le repas était là, et que l’appétit n’a pas suivi.';
      if (/dans le couloir|entrer me semblait/i.test(t)) return 'On dirait que rester dans le couloir était plus facile que d’entrer.';
      if (/raccroché tout de suite|dit que ça allait/i.test(t)) return 'On dirait que l’appel s’est fermé juste après avoir dit que ça allait.';
      if (/café était froid|bu quand même/i.test(t)) return 'On dirait que tu as bu le café même s’il n’était plus comme tu le voulais.';
      if (/devant la porte|pas frappé/i.test(t)) return 'On dirait que rester devant la porte était plus facile que de frapper.';
      if (/relu le message|pas répondu/i.test(t)) return 'On dirait que le message a été relu, et que la réponse est restée en attente.';
      if (/stylo a glissé|recommencé la page/i.test(t)) return 'On dirait qu’un trait de trop a fait recommencer toute la page.';
      if (/unfinished|inachev/i.test(t)) return 'On dirait que la journée est restée ouverte, sans vraiment se fermer.';
      return everydayScene(t, true) || 'On dirait que ce que tu viens d’écrire est encore là.';
    }
    if (/coffee I did not want|barista would stop looking/i.test(t)) return 'It sounds like the purchase was less about the drink and more about ending the look.';
    if (/notes are neat|cannot explain the pathway/i.test(t)) return 'It sounds like the page stayed tidy, and saying it out loud still did not come.';
    if (/got the answer right|doubted the way/i.test(t)) return 'It sounds like getting it right still left a doubt about how you got there.';
    if (/laundry has been clean|clean in the basket/i.test(t)) return 'It sounds like the clean clothes stayed put, and the next step did not happen.';
    if (/textbook open on the desk|looks like I started/i.test(t)) return 'It sounds like the book was left open so the start would look already underway.';
    if (/quiet after the argument|louder than the argument/i.test(t)) return 'It sounds like the hush afterward carried more weight than the words before it.';
    if (/yes sit in my chest|felt the yes/i.test(t)) return 'It sounds like the yes was given, and it stayed heavy afterward.';
    if (/calendar has the deadline|have not opened the file/i.test(t)) return 'It sounds like the date was already set, and the file stayed closed.';
    if (/cannot make myself begin|not failing/i.test(t)) return 'It sounds like beginning is the stuck place, even while the work itself is not the fear.';
    if (/feedback said clear|comment in the margin/i.test(t)) return 'It sounds like the useful part of the note dropped away, and only the side note stayed.';
    if (/lunch with the team|did not taste the food/i.test(t)) return 'It sounds like you stayed through the meal, and the food never really arrived for you.';
    if (/roommate knocked|headphones were louder/i.test(t)) return 'It sounds like the knock was answered by turning the sound up instead.';
    if (/finished one card|arranging the rest/i.test(t)) return 'It sounds like one item was done, and the rest of the time went into sorting the pile.';
    if (/practiced the speech|lost it in the hallway/i.test(t)) return 'It sounds like the words were there in practice, and they left once you reached the hall.';
    if (/watched without typing|group chat kept going/i.test(t)) return 'It sounds like the chat kept moving, and you stayed outside it without typing.';
    if (/sleep at eleven|already one/i.test(t)) return 'It sounds like the plan to rest was set, and the hour moved past it.';
    if (/left the study group early|told them I had a call/i.test(t)) return 'It sounds like you left early and gave a reason that ended the questions.';
    if (/underlined the whole page/i.test(t) && /could not say what the paragraph meant/i.test(t)) return 'It sounds like the page was marked, and the meaning still did not stay.';
    if (/tutor smiled/i.test(t) && /smile meant I had missed/i.test(t)) return 'It sounds like the smile was read as a miss, even without a word.';
    if (/packed my bag/i.test(t) && /(?:(?:left(?:\s+behind)?|forgot|misplaced)\s+(?:my |the )?(?:forgotten\s+)?notebook|forgotten\s+(?:my |the )notebook|(?:my |the )?(?:forgotten\s+)?notebook\s+was\s+(?:left(?:\s+behind)?|forgotten|misplaced))/i.test(t) && !/(?:\bnever\b|\bnot\b|n['’]t)(?:\s+\w+){0,2}\s+(?:left(?:\s+behind)?|forgot|forget|forgotten|misplaced)\s+(?:my |the )?(?:forgotten\s+)?notebook/i.test(t) && !/(?:my |the )?(?:forgotten\s+)?notebook\s+was\s+(?:not|never)\s+(?:left(?:\s+behind)?|forgotten|misplaced)/i.test(t) && !/with (?:my |the )?(?:\w+\s+){0,2}notebook|put the (?:\w+\s+){0,2}notebook|still have the (?:forgotten\s+)?notebook|notebook (?:was )?in (?:it|the bag|my bag)/i.test(t)) return 'It sounds like the bag was ready, and the notebook stayed behind.';
    if (/drafted the apology/i.test(t) && /deleted it/i.test(t)) return 'It sounds like the apology was written, then taken back before it could go.';
    if (/wash the glassware that was not mine/i.test(t)) return 'It sounds like you stayed to finish a task that was not yours.';
    if (/name was on the list/i.test(t) && /checked it twice/i.test(t)) return 'It sounds like the list already had you, and checking it still did not settle that.';
    if (/recording played/i.test(t) && /staring at the wall/i.test(t)) return 'It sounds like the recording ran, and your attention was somewhere else.';
    if (/shoes were by the door/i.test(t) && /had not gone in/i.test(t)) return 'It sounds like you were ready at the door, and going in still did not happen.';
    if (/group decided without me/i.test(t) && /said that was fine|called that fine|said it was fine(?!\s+to\b)/i.test(t)) return 'It sounds like the decision happened without you, and you called that fine.';
    if (/rewrote the subject line/i.test(t) && /never opened a new message/i.test(t)) return 'It sounds like the heading kept changing, and the message itself was never started.';
    if (/repeated their sentence back/i.test(t) && !/group chat/i.test(t)) return 'It sounds like their words came back out, and yours stayed unsaid.';
    if (/bus was early/i.test(t) && /still felt late/i.test(t)) return 'It sounds like the ride arrived ahead of time, and you still felt behind.';
    if (/graded paper/i.test(t) && /did not turn it over/i.test(t)) return 'It sounds like the sheet stayed turned away, and reading it waited.';
    if (/friend said proud/i.test(t) && /changed the topic to the weather/i.test(t)) return 'It sounds like the kind words landed, and the subject moved somewhere safer.';
    if (/highlighter ran dry/i.test(t) && /reason to stop/i.test(t) && !/scrolling/i.test(t)) return 'It sounds like the marker stopping became a reason to stop too.';
    if (/opened the calendar/i.test(t) && /saw tomorrow/i.test(t) && /closed the laptop/i.test(t) && !/without looking/i.test(t)) return 'It sounds like the next day was on the screen, and the computer closed on it.';
    if (/said I was fine before anyone asked/i.test(t)) return 'It sounds like the easy answer came out first, with no question yet.';
    if (/reread|lecture slide|words stopped meaning/i.test(t) && !/exam|quiz|examen/i.test(t)) return 'It sounds like the same page kept going and the meaning stopped landing.';
    if (/borrow my notes|said yes even though/i.test(t)) return 'It sounds like you agreed, and the cost of that yes stayed with you.';
    if (/elevator was broken|climbed six flights/i.test(t)) return 'It sounds like the climb took what you needed before the day even started.';
    if (/stop after one episode|next one started/i.test(t)) return 'It sounds like stopping was the plan, and the next stretch started anyway.';
    if (/write-up was fine|stayed late rewriting/i.test(t)) return 'It sounds like the okay you were given did not settle the work.';
    if (/cafeteria closed|vending machine/i.test(t)) return 'It sounds like the meal you meant to have was replaced by whatever was left.';
    if (/woke up before the alarm|counting what I had not finished/i.test(t)) return 'It sounds like the unfinished list was already waiting when you woke.';
    if (/group project message|did not want to be the one who answered/i.test(t)) return 'It sounds like answering first felt heavier than leaving the message unread.';
    if (/belong in this seminar|did not say that out loud/i.test(t)) return 'It sounds like the doubt about belonging stayed unspoken.';
    if (/timer went off|had not opened the reading/i.test(t)) return 'It sounds like the hour ended before the pages were started.';
    if (/sent money|relieved and smaller/i.test(t)) return 'It sounds like the help arrived, and it still left you feeling smaller.';
    if (/cancelled the walk|regretted staying in/i.test(t)) return 'It sounds like staying in was the safer choice, and the regret came after.';
    if (/lecture recording|closed it before the first minute/i.test(t)) return 'It sounds like starting the recording and leaving it happened almost together.';
    if (/lab coat|smelled like the ward/i.test(t)) return 'It sounds like the ward was still on you after you got home.';
    if (/said I was busy so I would not have to explain|would not have to explain why I was quiet/i.test(t)) return 'It sounds like being busy kept the quiet from needing an explanation.';
    if (/rehearsing an apology|apology I did not owe/i.test(t)) return 'It sounds like you were already preparing to answer for something that was not yours.';
    if (/highlighted every line|could not say what the chapter/i.test(t)) return 'It sounds like the marks were there, and the chapter still did not stay.';
    if (/saved me a chair|sat through the hour without speaking/i.test(t)) return 'It sounds like a place was kept for you, and you still stayed quiet through it.';
    if (/stared at the receipt/i.test(t)) return 'It sounds like the receipt kept the purchase in front of you after it was done.';
    if (/heard only the one correction/i.test(t)) return 'It sounds like the kind part of the feedback did not outweigh the correction.';
    if (/would call and then watched the phone/i.test(t)) return 'It sounds like the call was promised, and then the moment passed without it.';
    if (/laughed too loudly/i.test(t)) return 'It sounds like a laugh was followed by a worry about how it landed.';
    if (/never reached the second/i.test(t)) return 'It sounds like the first paragraph took the whole stretch, and the next one stayed closed.';
    if (/asked if I had eaten and I said yes/i.test(t)) return 'It sounds like the question was answered quickly, and the fuller answer stayed behind.';
    if (/closed the laptop without looking/i.test(t)) return 'It sounds like the result was there, and you stepped away before reading it.';
    if (/walked home the long way|apartment felt too quiet/i.test(t)) return 'It sounds like the longer way home kept you from walking straight into the quiet.';
    if (/did not want anyone to ask a second time/i.test(t)) return 'It sounds like saying you were fine was meant to stop the next question.';
    if (/library until closing|same blank page/i.test(t)) return 'It sounds like the hours passed and the page stayed as blank as when you sat down.';
    if (/same hoodie three days|choosing clothes/i.test(t)) return 'It sounds like even getting dressed became one more task than you had room for.';
    if (/turned it face down|without reading the name/i.test(t)) return 'It sounds like the message arrived and you set it aside before seeing who it was.';
    if (/practice question was one I had seen|still got it wrong/i.test(t)) return 'It sounds like seeing the question before did not make the miss any smaller.';
    if (/lunch at my desk|called the afternoon productive/i.test(t)) return 'It sounds like the meal was folded into the work, and the pause never quite happened.';
    if (/switch shifts and I said yes/i.test(t)) return 'It sounds like the yes came before you had looked at your own week.';
    if (/bus window was cold|forehead there/i.test(t)) return 'It sounds like the ride was spent holding still against the glass.';
    if (/left it for later again|saw the subject line/i.test(t)) return 'It sounds like opening it was as far as it got, and the rest was put off again.';
    if (/clinical ended early|extra hour/i.test(t)) return 'It sounds like the unexpected free hour did not know where to go after the shift ended.';
    if (/understood the pathway|could not redraw/i.test(t)) return 'It sounds like saying you understood came easier than putting the pathway back on the page.';
    if (/texted a photo|heart and nothing else/i.test(t)) return 'It sounds like the reply stayed small, even though more could have been said.';
    if (/alarm went off twice|five more minutes/i.test(t)) return 'It sounds like waking took a second negotiation after the first alarm.';
    if (/walked into the exam room|hands were already cold/i.test(t)) return 'It sounds like the exam was already in your body before the questions started.';
    if (/badge in my bag|still feel like I am on the floor/i.test(t)) return 'It sounds like the shift stayed with you even after the badge was put away.';
    if (/reading was short|whole evening to start/i.test(t)) return 'It sounds like beginning the pages took most of the available time.';
    if (/smiled when they cancelled|felt bad for the smile/i.test(t)) return 'It sounds like the smile came first, and a harder feeling followed it.';
    if (/preceptor said good job|finding the mistake/i.test(t)) return 'It sounds like the praise did not stop you from searching for the mistake afterward.';
    if (/rewrote the same sentence|did not send the email/i.test(t)) return 'It sounds like the sentence kept being rewritten, and sending it stayed unfinished.';
    if (/seminar ended|stayed in my seat/i.test(t)) return 'It sounds like you stayed in the seat until the room had emptied.';
    if (/cheap notebook|caring about the cover/i.test(t)) return 'It sounds like the small purchase stayed with you longer than the notebook itself.';
    if (/draft was a start|only heard the word draft/i.test(t)) return 'It sounds like the useful part of the comment dropped away, and only the unfinished word remained.';
    if (/walked past the group table|nobody would ask me to join/i.test(t)) return 'It sounds like you chose the place where joining would not be asked of you.';
    if (/kettle clicked off|water was cold/i.test(t)) return 'It sounds like the pause ended, and the mug stayed where it was until it cooled.';
    if (/review tonight|opened a different tab/i.test(t)) return 'It sounds like the plan to review was set, and another tab took the evening.';
    if (/held the door|thanked them twice/i.test(t)) return 'It sounds like a small courtesy was answered twice, and that extra thanks stayed awkward.';
    if (/folded the scrubs|took them out again/i.test(t)) return 'It sounds like putting the clothes away and taking them out again happened in the same stretch.';
    if (/mood shift hit before dinner/i.test(t)) return 'It sounds like the quiet arrived with the change in mood, before the meal.';
    if (/example in the margin|could not use it/i.test(t)) return 'It sounds like the worked example was there, and using it still did not come.';
    if (style === 'study' && (intent === 'open' || intent === 'study' || intent === 'exam' || intent === 'clinical')) return 'It sounds like that study stretch is still sitting with you.';
    if (style === 'general' && (intent === 'open' || intent === 'adhd')) {
      return /unfinished/i.test(t)
        ? 'I am here with what you just wrote. It sounds like the day still feels unfinished.'
        : 'I am here with what you just wrote. It sounds like this is still sitting with you.';
    }
    if (intent === 'exam') {
      if (follow && /paragraph|does not stay|read it/i.test(t)) return 'It sounds like the page is still not settling, even when you stay with it.';
      if (follow && /blank|basic question|look/i.test(t)) return 'It sounds like the fear is less about the page now and more about going blank in front of someone.';
      if (/reread|chest is tight|cannot stop thinking|can't stop thinking/i.test(t)) return 'It sounds like the exam is still running in you, even away from the page.';
      if (/looks ready|feel behind|how small/i.test(t)) return 'It sounds like comparing yourself with everyone else made you feel behind and small.';
      if (/freeze|studied until|blank/i.test(t)) return 'It sounds like all that studying still left you empty and afraid of freezing.';
      if (/email|result|transcript|ready as/i.test(t)) return 'It sounds like waiting on a result is keeping you in a narrow loop.';
      return 'It sounds like the exam is still taking up more room than the rest of the day.';
    }
    if (intent === 'clinical') {
      if (follow && /left myself|kept going|smiled/i.test(t)) return 'It sounds like you stayed composed on the outside while part of you stayed behind in that room.';
      if (follow && /shoes|home/i.test(t)) return 'It sounds like the shift is still on you, even after you got home.';
      if (/hallway|patient|already know/i.test(t)) return 'It sounds like that clinical moment stayed with you after you left the floor.';
      if (/\bcar\b|walk into the house/i.test(t)) return 'It sounds like you needed a pause before you could step back into the rest of the day.';
      if (/preceptor said good job|finding the mistake/i.test(t)) return 'It sounds like the praise did not stop you from searching for the mistake afterward.';
      if (/preceptor|corrected|in front of/i.test(t)) return 'It sounds like the correction landed in public, and you had to keep your face still.';
      if (/tired|sleep/i.test(t)) return 'It sounds like clinical left you tired, and that day stayed with you after it ended.';
      if (/placement|transcript|ready as/i.test(t)) return 'It sounds like the next placement is sitting on top of a fear that you are not as ready as the record says.';
      if (/night shift|starts in an hour|want the night to be over/i.test(t)) return 'It sounds like the shift is already weighing on you before it begins.';
      if (/quiet after clinic|did not want the quiet/i.test(t)) return 'It sounds like the hush that followed was harder to sit with.';
      if (/compliment|felt borrowed|someone else/i.test(t)) return 'It sounds like the praise arrived and still did not feel like it was meant for you.';
      if (/thanked me|what to do with it/i.test(t)) return 'It sounds like the thanks arrived and you did not quite know where to set it down.';
      if (follow && /walking onto|onto the floor/i.test(t)) return 'It sounds like the hard part is crossing onto the floor, more than the work itself.';
      if (follow && /dramatic|tell someone/i.test(t)) return 'It sounds like you want to say how heavy this is, without it being treated as too much.';
      if (follow && /belong|page|nodded/i.test(t)) {
        if (/belong/i.test(t)) return 'It sounds like the freeze left a harder question behind: whether you belong here.';
        return 'It sounds like the moment ended on the outside, and you still have not been able to return to the work.';
      }
      if (follow && /embarrassed|froze|blank|look it up/i.test(t)) {
        if (/embarrassed/i.test(t)) return 'It sounds like freezing in that moment turned into embarrassment afterward.';
        if (/look it up|hearing myself/i.test(t)) return 'It sounds like the sentence you used to cover the blank is still replaying.';
        return 'It sounds like your mind went blank in the moment, and that blank stayed after you covered it.';
      }
      if (/froze|freeze|tutor asked/i.test(t)) return 'It sounds like the question landed and your mind went blank before you could answer.';
      if (/mind went white|went blank|look it up|attending asked/i.test(t)) return 'It sounds like your mind went blank in the moment, and that blank stayed after you covered it.';
      return 'It sounds like clinical left more with you than the shift itself.';
    }
    if (intent === 'adhd') {
      if (/start/i.test(t)) return 'It sounds like starting, or staying with it, felt heavier than the task itself.';
      if (/shame|ashamed|scatter/i.test(t)) return 'It sounds like finishing, shame, and scatter stayed heavy.';
      if (/wall|first page/i.test(t)) return 'It sounds like the first step into the work felt blocked, not like a lack of care.';
      if (/stupid|so much time/i.test(t)) return 'It sounds like needing more time turned into a harsh judgment of yourself.';
      if (/behind/i.test(t) && (/feel(?:s|ing)?\s+behind|felt\s+behind/i.test(t) || !/(?:left(?:\s+behind)?|leave)\s+(?:my |the )?(?:forgotten\s+)?notebook(?:\s+behind)?|left behind\s+(?:my |the )?(?:forgotten\s+)?notebook|(?:my |the )?(?:forgotten\s+)?notebook(?:\s+was)?\s+left behind/i.test(t))) return 'It sounds like feeling behind is sitting heavier than the work itself.';
      if (/do not want advice|sit with|too much/i.test(t)) return 'It sounds like today was simply too much, and you want company with that, not a fix.';
      return 'It sounds like the demand landed harder than the task looked from the outside.';
    }
    if (intent === 'late') return 'It sounds like stopping felt harder than staying with the scroll a little longer.';
    if (intent === 'sleep') {
      if (/four hours|already behind/i.test(t)) return 'It sounds like the short night left you starting the day already behind.';
      if (/bargaining|asking for rest/i.test(t)) return 'It sounds like rest is being postponed, even while your body keeps asking for it.';
      if (/sleep/i.test(t)) return 'It sounds like the day is still sitting in your body, and sleep is still off.';
      return 'It sounds like the day is still sitting in your body.';
    }
    if (intent === 'study') return 'It sounds like that stretch of the day stayed with you after it ended.';
    if (intent === 'lonely') {
      if (follow && /wanted them to ask|had eaten|what I wanted/i.test(t)) return 'It sounds like what you needed was a smaller, more ordinary check-in.';
      if (/nobody asked|messages with fine/i.test(t)) return 'It sounds like you answered as if you were fine, and the missing second question stayed with you.';
      if (/being known|perform/i.test(t)) return 'It sounds like you want to be seen as you are, without putting on a role.';
      if (/group chat|long message/i.test(t)) return 'It sounds like reaching out and getting no return left a heavier hush than you expected.';
      if (/parent asked|said fine|liar/i.test(t)) return 'It sounds like saying fine kept the call easy, and left you alone with the rest.';
      if (/moved here|dinner standing|counter/i.test(t)) return 'It sounds like the new place still does not feel like somewhere you can sit down.';
      if (/wanted to call|phone down|ceiling/i.test(t)) return 'It sounds like reaching out was close, and then the moment passed.';
      if (/invited me|said I was busy/i.test(t)) return 'It sounds like part of you wanted the evening, and another part closed the door.';
      if (/sister|talked about nothing/i.test(t)) return 'It sounds like an ordinary conversation gave you a little more company.';
      return 'It sounds like you felt far from people, even if the room was quiet.';
    }
    if (intent === 'money') {
      if (/lunch|timing/i.test(t)) return 'It sounds like money decided the meal, even if you named it as timing.';
      if (/grocer|bus pass/i.test(t)) return 'It sounds like the choice between food and getting around is wearing you down.';
      return 'It sounds like a money worry stayed close, even after you tried to set the numbers down.';
    }
    if (intent === 'burnout') {
      if (/resilient|not noble/i.test(t)) return 'It sounds like being called resilient missed the point: you are tired.';
      if (/good news|another task/i.test(t)) return 'It sounds like even good news is arriving as one more thing to carry.';
      return 'It sounds like caring still matters, and it is costing more than it used to.';
    }
    if (intent === 'drive') return 'It sounds like the road gave you a little quiet when the rest of the day did not.';
    if (intent === 'hope') {
      if (/win did not belong|felt empty|grade I wanted/i.test(t)) return 'It sounds like the result you wanted still did not feel like yours.';
      if (/went right|without shaking/i.test(t)) return 'It sounds like one thing went right, and that steadiness is worth staying with.';
      if (/asked for help/i.test(t)) return 'It sounds like asking for help felt exposing, and also like a door opening.';
      if (/air helped|walked home/i.test(t)) return 'It sounds like the walk gave you a little more room, even while the tiredness stayed.';
      if (/less alone|talked about nothing|called my sister/i.test(t)) return 'It sounds like an ordinary conversation left you a little less alone.';
      return 'It sounds like something small went right and stayed with you.';
    }
    if (intent === 'grief') {
      if (/guilty for laughing/i.test(t)) return 'It sounds like a moment of laughter was followed by guilt, as if missing had rules.';
      if (/slower|lesson/i.test(t)) return 'It sounds like advice would miss you today. A slower hour would fit better.';
      if (/old kitchen/i.test(t)) return 'It sounds like a small missing is carrying more weight than it looks.';
      return 'It sounds like the missing stayed close, even through the ordinary things.';
    }
    if (intent === 'replay') {
      if (/spoken up/i.test(t)) return 'It sounds like the moment you did not speak is still asking for another look.';
      return 'It sounds like that moment is still looping, even if part of you knows it was small.';
    }
    if (/unfinished/i.test(t)) return 'It sounds like the day still feels unfinished.';
    if (/cancelled plans|being responsible/i.test(t)) return 'It sounds like pulling back was named as responsibility, and it still cost you something.';
    if (/fraud|good work/i.test(t)) return 'It sounds like the praise did not reach the part of you that still doubts it belongs.';
    if (/scholarship|result and then closing|checking my email for the result/i.test(t)) return 'It sounds like waiting on a result is keeping you in a narrow loop.';
    if (/angry|anger/i.test(t)) return 'It sounds like the anger is present, even without a clear place to put it.';
    if (/felt nothing|just gone/i.test(t)) return 'It sounds like you went quiet inside, past tired and past bored.';
    if (/disappointed someone/i.test(t)) return 'It sounds like you are carrying a doubt about letting someone down, without a clear answer yet.';
    if (/waiting room|taking up space/i.test(t)) return 'It sounds like being in that room made you feel you needed to take up less space.';
    if (/rest tonight|opened the laptop/i.test(t)) return 'It sounds like rest was the plan, and the work pulled you back in anyway.';
    if (/kind to me|what to do with it/i.test(t)) return 'It sounds like the kindness arrived and you did not quite know where to set it down.';
    if (/win did not belong|grade I wanted/i.test(t)) return 'It sounds like the result you wanted still did not feel like yours.';
    if (follow && /do not belong|don't belong|not belong/i.test(t)) return 'It sounds like the freeze left a harder question behind: whether you belong here.';
    if (follow && /gone back to that page|just nodded|have not gone back/i.test(t)) return 'It sounds like the moment ended on the outside, and you still have not been able to return to the work.';
    if (/mind went white|went blank|look it up|froze|freeze/i.test(t) || (follow && /white|blank|froze|look it up/i.test(priorStudentText(hist) + ' ' + t) && !/belong|page|nodded/i.test(t))) {
      if (/embarrassed/i.test(t)) return 'It sounds like freezing in that moment turned into embarrassment afterward.';
      if (/look it up|hearing myself/i.test(t)) return 'It sounds like the sentence you used to cover the blank is still replaying.';
      if (/froze|freeze|tutor asked|explain/i.test(t)) return 'It sounds like the question landed and your mind went blank before you could answer.';
      return 'It sounds like your mind went blank in the moment, and that blank stayed after you covered it.';
    }
    if (/mad at myself|snapped|did not deserve|cleaned them/i.test(t)) return 'It sounds like the irritation turned inward, and you are now carrying both the moment and the self-blame.';
    if (/cheated|checked one answer|practice set/i.test(t)) return 'It sounds like one checked answer made the whole effort feel less honest than it was.';
    if (/checking whether|already checked|door is locked/i.test(t)) return 'It sounds like the checking is trying to settle something that still does not feel settled.';
    if (/felt awful for being light|laughed, then felt/i.test(t)) return 'It sounds like a light moment was followed by guilt, as if ease needed permission.';
    if (/nobody noticed|noticed my hands/i.test(t)) return 'It sounds like you got through it, and the part no one saw is still with you.';
    if (/thumbs up|proud of them/i.test(t)) return 'It sounds like the fuller thing you wanted to say stayed behind the smaller gesture.';
    if (/not taken a single note|lecture ended/i.test(t)) return 'It sounds like the hour passed and you came out of it without the notes you meant to take.';
    if (/tired of pretending|week is fine/i.test(t)) return 'It sounds like keeping the week looking fine is taking more than you have left.';
    if (/hoped no one would ask|sat through rounds/i.test(t)) return 'It sounds like you made it through by staying unseen.';
    if (/compliment|felt borrowed|someone else/i.test(t)) return 'It sounds like the praise arrived and still did not feel like it was meant for you.';
    if (/standing up|called it a break/i.test(t)) return 'It sounds like the pause was named as rest, and it still was not rest.';
    if (/relief, then guilt|guilt for the relief/i.test(t)) return 'It sounds like the relief arrived, and a harder feeling followed it.';
    if (/tightness|caffeine|shaking|skills check/i.test(t) && !/\bpassed\b/i.test(t)) return 'It sounds like your body is still holding the moment, even after the explanation or the result.';
    if (/scholarship|unopened|afraid it is a no/i.test(t)) return 'It sounds like the unopened news is keeping you braced for a no.';
    if (/guilt|guilty|awful/i.test(t)) return 'It sounds like guilt is still attached to what happened.';
    if (/afraid|scared|fear/i.test(t)) return 'It sounds like fear is sitting close to this.';
    if (/relief/i.test(t)) return 'It sounds like relief is here, and it is not simple.';
    if (/hoped|hope/i.test(t)) return 'It sounds like hope and worry are both in this.';
    if (/bus never came|hands went numb/i.test(t)) return 'It sounds like the wait stretched on and your body stayed braced for it.';
    if (/lab partner/i.test(t) && /protocol|had not/i.test(t)) return 'It sounds like saying the work was done, when it was not, is still sitting with the guilt.';
    if (/opening the flashcard|closing it/i.test(t)) return 'It sounds like starting the review and stepping back from it happened in the same motion.';
    if (/laughed in rounds|thought it was about me/i.test(t)) return 'It sounds like a laugh nearby turned into a fear that it was aimed at you.';
    if (/saved me a seat/i.test(t)) return 'It sounds like the empty place beside you made the room feel less like yours.';
    if (/reminder said rest|cleaned the kitchen/i.test(t)) return 'It sounds like rest was the plan, and a chore pulled you back in anyway.';
    if (/did not know what to say|they were okay/i.test(t)) return 'It sounds like you wanted to meet them where they were, and the words did not come.';
    if (/grade posted|refreshed it/i.test(t)) return 'It sounds like the result arrived and you still could not leave it alone.';
    if (/skipped breakfast|could not focus/i.test(t)) return 'It sounds like the missed meal showed up later as a fog you could not think through.';
    if (/changed the subject|asked if I was okay/i.test(t)) return 'It sounds like the question landed and you moved away from it before you could answer.';
    if (/wrote the plan|have not opened the book/i.test(t)) return 'It sounds like the plan was written, and beginning the work is still waiting.';
    if (/felt like a guest|roommate was kind/i.test(t)) return 'It sounds like the kindness arrived, and it still left you feeling out of place.';
    if (/checking the portal|nothing will change/i.test(t)) return 'It sounds like the refreshing is trying to settle something that still will not settle.';
    return everydayScene(t, false) || 'It sounds like what you just wrote is still with you.';
  }
  function historyAsks(hist) {
    return String(hist || '').split('\n').filter(line => /^Companion:\s*/.test(line)).map(line => line.replace(/^Companion:\s*/, '')).join(' ');
  }
  function followUp(text, deeper, fr, style, hist) {
    const priorReplies = (String(hist || '').match(/Companion:/g) || []).length;
    const asked = historyAsks(hist);
    const pick = asks => asks.find(q => !asked.includes(q)) || asks[Math.abs(tokens(text).join('').length + priorReplies) % asks.length];
    const intent = intentOf(text);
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
    const specific = {
      exam: 'What about the exam is still open there?',
      clinical: 'What from that shift is still with you?',
      sleep: 'Where are you with that now?',
      late: 'Do you want to say a little more?',
      lonely: 'What is still open there?',
      money: 'What is still open there?',
      adhd: /start/i.test(text) ? 'What is still open there?' : 'Do you want to say a little more?',
      burnout: 'Where are you with that now?',
      hope: 'What is still open there?',
      grief: 'Where are you with that now?',
      replay: 'What is still open there?',
      study: 'What is still open there?',
      drive: 'Do you want to say a little more?',
      open: /unfinished/i.test(text) ? 'What is still open there?' : 'Do you want to say a little more?'
    };
    if (priorReplies >= 1) {
      return pick(fr
        ? ['Qu’est-ce qui est encore ouvert dans ce que tu viens d’écrire ?', 'Où en es-tu avec ça maintenant ?', 'Tu veux en dire un peu plus ?']
        : [specific[intent] || 'What is still open in what you just wrote?', 'Where are you with that now?', 'Do you want to say a little more?']);
    }
    if (!fr && specific[intent]) return specific[intent];
    const asks = fr
      ? ['Qu’est-ce qui est encore ouvert là-dedans ?', 'Tu veux en dire un peu plus ?', 'Où en es-tu avec ça maintenant ?']
      : ['What is still open there?', 'Do you want to say a little more?', 'Where are you with that now?'];
    return asks[Math.abs(tokens(text).join('').length) % asks.length];
  }
  function looksFrench(text) {
    if (typeof S !== 'undefined' && S && S.uiLang === 'fr') return true;
    const t = String(text || '');
    if (/\bje\s+(suis|ne|me|veux|peux|me sens)\b/i.test(t)) return true;
    if (/\bj['’]/i.test(t)) return true;
    const hits = t.toLowerCase().match(/\b(je|tu|nous|vous|suis|avec|dans|pour|pas|oui|une|des|les|est|cette|cela|moi|le|la|était|etait|retard|menti)\b/g) || [];
    return hits.length >= 2;
  }
  function candidates(text, deeper, hist) {
    const fr = looksFrench(text);
    const intent = threadIntent(text, hist);
    const style = mode();
    if (intentOf(text) === 'crisis') {
      // Only one possible answer: nothing here can be out-ranked by the scoring.
      return fr || URGENT_FR.test(plain(text))
        ? ['Je suis inquiet pour ta sécurité. Appelle ou texte le 9-8-8 maintenant (ligne de crise). En cas de danger immédiat, appelle le 911.']
        : ['I am concerned about your safety. Call or text 9-8-8 now (crisis line). If you are in immediate danger, call 911.'];
    }
    const lineIntent = intent;
    const line = feelingLine(text, lineIntent, fr, style, hist);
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
    if (deduction.rating === 'good' && inventsStudyStretch(deduction.user, deduction.reply)) return false;
    if (deduction.rating === 'good' && echoOverlap(deduction.user, deduction.reply) > 0.55 && !/unfinished/i.test(deduction.user)) return false;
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
      const said = ans && typeof ans === 'object' ? String(ans.text || '') : String(ans || '');
      return { ok: /^\s*yes\b/i.test(said) && localJournalDeductionOk(deduction), source: 'ai' };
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
  let journalDeductionCheck = null;
  async function checkPendingJournalDeductions() {
    if (journalDeductionCheck) await journalDeductionCheck;
    if (!ensureJournalMatrix().pendingDeductions.length) {
      const m = ensureJournalMatrix();
      return { checked: m.deductionsChecked || 0, rejected: m.deductionsRejected || 0, training: m.trainingSet.length };
    }
    if (journalDeductionCheck) return checkPendingJournalDeductions();
    journalDeductionCheck = (async () => {
      const m = ensureJournalMatrix();
      while (m.pendingDeductions.length) {
        const pending = m.pendingDeductions.slice();
        m.pendingDeductions = [];
        for (let i = 0; i < pending.length; i++) {
          storeJournalDeduction(pending[i], await confirmJournalDeduction(pending[i]));
        }
      }
      if (typeof save === 'function') save();
      return { checked: m.deductionsChecked || 0, rejected: m.deductionsRejected || 0, training: m.trainingSet.length };
    })();
    try {
      return await journalDeductionCheck;
    } finally {
      journalDeductionCheck = null;
    }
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
  function journalTrainingRows() {
    const live = (typeof S !== 'undefined' && S && S.brain && S.brain.journalMatrix && S.brain.journalMatrix.trainingSet) || [];
    const shipped = (model.journalMatrix && model.journalMatrix.trainingSet) || [];
    const seen = new Set();
    const rows = [];
    live.concat(shipped).forEach(row => {
      if (!row) return;
      const key = `${String(row.user || '').toLowerCase()}::${String(row.reply || '').toLowerCase()}::${row.rating || ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push(row);
    });
    return rows;
  }
  function trainingBoost(user, replyText) {
    let boost = 0;
    journalTrainingRows().forEach(row => {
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
    if (toneDeaf(text, reply)) pct = Math.min(pct, 42);
    return { pct, good: pct >= 70, intent };
  }
  function toneDeaf(text, reply) {
    const user = String(text || '');
    const said = String(reply || '');
    if (intentOf(user) === 'crisis') return false;
    if (/money worry|food and getting around/i.test(said) && !/\b(?:rent|money|bills?|broke|bus pass|loyer|argent)\b/i.test(user) && !/it was money|skipped lunch|grocer|groceries/i.test(user)) return true;
    if (/food and getting around/i.test(said) && /receipt/i.test(user) && !/bus pass/i.test(user)) return true;
    if (/the exam is still/i.test(said) && intentOf(user) !== 'exam' && !/\b(?:exam|quiz|examen)\b/i.test(user)) return true;
    if (/empty place beside you/i.test(said) && !/seat/i.test(user)) return true;
    if (/saying the work was done/i.test(said) && !/lab partner|protocol/i.test(user)) return true;
    if (/correction landed in public/i.test(said) && /good job|praise/i.test(user) && !/correct/i.test(user)) return true;
    if (/waiting on a result/i.test(said) && /left it for later|subject line|did not send the email/i.test(user) && !/result|grade|scholarship/i.test(user)) return true;
    if (/clinical moment|left the floor|from that shift/i.test(said) && !/clinical|clinic|patient|shift|attending|preceptor|ward|floor|placement/i.test(user)) return true;
    if (/reaching out and getting no return/i.test(said) && /watched without typing|without typing/i.test(user)) return true;
    if (inventsStudyStretch(user, said)) return true;
    return false;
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
    if (intentOf(text) === 'crisis') {
      const only = candidates(text, deeper, hist)[0];
      const g = grade(text, only);
      return { chosen: { reply: only, grade: g, score: rank(only) }, ranked: [{ reply: only, grade: g, score: rank(only) }] };
    }
    const trainedHit = findTrainedReply(text);
    const pool = candidates(text, deeper, hist);
    if (trainedHit && !pool.includes(trainedHit)) pool.unshift(trainedHit);
    const matrix = liveMatrix();
    const list = pool.map(reply => {
      const g = grade(text, reply);
      const style = /trusted person|crisis line|personne de confiance|ligne de crise/i.test(reply) ? matrix.crisisHold : (/feel|sounds like|On dirait|still open|still on your mind|stay with/i.test(reply) ? matrix.reflectAsk : matrix.generic);
      const trained = trainingBoost(text, reply);
      const echo = echoOverlap(text, reply);
      // Reflecting a short clinical line can reuse a few of its words. That should not
      // lose to a trained reply that names a study stretch the line never mentioned.
      const specific = inventsStudyStretch(text, reply) ? -3 : (echo > 0.45 ? -0.8 : (mentionsUser(text, reply) ? 0.08 : 0.18));
      return { reply, grade: g, score: rank(reply) + style + trained + specific + (window.SFFeedback ? SFFeedback.lean(reply, 'chat') * 0.3 : 0) };
    }).sort((a, b) => b.score - a.score);
    return { chosen: list[0], ranked: list };
  }
  function reply(text, deeper, hist) {
    if (intentOf(text) === 'crisis') return candidates(text, !!deeper, hist)[0];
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
      const shippedRows = Array.isArray(bundle.journalMatrix && bundle.journalMatrix.trainingSet)
        ? bundle.journalMatrix.trainingSet
        : (Array.isArray(bundle.trainingSet) ? bundle.trainingSet : []);
      if (shippedRows.length) {
        S.brain.journalMatrix = S.brain.journalMatrix && typeof S.brain.journalMatrix === 'object' ? S.brain.journalMatrix : Object.assign({}, DEFAULT.journalMatrix);
        const have = Array.isArray(S.brain.journalMatrix.trainingSet) ? S.brain.journalMatrix.trainingSet.slice() : [];
        const seenRows = new Set(have.map(row => `${String(row && row.user || '').toLowerCase()}::${String(row && row.reply || '').toLowerCase()}::${row && row.rating || ''}`));
        const additions = [];
        shippedRows.forEach(row => {
          if (!row) return;
          const key = `${String(row.user || '').toLowerCase()}::${String(row.reply || '').toLowerCase()}::${row.rating || ''}`;
          if (seenRows.has(key)) return;
          additions.push(row);
          seenRows.add(key);
        });
        const keptUser = have.length > 240 ? have.slice(-240) : have;
        const room = Math.max(0, 240 - keptUser.length);
        S.brain.journalMatrix.trainingSet = keptUser.concat(additions.slice(0, room));
        model.journalMatrix = Object.assign({}, model.journalMatrix || DEFAULT.journalMatrix, { trainingSet: S.brain.journalMatrix.trainingSet });
      }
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
  return { reply, grade, choose, applyPretrain, loadPretrain, maybeConsolidate, applyUserFeedback, expandDeductions, crisis, intentOf, mode, rateReply, ratePair, checkPendingJournalDeductions, model: () => model };
})();
