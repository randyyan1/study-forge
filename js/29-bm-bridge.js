// ==================== BM BRIDGE ====================
// Shares what the Generation Matrix and the personal net have learned with the BM project
// (Unity Spark GM). The desktop app writes a small file that the game reads when it starts.
// Only tuning numbers leave the app: no cards, notes, journal text, names or grades.
window.SFBmBridge = (() => {
  const CHANNELS = ['if_cond', 'if_not', 'before_if', 'after_if', 'visual_cloze', 'connection'];
  const QUADS = ['do', 'schedule', 'quick', 'reflect'];
  const PUBLISH_DELAY_MS = 5000;
  let timer = 0;
  let lastSent = '';

  const round = v => Math.round(v * 1000) / 1000;
  const clampWeight = v => Math.max(0.4, Math.min(2, Number.isFinite(v) && v > 0 ? v : 1));

  function buildSignals() {
    const matrix = (window.SFNoteEngine && SFNoteEngine.ensureMatrix) ? SFNoteEngine.ensureMatrix() : {};
    const net = window.SFNeuralNet || null;
    const modulation = net && net.getGenMatrixModulation ? net.getGenMatrixModulation() : null;
    const pred = net && net.predict ? net.predict() : null;
    const angleWeights = {};
    CHANNELS.forEach(ch => {
      const learned = Number(matrix.angleWeights && matrix.angleWeights[ch]) || 1;
      const neural = modulation ? Number(modulation.angleMultipliers[ch]) || 1 : 1;
      angleWeights[ch] = round(clampWeight(learned * neural));
    });
    return {
      source: 'study-forge',
      version: 1,
      generation: { channels: CHANNELS, angleWeights, clozeRatio: round(Number(matrix.clozeRatio) || 0.25) },
      decision: { quads: QUADS, fallbackPolicy: 'baseline-unless-neural-beats' },
      neural: {
        samples: pred ? pred.realSampleCount : 0,
        beatsBaseline: !!(pred && pred.activeSource.activity === 'neural')
      }
    };
  }

  async function publish() {
    const bridge = window.SFDesktopBridge;
    if (!bridge || !bridge.writeBmSignals) return { ok: false, reason: 'not_desktop' };
    if (typeof S !== 'undefined' && S && S.sec && (S.sec.lockdown || S.sec.fullFreeze)) return { ok: false, reason: 'lockdown' };
    const signals = buildSignals();
    const body = JSON.stringify(signals);
    if (body === lastSent) return { ok: true, skipped: true };
    const res = await bridge.writeBmSignals(Object.assign({ exportedAt: new Date().toISOString() }, signals));
    if (res && res.ok) lastSent = body;
    return res;
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      publish().catch(err => { if (window.sfLogBgError) window.sfLogBgError('bm-bridge', err); });
    }, PUBLISH_DELAY_MS);
  }

  if (window.SFDesktopBridge && window.SFDesktopBridge.writeBmSignals) {
    schedule();
    if (window.SFBus && SFBus.on) {
      ['genmatrix:updated', 'card:reviewed', 'decision:outcome'].forEach(ev => SFBus.on(ev, schedule));
    }
  }

  return { buildSignals, publish };
})();
