// ==================== UNITY SPARK GM LINK ====================
// Shares matrix weights and study habits with the basketball game, and reads back how the
// person really makes decisions there. Game data is kept in its own storage key, never in S:
// it adjusts two input neurons and the sandbox simulations. It is never a training label.
window.SFGameLink = (() => {
  const KEY = 'sf_game_link_v1';
  const GAME_SCHEMA = 'bm-signals/2';
  const SF_SCHEMA = 'study-forge-signals/2';
  const FATIGUE_KEYS = ['b0_10', 'b10_25', 'b25_45', 'b45p'];
  const CHANNELS = ['if_cond', 'if_not', 'before_if', 'after_if', 'visual_cloze', 'connection'];
  const MIN_SAMPLES = 20;
  const MAX_BLEND = 0.12;
  const SYNC_MS = 5 * 60 * 1000;

  let state = null;
  let timer = 0;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const num = (v, lo, hi, dflt) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : dflt);

  function load() {
    if (state) return state;
    state = { enabled: true, profile: null };
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw && typeof raw === 'object') {
        state.enabled = raw.enabled !== false;
        state.profile = raw.profile ? cleanProfile(raw.profile) : null;
      }
    } catch (_) {}
    return state;
  }

  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {}
  }

  function cleanProfile(raw) {
    const pace = raw.pace && typeof raw.pace === 'object' ? raw.pace : {};
    const fatigue = {};
    FATIGUE_KEYS.forEach(k => {
      const cell = raw.fatigue && raw.fatigue[k] && typeof raw.fatigue[k] === 'object' ? raw.fatigue[k] : {};
      const n = Math.round(num(cell.n, 0, 1e6, 0));
      fatigue[k] = { ok: Math.round(num(cell.ok, 0, n, 0)), n };
    });
    const med = num(pace.med, 0.2, 180, 0);
    return {
      exportedAt: typeof raw.exportedAt === 'string' && Number.isFinite(Date.parse(raw.exportedAt)) ? raw.exportedAt : '',
      samples: Math.round(num(raw.samples, 0, 1e6, 0)),
      success: num(raw.success, 0, 1, null),
      pace: { n: Math.round(num(pace.n, 0, 1e6, 0)), p25: num(pace.p25, 0.2, med || 0.2, med), med, p75: num(pace.p75, med || 0.2, 180, med) },
      fatigue
    };
  }

  function importGame(raw) {
    if (!raw || typeof raw !== 'object' || raw.schema !== GAME_SCHEMA || !raw.play || typeof raw.play !== 'object') return false;
    load().profile = cleanProfile(Object.assign({}, raw.play, { exportedAt: raw.exportedAt }));
    persist();
    return true;
  }

  function rate(cell) {
    return cell.n >= 5 ? cell.ok / cell.n : null;
  }

  // How well decisions hold up late in a session next to early on. 1 means no drop. Null without enough play.
  function stamina(profile) {
    const early = rate(profile.fatigue.b0_10);
    const late = rate({ ok: profile.fatigue.b25_45.ok + profile.fatigue.b45p.ok, n: profile.fatigue.b25_45.n + profile.fatigue.b45p.n });
    return early && late !== null ? clamp(late / early, 0, 1.2) : null;
  }

  function activeProfile() {
    const st = load();
    return st.enabled && st.profile && st.profile.samples >= MIN_SAMPLES ? st.profile : null;
  }

  function weightOf(profile) {
    return MAX_BLEND * (profile.samples / (profile.samples + 100));
  }

  // Nudges the two input neurons that measure the same thing in play as in study.
  function blendSections(bySection) {
    const p = activeProfile();
    if (!p) return bySection;
    const w = weightOf(p);
    const late = stamina(p);
    if (late !== null) bySection.mind[0] = clamp(bySection.mind[0] * (1 - w) + clamp(late, 0, 1) * w, 0, 1);
    if (p.pace.n >= 8 && p.pace.med > 0) {
      const steady = clamp(1 - (p.pace.p75 - p.pace.p25) / p.pace.med / 2, 0, 1);
      bySection.test[6] = clamp(bySection.test[6] * (1 - w) + steady * w, 0, 1);
    }
    return bySection;
  }

  // Human-shaped timing for simulated answers: the person's own spread around the given typical time.
  // Null when there is no play data, so callers keep their built-in numbers.
  function simulatedSec(rng, typicalSec) {
    const p = activeProfile();
    if (!p || p.pace.n < 8 || !(p.pace.med > 0)) return null;
    const lo = clamp(p.pace.p25 / p.pace.med, 0.2, 1);
    const hi = clamp(p.pace.p75 / p.pace.med, 1, 5);
    const u = rng();
    const ratio = u < 0.5 ? Math.pow(lo, (0.5 - u) * 4) : Math.pow(hi, (u - 0.5) * 4);
    return clamp(typicalSec * ratio, 0.6, 120);
  }

  // Multiplier for the simulated miss rate, from how much the person's play drops as a session goes on.
  function simulatedMissScale(progress) {
    const p = activeProfile();
    const late = p ? stamina(p) : null;
    return late === null ? 1 : clamp(1 + (1 - late) * 2 * clamp(progress, 0, 1), 0.6, 2.5);
  }

  function isLocked() {
    return typeof S === 'undefined' || !S || (S.sec && (S.sec.lockdown || S.sec.fullFreeze)) || (typeof locked !== 'undefined' && locked);
  }

  // Whether anything may be shared right now.
  function ready() {
    return load().enabled && !isLocked();
  }

  // Weights, rates and counts only. No cards, notes, courses, journal text or names.
  function buildExport() {
    const b = SFBehavior.ensureState();
    const gm = (S.brain && S.brain.cardGenMatrix) || {};
    const net = (S.brain && S.brain.neuralNet) || {};
    const persona = net.persona || {};
    let mult = {};
    try { mult = SFNeuralNet.getGenMatrixModulation().angleMultipliers; } catch (_) {}
    const angleWeights = {};
    CHANNELS.forEach(ch => {
      angleWeights[ch] = clamp((Number(gm.angleWeights && gm.angleWeights[ch]) || 1) * (Number(mult[ch]) || 1), 0.4, 2);
    });
    const reviews = b.effort.totalReviews || 0;
    const buckets = FATIGUE_KEYS.map(k => b.fatigueBuckets[k]);
    const seen = buckets.reduce((s, x) => s + x.n, 0);
    const fatigue = {};
    FATIGUE_KEYS.forEach(k => { fatigue[k] = { ok: b.fatigueBuckets[k].ok, n: b.fatigueBuckets[k].n }; });
    return {
      schema: SF_SCHEMA,
      source: 'study-forge',
      exportedAt: new Date().toISOString(),
      generation: { angleWeights },
      human: {
        samples: reviews,
        recall: seen ? buckets.reduce((s, x) => s + x.ok, 0) / seen : 0.5,
        fragile: reviews ? clamp(b.effort.fragileCount / reviews, 0, 1) : 0,
        revised: reviews ? clamp(b.effort.revisedCount / reviews, 0, 1) : 0,
        depth: clamp((b.effort.whyDepthEma || 0) / 25, 0, 1),
        challenge: num(persona.challengeAppetite, -1, 1, 0),
        rhythm: num(persona.consistencyRhythm, 0, 1, 0.5),
        fatigue
      }
    };
  }

  async function sync() {
    if (!ready() || typeof fetch !== 'function') return false;
    if (typeof location === 'undefined' || !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return false;
    try {
      const res = await fetch('/sf-game', { headers: { 'X-SF-Game': '1' }, cache: 'no-store' });
      if (!res.ok) return false;
      const data = await res.json();
      if (data && data.game) importGame(data.game);
      const put = await fetch('/sf-game', { method: 'POST', headers: { 'X-SF-Game': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(buildExport()) });
      return put.ok;
    } catch (_) {
      return false;
    }
  }

  function start() {
    if (timer) return;
    setTimeout(sync, 9000);
    timer = setInterval(() => { if (!document.hidden) sync(); }, SYNC_MS);
  }

  function setEnabled(on) {
    load().enabled = !!on;
    persist();
    if (on) sync();
  }

  function status() {
    const st = load();
    return { enabled: st.enabled, samples: st.profile ? st.profile.samples : 0, exportedAt: st.profile ? st.profile.exportedAt : '', active: !!activeProfile(), needed: MIN_SAMPLES };
  }

  return { ready, importGame, buildExport, blendSections, simulatedSec, simulatedMissScale, sync, start, setEnabled, status };
})();
