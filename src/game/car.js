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
 * segment's run-off for that side applies (default grass). Beyond the wall limit the surface is still
 * the run-off; callers check the wall separately (`wallLimit`).
 */
export function surfaceAt(x, segment, config = CONFIG.car) {
  const cfg = config === CONFIG.car ? config : { ...CONFIG.car, ...config };
  const ax = Math.abs(x);
  if (ax <= 1) return 'track';
  if (ax <= cfg.kerbEdge) return 'kerb';
  return segment?.runoff?.[x < 0 ? 'left' : 'right'] ?? 'grass';
}

/** segment.pit when the pit lane is on the side of x, else null. */
export function pitOnSide(x, segment) {
  const pit = segment?.pit;
  if (!pit) return null;
  return (pit.side === 'left') === (x < 0) ? pit : null;
}

/**
 * Lateral limit (half-widths) past which a car at x resets at once (T-601). `wallEdge`, except on the pit
 * lane side of a segment with `pit`, where the limit is the lane's outer edge plus `pitWallMargin`
 * (never less than `wallEdge`).
 */
export function wallLimit(x, segment, config = CONFIG.car) {
  const cfg = config === CONFIG.car ? config : { ...CONFIG.car, ...config };
  const pit = pitOnSide(x, segment);
  if (!pit) return cfg.wallEdge;
  return Math.max(cfg.wallEdge, Math.max(pit.outer, pit.outerEnd) + cfg.pitWallMargin);
}

/**
 * Pit wall contact (T-601). Where `segment.pit.wallX` is set, a car may not cross the wall line in either
 * direction: its centre stays half a car width (`collisions.carWidth / 2`) clear of the line, on the side
 * it came from. Returns true on contact (x was clamped). `prevX` is x before this step's lateral move.
 */
export function pitWallClamp(car, prevX, segment, config = CONFIG.car) {
  const pit = segment?.pit;
  if (!pit || pit.wallX == null) return false;
  const s = pit.side === 'left' ? -1 : 1;
  const half = CONFIG.collisions.carWidth / 2;
  const p0 = prevX * s; // toward the lane is positive
  const p1 = car.x * s;
  const w = pit.wallX;
  if (p0 < w) {
    if (p1 <= w - half) return false;
    car.x = (w - half) * s;
  } else {
    if (p1 >= w + half) return false;
    car.x = (w + half) * s;
  }
  return true;
}

/**
 * Corner grip limit (T-319), shared by the player and every AI car: the highest speed (m/s) the car can carry
 * through `segment` without sliding. `segment.gripSpeed * grip * (1 + cornerMargin)`, lowered with the wing open
 * (the limit is a lateral grip, so it scales with 1 / sqrt(centrifugalScale)). Infinity on straights and flat-out
 * corners.
 */
export function cornerLimit(segment, grip = 1, mods = NO_MODS, config = CONFIG.car) {
  const g = segment?.gripSpeed;
  if (!(g > 0) || !Number.isFinite(g)) return Infinity;
  const scale = mods?.centrifugalScale ?? 1;
  return (g * grip * (1 + config.cornerMargin)) / Math.sqrt(scale > 0 ? scale : 1);
}

/** Overspeed ratio past the corner limit: speed / limit - 1, or 0 at or under it. */
export function overLimit(speed, limit) {
  return Number.isFinite(limit) && speed > limit ? speed / limit - 1 : 0;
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
export function updateOffTrack(car, dt, exitZ, config = CONFIG.car, surface, segment) {
  const cfg = { ...CONFIG.car, ...config };
  const surf = surface ?? surfaceAt(car.x, segment, cfg);
  // The wall applies on every surface, asphalt run-off and the pit lane included (T-601).
  const wall = Math.abs(car.x) > wallLimit(car.x, segment, cfg);
  const offRoad = isOffRoad(surf);

  if (offRoad || wall) {
    if (car.leftZ == null) car.leftZ = exitZ;
    if (offRoad) car.offTime += dt;
    if (surf === 'gravel' && car.speed < cfg.gravelStuckSpeed) car.gravelTime = (car.gravelTime ?? 0) + dt;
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
    tyres: null, // createTyres() (T-601); null means grip 1 and no wear
    wallHit: false, // true for the step a pit wall contact happened (T-601), for the impact cue
    wallCooldown: 0,
    slide: 0, // T-319/T-322: while sliding, the current overspeed ratio past the corner limit (speed / limit - 1); 0 when gripping
    slidePeak: 0, // T-322: the current slide's peak over
    sliding: false, // T-322: true from going past the corner limit until the speed is slideHysteresis under it

    update(dt, inputState, segment, mods = NO_MODS) {
      const m = mods === NO_MODS ? NO_MODS : combineMods(mods);
      const throttle = inputState.throttle ?? 0;
      const brake = inputState.brake ?? 0;
      car.steer = inputState.steer ?? 0;

      // Tyre grip (T-601): scales the slide limit, braking and low-speed traction. Never top speed.
      const grip = car.tyres ? car.tyres.state().grip : 1;
      const traction = grip + (1 - grip) * Math.min(1, car.speed / CONFIG.tyres.tractionSpeed);
      const surface = surfaceAt(car.x, segment, cfg);
      const offRoad = isOffRoad(surface);
      const hadHold = car.hold > 0;
      const holding = hadHold && !offRoad;
      const topSpeed = cfg.maxSpeed * m.maxSpeedScale;
      const limit = cornerLimit(segment, grip, m, cfg); // T-319

      if (holding) {
        car.speed = 0;
      } else if (surface === 'grass') {
        if (brake > 0) car.speed -= cfg.brake * 0.5 * brake * grip * dt;
        if (car.speed > cfg.grassMaxSpeed) car.speed -= cfg.grassOverDecel * dt;
        else if (throttle > 0) car.speed = Math.min(cfg.grassMaxSpeed, car.speed + cfg.grassAccel * throttle * dt);
        else car.speed -= cfg.grassDecel * dt;
      } else if (surface === 'gravel') {
        if (brake > 0) car.speed -= cfg.brake * 0.5 * brake * grip * dt;
        car.speed -= cfg.gravelDecel * dt;
        if (throttle > 0 && car.speed < cfg.gravelMaxSpeed) {
          car.speed = Math.min(cfg.gravelMaxSpeed, car.speed + cfg.gravelAccel * throttle * dt);
        }
      } else {
        // Drag scales with speed relative to this car's own top speed, so aero-open keeps its edge.
        const before = car.speed;
        const rel = car.speed / m.maxSpeedScale;
        const drag = cfg.dragCoeff * rel * rel;
        if (throttle > 0) car.speed += (cfg.accel * m.accelScale * throttle * traction - drag * cfg.throttleDragShare) * dt;
        if (brake > 0) {
          const ratio = Math.min(1, car.speed / cfg.maxSpeed);
          const strength = cfg.brakeLowFactor + (1 - cfg.brakeLowFactor) * ratio;
          car.speed -= (cfg.brake * strength * brake * grip + drag) * dt;
        }
        if (throttle === 0 && brake === 0) car.speed -= (cfg.coastDecel + drag) * dt;
        let cap = topSpeed;
        if (surface === 'kerb') {
          car.speed -= cfg.kerbDrag * dt;
          cap *= cfg.kerbMaxSpeedScale;
        } else if (surface === 'asphalt') {
          cap *= cfg.asphaltMaxSpeedScale;
        }
        // Never accelerate past the cap, but do not snap a faster car down to it. The corner limit is such a cap
        // (T-319): tyres at the limit have no grip left to drive the car any faster.
        // While sliding (T-322), the throttle drives no higher than limit * (1 - slideHysteresis), so the slide ends.
        const driveCap = Math.min(cap, car.sliding ? 0 : limit);
        car.speed = Math.min(car.speed, Math.max(before, driveCap));
        if (surface === 'track') car.speed = Math.min(car.speed, topSpeed);
      }
      car.speed = Math.max(0, car.speed);

      let speedRatio = cfg.maxSpeed > 0 ? car.speed / cfg.maxSpeed : 0;
      let steerRatio = speedRatio;
      if (surface === 'gravel') steerRatio *= cfg.gravelSteerScale;
      else if (surface !== 'track' && car.speed > cfg.minSteerSpeed) steerRatio = Math.max(steerRatio, cfg.minSteerSpeedRatio);
      const prevX = car.x;
      const steerAuth = cfg.steerRate * m.steerScale * steerRatio; // half-widths per second at full steer
      car.x += car.steer * steerAuth * dt;

      const curve = segment?.curve ?? 0;
      const push = curve * cfg.centrifugal * m.centrifugalScale * speedRatio * speedRatio;
      car.x -= (push / grip) * dt;

      // Corner limit (T-319, T-322). Past it the car understeers: over = speed / limit - 1. While over > 0 it drifts
      // outward, sized against the steer authority it has at this speed (steerAuth): the steer left after the
      // centrifugal push (spare) is matched at over = slideHoldOver, so full lock into the corner holds the line up to
      // that much over; past it, a further slideGain * steerAuth per unit of over that no steering can cancel.
      // The slide (car.sliding) starts when over > 0. While sliding the tyres scrub scrubDecel m/s^2 and the throttle
      // adds nothing, until the speed is limit * (1 - slideHysteresis - slideRecover * slidePeak): the braking the
      // overspeed skipped is paid back, so carrying speed in never pays, but the slide is over in well under a second.
      // It also ends where the limit ends; grass and gravel have their own low speeds and no slide.
      const over = offRoad || holding ? 0 : overLimit(car.speed, limit);
      if (offRoad || holding || !Number.isFinite(limit)) car.sliding = false;
      else if (over > 0) car.sliding = true;
      if (!car.sliding) car.slidePeak = 0;
      else if (over > car.slidePeak) car.slidePeak = over;
      const recover = limit * (1 - cfg.slideHysteresis - cfg.slideRecover * car.slidePeak);
      if (car.sliding && car.speed <= recover + 1e-9) car.sliding = false;
      car.slide = car.sliding ? over : 0;
      if (over > 0) {
        const spare = Math.max(0, steerAuth - Math.abs(push) / grip);
        const drift = (spare * over) / cfg.slideHoldOver + steerAuth * cfg.slideGain * Math.max(0, over - cfg.slideHoldOver);
        car.x -= Math.sign(curve) * drift * dt;
      }
      if (car.sliding) {
        car.speed = Math.max(recover, car.speed - cfg.scrubDecel * dt);
        if (car.speed <= recover + 1e-9) car.sliding = false;
      }

      // Pit wall (T-601): a glancing contact clamps x and scrubs speed once per pitWallCooldown.
      car.wallHit = false;
      if (car.wallCooldown > 0) car.wallCooldown = Math.max(0, car.wallCooldown - dt);
      if (pitWallClamp(car, prevX, segment, cfg) && car.wallCooldown <= 1e-9) {
        car.speed *= cfg.pitWallSpeedKeep;
        car.wallCooldown = cfg.pitWallCooldown;
        car.wallHit = true;
      }

      const exitZ = car.z;
      car.z += car.speed * dt;

      car.surface = surfaceAt(car.x, segment, cfg);
      // Wear: lateral is the share of the steer limit the corner uses, as on new tyres, plus slideWear per unit of
      // slide (T-319).
      const lateral = Math.abs(push) / (cfg.steerRate * m.steerScale) + cfg.slideWear * car.slide;
      if (car.tyres) car.tyres.update(dt, { speed: car.speed, lateral, brake, throttle, surface: car.surface });
      updateOffTrack(car, dt, exitZ, cfg, car.surface, segment);

      // Hold counts down off the road too, so a spin that ends on the grass cannot hold forever.
      if (hadHold) {
        car.hold = Math.max(0, car.hold - dt);
        if (car.hold < 1e-9) car.hold = 0;
      }
    },
  };

  return car;
}
