// Crowd life, event cheers and the end-of-race roar (T-321). Web Audio synth only. Brief: docs/tasks/T-321.md.
//
// One persistent graph: formant noise (swells), two saw oscillators (air horns), a noise tick path (claps).
// Envelopes run in JS once per frame, so no node is created per burst or per frame.

import { CONFIG } from '../config.js';
import { defaultAudioContextFactory } from './audioContext.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v) => clamp(v, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const between = (range) => lerp(range[0], range[1], Math.random());

/** Swell envelope 0..1 at progress p (0..1): rises over `attackFrac`, then falls to 0. */
export function swellEnvelope(p, attackFrac = CONFIG.audio.crowdLife.attackFrac) {
  if (!(p > 0) || p >= 1) return 0;
  const a = clamp(attackFrac, 0.01, 0.99);
  const x = p < a ? p / a : (1 - p) / (1 - a);
  return x * x * (3 - 2 * x);
}

/** Air horn envelope 0..1 at progress p: quick attack, hold, short release. */
export function hornEnvelope(p) {
  if (!(p > 0) || p >= 1) return 0;
  if (p < 0.08) return p / 0.08;
  if (p > 0.8) return (1 - p) / 0.2;
  return 1;
}

/** The event-cheer recipe for a kind ('go', 'overtake', 'finish'), or null. */
export function eventFor(kind, config = CONFIG.audio.crowdLife) {
  return config.events[kind] ?? null;
}

/**
 * Create the crowd life layer.
 * `update` state: { active, paused, crowd, side }: crowd 0..1 from crowdLevel, side -1 left, 1 right, 0 none.
 * `cheer(kind | { strength, seconds, pan })` asks for an event cheer, played on the next update.
 * `setCelebration('roar' | 'applause' | 'polite' | null)` holds a sustained crowd for the finish and results.
 * Same shape as the other sound modules: unlock(), setMuted(), dispose(), silent no-ops without a context.
 */
export function createCrowdSound(config = CONFIG.audio, audioContextFactory = defaultAudioContextFactory()) {
  const L = config.crowdLife;
  let ctx = null;
  let created = false;
  let disposed = false;
  let muted = config.muted;
  let graph = null;

  let celebration = null; // key into L.celebrations, or null
  let pending = null; // event cheer waiting for the next update
  let swell = null; // { t0, dur, peak, pan }
  let swellGapAt = 0;
  let lastEventAt = -100;
  let horn = null; // { t0, dur }
  let hornAt = 0;
  let clapUntil = 0;
  let clapRestUntil = 0;
  let clapRate = 2.5;
  let clapAt = 0;
  let bedWobble = 1;
  let bedWobbleAt = 0;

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
    const master = gainNode(audio, 0, audio.destination);
    let panner = null;
    let bus = master;
    if (typeof audio.createStereoPanner === 'function') {
      panner = audio.createStereoPanner();
      panner.connect(master);
      bus = panner;
    }

    // Swells and the sustained roar: noise through two parallel formant band-passes.
    const cheerGain = gainNode(audio, 0, bus);
    const f1 = filterNode(audio, 'bandpass', L.formant1Hz[0], L.formantQ, cheerGain);
    const f2 = filterNode(audio, 'bandpass', L.formant2Hz[0], L.formantQ, cheerGain);
    const cheerNoise = noiseSource(audio);
    cheerNoise.connect(f1);
    cheerNoise.connect(f2);

    // Air horn: two detuned saws, low-passed.
    const hornGain = gainNode(audio, 0, bus);
    const hornFilter = filterNode(audio, 'lowpass', L.hornCutoffHz, 0.7, hornGain);
    const hornA = audio.createOscillator();
    hornA.type = 'sawtooth';
    hornA.frequency.value = L.hornHz;
    hornA.connect(hornFilter);
    const hornB = audio.createOscillator();
    hornB.type = 'sawtooth';
    hornB.frequency.value = L.hornHz * L.hornDetune;
    hornB.connect(hornFilter);

    // Claps: noise through a band-pass whose gain is pulsed per tick.
    const clapGain = gainNode(audio, 0, bus);
    const clapFilter = filterNode(audio, 'bandpass', L.clapBandHz[0], 1.2, clapGain);
    const clapNoise = noiseSource(audio);
    clapNoise.connect(clapFilter);

    for (const node of [cheerNoise, hornA, hornB, clapNoise]) node.start();
    return { master, panner, cheerGain, f1, f2, hornGain, hornA, hornB, clapGain, clapFilter };
  }

  function ease(param, value, seconds) {
    if (!param) return;
    if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(value, ctx.currentTime, seconds);
    else param.value = value;
  }

  function pulse(param, peak, decay) {
    if (!param) return;
    if (typeof param.setValueAtTime === 'function') param.setValueAtTime(peak, ctx.currentTime);
    else param.value = peak;
    ease(param, 0, decay);
  }

  function update(state) {
    if (disposed || !state) return;
    const bd = celebration ? L.celebrations[celebration] : null;
    const live = !muted && !state.paused && (state.active === true || bd != null || swell != null || pending != null);
    if (!live) pending = null; // a cheer that cannot play now is dropped
    if (!live && !graph) return;
    const audio = getContext();
    if (!audio) return;
    if (!graph) graph = build(audio);

    const g = graph;
    if (!live) {
      ease(g.master.gain, 0, L.fadeSeconds);
      return;
    }
    ease(g.master.gain, config.volume * L.gain, L.fadeSeconds);

    const now = audio.currentTime || 0;
    const tc = L.paramSeconds;
    const near = state.crowd >= L.levelMin ? clamp01(state.crowd) : 0;
    const level = state.active === true ? near : 0;
    const busy = Math.max(level, bd ? bd.life : 0);

    // Event cheer: a bigger one replaces a running swell; a min gap stops spam.
    if (pending) {
      if (now - lastEventAt >= L.eventMinGapS) {
        const peak = L.cheerGain * clamp01(pending.strength);
        if (!swell || peak >= swell.peak * Math.max(0, 1 - (now - swell.t0) / swell.dur)) {
          swell = { t0: now, dur: pending.seconds, peak, pan: pending.pan };
          swellGapAt = now + pending.seconds + L.cheerMinGapS;
          lastEventAt = now;
        }
      }
      pending = null;
    }

    // Random swells, more often and bigger as the crowd gets closer.
    if (!swell && busy > 0 && now >= swellGapAt) {
      const dur = between([L.cheerMinS, L.cheerMaxS]);
      swell = { t0: now, dur, peak: L.cheerGain * (0.35 + 0.65 * busy) * (0.6 + 0.4 * Math.random()), pan: null };
      swellGapAt = now + dur + lerp(L.cheerMaxGapS, L.cheerMinGapS, busy) * (0.6 + 0.8 * Math.random());
    }
    let swellLevel = 0;
    let glide = 0.5;
    if (swell) {
      const p = (now - swell.t0) / swell.dur;
      if (p >= 1) swell = null;
      else {
        swellLevel = swell.peak * swellEnvelope(p, L.attackFrac);
        glide = p;
      }
    }

    // Sustained roar under a celebration, with a slow drift.
    if (now >= bedWobbleAt) {
      bedWobble = 0.85 + 0.3 * Math.random();
      bedWobbleAt = now + 0.7;
    }
    const bed = bd ? bd.roar * L.cheerGain * bedWobble : 0;
    ease(g.cheerGain.gain, bed + swellLevel, tc);
    ease(g.f1.frequency, lerp(L.formant1Hz[0], L.formant1Hz[1], glide), tc);
    ease(g.f2.frequency, lerp(L.formant2Hz[0], L.formant2Hz[1], glide), tc);

    // Pan: an event cheer sets its own, otherwise the side of the nearest stand.
    if (g.panner) {
      const target = swell && swell.pan != null ? swell.pan : clamp((state.side || 0) * L.pan * level, -1, 1);
      ease(g.panner.pan, target, 0.15);
    }

    // Air horns.
    const hornDrive = Math.max(level >= 0.5 ? level : 0, bd?.horns ? 1 : 0);
    if (!horn && hornDrive > 0 && now >= hornAt) {
      const dur = between([L.hornMinS, L.hornMaxS]);
      horn = { t0: now, dur };
      const hz = L.hornHz * [1, 1.122, 0.891][Math.floor(Math.random() * 3)];
      ease(g.hornA.frequency, hz, 0.01);
      ease(g.hornB.frequency, hz * L.hornDetune, 0.01);
      hornAt = now + dur + (60 / (L.hornPerMinute * hornDrive)) * (0.5 + Math.random());
    }
    let hornLevel = 0;
    if (horn) {
      const p = (now - horn.t0) / horn.dur;
      if (p >= 1) horn = null;
      else hornLevel = L.hornGain * hornEnvelope(p) * (bd?.horns ? 1 : level);
    }
    ease(g.hornGain.gain, hornLevel, 0.02);

    // Claps: continuous under applause, bursts of a few seconds near a stand.
    let rate = 0;
    let clapScale = 0;
    if (bd) {
      rate = bd.clapHz;
      clapScale = 1;
    } else if (level >= 0.4) {
      if (clapUntil > 0 && now >= clapUntil) {
        clapUntil = 0;
        clapRestUntil = now + between(L.clapRestS) / level;
      } else if (clapUntil === 0 && now >= clapRestUntil) {
        clapUntil = now + between(L.clapBurstS);
        clapRate = between(L.clapHz);
      }
      if (clapUntil > 0) {
        rate = clapRate;
        clapScale = level;
      }
    } else {
      clapUntil = 0;
    }
    if (rate > 0 && now >= clapAt) {
      ease(g.clapFilter.frequency, between(L.clapBandHz), 0.005);
      pulse(g.clapGain.gain, L.clapGain * clapScale * (0.5 + 0.5 * Math.random()), L.clapDecay);
      clapAt = now + (1 / rate) * (0.7 + 0.6 * Math.random());
    }
  }

  /** Ask for an event cheer ('go', 'overtake', 'finish', or a recipe object). Played on the next update. */
  function cheer(kind, pan = null) {
    if (disposed || muted) return;
    const recipe = typeof kind === 'string' ? eventFor(kind, L) : kind;
    if (!recipe) return;
    const next = { strength: recipe.strength ?? 1, seconds: recipe.seconds ?? 1, pan: recipe.pan ?? pan ?? 0 };
    if (!pending || next.strength >= pending.strength) pending = next;
  }

  /** Hold a sustained crowd ('roar', 'applause', 'polite'), or release it with null. */
  function setCelebration(key) {
    celebration = key && L.celebrations[key] ? key : null;
  }

  function unlock() {
    const audio = getContext();
    if (!audio || audio.state !== 'suspended' || typeof audio.resume !== 'function') return;
    try {
      const result = audio.resume();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // Ignore: the next gesture tries again.
    }
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (muted) pending = null;
    if (muted && graph && ctx) ease(graph.master.gain, 0, L.fadeSeconds);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    const audio = ctx;
    ctx = null;
    graph = null;
    if (audio && typeof audio.close === 'function') {
      try {
        const result = audio.close();
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch {
        // Already closed.
      }
    }
  }

  return { update, cheer, setCelebration, unlock, setMuted, dispose };
}
