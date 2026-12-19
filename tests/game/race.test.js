import { describe, it, expect } from 'vitest';
import { gridPosition, createRace } from '../../src/game/race.js';

const L = 1000;
const cfg = { laps: 2, playerSlot: 0, gridFirstM: 10, gridGapM: 8, gridLateral: 0.35, intervalMinSpeed: 10 };
const entries = [
  { id: 'a', name: 'A', team: 'T', isPlayer: true },
  { id: 'b', name: 'B', team: 'T', isPlayer: false },
];
const mk = () => createRace(entries, L, cfg);
const wrap = (z) => ((z % L) + L) % L;
const pos = (za, zb, sa = 50, sb = 50) => ({ a: { z: wrap(za), speed: sa }, b: { z: wrap(zb), speed: sb } });
const get = (r, id) => r.state().cars.find((c) => c.id === id);

describe('gridPosition', () => {
  it('places slots 0 to 5', () => {
    for (let s = 0; s < 6; s++) {
      const g = gridPosition(s, L, cfg);
      expect(g.z).toBe(L - 10 - s * 8);
      expect(g.x).toBe(s % 2 === 0 ? -0.35 : 0.35);
    }
  });
});

describe('race', () => {
  it('phases and clock', () => {
    const r = mk();
    expect(r.state().phase).toBe('grid');
    r.update(1, pos(990, 982, 0, 0));
    expect(r.state().time).toBe(0);
    r.start();
    r.update(1, pos(990, 982, 0, 0));
    expect(r.state().phase).toBe('racing');
    expect(r.state().time).toBe(1);
  });

  it('orders by distance and flips on pass', () => {
    const r = mk();
    r.start();
    expect(r.state().cars.map((c) => c.id)).toEqual(['a', 'b']);
    r.update(1, pos(990, 995));
    expect(r.state().cars.map((c) => c.id)).toEqual(['b', 'a']);
    expect(r.state().cars[0].position).toBe(1);
  });

  it('wrap adds one lap and records lastLap', () => {
    const r = mk();
    r.start();
    r.update(1, pos(990, 982)); // no move
    let z = 990;
    let t = 1;
    while (get(r, 'a').lastLap === null && t < 100) {
      z += 50; t += 1;
      r.update(1, pos(z, 982));
    }
    const a = get(r, 'a');
    expect(a.lap).toBe(2);
    expect(a.lastLap).toBeGreaterThan(0);
    expect(a.bestLap).toBe(a.lastLap);
    expect(a.lastLap).toBeCloseTo(21.2, 5); // 1010 m from the grid slot at 50 m/s, plus the idle first step
  });

  it('backward reset across line adds no lap and next crossing counts once', () => {
    const r = mk();
    r.start();
    r.update(1, pos(990, 982));
    r.update(1, pos(1010, 982)); // crosses 0 (start line), distance 10, lap 1
    r.update(1, pos(990, 982)); // reset back
    expect(get(r, 'a').lastLap).toBeNull();
    expect(get(r, 'a').distance).toBeLessThan(0);
    // drive a full lap
    for (const z of [1300, 1600, 1900, 1990]) r.update(1, pos(z, 982));
    expect(get(r, 'a').lastLap).toBeNull();
    r.update(1, pos(2010, 982));
    expect(get(r, 'a').lap).toBe(2);
    expect(get(r, 'a').lastLap).not.toBeNull();
    const first = get(r, 'a').lastLap;
    r.update(1, pos(1990, 982)); // back over the line
    r.update(1, pos(2010, 982)); // forward again
    expect(get(r, 'a').lastLap).toBe(first);
    expect(get(r, 'a').bestLap).toBe(first);
  });

  it('gap uses speed floor', () => {
    const r = mk();
    r.start();
    r.update(1, pos(990, 982, 0, 0)); // a ahead of b by 8 m... both stationary
    const b = get(r, 'b');
    expect(get(r, 'a').gapAhead).toBeNull();
    expect(b.gapAhead).toBeCloseTo(8 / 10, 5);
    expect(b.gapLeader).toBeCloseTo(8 / 10, 5);
    r.update(1, pos(990, 982, 50, 40));
    expect(get(r, 'b').gapAhead).toBeCloseTo(8 / 40, 5);
  });

  it('finishes with interpolated time, penalties reorder, phase over', () => {
    const r = mk();
    r.start();
    // a: grid z=990, distance -10. needs distance 2000 => z advance 2010.
    // b: grid z=982, distance -18; needs 2018.
    const r2 = mk();
    r2.start();
    let za = 990, zb = 982;
    for (let i = 0; i < 40 && r2.state().phase !== 'over'; i++) {
      za += 100; zb += 99;
      r2.update(1, pos(za, zb, 100, 99));
    }
    const s = r2.state();
    expect(s.phase).toBe('over');
    const a = get(r2, 'a');
    expect(a.finished).toBe(true);
    // distance 2000 reached after (2010/100) = 20.1 s
    expect(a.finishTime).toBeCloseTo(20.1, 5);
    const res = r2.results();
    expect(res[0].id).toBe('a');
    expect(res[0].totalTime).toBeCloseTo(20.1, 5);
    // b finishes later; penalty on a flips order
    for (let i = 0; i < 5; i++) { zb += 99; r2.update(1, pos(za, zb, 0, 99)); }
    expect(get(r2, 'b').finished).toBe(true);
    r2.addPenalty('a', 30);
    const res2 = r2.results();
    expect(res2[0].id).toBe('b');
    expect(res2[1].totalTime).toBeCloseTo(20.1 + 30, 5);
    expect(res2[1].penalty).toBe(30);
  });

  it('unfinished cars rank by distance after finishers', () => {
    const r = mk();
    r.start();
    let za = 990;
    for (let i = 0; i < 25; i++) { za += 100; r.update(1, pos(za, 982, 100, 0)); }
    const res = r.results();
    expect(res[0].id).toBe('a');
    expect(res[1].id).toBe('b');
    expect(res[1].finished).toBe(false);
    expect(res[1].totalTime).toBeNull();
  });
});
