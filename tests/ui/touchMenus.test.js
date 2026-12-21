import { describe, it, expect } from 'vitest';
import { createMenu } from '../../src/ui/screens.js';
import { titleRowRects, rowIndexAt, menuRowRects } from '../../src/ui/title.js';
import { settingsMenu, settingsRowRects, settingsTap, defaultSettings } from '../../src/ui/settings.js';
import { controlsRows } from '../../src/ui/controls.js';
import { touchBackRect, pointInRect } from '../../src/ui/touchOverlay.js';
import { touchLayout } from '../../src/input/touch.js';
import { CONFIG } from '../../src/config.js';

const vp = { width: CONFIG.render.width, height: CONFIG.render.height };
const titleMenu = createMenu([
  { id: 'race', label: 'Race', kind: 'action' },
  { id: 'settings', label: 'Settings', kind: 'action' },
  { id: 'controls', label: 'Controls', kind: 'action' },
]);

describe('titleRowRects', () => {
  it('returns one full-width rect per row, stacked from the menu top', () => {
    const rects = titleRowRects(vp, titleMenu);
    expect(rects.map((r) => r.id)).toEqual(['race', 'settings', 'controls']);
    const cfg = CONFIG.screens;
    expect(rects[0].y).toBe(cfg.menuTop + cfg.menuPad);
    expect(rects[1].y - rects[0].y).toBe(cfg.menuRowHeight);
    expect(rects[0].w).toBe(cfg.menuWidth);
    expect(rects[0].x).toBe((vp.width - cfg.menuWidth) / 2);
  });

  it('finds the row under a point', () => {
    const rects = titleRowRects(vp, titleMenu);
    const r = rects[1];
    expect(rowIndexAt(rects, r.x + 5, r.y + 5)).toBe(1);
    expect(rowIndexAt(rects, 2, 2)).toBe(-1);
  });
});

describe('settingsRowRects and settingsTap', () => {
  const menu = settingsMenu(defaultSettings());
  const rects = settingsRowRects(vp, menu);

  it('skips the title row and fits inside the panel', () => {
    const { panel } = menuRowRects(vp, menu, { title: 'x', hint: 'x' });
    expect(rects).toHaveLength(5); // T-322 added Brake hints
    expect(rects[0].y).toBe(panel.y + CONFIG.screens.menuPad + CONFIG.screens.menuRowHeight);
    expect(rects[4].y + rects[4].h).toBeLessThan(panel.y + panel.h);
    expect(panel.y).toBeGreaterThanOrEqual(0);
    expect(panel.y + panel.h).toBeLessThanOrEqual(vp.height);
  });

  it('decreases on the left third, increases on the right third, selects in the middle', () => {
    const r = rects[0];
    const y = r.y + r.h / 2;
    expect(settingsTap(vp, menu, { x: r.x + 10, y })).toEqual({ index: 0, delta: -1, back: false });
    expect(settingsTap(vp, menu, { x: r.x + r.w - 10, y })).toEqual({ index: 0, delta: 1, back: false });
    expect(settingsTap(vp, menu, { x: r.x + r.w / 2, y })).toEqual({ index: 0, delta: 0, back: false });
  });

  it('goes back from the Back row and ignores taps outside the rows', () => {
    const r = rects[4];
    expect(settingsTap(vp, menu, { x: r.x + 10, y: r.y + 5 }).back).toBe(true);
    expect(settingsTap(vp, menu, { x: 1, y: 1 }).index).toBe(-1);
  });
});

describe('controlsRows touch', () => {
  it('lists every action with a touch description', () => {
    const rows = controlsRows('touch');
    expect(rows.map((r) => r.action)).toEqual(['steer', 'throttle', 'brake', 'aero', 'boost', 'pause', 'controls']);
    for (const r of rows) expect(typeof r.keys).toBe('string');
    expect(rows.every((r) => r.keys.length > 0)).toBe(true);
  });
});

describe('touchBackRect', () => {
  it('scales with the viewport and stays clear of the driving zones', () => {
    const back = touchBackRect(vp);
    expect(back).toEqual(CONFIG.screens.touchBack);
    const half = touchBackRect({ width: vp.width / 2, height: vp.height / 2 });
    expect(half.w).toBe(back.w / 2);
    const layout = touchLayout(vp);
    expect(pointInRect(layout.steer, back.x + back.w / 2, back.y + back.h / 2)).toBe(false);
  });
});
