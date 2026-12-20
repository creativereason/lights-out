// Road texture, crest thumps and the passing-car voice (T-320). Web Audio synth only. Contract: docs/tasks/T-320.md.

import { CONFIG } from '../config.js';
import { defaultAudioContextFactory } from './audioContext.js';
import { engineHz } from './engineSound.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v) => clamp(v, 0, 1);

/**
 * Rumble recipe for a surface at a speed. Unknown surfaces count as `track`.
 * Returns noise `gain` and `cutoffHz`, a `buzzGain`/`buzzHz` square for kerbs, `jitter` 0..1, `crunch` flag.
 * Silent below `speedMin`.
 */
export function rumbleFor(surface, speed, config = CONFIG.audio.road, maxSpeed = CONFIG.car.maxSpeed) {
  const s = config.surfaces[surface] ?? config.surfaces.track;
  const v = Math.max(0, speed || 0);
  if (v < config.speedMin) return { gain: 0, cutoffHz: s.cutoffHz, buzzGain: 0, buzzHz: 0, jitter: 0, jitterSeconds: 0.1, crunch: false };
  const r = clamp01(v / (maxSpeed > 0 ? maxSpeed : 1));
  const level = 0.25 + 0.75 * r; // never fully dead once rolling
  return {
    gain: s.gain * level,
    cutoffHz: s.cutoffHz * (0.7 + 0.3 * r),
    buzzGain: (s.buzz ?? 0) * level,
    buzzHz: s.buzz ? Math.min(config.buzzMaxHz, v / config.stripeM) : 0,
    jitter: s.jitter ?? 0,
    jitterSeconds: s.jitterSeconds ?? 0.1,
    crunch: Boolean(s.crunch),
  };
}

/** Tar seams per second at a speed: one every `seamEveryM`, capped at `seamMaxHz`. */
export function seamRate(speed, config = CONFIG.audio.road) {
  return Math.min(config.seamMaxHz, Math.max(0, speed || 0) / config.seamEveryM);
}

/** Pitch ratio for a closing speed (m/s, positive = approaching): c / (c - closing), clamped. */
export function dopplerRatio(closing, config = CONFIG.audio.doppler) {
  const c = config.soundSpeed;
  const ratio = c / (c - clamp(closing || 0, -c * 0.5, c * 0.5));
  return clamp(ratio, config.ratioMin, config.ratioMax);
}

/**
 * Crest value -1..1 from the slope change over one segment. Positive = going over a crest (lift),
 * negative = into a compression (landing). Vertical accel is -(slope change)/segLen * speed^2.
 */
export function crestFor(slopeHere, slopeAhead, segmentLength, speed, config = CONFIG.audio.road) {
  if (!(segmentLength > 0)) return 0;
  const accel = (-(slopeAhead - slopeHere) / segmentLength) * speed * speed;
  return clamp(accel / config.crestLiftRef, -1, 1);
}

/** Slope (rise per metre) of a road segment. */
export function slopeOf(segment, segmentLength) {
  return segmentLength > 0 ? (segment.y2 - segment.y1) / segmentLength : 0;
}

/**
 * Nearest other car within `rangeM` along the lap, ahead or behind. Returns
 * `{ id, dz, dx, speed }` (dz > 0 = ahead of the player) or null.
 */
export function nearestCar(player, cars, lapLength, rangeM = CONFIG.audio.doppler.rangeM) {
  let best = null;
  for (const c of cars) {
    if (!c || c === player) continue;
    let dz = (c.z - player.z) % lapLength;
    if (dz > lapLength / 2) dz -= lapLength;
    else if (dz < -lapLength / 2) dz += lapLength;
    if (Math.abs(dz) > rangeM) continue;
    if (!best || Math.abs(dz) < Math.abs(best.dz)) best = { id: c.id, dz, dx: c.x - player.x, speed: c.speed || 0 };
  }
  return best;
}

/**
 * Create the road layer and the passing-car voice. Same shape as createEngineSound.
 * `update` state: { active, speed, maxSpeed, surface, crest, other, duck } where `other` is nearestCar()'s result or null.
 */
export function createRoadSound(config = CONFIG.audio, audioContextFactory = defaultAudioContextFactory()) {
  let ctx = null;
  let created = false;
  let disposed = false;
  let muted = config.muted;
  let graph = null;
  let jitterAt = 0;
  let jitterVal = 1;
  let seamAt = 0;
  let thumpAt = -10;
  let voiceId = null;
  let voiceFadeUntil = 0;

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
    const R = config.road;
    const D = config.doppler;
    const master = gainNode(audio, 0, audio.destination);

    const rumbleGain = gainNode(audio, 0, master);
    const rumbleFilter = filterNode(audio, 'lowpass', R.surfaces.track.cutoffHz, 0.7, rumbleGain);
    const noise = noiseSource(audio);
    noise.connect(rumbleFilter);

    // Kerb buzz: a square at the stripe rate, softened.
    const buzzGain = gainNode(audio, 0, master);
    const buzzFilter = filterNode(audio, 'lowpass', R.buzzCutoffHz, 0.7, buzzGain);
    const buzz = audio.createOscillator();
    buzz.type = 'square';
    buzz.frequency.value = 20;
    buzz.connect(buzzFilter);

    // Seam and landing thumps: short enveloped low noise, one gain each.
    const seamGain = gainNode(audio, 0, master);
    const seamFilter = filterNode(audio, 'lowpass', R.seamCutoffHz, 0.7, seamGain);
    const seamNoise = noiseSource(audio);
    seamNoise.connect(seamFilter);
    const thumpGain = gainNode(audio, 0, master);
    const thumpFilter = filterNode(audio, 'lowpass', R.thumpCutoffHz, 0.7, thumpGain);
    const thumpNoise = noiseSource(audio);
    thumpNoise.connect(thumpFilter);

    // Passing-car voice: one saw, low-passed, panned when the context can.
    const voiceGain = audio.createGain();
    voiceGain.gain.value = 0;
    let panner = null;
    if (typeof audio.createStereoPanner === 'function') {
      panner = audio.createStereoPanner();
      panner.connect(master);
    }
    voiceGain.connect(panner ?? master);
    const voiceFilter = filterNode(audio, 'lowpass', D.cutoffHz, 0.8, voiceGain);
    const voice = audio.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.value = CONFIG.audio.engine.idleHz;
    voice.connect(voiceFilter);

    for (const node of [noise, buzz, seamNoise, thumpNoise, voice]) node.start();
    return {
      master, rumbleGain, rumbleFilter, buzz, buzzGain, seamGain, thumpGain, voice, voiceGain, voiceFilter, panner,
    };
  }

  function ease(param, value, seconds) {
    if (!param) return;
    if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(value, ctx.currentTime, seconds);
    else param.value = value;
  }

  // A thump: jump to `peak`, then decay. Falls back to a plain ease when the param can't schedule a jump.
  function pulse(param, peak, decay) {
    if (!param) return;
    if (typeof param.setValueAtTime === 'function') param.setValueAtTime(peak, ctx.currentTime);
    else param.value = peak;
    ease(param, 0, decay);
  }

  function update(state) {
    if (disposed || !state) return;
    const live = !muted && state.active === true;
    if (!live && !graph) return;
    const audio = getContext();
    if (!audio) return;
    if (!graph) graph = build(audio);

    const g = graph;
    const R = config.road;
    const D = config.doppler;
    if (!live) {
      ease(g.master.gain, 0, config.fadeSeconds);
      return;
    }
    const duck = state.duck ? config.duck : 1;
    ease(g.master.gain, config.volume * R.gain * duck, R.fadeSeconds);

    const now = audio.currentTime || 0;
    const tc = R.paramSeconds;
    const speed = Math.max(0, state.speed || 0);
    const rec = rumbleFor(state.surface, speed, R, state.maxSpeed);

    // Random bumps/crunch: a new multiplier at `jitterSeconds`, or every update for crunch.
    if (rec.crunch || now >= jitterAt) {
      jitterVal = 1 - rec.jitter * Math.random();
      jitterAt = now + rec.jitterSeconds;
    }
    ease(g.rumbleGain.gain, rec.gain * jitterVal, rec.crunch ? 0.012 : tc);
    ease(g.rumbleFilter.frequency, rec.cutoffHz, tc);
    ease(g.buzz.frequency, Math.max(1, rec.buzzHz), tc);
    ease(g.buzzGain.gain, rec.buzzGain, tc);

    // Seams on the smooth track.
    if (state.surface === 'track' && speed >= R.speedMin && now >= seamAt) {
      pulse(g.seamGain.gain, R.seamGain * (0.6 + 0.4 * Math.random()), R.seamDecay);
      seamAt = now + 1 / Math.max(0.5, seamRate(speed, R));
    }

    // Landing on a compression.
    const crest = clamp(state.crest || 0, -1, 1);
    if (crest <= R.thumpAt && speed >= R.speedMin && now - thumpAt >= R.thumpGapSeconds) {
      pulse(g.thumpGain.gain, R.thumpGain * clamp01(-crest), R.thumpDecay);
      thumpAt = now;
    }

    // Passing-car voice, one, reassigned to the nearest car with a short fade between cars.
    const other = state.other;
    let voiceTarget = 0;
    if (other && Math.abs(other.dz) <= D.rangeM) {
      if (other.id !== voiceId) {
        voiceId = other.id;
        voiceFadeUntil = now + D.fadeSeconds;
      }
      const closing = other.dz >= 0 ? speed - other.speed : other.speed - speed; // positive = approaching
      const hz = engineHz(other.speed, state.maxSpeed > 0 ? state.maxSpeed : 1, config.engine) * dopplerRatio(closing, D);
      ease(g.voice.frequency, hz, D.paramSeconds);
      const near = 1 - Math.abs(other.dz) / D.rangeM;
      voiceTarget = now < voiceFadeUntil ? 0 : D.gain * near * near;
      if (g.panner) ease(g.panner.pan, clamp(other.dx * D.pan, -1, 1), D.paramSeconds);
    } else {
      voiceId = null;
    }
    ease(g.voiceGain.gain, voiceTarget, D.fadeSeconds / 2);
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
    if (muted && graph && ctx) ease(graph.master.gain, 0, config.fadeSeconds);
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

  return { update, unlock, setMuted, dispose };
}
