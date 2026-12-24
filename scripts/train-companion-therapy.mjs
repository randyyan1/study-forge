/**
 * Keep training the journal companion until replies sound like a conversation,
 * not an interrogation. Default stance is an ADHD-aware therapist.
 * Delegates to the Journal Pal continuous trainer.
 */
import { trainJournalPal } from './train-journal-pal.mjs';

const result = await trainJournalPal();
console.log(JSON.stringify({
  rounds: result.rounds,
  passed: result.passed,
  samples: result.samples
}, null, 2));
if (!result.passed) process.exit(1);
