// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createInput } from '../../src/input/input.js';

function key(type, code, extra = {}) {
  return new KeyboardEvent(type, { code, cancelable: true, ...extra });
}

describe('createInput', () => {
  let target;
  let input;

  beforeEach(() => {
    target = new EventTarget();
    input = createInput(target, { steerRampSeconds: 0.15, steerReturnSeconds: 0.1 });
  });

  afterEach(() => {
    input.dispose();
  });

  const down = (code, extra) => target.dispatchEvent(key('keydown', code, extra));
  const up = (code) => target.dispatchEvent(key('keyup', code));

  it('starts neutral', () => {
    expect(input.state).toEqual({ steer: 0, throttle: 0, brake: 0, aero: false, boost: false });
  });

  it('ramps steer to 1 over steerRampSeconds', () => {
    down('ArrowRight');
    input.update(0.075);
    expect(input.state.steer).toBeCloseTo(0.5, 5);
    input.update(0.075);
    expect(input.state.steer).toBeCloseTo(1, 5);
    input.update(0.1);
    expect(input.state.steer).toBe(1);
  });

  it('ramps steer to -1 with KeyA', () => {
    down('KeyA');
    input.update(0.075);
    expect(input.state.steer).toBeCloseTo(-0.5, 5);
    input.update(1);
    expect(input.state.steer).toBe(-1);
  });

  it('returns steer to 0 over steerReturnSeconds after release', () => {
    down('ArrowRight');
    input.update(0.15);
    expect(input.state.steer).toBeCloseTo(1, 5);
    up('ArrowRight');
    input.update(0.05);
    expect(input.state.steer).toBeCloseTo(0.5, 5);
    input.update(0.05);
    expect(input.state.steer).toBeCloseTo(0, 5);
    input.update(0.1);
    expect(input.state.steer).toBe(0);
  });

  it('left and right held together cancel to target 0', () => {
    down('ArrowLeft');
    input.update(0.15);
    expect(input.state.steer).toBeCloseTo(-1, 5);
    down('ArrowRight');
    input.update(0.05);
    expect(input.state.steer).toBeCloseTo(-1 + 0.05 / 0.1, 5);
    input.update(0.1);
    expect(input.state.steer).toBeCloseTo(0, 5);
  });

  it('maps throttle and brake to 0 or 1', () => {
    expect(input.state.throttle).toBe(0);
    down('KeyW');
    input.update(0.016);
    expect(input.state.throttle).toBe(1);
    up('KeyW');
    input.update(0.016);
    expect(input.state.throttle).toBe(0);

    down('ArrowDown');
    input.update(0.016);
    expect(input.state.brake).toBe(1);
    up('ArrowDown');
    input.update(0.016);
    expect(input.state.brake).toBe(0);
  });

  it('toggles aero once per Space press and ignores key repeat', () => {
    down('Space');
    expect(input.state.aero).toBe(true);
    down('Space', { repeat: true });
    down('Space', { repeat: true });
    expect(input.state.aero).toBe(true);
    up('Space');
    down('Space');
    expect(input.state.aero).toBe(false);
  });

  it('tracks boost while Shift is held', () => {
    down('ShiftRight');
    expect(input.state.boost).toBe(true);
    up('ShiftRight');
    expect(input.state.boost).toBe(false);
  });

  it('reports pressed() only during the first update after keydown', () => {
    down('Space');
    expect(input.pressed('aero')).toBe(false);
    input.update(0.016);
    expect(input.pressed('aero')).toBe(true);
    input.update(0.016);
    expect(input.pressed('aero')).toBe(false);
  });

  it('reports pause and boost presses on the update after keydown', () => {
    down('KeyP');
    input.update(0.016);
    expect(input.pressed('pause')).toBe(true);
    expect(input.pressed('aero')).toBe(false);
    input.update(0.016);
    expect(input.pressed('pause')).toBe(false);

    down('ShiftLeft');
    input.update(0.016);
    expect(input.pressed('boost')).toBe(true);
    input.update(0.016);
    expect(input.pressed('boost')).toBe(false);
  });

  it('does not report a press for key repeat', () => {
    down('Escape');
    input.update(0.016);
    expect(input.pressed('pause')).toBe(true);
    down('Escape', { repeat: true });
    input.update(0.016);
    expect(input.pressed('pause')).toBe(false);
  });

  it('calls preventDefault on mapped keys only', () => {
    const mapped = key('keydown', 'ArrowUp');
    target.dispatchEvent(mapped);
    expect(mapped.defaultPrevented).toBe(true);

    const space = key('keydown', 'Space');
    target.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(true);

    const other = key('keydown', 'KeyQ');
    target.dispatchEvent(other);
    expect(other.defaultPrevented).toBe(false);
  });

  it('clears all held keys on blur', () => {
    down('ArrowRight');
    down('KeyW');
    down('ShiftLeft');
    input.update(0.15);
    expect(input.state.steer).toBeCloseTo(1, 5);
    expect(input.state.throttle).toBe(1);
    expect(input.state.boost).toBe(true);

    target.dispatchEvent(new Event('blur'));
    expect(input.state.boost).toBe(false);
    expect(input.state.throttle).toBe(0);
    input.update(0.15);
    expect(input.state.steer).toBeCloseTo(0, 5);
    expect(input.state.throttle).toBe(0);
  });

  it('dispose() removes listeners', () => {
    input.dispose();
    down('Space');
    expect(input.state.aero).toBe(false);
    down('ArrowUp');
    input.update(0.016);
    expect(input.state.throttle).toBe(0);
  });
});
