// Tyre wear and grip (T-601). Pure logic: no DOM, no clock.
// Contract: docs/ARCHITECTURE.md, game/tyres.js.
//
// wear runs 0 (new) to 1 (dead). grip is a multiplier: 1 when new, falling slowly to gripAtCliff at cliffWear,
// then faster to minGrip at wear 1 (gripAt).
//
// Wear per step (wearStep):
//   load  = (1 + lateralGain * lateral + brakeGain * brake) * surfaceScale(surface)
//   dWear = rate * (speed * dt * load + spinM * spin * dt)
//   spin  = throttle * max(0, 1 - speed / spinSpeed)       wheelspin, strongest from a standstill
// lateral is the share of the steer limit the corner uses (0 on a straight, about 1 at the slide limit).
// rate comes from the race length (wearRate): with no stop, a reference lap (load refLoad) reaches cliffWear at
// cliffShare of the race distance. Below minLaps, or with laps 0 (qualifying), the rate is 0: wear is off.

import { CONFIG } from '../config.js';

function settings(config) {
  return config ? { ...CONFIG.tyres, ...config } : CONFIG.tyres;
}

/** Wear per meter of reference driving for a race of `laps` laps of `lapLength` meters. 0 turns wear off. */
export function wearRate(laps, lapLength, config) {
  const cfg = settings(config);
  if (!(laps >= cfg.minLaps) || !(lapLength > 0)) return 0;
  return cfg.cliffWear / (cfg.cliffShare * laps * lapLength * cfg.refLoad);
}

/** Grip multiplier at a wear value. */
export function gripAt(wear, config) {
  const cfg = settings(config);
  const w = Math.min(1, Math.max(0, wear));
  if (w <= cfg.cliffWear) return 1 - (1 - cfg.gripAtCliff) * (cfg.cliffWear > 0 ? w / cfg.cliffWear : 1);
  const t = (w - cfg.cliffWear) / (1 - cfg.cliffWear);
  // Fastest fall just past the cliff, easing into minGrip.
  return cfg.gripAtCliff - (cfg.gripAtCliff - cfg.minGrip) * (1 - (1 - t) * (1 - t));
}

/** Wear load factor for a surface. */
export function surfaceScale(surface, config) {
  const cfg = settings(config);
  if (surface === 'kerb') return cfg.kerbScale;
  if (surface === 'grass' || surface === 'gravel' || surface === 'asphalt') return cfg.offScale;
  return 1;
}

/** Wear added by one step, before the rate: meters of reference driving. */
export function wearStep(dt, { speed = 0, lateral = 0, brake = 0, throttle = 0, surface = 'track' } = {}, config) {
  const cfg = settings(config);
  const load = (1 + cfg.lateralGain * Math.abs(lateral) + cfg.brakeGain * brake) * surfaceScale(surface, cfg);
  const spin = throttle * Math.max(0, 1 - speed / cfg.spinSpeed);
  return Math.max(0, speed) * dt * load + cfg.spinM * spin * dt;
}

/**
 * Tyres for one car. config: CONFIG.tyres overrides plus { laps, lapLength } of the race (rate from wearRate),
 * or { rate } directly. Without laps or rate, wear is off (qualifying).
 */
export function createTyres(config = {}) {
  const cfg = settings(config);
  const rate = config.rate ?? wearRate(config.laps ?? 0, config.lapLength ?? 0, cfg);
  let wear = Math.min(1, Math.max(0, config.wear ?? 0));
  let grip = gripAt(wear, cfg);

  return {
    rate,
    update(dt, input) {
      if (rate <= 0 || wear >= 1) return;
      wear = Math.min(1, wear + rate * wearStep(dt, input, cfg));
      grip = gripAt(wear, cfg);
    },
    state() {
      return { wear, grip, cliff: wear >= cfg.cliffWear * cfg.warnShare };
    },
    fit() {
      wear = 0;
      grip = 1;
    },
    // Debug and tests: set the wear directly.
    setWear(w) {
      wear = Math.min(1, Math.max(0, w));
      grip = gripAt(wear, cfg);
    },
  };
}
