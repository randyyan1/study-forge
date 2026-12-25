// ==================== SHIFT ====================
// The app rearranges itself around what it remembers. Offers come from js/34-discover.js,
// which has no list of subjects, from an AI when one is set up, and from the few noticers
// here that need care of their own, such as birthdays. An offer can take the word card, the
// read, Home's heading, or the top of the page it is about. The usual content stays
// unless an offer matters more that day. Which offers land is learned, and a kind that was
// just used loses its pull, so there is no fixed schedule to get used to.
window.SFShift = (() => {
  const fr = () => S.uiLang === 'fr';
  const L = (en, f) => (fr() ? f : en);
  const store = () => {
    S.mind = S.mind || {};
    const s = (S.mind.shift = S.mind.shift && typeof S.mind.shift === 'object' ? S.mind.shift : {});
    ['taste', 'last', 'used', 'blocked', 'dates'].forEach(k => { if (!s[k] || typeof s[k] !== 'object') s[k] = {}; });
    return s;
  };
  const noon = d => new Date(d + 'T12:00:00');
  const daysFrom = (a, b) => Math.round((noon(b) - noon(a)) / 864e5);
  const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
  const pretty = d => noon(d).toLocaleDateString(fr() ? 'fr-CA' : 'en-CA', { month: 'long', day: 'numeric', year: 'numeric' });
  const clip = (t, n) => (t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, '') + '…');
  const tidy = t => String(t || '').replace(/’/g, "'").replace(/\s+/g, ' ').trim();
  const tender = t => !window.SFRemember || SFRemember.isTender(t);
  const LOSS = /\b(?:(?:i|we|i've|we've|since i|when i) lost (?:my |our )?(?:mom|mum|mother|dad|father|parents?|sister|brother|grand\w+|wife|husband|partner|son|daughter|aunt|uncle|cousin|best friend|friend|her|him|them|[A-Z][a-zà-ÿ]+(?= (?:in|last|to|this)))|losing (?:my|her|him|them)|my late|(?:she|he)'s gone|passed (?:away|on|last|in|this|when)|in heaven|memorial|cemetery|hospice|rest in peace|r\.?i\.?p\.?|would have (?:been|turned)|miss (?:her|him|them) so|estranged|no contact|toxic|(?:ai|avons|a) perdu (?:ma|mon|notre)|enterrement|cimeti[èe]re|nous a quitt[ée]s|aurait eu)(?![\wà-ÿ])/i;
  const SOUR = /\b(?:fought|fight|argu[\wà-ÿ]*|angry|mad at|furious|annoy[\wà-ÿ]*|hate|yell[\wà-ÿ]*|cried|crying|hurt|upset|disappoint[\wà-ÿ]*|sick|hospital|surgery|disput[\wà-ÿ]*|f[âa]ch[ée][\wà-ÿ]*|col[èe]re|d[ée][çc]u[\wà-ÿ]*|pleur[\wà-ÿ]*|malade|h[ôo]pital|d[ée]teste)(?![\wà-ÿ])/i;
  // Death and harm close a person's dates for good. Illness or a bad day does not.
  const GONE = /\b(?:died|dies|death|dead|dying|funeral|grief|griev[\wà-ÿ]*|abus[\wà-ÿ]*|assault[\wà-ÿ]*|rape[\wà-ÿ]*|violen[\wà-ÿ]*|d[ée]c[ée]d[\wà-ÿ]*|mort|morte|deuil|fun[ée]railles)(?![\wà-ÿ])/i;
  const SOMEONE_ELSE = /\b(?:patients?|residents?|clients?|character|novel|movie|film|roman|personnage)\b/i;
  const heavy = t => tender(t) || LOSS.test(t) || SOUR.test(t);

  // ---- People and their dates ----
  // Every wording for one person leads to the same key.
  const PEOPLE = [
    ['mom', 'mom|mum|mommy|mummy|mother|maman|mère', 'your mom', 'ta mère'],
    ['dad', 'dad|daddy|father|papa|père', 'your dad', 'ton père'],
    ['parents', 'parents?', 'your parents', 'tes parents'],
    ['sister', 'sister|soeur|sœur', 'your sister', 'ta sœur'], ['brother', 'brother|frère', 'your brother', 'ton frère'],
    ['grandma', 'grandma|grandmother|mamie|grand-mère', 'your grandma', 'ta grand-mère'],
    ['grandpa', 'grandpa|grandfather|papi|grand-père', 'your grandpa', 'ton grand-père'],
    ['wife', 'wife|femme', 'your wife', 'ta femme'], ['husband', 'husband|mari', 'your husband', 'ton mari'],
    ['partner', 'partner|conjointe?', 'your partner', 'ton partenaire'],
    ['girlfriend', 'girlfriend|copine', 'your girlfriend', 'ta copine'], ['boyfriend', 'boyfriend|copain', 'your boyfriend', 'ton copain'],
    ['son', 'son|fils', 'your son', 'ton fils'], ['daughter', 'daughter|fille', 'your daughter', 'ta fille'],
    ['aunt', 'aunt|auntie|tante', 'your aunt', 'ta tante'], ['uncle', 'uncle|oncle', 'your uncle', 'ton oncle'],
    ['cousin', 'cousine?', 'your cousin', 'ton cousin'], ['friend', 'best friend|meilleure? amie?', 'your best friend', 'ton meilleur ami']
  ];
  const B = '(?<![\\wà-ÿœ])', E = '(?![\\wà-ÿœ])';
  const ANY = PEOPLE.map(p => p[1]).join('|');
  const NOT_NAMES = /^(?:the|his|her|their|our|your|its|today|tomorrow|yesterday|happy|someone|everyone|somebody|nobody|christmas|jesus|canada|quebec|it|that|this|what|who|ma|mon|la|le|sa|son)$/i;
  // "Her mom's birthday" and "Julie's mom's birthday" are about someone else.
  const EN_KIN = new RegExp(`(?<!${B}(?:his|her|their|your|the|a) |['s]s? )${B}(${ANY})(?:'s|s')? (birthday|bday|b-day|anniversary)${E}`, 'i');
  const FR_KIN = new RegExp(`${B}(anniversaire|fête) (?:(?:de |d')(?:mon |ma |mes |notre |nos )(${ANY})|(?:de |du )(maman|papa|mamie|papi))${E}`, 'i');
  const EN_SELF = new RegExp(`${B}my (birthday|bday|b-day)${E}`, 'i');
  const FR_SELF = new RegExp(`${B}(?:mon anniversaire|ma fête)${E}`, 'i');
  const EN_NAME = /(?<![\wà-ÿ])([A-Z][a-zà-ÿ]{2,})'s (birthday|bday|b-day)(?![\wà-ÿ])/;
  const FR_NAME = /(?<![\wà-ÿ])(anniversaire|fête) (?:de |d')([A-ZÀ-Ý][a-zà-ÿ]{2,})(?![\wà-ÿ])/;
  const MONTHS = { january: 1, jan: 1, janvier: 1, february: 2, feb: 2, février: 2, fevrier: 2, march: 3, mar: 3, mars: 3, april: 4, apr: 4, avril: 4, may: 5, mai: 5, june: 6, jun: 6, juin: 6, july: 7, jul: 7, juillet: 7, august: 8, aug: 8, août: 8, aout: 8, september: 9, sept: 9, sep: 9, septembre: 9, october: 10, oct: 10, octobre: 10, november: 11, nov: 11, novembre: 11, december: 12, dec: 12, décembre: 12, decembre: 12 };
  const MON = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
  const MD1 = new RegExp(`${B}(${MON})\\.? (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)`, 'i');
  const MD2 = new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th|er)? (?:of )?(${MON})${E}`, 'i');

  function monthDay(text) {
    let m = text.match(MD1), mon, day;
    if (m) { mon = MONTHS[m[1].toLowerCase()]; day = +m[2]; }
    else if ((m = text.match(MD2))) { mon = MONTHS[m[2].toLowerCase()]; day = +m[1]; }
    else if ((m = text.match(/\b\d{4}-(\d{2})-(\d{2})\b/))) { mon = +m[1]; day = +m[2]; }
    if (!mon || !day || mon > 12 || day > new Date(2024, mon, 0).getDate()) return '';
    return String(mon).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  }
  function personIn(line) {
    let m;
    const kin = w => PEOPLE.find(p => new RegExp(`^(?:${p[1]})$`, 'i').test(w));
    if ((m = line.match(EN_KIN))) { const p = kin(m[1]); return p && { who: p[0], what: /anniv/i.test(m[2]) ? 'anniversary' : 'birthday', at: m }; }
    if ((m = line.match(FR_KIN))) { const p = kin(m[2] || m[3]); return p && { who: p[0], what: 'birthday', at: m }; }
    if ((m = line.match(EN_SELF) || line.match(FR_SELF))) return { who: 'self', what: 'birthday', at: m };
    m = line.match(EN_NAME);
    let name = m && m[1];
    if (!name && (m = line.match(FR_NAME))) name = m[2];
    return name && !NOT_NAMES.test(name) ? { who: 'name:' + name, what: 'birthday', at: m } : null;
  }
  // The day has to be said about the birthday itself. "Today I bought a gift for mom's birthday" is not a date.
  const NEAR = [[0, "today|tonight|aujourd'hui|ce soir"], [1, 'tomorrow|demain'], [-1, 'yesterday|hier']];
  const LEAD = "(?: is| was|,)?(?: (?:it's|c'est|c'était))?(?: my| our| l'| mon| ma)?\\s*$";
  function saidDay(line, p) {
    const at = p.at.index, after = line.slice(at + p.at[0].length, at + p.at[0].length + 45).split(/[;(]|\b(?:but|mais|and|et|exam|test|quiz|due|so|then|donc)\b/i)[0];
    const before = line.slice(Math.max(0, at - 40), at);
    // A date straight after wins, then one that leads into it: "March 4 is my mom's birthday".
    // "My exam is March 4, my mom's birthday is soon": the comma only joins them if nothing else is said.
    const loose = !/(?:\bis\b|\bwas\b|:|-|c'est)\s*(?:my |our |the |l'|mon |ma )?$/i.test(before) && /^\s*(?:is|was|isn't|est|était)\b/i.test(after);
    const md = monthDay(after) || (!loose && /(?:\bis\b|\bwas\b|:|-|c'est|,)?\s*(?:my |our |the |l'|mon |ma )?$/i.test(before) ? monthDay(before.replace(/\s*(?:\bis\b|\bwas\b|:|-|c'est|,)?\s*(?:my |our |the |l'|mon |ma )?$/i, '').slice(-14)) : '');
    if (md) return { md };
    for (const [n, w] of NEAR) {
      if (new RegExp(`^(?: is| was|'s| c'est| est| était|,)*\\s+(?:${w})${E}`, 'i').test(after) || new RegExp(`${B}(?:${w})${LEAD}`, 'i').test(before)) return { shift: n };
    }
    return /\b(?:it's|c'est)(?: my| our| l'| mon| ma)?\s*$/i.test(before) && /^\s*[.!]*$/.test(after) ? { shift: 0 } : null;
  }
  const label = who => {
    if (who.startsWith('name:')) return who.slice(5);
    const p = PEOPLE.find(x => x[0] === who);
    return p ? L(p[2], p[3]) : '';
  };
  function writings() {
    const own = j => (window.SFRemember ? SFRemember.ownWords(j) : '');
    return ((S.mind && S.mind.journal) || []).filter(j => j && isDay(j.d)).map(j => ({ d: j.d, t: tidy(own(j)), id: j.id }))
      .concat(((S.mind && S.mind.reminders) || []).map(r => ({ d: r && r.created, t: tidy(r && r.text) })))
      .concat(((S.plan && S.plan.goals) || []).map(g => ({ d: '', t: tidy(g && g.title) })))
      .filter(x => x.t);
  }
  const mentions = (who, t) => {
    if (who.startsWith('name:')) return new RegExp(`${B}${who.slice(5)}${E}`).test(t);
    const p = PEOPLE.find(x => x[0] === who);
    return !!p && new RegExp(`${B}(?:${p[1]})${E}`, 'i').test(t);
  };

  // Read with the sentences around it: "I miss my mom. The funeral was today."
  function gone(who, t) {
    const lines = t.split(/(?<=[.!?;])\s+/);
    return lines.some((x, i) => (GONE.test(x) || LOSS.test(x)) && !SOMEONE_ELSE.test(x) && lines.slice(Math.max(0, i - 1), i + 2).some(y => mentions(who, y)));
  }

  let factMemo = { key: '', value: [] };
  // [{ key, who, what, md, from }]. md is '' when the date is not known yet.
  function facts() {
    const s = store(), day = logicalDay();
    const list = writings();
    const events = ((S.plan && S.plan.events) || []).filter(e => e && isDay(e.date) && !e.journalId && !e.goalId && !e.reminderId);
    const key = [day, S.t || 0, list.length, events.length, Object.keys(s.dates).length, Object.keys(s.blocked).length].join('|');
    if (factMemo.key === key) return factMemo.value;
    const found = {};
    const add = (p, md, sure, from) => {
      const k = p.who + '|' + p.what, old = found[k];
      if (old && sure < old.sure) old.seen += 1;
      else found[k] = { key: k, who: p.who, what: p.what, md: md || (old && old.md) || '', sure, seen: ((old && old.seen) || 0) + 1, from: from || (old && old.from) || '' };
    };
    list.forEach(({ d, t }) => t.split(/(?<=[.!?;])\s+/).forEach(line => {
      const p = personIn(line);
      if (!p) return;
      const said = saidDay(line, p);
      if (said && said.md) add(p, said.md, 3, d);
      else if (said && isDay(d)) add(p, addDays(d, said.shift).slice(5), 2, d);
      else add(p, '', 0, d);
    }));
    // "Buy a gift for mom's birthday" on the calendar is a task, not the day itself.
    events.forEach(e => {
      const t = tidy(e.title), p = personIn(t);
      if (p && t.replace(p.at[0], '').replace(/\b(?:my|our|l'|party|dinner)|[^\wà-ÿ]/gi, '') === '') add(p, e.date.slice(5), 4, '');
    });
    Object.entries(s.dates).forEach(([k, md]) => { const [who, what] = k.split('|'); add({ who, what }, md, 5, ''); });
    // One entry about losing someone is enough to never celebrate or ask about them.
    const value = Object.values(found).filter(f => !(s.blocked[f.key] && !(f.from > s.blocked[f.key])) && !list.some(x => mentions(f.who, x.t) && gone(f.who, x.t)));
    factMemo = { key, value };
    return value;
  }
  function daysUntil(md) {
    const day = logicalDay(), y = +day.slice(0, 4);
    const at = yr => (md === '02-29' && new Date(yr, 1, 29).getMonth() !== 1 ? `${yr}-02-28` : `${yr}-${md}`);
    const n = daysFrom(day, at(y));
    return n >= 0 ? n : daysFrom(day, at(y + 1));
  }
  function occasionTitle(f, left) {
    const bday = f.what === 'birthday';
    if (f.who === 'self') return left ? L(`Your birthday is in ${left} day${left === 1 ? '' : 's'}`, `Ton anniversaire est dans ${left} jour${left === 1 ? '' : 's'}`) : L('Happy birthday', 'Joyeux anniversaire');
    const who = label(f.who);
    const en = `${who.charAt(0).toUpperCase() + who.slice(1)}’${who.endsWith('parents') ? '' : 's'} ${bday ? 'birthday' : 'anniversary'}`;
    const de = /^[aeiouhéèêàâ]/i.test(who) ? `d’${who}` : `de ${who}`;
    if (!left) return L(`${en} is today`, `C’est l’anniversaire ${de} aujourd’hui`);
    return left === 1 ? L(`${en} is tomorrow`, `L’anniversaire ${de}, c’est demain`) : L(`${en} is in ${left} days`, `L’anniversaire ${de} est dans ${left} jours`);
  }
  const occasions = () => facts().filter(f => f.md).map(f => ({ fact: f, left: daysUntil(f.md) })).sort((a, b) => a.left - b.left);

  // The Next step for someone's day. Gone once it has been acted on.
  function reachOut() {
    const s = store(), o = occasions().find(x => x.left <= 1 && x.fact.who !== 'self');
    if (!o || (s.reached && s.reached.d === logicalDay() && s.reached.key === o.fact.key)) return null;
    const who = label(o.fact.who), title = occasionTitle(o.fact, o.left);
    return o.left
      ? { fact: o.fact, title: L(`Plan something for ${who}`, `Prévoir quelque chose pour ${who}`), detail: title }
      : { fact: o.fact, title: L(`Get in touch with ${who}`, `Donner des nouvelles à ${who}`), detail: title };
  }
  function reachedOut() {
    const o = reachOut();
    if (o) store().reached = { d: logicalDay(), key: o.fact.key };
  }

  // ---- Noticers. Each returns offers: { key, kind, slot, over, title, body, why, pull } ----
  const NOTICERS = {
    // A day that matters to someone the user wrote about.
    occasion: () => occasions().filter(o => [0, 1, 3, 7].includes(o.left)).map(({ fact, left }) => {
      const line = writings().filter(w => isDay(w.d) && fact.who !== 'self' && mentions(fact.who, w.t) && daysFrom(w.d, logicalDay()) > 0)
        .flatMap(w => w.t.split(/(?<=[.!?])\s+/).filter(x => mentions(fact.who, x) && !heavy(x) && !personIn(x) && x.length > 24 && x.length < 180 && !/\?$/.test(x)).map(x => ({ x, d: w.d }))).pop();
      return {
        key: fact.key + '|' + logicalDay(), slot: 'word', over: L('TODAY', 'AUJOURD’HUI'), pull: left ? 48 : 200, must: !left,
        title: occasionTitle(fact, left),
        body: line ? L(`You wrote about them on ${pretty(line.d)}: “${line.x}”`, `Tu as écrit le ${pretty(line.d)} : « ${line.x} »`) : '',
        why: fact.from && isDay(fact.from) ? L(`From something you wrote on ${pretty(fact.from)}`, `D’après ce que tu as écrit le ${pretty(fact.from)}`) : ''
      };
    }),
    // The same date, a whole number of quarters ago.
    thisDay: () => writings().filter(w => w.id && isDay(w.d) && w.d.slice(8) === logicalDay().slice(8) && w.t.length > 60 && !heavy(w.t)).map(w => {
      const a = noon(w.d), b = noon(logicalDay()), months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
      if (months < 3 || months % 3) return null;
      const years = months / 12, whole = Number.isInteger(years);
      return {
        key: 'day|' + w.id + '|' + months, slot: 'read', over: L('FROM YOU', 'DE TOI'), pull: whole ? 60 : 30,
        title: whole ? L(`${years === 1 ? 'A year' : years + ' years'} ago today`, `Il y a ${years} an${years === 1 ? '' : 's'} aujourd’hui`) : L(`${months} months ago today`, `Il y a ${months} mois aujourd’hui`),
        body: clip(w.t, 520), why: L('Your own words, in place of today’s read', 'Tes propres mots, à la place de la lecture du jour')
      };
    }),
    // A card that used to win.
    beaten: () => (S.cards || []).filter(c => {
      const h = (c && (c.timeHist && c.timeHist.length ? c.timeHist : c.confHist)) || [];
      return c && (+c.lapses || 0) >= 4 && (+c.int || 0) >= 14 && h.length >= 3 && h.slice(-3).every(x => +x.q >= 2);
    }).map(c => ({
      key: 'beaten|' + c.id, slot: 'word', over: L('YOU BEAT THIS ONE', 'CELLE-CI, TU L’AS EUE'), pull: 26 + Math.min(10, +c.lapses),
      title: clip(tidy(String(c.front).replace(/\{\{c\d+::([^:}]+)(?:::[^}]+)?\}\}/gi, '$1')), 90),
      body: L(`You missed it ${c.lapses} times. You have had it right the last three.`, `Ratée ${c.lapses} fois. Réussie les trois dernières fois.`), why: ''
    })),
    // Something the decision learner worked out that the user may not have noticed.
    learned: () => {
      const act = (S.brain && S.brain.choiceModel && S.brain.choiceModel.act) || {};
      const names = { review: ['flashcards', 'les cartes'], problems: ['problems', 'les problèmes'], test: ['tests', 'les tests'], mind: ['words and focus', 'les mots et la concentration'] };
      const when = [['at night', 'la nuit'], ['in the morning', 'le matin'], ['in the afternoon', 'l’après-midi'], ['in the evening', 'le soir']];
      return Object.keys(names).map(k => {
        const a = act[k];
        if (!a || !Array.isArray(a.ok) || !Array.isArray(a.bad)) return null;
        const rows = a.ok.map((ok, i) => ({ i, n: ok + a.bad[i], p: ok / Math.max(1e-6, ok + a.bad[i]) })).filter(r => r.n >= 25).sort((x, y) => y.p - x.p);
        const hi = rows[0], lo = rows[rows.length - 1];
        // The gap has to be bigger than chance would give.
        if (rows.length < 2 || hi.p - lo.p < Math.max(0.12, 2 * Math.sqrt(hi.p * (1 - hi.p) / hi.n + lo.p * (1 - lo.p) / lo.n))) return null;
        const pc = r => Math.round(r.p * 100);
        return {
          key: `learned|${k}|${hi.i}`, slot: 'word', over: L('SOMETHING ABOUT YOU', 'À PROPOS DE TOI'), pull: 38,
          title: L(`You do better with ${names[k][0]} ${when[hi.i][0]}`, `Tu réussis mieux ${names[k][1]} ${when[hi.i][1]}`),
          body: L(`About ${pc(hi)}% go well then, against ${pc(lo)}% ${when[lo.i][0]}.`, `Environ ${pc(hi)} % de réussite, contre ${pc(lo)} % ${when[lo.i][1]}.`),
          why: L('Learned from your own results', 'Appris de tes propres résultats')
        };
      });
    },
    // A saved word that turned up in the user's own writing.
    wordUsed: () => {
      const recent = writings().filter(w => w.id && isDay(w.d) && daysFrom(w.d, logicalDay()) <= 10 && !heavy(w.t));
      return (S.words || []).filter(w => w && String(w.word || '').length >= 6).map(w => {
        const re = new RegExp(`${B}${String(w.word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${E}`, 'i');
        const hit = recent.find(r => re.test(r.t));
        const line = hit && hit.t.split(/(?<=[.!?])\s+/).find(x => re.test(x));
        return line ? {
          key: 'word|' + String(w.word).toLowerCase(), slot: 'word', over: L('A WORD THAT BECAME YOURS', 'UN MOT DEVENU LE TIEN'), pull: 28,
          title: w.word, body: `“${clip(line, 200)}”`, why: L(`You used it on ${pretty(hit.d)}`, `Tu l’as utilisé le ${pretty(hit.d)}`)
        } : null;
      });
    },
    // Round numbers of days since the first thing written here.
    since: () => {
      const first = writings().filter(w => w.id && isDay(w.d)).map(w => w.d).sort()[0];
      const n = first ? daysFrom(first, logicalDay()) : 0;
      return n >= 100 && (n % 100 === 0 || n % 365 === 0) ? [{
        key: 'since|' + n, slot: 'word', over: L('SINCE YOU STARTED', 'DEPUIS LE DÉBUT'), pull: 55, title: L(`${n} days`, `${n} jours`),
        body: L(`Your first entry here was on ${pretty(first)}. You have written ${S.mind.journal.length} since.`, `Ta première entrée date du ${pretty(first)}. Tu en as écrit ${S.mind.journal.length} depuis.`), why: ''
      }] : [];
    },
    // Whatever stood out in the app's own records.
    found: () => (window.SFDiscover ? SFDiscover.find() : []).map(o => ({
      kind: 'found:' + o.form, key: `found|${o.key}|${o.once || ''}`, about: o.about, at: o.at, pull: o.pull, title: o.title, body: o.body, why: o.why || '',
      slots: ['word', 'page', ...(o.body.length > 110 ? ['read'] : []), ...(o.title.length <= 44 && !/thread/.test(o.form) ? ['title'] : [])],
      over: L('NOTICED', 'REMARQUÉ')
    })),
    // Invented by the AI and already checked. An idea keeps for three days.
    idea: () => {
      const st = ideas();
      if (!isDay(st.d) || daysFrom(st.d, logicalDay()) > 2 || daysFrom(st.d, logicalDay()) < 0) return [];
      return (st.list || []).filter(x => x && x.title && !heavy(`${x.title} ${x.body}`)).map(x => {
        const page = x.place.includes('/');
        return { key: 'idea|' + x.title.toLowerCase(), about: x.about || [], at: page ? x.place : '', slots: [page ? 'page' : x.place], pull: 46, over: (x.over || L('For you', 'Pour toi')).toUpperCase(), title: x.title, body: x.body, why: (x.why || []).length ? L('From: ', 'D’après : ') + x.why.map(w => `“${w}”`).join(' · ') : '' };
      });
    },
    // The nightly brief may offer one of its own, but only about something the user really wrote.
    brief: () => {
      const b = S.brain && S.brain.brief, x = b && b.shift;
      if (!x || typeof x !== 'object' || b.d !== logicalDay()) return [];
      const title = tidy(x.title), body = tidy(x.body), because = tidy(x.because);
      const mine = writings().map(w => w.t).concat((S.books || []).map(k => tidy(k && k.title)));
      const grounded = because.length >= 8 && mine.some(t => t.toLowerCase().includes(because.toLowerCase()));
      if (!title || !body || !grounded || heavy(`${title} ${body} ${because}`)) return [];
      return [{ key: 'brief|' + b.d, slot: x.slot === 'read' ? 'read' : 'word', over: L('FOR YOU, TODAY', 'POUR TOI, AUJOURD’HUI'), pull: 42, title: clip(title, 90), body: clip(body, 520), why: `“${clip(because, 120)}”` }];
    }
  };

  function offers() {
    const out = [];
    Object.entries(NOTICERS).forEach(([kind, look]) => {
      try { (look() || []).forEach(o => { if (o && o.title) out.push(Object.assign({ kind }, o, { slots: o.slots || [o.slot] })); }); } catch (_) {}
    });
    return out;
  }
  // The usual content holds its spot with a value that rises right after a change.
  function strength(o, s, day, slot) {
    if (o.must) return o.pull;
    const rested = Math.min(1, ...traits(o).map(k => (s.last[k] ? daysFrom(s.last[k], day) / 10 : 1)));
    const liked = Math.max(-1, Math.min(1, traits(o).reduce((a, k) => a + (+s.taste[k] || 0), 0) + 0.4 * (+s.taste['@' + slot] || 0)));
    // A little chance, fixed for the day, keeps it from settling into a routine.
    const luck = 0.88 + 0.24 * chance(day + slot + o.key);
    return o.pull * (1 + 0.7 * liked) * (0.3 + 0.7 * rested) * luck;
  }
  // What a reaction teaches about: the kind of change and each subject in it.
  const traits = o => [o.kind, ...(o.about || []).map(a => '~' + String(a).toLowerCase())];
  function chance(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  }
  const SLOTS = ['word', 'read', 'title', 'page'];
  function ideas() {
    const s = store();
    return (s.ideas = s.ideas && Array.isArray(s.ideas.list) ? s.ideas : { d: '', list: [] });
  }
  function setIdeas(v) { store().ideas = v; memo.key = ''; save(); }
  // Tells the AI what landed before, in words.
  function tasteNote() {
    const s = store(), rows = Object.entries(s.taste).filter(([k]) => k[0] === '~').sort((a, b) => b[1] - a[1]);
    const up = rows.filter(r => r[1] >= 0.3).slice(0, 6).map(r => r[0].slice(1)), down = rows.filter(r => r[1] <= -0.3).slice(-6).map(r => r[0].slice(1));
    const shown = (s.shown || []).slice(-8);
    return [up.length && `They liked changes about: ${up.join(', ')}.`, down.length && `They turned down: ${down.join(', ')}.`, shown.length && `Already shown, do not repeat: ${shown.join(' | ')}.`].filter(Boolean).join(' ');
  }
  const keep = (s, day) => 20 + (s.lastAny && s.lastAny !== day ? 25 * Math.exp(-daysFrom(s.lastAny, day) / 1.5) : 0);

  let memo = { key: '', value: {} };
  function today() {
    if (typeof S === 'undefined' || !S || (S.sec && (S.sec.lockdown || S.sec.fullFreeze))) return {};
    const s = store(), day = logicalDay();
    const key = [day, S.t || 0, S.uiLang || '', ((S.mind && S.mind.journal) || []).length].join('|');
    if (memo.key === key) return memo.value;
    if (!s.now || s.now.d !== day) {
      // Yesterday's change got no reaction either way. That counts slightly against its kind.
      if (s.now) SLOTS.forEach(slot => { const o = s.now[slot]; if (o && !o.must && !o.felt) feel(s, o, slot, -0.15); });
      s.now = { d: day };
    }
    const all = offers().filter(o => !s.blocked[o.key] && (o.must || !s.used[o.key] || s.used[o.key] === day));
    // After a hard day, only a date that can't wait may change anything.
    const hard = writings().some(w => w.id && isDay(w.d) && daysFrom(w.d, day) >= 0 && daysFrom(w.d, day) <= 3 && (tender(w.t) || LOSS.test(w.t)));
    let changed = false;
    const base = keep(s, day);
    // Today's changes follow the language, and go if what was written since makes them unwelcome.
    SLOTS.forEach(slot => {
      const cur = s.now[slot], live = cur && all.find(o => o.key === cur.key);
      if (live) Object.assign(cur, live);
      if (cur && ((hard && !cur.must) || (cur.kind === 'occasion' && !live))) s.now[slot] = null;
    });
    // Every offer is weighed against every spot it fits, and the strongest pairing goes first.
    const pairs = all.filter(o => o.must || !(s.now.hushed || hard))
      .flatMap(o => o.slots.filter(slot => slot !== 'page' || o.at).map(slot => ({ o, slot, v: strength(o, s, day, slot) - (slot === 'title' ? 4 : 0) })))
      .sort((a, b) => b.v - a.v);
    pairs.forEach(({ o, slot, v }) => {
      const cur = s.now[slot], taken = SLOTS.filter(x => s.now[x]);
      // Settled for the day, unless something that can't wait turns up. Each change makes the next harder to earn.
      if (cur && (cur.must || !o.must)) return;
      if (taken.some(x => s.now[x].key === o.key) || v < base + taken.length * 9) return;
      s.now[slot] = o;
      traits(o).forEach(k => { s.last[k] = day; });
      s.shown = (s.shown || []).concat(clip(o.title, 60)).slice(-20);
      s.used[o.key] = day;
      s.lastAny = day;
      changed = true;
    });
    const used = Object.keys(s.used);
    if (used.length > 200) used.sort((a, b) => (s.used[a] < s.used[b] ? -1 : 1)).slice(0, used.length - 200).forEach(k => delete s.used[k]);
    // Forget the oldest dates and the weakest opinions first.
    const trim = (m, by) => { const k = Object.keys(m); if (k.length > 300) k.sort((a, b) => (by(m[a]) < by(m[b]) ? -1 : 1)).slice(0, k.length - 300).forEach(x => delete m[x]); };
    trim(s.last, x => x);
    trim(s.taste, x => Math.abs(x));
    memo = { key, value: Object.fromEntries(SLOTS.map(x => [x, s.now[x] || null])) };
    if (changed) save();
    return memo.value;
  }
  function nudge(s, k, v, rate) {
    const cur = +s.taste[k] || 0;
    s.taste[k] = Math.round((cur + rate * (v - cur)) * 1000) / 1000;
  }
  // One reaction reaches every other change of the same kind, on the same subject or in the same spot.
  function feel(s, o, slot, v) {
    traits(o).forEach(k => nudge(s, k, v, k[0] === '~' ? 0.25 : 0.35));
    nudge(s, '@' + slot, v, 0.1);
  }
  // Other parts of the app can pass on what they learn about a subject.
  function learn(topics, value) {
    if (!Array.isArray(topics) || !Number.isFinite(+value)) return;
    const s = store();
    topics.slice(0, 8).forEach(t => { const k = tidy(t).toLowerCase().slice(0, 30); if (k) nudge(s, '~' + k, Math.max(-1, Math.min(1, +value)), 0.2); });
    memo.key = '';
  }
  function react(slot, more) {
    const s = store(), o = s.now && s.now[slot];
    if (!o) return false;
    if (more) {
      o.felt = 1;
      feel(s, o, slot, 1);
      if (window.SFBus) SFBus.emit('echo:kept', { id: o.key, trigger: 'shift' });
    } else {
      feel(s, o, slot, -1);
      s.blocked[o.key] = 1;
      // Turning down someone's day means not bringing it up again, unless it is written about later.
      if (o.kind === 'occasion') s.blocked[o.key.split('|').slice(0, 2).join('|')] = logicalDay();
      s.now[slot] = null;
      s.now.hushed = true;
    }
    memo.key = '';
    save();
    return true;
  }
  // Home's heading. The date moves underneath.
  function titleHTML(date) {
    const o = today().title;
    if (!o) return '';
    return `<div class="home-shift-title"><h2 class="hub-date-title">${esc(o.title)}</h2><div class="m">${esc(date)}${o.body && o.body.length <= 120 ? ' · ' + esc(o.body) : ''}</div>
      <div class="sf-actions-tight" style="margin-top:4px"><button class="b sm" data-a="shiftmore" data-v="title"${o.felt ? ' disabled' : ''}>${L('More like this', 'Encore comme ça')}</button><button class="b sm" data-a="shiftless" data-v="title">${L('Not this', 'Pas ça')}</button></div></div>`;
  }
  // The top of whichever page the change is about, never in the middle of a session.
  function place(v, route) {
    const o = today().page;
    if (!v || !o || o.at !== route || (typeof reviewActive !== 'undefined' && reviewActive) || /-lock\b/.test(document.documentElement.className)) return;
    v.insertAdjacentHTML('afterbegin', `<div style="margin-bottom:14px">${cardHTML('page')}</div>`);
  }
  function cardHTML(slot) {
    const o = today()[slot];
    if (!o) return '';
    return `<section class="c sq-card home-shift">
      <div class="pillbar" style="margin-bottom:8px"><span class="m"><b>${esc(o.over)}</b></span>
        <div class="sf-actions-tight">
          <button class="b sm" data-a="shiftmore" data-v="${slot}"${o.felt ? ' disabled' : ''}>${L('More like this', 'Encore comme ça')}</button>
          <button class="b sm" data-a="shiftless" data-v="${slot}">${L('Not this', 'Pas ça')}</button>
        </div></div>
      <h1 style="font-size:clamp(24px,3.4vw,36px);line-height:1.2;margin:4px 0 8px;letter-spacing:-0.02em">${esc(o.title)}</h1>
      ${o.body ? `<p style="font-size:16px;line-height:1.6;margin:0 0 8px">${esc(o.body)}</p>` : ''}
      ${o.why ? `<div class="m">${esc(o.why)}</div>` : ''}
    </section>`;
  }

  // ---- A day was mentioned but never dated ----
  function ask() {
    const s = store();
    // A name seen once may be anyone. Family, or a name that comes back, is worth asking about.
    return facts().find(f => !f.md && (f.seen > 1 || !f.who.startsWith('name:')) && !s.blocked['ask|' + f.key]) || null;
  }
  function askHTML() {
    const f = ask();
    if (!f) return '';
    const who = f.who === 'self' ? '' : label(f.who);
    const q = !who ? L('When is your birthday?', 'C’est quand, ton anniversaire ?')
      : L(`You mentioned ${who}’s ${f.what}. When is it?`, `Tu as parlé de l’anniversaire : ${who}. C’est quand ?`);
    return `<div class="clarify-echo"><label class="m"><b>${esc(q)}</b><input id="shiftDate" placeholder="${L('March 4', '4 mars')}"></label>
      <div class="sf-actions-tight" style="margin-top:8px"><button class="b sm pri" data-a="shiftdate" data-v="save">${L('Remember it', 'Retenir')}</button>
      <button class="b sm" data-a="shiftdate" data-v="no">${L('Don’t ask', 'Ne pas demander')}</button></div></div>`;
  }
  function answerDate(text) {
    const f = ask(), s = store();
    if (!f) return false;
    if (text == null) s.blocked['ask|' + f.key] = 1;
    else {
      const md = monthDay(tidy(text));
      if (!md) return false;
      s.dates[f.key] = md;
    }
    memo.key = '';
    save();
    return true;
  }

  // Home's order follows what the user actually goes for. Settled once a day so nothing jumps around.
  function lead() {
    const s = store(), day = logicalDay();
    if (!s.lead || s.lead.d !== day) {
      let k = '';
      try {
        const a = window.SFLearner ? SFLearner.accuracy() : null;
        const top = a && a.trust >= 15 && a.next.find(n => ['literature', 'read', 'mind'].includes(n.kind));
        if (top && top.chance >= 0.2) k = top.kind;
      } catch (_) {}
      s.lead = { d: day, k };
    }
    return s.lead.k;
  }

  // Two devices: refusals and dates from both are kept, the rest follows the newer copy.
  function merge(a, b) {
    if (!a || !b) return a || b;
    const m = Object.assign({}, b, a);
    ['used', 'last', 'blocked', 'dates'].forEach(k => { m[k] = Object.assign({}, b[k], a[k]); });
    return m;
  }

  if (typeof ACTIONS !== 'undefined') {
    ACTIONS.shiftmore = t => { if (react(t.dataset.v, true)) render(); };
    ACTIONS.shiftless = t => { if (react(t.dataset.v, false)) render(); };
    ACTIONS.shiftdate = t => {
      if (answerDate(t.dataset.v === 'save' ? val('shiftDate') : null)) { ACTIONS.clarifyclose(); render(); }
      else toast(L('Write it as a month and day, like March 4', 'Écris le jour et le mois, comme 4 mars'));
    };
  }
  // Loss or harm close to the user. Hard news about a patient or a character is not that.
  const grave = t => (tender(t) || LOSS.test(t) || GONE.test(t)) && !SOMEONE_ELSE.test(t);
  return { grave: t => grave(tidy(t)), heavy: t => heavy(tidy(t)) || LOSS.test(tidy(t)), ideas, setIdeas, tasteNote, learn, titleHTML, place, lead, merge, today, cardHTML, react, facts, occasions, reachOut, reachedOut, occasionTitle, ask, askHTML, answerDate, monthDay };
})();
