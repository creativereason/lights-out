import { describe, it, expect } from 'vitest';
import { readPad, pickPad, createPadRest } from '../../src/input/gamepad.js';

const btns = (n = 17, on = {}) =>
  Array.from({ length: n }, (_, i) => ({ pressed: !!on[i], value: on[i] ? 1 : 0 }));

const wheel = (axes, buttons = btns()) => ({ connected: true, mapping: '', axes, buttons });

describe('pickPad', () => {
  it('returns the first connected pad or null', () => {
    expect(pickPad([])).toBeNull();
    expect(pickPad([null, null])).toBeNull();
    const a = { connected: true, id: 'a' };
    expect(pickPad([null, a, { connected: true, id: 'b' }])).toBe(a);
    expect(pickPad([{ connected: false }])).toBeNull();
  });
});

describe('readPad', () => {
  it('returns null without a pad', () => {
    expect(readPad(null, createPadRest())).toBeNull();
  });

  it('applies the steer deadzone and reaches full steer', () => {
    const rest = createPadRest();
    expect(readPad(wheel([0.05, 0, 0, 0]), rest).steer).toBe(0);
    expect(readPad(wheel([1, 0, 0, 0]), rest).steer).toBe(1);
    expect(readPad(wheel([-1, 0, 0, 0]), rest).steer).toBe(-1);
    expect(readPad(wheel([0.5, 0, 0, 0]), rest).steer).toBeGreaterThan(0.4);
  });

  it('maps separate pedal axes with a rest of -1', () => {
    const rest = createPadRest();
    const idle = readPad(wheel([0, 0, -1, -1]), rest);
    expect(idle.throttle).toBe(0);
    expect(idle.brake).toBe(0);
    const full = readPad(wheel([0, 0, 1, 1]), rest);
    expect(full.throttle).toBe(1);
    expect(full.brake).toBe(1);
    expect(readPad(wheel([0, 0, 0, -1]), rest).throttle).toBeCloseTo(0.457, 2);
  });

  it('maps separate pedal axes with a rest of 0', () => {
    const rest = createPadRest();
    expect(readPad(wheel([0, 0, 0, 0]), rest).throttle).toBe(0);
    expect(readPad(wheel([0, 0, 1, 0]), rest).throttle).toBe(1);
    expect(readPad(wheel([0, 0, 0, 1]), rest).brake).toBe(1);
  });

  it('maps a rest of +1 as an inverted pedal', () => {
    const rest = createPadRest();
    expect(readPad(wheel([0, 0, 1, 1]), rest).throttle).toBe(0);
    expect(readPad(wheel([0, 0, -1, 1]), rest).throttle).toBe(1);
  });

  it('captures rest only from the first reading', () => {
    const rest = createPadRest();
    readPad(wheel([0, 0, -1, -1]), rest);
    expect(rest.captured).toBe(true);
    readPad(wheel([0, 0, 1, 1]), rest);
    expect(rest.values[2]).toBe(-1);
  });

  it('reads a shared throttle and brake axis', () => {
    const cfg = { deadzone: 0.08, steerAxis: 0, throttleAxis: 1, brakeAxis: 1, buttons: {} };
    const rest = createPadRest();
    readPad(wheel([0, 0]), rest, cfg);
    const t = readPad(wheel([0, 1]), rest, cfg);
    expect(t.throttle).toBe(1);
    expect(t.brake).toBe(0);
    const b = readPad(wheel([0, -1]), rest, cfg);
    expect(b.brake).toBe(1);
    expect(b.throttle).toBe(0);
  });

  it('reads a standard mapped pad through trigger button values', () => {
    const buttons = btns();
    buttons[7] = { pressed: true, value: 0.75 };
    buttons[6] = { pressed: false, value: 0.3 };
    const pad = { connected: true, mapping: 'standard', axes: [0.5, 0, 0, 0], buttons };
    const s = readPad(pad, createPadRest());
    expect(s.throttle).toBeGreaterThan(0.6);
    expect(s.brake).toBeGreaterThan(0.2);
    expect(s.steer).toBeGreaterThan(0.4);
  });

  it('reports buttons by name', () => {
    const s = readPad(wheel([0, 0, 0, 0], btns(17, { 0: 1, 9: 1, 12: 1 })), createPadRest());
    expect(s.buttons.confirm).toBe(true);
    expect(s.buttons.pause).toBe(true);
    expect(s.buttons.up).toBe(true);
    expect(s.buttons.back).toBe(false);
    expect(s.buttons.boost).toBe(false);
  });
});
