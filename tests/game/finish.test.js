import { describe, it, expect } from 'vitest';
import { isRaceOver } from '../../src/game/finish.js';

const cfg = { finishTimeoutS: 30 };
const car = (isPlayer, finished) => ({ isPlayer, finished });

describe('isRaceOver', () => {
  it('is false until the player finishes', () => {
    expect(isRaceOver([car(true, false), car(false, true)], null, cfg)).toBe(false);
    expect(isRaceOver([car(true, false), car(false, true)], 99, cfg)).toBe(false);
  });
  it('waits for the field after the player finishes', () => {
    expect(isRaceOver([car(true, true), car(false, false)], 5, cfg)).toBe(false);
  });
  it('is true when everyone finished', () => {
    expect(isRaceOver([car(true, true), car(false, true)], 1, cfg)).toBe(true);
  });
  it('is true at the timeout', () => {
    expect(isRaceOver([car(true, true), car(false, false)], 30, cfg)).toBe(true);
  });
});
