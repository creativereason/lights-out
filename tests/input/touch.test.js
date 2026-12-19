// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { touchLayout, readTouch, createTouch } from '../../src/input/touch.js';

const cfg = CONFIG.input.touch;
const layout = touchLayout({ width: 960, height: 540 }, cfg);
const ptr = (id, startX, startY, x = startX, y = startY) => ({ id, x, y, startX, startY });

describe('touchLayout', () => {
  it('matches the config at the reference size', () => {
    for (const name of Object.keys(cfg.zones)) expect(layout[name]).toEqual(cfg.zones[name]);
  });
  it('scales to another viewport', () => {
    const l = touchLayout({ width: 480, height: 270 }, cfg);
    expect(l.throttle).toEqual({ x: 415, y: 165, w: 60, h: 100 });
  });
  it('has no overlapping rects', () => {
    const names = Object.keys(layout);
    for (let i = 0; i < names.length; i += 1) {
      for (let j = i + 1; j < names.length; j += 1) {
        const a = layout[names[i]];
        const b = layout[names[j]];
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap, `${names[i]} vs ${names[j]}`).toBe(false);
      }
    }
  });
});

describe('readTouch', () => {
  it('is neutral with no touches', () => {
    expect(readTouch([], layout, cfg)).toEqual({ steer: 0, throttle: 0, brake: 0, buttons: { aero: false, boost: false, pause: false } });
  });
  it('steers by drag distance with the deadzone rescaled', () => {
    expect(readTouch([ptr(1, 200, 300, 270, 300)], layout, cfg).steer).toBe(1);
    expect(readTouch([ptr(1, 200, 300, 400, 300)], layout, cfg).steer).toBe(1);
    expect(readTouch([ptr(1, 200, 300, 165, 300)], layout, cfg).steer).toBeCloseTo(-(0.5 - 0.08) / 0.92, 6);
    expect(readTouch([ptr(1, 200, 300, 202, 300)], layout, cfg).steer).toBe(0);
  });
  it('steers 0 once the touch lifts', () => {
    expect(readTouch([ptr(1, 200, 300, 270, 300)], layout, cfg).steer).toBe(1);
    expect(readTouch([], layout, cfg).steer).toBe(0);
  });
  it('uses the first of two steer touches', () => {
    const r = readTouch([ptr(1, 100, 300, 170, 300), ptr(2, 300, 300, 230, 300)], layout, cfg);
    expect(r.steer).toBe(1);
  });
  it('keeps a steer touch steering after it slides into the throttle rect', () => {
    const r = readTouch([ptr(1, 200, 300, 880, 400)], layout, cfg);
    expect(r.throttle).toBe(0);
    expect(r.steer).toBe(1);
  });
  it('reads throttle and brake together', () => {
    const r = readTouch([ptr(1, 880, 400), ptr(2, 750, 450)], layout, cfg);
    expect(r.throttle).toBe(1);
    expect(r.brake).toBe(1);
  });
  it('reads buttons held', () => {
    const r = readTouch([ptr(1, 880, 270), ptr(2, 760, 300), ptr(3, 920, 30)], layout, cfg);
    expect(r.buttons).toEqual({ aero: true, boost: true, pause: true });
  });
  it('ignores a touch that starts outside every zone', () => {
    const r = readTouch([ptr(1, 500, 100, 880, 400)], layout, cfg);
    expect(r).toEqual({ steer: 0, throttle: 0, brake: 0, buttons: { aero: false, boost: false, pause: false } });
  });
});

describe('createTouch', () => {
  let canvas;
  let touch;
  const fire = (type, init) => {
    const e = new Event(type, { cancelable: true });
    const fields = { pointerType: 'touch', pointerId: 1, clientX: 0, clientY: 0, timeStamp: 0, ...init };
    for (const [k, v] of Object.entries(fields)) Object.defineProperty(e, k, { value: v });
    canvas.dispatchEvent(e);
    return e;
  };

  beforeEach(() => {
    canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () => ({ left: 10, top: 20, width: 480, height: 270 });
    canvas.setPointerCapture = () => {};
    touch = createTouch(canvas, cfg);
  });
  afterEach(() => touch.dispose());

  it('maps client coords to canvas px and tracks a drag', () => {
    expect(touch.used).toBe(false);
    const e = fire('pointerdown', { clientX: 110, clientY: 120 });
    expect(e.defaultPrevented).toBe(true);
    expect(touch.used).toBe(true);
    fire('pointermove', { clientX: 150, clientY: 140 });
    expect(touch.pointers()).toEqual([{ id: 1, x: 280, y: 240, startX: 200, startY: 200, startT: 0 }]);
    fire('pointerup', { clientX: 150, clientY: 140, timeStamp: 1000 });
    expect(touch.pointers()).toEqual([]);
  });
  it('ignores mouse and pen pointers', () => {
    fire('pointerdown', { pointerType: 'mouse' });
    expect(touch.used).toBe(false);
    expect(touch.pointers()).toEqual([]);
  });
  it('counts a short tap, ignores a drag and a long press, and clears after reading', () => {
    fire('pointerdown', { pointerId: 1, clientX: 110, clientY: 120, timeStamp: 100 });
    fire('pointerup', { pointerId: 1, clientX: 110, clientY: 120, timeStamp: 200 });
    fire('pointerdown', { pointerId: 2, clientX: 110, clientY: 120, timeStamp: 300 });
    fire('pointermove', { pointerId: 2, clientX: 210, clientY: 120, timeStamp: 350 });
    fire('pointerup', { pointerId: 2, clientX: 210, clientY: 120, timeStamp: 400 });
    fire('pointerdown', { pointerId: 3, clientX: 110, clientY: 120, timeStamp: 500 });
    fire('pointerup', { pointerId: 3, clientX: 110, clientY: 120, timeStamp: 1500 });
    fire('pointerdown', { pointerId: 4, clientX: 110, clientY: 120, timeStamp: 2000 });
    fire('pointercancel', { pointerId: 4, timeStamp: 2050 });
    expect(touch.taps()).toEqual([{ x: 200, y: 200 }]);
    expect(touch.taps()).toEqual([]);
  });
  it('stops listening after dispose', () => {
    touch.dispose();
    fire('pointerdown', {});
    expect(touch.pointers()).toEqual([]);
  });
});
