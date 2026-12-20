// T-319: the corner grip limit, shared by the player and the AI.
import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { buildSegments, findSegment } from '../../src/engine/road.js';
import { createPlayerCar, cornerLimit, overLimit, NO_MODS } from '../../src/game/car.js';
import { buildPaceMap, createAiCar, skillPace } from '../../src/game/ai.js';
import { createTyres } from '../../src/game/tyres.js';
import valle from '../../src/data/tracks/valle.json';

const DT = CONFIG.loop.step;
const segments = buildSegments(valle);
const section = (id) => valle.sections.find((s) => s.id === id);
const inSection = (id) => segments.filter((s) => s.sectionId === id);

describe('segment.gripSpeed', () => {
  it('is the apex speed inside a corner with apex_kmh, Infinity on straights and flat-out corners', () => {
    for (const id of ['T1', 'T4', 'T7', 'T11']) {
      const segs = inSection(id);
      const mid = segs[Math.floor(segs.length / 2)];
      expect(mid.gripSpeed, id).toBeCloseTo(section(id).apex_kmh / 3.6, 9);
    }
    for (const id of ['main-straight', 'back-straight', 'T2', 'back-kink', 'T10']) {
      for (const s of inSection(id)) expect(s.gripSpeed, id).toBe(Infinity);
    }
  });

  it('blends in over the entry and out over the exit, never below the apex speed', () => {
    const apex = section('T7').apex_kmh / 3.6;
    const segs = inSection('T7');
    const [bIn, bOut] = CONFIG.road.gripBlendM;
    // Entry: falls from far above the apex to the apex, never rising on the way in.
    expect(segs[0].gripSpeed).toBeGreaterThan(apex * 1.3);
    for (let i = 1; segs[i].z < segs[0].z + bIn; i++) expect(segs[i].gripSpeed).toBeLessThanOrEqual(segs[i - 1].gripSpeed);
    // Exit: rises again over the last bOut meters.
    const tail = segs.filter((s) => s.z > section('T7').start_m + section('T7').length_m - bOut);
    expect(tail.at(-1).gripSpeed).toBeGreaterThan(apex * 1.3);
    for (const s of segs) expect(s.gripSpeed).toBeGreaterThanOrEqual(apex - 1e-9);
    // No limit right before the corner or after it.
    expect(segments[segs[0].index - 1].gripSpeed).toBe(Infinity);
    expect(segments[segs.at(-1).index + 2].gripSpeed).toBe(Infinity);
  });

  it('a track with no apex data leaves every segment unlimited', () => {
    const track = { length_m: 1000, sections: [{ id: 'c', type: 'corner', start_m: 0, length_m: 1000, curve: -3, elev_start_m: 0, elev_end_m: 0 }] };
    for (const s of buildSegments(track)) expect(s.gripSpeed).toBe(Infinity);
  });
});

describe('cornerLimit', () => {
  const mid = inSection('T4')[10];
  it('is gripSpeed * grip * (1 + cornerMargin), lower with the wing open, Infinity without gripSpeed', () => {
    expect(cornerLimit(mid)).toBeCloseTo(mid.gripSpeed * (1 + CONFIG.car.cornerMargin), 9);
    expect(cornerLimit(mid, 0.9)).toBeCloseTo(mid.gripSpeed * 0.9 * (1 + CONFIG.car.cornerMargin), 9);
    expect(cornerLimit(mid, 1, { ...NO_MODS, centrifugalScale: 1.35 })).toBeLessThan(cornerLimit(mid));
    expect(cornerLimit({ curve: 0, gripSpeed: Infinity })).toBe(Infinity);
    expect(cornerLimit({ curve: -3 })).toBe(Infinity);
    expect(overLimit(55, 50)).toBeCloseTo(0.1, 9);
    expect(overLimit(45, 50)).toBe(0);
    expect(overLimit(500, Infinity)).toBe(0);
  });
});

// Car on the inside of a corner, `share` of the way in, at (1 + over) x the limit. The driver holds full steer
// into the corner and full throttle. Returns the furthest |x| and the furthest outward x reached before the corner
// ends (or the car is reset).
function carry(id, over, car = createPlayerCar(), share = 0.4) {
  const sec = section(id);
  const dir = Math.sign(sec.curve);
  car.z = sec.start_m + sec.length_m * share;
  car.x = dir * 0.45;
  car.speed = cornerLimit(findSegment(segments, car.z)) * (1 + over);
  let maxX = 0;
  let maxOut = -Infinity;
  let reset = false;
  for (let t = 0; car.z < sec.start_m + sec.length_m && t < 20; t += DT) {
    const hold = car.hold;
    car.update(DT, { steer: dir, throttle: 1, brake: 0 }, findSegment(segments, car.z));
    if (car.hold > hold) reset = true;
    maxX = Math.max(maxX, Math.abs(car.x));
    maxOut = Math.max(maxOut, -dir * car.x);
    if (reset) break;
  }
  return { maxX, maxOut, reset, car };
}

describe('past the corner limit', () => {
  it('15% over mid corner leaves the track; 3% over stays on it', () => {
    for (const id of ['T1', 'T4', 'T7', 'T11']) {
      expect(carry(id, 0.15).maxX, id).toBeGreaterThan(1);
      expect(carry(id, 0.03).maxX, id).toBeLessThan(1);
    }
  });

  it('the throttle cannot push the car past the limit, and at the limit it holds the line', () => {
    const r = carry('T4', 0);
    expect(r.car.slide).toBe(0);
    expect(r.maxOut).toBeLessThanOrEqual(-0.45 + 1e-9); // never pushed wide of where it started
    // Full throttle mid corner, from under the limit: the speed rises to the limit and stays there.
    const car = createPlayerCar();
    const seg = inSection('T4')[12];
    car.x = -0.45;
    car.speed = cornerLimit(seg) * 0.9;
    for (let i = 0; i < 120; i++) car.update(DT, { steer: -1, throttle: 1 }, seg);
    expect(car.slide).toBe(0);
    expect(car.speed).toBeCloseTo(cornerLimit(seg), 6);
  });

  it('a slide scrubs the speed below the limit, then grips again', () => {
    const car = createPlayerCar();
    const seg = inSection('T4')[12];
    const limit = cornerLimit(seg);
    car.x = -0.45;
    car.speed = limit * 1.05;
    car.update(DT, { steer: -1, throttle: 1 }, seg);
    expect(car.slide).toBeCloseTo(0.05, 2);
    let n = 0;
    while (car.slide > 0 && n++ < 600) car.update(DT, { steer: -1, throttle: 1 }, seg);
    expect(car.slide).toBe(0);
    expect(car.speed).toBeLessThanOrEqual(limit * (1 - CONFIG.car.slideRecover * 0.05) + 1e-6);
  });

  it('sliding wears the tyres faster', () => {
    const seg = inSection('T4')[12];
    const wear = (over) => {
      const car = createPlayerCar();
      car.tyres = createTyres({ rate: 1e-4 });
      car.x = -0.45;
      car.speed = cornerLimit(seg) * (1 + over);
      for (let i = 0; i < 20; i++) car.update(DT, { steer: -1, throttle: 0 }, seg);
      return car.tyres.state().wear / car.z;
    };
    expect(wear(0.1)).toBeGreaterThan(wear(0) * 1.5);
  });
});

describe('the AI and the player share the limit', () => {
  it('an AI car carried past the limit slides exactly as the player car does', () => {
    const pace = buildPaceMap(valle, segments);
    const seg = inSection('T7')[8];
    const player = createPlayerCar();
    const ai = createAiCar({ id: 'x', name: 'X', drivers: ['X'] }, 0);
    for (const c of [player, ai]) {
      c.z = seg.z + 1;
      c.x = 0;
      c.speed = cornerLimit(seg) * 1.12;
    }
    ai.update(DT, segments, { pace, cars: [] });
    // Same step for the player, with the input the AI chose (no aero or boost in a corner).
    player.update(DT, { steer: ai.steer, throttle: 0, brake: 1 }, seg);
    expect(ai.slide).toBeGreaterThan(0.08);
    expect(ai.slide).toBeCloseTo(player.slide, 9);
    expect(ai.speed).toBeLessThan(cornerLimit(seg) * 1.12);
  });

  it('the AI never plans past the car limit, whatever its skill', () => {
    expect(skillPace(1.2).corner).toBeCloseTo(1 + CONFIG.car.cornerMargin, 9);
    expect(skillPace(1).corner).toBe(1);
  });

  it('every Valle corner limit the AI plans from is the segment gripSpeed', () => {
    const pace = buildPaceMap(valle, segments);
    segments.forEach((s, i) => expect(pace.corner[i]).toBe(s.gripSpeed));
  });
});
