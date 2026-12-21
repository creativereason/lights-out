import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { meterLayout, batteryColor, tyreMeterColor, tyreColor } from '../../src/hud/meters.js';
import { BROADCAST } from '../../src/theme/broadcast.js';

const theme = {
  hud: {
    accent: '#ACC', warn: '#WARN', boost: '#B00', textDim: '#DIM', panel: '#P', panelEdge: '#PE', text: '#T',
    fontFamily: 'sans-serif',
  },
};

function inside(rect, vp) {
  return rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= vp.width && rect.y + rect.h <= vp.height;
}

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

describe('meterLayout', () => {
  const sizes = [
    { width: 960, height: 540 },
    { width: 1280, height: 720 },
    { width: 1920, height: 1080 },
  ];

  it.each(sizes)('keeps both meters inside the viewport %o', (vp) => {
    const { aero, battery } = meterLayout(vp);
    expect(inside(aero, vp)).toBe(true);
    expect(inside(battery, vp)).toBe(true);
  });

  it.each(sizes)('does not overlap, and aero sits above battery %o', (vp) => {
    const { aero, battery } = meterLayout(vp);
    expect(overlaps(aero, battery)).toBe(false);
    expect(aero.y + aero.h).toBeLessThanOrEqual(battery.y);
  });

  it('stacks the two meters with exactly gap between them', () => {
    const { aero, battery } = meterLayout({ width: 960, height: 540 });
    expect(battery.y - (aero.y + aero.h)).toBe(CONFIG.meters.gap);
  });

  it('sits at the bottom right, pad in from the edges', () => {
    const vp = { width: 960, height: 540 };
    const { battery } = meterLayout(vp);
    expect(battery.x + battery.w).toBe(vp.width - CONFIG.meters.pad);
    // Key hint sits below the battery: labelSize tall, pad from the bottom, gap above it.
    expect(battery.y + battery.h).toBe(vp.height - CONFIG.meters.pad - CONFIG.meters.labelSize - CONFIG.meters.gap);
  });

  it('uses barWidth for both meters', () => {
    const { aero, battery } = meterLayout({ width: 960, height: 540 });
    expect(aero.w).toBe(CONFIG.meters.barWidth);
    expect(battery.w).toBe(CONFIG.meters.barWidth);
    expect(aero.x).toBe(battery.x);
  });

  it('accepts a config override', () => {
    const vp = { width: 800, height: 600 };
    const config = { ...CONFIG.meters, pad: 30, gap: 4 };
    const { aero, battery } = meterLayout(vp, config);
    expect(battery.x + battery.w).toBe(vp.width - 30);
    expect(battery.y - (aero.y + aero.h)).toBe(4);
  });
});

describe('batteryColor', () => {
  const normal = { charge: 0.5, boosting: false, overtake: false, empty: false, low: false };

  it('returns accent when charge is normal and not boosting', () => {
    expect(batteryColor(normal, theme, 0)).toBe(theme.hud.accent);
  });

  it('returns boost while boosting', () => {
    expect(batteryColor({ ...normal, boosting: true }, theme, 0)).toBe(theme.hud.boost);
  });

  it('flashes between warn and textDim while low', () => {
    const low = { ...normal, low: true, charge: 0.1 };
    const hz = CONFIG.meters.flashHz;
    // sin(2 * pi * hz * t) is positive for the first half cycle and negative for the second.
    expect(batteryColor(low, theme, 0)).toBe(theme.hud.warn);
    expect(batteryColor(low, theme, 1 / (4 * hz))).toBe(theme.hud.warn);
    expect(batteryColor(low, theme, 3 / (4 * hz))).toBe(theme.hud.textDim);
    expect(batteryColor(low, theme, 5 / (4 * hz))).toBe(theme.hud.warn);
  });

  it('shows warn, not accent, when low and not boosting', () => {
    const low = { ...normal, low: true };
    const colors = new Set([0, 1, 2, 3].map((k) => batteryColor(low, theme, k / (4 * CONFIG.meters.flashHz))));
    expect(colors.has(theme.hud.accent)).toBe(false);
    expect(colors.has(theme.hud.warn)).toBe(true);
  });
});

describe('tyreMeterColor (T-322)', () => {
  const fresh = { wear: 0 };
  it('is the tyre colour while gripping', () => {
    expect(tyreMeterColor(fresh, BROADCAST, false, 0.3)).toBe(tyreColor(fresh, BROADCAST));
  });
  it('flashes between danger and text while sliding', () => {
    const period = 1 / (2 * CONFIG.meters.flashHz);
    const seen = new Set();
    for (let t = 0; t < period; t += period / 8) seen.add(tyreMeterColor(fresh, BROADCAST, true, t + 0.001));
    expect([...seen].sort()).toEqual([BROADCAST.hud.danger, BROADCAST.hud.text].sort());
  });
});
