// T-322: tyre squeal and the brake cue beep.
import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createSquealSound, squealFor } from '../../src/audio/squealSound.js';
import { fakeAudioContext } from './fakeAudioContext.js';

const S = CONFIG.audio.squeal;

describe('squealFor', () => {
  it('is silent at or under the limit, fades in from startOver, and is full at fullOver', () => {
    expect(squealFor(0, 50, 'track').level).toBe(0);
    expect(squealFor(S.startOver, 50, 'track').level).toBe(0);
    const a = squealFor(0.03, 50, 'track');
    const b = squealFor(0.08, 50, 'track');
    expect(a.level).toBeGreaterThan(0);
    expect(b.level).toBeGreaterThan(a.level);
    expect(b.toneGain).toBeGreaterThan(a.toneGain);
    expect(b.hz).toBeGreaterThan(a.hz);
    expect(squealFor(S.fullOver, 50, 'track').level).toBe(1);
    expect(squealFor(1, 50, 'track').level).toBe(1);
  });

  it('is silent off the tarmac and when nearly stopped; the kerb adds a scrub', () => {
    expect(squealFor(0.1, 50, 'grass').toneGain).toBe(0);
    expect(squealFor(0.1, 50, 'gravel').toneGain).toBe(0);
    expect(squealFor(0.1, 2, 'track').toneGain).toBe(0);
    expect(squealFor(0.1, 50, 'track').scrubGain).toBe(0);
    expect(squealFor(0.1, 50, 'kerb').scrubGain).toBeGreaterThan(0);
    expect(squealFor(0, 50, 'kerb').scrubGain).toBe(0);
  });
});

describe('createSquealSound', () => {
  it('builds its nodes once and only changes parameters per frame', () => {
    const ctx = fakeAudioContext();
    const sound = createSquealSound(CONFIG.audio, () => ctx);
    sound.update({ active: true, slide: 0.08, speed: 50, surface: 'track' });
    const counts = [ctx.oscs.length, ctx.gains.length, ctx.filters.length, ctx.sources.length];
    expect(ctx.oscs.length).toBe(2);
    for (let i = 0; i < 30; i++) sound.update({ active: true, slide: i / 200, speed: 50, surface: i % 2 ? 'kerb' : 'track' });
    expect([ctx.oscs.length, ctx.gains.length, ctx.filters.length, ctx.sources.length]).toEqual(counts);
  });

  it('follows the slide: louder further over, silent when gripping', () => {
    const ctx = fakeAudioContext();
    const sound = createSquealSound(CONFIG.audio, () => ctx);
    sound.update({ active: true, slide: 0.1, speed: 50, surface: 'track' });
    const tone = ctx.gains[1].gain;
    expect(tone.value).toBeCloseTo(squealFor(0.1, 50, 'track').toneGain, 9);
    sound.update({ active: true, slide: 0, speed: 50, surface: 'track' });
    expect(tone.value).toBe(0);
  });

  it('makes nothing while muted or inactive, and fades out when muted later', () => {
    const ctx = fakeAudioContext();
    const sound = createSquealSound(CONFIG.audio, () => ctx);
    sound.setMuted(true);
    sound.update({ active: true, slide: 0.1, speed: 50, surface: 'track' });
    sound.update({ active: false, slide: 0.1, speed: 50, surface: 'track' });
    expect(ctx.oscs.length).toBe(0);
    sound.setMuted(false);
    sound.update({ active: true, slide: 0.1, speed: 50, surface: 'track' });
    expect(ctx.gains[0].gain.value).toBeGreaterThan(0);
    sound.setMuted(true);
    expect(ctx.gains[0].gain.value).toBe(0);
  });

  it('beeps once per minGapS, never while muted', () => {
    const ctx = fakeAudioContext();
    const sound = createSquealSound(CONFIG.audio, () => ctx);
    expect(sound.beep()).toBe(true);
    expect(sound.beep()).toBe(false);
    ctx.currentTime = CONFIG.brakeCue.beep.minGapS + 0.01;
    expect(sound.beep()).toBe(true);
    expect(ctx.oscs.filter((o) => o.frequency.value === CONFIG.brakeCue.beep.hz)).toHaveLength(2);
    sound.setMuted(true);
    ctx.currentTime += 10;
    expect(sound.beep()).toBe(false);
  });
});
