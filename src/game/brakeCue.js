// Approach brake cue (T-322): warns the player before a corner that braking is due, or that the car is too fast.
// Pure. Reads the same corner data the AI plans from (segment.gripSpeed, through cornerLimit) and the AI's brake
// curve (brakeFromSpeed). Contract: docs/ARCHITECTURE.md, "game/brakeCue.js".

import { CONFIG } from '../config.js';
import { findSegment } from '../engine/road.js';
import { cornerLimit, overLimit } from './car.js';
import { brakeFromSpeed } from './ai.js';

const NONE = Object.freeze({ state: 'none', sectionId: null, dir: 0, targetKmh: 0, distance: Infinity });

/**
 * Braking distance (m) from `speed` down to `target` with the car's full brake curve at `grip`. 0 when already at
 * or under it. Inverse of brakeFromSpeed: brakeFromSpeed(target, brakingDistance(v, target), grip) is about v.
 */
export function brakingDistance(speed, target, grip = 1, carCfg = CONFIG.car) {
  if (!(speed > target)) return 0;
  let lo = 0;
  let hi = 50;
  while (brakeFromSpeed(target, hi, grip, carCfg) < speed && hi < 1e5) hi *= 2;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (brakeFromSpeed(target, mid, grip, carCfg) < speed) lo = mid;
    else hi = mid;
  }
  return hi;
}

/**
 * Cue for a car at `z` going `speed` (m/s) on tyres at `grip`.
 * Returns { state, sectionId, dir, targetKmh, distance }:
 * - state 'none': no limited corner within lookAheadM;
 * - 'info': a corner ahead (or the one the car is in), no need to brake yet;
 * - 'brake': at or past the brake point, distance <= brakeScale * braking distance + reactionS * speed, for some
 *   segment of the corner;
 * - 'late': even full braking from here ends more than lateOver past that segment's limit;
 * - 'over': in the corner and past its limit now (by more than overMin).
 * With config.warnOnly (Easy, T-323) 'info' and 'brake' are reported as 'none'.
 * sectionId is the corner's section id, dir its direction (-1 left, 1 right), targetKmh its lowest limit, and
 * distance the meters to its first limited segment (0 inside it).
 */
export function brakeCue({ z, speed }, segments, grip = 1, config = CONFIG.brakeCue, carCfg = CONFIG.car) {
  const n = segments.length;
  if (n < 2) return NONE;
  const segLen = segments[1].z - segments[0].z;
  const seg = findSegment(segments, z);
  const into = z - seg.z;
  const g = Math.round(grip / config.gripStep) * config.gripStep || config.gripStep;
  const reach = Math.ceil(config.lookAheadM / segLen);

  let sectionId = null;
  let first = Infinity;
  let minLimit = Infinity;
  let dir = 0;
  let brake = false;
  let late = false;
  let over = false;
  for (let k = 0; k <= reach; k++) {
    const s = segments[(seg.index + k) % n];
    const limit = cornerLimit(s, grip, undefined, carCfg);
    if (!Number.isFinite(limit)) {
      if (sectionId != null) break; // past the end of the corner
      continue;
    }
    if (sectionId == null) {
      sectionId = s.sectionId;
      first = Math.max(0, k * segLen - into);
      dir = Math.sign(s.curve);
    } else if (s.sectionId !== sectionId) break;
    minLimit = Math.min(minLimit, limit);
    if (k === 0) {
      if (overLimit(speed, limit) > config.overMin) over = true;
      continue;
    }
    const distance = Math.max(0, k * segLen - into);
    if (speed > brakeFromSpeed(limit * (1 + config.lateOver), distance, g, carCfg)) late = true;
    const lead = Math.max(0, (distance - config.reactionS * speed) / config.brakeScale);
    if (speed > brakeFromSpeed(limit, lead, g, carCfg)) brake = true;
  }
  if (sectionId == null) return NONE;
  const state = over ? 'over' : late ? 'late' : brake ? 'brake' : 'info';
  if (config.warnOnly && !over && !late) return NONE; // Easy (T-323)
  return { state, sectionId, dir, targetKmh: minLimit * 3.6, distance: first };
}
