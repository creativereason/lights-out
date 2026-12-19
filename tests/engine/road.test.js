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
