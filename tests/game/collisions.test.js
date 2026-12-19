import { describe, it, expect } from 'vitest';
import { carsOverlap, startSpin, resolveCollisions } from '../../src/game/collisions.js';
import { CONFIG } from '../../src/config.js';

const C = CONFIG.collisions;
const SEG = 5;
const COUNT = 100;
const LAP = SEG * COUNT;
const mk = (z, x, speed = 0) => ({ z, x, speed, hold: 0, spin: 0 });
function track(sprites = {}) {
  return Array.from({ length: COUNT }, (_, i) => ({ index: i, z: i * SEG, sprites: sprites[i] ?? [] }));
}
const prop = (offset, hitWidth = 1) => ({ name: 'p', offset, hitWidth });

describe('carsOverlap', () => {
  it('true when close in z and x', () => {
    expect(carsOverlap(mk(50, 0), mk(52, 0.1), LAP)).toBe(true);
  });
  it('false when far in z or x', () => {
    expect(carsOverlap(mk(50, 0), mk(60, 0), LAP)).toBe(false);
    expect(carsOverlap(mk(50, 0), mk(52, 0.5), LAP)).toBe(false);
  });
  it('wraps across the lap end', () => {
    expect(carsOverlap(mk(LAP - 1, 0), mk(2, 0), LAP)).toBe(true);
    expect(carsOverlap(mk(LAP - 1, 0), mk(LAP + 10, 0), LAP)).toBe(false);
  });
});

describe('car-car resolution', () => {
  it('puts the rear car behind and caps its speed', () => {
    const rear = mk(50, 0, 30);
    const front = mk(52, 0.1, 25);
    const ev = resolveCollisions([rear, front], track(), 1 / 60);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ type: 'car', car: rear, other: front, spun: false });
    expect(rear.z).toBeCloseTo(front.z - C.carLength);
    expect(rear.speed).toBeCloseTo(25 * C.rearSpeedFactor);
    expect(rear.x).toBeLessThan(front.x);
  });
  it('works across the lap wrap', () => {
    const rear = mk(LAP - 1, 0, 30);
    const front = mk(1, 0, 25);
    resolveCollisions([front, rear], track(), 1 / 60);
    expect(rear.z).toBeCloseTo(LAP - 1 - (C.carLength - 2));
    expect(rear.z).toBeLessThan(LAP - 1);
  });
  it('spins only the rear car above the closing speed', () => {
    const rear = mk(50, 0, 60);
    const front = mk(52, 0, 10);
    const ev = resolveCollisions([rear, front], track(), 1 / 60);
    expect(ev[0].spun).toBe(true);
    expect(rear.spin).toBeGreaterThan(0);
    expect(rear.hold).toBeGreaterThanOrEqual(C.spinHold);
    expect(front.spin).toBe(0);
  });
  it('gentle bump does not spin', () => {
    const rear = mk(50, 0, 30);
    const front = mk(52, 0, 25);
    resolveCollisions([rear, front], track(), 1 / 60);
    expect(rear.spin).toBe(0);
  });
});

describe('spin', () => {
  it('startSpin sets spin, hold and speed', () => {
    const car = mk(0, 0, 50);
    startSpin(car);
    expect(car.spin).toBe(C.spinHold);
    expect(car.hold).toBe(C.spinHold);
    expect(car.speed).toBeCloseTo(50 * C.spinSpeedFactor);
  });
  it('counts down to 0', () => {
    const car = mk(0, 0, 50);
    startSpin(car);
    const segs = track();
    for (let i = 0; i < Math.round(C.spinHold * 60) + 2; i++) resolveCollisions([car], segs, 1 / 60);
    expect(car.spin).toBe(0);
  });
});

describe('props', () => {
  it('slows a car on a hit', () => {
    const car = mk(52, 1.2, 20);
    const ev = resolveCollisions([car], track({ 10: [prop(1.3)] }), 1 / 60);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ type: 'prop', car, spun: false });
    expect(car.speed).toBeCloseTo(20 * C.propSlowFactor);
  });
  it('spins on a fast hit', () => {
    const car = mk(52, 1.2, 50);
    const ev = resolveCollisions([car], track({ 10: [prop(1.3)] }), 1 / 60);
    expect(ev[0].spun).toBe(true);
    expect(car.spin).toBeGreaterThan(0);
  });
  it('checks the next segment too', () => {
    const car = mk(48, 1.2, 20);
    const ev = resolveCollisions([car], track({ 10: [prop(1.2)] }), 1 / 60);
    expect(ev).toHaveLength(1);
  });
  it('does not hit the same prop twice inside the cooldown', () => {
    const car = mk(52, 1.2, 20);
    const segs = track({ 10: [prop(1.3)] });
    resolveCollisions([car], segs, 1 / 60);
    car.speed = 20;
    expect(resolveCollisions([car], segs, 1 / 60)).toHaveLength(0);
    car.x = 0;
    resolveCollisions([car], segs, C.propHitCooldown + 0.01);
    car.x = 1.2;
    car.speed = 20;
    expect(resolveCollisions([car], segs, 1 / 60)).toHaveLength(1);
  });
  it('ignores a car outside the hit width', () => {
    const car = mk(52, 0, 20);
    expect(resolveCollisions([car], track({ 10: [prop(1.3)] }), 1 / 60)).toHaveLength(0);
    expect(car.speed).toBe(20);
  });
  it('ignores hitWidth 0 and missing sprites', () => {
    const segs = track({ 10: [prop(0, 0)] });
    segs[11].sprites = undefined;
    expect(resolveCollisions([mk(52, 0, 20)], segs, 1 / 60)).toHaveLength(0);
  });
});
