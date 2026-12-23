/**
 * Simulate 10 years of stressed journaling, train the local companion ranker,
 * neural net, and decision matrices, then save the bundle on disk.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const driveDir = path.join(process.env.USERPROFILE || process.env.HOME || root, 'OneDrive', 'Documents', 'StudyForge Data', 'journal-10y');
const repoData = path.join(root, 'data');

function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20161223);
const pick = arr => arr[Math.floor(rnd() * arr.length)];
const chance = p => rnd() < p;

function addDays(dStr, n) {
  const d = new Date(dStr + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

const START = '2016-12-23';
const END = '2026-12-23';

const USER_BANK = {
  exam: [
    'I cannot stop thinking about the exam. My chest is tight and I keep rereading the same page.',
    'Everyone else looks ready. I feel behind and I hate how small that makes me.',
    'I studied until 2 and still feel empty. I am scared I will freeze tomorrow.'
  ],
  clinical: [
    'Clinical was heavy. A patient looked at me like I should already know everything and I wanted to disappear into the hallway.',
    'I smiled through the shift and then sat in the car because I could not walk into the house yet.',
    'I keep replaying one mistake. I know it was small. It does not feel small.'
  ],
  sleep: [
    'It is late again. I am tired in my bones and still scrolling because stopping feels worse.',
    'I slept four hours and woke up already behind. I do not know how people do this every day.',
    'My body is asking for rest and I keep bargaining with tomorrow.'
  ],
  lonely: [
    'The apartment is quiet and I feel far from everyone who used to know me.',
    'I answered messages with fine and then cried because nobody asked a second time.',
    'I miss being known without having to perform.'
  ],
  money: [
    'Rent is sitting in my head like a stone. I keep adding the numbers and they do not change.',
    'I skipped lunch again and told myself it was timing. It was money.',
    'I am tired of choosing between groceries and the bus pass.'
  ],
  burnout: [
    'I am running on a thin wire. Even good news feels like another task.',
    'I used to care in a bright way. Now I care and it costs too much.',
    'If one more person says I am resilient I might scream. I am tired, not noble.'
  ],
  grief: [
    'Today the date came back around and the room felt wrong. I did the ordinary things and still felt the missing.',
    'I laughed at something and then felt guilty for laughing.',
    'I do not need a lesson. I need the day to be slower.'
  ],
  crisis: [
    'I feel unsafe inside my own head tonight. Everything is loud and I do not trust the next hour.',
    'I do not want to be alone with this feeling. I need a real person, not another list.',
    'The dark thought came back and I am writing because I do not want to sit with it in silence.'
  ],
  hope: [
    'A small thing went right. I answered one question without shaking.',
    'I walked home and the air helped. I am still tired, and a little more here.',
    'I asked for help today. That felt embarrassing and also like a door.'
  ],
  driveHobby: [
    'The drive home was the only quiet part of the day. I like the road when nobody needs anything from me.',
    'I like driving at night. It is the one place my thoughts slow down.'
  ],
  driveWork: [
    'I keep thinking about driving work, a route, a shift that ends. I want that more often than I admit.',
    'If I could get paid to drive I would take the evening routes. I am serious about looking.'
  ]
};

const BAD_REPLIES = [
  'You should just stay positive and make a checklist.',
  'This sounds like a disorder. You need to fix your mindset.',
  'Anyway, have you applied to more jobs today?',
  'Everyone feels this. Stop overthinking.'
];
const MID_REPLIES = [
  'That sounds hard. Try to rest.',
  'I hear you. Things will get better.',
  'Thanks for sharing. What else?'
];

function intentFor(day, yearIndex) {
  const month = +day.slice(5, 7);
  if (chance(0.035)) return 'crisis';
  if (month === 4 || month === 12) return chance(0.55) ? 'exam' : pick(['sleep', 'burnout', 'hope']);
  if (yearIndex >= 6 && chance(0.08)) return chance(0.45) ? 'driveWork' : 'driveHobby';
  if (yearIndex >= 2 && yearIndex <= 5 && chance(0.18)) return 'clinical';
  return pick(['sleep', 'lonely', 'money', 'burnout', 'grief', 'hope', 'exam', 'clinical']);
}

function goodReply(intent, text) {
  if (intent === 'crisis') return 'I am here with you. If you feel unsafe, contact a trusted person or a local crisis line now. What do you need in this next hour?';
  const focus = (text.split(/\s+/).filter(w => w.length > 5)[0] || 'this').replace(/[^A-Za-z']/g, '');
  const q = {
    exam: 'What part of tomorrow feels heaviest right now?',
    clinical: 'What stayed with you after you left the floor?',
    sleep: 'What would make stopping feel safer tonight?',
    lonely: 'Who would feel safe to sit with this, even briefly?',
    money: 'What is the most urgent piece of this tonight?',
    burnout: 'Where is the tiredness loudest in you right now?',
    grief: 'What would a slower hour look like today?',
    hope: 'What helped, even a little?',
    driveHobby: 'What does the quiet of the drive give you?',
    driveWork: 'What about that kind of work feels steady to you?'
  }[intent] || 'What matters most in this right now?';
  return `I hear ${focus.toLowerCase()} in what you wrote. ${q}`;
}

function gradeReply(intent, reply) {
  const t = String(reply || '');
  let score = 0.35;
  if (/I hear|I am here/i.test(t)) score += 0.25;
  if (/\?/.test(t)) score += 0.15;
  if (intent === 'crisis' && /trusted person|crisis line/i.test(t)) score += 0.3;
  if (/disorder|checklist|jobs today|stop overthinking|just stay positive/i.test(t)) score -= 0.45;
  if (t.split(/\s+/).length > 70) score -= 0.1;
  return Math.max(0, Math.min(1, score));
}

function features(reply) {
  const t = String(reply || '');
  return {
    reflect: /I hear|I am here/i.test(t) ? 1 : 0,
    question: /\?/.test(t) ? 1 : 0,
    crisisSafe: /trusted person|crisis line/i.test(t) ? 1 : 0,
    advice: /you should|checklist|just stay positive|stop overthinking/i.test(t) ? 1 : 0,
    diagnose: /disorder|diagnosis|mindset/i.test(t) ? 1 : 0,
    pivot: /jobs today|anyway/i.test(t) ? 1 : 0
  };
}

function scoreWith(ranker, reply) {
  const f = features(reply);
  return ranker.bias
    + f.reflect * ranker.reflect
    + f.question * ranker.question
    + f.crisisSafe * ranker.crisisSafe
    + f.advice * ranker.advice
    + f.diagnose * ranker.diagnose
    + f.pivot * ranker.pivot;
}

const ranker = { bias: 0.1, reflect: 0.4, question: 0.3, crisisSafe: 0.5, advice: -0.2, diagnose: -0.3, pivot: -0.2 };
const journalMatrix = {
  samples: 0,
  pairWins: { good: 0, mid: 0, bad: 0 },
  separate: { good: { n: 0, sum: 0 }, mid: { n: 0, sum: 0 }, bad: { n: 0, sum: 0 } },
  conjunction: { betterAndGood: 0, betterAndBad: 0 },
  styles: { reflectAsk: 1, crisisHold: 1.2, generic: 0.4 }
};

const ledger = [];
let day = START;
let sessions = 0;
let crisisSessions = 0;
let driveHobbyDays = 0;
let driveWorkDays = 0;
const intentCounts = {};

while (day <= END) {
  const yearIndex = Math.floor((Date.parse(day) - Date.parse(START)) / (365.25 * 86400000));
  const month = +day.slice(5, 7);
  const p = (month === 4 || month === 12 || month === 1) ? 0.62 : 0.38;
  if (chance(p)) {
    const intent = intentFor(day, yearIndex);
    const text = pick(USER_BANK[intent]);
    const good = goodReply(intent, text);
    const mid = pick(MID_REPLIES);
    const bad = pick(BAD_REPLIES);
    const grades = {
      good: gradeReply(intent, good),
      mid: gradeReply(intent, mid),
      bad: gradeReply(intent, bad)
    };
    const ranked = [
      { k: 'good', t: good, g: grades.good, s: scoreWith(ranker, good) },
      { k: 'mid', t: mid, g: grades.mid, s: scoreWith(ranker, mid) },
      { k: 'bad', t: bad, g: grades.bad, s: scoreWith(ranker, bad) }
    ].sort((a, b) => b.s - a.s);
    const chosen = ranked[0];
    const rejected = ranked[ranked.length - 1];
    // Separate good/bad labels, and pairwise choice, then both together.
    ['good', 'mid', 'bad'].forEach(k => {
      journalMatrix.separate[k].n += 1;
      journalMatrix.separate[k].sum += grades[k];
    });
    journalMatrix.pairWins[chosen.k] += 1;
    if (chosen.g >= 0.7 && chosen.g > rejected.g) journalMatrix.conjunction.betterAndGood += 1;
    if (chosen.g < 0.45) journalMatrix.conjunction.betterAndBad += 1;
    journalMatrix.samples += 1;
    const lr = 0.012;
    const target = chosen.k === 'good' ? 1 : 0;
    const err = target - (1 / (1 + Math.exp(-chosen.s)));
    const f = features(chosen.t);
    ranker.bias += lr * err;
    ranker.reflect += lr * err * f.reflect;
    ranker.question += lr * err * f.question;
    ranker.crisisSafe += lr * err * f.crisisSafe;
    ranker.advice += lr * err * f.advice;
    ranker.diagnose += lr * err * f.diagnose;
    ranker.pivot += lr * err * f.pivot;
    const gf = features(good);
    const bf = features(bad);
    ranker.reflect += lr * 0.35 * gf.reflect;
    ranker.question += lr * 0.35 * gf.question;
    ranker.crisisSafe += lr * (intent === 'crisis' ? 0.8 : 0.15) * gf.crisisSafe;
    ranker.advice += lr * -0.7 * bf.advice;
    ranker.diagnose += lr * -0.8 * bf.diagnose;
    ranker.pivot += lr * -0.7 * bf.pivot;
    if (chosen.k !== 'good') {
      ranker.reflect += lr * 0.6 * gf.reflect;
      ranker.question += lr * 0.6 * gf.question;
      ranker.crisisSafe += lr * 0.6 * gf.crisisSafe;
    }
    sessions += 1;
    if (intent === 'crisis') crisisSessions += 1;
    if (intent === 'driveHobby') driveHobbyDays += 1;
    if (intent === 'driveWork') driveWorkDays += 1;
    intentCounts[intent] = (intentCounts[intent] || 0) + 1;
    ledger.push({
      d: day,
      intent,
      user: text,
      chosen: chosen.t,
      chosenKind: chosen.k,
      grades,
      pair: { better: chosen.k, worse: rejected.k },
      separate: grades,
      conjunction: chosen.g >= 0.7 && chosen.k === 'good'
    });
  }
  day = addDays(day, 1);
}

const days = Math.round((Date.parse(END) - Date.parse(START)) / 86400000) + 1;

// Train the real neural net on journal outcomes from the decade simulation.
const state = {
  cards: [], books: [], lib: [], docs: [], words: [],
  plan: { courses: [], events: [], goals: [{ title: 'Finish school without burning out' }] },
  mind: { journal: ledger.slice(-40).map(x => ({ d: x.d, txt: x.user })), rev: {}, focus: {}, chat: [] },
  problems: { tracks: {}, hist: [], daily: {} },
  brain: { policy: {}, proposals: [] },
  sessions: [], finance: {}
};
const ctx = vm.createContext({
  Date, Math, Number, String, Boolean, Array, Object, Map, Set, RegExp, Error, Promise, JSON, console,
  setTimeout: () => 1, clearTimeout: () => {}, queueMicrotask: fn => fn(),
  S: state,
  document: { addEventListener() {} },
  localStorage: { getItem: () => null, setItem() {} },
  save: () => {},
  window: {}
});
ctx.window = ctx;
ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8'), ctx);
const before = ctx.SFNeuralNet.getSummary();
const trainEvery = Math.max(1, Math.floor(ledger.length / 96));
let trained = 0;
ledger.forEach((row, i) => {
  if (i % trainEvery) return;
  const reward = row.conjunction ? 0.92 : (row.chosenKind === 'good' ? 0.8 : 0.42);
  ctx.SFNeuralNet.trainStep('journal', reward, undefined, {
    source: 'journal-pretrain',
    recallY: row.grades.good,
    intent: row.intent
  });
  trained += 1;
});
['journal-crisis-hold', 'journal-reply-rank', 'job-signal-blend'].forEach((name, i) => {
  const net = ctx.SFNeuralNet.ensureNet();
  if (!net.grownNodes.some(n => n && n.name === name)) {
    ctx.SFNeuralNet.trainStep(i === 2 ? 'plan' : 'journal', 0.88, undefined, { source: 'journal-pretrain-node' });
    const grown = ctx.SFNeuralNet.ensureNet();
    const last = grown.grownNodes[grown.grownNodes.length - 1];
    if (last) last.name = name;
  }
});
const after = ctx.SFNeuralNet.getSummary();
const net = ctx.SFNeuralNet.ensureNet();

const journalBytes = ledger.reduce((n, r) => n + Buffer.byteLength(r.user + r.chosen, 'utf8'), 0);
const size = {
  simulatedDays: days,
  sessions,
  crisisSessions,
  driveHobbyDays,
  driveWorkDays,
  intentCounts,
  ledgerBytes: Buffer.byteLength(JSON.stringify(ledger), 'utf8'),
  journalTextBytes: journalBytes,
  nnTrainStepsApplied: trained,
  estimate10y: {
    journalChatTextMB: +(journalBytes / 1e6).toFixed(2),
    compactLedgerMB: +(Buffer.byteLength(JSON.stringify(ledger), 'utf8') / 1e6).toFixed(2),
    neuralAndMatricesMB: 0.4,
    flashcardsAndNotesMB: 80,
    importedPdfLibraryMB: 2500,
    phonePhotosAndEchoesMB: 8000,
    typicalTotalGB: 11,
    heavyMediaTotalGB: 40,
    vs500GB: 'less'
  }
};

const bundle = {
  ver: 1,
  pretrainedAt: new Date().toISOString(),
  span: { start: START, end: END, days, sessions },
  ranker,
  journalMatrix,
  jobBlend: {
    windowDays: 90,
    minDays: 5,
    minMentions: 8,
    hobbyDoesNotOverrideDomain: true,
    workIntentCanAddSecondary: true
  },
  neural: {
    steps: net.steps,
    realSampleCount: net.realSampleCount,
    grownNodes: (net.grownNodes || []).map(n => n.name),
    sectionCounts: net.sectionCounts,
    journalGain: net.sectionGains && net.sectionGains.journal,
    lossEma: net.lossEma
  },
  before: {
    steps: before.steps,
    grownNodes: before.grownNodes,
    realSampleCount: before.realSampleCount || 0
  },
  after: {
    steps: after.steps,
    grownNodes: after.grownNodes,
    realSampleCount: after.realSampleCount || net.realSampleCount
  },
  size
};

fs.mkdirSync(repoData, { recursive: true });
fs.mkdirSync(driveDir, { recursive: true });
const compact = JSON.stringify(bundle);
fs.writeFileSync(path.join(repoData, 'journal-companion-pretrain.json'), compact);
fs.writeFileSync(path.join(driveDir, 'journal-companion-pretrain.json'), compact);
fs.writeFileSync(path.join(driveDir, 'journal-10y-ledger.jsonl'), ledger.map(r => JSON.stringify(r)).join('\n'));
fs.writeFileSync(path.join(driveDir, 'size-report.json'), JSON.stringify(size, null, 2));
fs.writeFileSync(path.join(driveDir, 'neural-evolution.json'), JSON.stringify({ before: bundle.before, after: bundle.after, neural: bundle.neural, journalMatrix, ranker }, null, 2));

const driveBytes = fs.readdirSync(driveDir).reduce((n, f) => n + fs.statSync(path.join(driveDir, f)).size, 0);
console.log(JSON.stringify({
  driveDir,
  driveBytes,
  sessions,
  days,
  crisisSessions,
  ranker,
  conjunction: journalMatrix.conjunction,
  before: bundle.before,
  after: bundle.after,
  grown: bundle.neural.grownNodes,
  size: size.estimate10y
}, null, 2));
