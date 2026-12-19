import { describe, it, expect } from 'vitest';
import { createBattery } from '../../src/game/battery.js';
import { CONFIG } from '../../src/config.js';

const cfg = { ...CONFIG.battery, startCharge: 0.5 };
const idle = { brake: 0, throttle: 0, speed: 0, boost: false, gapAhead: null };

describe('battery harvest', () => {
  it('full brake at ref speed adds harvestPerSecond per second', () => {
    const b = createBattery({ ...cfg, startCharge: 0 });
    b.update(1, { ...idle, brake: 1, speed: cfg.harvestRefSpeed });
    expect(b.state().charge).toBeCloseTo(cfg.harvestPerSecond);
  });
  it('below ref speed adds less', () => {
    const b = createBattery({ ...cfg, startCharge: 0 });
    b.update(1, { ...idle, brake: 1, speed: cfg.harvestRefSpeed / 2 });
    expect(b.state().charge).toBeCloseTo(cfg.harvestPerSecond / 2);
  });
  it('zero brake adds nothing', () => {
    const b = createBattery(cfg);
    b.update(1, { ...idle, speed: 80 });
    expect(b.state().charge).toBe(cfg.startCharge);
  });
  it('never exceeds 1', () => {
    const b = createBattery({ ...cfg, startCharge: 0.99 });
    b.update(5, { ...idle, brake: 1, speed: 90 });
    expect(b.state().charge).toBe(1);
  });
});

describe('battery boost', () => {
  it('drains drainPerSecond and applies boost scales', () => {
    const b = createBattery(cfg);
    b.update(1, { ...idle, throttle: 1, boost: true });
    expect(b.state().charge).toBeCloseTo(cfg.startCharge - cfg.drainPerSecond);
    expect(b.state().boosting).toBe(true);
    expect(b.modifiers()).toEqual({ accelScale: cfg.boostAccelScale, maxSpeedScale: cfg.boostMaxSpeedScale, centrifugalScale: 1, steerScale: 1 });
  });
  it('needs throttle > 0', () => {
    const b = createBattery(cfg);
    b.update(1, { ...idle, boost: true });
    expect(b.state().boosting).toBe(false);
    expect(b.state().charge).toBe(cfg.startCharge);
    expect(b.modifiers()).toEqual({ accelScale: 1, maxSpeedScale: 1, centrifugalScale: 1, steerScale: 1 });
  });
  it('clamps at 0 on a big step', () => {
    const b = createBattery({ ...cfg, startCharge: 0.1 });
    b.update(10, { ...idle, throttle: 1, boost: true });
    expect(b.state().charge).toBe(0);
  });
  it('stops when empty, clamps at 0, restarts only after harvest', () => {
    const b = createBattery({ ...cfg, startCharge: 0.1 });
    const on = { ...idle, throttle: 1, boost: true };
    for (let i = 0; i < 20; i++) b.update(0.1, on);
    expect(b.state().charge).toBeLessThanOrEqual(cfg.minToBoost + 1e-9);
    expect(b.state().boosting).toBe(false);
    expect(b.state().empty).toBe(true);
    b.update(0.1, on);
    expect(b.state().boosting).toBe(false);
    b.update(0.2, { ...idle, brake: 1, speed: 90 });
    b.update(0.1, on);
    expect(b.state().boosting).toBe(true);
  });
});

describe('battery overtake', () => {
  const on = { ...idle, throttle: 1, boost: true };
  it('gap 0.8 sets overtake and larger scales', () => {
    const b = createBattery(cfg);
    b.update(0.1, { ...on, gapAhead: 0.8 });
    expect(b.state().overtake).toBe(true);
    expect(b.modifiers().accelScale).toBe(cfg.overtakeAccelScale);
    expect(b.modifiers().maxSpeedScale).toBe(cfg.overtakeMaxSpeedScale);
  });
  it('gap 1.5 and null do not', () => {
    for (const gapAhead of [1.5, null]) {
      const b = createBattery(cfg);
      b.update(0.1, { ...on, gapAhead });
      expect(b.state().overtake).toBe(false);
      expect(b.modifiers().accelScale).toBe(cfg.boostAccelScale);
    }
  });
  it('no overtake without boosting', () => {
    const b = createBattery(cfg);
    b.update(0.1, { ...idle, gapAhead: 0.5 });
    expect(b.state().overtake).toBe(false);
  });
});

describe('battery flags and reset', () => {
  it('low and empty flags', () => {
    const b = createBattery({ ...cfg, startCharge: cfg.lowWarn });
    expect(b.state().low).toBe(true);
    expect(b.state().empty).toBe(false);
    const e = createBattery({ ...cfg, startCharge: 0 });
    expect(e.state().empty).toBe(true);
    expect(createBattery(cfg).state().low).toBe(false);
  });
  it('reset restores startCharge', () => {
    const b = createBattery(cfg);
    b.update(1, { ...idle, throttle: 1, boost: true });
    b.reset();
    expect(b.state().charge).toBe(cfg.startCharge);
    expect(b.state().boosting).toBe(false);
  });
});
