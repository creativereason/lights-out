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
    expect(input.state).toEqual({ steer: 0, throttle: 0, brake: 0, aero: false, boost: false, device: 'keyboard' });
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

  it('M is a sound press for one update (T-324)', () => {
    down('KeyM');
    input.update(0.016);
    expect(input.pressed('sound')).toBe(true);
    input.update(0.016);
    expect(input.pressed('sound')).toBe(false);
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

    const other = key('keydown', 'KeyZ');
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

describe('createInput with a pad', () => {
  const btns = (on = {}) => Array.from({ length: 17 }, (_, i) => ({ pressed: !!on[i], value: on[i] ? 1 : 0 }));
  const mkPad = (axes = [0, 0, -1, -1], on = {}) => ({ connected: true, index: 0, id: 'test', mapping: '', axes, buttons: btns(on) });
  let target;
  let pads;
  let input;

  beforeEach(() => {
    target = new EventTarget();
    pads = [];
    input = createInput(target, undefined, () => pads);
  });
  afterEach(() => input.dispose());

  const down = (code) => target.dispatchEvent(key('keydown', code));

  it('uses the keyboard when no pad is connected', () => {
    down('ArrowUp');
    input.update(0.016);
    expect(input.state.device).toBe('keyboard');
    expect(input.state.throttle).toBe(1);
  });

  it('pad owns steer, throttle and brake, even with arrow keys down', () => {
    pads = [mkPad()];
    down('ArrowUp');
    down('ArrowRight');
    input.update(0.016);
    expect(input.state.device).toBe('pad');
    expect(input.state.steer).toBe(0);
    expect(input.state.throttle).toBe(0);
    expect(input.state.brake).toBe(0);
    pads = [mkPad([1, 0, 1, -1])];
    input.update(0.016);
    expect(input.state.steer).toBe(1);
    expect(input.state.throttle).toBe(1);
  });

  it('falls back to the keyboard when the pad is removed', () => {
    pads = [mkPad()];
    input.update(0.016);
    pads = [];
    down('ArrowUp');
    input.update(0.016);
    expect(input.state.device).toBe('keyboard');
    expect(input.state.throttle).toBe(1);
  });

  it('reports pad button presses once per press', () => {
    pads = [mkPad()];
    input.update(0.016);
    pads = [mkPad(undefined, { 0: 1, 12: 1 })];
    input.update(0.016);
    expect(input.pressed('confirm')).toBe(true);
    expect(input.pressed('up')).toBe(true);
    input.update(0.016);
    expect(input.pressed('confirm')).toBe(false);
    pads = [mkPad()];
    input.update(0.016);
    pads = [mkPad(undefined, { 9: 1 })];
    input.update(0.016);
    expect(input.pressed('pause')).toBe(true);
  });

  it('pad aero toggles and boost is held', () => {
    pads = [mkPad()];
    input.update(0.016);
    pads = [mkPad(undefined, { 2: 1, 5: 1 })];
    input.update(0.016);
    expect(input.state.aero).toBe(true);
    expect(input.state.boost).toBe(true);
    input.update(0.016);
    expect(input.state.aero).toBe(true);
  });

  it('keyboard pause still works with a pad connected', () => {
    pads = [mkPad()];
    down('Escape');
    input.update(0.016);
    expect(input.pressed('pause')).toBe(true);
  });

  it('does not treat a button held at connect as a press', () => {
    pads = [mkPad(undefined, { 0: 1 })];
    input.update(0.016);
    expect(input.pressed('confirm')).toBe(false);
  });
});

describe('keyboard menu actions', () => {
  it('reports confirm, back, controls and directions once per press', () => {
    const target = new EventTarget();
    const input = createInput(target, undefined, () => []);
    const d = (code) => target.dispatchEvent(key('keydown', code));
    d('Enter');
    d('Backspace');
    d('KeyC');
    d('ArrowLeft');
    d('KeyS');
    input.update(0.016);
    for (const a of ['confirm', 'back', 'controls', 'left', 'down']) expect(input.pressed(a)).toBe(true);
    expect(input.pressed('up')).toBe(false);
    input.update(0.016);
    expect(input.pressed('confirm')).toBe(false);
    input.dispose();
  });
});

describe('createInput with touch', () => {
  const btns = (on = {}) => Array.from({ length: 17 }, (_, i) => ({ pressed: !!on[i], value: on[i] ? 1 : 0 }));
  const mkPad = (axes = [0, 0, -1, -1], on = {}) => ({ connected: true, index: 0, id: 'test', mapping: '', axes, buttons: btns(on) });
  let target;
  let pads;
  let list;
  let used;
  let input;
  const fakeTouch = { pointers: () => list, get used() { return used; } };
  const p = (id, startX, startY, x = startX, y = startY) => ({ id, x, y, startX, startY });
  const down = (code) => target.dispatchEvent(key('keydown', code));
  const touchDown = (...pts) => { list = pts; used = true; };

  beforeEach(() => {
    target = new EventTarget();
    pads = [];
    list = [];
    used = false;
    input = createInput(target, undefined, () => pads, fakeTouch);
  });
  afterEach(() => input.dispose());

  it('keeps keyboard until a touch is used', () => {
    input.update(0.016);
    expect(input.state.device).toBe('keyboard');
  });

  it('touch owns steer, throttle and brake with no ramp', () => {
    touchDown(p(1, 200, 300, 270, 300), p(2, 880, 400), p(3, 750, 450));
    input.update(0.016);
    expect(input.state.device).toBe('touch');
    expect(input.state.steer).toBe(1);
    expect(input.state.throttle).toBe(1);
    expect(input.state.brake).toBe(1);
  });

  it('stays in touch mode after lifting, with neutral controls', () => {
    touchDown(p(1, 880, 400));
    input.update(0.016);
    list = [];
    input.update(0.016);
    expect(input.state.device).toBe('touch');
    expect(input.state.throttle).toBe(0);
  });

  it('aero toggles once per press, boost is a tap that stays on, pause is a press', () => {
    touchDown(p(1, 250, 220), p(2, 90, 220), p(3, 920, 30));
    input.update(0.016);
    expect(input.state.aero).toBe(true);
    expect(input.state.boost).toBe(true);
    expect(input.pressed('pause')).toBe(true);
    input.update(0.016);
    expect(input.state.aero).toBe(true);
    expect(input.pressed('pause')).toBe(false);
    list = [];
    input.update(0.016);
    expect(input.state.boost).toBe(true); // finger lifted, still boosting
    touchDown(p(2, 90, 220));
    input.update(0.016);
    expect(input.state.boost).toBe(false); // second tap
    touchDown(p(4, 250, 220));
    input.update(0.016);
    expect(input.state.aero).toBe(false);
  });

  it('a tapped boost ends with the brake, endBoost() or a key, and menus do not switch it (T-325)', () => {
    const tap = (live) => {
      list = [];
      input.update(0.016, live);
      touchDown(p(9, 90, 220));
      input.update(0.016, live);
      list = [];
      input.update(0.016, live);
      return input.state.boost;
    };
    expect(tap()).toBe(true);
    touchDown(p(1, 200, 400, 260, 400), p(2, 880, 400)); // steering and gas keep it on
    input.update(0.016);
    expect(input.state.boost).toBe(true);
    touchDown(p(3, 750, 450));
    input.update(0.016);
    expect(input.state.boost).toBe(false);
    expect(tap()).toBe(true);
    input.endBoost();
    input.update(0.016);
    expect(input.state.boost).toBe(false);
    expect(tap(false)).toBe(false);
  });

  it('switches touch, then keyboard, then touch again', () => {
    touchDown(p(1, 880, 400));
    input.update(0.016);
    expect(input.state.device).toBe('touch');
    list = [];
    down('ArrowUp');
    input.update(0.016);
    expect(input.state.device).toBe('keyboard');
    expect(input.state.throttle).toBe(1);
    touchDown(p(2, 750, 450));
    input.update(0.016);
    expect(input.state.device).toBe('touch');
    expect(input.state.throttle).toBe(0);
    expect(input.state.brake).toBe(1);
  });

  it('a connected idle pad does not take the device back from touch', () => {
    pads = [mkPad()];
    input.update(0.016);
    expect(input.state.device).toBe('pad');
    touchDown(p(1, 880, 400));
    input.update(0.016);
    list = [];
    input.update(0.016);
    input.update(0.016);
    expect(input.state.device).toBe('touch');
  });

  it('pad movement or a pad button takes the device back', () => {
    pads = [mkPad()];
    touchDown(p(1, 880, 400));
    input.update(0.016);
    list = [];
    pads = [mkPad([1, 0, -1, -1])];
    input.update(0.016);
    expect(input.state.device).toBe('pad');
    touchDown(p(1, 880, 400));
    pads = [mkPad()];
    input.update(0.016);
    expect(input.state.device).toBe('touch');
    list = [];
    pads = [mkPad(undefined, { 0: 1 })];
    input.update(0.016);
    expect(input.state.device).toBe('pad');
    expect(input.pressed('confirm')).toBe(true);
  });
});
