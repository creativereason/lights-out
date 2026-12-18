import { describe, it, expect } from 'vitest';
import valle from '../src/data/tracks/valle.json';

describe('smoke', () => {
  it('loads the Valle track data', () => {
    expect(valle.length_m).toBe(4200);
  });
});
