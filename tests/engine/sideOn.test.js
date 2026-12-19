import { describe, it, expect } from 'vitest';
import { sampleDepths, stripCount, sideOnLayout, uAt, postRanges, garageBays } from '../../src/engine/sideOn.js';
import { CONFIG } from '../../src/config.js';

const stand = CONFIG.props.sprites['trackside/grandstand'];
const hoarding = CONFIG.props.sprites['trackside/hoarding'];
const entry = (def, side, offset) => ({
  offset, side, scale: 1, heightM: def.heightM, lengthM: def.lengthM, depthM: def.depthM,
});

describe('sampleDepths', () => {
  it('spans the clamped range, near to far, evenly in 1/depth', () => {
    const d = sampleDepths(10, 40, 0.4, 1500, 3);
    expect(d).toHaveLength(4);
    expect(d[0]).toBe(10);
    expect(d[3]).toBe(40);
    const inv = d.map((x) => 1 / x);
    expect(inv[0] - inv[1]).toBeCloseTo(inv[1] - inv[2], 10);
    expect(inv[1] - inv[2]).toBeCloseTo(inv[2] - inv[3], 10);
  });

  it('clamps to nearM and farM', () => {
    const d = sampleDepths(-5, 20, 0.4, 1500, 4);
    expect(d[0]).toBe(0.4);
    expect(d[4]).toBe(20);
    expect(sampleDepths(1490, 1520, 0.4, 1500, 2).at(-1)).toBe(1500);
  });

  it('is empty when nothing lies in range', () => {
    expect(sampleDepths(-30, -5, 0.4, 1500, 4)).toEqual([]);
    expect(sampleDepths(1600, 1625, 0.4, 1500, 4)).toEqual([]);
  });
});

describe('stripCount', () => {
  const cfg = { stripPx: 6, minStrips: 2, maxStrips: 48 };
  it('targets stripPx and respects the bounds', () => {
    expect(stripCount(60, cfg)).toBe(10);
    expect(stripCount(1, cfg)).toBe(2);
    expect(stripCount(5000, cfg)).toBe(48);
    expect(stripCount(Infinity, cfg)).toBe(48);
  });
});

describe('sideOnLayout', () => {
  it('puts the front plane on the road side, for either side', () => {
    const rhw = CONFIG.road.roadHalfWidth;
    const r = sideOnLayout(entry(stand, 1, 2), stand);
    expect(r.front).toBeCloseTo(2 - stand.depthM / 2 / rhw);
    expect(r.back).toBeCloseTo(2 + stand.depthM / 2 / rhw);
    const l = sideOnLayout(entry(stand, -1, -2), stand);
    expect(l.front).toBeCloseTo(-r.front);
    expect(l.back).toBeCloseTo(-r.back);
  });

  it('builds a stand: fascia below the rake top, roof above it and overhanging the front', () => {
    const r = sideOnLayout(entry(stand, 1, 2), stand);
    expect(r.fasciaM).toBe(stand.stand.fasciaM);
    expect(r.roofBottomM).toBeGreaterThan(r.heightM);
    expect(r.roofTopM).toBeGreaterThan(r.roofBottomM);
    expect(r.roofFront).toBeLessThan(r.front); // closer to the road on the right
    expect(r.inner).toBe(r.roofFront);
    const l = sideOnLayout(entry(stand, -1, -2), stand);
    expect(l.roofFront).toBeGreaterThan(l.front);
    expect(l.inner).toBe(l.roofFront);
  });

  it('builds a hoarding box from the board fractions', () => {
    const h = sideOnLayout(entry(hoarding, -1, -1.5), hoarding);
    expect(h.fasciaM).toBeUndefined();
    expect(h.boardBottomM).toBeCloseTo(hoarding.heightM * hoarding.box.bottom);
    expect(h.boardTopM).toBeCloseTo(hoarding.heightM * hoarding.box.top);
    expect(h.inner).toBe(h.front);
  });

  it('scales heights and length with the entry scale', () => {
    const r = sideOnLayout({ ...entry(stand, 1, 2), scale: 1.2 }, stand);
    expect(r.heightM).toBeCloseTo(stand.heightM * 1.2);
    expect(r.lengthM).toBeCloseTo(stand.lengthM * 1.2);
  });
});

describe('uAt', () => {
  it('reads left to right from the road on both sides', () => {
    expect(uAt(10, 10, 20, 1)).toBe(1); // right: near end is the right end of the art
    expect(uAt(30, 10, 20, 1)).toBe(0);
    expect(uAt(10, 10, 20, -1)).toBe(0); // left: near end is the left end
    expect(uAt(20, 10, 20, -1)).toBe(0.5);
  });
});

describe('postRanges', () => {
  it('spaces posts evenly from end to end', () => {
    const p = postRanges(0, 24, 8, 0.4, -Infinity, Infinity);
    expect(p).toHaveLength(4);
    expect(p[0][0]).toBeCloseTo(0);
    expect(p[3][1]).toBeCloseTo(24);
    expect(p[1][0] - p[0][0]).toBeCloseTo(p[2][0] - p[1][0]);
  });

  it('clamps to the drawn range and drops posts outside it', () => {
    const p = postRanges(0, 24, 8, 0.4, 5, 16);
    expect(p).toHaveLength(2); // posts at about 8 and 16; the one at 0 and the one at 24 are outside
    expect(p[0][0]).toBeGreaterThanOrEqual(5);
    expect(p[1][1]).toBeLessThanOrEqual(16);
  });
});

describe('garageBays (T-314)', () => {
  it('splits the block into bays with a gap between doors, cycling through the teams', () => {
    const bays = garageBays(100, 60, 10, 2, -Infinity, Infinity, 4);
    expect(bays).toHaveLength(6);
    expect(bays[0]).toEqual({ d0: 101, d1: 109, team: 0 });
    expect(bays[5]).toEqual({ d0: 151, d1: 159, team: 1 });
    expect(bays.map((b) => b.team)).toEqual([0, 1, 2, 3, 0, 1]);
  });

  it('clamps to the drawn depths and drops bays outside them', () => {
    const bays = garageBays(100, 60, 10, 2, 115, 135, 6);
    expect(bays.map((b) => b.team)).toEqual([1, 2, 3]);
    expect(bays[0]).toEqual({ d0: 115, d1: 119, team: 1 });
    expect(bays[2]).toEqual({ d0: 131, d1: 135, team: 3 });
  });

  it('has pit wall and garage defs with no hit box', () => {
    for (const name of ['trackside/pit-wall', 'trackside/garage']) {
      const def = CONFIG.props.sprites[name];
      expect(def.sideOn).toBe(true);
      expect(def.hitWidth).toBe(0);
    }
  });
});
