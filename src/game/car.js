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
 * Surface under a car at lateral position x (road half-widths from the centre line).
 * Returns 'track' | 'kerb' | 'grass' | 'gravel' | 'asphalt'. Past the asphalt and kerb, the
 * segment's run-off for that side applies (default grass). Beyond `wallEdge` the surface is still
 * the run-off; callers check the wall separately.
 */
export function surfaceAt(x, segment, config = CONFIG.car) {
  const cfg = config === CONFIG.car ? config : { ...CONFIG.car, ...config };
  const ax = Math.abs(x);
  if (ax <= 1) return 'track';
  if (ax <= cfg.kerbEdge) return 'kerb';
  return segment?.runoff?.[x < 0 ? 'left' : 'right'] ?? 'grass';
}

function isOffRoad(surface) {
  return surface === 'grass' || surface === 'gravel';
}

/**
 * Shared off-track rule for the player and AI cars.
 * Call after x has been integrated for this step.
 * `exitZ` is the car's z at the start of the step, stored if this step left the road.
 * `surface` is the surface at the car's new position; without it, only |x| decides (grass past the kerb).
 * Grass runs `offTime` (reset at `offLimit`); gravel also runs `gravelTime` while the car is
 * slower than `gravelStuckSpeed` (reset at `gravelLimit`); past `wallEdge` resets at once.
 * Rejoining the kerb or track clears the timers with no hold. A reset places the car `resetBack`
 * meters behind the exit and applies `offRoadHold`.
 * Returns true when the car was placed back on the track.
 */
export function updateOffTrack(car, dt, exitZ, config = CONFIG.car, surface) {
  const cfg = { ...CONFIG.car, ...config };
  const surf = surface ?? surfaceAt(car.x, null, cfg);

  if (isOffRoad(surf)) {
    if (car.leftZ == null) car.leftZ = exitZ;
    car.offTime += dt;
    if (surf === 'gravel' && car.speed < cfg.gravelStuckSpeed) car.gravelTime = (car.gravelTime ?? 0) + dt;
    const wall = Math.abs(car.x) > cfg.wallEdge;
    // 240 steps of 1/60 can land a hair under 4. Treat that as the limit.
    if (wall || car.offTime + 1e-9 >= cfg.offLimit || (car.gravelTime ?? 0) + 1e-9 >= cfg.gravelLimit) {
      car.z = car.leftZ - cfg.resetBack;
      car.x = 0;
      car.speed = 0;
      car.hold = cfg.offRoadHold;
      car.offTime = 0;
      car.gravelTime = 0;
      car.leftZ = null;
      car.surface = 'track';
      return true;
    }
    return false;
  }

  car.offTime = 0;
  car.gravelTime = 0;
  car.leftZ = null;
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
    gravelTime: 0,
    surface: 'track',

    update(dt, inputState, segment, mods = NO_MODS) {
      const m = mods === NO_MODS ? NO_MODS : combineMods(mods);
      const throttle = inputState.throttle ?? 0;
      const brake = inputState.brake ?? 0;
      car.steer = inputState.steer ?? 0;

      const surface = surfaceAt(car.x, segment, cfg);
      const offRoad = isOffRoad(surface);
      const hadHold = car.hold > 0;
      const holding = hadHold && !offRoad;
      const topSpeed = cfg.maxSpeed * m.maxSpeedScale;

      if (holding) {
        car.speed = 0;
      } else if (surface === 'grass') {
        if (brake > 0) car.speed -= cfg.brake * 0.5 * brake * dt;
        if (car.speed > cfg.grassMaxSpeed) car.speed -= cfg.grassOverDecel * dt;
        else if (throttle > 0) car.speed = Math.min(cfg.grassMaxSpeed, car.speed + cfg.grassAccel * throttle * dt);
        else car.speed -= cfg.grassDecel * dt;
      } else if (surface === 'gravel') {
        if (brake > 0) car.speed -= cfg.brake * 0.5 * brake * dt;
        car.speed -= cfg.gravelDecel * dt;
        if (throttle > 0 && car.speed < cfg.gravelMaxSpeed) {
          car.speed = Math.min(cfg.gravelMaxSpeed, car.speed + cfg.gravelAccel * throttle * dt);
        }
      } else {
        // Drag scales with speed relative to this car's own top speed, so aero-open keeps its edge.
        const before = car.speed;
        const rel = car.speed / m.maxSpeedScale;
        const drag = cfg.dragCoeff * rel * rel;
        if (throttle > 0) car.speed += (cfg.accel * m.accelScale * throttle - drag * cfg.throttleDragShare) * dt;
        if (brake > 0) {
          const ratio = Math.min(1, car.speed / cfg.maxSpeed);
          const strength = cfg.brakeLowFactor + (1 - cfg.brakeLowFactor) * ratio;
          car.speed -= (cfg.brake * strength * brake + drag) * dt;
        }
        if (throttle === 0 && brake === 0) car.speed -= (cfg.coastDecel + drag) * dt;
        let cap = topSpeed;
        if (surface === 'kerb') {
          car.speed -= cfg.kerbDrag * dt;
          cap *= cfg.kerbMaxSpeedScale;
        } else if (surface === 'asphalt') {
          cap *= cfg.asphaltMaxSpeedScale;
        }
        // Never accelerate past the cap, but do not snap a faster car down to it.
        car.speed = Math.min(car.speed, Math.max(before, cap));
        if (surface === 'track') car.speed = Math.min(car.speed, topSpeed);
      }
      car.speed = Math.max(0, car.speed);

      let speedRatio = cfg.maxSpeed > 0 ? car.speed / cfg.maxSpeed : 0;
      let steerRatio = speedRatio;
      if (surface === 'gravel') steerRatio *= cfg.gravelSteerScale;
      else if (surface !== 'track' && car.speed > cfg.minSteerSpeed) steerRatio = Math.max(steerRatio, cfg.minSteerSpeedRatio);
      car.x += car.steer * cfg.steerRate * m.steerScale * steerRatio * dt;

      const curve = segment?.curve ?? 0;
      car.x -= curve * cfg.centrifugal * m.centrifugalScale * speedRatio * speedRatio * dt;

      const exitZ = car.z;
      car.z += car.speed * dt;

      car.surface = surfaceAt(car.x, segment, cfg);
      updateOffTrack(car, dt, exitZ, cfg, car.surface);

      // Hold counts down off the road too, so a spin that ends on the grass cannot hold forever.
      if (hadHold) {
        car.hold = Math.max(0, car.hold - dt);
        if (car.hold < 1e-9) car.hold = 0;
      }
    },
  };

  return car;
}
