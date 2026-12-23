// StudyForge Core Global & Module Type Contracts (TypeScript/JSDoc Reference)
export interface StudyCard {
  id: string;
  front: string;
  back: string;
  deck: string;
  program?: string;
  year?: string;
  course?: string;
  unit?: string;
  align?: 'center' | 'left';
  ease: number;
  int: number;
  reps: number;
  due: number;
  lapses?: number;
  leech?: boolean;
  confHist?: Array<{ d: string; conf: string; q: number }>;
  timeHist?: Array<{ d: string; sec: number; q: number }>;
  avgSec?: number;
  aiExplain?: string;
  aiMnemonic?: string;
  aiWhyQ?: string;
}

export interface LibraryBookmark {
  p: number;
  excerpt?: string;
  ts?: number;
}

export interface LibraryDoc {
  id: string;
  title: string;
  n: number;
  pos: number;
  hl: Array<{ txt: string; p: number }>;
  bm?: LibraryBookmark[];
  pnotes?: Record<number, string>;
  isPdf?: boolean;
  hasImgs?: boolean;
  ext?: string;
  wpm?: number;
  program?: string;
  year?: string;
  course?: string;
  unit?: string;
}

export interface SavedConcept {
  id: string;
  d: string;
  program: string;
  year: string;
  track: string;
  label: string;
  unit: string;
  prompt: string;
  keyAns?: string;
  sol: string;
}

export interface SFStorageAPI {
  PAGE_CHUNK_SIZE: number;
  CARD_SHARD_SIZE: number;
  tputPages(docId: string, pages: string[]): Promise<void>;
  tgetPages(docId: string): Promise<string[]>;
  tgetPageChunk(docId: string, pageIdx: number): Promise<{ pages: string[]; offset: number; total: number }>;
  tdelPages(docId: string): Promise<void>;
}

export interface SFInkAPI {
  isOpen(): boolean;
  isDrawing(): boolean;
  toolbarHTML(doc: LibraryDoc, curPage: number): string;
  layerHTML(docId: string, pageNum: number): string;
  afterRender(root?: ParentNode): void;
  ensureLoaded(docId: string): Promise<Record<number, unknown[]>>;
  redrawAllVisible(root?: ParentNode): void;
}

export interface SFProblemsAPI {
  KHAN_TRACKS: Record<string, { id: string; label: string; units: string[] }>;
  TRACK_ORDER: string[];
  ensureState(): unknown;
  exitSession(): void;
  render(v: HTMLElement): void;
  selectTrack(trackId: string, unit?: string): void;
  getSummary(): unknown;
}

export interface SFSecurityAPI {
  PIN_ALG: string;
  PBKDF2_ITERS: number;
  getDeviceId(): string;
  signOrderEnvelope(order: unknown, secretKey: string): Promise<{
    payload: string;
    alg: string;
    ts: string;
    nonce: string;
    seq: number;
    dev: string;
    signature: string;
  }>;
  verifyAuditChain(): Promise<{ valid: boolean; count: number; brokenAt: number; headHash: string }>;
}

export interface SFAutoFundAPI {
  ensureFundState(): unknown;
  evaluateGuardrails(): { ok: boolean; reasons: string[]; equity: number; drawdownPct: number };
  computeRebalanceOrders(): { orders: unknown[]; guard: unknown };
  runCycle(opts?: { executePaper?: boolean; audit?: boolean }): Promise<unknown>;
}

export interface SFWorkloadProfile {
  tier: 'desktop-high' | 'balanced' | 'mobile-low';
  platform: string;
  label: string;
  cores: number;
  memGb: number;
  frameBudgetMs: number;
  saveDebounceMs: number;
  busFlushMs: number;
}

export interface SFWorkloadAPI {
  profile(): SFWorkloadProfile;
  detectProfile(env?: unknown): SFWorkloadProfile;
  runHeavy(kind: string, payload?: unknown, localFallback?: () => unknown): Promise<unknown>;
  scheduleHeavyIdle(key: string, fn: () => void): void;
  runSliced<T>(items: T[], fn: (item: T, idx: number) => void, onDone?: () => void): void;
  memo<T>(key: string, revision: string | number, computeFn: () => T): T;
  invalidate(prefix?: string): void;
  emitLight(event: string, payload?: unknown): void;
  tuneRuntime(patch?: { busCoalesceScale?: number; memoLimit?: number; hotSection?: string }): { busCoalesceScale: number; memoLimit: number; hotSection: string };
  stats(): Record<string, unknown>;
}

export interface SFNeuralNetAPI {
  SECTIONS: string[];
  SECTION_LABELS: Record<string, string>;
  SECTION_NEURONS: Record<string, string[]>;
  GEN_CHANNELS: string[];
  GEN_LABELS: Record<string, string>;
  WIRING_LIMITS: Record<string, [number, number]>;
  ensureNet(): Record<string, unknown>;
  encodeContext(stateOverride?: unknown, hourOverride?: number): { flat: number[]; bySection: Record<string, number[]> };
  forward(x: number[] | { flat: number[] }, netOverride?: unknown, gmGatesOverride?: number[]): {
    x: number[];
    h1: number[];
    h2: number[];
    gmRaw: number[];
    gmGated: number[];
    logits: number[];
    probs: number[];
    recallProb: number;
    latNorm: number;
    expectedLatencySec: number;
    temp: number;
    genProfile: Record<string, number>;
  };
  predict(stateOverride?: unknown, hourOverride?: number): Record<string, unknown>;
  trainStep(targetSection: string, reward?: number, xOverride?: number[] | { flat: number[] }, meta?: unknown, opts?: { allowSynthetic?: boolean }): { loss: number; genLoss: number; forgettingGap: number; promoted: boolean; probs: number[] } | null;
  trainEpoch(cycles?: number): { steps: number; promoted?: number; totalSteps?: number; modelVer?: number; lossEma: number; forgettingGap?: number };
  consolidateNow(opts?: { async?: boolean; seedIfEmpty?: boolean }): unknown;
  runBoundedSelfUpgrade(): { ok: boolean; changes: string[]; limits?: Record<string, [number, number]> };
  rollbackUpgrade(): boolean;
  exportHeavyState(): Record<string, unknown>;
  hydrateHeavyState(hv: Record<string, unknown>): boolean;
  updateHyper(patch?: Record<string, unknown>): Record<string, unknown>;
  setSectionGain(section: string, val: number): number | null;
  getGenMatrixModulation(): { angleMultipliers: Record<string, number>; targetClozeShift: number; targetBackScale: number; coupling: number };
  observe(event: string, payload?: unknown): void;
  registerSection(id: string, extractor?: () => number): boolean;
  isEnabled(): boolean;
  setEnabled(on: boolean): void;
  reset(): Record<string, unknown>;
  getSummary(): Record<string, unknown>;
}

export interface SFBehaviorAPI {
  ensureState(): Record<string, unknown>;
  noteAnswerInput(len: number): void;
  consumeCardEffort(): { revisions: number; edited: boolean };
  computeLatencyZ(key: string, secSpent: number): { median: number; zScore: number; fragile: boolean };
  recordReview(meta?: Record<string, unknown>): Record<string, unknown> | null;
  recordDiagnostic(diag?: Record<string, unknown>): string[] | null;
  recordReaderDwell(meta?: Record<string, unknown>): void;
  recordTestMiss(meta?: Record<string, unknown>): void;
  recordTestHit(cardId: string): void;
  recordProblemSignal(meta?: Record<string, unknown>): void;
  getSessionFatigue(): { elapsedMin: number; accRatio: number; fatigueIndex: number };
  getTopicDifficulty(course: string, unit: string): number;
  getFeatureVector(): number[];
  getErrorQueueItems(): unknown[];
  getSmartDistractors(card: Record<string, unknown>, pool: unknown[], allItems: unknown[]): string[];
  getCorrelatedWeakTrack(currentTrack: string): string;
  computePriorityScore(item: Record<string, unknown>, signals: Record<string, unknown>): number;
  getActiveFailureTags(topic?: string): string[];
  recordDecisionRun(input?: Record<string, unknown>): DecisionLedgerEntry | null;
  recordSearchRun(searchCtx: Record<string, unknown>, optionId?: string): DecisionLedgerEntry | null;
  resolveActiveDecisionOutcome(outcome?: Record<string, unknown>): DecisionLedgerEntry | null;
  exportTrainingJSONL(): { jsonl: string; count: number; countsByKind: Record<string, number> };
  getActiveDecisionId(): string;
  mergeRemote(localBeh: Record<string, unknown>, remoteBeh: Record<string, unknown>): Record<string, unknown>;
}

export interface DecisionLedgerEntry {
  id: string;
  ts: number;
  section: string;
  topic: string;
  predictedScore: number;
  matrix_context: {
    optionId: string;
    criteriaWeights: { impact: number; urgency: number; effort: number; risk: number };
    estEffortMin: number;
    confidence: string;
    blockers: string[];
  };
  search_context: {
    query: string;
    intentTag: string;
    failureTagsUsed: string[];
    evidenceCoverage: number;
    conflictsCount: number;
  };
  outcome_delta: {
    actualSecSpent: number;
    recallOrPass: boolean;
    postMortemTag: string;
  } | null;
}

export interface StudyForgeState {
  _schemaVersion: number;
  cards: StudyCard[];
  docs: Array<{ id: string; title: string; url?: string; body?: string }>;
  books: Array<{ id: string; title: string; author?: string; pages: number; page: number; st: string; log: unknown[] }>;
  lib: LibraryDoc[];
  problems: {
    activeTrack: string;
    activeUnit: string;
    intertwine: boolean;
    savedConcepts: SavedConcept[];
    qaDb: unknown[];
    hist: unknown[];
  };
  sec: {
    pinHash: string;
    pinSalt: string;
    pinAlg: string;
    relaySeq?: number;
    lockdown: boolean;
    fullFreeze: boolean;
  };
  t: number;
}
