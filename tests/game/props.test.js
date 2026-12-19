import { describe, it, expect, vi } from 'vitest';
import { placeProps } from '../../src/game/props.js';
import { buildSegments } from '../../src/engine/road.js';
import { CONFIG } from '../../src/config.js';
import valle from '../../src/data/tracks/valle.json';

function fakeTrack(props) {
  return {
    length_m: 100,
    sections: [{ id: 's', start_m: 0, length_m: 100, curve: 0, elev_start_m: 0, elev_end_m: 0 }],
    props,
  };
}
function setup(props) {
  const track = fakeTrack(props);
  const segments = buildSegments(track);
  return { track, segments };
}
const all = (segs) => segs.flatMap((s) => s.sprites);

describe('placeProps', () => {
  it('expands repeat', () => {
    const { track, segments } = setup([
      { sprite: 'trackside/hoarding', at_m: 0, side: 'left', offset: 1.5, repeat: { every_m: 20, count: 4 } },
    ]);
    expect(placeProps(segments, track)).toBe(4);
    expect(all(segments)).toHaveLength(4);
  });

  it('signs offsets by side and handles both and over', () => {
    const { track, segments } = setup([
      { sprite: 'trackside/hoarding', at_m: 10, side: 'left', offset: 1.5 },
      { sprite: 'trackside/hoarding', at_m: 30, side: 'right', offset: 1.5 },
      { sprite: 'trackside/cypress', at_m: 50, side: 'both', offset: 2.4 },
      { sprite: 'trackside/start-gantry', at_m: 70, side: 'over' },
    ]);
    expect(placeProps(segments, track)).toBe(5);
    const s = all(segments);
    expect(s[0].offset).toBeLessThan(0);
    expect(s[0].flip).toBe(true);
    expect(s[1].offset).toBeGreaterThan(0);
    expect(s[2].offset).toBeLessThan(0);
    expect(s[3].offset).toBeGreaterThan(0);
    expect(s[4].offset).toBe(0);
    expect(s[4].hitWidth).toBe(0);
  });

  it('clears the kerb for wide sprites', () => {
    const { track, segments } = setup([{ sprite: 'trackside/grandstand', at_m: 0, side: 'right', offset: 1.0 }]);
    placeProps(segments, track);
    const r = CONFIG.road;
    const min = 1 + r.kerbWidthRatio + 25 / 2 / r.roadHalfWidth;
    expect(all(segments)[0].offset).toBeGreaterThanOrEqual(min);
  });

  it('is deterministic and jitters within range', () => {
    const props = [{ sprite: 'trackside/cypress', at_m: 0, side: 'right', offset: 2.4, repeat: { every_m: 5, count: 10 }, scale_jitter: [0.8, 1.2] }];
    const a = setup(props);
    const b = setup(props);
    placeProps(a.segments, a.track);
    placeProps(b.segments, b.track);
    const sa = all(a.segments).map((e) => e.scale);
    expect(sa).toEqual(all(b.segments).map((e) => e.scale));
    expect(sa.every((v) => v >= 0.8 && v <= 1.2)).toBe(true);
    expect(new Set(sa).size).toBeGreaterThan(1);
  });

  it('skips unknown names with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { track, segments } = setup([{ sprite: 'trackside/nope', at_m: 0, side: 'left', offset: 2 }]);
    expect(placeProps(segments, track)).toBe(0);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('does not double entries on a second call', () => {
    const { track, segments } = setup([{ sprite: 'trackside/hoarding', at_m: 0, side: 'both', offset: 2, repeat: { every_m: 10, count: 3 } }]);
    placeProps(segments, track);
    expect(placeProps(segments, track)).toBe(6);
    expect(all(segments)).toHaveLength(6);
  });

  it('wraps at_m past the lap', () => {
    const { track, segments } = setup([{ sprite: 'trackside/hoarding', at_m: 112, side: 'left', offset: 2 }]);
    placeProps(segments, track);
    expect(segments[2].sprites).toHaveLength(1); // 12 m -> segment 2 (5 m segments)
  });

  it('places valle.json props', () => {
    const segments = buildSegments(valle);
    const n = placeProps(segments, valle);
    expect(n).toBeGreaterThan(40);
    expect(all(segments)).toHaveLength(n);
  });
});
