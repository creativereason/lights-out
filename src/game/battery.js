import { CONFIG } from '../config.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Pure battery model. Imports nothing from car.js; modifiers() returns plain Mods objects.
export function createBattery(config = CONFIG.battery) {
  let charge = config.startCharge;
  let boosting = false;
  let overtake = false;

  function update(dt, { brake = 0, throttle = 0, speed = 0, boost = false, gapAhead = null } = {}) {
    if (brake > 0) {
      charge += config.harvestPerSecond * brake * Math.min(1, speed / config.harvestRefSpeed) * dt;
    }
    charge = clamp01(charge);
    boosting = !!boost && throttle > 0 && charge > config.minToBoost;
    overtake = boosting && gapAhead != null && gapAhead <= config.overtakeGapS;
    if (boosting) charge = clamp01(charge - config.drainPerSecond * dt);
  }

  function state() {
    return {
      charge,
      boosting,
      overtake,
      empty: charge <= config.minToBoost,
      low: charge <= config.lowWarn,
    };
  }

  function modifiers() {
    if (!boosting) return { accelScale: 1, maxSpeedScale: 1, centrifugalScale: 1, steerScale: 1 };
    if (overtake) {
      return { accelScale: config.overtakeAccelScale, maxSpeedScale: config.overtakeMaxSpeedScale, centrifugalScale: 1, steerScale: 1 };
    }
    return { accelScale: config.boostAccelScale, maxSpeedScale: config.boostMaxSpeedScale, centrifugalScale: 1, steerScale: 1 };
  }

  function reset() {
    charge = config.startCharge;
    boosting = false;
    overtake = false;
  }

  return { update, state, modifiers, reset };
}
