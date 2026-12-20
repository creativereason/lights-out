// Opponent driving (T-302).
// Contract: docs/ARCHITECTURE.md, game/ai.js.

import { CONFIG } from '../config.js';
import { createPlayerCar, combineMods } from './car.js';
import { createAero } from './aero.js';
import { createBattery } from './battery.js';
import { findSegment } from '../engine/road.js';
import { seededRandom, hashSeed, inLimiterZone, toLimiterLine } from './pit.js';

const KMH_TO_MS = 1 / 3.6;
const MAX_TARGET_X = 0.85;
const GRIP_STEP = 0.005;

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

  // The car's own corner data (T-319): segment.gripSpeed, blended in and out of each corner. Segments built without
  // it fall back to the section's apex_kmh.
  const byId = new Map(sections.map((s) => [s.id, s]));
  for (let i = 0; i < segments.length; i++) {
    const g = segments[i].gripSpeed;
    if (g !== undefined) corner[i] = g;
    else {
      const s = byId.get(segments[i].sectionId);
      corner[i] = s && s.apex_kmh ? s.apex_kmh * KMH_TO_MS : Infinity;
    }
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
  return { corner, line, pit: track.pit ?? null, lap };
}

function segmentSpan(segments, lap) {
  return segments.length ? lap / segments.length : 1;
}

/**
 * Where the pit lane is relative to segment `seg` (T-601). before: meters to the entry when outside the pit range,
 * else null. side: -1 left, 1 right. mid: lane centre x at full width. hug: x just inside the lane's inner edge.
 * walled: the segment has the pit wall.
 */
function pitTargets(pit, seg, lap) {
  const side = pit.side === 'left' ? -1 : 1;
  const width = pit.width_m / CONFIG.road.roadHalfWidth;
  return {
    side,
    before: seg.pit ? null : wrapDistance(pit.entry_m - seg.z, lap),
    mid: side * (pit.offset + width / 2),
    hug: side * (pit.offset + CONFIG.pit.aiLaneHug),
    walled: seg.pit?.wallX != null,
  };
}

export function gridSlotToSkill(index, config = CONFIG.ai) {
  const skills = (config.skills ?? CONFIG.ai.skills);
  const i = Math.min(skills.length - 1, Math.max(0, Math.floor(index)));
  return skills[i];
}

// Braking-distance tables, one per planned brake share. D[i] is the distance (m) to stop from
// i * BRAKE_TABLE_DV m/s under `share` of the car's real full-brake decel (brake curve plus drag).
const BRAKE_TABLE_DV = 0.25;
const brakeTables = new Map();

function brakeTable(share, carCfg) {
  const key = `${share}|${carCfg.brake}|${carCfg.brakeLowFactor}|${carCfg.dragCoeff}|${carCfg.maxSpeed}`;
  let table = brakeTables.get(key);
  if (table) return table;
  const top = carCfg.maxSpeed * 1.3;
  const n = Math.ceil(top / BRAKE_TABLE_DV) + 1;
  table = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const v = (i - 0.5) * BRAKE_TABLE_DV;
    const ratio = Math.min(1, v / carCfg.maxSpeed);
    const decel = carCfg.brake * (carCfg.brakeLowFactor + (1 - carCfg.brakeLowFactor) * ratio) + carCfg.dragCoeff * v * v;
    table[i] = table[i - 1] + (v * BRAKE_TABLE_DV) / (decel * share);
  }
  brakeTables.set(key, table);
  return table;
}

function stopDistance(table, v) {
  const f = v / BRAKE_TABLE_DV;
  const i = Math.min(table.length - 2, Math.floor(f));
  return table[i] + (table[i + 1] - table[i]) * (f - i);
}

/** Highest speed from which the car can brake to `cap` within `distance`, using the table's share. */
export function brakeFromSpeed(cap, distance, share, carCfg = CONFIG.car) {
  const table = brakeTable(share, carCfg);
  const want = stopDistance(table, cap) + distance;
  if (want >= table[table.length - 1]) return Infinity;
  let lo = 0;
  let hi = table.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table[mid] <= want) lo = mid;
    else hi = mid;
  }
  const span = table[hi] - table[lo];
  return (lo + (span > 0 ? (want - table[lo]) / span : 0)) * BRAKE_TABLE_DV;
}

/** Corner speed factor and planned brake share for a skill. Skill 1 is the reference driver. */
export function skillPace(skill, config = CONFIG.ai) {
  const cfg = { ...CONFIG.ai, ...config };
  // Never plan past the car's own corner limit (T-319): cornerMax defaults to 1 + car.cornerMargin.
  const corner = Math.min(cfg.cornerMax ?? 1 + CONFIG.car.cornerMargin, 1 + cfg.cornerSkillGain * (skill - 1));
  const share = Math.min(1, Math.max(cfg.brakeShareMin, cfg.brakeShare + cfg.brakeShareGain * (skill - 1)));
  return { corner, share };
}

/**
 * Per-car pit strategy (T-601), seeded from the car id: how many laps past the tyre cliff it accepts before it
 * stops (cliffLaps), and the earliest share of the race at which it will stop (pitAt). Higher skill accepts a little
 * more (it manages its tyres).
 */
export function pitPlan(id, skill = 1, config = CONFIG.pit) {
  const rnd = seededRandom(hashSeed(`plan:${id}`));
  const [c0, c1] = config.aiCliffLaps;
  const [a0, a1] = config.aiPitAt;
  return {
    cliffLaps: c0 + (c1 - c0) * rnd() + config.aiCliffLapsSkillGain * (skill - 1),
    pitAt: a0 + (a1 - a0) * rnd(),
  };
}

/**
 * Pit decision (T-601). distance: race meters done; laps; lap: lap length; wear and rate: the car's tyres.
 * At the reference wear rate (rate * tyres.refLoad per meter), the cliff comes after (cliffWear - wear) / that
 * many meters. Stop when the car would run more than plan.cliffLaps past the cliff before the finish, at least
 * aiPitMinLapsLeft laps remain, and plan.pitAt of the race is done.
 */
export function wantsPit({ distance, laps, lap, wear, rate }, plan, config = CONFIG.pit) {
  const total = laps * lap;
  const left = total - distance;
  if (!(rate > 0) || left / lap < config.aiPitMinLapsLeft || distance / total < plan.pitAt) return false;
  const toCliff = Math.max(0, CONFIG.tyres.cliffWear - wear) / (rate * CONFIG.tyres.refLoad);
  return (left - toCliff) / lap > plan.cliffLaps;
}

/** Opponent car: a player car driven by synthetic input, with its own aero and battery. */
export function createAiCar(team, gridSlot, config = CONFIG.ai) {
  const cfg = { ...CONFIG.ai, ...config };
  const carCfg = CONFIG.car;
  const car = createPlayerCar();
  const baseUpdate = car.update;
  const aero = createAero();
  const battery = createBattery();
  let offset = 0; // overtaking shift from the racing line, half-widths
  let side = 0;

  car.id = team.id;
  car.team = team;
  car.name = team.drivers?.[0] ?? team.name;
  car.slot = gridSlot;
  car.skill = gridSlotToSkill(gridSlot, cfg);
  car.isAi = true;
  car.targetX = 0;
  car.aero = aero;
  car.battery = battery;
  car.pitting = false; // decided to stop this lap (T-601)
  let plan = null;
  let prevZ = null;

  car.update = function update(dt, segments, ctx = {}) {
    const pace = ctx.pace;
    const segLen = segLength(segments);
    const lap = segLen * segments.length;
    const seg = findSegment(segments, car.z);
    const idx = seg.index;
    const pitData = pace?.pit && car.pit ? pace.pit : null;
    const pitLane = pitData ? pitTargets(pitData, seg, lap) : null;
    const { corner: skillCorner, share: skillShare } = skillPace(car.skill, cfg);
    // Tyre grip (T-601) lowers the corner caps and the braking plan, as it lowers the car's real limits.
    // Quantized so the braking tables stay few.
    const grip = car.tyres ? Math.round(car.tyres.state().grip / GRIP_STEP) * GRIP_STEP : 1;
    const cornerScale = skillCorner * grip;
    const share = skillShare * grip;

    // Nearest car ahead (any lateral position) for the battery gap, and the closest one in our lane.
    const lineX = pace ? pace.line[idx] : 0;
    let wanted = 0;
    const crit = CONFIG.collisions.carWidth * 2;
    let blocker = null;
    let blockerDz = Infinity;
    let aheadDz = Infinity;
    let behindDz = Infinity; // nearest car behind, meters, for defending
    for (const other of ctx.cars ?? []) {
      if (other === car) continue;
      const dz = wrapDistance(other.z - car.z, lap);
      if (dz > 0 && lap - dz < behindDz) behindDz = lap - dz;
      if (dz <= 0) continue;
      if (dz < aheadDz) aheadDz = dz;
      if (Boolean(other.inPit) !== Boolean(car.inPit)) continue; // the pit wall is between us (T-601)
      if (dz < cfg.overtakeGapM && Math.abs(other.x - car.x) < crit && dz < blockerDz) {
        blocker = other;
        blockerDz = dz;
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
    // Pit strategy (T-601): decide once per lap, aiDecideM before the entry.
    if (pitData && ctx.race && car.tyres) {
      const decideZ = pitData.entry_m - CONFIG.pit.aiDecideM;
      const step = prevZ == null ? 0 : wrapDistance(car.z - prevZ, lap);
      if (prevZ != null && step < lap / 2 && wrapDistance(decideZ - prevZ, lap) <= step && !car.pitting && car.pit.phase === 'out') {
        plan ??= pitPlan(car.id, car.skill);
        const distance = ctx.race.distance(car.id);
        if (distance != null) car.pitting = wantsPit({ distance, laps: ctx.race.laps, lap, wear: car.tyres.state().wear, rate: car.tyres.rate }, plan);
      }
    }
    prevZ = car.z;
    let pitTarget = null;
    if (pitLane) {
      const phase = car.pit.phase;
      if (car.pitting && phase === 'served') car.pitting = false;
      if (car.pitting && pitLane.walled && !car.inPit) car.pitting = false; // missed the entry: race on
      if (car.pitting && pitLane.before != null && pitLane.before <= CONFIG.pit.aiApproachM) pitTarget = pitLane.side * MAX_TARGET_X;
      else if ((car.pitting || phase === 'stopped') && pitLane.before == null) pitTarget = pitLane.mid;
      else if (phase === 'served' && pitLane.before == null && pitLane.walled) pitTarget = pitLane.hug;
    }
    const maxStep = cfg.shiftRate * dt;
    offset += Math.min(maxStep, Math.max(-maxStep, (pitTarget == null ? wanted : 0) - offset));
    const targetX = pitTarget ?? Math.min(MAX_TARGET_X, Math.max(-MAX_TARGET_X, lineX + offset));
    car.targetX = targetX;

    // Speed target: no cap of its own; the car's top speed limits it. Plan braking for every corner
    // cap within lookAheadM with `share` of the real brake curve.
    let target = Infinity;
    let toCorner = Infinity; // meters to the next capped segment ahead
    if (pace) {
      const count = segments.length;
      const reach = Math.ceil(cfg.lookAheadM / segLen);
      const into = car.z - seg.z;
      for (let n = 0; n <= reach; n++) {
        const cap = pace.corner[(idx + n) % count];
        if (!Number.isFinite(cap)) continue;
        const distance = Math.max(0, n * segLen - into);
        if (distance < toCorner) toCorner = distance;
        // Plan to reach the cap brakeLeadS early: the brake band lags the plan by a couple of m/s (T-319).
        const lead = Math.max(0, distance - car.speed * cfg.brakeLeadS);
        target = Math.min(target, brakeFromSpeed(cap * cornerScale, lead, share, carCfg));
      }
    }

    // Pit limiter (T-601): brake to the limit by the entry line, then hold it in the lane.
    if (pitData && (car.pitting || car.pit.phase === 'stopped' || (car.pit.phase === 'served' && car.inPit))) {
      const limit = CONFIG.pit.limitKmh / 3.6;
      if (car.inPit && inLimiterZone(car.z, { pit: pitData, length_m: lap })) target = Math.min(target, limit);
      else if (car.pitting) target = Math.min(target, brakeFromSpeed(limit, toLimiterLine(car.z, { pit: pitData, length_m: lap }), share, carCfg));
    }

    let throttle = 0;
    let brake = 0;
    const over = car.speed - target;
    if (over > cfg.throttleBand) brake = Math.min(1, (over - cfg.throttleBand) / cfg.brakeBand);
    else if (over < 0) throttle = 1;

    // Aero: ask to open in every aero zone; the shared auto-close on brake applies.
    aero.update(dt, { want: seg.aeroZone && brake === 0, inZone: seg.aeroZone, brake });

    // Battery: boost on straights when close behind a car, or when charged and the straight is long.
    const gapS = aheadDz / Math.max(car.speed, cfg.gapMinSpeed);
    const attack = gapS <= CONFIG.battery.overtakeGapS && toCorner > cfg.boostAttackM;
    const defend = cfg.defendBoost && behindDz / Math.max(car.speed, cfg.gapMinSpeed) <= CONFIG.battery.overtakeGapS && toCorner > cfg.boostAttackM;
    const spend = battery.state().charge >= cfg.boostCharge && toCorner > cfg.boostStraightM;
    battery.update(dt, { brake, throttle, speed: car.speed, boost: throttle > 0 && (attack || defend || spend), gapAhead: Number.isFinite(gapS) ? gapS : null });

    const mods = combineMods(aero.modifiers(), battery.modifiers());

    // Steering: proportional to error, plus feed-forward against centrifugal drift.
    const speedRatio = car.speed / carCfg.maxSpeed;
    const realGrip = car.tyres ? car.tyres.state().grip : 1;
    const feedForward = (seg.curve * carCfg.centrifugal * mods.centrifugalScale * speedRatio) / (carCfg.steerRate * mods.steerScale * realGrip);
    const steer = Math.min(1, Math.max(-1, cfg.steerGain * (targetX - car.x) + feedForward));

    baseUpdate(dt, { steer, throttle, brake }, seg, mods);
  };

  return car;
}
