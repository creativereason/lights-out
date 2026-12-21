// T-323: Easy is arcade for the player. Normal and Hard drive the base car.
import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { buildSegments, findSegment } from '../../src/engine/road.js';
import { createPlayerCar, cornerLimit } from '../../src/game/car.js';
import { brakeCue } from '../../src/game/brakeCue.js';
import { createTyres } from '../../src/game/tyres.js';
import { playerConfigFor } from '../../src/ui/settings.js';
import valle from '../../src/data/tracks/valle.json';

const DT = CONFIG.loop.step;
const segments = buildSegments(valle);
const L = valle.length_m;
const easy = playerConfigFor({ difficulty: 'easy' });
const seg = (id) => segments.filter((s) => s.sectionId === id)[10];

// Two laps on throttle and lift only (never the brake), aiming at `k` times Normal's corner limits.
function liftLaps(own, k) {
  const car = createPlayerCar(own.car);
  let resets = 0;
  let maxX = 0;
  const cues = new Set();
  let t = 0;
  for (; car.z < 2 * L && t < 200; t += DT) {
    const s = findSegment(segments, car.z % L);
    let target = Infinity;
    for (let n = 0; n < 70; n++) {
      const limit = cornerLimit(segments[(s.index + n) % segments.length]);
      if (Number.isFinite(limit)) target = Math.min(target, Math.sqrt((limit * k) ** 2 + 20 * Math.max(0, n * 5 - 5)));
    }
    const hold = car.hold;
    const steer = Math.max(-1, Math.min(1, -car.x * 2.5));
    car.update(DT, { steer, throttle: car.speed > target ? 0 : 1, brake: 0 }, s);
    if (car.hold > hold) resets++;
    maxX = Math.max(maxX, Math.abs(car.x));
    cues.add(brakeCue({ z: car.z % L, speed: car.speed }, segments, 1, own.brakeCue, own.car).state);
  }
  return { resets, maxX, cues, t };
}

describe('playerConfigFor', () => {
  it('is the base car, tyres and cue on Normal, Hard and unknown difficulties', () => {
    for (const difficulty of ['normal', 'hard', 'toString', undefined]) {
      expect(playerConfigFor({ difficulty })).toEqual({ car: CONFIG.car, tyres: {}, brakeCue: CONFIG.brakeCue, ghostSuffix: '' });
    }
    expect(playerConfigFor(null).car).toEqual(CONFIG.car);
  });

  it('Easy overrides only what it lists, stores its own ghost and leaves CONFIG alone', () => {
    expect(easy.car.cornerMargin).toBeGreaterThan(CONFIG.car.cornerMargin);
    expect(easy.car.maxSpeed).toBe(CONFIG.car.maxSpeed);
    expect(easy.ghostSuffix).toBe('.easy');
    expect(CONFIG.car.cornerMargin).toBe(0.03);
  });
});

describe('Easy handling', () => {
  it('lifting alone gets round two laps on the road, 20% over the Normal limits', () => {
    const r = liftLaps(easy, 1.2);
    expect(r.t).toBeLessThan(200);
    expect(r.resets).toBe(0);
    expect(r.maxX).toBeLessThan(CONFIG.car.kerbEdge);
    expect(r.cues.has('brake')).toBe(false);
    expect(r.cues.has('info')).toBe(false);
  });

  it('30% over the Normal limit does not slide in any corner', () => {
    for (const id of ['T1', 'T4', 'T7', 'T11']) {
      for (const [own, slides] of [[easy, false], [playerConfigFor({ difficulty: 'normal' }), true]]) {
        const car = createPlayerCar(own.car);
        car.speed = cornerLimit(seg(id)) * 1.3;
        car.update(DT, { steer: Math.sign(seg(id).curve), throttle: 1 }, seg(id));
        expect(car.sliding, id).toBe(slides);
      }
    }
  });

  it('way over the line still slides: flat out into the hairpin leaves the road', () => {
    const car = createPlayerCar(easy.car);
    const t7 = valle.sections.find((s) => s.id === 'T7');
    car.z = t7.start_m - 20;
    car.speed = CONFIG.car.maxSpeed;
    let maxX = 0;
    let slid = false;
    while (car.z < t7.start_m + t7.length_m) {
      car.update(DT, { steer: Math.sign(t7.curve), throttle: 1 }, findSegment(segments, car.z));
      slid ||= car.sliding;
      maxX = Math.max(maxX, Math.abs(car.x));
      if (car.hold > 0) break;
    }
    expect(slid).toBe(true);
    expect(maxX).toBeGreaterThan(CONFIG.car.kerbEdge);
  });

  it('dead tyres still corner above the Normal limit on new ones', () => {
    const tyres = createTyres({ ...easy.tyres, laps: 3, lapLength: L });
    tyres.setWear(1);
    expect(cornerLimit(seg('T4'), tyres.state().grip, undefined, easy.car)).toBeGreaterThan(cornerLimit(seg('T4')) * 1.25);
  });
});

describe('Easy brake cue', () => {
  const cue = (own, z, speed) => brakeCue({ z, speed }, segments, 1, own.brakeCue, own.car).state;
  const t7 = valle.sections.find((s) => s.id === 'T7');
  it('is silent where Normal shows a corner or BRAKE, and warns only when far too fast', () => {
    const normal = playerConfigFor({ difficulty: 'normal' });
    expect(cue(normal, t7.start_m - 300, 60)).toBe('info');
    expect(cue(easy, t7.start_m - 300, 60)).toBe('none');
    expect(cue(normal, t7.start_m - 100, 80)).toBe('brake');
    expect(cue(easy, t7.start_m - 100, 80)).toBe('none');
    expect(cue(easy, t7.start_m - 10, 95)).toBe('late');
    expect(cue(easy, t7.start_m + 50, 60)).toBe('over');
  });
});
