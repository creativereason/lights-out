import { describe, it, expect } from 'vitest';
import { shiftOffset } from '../../src/engine/backdrop.js';

const PARALLAX = { far: 0.05, mid: 0.2, near: 0.5 };

describe('backdrop offset', () => {
  it('moves near farther than mid, and mid farther than far, for the same curveDelta', () => {
    const curveDelta = 2;
    const far = shiftOffset(0, curveDelta, PARALLAX.far);
    const mid = shiftOffset(0, curveDelta, PARALLAX.mid);
    const near = shiftOffset(0, curveDelta, PARALLAX.near);
    expect(Math.abs(near)).toBeGreaterThan(Math.abs(mid));
    expect(Math.abs(mid)).toBeGreaterThan(Math.abs(far));
  });

  it('leaves offsets unchanged when curveDelta is 0', () => {
    expect(shiftOffset(12, 0, PARALLAX.far)).toBe(12);
    expect(shiftOffset(-4, 0, PARALLAX.mid)).toBe(-4);
    expect(shiftOffset(0, 0, PARALLAX.near)).toBe(0);
  });
});
