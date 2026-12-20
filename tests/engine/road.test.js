import { describe, it, expect } from 'vitest';
import valle from '../../src/data/tracks/valle.json';
import { buildSegments, findSegment, projectAhead, DEFAULTS } from '../../src/engine/road.js';

const segments = buildSegments(valle);
const section = (id) => valle.sections.find((s) => s.id === id);

describe('buildSegments', () => {
  it('splits Valle into 786 segments of 5 m', () => {
    expect(segments).toHaveLength(786);
    expect(segments[1].z - segments[0].z).toBe(DEFAULTS.segmentLength);
    const last = segments[segments.length - 1];
    expect(last.z + DEFAULTS.segmentLength).toBe(valle.length_m);
  });

  it('numbers segments and gives each the Segment shape', () => {
    segments.forEach((s, i) => {
      expect(s.index).toBe(i);
      expect(s.z).toBeCloseTo(i * 5);
      expect(s.sprites).toEqual([]);
    });
  });

  it('assigns each segment to the section containing its start z', () => {
    expect(segments[0].sectionId).toBe('main-straight');
    // T1 starts at 668.4 m: segment 133 (665 m) is still main straight, 134 (670 m) is T1.
    expect(segments[133].sectionId).toBe('main-straight');
    expect(segments[134].sectionId).toBe('T1');
    expect(segments[785].sectionId).toBe('T11');
  });

  it('carries curve from sections', () => {
    expect(findSegment(segments, 2840).curve).toBe(section('T7').curve);
    expect(findSegment(segments, 2840).curve).toBe(-6);
    expect(findSegment(segments, 700).curve).toBe(-4);
    expect(findSegment(segments, 100).curve).toBe(0);
    for (const s of segments) {
      const src = valle.sections.find((sec) => sec.id === s.sectionId);
      expect(s.curve).toBe(src.curve);
    }
  });

  it('interpolates elevation by z and keeps the road continuous', () => {
    expect(segments[0].y1).toBe(0);
    // Main straight falls 0 to -4 m over 668.4 m.
    expect(segments[60].y1).toBeCloseTo((-4 * 300) / 668.4, 6);
    // T4 crest reaches 18 m.
    expect(findSegment(segments, 1600).y1).toBeCloseTo(18, 6);
    expect(findSegment(segments, 2840).y1).toBeCloseTo(-8, 6);
    for (let i = 1; i < segments.length; i++) {
      expect(segments[i].y1).toBeCloseTo(segments[i - 1].y2, 6);
    }
    // Lap closes: last segment ends where the first begins.
    expect(segments[785].y2).toBeCloseTo(segments[0].y1, 6);
  });

  it('marks aero zones from sections', () => {
    expect(findSegment(segments, 300).aeroZone).toBe(true);
    expect(findSegment(segments, 2500).aeroZone).toBe(true);
    expect(findSegment(segments, 700).aeroZone).toBe(false);
    expect(findSegment(segments, 2840).aeroZone).toBe(false);
  });

  it('alternates color every rumbleLength segments', () => {
    const r = DEFAULTS.rumbleLength;
    expect(segments.slice(0, r).every((s) => s.color === 'light')).toBe(true);
    expect(segments.slice(r, 2 * r).every((s) => s.color === 'dark')).toBe(true);
    expect(segments[2 * r].color).toBe('light');
    // 786 / 3 = 262 bands, so the pattern joins cleanly across the start line.
    expect(segments[785].color).toBe('dark');
  });

  it('merges a passed config over DEFAULTS', () => {
    const coarse = buildSegments(valle, { segmentLength: 10, rumbleLength: 1 });
    expect(coarse).toHaveLength(393);
    expect(coarse[1].color).toBe('dark');
  });

  it('defaults run-off to grass on both sides', () => {
    const plain = buildSegments({ ...valle, runoff: undefined, pit: undefined });
    for (const s of plain) expect(s.runoff).toEqual({ left: 'grass', right: 'grass' });
  });

  describe('runoff', () => {
    const track = {
      length_m: 100,
      sections: [
        { id: 'a', start_m: 0, length_m: 40, elev_start_m: 0, elev_end_m: 0, curve: 0 },
        { id: 'b', start_m: 40, length_m: 30, elev_start_m: 0, elev_end_m: 0, curve: 2 },
        { id: 'c', start_m: 70, length_m: 30, elev_start_m: 0, elev_end_m: 0, curve: 0 },
      ],
    };
    const cfg = { segmentLength: 10 };

    it('covers before_m and after_m around a section', () => {
      const segs = buildSegments({ ...track, runoff: [{ section: 'b', side: 'right', surface: 'gravel', before_m: 20, after_m: 10 }] }, cfg);
      // 'b' spans 40..70; with margins 20..80, so segments 2..7 by midpoint.
      expect(segs[2].runoff.right).toBe('gravel');
      expect(segs[7].runoff.right).toBe('gravel');
      expect(segs[1].runoff.right).toBe('grass');
      expect(segs[8].runoff.right).toBe('grass');
      expect(segs.every((s) => s.runoff.left === 'grass')).toBe(true);
    });

    it('wraps a range that runs past the start line', () => {
      const segs = buildSegments({ ...track, runoff: [{ section: 'c', side: 'left', surface: 'asphalt', before_m: 0, after_m: 20 }] }, cfg);
      // 'c' spans 70..100, plus 20 m past the line: segments 7, 8, 9, 0, 1.
      for (const i of [7, 8, 9, 0, 1]) expect(segs[i].runoff.left).toBe('asphalt');
      for (const i of [2, 3, 4, 5, 6]) expect(segs[i].runoff.left).toBe('grass');
    });

    it('wraps a range that starts before the start line', () => {
      const segs = buildSegments({ ...track, runoff: [{ section: 'a', side: 'right', surface: 'gravel', before_m: 20, after_m: 0 }] }, cfg);
      for (const i of [8, 9, 0, 1, 2, 3]) expect(segs[i].runoff.right).toBe('gravel');
      expect(segs[4].runoff.right).toBe('grass');
      expect(segs[7].runoff.right).toBe('grass');
    });

    it('ignores unknown sections', () => {
      const segs = buildSegments({ ...track, runoff: [{ section: 'zz', side: 'left', surface: 'gravel', before_m: 0, after_m: 0 }] }, cfg);
      expect(segs.every((s) => s.runoff.left === 'grass')).toBe(true);
    });
  });

  describe('pit (T-314)', () => {
    // 200 m lap in 10 m segments, road half-width 10 m: width_m 20 is 2 half-widths.
    const track = {
      length_m: 200,
      sections: [{ id: 'a', start_m: 0, length_m: 200, elev_start_m: 0, elev_end_m: 0, curve: 0 }],
    };
    const cfg = { segmentLength: 10, roadHalfWidth: 10 };
    const pit = { side: 'left', entry_m: 150, exit_m: 90, offset: 1.5, width_m: 20, blend_m: 30, limiter_m: [185, 64] };
    const segs = buildSegments({ ...track, pit }, cfg);
    const inRange = [15, 16, 17, 18, 19, 0, 1, 2, 3, 4, 5, 6, 7, 8];

    it('resolves onto segments across the start line', () => {
      for (const i of inRange) {
        expect(segs[i].pit.side).toBe('left');
        expect(segs[i].pit.inner).toBe(1.5);
      }
    });

    it('leaves segments outside the range without pit', () => {
      for (const i of [9, 10, 11, 12, 13, 14]) expect(segs[i].pit).toBeUndefined();
      expect(buildSegments(track, cfg).every((s) => s.pit === undefined)).toBe(true);
    });

    it('blends the outer edge from nothing at the ends to full width in the middle', () => {
      expect(segs[15].pit.outer).toBeCloseTo(1.5); // starts at the entry
      expect(segs[15].pit.outerEnd).toBeGreaterThan(1.5);
      expect(segs[15].pit.outerEnd).toBeLessThan(segs[16].pit.outerEnd);
      expect(segs[16].pit.outer).toBeCloseTo(segs[15].pit.outerEnd); // continuous between segments
      expect(segs[17].pit.outerEnd).toBeCloseTo(3.5); // full width 30 m past the entry
      for (const i of [18, 19, 0, 1, 2, 3, 4, 5]) {
        expect(segs[i].pit.outer).toBeCloseTo(3.5);
        expect(segs[i].pit.outerEnd).toBeCloseTo(3.5);
      }
      expect(segs[6].pit.outer).toBeCloseTo(3.5); // exit blend from 60 m to 90 m
      expect(segs[7].pit.outer).toBeLessThan(3.5);
      expect(segs[8].pit.outerEnd).toBeCloseTo(1.5); // ends at the exit
    });

    it('sets the run-off on its side to asphalt over the whole range, blends included (T-601)', () => {
      for (const i of inRange) expect(segs[i].runoff.left).toBe('asphalt');
      for (const i of [9, 10, 14]) expect(segs[i].runoff.left).toBe('grass');
      expect(segs.every((s) => s.runoff.right === 'grass')).toBe(true);
    });

    it('sets wallX over the full-width part only, when wall_offset is given (T-601)', () => {
      expect(segs.every((s) => s.pit?.wallX === undefined)).toBe(true);
      const walled = buildSegments({ ...track, pit: { ...pit, wall_offset: 1.3 } }, cfg);
      for (const i of [18, 19, 0, 1, 2, 3, 4, 5]) expect(walled[i].pit.wallX).toBe(1.3);
      for (const i of [15, 16, 17, 6, 7, 8]) expect(walled[i].pit.wallX).toBeUndefined();
    });

    it('marks the speed-limit lines with their distance into the segment', () => {
      expect(segs[18].pit.limitAt).toBeCloseTo(5);
      expect(segs[6].pit.limitAt).toBeCloseTo(4);
      expect(segs.filter((s) => s.pit?.limitAt != null)).toHaveLength(2);
    });

    it('resolves Valle: lane beside the grid, asphalt run-off on the left there', () => {
      const s0 = findSegment(segments, 5);
      expect(s0.pit.side).toBe('left');
      expect(s0.pit.outer - s0.pit.inner).toBeCloseTo(valle.pit.width_m / DEFAULTS.roadHalfWidth);
      expect(s0.runoff.left).toBe('asphalt');
      expect(findSegment(segments, 1000).pit).toBeUndefined();
    });
  });
});

describe('projectAhead', () => {
  const viewport = { width: 960, height: 540 };
  const straight = {
    length_m: 200,
    sections: [{ id: 's', start_m: 0, length_m: 200, elev_start_m: 0, elev_end_m: 0, curve: 0 }],
  };
  const flat = buildSegments(straight);

  it('keeps the camera lane on screen and centred on a straight', () => {
    const spot = projectAhead(flat, { z: 0, x: 0.4, height: 2.2 }, viewport, 4.2);
    expect(spot.screenX).toBeCloseTo(viewport.width / 2, 4);
    expect(spot.screenY).toBeGreaterThan(viewport.height / 2);
    expect(spot.screenY).toBeLessThan(viewport.height);
  });

  it('projects the near-plane clip below the canvas', () => {
    const spot = projectAhead(flat, { z: 0, x: 0, height: 2.2 }, viewport, 0.3);
    expect(spot.screenY).toBeGreaterThan(viewport.height);
  });
});

describe('findSegment', () => {
  it('finds the segment at z', () => {
    expect(findSegment(segments, 0).index).toBe(0);
    expect(findSegment(segments, 4.99).index).toBe(0);
    expect(findSegment(segments, 5).index).toBe(1);
    expect(findSegment(segments, valle.length_m - 0.1).index).toBe(785);
  });

  it('wraps at the lap end', () => {
    expect(findSegment(segments, valle.length_m).index).toBe(0);
    expect(findSegment(segments, valle.length_m + 5).index).toBe(1);
    expect(findSegment(segments, valle.length_m * 3 + 12).index).toBe(2);
  });

  it('wraps negative z', () => {
    expect(findSegment(segments, -1).index).toBe(785);
    expect(findSegment(segments, -5).index).toBe(785);
    expect(findSegment(segments, -5.01).index).toBe(784);
    expect(findSegment(segments, -valle.length_m).index).toBe(0);
  });
});
