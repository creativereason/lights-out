import { describe, it, expect } from 'vitest';
import { deriveEvents } from '../../src/hud/events.js';

const car = (id, position, extra = {}) => ({ id, name: id.toUpperCase(), position, lap: 1, bestLap: null, penalty: 0, ...extra });
const st = (cars, laps = 3) => ({ laps, cars });

describe('deriveEvents', () => {
  it('returns [] with no prev and tolerates missing cars', () => {
    expect(deriveEvents(null, st([car('p', 1)]), 'p')).toEqual([]);
    expect(deriveEvents(st([car('x', 1)]), st([car('p', 1, { bestLap: 70 })]), 'p')).toEqual([]);
  });
  it('fastest-lap for the overall best', () => {
    const prev = st([car('a', 1, { bestLap: 75 }), car('p', 2)]);
    const next = st([car('a', 1, { bestLap: 75 }), car('p', 2, { bestLap: 74, lap: 2 })]);
    const ev = deriveEvents(prev, next, 'p');
    expect(ev.map((e) => e.kind)).toEqual(['fastest-lap']);
    expect(ev[0].id).toBe('fastest-lap:p:2');
  });
  it('personal-best for the player when not overall best', () => {
    const prev = st([car('a', 1, { bestLap: 70 }), car('p', 2, { bestLap: 76 })]);
    const next = st([car('a', 1, { bestLap: 70 }), car('p', 2, { bestLap: 75, lap: 2 })]);
    expect(deriveEvents(prev, next, 'p').map((e) => e.kind)).toEqual(['personal-best']);
  });
  it('no event for an AI car that is not fastest', () => {
    const prev = st([car('a', 1, { bestLap: 70 }), car('b', 2, { bestLap: 80 })]);
    const next = st([car('a', 1, { bestLap: 70 }), car('b', 2, { bestLap: 78 })]);
    expect(deriveEvents(prev, next, 'p')).toEqual([]);
  });
  it('overtake only when the player gains', () => {
    const a = st([car('a', 1), car('p', 2)]);
    const b = st([car('p', 1), car('a', 2)]);
    expect(deriveEvents(a, b, 'p')[0]).toMatchObject({ kind: 'overtake', id: 'overtake:p:1' });
    expect(deriveEvents(b, a, 'p')).toEqual([]);
  });
  it('penalty', () => {
    const prev = st([car('a', 1), car('p', 2)]);
    const next = st([car('a', 1), car('p', 2, { penalty: 5 })]);
    expect(deriveEvents(prev, next, 'p')[0]).toMatchObject({ kind: 'penalty', subtitle: 'P +5s' });
  });
  it('final-lap once', () => {
    const prev = st([car('a', 1, { lap: 2 }), car('p', 2, { lap: 2 })]);
    const next = st([car('a', 1, { lap: 3 }), car('p', 2, { lap: 2 })]);
    expect(deriveEvents(prev, next, 'p').map((e) => e.kind)).toEqual(['final-lap']);
    expect(deriveEvents(next, next, 'p')).toEqual([]);
  });
  it('same event twice has the same id', () => {
    const prev = st([car('a', 1), car('p', 2)]);
    const next = st([car('p', 1), car('a', 2)]);
    expect(deriveEvents(prev, next, 'p')[0].id).toBe(deriveEvents(prev, next, 'p')[0].id);
  });
});
