import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createImpactSound } from '../../src/audio/impactSound.js';
import { fakeAudioContext } from './fakeAudioContext.js';

const C = CONFIG.audio;
const bump = { type: 'car', car: {}, other: {}, spun: false };
const spunBump = { type: 'car', car: {}, other: {}, spun: true };
const prop = { type: 'prop', car: {}, sprite: {}, spun: false };

// Each cue makes one lowpass filter at its cutoff.
const cuts = (ctx, hz) => ctx.filters.filter((f) => f.frequency.value === hz);

describe('impactSound', () => {
  it('plays a thud for a car bump', () => {
    const ctx = fakeAudioContext();
    const sound = createImpactSound(C, () => ctx);
    sound.play([bump]);
    expect(cuts(ctx, C.bumpCutoffHz)).toHaveLength(1);
    expect(ctx.sources).toHaveLength(1);
  });

  it('plays a knock for a prop hit', () => {
    const ctx = fakeAudioContext();
    const sound = createImpactSound(C, () => ctx);
    sound.play([prop]);
    expect(cuts(ctx, C.propCutoffHz)).toHaveLength(1);
    expect(cuts(ctx, C.bumpCutoffHz)).toHaveLength(0);
  });

  it('adds a crunch when a car spins', () => {
    const ctx = fakeAudioContext();
    const sound = createImpactSound(C, () => ctx);
    sound.play([spunBump]);
    expect(cuts(ctx, C.bumpCutoffHz)).toHaveLength(1);
    expect(cuts(ctx, C.spinCutoffHz)).toHaveLength(1);
  });

  it('rate-limits repeated contact within the min gap', () => {
    const ctx = fakeAudioContext();
    const sound = createImpactSound(C, () => ctx);
    sound.play([bump, bump]);
    expect(cuts(ctx, C.bumpCutoffHz)).toHaveLength(1);
    ctx.currentTime = C.impactMinGapSeconds / 2;
    sound.play([bump]);
    expect(cuts(ctx, C.bumpCutoffHz)).toHaveLength(1);
    ctx.currentTime = C.impactMinGapSeconds + 0.01;
    sound.play([bump]);
    expect(cuts(ctx, C.bumpCutoffHz)).toHaveLength(2);
  });

  it('rate-limits each kind separately', () => {
    const ctx = fakeAudioContext();
    const sound = createImpactSound(C, () => ctx);
    sound.play([bump, prop]);
    expect(cuts(ctx, C.bumpCutoffHz)).toHaveLength(1);
    expect(cuts(ctx, C.propCutoffHz)).toHaveLength(1);
  });

  it('plays nothing with no events', () => {
    const ctx = fakeAudioContext();
    const sound = createImpactSound(C, () => ctx);
    sound.play([]);
    sound.play(undefined);
    expect(ctx.filters).toHaveLength(0);
  });

  it('muted plays nothing, and unmuting plays again', () => {
    const ctx = fakeAudioContext();
    const sound = createImpactSound(C, () => ctx);
    sound.setMuted(true);
    sound.play([bump, prop, spunBump]);
    expect(ctx.filters).toHaveLength(0);
    sound.setMuted(false);
    ctx.currentTime = 10;
    sound.play([bump]);
    expect(cuts(ctx, C.bumpCutoffHz)).toHaveLength(1);
  });

  it('unlock resumes a suspended context', () => {
    const ctx = fakeAudioContext('suspended');
    const sound = createImpactSound(C, () => ctx);
    sound.unlock();
    expect(ctx.resumeCalls).toBe(1);
  });

  it('dispose makes later play calls no-ops', () => {
    const ctx = fakeAudioContext();
    const sound = createImpactSound(C, () => ctx);
    sound.play([bump]);
    sound.dispose();
    expect(ctx.closed).toBe(true);
    sound.play([prop]);
    expect(cuts(ctx, C.propCutoffHz)).toHaveLength(0);
  });

  it('does not crash without an AudioContext', () => {
    const sound = createImpactSound(C, () => null);
    expect(() => {
      sound.unlock();
      sound.setMuted(false);
      sound.play([bump, prop, spunBump]);
      sound.dispose();
    }).not.toThrow();
  });

  it('does not crash in an environment with no AudioContext global', () => {
    const sound = createImpactSound(C);
    expect(() => sound.play([bump])).not.toThrow();
  });
});
