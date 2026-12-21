// Tyre squeal, kerb scrub and the brake cue beep (T-322). Web Audio synth only; nodes are made once, then only
// parameters change per frame. Contract: docs/ARCHITECTURE.md, "audio/squealSound.js".

import { CONFIG } from '../config.js';
import { defaultAudioContextFactory } from './audioContext.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const SILENCE = 0.0001;

/**
 * Squeal recipe for a slide. `slide` is car.slide (overspeed ratio past the corner limit, 0 when gripping).
 * Returns { level 0..1, hz (tone), toneGain, hissGain, scrubGain }. Silent under startOver or below minSpeed,
 * and on grass or gravel (no tyre squeal off the tarmac). The kerb adds the scrub.
 */
export function squealFor(slide, speed, surface, config = CONFIG.audio.squeal) {
  const offTarmac = surface === 'grass' || surface === 'gravel';
  const level = offTarmac || !(speed >= config.minSpeed) ? 0 : clamp01(((slide || 0) - config.startOver) / (config.fullOver - config.startOver));
  // Ease in: a faint chirp just over the limit, a full howl well past it.
  const shaped = level * (0.35 + 0.65 * level);
  return {
    level,
    hz: config.baseHz * (1 + config.pitchRise * level),
    toneGain: shaped,
    hissGain: shaped * config.hissGain,
    scrubGain: surface === 'kerb' && level > 0 ? config.scrubGain * Math.max(0.4, level) : 0,
  };
}

/**
 * Create the squeal layer. `update({ active, slide, speed, surface })` once per frame; `beep()` plays the brake cue
 * tone (rate-limited by CONFIG.brakeCue.beep.minGapS). Both are silent while muted.
 */
export function createSquealSound(config = CONFIG.audio, audioContextFactory = defaultAudioContextFactory(), beepConfig = CONFIG.brakeCue.beep) {
  let ctx = null;
  let created = false;
  let disposed = false;
  let muted = config.muted;
  let graph = null;
  let wobbleAt = 0;
  let wobbleVal = 1;
  let lastBeep = -Infinity;

  function getContext() {
    if (disposed) return null;
    if (!created) {
      created = true;
      try {
        ctx = audioContextFactory ? audioContextFactory() || null : null;
      } catch {
        ctx = null;
      }
    }
    return ctx;
  }

  function gainNode(audio, value, to) {
    const g = audio.createGain();
    g.gain.value = value;
    g.connect(to);
    return g;
  }

  function filterNode(audio, type, hz, q, to) {
    const f = audio.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    if (f.Q) f.Q.value = q;
    f.connect(to);
    return f;
  }

  function noiseSource(audio) {
    const rate = audio.sampleRate || 44100;
    const length = Math.max(1, Math.floor(rate * 2));
    const buffer = audio.createBuffer(1, length, rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = audio.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    return src;
  }

  function build(audio) {
    const S = config.squeal;
    const master = gainNode(audio, 0, audio.destination);
    const toneGain = gainNode(audio, 0, master);
    const toneFilter = filterNode(audio, 'bandpass', S.baseHz, S.q, toneGain);
    const toneA = audio.createOscillator();
    toneA.type = 'sawtooth';
    toneA.frequency.value = S.baseHz;
    toneA.connect(toneFilter);
    const toneB = audio.createOscillator();
    toneB.type = 'sawtooth';
    toneB.frequency.value = S.baseHz * S.detune;
    toneB.connect(toneFilter);
    const hissGain = gainNode(audio, 0, master);
    const hissFilter = filterNode(audio, 'bandpass', S.hissHz, S.hissQ, hissGain);
    const hiss = noiseSource(audio);
    hiss.connect(hissFilter);
    const scrubGain = gainNode(audio, 0, master);
    const scrubFilter = filterNode(audio, 'lowpass', S.scrubHz, 0.7, scrubGain);
    const scrub = noiseSource(audio);
    scrub.connect(scrubFilter);
    for (const node of [toneA, toneB, hiss, scrub]) node.start();
    return { master, toneGain, toneFilter, toneA, toneB, hissGain, scrubGain };
  }

  function ease(param, value, seconds) {
    if (!param) return;
    if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(value, ctx.currentTime, seconds);
    else param.value = value;
  }

  function update(state) {
    if (disposed || !state) return;
    const live = !muted && state.active === true;
    if (!live && !graph) return;
    const audio = getContext();
    if (!audio) return;
    if (!graph) graph = build(audio);
    const g = graph;
    const S = config.squeal;
    if (!live) {
      ease(g.master.gain, 0, config.fadeSeconds);
      return;
    }
    ease(g.master.gain, config.volume * S.gain, config.fadeSeconds);
    const rec = squealFor(state.slide, state.speed, state.surface, S);
    const now = audio.currentTime || 0;
    if (now >= wobbleAt) {
      wobbleVal = 1 + S.wobble * (Math.random() * 2 - 1);
      wobbleAt = now + S.wobbleSeconds;
    }
    const tc = rec.level > 0 ? S.attackSeconds : S.releaseSeconds;
    const hz = rec.hz * wobbleVal;
    ease(g.toneA.frequency, hz, S.attackSeconds);
    ease(g.toneB.frequency, hz * S.detune, S.attackSeconds);
    ease(g.toneFilter.frequency, hz * 1.5, S.attackSeconds);
    ease(g.toneGain.gain, rec.toneGain, tc);
    ease(g.hissGain.gain, rec.hissGain, tc);
    ease(g.scrubGain.gain, rec.scrubGain, tc);
  }

  // Brake cue: one short quiet sine blip. Returns true when it played.
  function beep() {
    if (disposed || muted) return false;
    const audio = getContext();
    if (!audio) return false;
    const t = audio.currentTime || 0;
    if (t - lastBeep < beepConfig.minGapS) return false;
    lastBeep = t;
    const osc = audio.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = beepConfig.hz;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(SILENCE, t);
    gain.gain.exponentialRampToValueAtTime(config.volume * beepConfig.gain, t + config.attackSeconds);
    gain.gain.exponentialRampToValueAtTime(SILENCE, t + beepConfig.seconds);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(t);
    osc.stop(t + beepConfig.seconds);
    return true;
  }

  function unlock() {
    const audio = getContext();
    if (!audio || audio.state !== 'suspended' || typeof audio.resume !== 'function') return;
    try {
      const result = audio.resume();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // The next gesture tries again.
    }
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (muted && graph && ctx) ease(graph.master.gain, 0, config.fadeSeconds);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    graph = null;
    ctx = null; // the shared context belongs to audioContext.js
  }

  return { update, beep, unlock, setMuted, dispose };
}
