import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createPlayerCar, spriteForSteer, countsAsLap, combineMods, NO_MODS } from '../../src/game/car.js';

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

  it('off the road, throttle does not raise speed and speed falls to 0', () => {
    const car = createPlayerCar();
    car.x = 1.2;
    car.speed = 80;
    car.update(STEP, throttle, straight);
    expect(car.speed).toBeLessThan(80);
    expect(car.speed).toBeCloseTo(80 - CONFIG.car.offRoadDecel * STEP, 8);

    const stepsToStop = Math.ceil(80 / CONFIG.car.offRoadDecel / STEP) + 2;
    drive(car, throttle, straight, stepsToStop);
    expect(car.speed).toBe(0);
    expect(Math.abs(car.x)).toBeGreaterThan(1);
  });

  it('back on the road inside the limit, throttle does nothing until offRoadHold has passed', () => {
    const car = createPlayerCar();
    car.x = 1.2;
    car.speed = 40;
    car.update(STEP, idle, straight);
    expect(car.leftZ).not.toBeNull();

    car.x = 0.4;
    car.update(STEP, throttle, straight);
    expect(car.speed).toBe(0);
    expect(car.hold).toBe(CONFIG.car.offRoadHold);

    const holdSteps = Math.round(CONFIG.car.offRoadHold / STEP);
    drive(car, throttle, straight, holdSteps - 1);
    expect(car.speed).toBe(0);

    drive(car, throttle, straight, holdSteps);
    car.update(STEP, throttle, straight);
    expect(car.speed).toBeGreaterThan(0);
  });

  it('still off at offLimit, resets to x 0, speed 0, and resetBack meters before the exit', () => {
    const car = createPlayerCar();
    car.z = 200;
    car.x = 1.2;
    car.speed = 80;
    car.update(STEP, throttle, straight);
    const exitZ = car.leftZ;
    expect(exitZ).toBe(200);

    const limitSteps = Math.round(CONFIG.car.offLimit / STEP) - 1;
    drive(car, throttle, straight, limitSteps);
    expect(car.x).toBe(0);
    expect(car.speed).toBe(0);
    expect(car.z).toBeCloseTo(exitZ - CONFIG.car.resetBack, 8);
    expect(car.hold).toBe(CONFIG.car.offRoadHold);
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
