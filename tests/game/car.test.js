import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { surfaceAt, createPlayerCar, spriteForSteer, countsAsLap, combineMods, NO_MODS } from '../../src/game/car.js';

const STEP = CONFIG.loop.step;
const straight = { curve: 0 };
const left = { curve: -6 };
const right = { curve: 4 };

function drive(car, input, segment, steps = 1) {
  for (let i = 0; i < steps; i++) car.update(STEP, input, segment);
}

const idle = { steer: 0, throttle: 0, brake: 0 };
const throttle = { steer: 0, throttle: 1, brake: 0 };
const brake = { steer: 0, throttle: 0, brake: 1 };

describe('createPlayerCar', () => {
  it('starts at the origin, stopped and straight', () => {
    const car = createPlayerCar();
    expect(car.z).toBe(0);
    expect(car.x).toBe(0);
    expect(car.speed).toBe(0);
    expect(car.steer).toBe(0);
  });

  it('throttle raises speed by accel * dt and never exceeds maxSpeed', () => {
    const car = createPlayerCar();
    car.update(STEP, throttle, straight);
    expect(car.speed).toBeCloseTo(CONFIG.car.accel * STEP, 8);

    drive(car, throttle, straight, 600);
    expect(car.speed).toBe(CONFIG.car.maxSpeed);
  });

  it('brake lowers speed and never goes below 0', () => {
    const car = createPlayerCar();
    car.speed = 40;
    car.update(STEP, brake, straight);
    expect(car.speed).toBeLessThan(40 - CONFIG.car.brake * 0.6 * STEP);

    drive(car, brake, straight, 120);
    expect(car.speed).toBe(0);
  });

  it('coasts down when throttle and brake are both released', () => {
    const car = createPlayerCar();
    car.speed = 20;
    car.update(STEP, idle, straight);
    expect(car.speed).toBeLessThan(20 - CONFIG.car.coastDecel * STEP);
  });

  const decel = (v, input, mods) => {
    const car = createPlayerCar();
    car.speed = v;
    car.update(STEP, input, straight, mods);
    return (v - car.speed) / STEP;
  };

  it('lift-off decel is about 15 m/s^2 at 95 m/s and near coastDecel at 30 m/s', () => {
    expect(decel(95, idle)).toBeGreaterThan(14);
    expect(decel(95, idle)).toBeLessThan(16);
    expect(decel(30, idle)).toBeGreaterThan(CONFIG.car.coastDecel);
    expect(decel(30, idle)).toBeLessThan(CONFIG.car.coastDecel + 1.5);
  });

  it('brake is stronger at high speed than at low speed', () => {
    const hi = decel(95, brake);
    const lo = decel(30, brake);
    expect(hi).toBeGreaterThan(lo);
    expect(hi).toBeGreaterThanOrEqual(CONFIG.car.brake);
    expect(lo).toBeGreaterThan(CONFIG.car.brake * CONFIG.car.brakeLowFactor);
  });

  it('reaches maxSpeed within 1 m/s on full throttle, and the aero-open top speed is higher', () => {
    const a = createPlayerCar();
    for (let i = 0; i < 60 * 40; i++) a.update(STEP, throttle, straight);
    expect(a.speed).toBeGreaterThan(CONFIG.car.maxSpeed - 1);
    const b = createPlayerCar();
    const open = { ...NO_MODS, maxSpeedScale: 1.06 };
    for (let i = 0; i < 60 * 40; i++) b.update(STEP, throttle, straight, open);
    expect(b.speed).toBeGreaterThan(CONFIG.car.maxSpeed * 1.06 - 1);
    expect(b.speed).toBeGreaterThan(a.speed + 4);
  });

  it('does not change x when steering at speed 0', () => {
    const car = createPlayerCar();
    car.update(STEP, { steer: 1, throttle: 0, brake: 0 }, straight);
    expect(car.x).toBe(0);
  });

  it('moves x with steer, scaled by speed', () => {
    const slow = createPlayerCar();
    slow.speed = CONFIG.car.maxSpeed / 2;
    slow.update(STEP, { steer: 1, throttle: 1, brake: 0 }, straight);

    const fast = createPlayerCar();
    fast.speed = CONFIG.car.maxSpeed;
    fast.update(STEP, { steer: 1, throttle: 1, brake: 0 }, straight);

    expect(slow.x).toBeGreaterThan(0);
    expect(fast.x).toBeGreaterThan(slow.x);
    expect(fast.x).toBeCloseTo(CONFIG.car.steerRate * STEP, 5);
  });

  it('full steer for half a second at max speed stays on the road from the centre', () => {
    const car = createPlayerCar();
    car.speed = CONFIG.car.maxSpeed;
    const steps = Math.round(0.5 / STEP);
    for (let i = 0; i < steps; i++) {
      car.speed = CONFIG.car.maxSpeed;
      car.update(STEP, { steer: 1, throttle: 1, brake: 0 }, straight);
    }
    expect(car.x).toBeGreaterThan(0.2);
    expect(car.x).toBeLessThan(1);
  });

  it('left curve pushes x positive and right curve pushes x negative', () => {
    const leftCar = createPlayerCar();
    leftCar.speed = CONFIG.car.maxSpeed;
    leftCar.update(STEP, throttle, left);
    expect(leftCar.x).toBeGreaterThan(0);

    const rightCar = createPlayerCar();
    rightCar.speed = CONFIG.car.maxSpeed;
    rightCar.update(STEP, throttle, right);
    expect(rightCar.x).toBeLessThan(0);
  });

  it('curve push scales with speed squared', () => {
    const half = createPlayerCar();
    half.speed = CONFIG.car.maxSpeed / 2;
    half.update(STEP, throttle, left);
    const halfDx = half.x;

    const full = createPlayerCar();
    full.speed = CONFIG.car.maxSpeed;
    full.update(STEP, throttle, left);
    // Half speed should be about a quarter of the push. Allow a little slack
    // because throttle changes speed during the step.
    expect(full.x).toBeGreaterThan(halfDx * 3);
  });

  it('past the kerb, the car still accelerates on grass, and speed above grassMaxSpeed falls to it', () => {
    const car = createPlayerCar();
    car.x = 1.6;
    car.speed = 60;
    car.update(STEP, throttle, straight);
    expect(car.speed).toBeCloseTo(60 - CONFIG.car.grassOverDecel * STEP, 8);
    drive(car, throttle, straight, 120);
    expect(car.speed).toBeCloseTo(CONFIG.car.grassMaxSpeed, 5);
  });

  it('grass: brake works at half strength', () => {
    const a = createPlayerCar();
    const b = createPlayerCar();
    a.x = b.x = 1.6;
    a.speed = b.speed = 20;
    a.update(STEP, brake, straight);
    b.update(STEP, idle, straight);
    expect(b.speed - a.speed).toBeCloseTo(CONFIG.car.brake * 0.5 * STEP, 8);
  });

  it('grass: steering back onto the track works at 10 m/s', () => {
    const car = createPlayerCar();
    car.x = 1.6;
    car.speed = 10;
    for (let i = 0; i < 240 && Math.abs(car.x) > 1; i++) car.update(STEP, { steer: -1, throttle: 1, brake: 0 }, straight);
    expect(Math.abs(car.x)).toBeLessThanOrEqual(1);
  });

  it('rejoining from grass gives no hold and no speed reset', () => {
    const car = createPlayerCar();
    car.x = 1.6;
    car.speed = 30;
    car.update(STEP, throttle, straight);
    expect(car.leftZ).not.toBeNull();
    expect(car.surface).toBe('grass');

    car.x = 0.4;
    car.update(STEP, throttle, straight);
    expect(car.leftZ).toBeNull();
    expect(car.offTime).toBe(0);
    expect(car.hold).toBe(0);
    expect(car.speed).toBeGreaterThan(20);
  });

  it('still on grass at offLimit, resets to x 0, speed 0, and resetBack meters before the exit', () => {
    const car = createPlayerCar();
    car.z = 200;
    car.x = 1.6;
    car.speed = 20;
    car.update(STEP, idle, straight);
    const exitZ = car.leftZ;
    expect(exitZ).toBe(200);

    // Sit still: keep it from creeping past the wall or back on.
    car.speed = 0;
    let reset = false;
    for (let i = 0; i < 300 && !reset; i++) {
      car.x = 1.6;
      car.speed = 0;
      car.update(STEP, idle, straight);
      reset = car.x === 0;
    }
    expect(reset).toBe(true);
    expect(car.speed).toBe(0);
    expect(car.z).toBeCloseTo(exitZ - CONFIG.car.resetBack, 8);
    expect(car.hold).toBe(CONFIG.car.offRoadHold);
  });

  it('past wallEdge, the car resets at once', () => {
    const car = createPlayerCar();
    car.z = 300;
    car.x = CONFIG.car.wallEdge + 0.1;
    car.speed = 30;
    car.update(STEP, throttle, straight);
    expect(car.x).toBe(0);
    expect(car.speed).toBe(0);
    expect(car.z).toBeCloseTo(300 - CONFIG.car.resetBack, 8);
    expect(car.hold).toBe(CONFIG.car.offRoadHold);
  });

  it('kerb: throttle accelerates to the capped top speed, with no timer, reset or hold', () => {
    const car = createPlayerCar();
    car.x = 1.1;
    car.speed = 60;
    for (let i = 0; i < 60 * 30; i++) {
      car.x = 1.1;
      car.update(STEP, throttle, straight);
      expect(car.leftZ).toBeNull();
      expect(car.hold).toBe(0);
    }
    expect(car.surface).toBe('kerb');
    const cap = CONFIG.car.maxSpeed * CONFIG.car.kerbMaxSpeedScale;
    expect(car.speed).toBeGreaterThan(60);
    expect(car.speed).toBeLessThanOrEqual(cap + 1e-9);
    expect(car.speed).toBeGreaterThan(cap - 4);
    expect(car.offTime).toBe(0);
  });

  it('gravel: from 60 m/s the car nearly stops in a short distance, then resets after gravelLimit', () => {
    const car = createPlayerCar();
    const gravel = { curve: 0, runoff: { left: 'grass', right: 'gravel' } };
    car.z = 100;
    car.x = 1.6;
    car.speed = 60;
    let stopZ = null;
    let resetAt = null;
    for (let i = 0; i < 60 * 6; i++) {
      car.update(STEP, throttle, gravel);
      if (stopZ == null && car.speed < CONFIG.car.gravelStuckSpeed) stopZ = car.z;
      if (car.hold > 0) {
        resetAt = i * STEP;
        break;
      }
    }
    expect(stopZ - 100).toBeLessThan(70);
    expect(resetAt).not.toBeNull();
    expect(resetAt).toBeLessThan(60 / CONFIG.car.gravelDecel + CONFIG.car.gravelLimit + 0.3);
  });

  it('the same entry on grass does not reset if the player drives back', () => {
    const car = createPlayerCar();
    car.x = 1.6;
    car.speed = 60;
    for (let i = 0; i < 200 && Math.abs(car.x) > 1; i++) car.update(STEP, { steer: -1, throttle: 1, brake: 0 }, straight);
    expect(Math.abs(car.x)).toBeLessThanOrEqual(1);
    expect(car.hold).toBe(0);
    expect(car.z).toBeGreaterThan(0);
  });

  it('advances z by speed * dt', () => {
    const car = createPlayerCar();
    car.speed = 50;
    car.update(STEP, throttle, straight);
    expect(car.z).toBeCloseTo(car.speed * STEP, 8);
  });

  it('copies steer from the input state', () => {
    const car = createPlayerCar();
    car.speed = 10;
    car.update(STEP, { steer: -0.4, throttle: 0, brake: 0 }, straight);
    expect(car.steer).toBe(-0.4);
  });
});

describe('surfaceAt', () => {
  const seg = { runoff: { left: 'asphalt', right: 'gravel' } };
  it('maps zones on both sides', () => {
    expect(surfaceAt(0, seg)).toBe('track');
    expect(surfaceAt(1, seg)).toBe('track');
    expect(surfaceAt(-1, seg)).toBe('track');
    expect(surfaceAt(1.1, seg)).toBe('kerb');
    expect(surfaceAt(-CONFIG.car.kerbEdge, seg)).toBe('kerb');
    expect(surfaceAt(CONFIG.car.kerbEdge + 0.01, seg)).toBe('gravel');
    expect(surfaceAt(-(CONFIG.car.kerbEdge + 0.01), seg)).toBe('asphalt');
    expect(surfaceAt(CONFIG.car.wallEdge, seg)).toBe('gravel');
  });
  it('defaults to grass without run-off data', () => {
    expect(surfaceAt(1.6, { curve: 0 })).toBe('grass');
    expect(surfaceAt(-1.6, undefined)).toBe('grass');
    expect(surfaceAt(1.6, { runoff: { left: 'gravel' } })).toBe('grass');
  });
});

describe('countsAsLap', () => {
  it('does not count a reset that moves z backward across the start line', () => {
    expect(countsAsLap(10, -70, 4200)).toBe(false);
  });

  it('counts a forward cross of the lap line', () => {
    expect(countsAsLap(4190, 4210, 4200)).toBe(true);
  });
});

describe('spriteForSteer', () => {
  it('uses the closed rear frame inside the threshold', () => {
    expect(spriteForSteer(0)).toEqual({ name: 'car/rear-closed', flip: false });
    expect(spriteForSteer(CONFIG.car.steerSpriteThreshold)).toEqual({
      name: 'car/rear-closed',
      flip: false,
    });
    expect(spriteForSteer(-CONFIG.car.steerSpriteThreshold)).toEqual({
      name: 'car/rear-closed',
      flip: false,
    });
  });

  it('uses the turn frame beyond the threshold, mirrored for left', () => {
    expect(spriteForSteer(0.31)).toEqual({ name: 'car/rear-turn-right', flip: false });
    expect(spriteForSteer(-0.31)).toEqual({ name: 'car/rear-turn-right', flip: true });
  });
});

describe('hold off the road', () => {
  it('counts down while the car is on the grass', () => {
    const car = createPlayerCar();
    car.x = 1.5;
    car.speed = 10;
    car.hold = 1;
    drive(car, idle, straight, Math.round(1 / STEP) + 2);
    expect(car.hold).toBe(0);
  });
});

describe('car modifiers', () => {
  it('maxSpeedScale lets the car pass maxSpeed', () => {
    const car = createPlayerCar();
    for (let i = 0; i < 60 * 40; i++) car.update(1 / 60, { throttle: 1 }, { curve: 0 }, { ...NO_MODS, maxSpeedScale: 1.1 });
    expect(car.speed).toBeGreaterThan(CONFIG.car.maxSpeed);
    expect(car.speed).toBeCloseTo(CONFIG.car.maxSpeed * 1.1, 5);
  });
  it('centrifugalScale 2 doubles the curve push', () => {
    const a = createPlayerCar();
    const b = createPlayerCar();
    a.speed = b.speed = 50;
    a.update(1 / 60, {}, { curve: 3 });
    b.update(1 / 60, {}, { curve: 3 }, { ...NO_MODS, centrifugalScale: 2 });
    expect(b.x).toBeCloseTo(a.x * 2, 9);
  });
  it('accelScale and steerScale apply', () => {
    const a = createPlayerCar();
    const b = createPlayerCar();
    a.speed = b.speed = 20;
    a.update(1 / 60, { throttle: 1, steer: 1 }, { curve: 0 });
    b.update(1 / 60, { throttle: 1, steer: 1 }, { curve: 0 }, { ...NO_MODS, accelScale: 2, steerScale: 0.5 });
    // Drag is the same for both, so add it back before comparing the accel parts.
    const dragStep = CONFIG.car.dragCoeff * 400 * CONFIG.car.throttleDragShare / 60;
    expect(b.speed - 20 + dragStep).toBeCloseTo((a.speed - 20 + dragStep) * 2, 9);
    expect(b.x).toBeCloseTo(a.x * 0.5, 4);
  });
  it('combineMods multiplies and skips undefined', () => {
    const m = combineMods({ ...NO_MODS, accelScale: 2 }, undefined, { ...NO_MODS, accelScale: 1.5, steerScale: 0.5 });
    expect(m).toEqual({ accelScale: 3, maxSpeedScale: 1, centrifugalScale: 1, steerScale: 0.5 });
    expect(combineMods()).toEqual(NO_MODS);
  });
  it('spriteForSteer shows rear-open when straight', () => {
    expect(spriteForSteer(0, true)).toEqual({ name: 'car/rear-open', flip: false });
    expect(spriteForSteer(0.9, true)).toEqual({ name: 'car/rear-turn-right', flip: false });
    expect(spriteForSteer(-0.9, true)).toEqual({ name: 'car/rear-turn-right', flip: true });
  });
});
