import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createCrowdSound, swellEnvelope, hornEnvelope, eventFor } from '../../src/audio/crowdSound.js';
import { crowdLevel, nearestSpriteTable } from '../../src/audio/engineSound.js';
import { fakeAudioContextFull } from './fakeAudioContext.js';

const C = CONFIG.audio.crowd;
const base = { active: true, paused: false, crowd: 0.8, side: 1 };

function count(ctx) {
  return ctx.oscs.length + ctx.sources.length + ctx.gains.length + ctx.filters.length + (ctx.panners?.length ?? 0);
}

describe('crowdLevel curve (T-321)', () => {
  it('is silent past about 400 m, full within about 60 m', () => {
    expect(C.farM).toBeGreaterThanOrEqual(400);
    expect(C.nearM).toBeLessThanOrEqual(60);
    expect(crowdLevel(C.farM, C)).toBe(0);
    expect(crowdLevel(399, C)).toBeGreaterThan(0);
    expect(crowdLevel(60, C)).toBe(1);
    expect(crowdLevel(0, C)).toBe(1);
  });
  it('never falls as the stand gets closer', () => {
    let prev = -1;
    for (let d = 500; d >= 0; d -= 5) {
      const v = crowdLevel(d, C);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
  it('rises steeply over the last 150 m', () => {
    const lastStretch = crowdLevel(C.nearM, C) - crowdLevel(C.nearM + 150, C);
    const before = crowdLevel(C.nearM + 150, C) - crowdLevel(C.farM, C);
    expect(lastStretch).toBeGreaterThan(0.6);
    expect(lastStretch).toBeGreaterThan(before * 2);
  });
});

describe('nearestSpriteTable', () => {
  const seg = (sprites = []) => ({ sprites });
  it('gives distance and side of the nearest stand, wrapping the lap', () => {
    const segments = Array.from({ length: 10 }, () => seg());
    segments[2].sprites.push({ name: 'trackside/grandstand', side: -1, offset: -2 });
    segments[8].sprites.push({ name: 'trackside/grandstand', side: 1, offset: 2 });
    const t = nearestSpriteTable(segments, 10);
    expect(t.distance[2]).toBe(0);
    expect(t.side[2]).toBe(-1);
    expect(t.side[8]).toBe(1);
    expect(t.distance[0]).toBe(20);
    expect(t.side[0]).toBe(-1);
    expect(t.side[9]).toBe(1);
  });
  it('is Infinity and 0 with no stands', () => {
    const t = nearestSpriteTable([seg(), seg()], 10);
    expect(t.distance).toEqual([Infinity, Infinity]);
    expect(t.side).toEqual([0, 0]);
  });
});

describe('envelopes and recipes', () => {
  it('swell rises then falls inside 0..1', () => {
    expect(swellEnvelope(0)).toBe(0);
    expect(swellEnvelope(1)).toBe(0);
    expect(swellEnvelope(CONFIG.audio.crowdLife.attackFrac)).toBeCloseTo(1);
    expect(swellEnvelope(0.1)).toBeLessThan(swellEnvelope(0.25));
    expect(hornEnvelope(0.5)).toBe(1);
    expect(hornEnvelope(0.99)).toBeLessThan(0.1);
  });
  it('knows the event cheers', () => {
    expect(eventFor('go').strength).toBeGreaterThan(0);
    expect(eventFor('finish').seconds).toBeGreaterThan(eventFor('overtake').seconds);
    expect(eventFor('nope')).toBeNull();
  });
});

describe('createCrowdSound', () => {
  it('is a silent no-op without a context', () => {
    for (const factory of [() => null, null, () => { throw new Error('no audio'); }]) {
      const s = createCrowdSound(CONFIG.audio, factory);
      expect(() => {
        s.update(base);
        s.cheer('go');
        s.setCelebration('roar');
        s.unlock();
        s.setMuted(true);
        s.dispose();
      }).not.toThrow();
    }
  });

  it('makes no context until something is audible', () => {
    let made = 0;
    const s = createCrowdSound(CONFIG.audio, () => { made++; return fakeAudioContextFull(); });
    s.update({ ...base, active: false });
    expect(made).toBe(0);
    s.update(base);
    expect(made).toBe(1);
  });

  it('creates no nodes per frame once built, over many frames and bursts', () => {
    const ctx = fakeAudioContextFull();
    const s = createCrowdSound(CONFIG.audio, () => ctx);
    s.update(base);
    const built = count(ctx);
    expect(built).toBeGreaterThan(0);
    s.setCelebration('roar');
    for (let i = 0; i < 1500; i++) {
      ctx.currentTime = i / 60;
      if (i % 120 === 0) s.cheer(i % 240 === 0 ? 'go' : 'overtake', 0.5);
      s.update({ ...base, crowd: 0.5 + 0.5 * Math.sin(i / 30) });
    }
    expect(count(ctx)).toBe(built);
  });

  it('swells louder near a stand and pans to its side', () => {
    const ctx = fakeAudioContextFull();
    const s = createCrowdSound(CONFIG.audio, () => ctx);
    s.update({ ...base, crowd: 1, side: 1 });
    expect(ctx.panners[0].pan.targets.at(-1)).toBeGreaterThan(0);
    s.update({ ...base, crowd: 1, side: -1 });
    expect(ctx.panners[0].pan.targets.at(-1)).toBeLessThan(0);
  });

  it('plays a finish cheer and a roar holds under a celebration', () => {
    const ctx = fakeAudioContextFull();
    const s = createCrowdSound(CONFIG.audio, () => ctx);
    s.update({ ...base, active: false, crowd: 0 }); // nothing to play yet
    expect(ctx.gains).toHaveLength(0);
    s.cheer('finish');
    s.setCelebration('roar');
    ctx.currentTime = 1;
    s.update({ active: false, paused: false, crowd: 0, side: 0 });
    const cheerGain = ctx.gains[1];
    expect(cheerGain.gain.targets.at(-1)).toBeGreaterThan(CONFIG.audio.crowdLife.cheerGain * 0.5);
    s.setCelebration(null);
    ctx.currentTime = 10; // the swell has ended
    s.update({ active: false, paused: false, crowd: 0, side: 0 });
    s.update({ active: false, paused: false, crowd: 0, side: 0 });
    expect(ctx.gains[0].gain.targets.at(-1)).toBe(0); // master fades
  });

  it('fades on pause and on mute, and drops cheers it cannot play', () => {
    const ctx = fakeAudioContextFull();
    const s = createCrowdSound(CONFIG.audio, () => ctx);
    s.update(base);
    const master = ctx.gains[0].gain;
    expect(master.targets.at(-1)).toBeGreaterThan(0);
    s.update({ ...base, paused: true });
    expect(master.targets.at(-1)).toBe(0);
    s.update(base);
    s.setMuted(true);
    expect(master.targets.at(-1)).toBe(0);
    s.cheer('go');
    s.setMuted(false);
    s.update({ ...base, active: false });
    expect(ctx.gains[1].gain.targets.at(-1)).toBeLessThan(0.05);
  });
});
