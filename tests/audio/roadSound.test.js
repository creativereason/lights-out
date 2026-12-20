import { describe, it, expect, vi } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createRoadSound, rumbleFor, seamRate, dopplerRatio, crestFor, slopeOf, nearestCar } from '../../src/audio/roadSound.js';
import { createEngineSound, smoothTop } from '../../src/audio/engineSound.js';
import { fakeAudioContextFull } from './fakeAudioContext.js';

const R = CONFIG.audio.road;
const MAX = CONFIG.car.maxSpeed;
const base = { speed: 80, maxSpeed: MAX, surface: 'track', crest: 0, other: null, active: true };

describe('rumbleFor', () => {
  it('is silent when nearly stopped and louder with speed', () => {
    expect(rumbleFor('track', 1, R, MAX).gain).toBe(0);
    expect(rumbleFor('track', MAX, R, MAX).gain).toBeGreaterThan(rumbleFor('track', 20, R, MAX).gain);
  });
  it('gives each surface its own character', () => {
    const k = rumbleFor('kerb', 60, R, MAX);
    expect(k.buzzGain).toBeGreaterThan(0);
    expect(k.buzzHz).toBeCloseTo(60 / R.stripeM);
    expect(rumbleFor('track', 60, R, MAX).buzzGain).toBe(0);
    expect(rumbleFor('gravel', 60, R, MAX).crunch).toBe(true);
    expect(rumbleFor('grass', 60, R, MAX).cutoffHz).toBeLessThan(rumbleFor('asphalt', 60, R, MAX).cutoffHz);
    expect(rumbleFor('track', 60, R, MAX).gain).toBeLessThan(rumbleFor('kerb', 60, R, MAX).gain);
  });
  it('treats an unknown surface as track', () => {
    expect(rumbleFor('lava', 60, R, MAX)).toEqual(rumbleFor('track', 60, R, MAX));
  });
});

describe('seamRate', () => {
  it('is speed over seamEveryM, capped', () => {
    expect(seamRate(24, R)).toBeCloseTo(24 / R.seamEveryM);
    expect(seamRate(10000, R)).toBe(R.seamMaxHz);
    expect(seamRate(-5, R)).toBe(0);
  });
});

describe('dopplerRatio', () => {
  it('is above 1 approaching, below 1 leaving, 1 when level', () => {
    const D = CONFIG.audio.doppler;
    expect(dopplerRatio(0, D)).toBe(1);
    expect(dopplerRatio(30, D)).toBeGreaterThan(1);
    expect(dopplerRatio(-30, D)).toBeLessThan(1);
    expect(dopplerRatio(1e6, D)).toBeLessThanOrEqual(D.ratioMax);
    expect(dopplerRatio(-1e6, D)).toBeGreaterThanOrEqual(D.ratioMin);
  });
});

describe('crestFor and slopeOf', () => {
  it('is positive over a crest, negative in a compression, 0 on a constant slope', () => {
    expect(crestFor(0.05, -0.05, 5, 90, R)).toBeGreaterThan(0);
    expect(crestFor(-0.05, 0.05, 5, 90, R)).toBeLessThan(0);
    expect(crestFor(0.03, 0.03, 5, 90, R)).toBeCloseTo(0);
    expect(Math.abs(crestFor(1, -1, 5, 500, R))).toBeLessThanOrEqual(1);
    expect(crestFor(0, 1, 0, 90, R)).toBe(0);
  });
  it('reads the slope from a segment', () => {
    expect(slopeOf({ y1: 0, y2: 1 }, 5)).toBeCloseTo(0.2);
  });
});

describe('smoothTop', () => {
  it('is 0 below start, 1 at the top', () => {
    expect(smoothTop(0.5, 0.8)).toBe(0);
    expect(smoothTop(1, 0.8)).toBeCloseTo(1);
  });
});

describe('nearestCar', () => {
  const player = { z: 100, x: 0 };
  it('picks the nearest within range, ahead or behind, across the lap seam', () => {
    const cars = [{ id: 'a', z: 140, x: 0.5, speed: 50 }, { id: 'b', z: 90, x: -0.2, speed: 60 }, { id: 'c', z: 400, x: 0, speed: 1 }];
    expect(nearestCar(player, cars, 1000, 60).id).toBe('b');
    expect(nearestCar({ z: 5, x: 0 }, [{ id: 'w', z: 990, x: 0, speed: 1 }], 1000, 60)).toMatchObject({ id: 'w', dz: -15 });
  });
  it('returns null when nothing is in range, and skips the player', () => {
    expect(nearestCar(player, [{ id: 'far', z: 500, x: 0 }], 1000, 60)).toBeNull();
    expect(nearestCar(player, [player], 1000, 60)).toBeNull();
  });
});

describe('createRoadSound', () => {
  it('is a silent no-op with no audio context', () => {
    const s = createRoadSound(CONFIG.audio, () => null);
    expect(() => { s.update(base); s.unlock(); s.setMuted(true); s.dispose(); }).not.toThrow();
  });
  it('makes no context while inactive or muted', () => {
    const f = vi.fn(() => fakeAudioContextFull());
    const s = createRoadSound(CONFIG.audio, f);
    s.update({ ...base, active: false });
    s.setMuted(true);
    s.update(base);
    expect(f).not.toHaveBeenCalled();
  });
  it('builds nodes once and creates none per frame', () => {
    const ctx = fakeAudioContextFull();
    const s = createRoadSound(CONFIG.audio, () => ctx);
    s.update(base);
    const counts = [ctx.gains.length, ctx.oscs.length, ctx.filters.length, ctx.sources.length, ctx.panners.length];
    for (let i = 0; i < 50; i++) {
      ctx.currentTime += 0.016;
      s.update({ ...base, surface: ['kerb', 'gravel', 'grass', 'asphalt', 'track'][i % 5], crest: i % 7 === 0 ? -0.8 : 0.2, other: { id: i % 2, dz: 20, dx: 0.3, speed: 70 } });
    }
    expect([ctx.gains.length, ctx.oscs.length, ctx.filters.length, ctx.sources.length, ctx.panners.length]).toEqual(counts);
  });
  it('raises the kerb buzz on a kerb only, and pitches the voice up when approaching', () => {
    const ctx = fakeAudioContextFull();
    const s = createRoadSound(CONFIG.audio, () => ctx);
    s.update(base);
    const buzz = ctx.oscs[0];
    s.update({ ...base, surface: 'kerb' });
    expect(buzz.frequency.value).toBeCloseTo(80 / R.stripeM);
    const voice = ctx.oscs[1];
    ctx.currentTime = 1;
    s.update({ ...base, other: { id: 1, dz: 20, dx: 0, speed: 40 } }); // ahead, slower than us: approaching
    const up = voice.frequency.value;
    s.update({ ...base, speed: 10, other: { id: 1, dz: 20, dx: 0, speed: 40 } }); // ahead, faster than us: leaving
    expect(up).toBeGreaterThan(voice.frequency.value);
  });
  it('fades out on pause and disposes cleanly', () => {
    const ctx = fakeAudioContextFull();
    const s = createRoadSound(CONFIG.audio, () => ctx);
    s.update(base);
    s.update({ ...base, active: false });
    expect(ctx.gains[0].gain.value).toBe(0);
    s.dispose();
    expect(ctx.closed).toBe(true);
  });
});

describe('engine life (T-320)', () => {
  it('adds a whine and an echo send, with no new nodes per frame', () => {
    const ctx = fakeAudioContextFull();
    const s = createEngineSound(CONFIG.audio, () => ctx);
    const st = { speed: MAX, maxSpeed: MAX, throttle: 1, boost: false, open: false, crowd: 1, active: true, steer: 0.5, crest: 0.5 };
    s.update(st);
    expect(ctx.delays.length).toBe(1);
    const counts = [ctx.gains.length, ctx.oscs.length, ctx.filters.length, ctx.delays.length];
    for (let i = 0; i < 40; i++) { ctx.currentTime += 0.02; s.update({ ...st, throttle: i % 2 }); }
    expect([ctx.gains.length, ctx.oscs.length, ctx.filters.length, ctx.delays.length]).toEqual(counts);
  });
  it('whine is silent at low speed and audible at top speed; boost raises it', () => {
    const ctx = fakeAudioContextFull();
    const s = createEngineSound(CONFIG.audio, () => ctx);
    const st = { speed: 10, maxSpeed: MAX, throttle: 1, boost: false, open: false, crowd: 0, active: true };
    s.update(st);
    const whineGain = ctx.gains[6]; // master, engine, saw, square, wind, crowd, whine
    expect(whineGain.gain.value).toBe(0);
    s.update({ ...st, speed: MAX });
    const topV = whineGain.gain.value;
    expect(topV).toBeGreaterThan(0);
    s.update({ ...st, speed: MAX, boost: true });
    expect(whineGain.gain.value).toBeGreaterThan(topV);
  });
  it('still works on a context without delay nodes', () => {
    const s = createEngineSound(CONFIG.audio, () => fakeAudioContextFull());
    expect(() => s.update({ speed: 50, maxSpeed: MAX, throttle: 1, active: true })).not.toThrow();
  });
});
