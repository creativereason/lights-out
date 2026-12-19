import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createStartSound } from '../../src/audio/startSound.js';
import { fakeAudioContext } from './fakeAudioContext.js';

const { beepHz, goHz, jumpHz } = CONFIG.audio;
const idle = { phase: 'idle', lightsOn: 0, holdLeft: 0, jumpStart: false, reaction: null, penalty: 0 };
const lights = (n, jumpStart = false) => ({ phase: 'lights', lightsOn: n, holdLeft: 0, jumpStart, reaction: null, penalty: 0 });
const hold = (jumpStart = false) => ({ phase: 'hold', lightsOn: 5, holdLeft: 1, jumpStart, reaction: null, penalty: 0 });
const go = (jumpStart = false) => ({ phase: 'go', lightsOn: 5, holdLeft: 0, jumpStart, reaction: null, penalty: 0 });

const withHz = (oscs, hz) => oscs.filter((o) => o.frequency.value === hz);

describe('startSound', () => {
  it('plays one beep per new light', () => {
    const ctx = fakeAudioContext();
    const sound = createStartSound(CONFIG.audio, () => ctx);
    sound.update(idle);
    expect(ctx.oscs).toHaveLength(0);
    for (let n = 1; n <= 5; n++) sound.update(lights(n));
    expect(withHz(ctx.oscs, beepHz)).toHaveLength(5);
    expect(withHz(ctx.oscs, goHz)).toHaveLength(0);
    expect(withHz(ctx.oscs, jumpHz)).toHaveLength(0);
  });

  it('plays one beep per light when lightsOn jumps by more than one', () => {
    const ctx = fakeAudioContext();
    const sound = createStartSound(CONFIG.audio, () => ctx);
    sound.update(lights(3));
    expect(withHz(ctx.oscs, beepHz)).toHaveLength(3);
  });

  it('plays one go cue on the step the phase becomes go', () => {
    const ctx = fakeAudioContext();
    const sound = createStartSound(CONFIG.audio, () => ctx);
    for (let n = 1; n <= 5; n++) sound.update(lights(n));
    sound.update(hold());
    expect(withHz(ctx.oscs, goHz)).toHaveLength(0);
    sound.update(go());
    expect(withHz(ctx.oscs, goHz)).toHaveLength(1);
    expect(withHz(ctx.oscs, beepHz)).toHaveLength(5);
  });

  it('does not repeat any cue on repeated updates', () => {
    const ctx = fakeAudioContext();
    const sound = createStartSound(CONFIG.audio, () => ctx);
    for (let i = 0; i < 10; i++) sound.update(lights(2));
    expect(withHz(ctx.oscs, beepHz)).toHaveLength(2);
    for (let n = 3; n <= 5; n++) sound.update(lights(n));
    for (let i = 0; i < 10; i++) sound.update(go());
    expect(withHz(ctx.oscs, goHz)).toHaveLength(1);
    expect(withHz(ctx.oscs, beepHz)).toHaveLength(5);
  });

  it('plays the jump buzz once, even if jumpStart stays true', () => {
    const ctx = fakeAudioContext();
    const sound = createStartSound(CONFIG.audio, () => ctx);
    sound.update(lights(1, true));
    sound.update(lights(2, true));
    sound.update(hold(true));
    sound.update(go(true));
    const buzz = withHz(ctx.oscs, jumpHz);
    expect(buzz).toHaveLength(1);
    expect(buzz[0].type).toBe('sawtooth');
  });

  it('plays nothing while muted and does not replay cues after unmuting', () => {
    const ctx = fakeAudioContext();
    const sound = createStartSound(CONFIG.audio, () => ctx);
    sound.setMuted(true);
    sound.update(lights(1, true));
    sound.update(lights(2, true));
    sound.update(go(true));
    expect(ctx.oscs).toHaveLength(0);
    sound.setMuted(false);
    sound.update(go(true));
    expect(ctx.oscs).toHaveLength(0);
  });

  it('muted from config plays nothing', () => {
    const ctx = fakeAudioContext();
    const sound = createStartSound({ ...CONFIG.audio, muted: true }, () => ctx);
    sound.update(lights(5));
    expect(ctx.oscs).toHaveLength(0);
  });

  it('re-arms every cue after a reset to idle', () => {
    const ctx = fakeAudioContext();
    const sound = createStartSound(CONFIG.audio, () => ctx);
    const run = () => {
      for (let n = 1; n <= 5; n++) sound.update(lights(n, true));
      sound.update(hold(true));
      sound.update(go(true));
    };
    run();
    sound.update(idle);
    run();
    expect(withHz(ctx.oscs, beepHz)).toHaveLength(10);
    expect(withHz(ctx.oscs, goHz)).toHaveLength(2);
    expect(withHz(ctx.oscs, jumpHz)).toHaveLength(2);
  });

  it('unlock resumes a suspended context and does nothing when running', () => {
    const ctx = fakeAudioContext('suspended');
    const sound = createStartSound(CONFIG.audio, () => ctx);
    sound.unlock();
    expect(ctx.resumeCalls).toBe(1);
    sound.unlock();
    expect(ctx.resumeCalls).toBe(1);
  });

  it('dispose closes the context and makes later calls no-ops', () => {
    const ctx = fakeAudioContext();
    const sound = createStartSound(CONFIG.audio, () => ctx);
    sound.update(lights(1));
    sound.dispose();
    expect(ctx.closed).toBe(true);
    sound.update(lights(2));
    expect(withHz(ctx.oscs, beepHz)).toHaveLength(1);
    expect(() => sound.dispose()).not.toThrow();
  });

  it('does not crash without an AudioContext', () => {
    const sound = createStartSound(CONFIG.audio, () => null);
    expect(() => {
      sound.unlock();
      sound.setMuted(false);
      sound.update(idle);
      sound.update(lights(5, true));
      sound.update(go(true));
      sound.dispose();
    }).not.toThrow();
  });

  it('does not crash when the factory throws', () => {
    const sound = createStartSound(CONFIG.audio, () => {
      throw new Error('no audio');
    });
    expect(() => {
      sound.unlock();
      sound.update(lights(1));
    }).not.toThrow();
  });

  it('does not crash in an environment with no AudioContext global', () => {
    const sound = createStartSound(CONFIG.audio);
    expect(() => {
      sound.unlock();
      sound.update(lights(5));
      sound.update(go());
      sound.dispose();
    }).not.toThrow();
  });
});
