import { describe, it, expect } from 'vitest';
import { CONFIG } from '../src/config.js';
import { mediaMatches, pixelRatioFor } from '../src/mobile.js';

describe('pixelRatioFor', () => {
  const render = { pixelRatio: 2, touchPixelRatio: 1.5 };
  it('uses the touch ratio for a coarse pointer', () => {
    expect(pixelRatioFor(true, render)).toBe(1.5);
  });
  it('keeps the desktop ratio otherwise', () => {
    expect(pixelRatioFor(false, render)).toBe(2);
  });
  it('reads the touch ratio from config', () => {
    expect(CONFIG.render.touchPixelRatio).toBe(1.5);
    expect(pixelRatioFor(true, CONFIG.render)).toBe(CONFIG.render.touchPixelRatio);
  });
});

describe('mediaMatches', () => {
  it('returns the matchMedia result', () => {
    const win = { matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }) };
    expect(mediaMatches('(pointer: coarse)', win)).toBe(true);
    expect(mediaMatches('(orientation: portrait)', win)).toBe(false);
  });
  it('returns false when matchMedia is missing', () => {
    expect(mediaMatches('(pointer: coarse)', {})).toBe(false);
    expect(mediaMatches('(pointer: coarse)', undefined)).toBe(false);
  });
});
