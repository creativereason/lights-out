// Opponent driving (T-302).
// Contract: docs/ARCHITECTURE.md, game/ai.js.

import { CONFIG } from '../config.js';
import { createPlayerCar } from './car.js';
import { findSegment } from '../engine/road.js';

const KMH_TO_MS = 1 / 3.6;
const MAX_TARGET_X = 0.85;

function segLength(segments) {
  return segments.length > 1 ? segments[1].z - segments[0].z : 1;
}

function wrapDistance(dz, lap) {
  const m = dz % lap;
  return m < 0 ? m + lap : m;
}

function smooth(t) {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/**
 * Per-segment speed caps and racing line for a track.
 * corner[i]: m/s from apex_kmh, else Infinity. line[i]: target x in half-widths.
 */
export function buildPaceMap(track, segments, config = CONFIG.ai) {
  const cfg = { ...CONFIG.ai, ...config };
  const lap = track.length_m;
  const segLen = segmentSpan(segments, lap);
  const sections = track.sections;

  const corner = new Array(segments.length);
  const line = new Array(segments.length).fill(0);

  const byId = new Map(sections.map((s) => [s.id, s]));
  for (let i = 0; i < segments.length; i++) {
    const s = byId.get(segments[i].sectionId);
    corner[i] = s && s.apex_kmh ? s.apex_kmh * KMH_TO_MS : Infinity;
  }

  const bends = sections.filter((s) => s.curve && Math.abs(s.curve) > 0 && s.type === 'corner');
  for (let i = 0; i < segments.length; i++) {
    const mid = segments[i].z + segLen / 2;
    let best = 0;
    for (const s of bends) {
      const start = s.start_m;
      const end = s.start_m + s.length_m;
      // Distance outside the corner span, wrapped both ways.
      let d = 0;
      if (mid < start) d = Math.min(start - mid, mid + lap - end);
      else if (mid > end) d = Math.min(mid - end, start + lap - mid);
      const w = d === 0 ? 1 : smooth(1 - d / cfg.lineBlendM);
      const value = Math.sign(s.curve) * cfg.lineInset * w;
      if (Math.abs(value) > Math.abs(best)) best = value;
    }
    line[i] = best;
  }
  return { corner, line };
}

function segmentSpan(segments, lap) {
  return segments.length ? lap / segments.length : 1;
}

export function gridSlotToSkill(index, config = CONFIG.ai) {
  const skills = (config.skills ?? CONFIG.ai.skills);
  const i = Math.min(skills.length - 1, Math.max(0, Math.floor(index)));
  return skills[i];
}

/** Opponent car: a player car driven by synthetic input. */
export function createAiCar(team, gridSlot, config = CONFIG.ai) {
  const cfg = { ...CONFIG.ai, ...config };
  const carCfg = CONFIG.car;
  const car = createPlayerCar();
  const baseUpdate = car.update;
  let offset = 0; // overtaking shift from the racing line, half-widths
  let side = 0;

  car.id = team.id;
  car.team = team;
  car.name = team.drivers?.[0] ?? team.name;
  car.slot = gridSlot;
  car.skill = gridSlotToSkill(gridSlot, cfg);
  car.isAi = true;
  car.targetX = 0;

  car.update = function update(dt, segments, ctx = {}) {
    const pace = ctx.pace;
    const segLen = segLength(segments);
    const lap = segLen * segments.length;
    const seg = findSegment(segments, car.z);
    const idx = seg.index;

    // Target x: racing line plus overtaking offset.
    const lineX = pace ? pace.line[idx] : 0;
    let wanted = 0;
    const crit = CONFIG.collisions.carWidth * 2;
    let blocker = null;
    for (const other of ctx.cars ?? []) {
      if (other === car) continue;
      const dz = wrapDistance(other.z - car.z, lap);
      if (dz > 0 && dz < cfg.overtakeGapM && Math.abs(other.x - car.x) < crit) {
        if (!blocker || dz < wrapDistance(blocker.z - car.z, lap)) blocker = other;
      }
    }
    if (blocker) {
      if (side === 0) {
        const roomLeft = blocker.x + MAX_TARGET_X;
        const roomRight = MAX_TARGET_X - blocker.x;
        side = roomRight >= roomLeft ? 1 : -1;
      }
      wanted = side * cfg.overtakeShift;
    } else {
      side = 0;
    }
    const maxStep = cfg.shiftRate * dt;
    offset += Math.min(maxStep, Math.max(-maxStep, wanted - offset));
    const targetX = Math.min(MAX_TARGET_X, Math.max(-MAX_TARGET_X, lineX + offset));
    car.targetX = targetX;

    // Steering: proportional to error, plus feed-forward against centrifugal drift.
    const speedRatio = car.speed / carCfg.maxSpeed;
    const feedForward = (seg.curve * carCfg.centrifugal * speedRatio) / carCfg.steerRate;
    const steer = Math.min(1, Math.max(-1, cfg.steerGain * (targetX - car.x) + feedForward));

    // Speed target: skill cap, then braking plan for every cap within lookAheadM.
    let target = carCfg.maxSpeed * car.skill;
    if (pace) {
      const count = segments.length;
      const reach = Math.ceil(cfg.lookAheadM / segLen);
      for (let n = 0; n <= reach; n++) {
        const cap = pace.corner[(idx + n) % count];
        if (!Number.isFinite(cap)) continue;
        const scaled = cap * car.skill;
        const distance = Math.max(0, n * segLen - (car.z - seg.z));
        target = Math.min(target, Math.sqrt(scaled * scaled + 2 * cfg.brakeDecel * distance));
      }
    }

    let throttle = 0;
    let brake = 0;
    if (car.speed > target + cfg.throttleBand) brake = 1;
    else if (car.speed < target) throttle = car.skill;

    baseUpdate(dt, { steer, throttle, brake }, seg);
  };

  return car;
}
