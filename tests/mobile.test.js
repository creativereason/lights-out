import { describe, it, expect } from 'vitest';
import { CONFIG } from '../src/config.js';
import { mediaMatches, pixelRatioFor, isStandalone, needsHomeScreenTip, enterFullscreen } from '../src/mobile.js';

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

describe('home screen and fullscreen (T-325)', () => {
  const win = (userAgent, extra = {}) => ({ navigator: { userAgent, ...extra }, matchMedia: () => ({ matches: false }) });
  it('the tip is for iPhone browsers only, not the installed app', () => {
    expect(needsHomeScreenTip(win('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0)'))).toBe(true);
    expect(needsHomeScreenTip(win('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0)', { standalone: true }))).toBe(false);
    expect(needsHomeScreenTip(win('Mozilla/5.0 (Linux; Android 16)'))).toBe(false);
    expect(isStandalone({ navigator: {}, matchMedia: (q) => ({ matches: q.includes('standalone') }) })).toBe(true);
  });
  it('asks for fullscreen then landscape, survives refusal and does nothing without the API', async () => {
    const calls = [];
    const w = win('Android');
    w.document = { documentElement: { requestFullscreen: async () => calls.push('full') } };
    w.screen = { orientation: { lock: async (o) => calls.push(o) } };
    expect(await enterFullscreen(w)).toBe(true);
    expect(calls).toEqual(['full', 'landscape']);
    w.document.documentElement.requestFullscreen = async () => { throw new Error('no gesture'); };
    expect(await enterFullscreen(w)).toBe(false);
    w.document.documentElement = {};
    expect(await enterFullscreen(w)).toBe(false);
  });
});
