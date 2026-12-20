// Pit lane rules (T-601): where the lane is, the speed limiter, team boxes and the stop. Pure logic.
// Contract: docs/ARCHITECTURE.md, game/pit.js.

import { CONFIG } from '../config.js';
import { garageBays } from '../engine/sideOn.js';
import { pitOnSide } from './car.js';

function wrap(z, lap) {
  const m = z % lap;
  return m < 0 ? m + lap : m;
}

// Small seeded generator (mulberry32), so AI spreads are the same every run.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable 32-bit seed from a string. */
export function hashSeed(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/**
 * Box z (meters along the lap) for each team: the centre of the first garage bay framed in its colour.
 * Bays come from the first `trackside/garage` prop in track.props (its z is the block centre), split with the
 * T-314 garageBays helper; bay j has team colour j % teams.length, in data/teams.json order.
 */
export function pitBoxes(track, teams, config = CONFIG.props) {
  const prop = (track.props ?? []).find((p) => p.sprite === 'trackside/garage');
  const boxes = new Map();
  if (!prop) return boxes;
  const def = config.sprites['trackside/garage'];
  const lap = track.length_m;
  const start = prop.at_m - def.lengthM / 2;
  const bays = garageBays(start, def.lengthM, def.garage.bayM, def.garage.gapM, -Infinity, Infinity, teams.length);
  bays.forEach((bay) => {
    const team = teams[bay.team];
    if (team && !boxes.has(team.id)) boxes.set(team.id, wrap((bay.d0 + bay.d1) / 2, lap));
  });
  return boxes;
}

/**
 * True when a car at x is in the pit lane on this segment: past the wall line where there is a wall,
 * past the lane's inner edge in the entry and exit blends.
 */
export function inPitLane(x, segment) {
  const pit = pitOnSide(x, segment);
  if (!pit) return false;
  return Math.abs(x) > (pit.wallX ?? pit.inner);
}

/** True when z is between the two limiter lines (track.pit.limiter_m), wrapping the lap. */
export function inLimiterZone(z, track) {
  const lines = track.pit?.limiter_m;
  if (!lines || lines.length < 2) return false;
  const lap = track.length_m;
  return wrap(z - lines[0], lap) <= wrap(lines[1] - lines[0], lap);
}

/** Meters from z forward to the entry limiter line. */
export function toLimiterLine(z, track) {
  return wrap(track.pit.limiter_m[0] - z, track.length_m);
}

/**
 * Pit lane controller for a race. attach() gives a car its pit state; update() runs once per fixed step after
 * the cars moved (and z was wrapped), for every car:
 * - limiter: in the lane between the limiter lines, speed above limitKmh falls at limiterDecel to the limit;
 * - stop: a car in the lane that reaches its team's box stops there, held for its stop time, then gets fresh
 *   tyres (car.tyres.fit()) and is released. One stop per pass through the lane.
 * car.pit: { phase: 'out' | 'stopped' | 'served', inLane, limiter, stops, hold, stopS, boxZ, prevZ }
 */
export function createPitLane(track, segments, teams, config = CONFIG.pit) {
  const cfg = { ...CONFIG.pit, ...config };
  const lap = track.length_m;
  const boxes = pitBoxes(track, teams);
  const limit = cfg.limitKmh / 3.6;
  const segLen = lap / segments.length;
  const segAt = (z) => segments[Math.min(segments.length - 1, Math.floor(wrap(z, lap) / segLen))];

  function stopTime(car) {
    if (!car.isAi) return cfg.stopS;
    const rnd = seededRandom(hashSeed(`${car.id}:${car.pit.stops}`))();
    return cfg.stopS + (rnd * 2 - 1) * cfg.aiStopSpreadS;
  }

  function attach(car) {
    car.pit = { phase: 'out', inLane: false, limiter: false, stops: 0, hold: 0, stopS: 0, boxZ: boxes.get(car.id) ?? null, prevZ: car.z, x: 0 };
    car.inPit = false;
    return car.pit;
  }

  function stepCar(car, dt) {
    const p = car.pit ?? attach(car);
    const seg = segAt(car.z);
    p.inLane = inPitLane(car.x, seg);
    car.inPit = p.inLane || p.phase === 'stopped';

    if (p.phase === 'stopped') {
      car.z = p.boxZ;
      car.x = p.x;
      car.speed = 0;
      p.hold = Math.max(0, p.hold - dt);
      if (p.hold < 1e-9) {
        p.hold = 0;
        p.phase = 'served';
        p.stops += 1;
        car.tyres?.fit();
      }
    } else if (p.phase === 'out' && p.inLane && p.boxZ != null) {
      const step = wrap(car.z - p.prevZ, lap);
      const toBox = wrap(p.boxZ - p.prevZ, lap);
      if (step < lap / 2 && toBox <= step) {
        p.phase = 'stopped';
        p.stopS = stopTime(car);
        p.hold = p.stopS;
        p.x = car.x;
        car.z = p.boxZ;
        car.speed = 0;
      }
    } else if (p.phase === 'served' && !seg.pit) {
      p.phase = 'out';
    }

    p.limiter = p.inLane && inLimiterZone(car.z, track);
    if (p.limiter && car.speed > limit) car.speed = Math.max(limit, car.speed - cfg.limiterDecel * dt);
    p.prevZ = car.z;
  }

  return {
    boxes,
    limit,
    attach,
    update(cars, dt) {
      for (const car of cars) stepCar(car, dt);
    },
  };
}
