import { describe, it, expect } from 'vitest';
import { createFinish, isRaceOver } from '../../src/game/finish.js';

const cfg = { flagS: 2, cutS: 4, parcS: 3 };
const step = (f, seconds, dt = 0.5) => { for (let i = 0; i < seconds / dt; i++) f.update(dt); };

describe('finish', () => {
  it('update before start is a no-op', () => {
    const f = createFinish(cfg);
    f.update(1);
    expect(f.state()).toMatchObject({ phase: 'idle', t: 0, progress: 0 });
  });
  it('runs flag, cut, parc, done in order with boundaries', () => {
    const f = createFinish(cfg);
    f.start(3);
    expect(f.state()).toMatchObject({ phase: 'flag', progress: 0, position: 3 });
    step(f, 1);
    expect(f.state().progress).toBeCloseTo(0.5);
    step(f, 1);
    expect(f.state()).toMatchObject({ phase: 'cut', progress: 0 });
    step(f, 2);
    expect(f.state().progress).toBeCloseTo(0.5);
    step(f, 2);
    expect(f.state()).toMatchObject({ phase: 'parc', progress: 0 });
    step(f, 2.5);
    expect(f.state().progress).toBeCloseTo(2.5 / 3);
    step(f, 0.5);
    expect(f.state().phase).toBe('done');
    expect(f.state().progress).toBe(1);
  });
  it('carries leftover time across a boundary', () => {
    const f = createFinish(cfg);
    f.start(1);
    f.update(2.5);
    expect(f.state().phase).toBe('cut');
    expect(f.state().phaseT).toBeCloseTo(0.5);
  });
  it('does nothing after done', () => {
    const f = createFinish(cfg);
    f.start(1);
    step(f, 9);
    const before = f.state();
    f.update(5);
    expect(f.state()).toEqual(before);
  });
  it('skip jumps to done', () => {
    const f = createFinish(cfg);
    f.start(2);
    f.skip();
    expect(f.state().phase).toBe('done');
  });
  it('start after done restarts', () => {
    const f = createFinish(cfg);
    f.start(2);
    step(f, 9);
    f.start(5);
    expect(f.state()).toMatchObject({ phase: 'flag', t: 0, progress: 0, position: 5 });
    step(f, 2);
    expect(f.state().phase).toBe('cut');
  });
});

const raceCfg = { finishTimeoutS: 30 };
const car = (isPlayer, finished) => ({ isPlayer, finished });

describe('isRaceOver', () => {
  it('is false until the player finishes', () => {
    expect(isRaceOver([car(true, false), car(false, true)], null, raceCfg)).toBe(false);
    expect(isRaceOver([car(true, false), car(false, true)], 99, raceCfg)).toBe(false);
  });
  it('waits for the field after the player finishes', () => {
    expect(isRaceOver([car(true, true), car(false, false)], 5, raceCfg)).toBe(false);
  });
  it('is true when everyone finished', () => {
    expect(isRaceOver([car(true, true), car(false, true)], 1, raceCfg)).toBe(true);
  });
  it('is true at the timeout', () => {
    expect(isRaceOver([car(true, true), car(false, false)], 30, raceCfg)).toBe(true);
  });
});
