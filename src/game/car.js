// Player car physics (T-107, T-111).
// Contract: docs/ARCHITECTURE.md, game/car.js.

import { CONFIG } from '../config.js';

export const NO_MODS = { accelScale: 1, maxSpeedScale: 1, centrifugalScale: 1, steerScale: 1 };

const MOD_KEYS = Object.keys(NO_MODS);

/** Multiplies each field of the given Mods. Undefined entries and missing fields count as 1. */
export function combineMods(...mods) {
  const out = { ...NO_MODS };
  for (const m of mods) {
    if (!m) continue;
    for (const k of MOD_KEYS) if (m[k] != null) out[k] *= m[k];
  }
  return out;
}

/**
 * Sprite frame for a steer value.
 * Straight uses rear-closed, or rear-open when the wing is open. Beyond ±threshold uses
 * rear-turn-right, mirrored for left.
 */
export function spriteForSteer(steer, aeroOpen = false, config = CONFIG.car) {
  const threshold = config.steerSpriteThreshold;
  if (steer > threshold) return { name: 'car/rear-turn-right', flip: false };
  if (steer < -threshold) return { name: 'car/rear-turn-right', flip: true };
  return { name: aeroOpen ? 'car/rear-open' : 'car/rear-closed', flip: false };
}

/**
 * True only when z moved forward across the lap line.
 * A reset that moves z backward, including across the start, is not a lap.
 */
export function countsAsLap(prevZ, nextZ, lapLength) {
  return nextZ > prevZ && prevZ < lapLength && nextZ >= lapLength;
}

/**
 * Shared off-track rule for the player and later AI cars.
 * Call after x has been integrated for this step.
 * `exitZ` is the car's z at the start of the step, stored if this step left the road.
 * Returns true when the car was placed back on the track.
 */
export function updateOffTrack(car, dt, exitZ, config = CONFIG.car) {
  const cfg = { ...CONFIG.car, ...config };
  const offRoad = Math.abs(car.x) > 1;

  if (offRoad) {
    if (car.leftZ == null) car.leftZ = exitZ;
    car.offTime += dt;
    // 240 steps of 1/60 can land a hair under 4. Treat that as the limit.
    if (car.offTime + 1e-9 >= cfg.offLimit) {
      car.z = car.leftZ - cfg.resetBack;
      car.x = 0;
      car.speed = 0;
      car.hold = cfg.offRoadHold;
      car.offTime = 0;
      car.leftZ = null;
      return true;
    }
    return false;
  }

  if (car.leftZ != null) {
    car.speed = 0;
    car.hold = cfg.offRoadHold;
    car.offTime = 0;
    car.leftZ = null;
  }
  return false;
}

export function createPlayerCar(config = CONFIG.car) {
  const cfg = { ...CONFIG.car, ...config };

  const car = {
    z: 0,
    x: 0,
    speed: 0,
    steer: 0,
    hold: 0,
    offTime: 0,
    leftZ: null,

    update(dt, inputState, segment, mods = NO_MODS) {
      const m = mods === NO_MODS ? NO_MODS : combineMods(mods);
      const throttle = inputState.throttle ?? 0;
      const brake = inputState.brake ?? 0;
      car.steer = inputState.steer ?? 0;

      const offRoad = Math.abs(car.x) > 1;
      const hadHold = car.hold > 0;
      const holding = hadHold && !offRoad;

      if (holding) {
        car.speed = 0;
      } else if (offRoad) {
        if (brake > 0) car.speed -= cfg.brake * brake * dt;
        car.speed -= cfg.offRoadDecel * dt;
      } else {
        // Drag scales with speed relative to this car's own top speed, so aero-open keeps its edge.
        const rel = car.speed / m.maxSpeedScale;
        const drag = cfg.dragCoeff * rel * rel;
        if (throttle > 0) car.speed += (cfg.accel * m.accelScale * throttle - drag * cfg.throttleDragShare) * dt;
        if (brake > 0) {
          const ratio = Math.min(1, car.speed / cfg.maxSpeed);
          const strength = cfg.brakeLowFactor + (1 - cfg.brakeLowFactor) * ratio;
          car.speed -= (cfg.brake * strength * brake + drag) * dt;
        }
        if (throttle === 0 && brake === 0) car.speed -= (cfg.coastDecel + drag) * dt;
        car.speed = Math.min(car.speed, cfg.maxSpeed * m.maxSpeedScale);
      }
      car.speed = Math.max(0, car.speed);

      const speedRatio = cfg.maxSpeed > 0 ? car.speed / cfg.maxSpeed : 0;
      car.x += car.steer * cfg.steerRate * m.steerScale * speedRatio * dt;

      const curve = segment?.curve ?? 0;
      car.x -= curve * cfg.centrifugal * m.centrifugalScale * speedRatio * speedRatio * dt;

      const exitZ = car.z;
      car.z += car.speed * dt;

      updateOffTrack(car, dt, exitZ, cfg);

      // Hold counts down off the road too, so a spin that ends on the grass cannot hold forever.
      if (hadHold) {
        car.hold = Math.max(0, car.hold - dt);
        if (car.hold < 1e-9) car.hold = 0;
      }
    },
  };

  return car;
}
