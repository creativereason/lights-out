import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createEngineSound, engineHz, crowdLevel, nearestSpriteDistances } from '../../src/audio/engineSound.js';
import { fakeAudioContext } from './fakeAudioContext.js';

const E = CONFIG.audio.engine;
const MAX = 95;
const base = { speed: 50, maxSpeed: MAX, throttle: 1, boost: false, open: false, crowd: 0.5, active: true };

describe('engineHz', () => {
  it('stays within idle and top for any speed', () => {
    for (let v = -10; v <= 200; v += 0.5) {
      const hz = engineHz(v, MAX, E);
      expect(hz).toBeGreaterThanOrEqual(E.idleHz);
      expect(hz).toBeLessThanOrEqual(E.topHz);
    }
    expect(engineHz(0, MAX, E)).toBeCloseTo(E.idleHz);
    expect(engineHz(MAX, MAX, E)).toBeCloseTo(E.topHz);
  });

  it('climbs within each gear and drops at each shift', () => {
    const gearWidth = MAX / E.gears;
    for (let g = 0; g < E.gears; g++) {
      const a = g * gearWidth + 0.01;
      const b = (g + 1) * gearWidth - 0.01;
      let prev = engineHz(a, MAX, E);
      for (let v = a; v <= b; v += 0.05) {
        const hz = engineHz(v, MAX, E);
        expect(hz).toBeGreaterThanOrEqual(prev - 1e-9);
        prev = hz;
      }
      if (g < E.gears - 1) expect(engineHz((g + 1) * gearWidth + 0.01, MAX, E)).toBeLessThan(engineHz(b, MAX, E));
    }
  });
});

describe('crowdLevel', () => {
  it('is 1 near, 0 far, and falls between', () => {
    const c = CONFIG.audio.crowd;
    expect(crowdLevel(0, c)).toBe(1);
    expect(crowdLevel(c.nearM, c)).toBe(1);
    expect(crowdLevel(c.farM, c)).toBe(0);
    expect(crowdLevel(1e6, c)).toBe(0);
    expect(crowdLevel(Infinity, c)).toBe(0);
    const mid = crowdLevel((c.nearM + c.farM) / 2, c);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(crowdLevel(c.nearM + 20, c)).toBeGreaterThan(crowdLevel(c.nearM + 60, c));
  });
});

describe('nearestSpriteDistances', () => {
  const segs = Array.from({ length: 10 }, () => ({ sprites: [] }));
  it('measures around the lap in both directions', () => {
    segs[1].sprites.push({ name: 'trackside/grandstand' });
    segs[2].sprites.push({ name: 'other' });
    const d = nearestSpriteDistances(segs, 10);
    expect(d[1]).toBe(0);
    expect(d[3]).toBe(20);
    expect(d[9]).toBe(20); // wraps: 9 -> 0 -> 1
    expect(d[6]).toBe(50);
  });
  it('is Infinity everywhere with no grandstand', () => {
    const d = nearestSpriteDistances([{}, { sprites: [] }], 10);
    expect(d).toEqual([Infinity, Infinity]);
  });
});

describe('createEngineSound', () => {
  it('is a silent no-op with no context', () => {
    const s = createEngineSound(CONFIG.audio, () => null);
    expect(() => {
      s.update(base);
      s.unlock();
      s.setMuted(true);
      s.setMuted(false);
      s.update({ ...base, active: false });
      s.dispose();
      s.update(base);
    }).not.toThrow();
    const none = createEngineSound(CONFIG.audio, null);
    expect(() => { none.update(base); none.unlock(); none.dispose(); }).not.toThrow();
  });

  it('makes no context until it has something to play', () => {
    let made = 0;
    const s = createEngineSound(CONFIG.audio, () => { made++; return fakeAudioContext(); });
    s.update({ ...base, active: false });
    expect(made).toBe(0);
    s.update(base);
    expect(made).toBe(1);
  });

  it('builds two oscillators and two noise sources, and is silent when inactive or muted', () => {
    const ctx = fakeAudioContext();
    const s = createEngineSound(CONFIG.audio, () => ctx);
    s.update(base);
    expect(ctx.oscs).toHaveLength(3); // saw, square, whine (T-320)
    expect(ctx.sources).toHaveLength(2);
    const master = ctx.gains[0];
    expect(master.gain.targets.at(-1)).toBe(CONFIG.audio.volume);
    s.update({ ...base, active: false });
    expect(master.gain.targets.at(-1)).toBe(0);
    s.update(base);
    expect(master.gain.targets.at(-1)).toBe(CONFIG.audio.volume);
    s.setMuted(true);
    expect(master.gain.targets.at(-1)).toBe(0);
    s.update(base);
    expect(master.gain.targets.at(-1)).toBe(0);
  });

  it('follows speed, ducks for the start lights, and opens wind with speed', () => {
    const ctx = fakeAudioContext();
    const s = createEngineSound(CONFIG.audio, () => ctx);
    s.update({ ...base, speed: 10 });
    const saw = ctx.oscs[0];
    const lowHz = saw.frequency.value;
    const [, engineGain, , , windGain] = ctx.gains;
    const loud = engineGain.gain.value;
    const windLow = windGain.gain.value;
    s.update({ ...base, speed: 12 });
    expect(saw.frequency.value).toBeGreaterThan(lowHz);
    s.update({ ...base, speed: 90, duck: false });
    expect(windGain.gain.value).toBeGreaterThan(windLow);
    const full = engineGain.gain.value;
    s.update({ ...base, speed: 90, duck: true });
    expect(engineGain.gain.value).toBeCloseTo(full * CONFIG.audio.duck);
    expect(loud).toBeGreaterThan(0);
  });

  it('coasts quieter than full throttle', () => {
    const ctx = fakeAudioContext();
    const s = createEngineSound(CONFIG.audio, () => ctx);
    s.update({ ...base, throttle: 1 });
    const engineGain = ctx.gains[1];
    const on = engineGain.gain.value;
    s.update({ ...base, throttle: 0 });
    expect(engineGain.gain.value).toBeLessThan(on);
  });

  it('unlock resumes a suspended context and dispose closes it', () => {
    const ctx = fakeAudioContext();
    const s = createEngineSound(CONFIG.audio, () => ctx);
    s.unlock();
    expect(ctx.resumeCalls).toBe(1);
    s.dispose();
    expect(ctx.closed).toBe(true);
  });
});
