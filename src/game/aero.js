// Active aero model (T-401). Pure: no DOM, no randomness.
// Contract: docs/ARCHITECTURE.md, game/aero.js.

import { CONFIG } from '../config.js';
import { NO_MODS } from './car.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function createAero(config = CONFIG.aero) {
  let amount = 0;
  let open = false;
  let inZone = false;
  let armed = false;

  function update(dt, { want = false, inZone: zone = false, brake = 0 } = {}) {
    inZone = !!zone;
    open = !!want && inZone && brake < config.autoCloseBrake;
    armed = !!want && !inZone;
    const step = dt / config.switchSeconds;
    amount = clamp01(amount + (open ? step : -step));
  }

  function state() {
    return { open, amount, inZone, armed };
  }

  function modifiers() {
    const open = {
      accelScale: config.openAccelScale,
      maxSpeedScale: config.openMaxSpeedScale,
      centrifugalScale: config.openCentrifugalScale,
      steerScale: config.openSteerScale,
    };
    const out = {};
    for (const k of Object.keys(NO_MODS)) out[k] = NO_MODS[k] + (open[k] - NO_MODS[k]) * amount;
    return out;
  }

  function reset() {
    amount = 0;
    open = false;
    inZone = false;
    armed = false;
  }

  return { update, state, modifiers, reset };
}
