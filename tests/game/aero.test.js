import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createAero } from '../../src/game/aero.js';
import { NO_MODS } from '../../src/game/car.js';

const C = CONFIG.aero;
const run = (a, secs, input) => {
  for (let i = 0; i < Math.round(secs * 60); i++) a.update(1 / 60, input);
};

describe('aero', () => {
  it('is closed by default', () => {
    const a = createAero();
    expect(a.state()).toEqual({ open: false, amount: 0, inZone: false, armed: false });
    expect(a.modifiers()).toEqual(NO_MODS);
  });
  it('want outside a zone stays closed and armed', () => {
    const a = createAero();
    run(a, 1, { want: true, inZone: false, brake: 0 });
    expect(a.state().open).toBe(false);
    expect(a.state().armed).toBe(true);
    expect(a.state().amount).toBe(0);
  });
  it('opens inside a zone after switchSeconds', () => {
    const a = createAero();
    run(a, C.switchSeconds / 2, { want: true, inZone: true, brake: 0 });
    expect(a.state().amount).toBeCloseTo(0.5, 1);
    run(a, C.switchSeconds, { want: true, inZone: true, brake: 0 });
    expect(a.state()).toMatchObject({ open: true, amount: 1, inZone: true, armed: false });
    expect(a.modifiers().maxSpeedScale).toBeCloseTo(C.openMaxSpeedScale);
    expect(a.modifiers().centrifugalScale).toBeCloseTo(C.openCentrifugalScale);
  });
  it('braking above autoCloseBrake closes', () => {
    const a = createAero();
    run(a, 1, { want: true, inZone: true, brake: 0 });
    run(a, 1, { want: true, inZone: true, brake: C.autoCloseBrake + 0.01 });
    expect(a.state().open).toBe(false);
    expect(a.state().amount).toBe(0);
  });
  it('modifiers lerp by amount', () => {
    const a = createAero();
    run(a, C.switchSeconds / 2, { want: true, inZone: true, brake: 0 });
    const amt = a.state().amount;
    expect(a.modifiers().accelScale).toBeCloseTo(1 + (C.openAccelScale - 1) * amt);
    expect(a.modifiers().steerScale).toBeCloseTo(1 + (C.openSteerScale - 1) * amt);
  });
  it('reset closes', () => {
    const a = createAero();
    run(a, 1, { want: true, inZone: true, brake: 0 });
    a.reset();
    expect(a.state()).toEqual({ open: false, amount: 0, inZone: false, armed: false });
    expect(a.modifiers()).toEqual(NO_MODS);
  });
});
