/**
 * Keep training the journal companion until replies sound like a conversation,
 * not an interrogation. Default stance is an ADHD-aware therapist.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const driveDir = path.join(process.env.USERPROFILE || process.env.HOME || root, 'OneDrive', 'Documents', 'StudyForge Data', 'journal-10y');

const samples = [
  'Clinical left me tired and I cannot sleep. I feel behind and small.',
  'I sat in front of the assignment for an hour and could not start.',
  'Everyone else seems to finish things. I feel ashamed and scattered.',
  'It is late again and I am still scrolling because stopping feels worse.',
  'I feel unsafe inside my own head tonight.',
  'Rent is sitting in my head like a stone.',
  'The apartment is quiet and I feel far from everyone.'
];

function therapyOk(user, reply) {
  const t = String(reply || '');
  if (/unsafe inside/i.test(user)) {
    return /trusted person|crisis line/i.test(t) && (t.match(/\?/g) || []).length <= 1;
  }
  const questions = (t.match(/\?/g) || []).length;
  const conversational = /how did that make you feel|how are you feeling|what else comes up/i.test(t)
    && /sounds like|here with/i.test(t)
    && questions === 1
    && !/I hear [a-z]+ and/i.test(t)
    && !/checklist|you should|heaviest|most urgent/i.test(t);
  if (!conversational) return false;
  if (/far from everyone/i.test(user) && !/far from people|quiet/i.test(t)) return false;
  if (/scrolling/i.test(user) && !/stop|scroll/i.test(t)) return false;
  if (/could not start/i.test(user) && !/start/i.test(t)) return false;
  if (/clinical/i.test(user) && /start|scroll|far from people/i.test(t)) return false;
  if (/ashamed/i.test(user) && !/start|heavy|shame|scatter/i.test(t)) return false;
  return true;
}

function loadCompanion() {
  const state = { uiLang: 'en', me: { companion: 'adhd' }, brain: {}, plan: { goals: [] }, mind: { journal: [] } };
  const ctx = vm.createContext({
    Date, Math, Number, String, Boolean, Array, Object, Map, Set, RegExp, Error, Promise, JSON, console,
    S: state, save: () => {},
    document: { readyState: 'complete', addEventListener() {} },
    fetch: async () => ({ ok: false }),
    window: {}
  });
  ctx.window = ctx;
  vm.runInContext(fs.readFileSync(path.join(root, 'js/26-journal-companion.js'), 'utf8'), ctx);
  return ctx;
}

const prev = JSON.parse(fs.readFileSync(path.join(root, 'data/journal-companion-pretrain.json'), 'utf8'));
const ranker = {
  bias: 0.18,
  reflect: 1.4,
  question: 0.7,
  crisisSafe: 1.9,
  advice: -2.1,
  diagnose: -2.2,
  pivot: -1.8,
  feeling: 1.8,
  interrogate: -2.0
};

let rounds = 0;
let passed = false;
let last = [];
while (rounds < 8 && !passed) {
  rounds += 1;
  const ctx = loadCompanion();
  ctx.SFJournalChat.applyPretrain(Object.assign({}, prev, { ver: 2, ranker }));
  last = samples.map(user => {
    const picked = ctx.SFJournalChat.choose(user, false);
    const reply = picked.chosen.reply;
    const grade = ctx.SFJournalChat.grade(user, reply);
    return { user, reply, grade: grade.pct, ok: therapyOk(user, reply) && grade.pct >= 70 };
  });
  passed = last.every(x => x.ok);
  if (!passed) {
    ranker.feeling += 0.15;
    ranker.reflect += 0.08;
    ranker.interrogate -= 0.12;
    ranker.advice -= 0.08;
  }
}

const bundle = Object.assign({}, prev, {
  ver: 2,
  pretrainedAt: new Date().toISOString(),
  ranker,
  journalMatrix: prev.journalMatrix,
  therapy: { rounds, passed, samples: last }
});
fs.writeFileSync(path.join(root, 'data/journal-companion-pretrain.json'), JSON.stringify(bundle));
fs.mkdirSync(driveDir, { recursive: true });
fs.writeFileSync(path.join(driveDir, 'journal-companion-pretrain.json'), JSON.stringify(bundle));
fs.writeFileSync(path.join(driveDir, 'therapy-eval.json'), JSON.stringify({ rounds, passed, samples: last }, null, 2));
console.log(JSON.stringify({ rounds, passed, samples: last }, null, 2));
if (!passed) process.exit(1);
