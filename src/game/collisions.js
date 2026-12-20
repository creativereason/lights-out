// Car and prop collisions with spin-out (T-303).
// Contract: docs/ARCHITECTURE.md, game/collisions.js.

import { CONFIG } from '../config.js';
import { findSegment } from '../engine/road.js';

/** Signed z distance from a to b, wrapped into [-lap/2, lap/2). */
function wrapDz(dz, lap) {
  if (!Number.isFinite(lap) || lap <= 0) return dz;
  const m = ((dz % lap) + lap) % lap;
  return m >= lap / 2 ? m - lap : m;
}

function lapOf(segments) {
  return segments.length > 1 ? (segments[1].z - segments[0].z) * segments.length : Infinity;
}

/** True when the two car boxes overlap, wrapping z at the lap end. */
export function carsOverlap(a, b, lapLength, config = CONFIG.collisions) {
  const cfg = { ...CONFIG.collisions, ...config };
  const dz = wrapDz(b.z - a.z, lapLength);
  return Math.abs(dz) < cfg.carLength && Math.abs(b.x - a.x) < cfg.carWidth;
}

/** Spin the car out using the existing hold mechanic. */
export function startSpin(car, config = CONFIG.collisions) {
  const cfg = { ...CONFIG.collisions, ...config };
  car.spin = cfg.spinHold;
  car.speed *= cfg.spinSpeedFactor;
  car.hold = Math.max(car.hold ?? 0, cfg.spinHold);
}

function trySpin(car, cfg) {
  if ((car.spin ?? 0) > 0) return false;
  startSpin(car, cfg);
  return true;
}

/** True when a pit wall (segment.pit.wallX, T-601) stands between the two cars. */
function acrossPitWall(a, b, segments) {
  const pit = findSegment(segments, a.z)?.pit;
  if (!pit || pit.wallX == null) return false;
  const s = pit.side === 'left' ? -1 : 1;
  return (a.x * s > pit.wallX) !== (b.x * s > pit.wallX);
}

/** Resolve car-car and car-prop hits for this step. Returns one event per hit. */
export function resolveCollisions(cars, segments, dt, config = CONFIG.collisions) {
  const cfg = { ...CONFIG.collisions, ...config };
  const events = [];
  const lap = lapOf(segments);
  const segLen = segments.length > 1 ? segments[1].z - segments[0].z : 0;

  for (const car of cars) {
    if (car.spin > 0) car.spin = Math.max(0, car.spin - dt);
    if (car.spin < 1e-9) car.spin = 0;
    if (car.propCooldown > 0) {
      car.propCooldown = Math.max(0, car.propCooldown - dt);
      if (car.propCooldown < 1e-9) car.propCooldown = 0;
    }
  }

  // Car against car.
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      if (!carsOverlap(a, b, lap, cfg)) continue;
      // T-601: no contact through the pit wall, and none in the lane (cars there ghost, so a car held at its box
      // never blocks the lane).
      if (a.inPit || b.inPit || acrossPitWall(a, b, segments)) continue;
      const dz = wrapDz(b.z - a.z, lap);
      const [rear, front] = dz >= 0 ? [a, b] : [b, a];
      const gap = Math.abs(dz);
      const closing = rear.speed - front.speed;

      rear.z += gap - cfg.carLength; // rear ends carLength behind the front car
      rear.speed = Math.min(rear.speed, front.speed * cfg.rearSpeedFactor);
      const dir = rear.x <= front.x ? -1 : 1;
      rear.x += dir * cfg.bumpPush;
      front.x -= dir * cfg.bumpPush;

      const spun = closing > cfg.spinClosingSpeed ? trySpin(rear, cfg) : false;
      events.push({ type: 'car', car: rear, other: front, spun });
    }
  }

  // Car against props.
  for (const car of cars) {
    const segs = new Set([findSegment(segments, car.z)]);
    if (segLen > 0) segs.add(findSegment(segments, car.z + segLen));
    for (const seg of segs) {
      for (const sprite of seg?.sprites ?? []) {
        if (!(sprite.hitWidth > 0)) continue;
        if (Math.abs(car.x - sprite.offset) >= sprite.hitWidth / 2 + cfg.carWidth / 2) continue;
        if (car.lastProp === sprite && car.propCooldown > 0) continue;
        const fast = car.speed > cfg.propSpinSpeed;
        car.speed *= cfg.propSlowFactor;
        car.lastProp = sprite;
        car.propCooldown = cfg.propHitCooldown;
        const spun = fast ? trySpin(car, cfg) : false;
        events.push({ type: 'prop', car, sprite, spun });
      }
    }
  }
  return events;
}
