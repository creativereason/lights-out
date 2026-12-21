// T-322: approach brake cue.
import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { buildSegments } from '../../src/engine/road.js';
import { brakeCue, brakingDistance } from '../../src/game/brakeCue.js';
import { brakeFromSpeed } from '../../src/game/ai.js';
import { cornerLimit } from '../../src/game/car.js';

// 3000 m: straight to 1500, a 100 m left corner with apex 90 km/h, then straight.
const track = {
  length_m: 3000,
  sections: [
    { id: 's1', type: 'straight', start_m: 0, length_m: 1500, curve: 0, elev_start_m: 0, elev_end_m: 0 },
    { id: 'C1', type: 'corner', start_m: 1500, length_m: 100, curve: -3, apex_kmh: 90, elev_start_m: 0, elev_end_m: 0 },
    { id: 's2', type: 'straight', start_m: 1600, length_m: 1400, curve: 0, elev_start_m: 0, elev_end_m: 0 },
  ],
};
const segments = buildSegments(track);
const apex = segments.filter((s) => s.sectionId === 'C1').reduce((m, s) => Math.min(m, cornerLimit(s)), Infinity);
const { brakeScale, reactionS, lateOver } = CONFIG.brakeCue;

describe('brakingDistance', () => {
  it('inverts brakeFromSpeed', () => {
    for (const [v, t] of [[90, 25], [70, 40], [50, 45]]) {
      const d = brakingDistance(v, t);
      expect(brakeFromSpeed(t, d, 1)).toBeCloseTo(v, 1);
    }
    expect(brakingDistance(30, 40)).toBe(0);
    expect(brakingDistance(80, 30, 0.8)).toBeGreaterThan(brakingDistance(80, 30, 1)); // worn tyres stop later
  });
});

describe('brakeCue states', () => {
  it('none far from any corner', () => {
    expect(brakeCue({ z: 200, speed: 80 }, segments).state).toBe('none');
    expect(brakeCue({ z: 2200, speed: 80 }, segments).state).toBe('none');
  });

  it('info with the corner, its direction and target, before the brake point', () => {
    const c = brakeCue({ z: 1500 - 350, speed: 40 }, segments);
    expect(c.state).toBe('info');
    expect(c.sectionId).toBe('C1');
    expect(c.dir).toBe(-1);
    expect(c.targetKmh).toBeCloseTo(apex * 3.6, 6);
    expect(c.distance).toBeGreaterThan(340);
    expect(c.distance).toBeLessThan(360);
  });

  it('brake from brakeScale x the braking distance plus the reaction margin before the corner', () => {
    const v = 85;
    // The binding segment is the first at the apex limit; find the cue edge by stepping z forward.
    let edge = null;
    for (let z = 1500 - 400; z < 1500; z += 0.5) {
      if (brakeCue({ z, speed: v }, segments).state !== 'info') {
        edge = z;
        break;
      }
    }
    expect(edge).not.toBeNull();
    const apexZ = segments.find((s) => s.sectionId === 'C1' && cornerLimit(s) <= apex + 1e-9).z;
    const want = apexZ - (brakeScale * brakingDistance(v, apex) + reactionS * v);
    expect(Math.abs(edge - want)).toBeLessThan(6);
    expect(brakeCue({ z: edge, speed: v }, segments).state).toBe('brake');
  });

  it('late when full braking now still ends past the holdable overspeed', () => {
    const v = 85;
    const apexZ = segments.find((s) => s.sectionId === 'C1' && cornerLimit(s) <= apex + 1e-9).z;
    const d = brakingDistance(v, apex * (1 + lateOver));
    expect(brakeCue({ z: apexZ - d + 3, speed: v }, segments).state).toBe('late');
    expect(brakeCue({ z: apexZ - d - 15, speed: v }, segments).state).toBe('brake');
  });

  it('over in the corner past its limit; info at the limit', () => {
    const z = 1550;
    expect(brakeCue({ z, speed: apex * 1.05 }, segments).state).toBe('over');
    expect(brakeCue({ z, speed: apex }, segments).state).toBe('info');
    expect(brakeCue({ z, speed: apex }, segments).distance).toBe(0);
  });

  it('worn tyres move the brake point earlier', () => {
    const at = (grip) => {
      for (let z = 1100; z < 1500; z += 1) if (brakeCue({ z, speed: 85 }, segments, grip).state !== 'info') return z;
      return null;
    };
    expect(at(0.8)).toBeLessThan(at(1));
  });
});
