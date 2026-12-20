// T-601 Part B: tyre wear and grip.
import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createTyres, gripAt, wearRate, wearStep, surfaceScale } from '../../src/game/tyres.js';
import { createPlayerCar } from '../../src/game/car.js';
import { buildSegments } from '../../src/engine/road.js';
import { buildPaceMap, createAiCar } from '../../src/game/ai.js';
import { tyreColor, meterLayout } from '../../src/hud/meters.js';
import valle from '../../src/data/tracks/valle.json';

const T = CONFIG.tyres;
const DT = CONFIG.loop.step;
const lap = valle.length_m;

describe('grip curve', () => {
  it('is 1 new, gripAtCliff at the cliff, minGrip dead, and never rises with wear', () => {
    expect(gripAt(0)).toBe(1);
    expect(gripAt(T.cliffWear)).toBeCloseTo(T.gripAtCliff, 9);
    expect(gripAt(1)).toBeCloseTo(T.minGrip, 9);
    let prev = 2;
    for (let w = 0; w <= 1.0001; w += 0.01) {
      const g = gripAt(w);
      expect(g).toBeLessThanOrEqual(prev + 1e-12);
      prev = g;
    }
    expect(gripAt(-1)).toBe(1);
    expect(gripAt(2)).toBeCloseTo(T.minGrip, 9);
  });

  it('falls slowly before the cliff and faster past it', () => {
    const before = (gripAt(T.cliffWear - 0.05) - gripAt(T.cliffWear)) / 0.05;
    const after = (gripAt(T.cliffWear) - gripAt(T.cliffWear + 0.05)) / 0.05;
    expect(after).toBeGreaterThan(before * 4);
  });
});

describe('wear rate scales with race length', () => {
  it('a reference load reaches the cliff at cliffShare of the race, for 2 to 5 laps', () => {
    for (const laps of [2, 3, 4, 5]) {
      const rate = wearRate(laps, lap);
      const cliffAt = T.cliffWear / (rate * T.refLoad); // meters
      expect(cliffAt / (laps * lap)).toBeCloseTo(T.cliffShare, 9);
    }
    expect(wearRate(2, lap)).toBeCloseTo(wearRate(4, lap) * 2, 12);
  });

  it('is off for 1 lap, for qualifying (no laps) and for a missing lap length', () => {
    expect(wearRate(1, lap)).toBe(0);
    expect(wearRate(0, lap)).toBe(0);
    expect(wearRate(3, 0)).toBe(0);
    const t = createTyres();
    t.update(1, { speed: 80, lateral: 1, brake: 1 });
    expect(t.state()).toMatchObject({ wear: 0, grip: 1 });
  });
});

describe('wear sources', () => {
  it('distance, plus cornering, braking and wheelspin; more on kerbs and run-off', () => {
    const base = wearStep(1, { speed: 50 });
    expect(base).toBeCloseTo(50, 9);
    expect(wearStep(1, { speed: 50, lateral: 1 })).toBeCloseTo(50 * (1 + T.lateralGain), 9);
    expect(wearStep(1, { speed: 50, brake: 1 })).toBeCloseTo(50 * (1 + T.brakeGain), 9);
    expect(wearStep(1, { speed: 0, throttle: 1 })).toBeCloseTo(T.spinM, 9);
    expect(wearStep(1, { speed: T.spinSpeed, throttle: 1 })).toBeCloseTo(T.spinSpeed, 9);
    expect(wearStep(1, { speed: 50, surface: 'kerb' })).toBeCloseTo(50 * T.kerbScale, 9);
    for (const s of ['grass', 'gravel', 'asphalt']) expect(surfaceScale(s)).toBe(T.offScale);
    expect(surfaceScale('track')).toBe(1);
  });

  it('update adds rate x step, caps at 1, and fit() gives fresh tyres', () => {
    const t = createTyres({ laps: 3, lapLength: lap });
    t.update(1, { speed: 60 });
    expect(t.state().wear).toBeCloseTo(t.rate * 60, 12);
    for (let i = 0; i < 10000; i++) t.update(1, { speed: 90, lateral: 1 });
    expect(t.state().wear).toBe(1);
    expect(t.state().grip).toBeCloseTo(T.minGrip, 9);
    expect(t.state().cliff).toBe(true);
    t.fit();
    expect(t.state()).toMatchObject({ wear: 0, grip: 1, cliff: false });
  });
});

describe('grip effect on the car', () => {
  const straight = { curve: 0, runoff: { left: 'grass', right: 'grass' } };
  const bend = { curve: -3, runoff: { left: 'grass', right: 'grass' } };
  function worn(w) {
    const car = createPlayerCar();
    car.tyres = createTyres();
    car.tyres.setWear(w);
    return car;
  }

  it('braking is weaker on worn tyres', () => {
    const a = worn(0);
    const b = worn(1);
    for (const c of [a, b]) {
      c.speed = 80;
      c.update(0.5, { brake: 1 }, straight);
    }
    expect(80 - b.speed).toBeLessThan(80 - a.speed);
  });

  it('the car slides wider in a corner, by 1 / grip', () => {
    const a = worn(0);
    const b = worn(1);
    for (const c of [a, b]) {
      c.speed = 50;
      c.update(DT, { throttle: 0, steer: 0 }, bend);
    }
    expect(b.x / a.x).toBeCloseTo(1 / T.minGrip, 6);
  });

  it('traction is lower from a standstill but the top speed does not change', () => {
    const a = worn(0);
    const b = worn(1);
    for (const c of [a, b]) c.update(0.5, { throttle: 1 }, straight);
    expect(b.speed).toBeLessThan(a.speed);
    for (const c of [a, b]) {
      for (let i = 0; i < 60 * 40; i++) c.update(DT, { throttle: 1 }, straight);
    }
    expect(b.speed).toBeCloseTo(CONFIG.car.maxSpeed, 6);
    expect(a.speed).toBeCloseTo(CONFIG.car.maxSpeed, 6);
  });

  it('wears the player car as it drives', () => {
    const car = createPlayerCar();
    car.tyres = createTyres({ laps: 3, lapLength: lap });
    for (let i = 0; i < 600; i++) car.update(DT, { throttle: 1 }, straight);
    expect(car.tyres.state().wear).toBeGreaterThan(0);
  });
});

describe('AI pace follows its grip', () => {
  const segments = buildSegments(valle);
  const pace = buildPaceMap(valle, segments);
  const team = { id: 'aurora', name: 'Aurora', color: '#1FA39A', drivers: ['Kovac'] };
  function lapTime(w) {
    const car = createAiCar(team, 1);
    car.tyres = createTyres();
    car.tyres.setWear(w);
    let t = 0;
    let maxOff = 0;
    while (car.z < lap && t < 300) {
      car.update(DT, segments, { pace, cars: [] });
      t += DT;
      maxOff = Math.max(maxOff, car.offTime);
    }
    return { t, maxOff };
  }
  it('worn tyres: slower but still clean', () => {
    const fresh = lapTime(0);
    const half = lapTime(0.5);
    const dead = lapTime(1);
    expect(half.t).toBeGreaterThan(fresh.t);
    expect(dead.t).toBeGreaterThan(half.t + 5);
    expect(dead.maxOff).toBe(0);
  });
});

describe('tyre meter', () => {
  const theme = { hud: { accent: 'A', warn: 'W', danger: 'D' } };
  it('changes colour near and past the cliff', () => {
    expect(tyreColor({ wear: 0 }, theme)).toBe('A');
    expect(tyreColor({ wear: T.cliffWear * T.warnShare }, theme)).toBe('W');
    expect(tyreColor({ wear: T.cliffWear }, theme)).toBe('D');
  });
  it('sits above aero on keyboard and below the battery on touch, with gap between', () => {
    const vp = { width: 960, height: 540 };
    const k = meterLayout(vp);
    expect(k.aero.y - (k.tyres.y + k.tyres.h)).toBe(CONFIG.meters.gap);
    const t = meterLayout(vp, CONFIG.meters, 'touch');
    expect(t.tyres.y - (t.battery.y + t.battery.h)).toBe(CONFIG.meters.gap);
    expect(t.tyres.x).toBe(t.battery.x);
  });
});
