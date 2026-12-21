import { describe, it, expect } from 'vitest';
import { createScreens } from '../../src/ui/screens.js';
import { pauseQuitRect, pauseSoundRect, pauseButtonLabels, touchHintAlpha, pointInRect } from '../../src/ui/touchOverlay.js';
import { prewarmPlan, createPrewarmer, cappedBucket } from '../../src/engine/sprites.js';
import { spriteForSteer } from '../../src/game/car.js';
import { CONFIG } from '../../src/config.js';

describe('quit to title (T-318)', () => {
  it('goes from a paused quali or race to the title with no overlay', () => {
    for (const screen of ['quali', 'race']) {
      const s = createScreens(screen);
      s.send('pause');
      expect(s.send('quit')).toBe(true);
      expect(s.state()).toEqual({ screen: 'title', overlay: null });
      expect(s.send('start')).toBe(true); // the title works as normal afterwards
    }
  });
  it('is refused unless paused in quali or race', () => {
    const live = createScreens('race');
    expect(live.send('quit')).toBe(false);
    expect(live.state()).toEqual({ screen: 'race', overlay: null });
    for (const screen of ['title', 'grid', 'finish', 'results']) expect(createScreens(screen).send('quit')).toBe(false);
    const controls = createScreens('race');
    controls.send('pause');
    controls.send('openControls');
    expect(controls.send('quit')).toBe(false);
  });
  it('leaves resume working', () => {
    const s = createScreens('race');
    s.send('pause');
    expect(s.send('pause')).toBe(true);
    expect(s.state()).toEqual({ screen: 'race', overlay: null });
  });
  it('quit button stays inside the canvas and clear of the pause button', () => {
    const vp = { width: CONFIG.render.width, height: CONFIG.render.height };
    const r = pauseQuitRect(vp);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(vp.width);
    expect(r.y + r.h).toBeLessThanOrEqual(vp.height);
    const p = CONFIG.input.touch.zones.pause;
    expect(pointInRect(r, p.x + p.w / 2, p.y + p.h / 2)).toBe(false);
  });
});

describe('pause sound button (T-324)', () => {
  it('sits inside the canvas, clear of the quit and pause buttons', () => {
    const vp = { width: CONFIG.render.width, height: CONFIG.render.height };
    const s = pauseSoundRect(vp);
    const q = pauseQuitRect(vp);
    expect(s.x).toBeGreaterThan(q.x + q.w);
    expect(s.x + s.w).toBeLessThanOrEqual(vp.width);
    expect(s.y + s.h).toBeLessThanOrEqual(vp.height);
    const p = CONFIG.input.touch.zones.pause;
    expect(pointInRect(s, p.x + p.w / 2, p.y + p.h / 2)).toBe(false);
  });
  it('labels show the state and the key for the device', () => {
    expect(pauseButtonLabels(true, 'keyboard')).toEqual({ quit: 'Quit to title (Q)', sound: 'Sound: on (M)' });
    expect(pauseButtonLabels(false, 'touch')).toEqual({ quit: 'Quit to title', sound: 'Sound: off' });
    expect(pauseButtonLabels(true, 'pad').sound).toContain('D-pad');
  });
});

describe('touchHintAlpha', () => {
  it('holds, fades linearly, then is gone', () => {
    expect(touchHintAlpha(0, 5, 2)).toBe(1);
    expect(touchHintAlpha(5, 5, 2)).toBe(1);
    expect(touchHintAlpha(6, 5, 2)).toBeCloseTo(0.5);
    expect(touchHintAlpha(7, 5, 2)).toBe(0);
    expect(touchHintAlpha(99, 5, 2)).toBe(0);
  });
});

describe('sprite pre-warm', () => {
  const colors = ['#111111', '#222222'];
  const cfg = { carFrames: ['a', 'b'], carHeights: [24, 40], props: ['p'], propHeights: [8, 24] };
  it('lists every car frame, colour and bucket, then props', () => {
    const plan = prewarmPlan(colors, cfg, 8);
    const cars = plan.filter((i) => i.color);
    expect(cars.length).toBe(2 * 2 * 3); // frames x colours x buckets 24, 32, 40
    expect(new Set(cars.map((i) => i.height))).toEqual(new Set([24, 32, 40]));
    const props = plan.filter((i) => !i.color);
    expect(props.map((i) => i.height)).toEqual([8, 16, 24]);
    expect(plan.indexOf(props[0])).toBeGreaterThan(plan.indexOf(cars[cars.length - 1]));
  });
  it('real config produces a bounded list', () => {
    const plan = prewarmPlan(['#fff', '#000', '#f00', '#0f0', '#00f', '#ff0']);
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.length).toBeLessThan(CONFIG.render.maxCacheEntries);
  });
  it('spreads work: perFrame per step, nothing while too many are pending', () => {
    const calls = [];
    let pending = 0;
    const items = Array.from({ length: 7 }, (_, i) => ({ name: `s${i}`, color: '#fff', height: 8 }));
    const pw = createPrewarmer(items, { perFrame: 2, maxPending: 3, get: (n) => { calls.push(n); pending++; }, pendingCount: () => pending });
    expect(pw.step()).toBe(2);
    expect(pw.step()).toBe(1); // 3 pending: capped
    expect(pw.step()).toBe(0);
    pending = 0;
    expect(pw.step()).toBe(2);
    expect(pw.remaining()).toBe(2);
    pending = 0;
    pw.step();
    pw.step();
    expect(pw.done()).toBe(true);
    expect(calls.length).toBe(7);
  });
  it('caps huge buckets', () => {
    expect(cappedBucket(19096)).toBe(CONFIG.render.maxBucket);
    expect(cappedBucket(100)).toBe(104);
  });
});

describe('player wing frame', () => {
  it('uses the open frame when the wing is open and the closed frame otherwise', () => {
    expect(spriteForSteer(0, true).name).toBe('car/rear-open');
    expect(spriteForSteer(0, false).name).toBe('car/rear-closed');
  });
});
