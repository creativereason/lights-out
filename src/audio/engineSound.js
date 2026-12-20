// Engine, wind and crowd sound bed (T-602). Web Audio synth only. Contract: docs/tasks/T-602.md.

import { CONFIG } from '../config.js';
import { defaultAudioContextFactory } from './audioContext.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Engine pitch in Hz from speed. Sawtooth up through each gear, dropping at every shift.
 * Always within [idleHz, topHz].
 */
export function engineHz(speed, maxSpeed, config = CONFIG.audio.engine) {
  const { gears, idleHz, topHz, gearLowFrac, gearScaleMin } = config;
  const r = maxSpeed > 0 ? clamp01(speed / maxSpeed) : 0;
  const pos = r * gears;
  const gear = Math.min(gears - 1, Math.floor(pos));
  const within = pos - gear;
  const lo = gear === 0 ? 0 : gearLowFrac;
  const frac = lo + (1 - lo) * within;
  const scale = gears > 1 ? gearScaleMin + (1 - gearScaleMin) * (gear / (gears - 1)) : 1;
  return idleHz + (topHz - idleHz) * frac * scale;
}

/** 0 below `start`, 1 at 1, smooth between. Used for the top-speed whine and thinning. */
export function smoothTop(r, start) {
  if (!(r > start)) return 0;
  const t = clamp01((r - start) / (1 - start));
  return t * t * (3 - 2 * t);
}

/**
 * Crowd level 0..1 from the distance in metres to the nearest grandstand (T-321 curve).
 * Silent at `farM` (about 400 m), `midLevel` at `midM`, then a steep rise to full at `nearM` (about 60 m).
 */
export function crowdLevel(distanceM, config = CONFIG.audio.crowd) {
  if (!Number.isFinite(distanceM)) return 0;
  const { nearM, midM, farM, midLevel } = config;
  const d = Math.abs(distanceM);
  if (d <= nearM) return 1;
  if (d >= farM) return 0;
  if (d >= midM) {
    const t = (d - midM) / (farM - midM);
    return midLevel * Math.pow(1 - t, config.farPower ?? 2);
  }
  const u = (midM - d) / (midM - nearM); // 0 at midM, 1 at nearM
  return midLevel + (1 - midLevel) * Math.pow(u, config.nearPower ?? 1.5);
}

/**
 * Per-segment distance in metres to the nearest sprite called `name`, around the lap.
 * Computed once. Infinity for every segment when the track has none.
 */
export function nearestSpriteDistances(segments, segmentLength, name = 'trackside/grandstand') {
  const n = segments.length;
  const out = new Array(n).fill(Infinity);
  const hits = [];
  for (let i = 0; i < n; i++) if ((segments[i].sprites ?? []).some((s) => s.name === name)) hits.push(i);
  if (hits.length === 0) return out;
  for (let i = 0; i < n; i++) {
    let best = n;
    for (const h of hits) {
      const d = Math.abs(i - h);
      best = Math.min(best, d, n - d);
    }
    out[i] = best * segmentLength;
  }
  return out;
}

/**
 * Like nearestSpriteDistances, plus which side the nearest stand is on (-1 left, 1 right, 0 none), from the sprite's side.
 * Returns `{ distance[], side[] }`, one entry per segment. Computed once.
 */
export function nearestSpriteTable(segments, segmentLength, name = 'trackside/grandstand') {
  const n = segments.length;
  const distance = new Array(n).fill(Infinity);
  const side = new Array(n).fill(0);
  const hits = [];
  for (let i = 0; i < n; i++) {
    const sp = (segments[i].sprites ?? []).find((s) => s.name === name);
    if (sp) hits.push({ i, side: Math.sign(sp.side ?? sp.offset ?? 0) });
  }
  if (hits.length === 0) return { distance, side };
  for (let i = 0; i < n; i++) {
    let best = n;
    let bestSide = 0;
    for (const h of hits) {
      const d = Math.abs(i - h.i);
      const w = Math.min(d, n - d);
      if (w < best) { best = w; bestSide = h.side; }
    }
    distance[i] = best * segmentLength;
    side[i] = bestSide;
  }
  return { distance, side };
}

/**
 * Create the engine, wind and crowd sound.
 * `audioContextFactory` returns an AudioContext-like object, or nothing: then every method is a silent no-op.
 */
export function createEngineSound(config = CONFIG.audio, audioContextFactory = defaultAudioContextFactory()) {
  let ctx = null;
  let created = false;
  let disposed = false;
  let muted = config.muted;
  let graph = null;
  let swell = 1;
  let swellAt = 0;
  // T-320 life: slow random drift, smoothed throttle, gusts.
  let wobble = 0, wobbleTarget = 0, wobbleAt = 0;
  let gust = 0.5, gustTarget = 0.5, gustAt = 0;
  let throttleAvg = 0;
  let lastNow = 0;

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

  function noiseSource(audio) {
    const length = Math.max(1, Math.floor((audio.sampleRate || 44100) * 2));
    const buffer = audio.createBuffer(1, length, audio.sampleRate || 44100);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = audio.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    return src;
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

  function build(audio) {
    const e = config.engine;
    const master = gainNode(audio, 0, audio.destination);

    const engineGain = gainNode(audio, 0, master);
    const engineFilter = filterNode(audio, 'lowpass', e.cutoffMinHz, 1, engineGain);
    const sawGain = gainNode(audio, e.sawGain, engineFilter);
    const squareGain = gainNode(audio, e.squareGain, engineFilter);
    const saw = audio.createOscillator();
    saw.type = 'sawtooth';
    saw.frequency.value = e.idleHz;
    saw.connect(sawGain);
    const square = audio.createOscillator();
    square.type = 'square';
    square.frequency.value = e.idleHz * e.subRatio;
    square.connect(squareGain);

    const windGain = gainNode(audio, 0, master);
    const windFilter = filterNode(audio, 'lowpass', config.wind.cutoffMinHz, config.wind.q, windGain);
    const windSrc = noiseSource(audio);
    windSrc.connect(windFilter);

    const crowdGain = gainNode(audio, 0, master);
    const crowdFilter = filterNode(audio, 'bandpass', config.crowd.bandHz, config.crowd.q, crowdGain);
    const crowdSrc = noiseSource(audio);
    crowdSrc.connect(crowdFilter);

    // High whine harmonic: grows near top speed, rises with boost.
    const whineGain = gainNode(audio, 0, master);
    const whine = audio.createOscillator();
    whine.type = 'sine';
    whine.frequency.value = e.idleHz * config.engineLife.whineRatio;
    whine.connect(whineGain);

    // Stands slapback: engine -> delay (with feedback) -> master. Skipped when the context has no delay node.
    let echoSend = null;
    if (typeof audio.createDelay === 'function') {
      const L = config.engineLife;
      const delay = audio.createDelay(0.5);
      if (delay.delayTime) delay.delayTime.value = L.echoMs / 1000;
      echoSend = gainNode(audio, 0, delay);
      const feedback = gainNode(audio, L.echoFeedback, delay);
      delay.connect(feedback);
      delay.connect(master);
      engineGain.connect(echoSend);
    }

    for (const node of [saw, square, windSrc, crowdSrc, whine]) node.start();
    return { master, engineGain, engineFilter, squareGain, saw, square, windGain, windFilter, crowdGain, crowdFilter, whine, whineGain, echoSend };
  }

  // Ease a parameter to a value: no clicks. Falls back to a direct set on a bare param.
  function ease(param, value, seconds) {
    if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(value, ctx.currentTime, seconds);
    else param.value = value;
  }

  function update(state) {
    if (disposed || !state) return;
    const live = !muted && state.active === true;
    // Nothing to play and nothing started: do not even make the context.
    if (!live && !graph) return;
    const audio = getContext();
    if (!audio) return;
    if (!graph) graph = build(audio);

    const g = graph;
    const fade = config.fadeSeconds;
    const tc = config.paramSeconds;
    if (!live) {
      ease(g.master.gain, 0, fade);
      return;
    }
    ease(g.master.gain, config.volume, fade);

    const e = config.engine;
    const maxSpeed = state.maxSpeed > 0 ? state.maxSpeed : 1;
    const speed = Math.max(0, state.speed || 0);
    const r = clamp01(speed / maxSpeed);
    const throttle = clamp01(state.throttle || 0);
    const duck = state.duck ? config.duck : 1;
    const boost = state.boost ? 1 : 0;

    const L = config.engineLife;
    const now = audio.currentTime || 0;
    const dtAudio = Math.max(0, Math.min(0.25, now - lastNow));
    lastNow = now;
    const approach = (cur, target, seconds) => cur + (target - cur) * Math.min(1, dtAudio / seconds);
    const steer = Math.min(1, Math.abs(state.steer || 0));
    const crest = Math.max(-1, Math.min(1, state.crest || 0));
    const top = smoothTop(r, L.whineStart);

    // Slow pitch wobble, load from throttle and steering, a lift over crests. All as one pitch multiplier.
    if (now >= wobbleAt) {
      wobbleTarget = (Math.random() * 2 - 1) * L.wobblePct;
      wobbleAt = now + L.wobbleSeconds * (0.6 + 0.8 * Math.random());
    }
    wobble = approach(wobble, wobbleTarget, L.wobbleSmooth);
    throttleAvg = approach(throttleAvg, throttle, L.loadSmooth);
    const pitchMul =
      1 + wobble + L.loadThrottlePct * (throttle - throttleAvg) + L.loadSteerPct * steer * r + L.crestPitch * Math.max(0, crest);

    const hz = engineHz(speed, maxSpeed, e) * pitchMul;
    ease(g.saw.frequency, hz, tc);
    ease(g.square.frequency, hz * e.subRatio, tc);
    ease(g.whine.frequency, hz * L.whineRatio * (boost ? L.boostWhineRatio : 1), tc);
    ease(g.whineGain.gain, (L.whineGain + boost * L.boostWhineGain) * top * top * duck, tc);
    ease(g.squareGain.gain, e.squareGain + boost * e.boostEdgeGain, tc);
    const thin = state.open ? 1 - (1 - L.openThinCutoffMul) * top : 1; // wing open at top speed: the note thins
    const cutoff = (e.cutoffMinHz + (e.cutoffMaxHz - e.cutoffMinHz) * throttle) * (boost ? e.boostCutoffMul : 1) * thin;
    ease(g.engineFilter.frequency, cutoff, tc);
    ease(g.engineGain.gain, e.gain * (e.coastGain + (1 - e.coastGain) * throttle) * duck, tc);

    const w = config.wind;
    const r2 = r * r;
    if (now >= gustAt) {
      gustTarget = Math.random();
      gustAt = now + L.gustSeconds * (0.5 + Math.random());
    }
    gust = approach(gust, gustTarget, L.gustSmooth);
    const gustSigned = (gust - 0.5) * 2; // -1..1, strongest at speed
    const crestWind = 1 + L.crestWind * Math.max(0, crest);
    ease(
      g.windGain.gain,
      w.gain * (r2 + (state.open ? w.openGain : 0)) * (1 + L.gustGain * gustSigned * r) * crestWind * duck,
      tc,
    );
    ease(g.windFilter.frequency, (w.cutoffMinHz + (w.cutoffMaxHz - w.cutoffMinHz) * r2) * (1 + L.gustCutoff * gustSigned * r), tc);
    if (g.echoSend) {
      const crowdNow = clamp01(state.crowd || 0);
      const echo = crowdNow > L.echoCrowdMin ? (crowdNow - L.echoCrowdMin) / (1 - L.echoCrowdMin) : 0;
      ease(g.echoSend.gain, L.echoGain * echo, 0.3);
    }

    // Slow random swell, a new target every few seconds.
    const c = config.crowd;
    if (now >= swellAt) {
      swell = c.swellMin + (1 - c.swellMin) * Math.random();
      swellAt = now + c.swellSeconds;
    }
    ease(g.crowdGain.gain, c.gain * clamp01(state.crowd || 0) * swell, c.swellSeconds / 3);
  }

  // Browsers block audio until a user gesture. Call this from the first keydown.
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
