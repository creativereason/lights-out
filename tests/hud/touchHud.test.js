import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { meterLayout } from '../../src/hud/meters.js';
import { readoutRect } from '../../src/hud/hud.js';
import { towerConfig, lowerThirdConfig, towerRect, lowerThirdRect } from '../../src/hud/tower.js';
import { touchLayout } from '../../src/input/touch.js';
import { pointInRect, qualiBannerRect } from '../../src/ui/touchOverlay.js';
import { brakeCueRect, cueAlpha } from '../../src/hud/brakeCue.js';

const vp = { width: 960, height: 540 };
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const zones = touchLayout(vp);
const meters = meterLayout(vp, CONFIG.meters, 'touch');
const touchRects = {
  aero: meters.aero,
  battery: meters.battery,
  tyres: meters.tyres, // T-601
  readoutLap: readoutRect(vp, true, 'touch'),
  readout: readoutRect(vp, false, 'touch'),
  tower: towerRect(10, towerConfig()),
  lowerThird: lowerThirdRect(vp, lowerThirdConfig()),
  banner: qualiBannerRect(vp),
  brakeCue: brakeCueRect(vp), // T-322
};

describe('touch HUD layout (T-208)', () => {
  for (const [name, rect] of Object.entries(touchRects)) {
    it(`${name} clears every touch zone`, () => {
      for (const [zone, z] of Object.entries(zones)) expect(overlap(rect, z), `${name} vs ${zone}`).toBe(false);
    });
  }
  it('meters do not overlap the speed panel and stay on canvas', () => {
    expect(overlap(meters.aero, touchRects.readoutLap)).toBe(false);
    expect(meters.battery.y + meters.battery.h).toBeLessThan(vp.height);
    expect(touchRects.readoutLap.x + touchRects.readoutLap.w).toBeLessThan(890);
  });
  it('keyboard and pad layouts are unchanged', () => {
    for (const device of ['keyboard', 'pad', undefined]) {
      expect(meterLayout(vp, CONFIG.meters, device)).toEqual(meterLayout(vp));
    }
    const m = meterLayout(vp);
    expect(m.aero.x).toBe(794);
    expect(m.aero.h).toBe(34);
    expect(m.battery.x).toBe(794);
    expect(readoutRect(vp, false, 'keyboard')).toEqual({ x: 794, y: 16, w: 150, h: 54 });
    expect(readoutRect(vp, true, 'pad')).toEqual({ x: 794, y: 16, w: 150, h: 76 });
    expect(towerRect(10)).toEqual({ x: 16, y: 16, w: 190, h: 6 * 24 + 8 });
    expect(lowerThirdRect(vp)).toEqual({ x: 16, y: 540 - 36 - 56, w: 360, h: 56 });
  });
  it('a tap inside the quali banner hits, outside does not', () => {
    const b = qualiBannerRect(vp);
    expect(pointInRect(b, b.x + b.w / 2, b.y + b.h / 2)).toBe(true);
    expect(pointInRect(b, b.x + b.w / 2, b.y + b.h + 20)).toBe(false);
    expect(pointInRect(b, 5, 5)).toBe(false);
  });
});

describe('brake cue chip (T-322)', () => {
  it('sits under the quali banner and the start lights, on canvas, clear of the tower and readout', () => {
    const r = brakeCueRect(vp);
    const banner = qualiBannerRect(vp);
    expect(r.y).toBeGreaterThanOrEqual(banner.y + banner.h);
    expect(r.y).toBeGreaterThanOrEqual(CONFIG.lights.y + CONFIG.lights.radius + CONFIG.lights.panelPad);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(vp.width);
    for (const other of [towerRect(10, towerConfig()), readoutRect(vp, true, 'touch'), readoutRect(vp, true, 'keyboard'), meters.aero]) {
      expect(overlap(r, other)).toBe(false);
    }
  });

  it('fades in with a corner ahead and out on straights', () => {
    const info = { state: 'info' };
    let a = 0;
    for (let i = 0; i < 60; i++) a = cueAlpha(a, info, 1 / 60);
    expect(a).toBe(1);
    a = cueAlpha(a, { state: 'none' }, 1 / 60);
    expect(a).toBeLessThan(1);
    for (let i = 0; i < 60; i++) a = cueAlpha(a, { state: 'none' }, 1 / 60);
    expect(a).toBe(0);
  });
});
