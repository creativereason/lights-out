// T-601 Part C: pit limiter, box stop, AI strategy, race state.
import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { buildSegments, findSegment } from '../../src/engine/road.js';
import { placeProps } from '../../src/game/props.js';
import { createPlayerCar } from '../../src/game/car.js';
import { createTyres } from '../../src/game/tyres.js';
import { buildPaceMap, createAiCar, pitPlan, wantsPit } from '../../src/game/ai.js';
import { createRace, gridPosition } from '../../src/game/race.js';
import { resolveCollisions } from '../../src/game/collisions.js';
import { createPitLane, pitBoxes, inPitLane, inLimiterZone } from '../../src/game/pit.js';
import { deriveEvents } from '../../src/hud/events.js';
import { towerRows } from '../../src/hud/format.js';
import valle from '../../src/data/tracks/valle.json';
import teams from '../../src/data/teams.json';

const DT = CONFIG.loop.step;
const lap = valle.length_m;
const segments = buildSegments(valle);
placeProps(segments, valle);
const pit = valle.pit;
const laneMid = -(pit.offset + pit.width_m / CONFIG.road.roadHalfWidth / 2);
const limit = CONFIG.pit.limitKmh / 3.6;
const wrap = (z) => ((z % lap) + lap) % lap;

describe('pit boxes and lane zones', () => {
  const boxes = pitBoxes(valle, teams.teams);
  it('every team has a box in the walled lane, in garage colour order', () => {
    expect(boxes.size).toBe(teams.teams.length);
    const zs = teams.teams.map((t) => boxes.get(t.id));
    for (const z of zs) {
      expect(findSegment(segments, z).pit.wallX).toBe(pit.wall_offset);
      expect(inLimiterZone(z, valle)).toBe(true);
    }
    for (let i = 1; i < zs.length; i++) expect(wrap(zs[i] - zs[i - 1])).toBeCloseTo(CONFIG.props.sprites['trackside/garage'].garage.bayM, 6);
  });
  it('inPitLane: past the wall line where walled, past the inner edge in the blends', () => {
    const walled = findSegment(segments, 100);
    expect(inPitLane(laneMid, walled)).toBe(true);
    expect(inPitLane(-1.3, walled)).toBe(false);
    expect(inPitLane(2.2, walled)).toBe(false); // other side
    const blend = findSegment(segments, pit.entry_m + 40);
    expect(inPitLane(-1.5, blend)).toBe(false);
    expect(inPitLane(-1.7, blend)).toBe(true);
    expect(inPitLane(-2, findSegment(segments, 1500))).toBe(false);
  });
  it('the limiter zone runs between the lines across the start line', () => {
    expect(inLimiterZone(pit.limiter_m[0] + 1, valle)).toBe(true);
    expect(inLimiterZone(0, valle)).toBe(true);
    expect(inLimiterZone(pit.limiter_m[1] - 1, valle)).toBe(true);
    expect(inLimiterZone(pit.limiter_m[1] + 1, valle)).toBe(false);
    expect(inLimiterZone(pit.limiter_m[0] - 1, valle)).toBe(false);
  });
});

function laneCar(id = 'vector', z = pit.limiter_m[0] + 2, x = laneMid, speed = limit) {
  const lane = createPitLane(valle, segments, teams.teams);
  const car = createPlayerCar();
  car.id = id;
  car.z = z;
  car.x = x;
  car.speed = speed;
  car.tyres = createTyres({ laps: 3, lapLength: lap });
  lane.attach(car);
  return { lane, car };
}

function step(lane, car, input) {
  car.update(DT, input, findSegment(segments, car.z));
  car.z = wrap(car.z);
  lane.update([car], DT);
}

describe('pit limiter', () => {
  it('caps speed in the lane between the lines, for any throttle', () => {
    const { lane, car } = laneCar('no-box', pit.limiter_m[0] + 2, laneMid, 70); // no team box, so no stop
    let t = 0;
    for (; t < 2; t += DT) step(lane, car, { throttle: 1 });
    expect(car.pit.limiter).toBe(true);
    expect(car.speed).toBeLessThanOrEqual(limit + 1e-9);
    // past the exit line the car may accelerate again
    car.pit.phase = 'served';
    car.z = pit.limiter_m[1] - 2;
    car.pit.prevZ = car.z;
    for (t = 0; t < 1; t += DT) step(lane, car, { throttle: 1 });
    expect(car.pit.limiter).toBe(false);
    expect(car.speed).toBeGreaterThan(limit);
  });
  it('does not cap a car on the track beside the lane', () => {
    const { lane, car } = laneCar('vector', 100, 0, 80);
    for (let t = 0; t < 1; t += DT) step(lane, car, { throttle: 1 });
    expect(car.pit.limiter).toBe(false);
    expect(car.speed).toBeGreaterThan(80);
  });
});

describe('pit stop', () => {
  it('stops at the box, holds for stopS, fits fresh tyres, releases once per pass', () => {
    const { lane, car } = laneCar('vector');
    car.tyres.setWear(0.8);
    const box = lane.boxes.get('vector');
    let held = 0;
    let stoppedAt = null;
    for (let t = 0; t < 10; t += DT) {
      step(lane, car, { throttle: 1 });
      if (car.pit.phase === 'stopped') {
        held += DT;
        stoppedAt ??= car.z;
        expect(car.speed).toBe(0);
        expect(car.z).toBeCloseTo(box, 9);
        expect(car.tyres.state().wear).toBeCloseTo(0.8, 1);
      }
      if (car.pit.phase === 'served' && wrap(car.z - box) > 10) break;
    }
    expect(stoppedAt).not.toBeNull();
    expect(held).toBeCloseTo(CONFIG.pit.stopS, 1);
    expect(car.pit.stops).toBe(1);
    expect(car.tyres.state().wear).toBeLessThan(0.01);
    expect(car.speed).toBeGreaterThan(0);
    expect(wrap(car.z - box)).toBeGreaterThan(10); // released and driving off
  });
  it('a car driving past its box on the track does not stop', () => {
    const { lane, car } = laneCar('vector', pit.limiter_m[0] + 2, 0, 60);
    for (let t = 0; t < 2; t += DT) step(lane, car, { throttle: 1 });
    expect(car.pit.stops).toBe(0);
    expect(car.pit.phase).toBe('out');
  });
  it('AI stop times vary a little by car, seeded', () => {
    const times = new Set();
    for (const t of teams.teams) {
      const lane = createPitLane(valle, segments, teams.teams);
      const c = createAiCar(t, 1);
      c.z = lane.boxes.get(t.id) - 0.5;
      c.x = laneMid;
      c.speed = limit;
      lane.attach(c);
      lane.update([c], DT);
      c.z += 1;
      lane.update([c], DT);
      expect(c.pit.phase).toBe('stopped');
      expect(Math.abs(c.pit.stopS - CONFIG.pit.stopS)).toBeLessThanOrEqual(CONFIG.pit.aiStopSpreadS);
      times.add(c.pit.stopS.toFixed(3));
    }
    expect(times.size).toBeGreaterThan(3);
  });
});

describe('AI strategy', () => {
  const rate = createTyres({ laps: 3, lapLength: lap }).rate;
  it('stops when it would run too far past the cliff, not near the end or too early', () => {
    const plan = { cliffLaps: 1, pitAt: 0.25 };
    const base = { laps: 3, lap, rate };
    expect(wantsPit({ ...base, distance: lap * 0.9, wear: 0.33 }, plan)).toBe(true);
    expect(wantsPit({ ...base, distance: lap * 0.5, wear: 0.2 }, plan)).toBe(false); // before pitAt
    expect(wantsPit({ ...base, distance: lap * 2.5, wear: 0.9 }, plan)).toBe(false); // under a lap left
    expect(wantsPit({ ...base, distance: lap * 0.9, wear: 0.33 }, { ...plan, cliffLaps: 1.5 })).toBe(false);
    expect(wantsPit({ ...base, rate: 0, distance: lap, wear: 0.9 }, plan)).toBe(false);
  });
  it('plans differ by car and are seeded', () => {
    const plans = teams.teams.map((t) => pitPlan(t.id));
    expect(new Set(plans.map((p) => p.cliffLaps.toFixed(4))).size).toBe(plans.length);
    expect(pitPlan('aurora')).toEqual(pitPlan('aurora'));
  });
});

function runRace(laps) {
  const pace = buildPaceMap(valle, segments);
  const lane = createPitLane(valle, segments, teams.teams);
  const cars = teams.teams.map((t, i) => {
    const c = createAiCar(t, Math.min(i, 4));
    const g = gridPosition(i, lap);
    c.z = g.z;
    c.x = g.x;
    c.tyres = createTyres({ laps, lapLength: lap });
    lane.attach(c);
    return c;
  });
  const race = createRace(cars.map((c) => ({ id: c.id, name: c.name, team: c.team })), lap, { ...CONFIG.race, laps });
  race.start();
  let rs = race.state();
  let crossed = 0;
  let maxOff = 0;
  const stopLaps = new Map();
  let sawPitFlag = false;
  for (let n = 0; n < 60 * 600 && !rs.cars.every((c) => c.finished); n++) {
    const dist = new Map(rs.cars.map((c) => [c.id, c.distance]));
    const ctx = { pace, cars, race: { laps, distance: (id) => dist.get(id) } };
    const before = cars.map((c) => ({ x: c.x, w: findSegment(segments, c.z).pit?.wallX }));
    for (const c of cars) c.update(DT, segments, ctx);
    cars.forEach((c, i) => {
      const w = before[i].w;
      if (w != null && (before[i].x < -w) !== (c.x < -w)) crossed++;
      maxOff = Math.max(maxOff, c.offTime);
    });
    resolveCollisions(cars, segments, DT);
    for (const c of cars) c.z = wrap(c.z);
    lane.update(cars, DT);
    const pos = {};
    for (const c of cars) pos[c.id] = { z: c.z, speed: c.speed, inPit: c.inPit, pitStops: c.pit.stops };
    race.update(DT, pos);
    rs = race.state();
    for (const c of rs.cars) {
      if (c.inPit) sawPitFlag = true;
      if (c.pitStops > 0 && !stopLaps.has(c.id)) stopLaps.set(c.id, c.lap);
    }
  }
  return { rs, crossed, maxOff, stopLaps, sawPitFlag };
}

describe('3-lap race with the pit lane', () => {
  const r = runRace(3);
  it('at least one AI car stops, and race state counts it', () => {
    expect(r.stopLaps.size).toBeGreaterThanOrEqual(1);
    expect(r.sawPitFlag).toBe(true);
    expect(r.rs.cars.filter((c) => c.pitStops > 0).length).toBe(r.stopLaps.size);
  });
  it('no AI car crosses the pit wall, none goes off, every car finishes', () => {
    expect(r.crossed).toBe(0);
    expect(r.maxOff).toBe(0);
    expect(r.rs.cars.every((c) => c.finished)).toBe(true);
  });
});

describe('5-lap race: not every car stops on the same lap', () => {
  it('stops spread over more than one lap', () => {
    const r = runRace(5);
    expect(r.stopLaps.size).toBeGreaterThanOrEqual(2);
    expect(new Set(r.stopLaps.values()).size).toBeGreaterThanOrEqual(2);
    expect(r.crossed).toBe(0);
    expect(r.rs.cars.every((c) => c.finished)).toBe(true);
  });
});

describe('race state, tower and lower thirds', () => {
  const entries = [{ id: 'a', name: 'Alpha', isPlayer: true }, { id: 'b', name: 'Bravo' }];
  it('race state carries pitStops and inPit', () => {
    const race = createRace(entries, lap);
    race.start();
    race.update(DT, { a: { z: 10, speed: 20, inPit: true, pitStops: 0 }, b: { z: 12, speed: 20 } });
    const s = race.state();
    expect(s.cars.find((c) => c.id === 'a')).toMatchObject({ inPit: true, pitStops: 0 });
    expect(s.cars.find((c) => c.id === 'b')).toMatchObject({ inPit: false, pitStops: 0 });
    race.update(DT, { a: { z: 11, speed: 20, inPit: false, pitStops: 1 } });
    expect(race.results().find((c) => c.id === 'a').pitStops).toBe(1);
  });
  it('the tower flags a car in the lane', () => {
    const rs = { laps: 3, cars: [{ id: 'a', name: 'Alpha', position: 1, lap: 1, inPit: true }, { id: 'b', name: 'Bravo', position: 2, lap: 1, gapAhead: 1 }] };
    const rows = towerRows(rs, 'a');
    expect(rows[0].pit).toBe(true);
    expect(rows[1].pit).toBe(false);
  });
  it('a lower third when the player or the leader pits, not for others', () => {
    const car = (id, position, inPit) => ({ id, name: id, position, lap: 2, bestLap: null, penalty: 0, inPit, pitStops: 0 });
    const prev = { laps: 3, cars: [car('lead', 1, false), car('me', 2, false), car('other', 3, false)] };
    const next = { laps: 3, cars: [car('lead', 1, true), car('me', 2, true), car('other', 3, true)] };
    const ev = deriveEvents(prev, next, 'me').filter((e) => e.kind === 'pit');
    expect(ev.map((e) => e.id).sort()).toEqual(['pit:lead:1', 'pit:me:1']);
  });
  it('cars in the lane do not collide', () => {
    const a = { z: 10, x: laneMid, speed: 0, inPit: true };
    const b = { z: 8, x: laneMid, speed: 20, inPit: true };
    expect(resolveCollisions([a, b], segments, DT)).toHaveLength(0);
    expect(b.speed).toBe(20);
  });
});
