// T-601 Part A: the T-314 pit lane is drivable. Wall limit, pit wall contact, gantry legs, wall props.
import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { buildSegments, findSegment } from '../../src/engine/road.js';
import { placeProps } from '../../src/game/props.js';
import { createPlayerCar, surfaceAt, wallLimit, pitWallClamp } from '../../src/game/car.js';
import valle from '../../src/data/tracks/valle.json';

const DT = CONFIG.loop.step;
const segments = buildSegments(valle);
const lap = valle.length_m;
const pit = valle.pit;
const half = CONFIG.collisions.carWidth / 2;
const laneMid = -(pit.offset + pit.offset + pit.width_m / CONFIG.road.roadHalfWidth) / 2;
const [blendIn, blendOut] = pit.blend_m;

describe('Valle pit lane geometry (T-601)', () => {
  it('the exit blend ends before the T1 150 m board', () => {
    const board = valle.props.find((p) => p.sprite === 'trackside/board-150' && p.at_m < 1000);
    expect(pit.exit_m).toBeLessThanOrEqual(510);
    expect(pit.exit_m).toBeLessThan(board.at_m);
    expect(pit.limiter_m[1]).toBeLessThan(pit.exit_m - blendOut);
  });

  it('wallX covers the full-width lane, and the pit wall props cover exactly that range', () => {
    const walled = segments.filter((s) => s.pit?.wallX != null);
    expect(walled.length).toBeGreaterThan(50);
    const first = pit.entry_m + blendIn;
    const last = pit.exit_m - blendOut;
    expect(findSegment(segments, first + 1).pit.wallX).toBe(pit.wall_offset);
    expect(findSegment(segments, first - 1).pit.wallX).toBeUndefined();
    expect(findSegment(segments, last - 1).pit.wallX).toBe(pit.wall_offset);
    expect(findSegment(segments, last + 1).pit.wallX).toBeUndefined();
    const wallProp = valle.props.find((p) => p.sprite === 'trackside/pit-wall');
    const len = CONFIG.props.sprites['trackside/pit-wall'].lengthM;
    expect(wallProp.offset).toBe(pit.wall_offset);
    const from = (wallProp.at_m - len / 2) % lap;
    const to = (wallProp.at_m + (wallProp.repeat.count - 1) * wallProp.repeat.every_m + len / 2) % lap;
    expect(from).toBeCloseTo(first % lap, 6);
    expect(to).toBeCloseTo(last, 6);
    expect(wallProp.repeat.every_m).toBe(len);
  });

  it('no start gantry leg stands on the track (inside kerbEdge) or in the lane', () => {
    const def = CONFIG.props.sprites['trackside/start-gantry'];
    const leg = (def.heightM * def.legX) / CONFIG.road.roadHalfWidth;
    const legHalf = ((def.heightM * 4) / 74) / CONFIG.road.roadHalfWidth; // legs are 8 of 74 units wide
    expect(leg - legHalf).toBeGreaterThan(CONFIG.car.kerbEdge);
    expect(leg + legHalf).toBeLessThan(pit.offset);
    expect(leg).toBeCloseTo(pit.wall_offset, 2); // on the pit wall line
  });
});

describe('wall limit and lane surface (T-601)', () => {
  const s0 = findSegment(segments, 100);
  it('the lane side reaches the lane outer edge plus pitWallMargin; the other side stays wallEdge', () => {
    expect(wallLimit(-2, s0)).toBeCloseTo(s0.pit.outer + CONFIG.car.pitWallMargin);
    expect(wallLimit(2, s0)).toBe(CONFIG.car.wallEdge);
    expect(wallLimit(-2, findSegment(segments, 1500))).toBe(CONFIG.car.wallEdge);
    expect(surfaceAt(laneMid, s0)).toBe('asphalt');
    // the entry and exit roads drive as asphalt too
    expect(surfaceAt(-1.5, findSegment(segments, pit.entry_m + 20))).toBe('asphalt');
    expect(surfaceAt(-1.5, findSegment(segments, pit.exit_m - 20))).toBe('asphalt');
  });

  it('a car driving down the lane centre is never reset', () => {
    const car = createPlayerCar();
    car.z = pit.entry_m + blendIn + 5;
    car.x = laneMid;
    car.speed = 22;
    for (let t = 0; t < 20; t += DT) {
      car.update(DT, { throttle: 0.3, brake: 0, steer: 0 }, findSegment(segments, car.z));
      car.z %= lap;
      expect(car.x).toBeCloseTo(laneMid, 1); // T11 ends at 3930 m: a hair of drift there
      expect(car.hold).toBe(0);
      if (car.z > 400 && car.z < 1000) break;
    }
    expect(car.z).toBeGreaterThan(400);
  });

  it('past the lane outer edge plus margin the car resets', () => {
    const car = createPlayerCar();
    car.z = 100;
    car.x = -(s0.pit.outer + CONFIG.car.pitWallMargin + 0.01);
    car.speed = 20;
    car.update(DT, { throttle: 0, brake: 0, steer: 0 }, s0);
    expect(car.x).toBe(0);
    expect(car.hold).toBeGreaterThan(0);
  });

  it('asphalt run-off past wallEdge resets too (the wall applies on every surface)', () => {
    const seg = { curve: 0, runoff: { left: 'asphalt', right: 'asphalt' } };
    const car = createPlayerCar();
    car.x = CONFIG.car.wallEdge + 0.01;
    car.speed = 20;
    car.update(DT, { throttle: 0, brake: 0, steer: 0 }, seg);
    expect(car.x).toBe(0);
  });
});

describe('pit wall contact (T-601)', () => {
  const seg = findSegment(segments, 100);
  const w = seg.pit.wallX;

  function steerInto(x, steer) {
    const car = createPlayerCar();
    car.z = 100;
    car.x = x;
    car.speed = 60;
    let hits = 0;
    let minP = Infinity;
    let maxP = -Infinity;
    for (let i = 0; i < 120; i++) {
      car.z = 100; // stay on the walled segment
      car.update(DT, { throttle: 1, brake: 0, steer }, seg);
      if (car.wallHit) hits++;
      minP = Math.min(minP, -car.x);
      maxP = Math.max(maxP, -car.x);
    }
    return { car, hits, minP, maxP };
  }

  it('blocks a car on the track steering left into the lane', () => {
    const { car, hits, maxP } = steerInto(-0.9, -1);
    expect(maxP).toBeLessThanOrEqual(w - half + 1e-9);
    expect(car.x).toBeCloseTo(-(w - half), 9);
    expect(hits).toBeGreaterThanOrEqual(1);
    expect(car.speed).toBeLessThan(60); // scrubbed
  });

  it('blocks a car in the lane steering right onto the track', () => {
    const { car, hits, minP } = steerInto(laneMid, 1);
    expect(minP).toBeGreaterThanOrEqual(w + half - 1e-9);
    expect(car.x).toBeCloseTo(-(w + half), 9);
    expect(hits).toBeGreaterThanOrEqual(1);
  });

  it('scrubs speed at most once per pitWallCooldown', () => {
    const { hits } = steerInto(-0.9, -1); // 2 s pressed against the wall
    expect(hits).toBeLessThanOrEqual(Math.ceil(2 / CONFIG.car.pitWallCooldown) + 1);
  });

  it('pitWallClamp leaves cars clear of the wall alone, and ignores segments without a wall', () => {
    const car = { x: -0.5 };
    expect(pitWallClamp(car, -0.5, seg)).toBe(false);
    car.x = -1.4;
    expect(pitWallClamp(car, -1.2, findSegment(segments, pit.entry_m + 10))).toBe(false);
    expect(car.x).toBe(-1.4);
  });

  it('the entry and exit gaps let a car cross', () => {
    const car = createPlayerCar();
    const entry = findSegment(segments, pit.entry_m + 30);
    car.x = -1.2;
    car.speed = 30;
    car.update(DT, { throttle: 0, brake: 0, steer: -1 }, entry);
    car.x = -1.5;
    car.update(DT, { throttle: 0, brake: 0, steer: -1 }, entry);
    expect(car.x).toBeLessThan(-1.5);
    expect(car.wallHit).toBe(false);
  });
});

describe('the grid is clear of the lane', () => {
  it('every grid slot sits on the track', async () => {
    const { gridPosition } = await import('../../src/game/race.js');
    placeProps(segments, valle);
    for (let slot = 0; slot < 6; slot++) {
      const g = gridPosition(slot, lap);
      expect(Math.abs(g.x)).toBeLessThan(1);
    }
  });
});
