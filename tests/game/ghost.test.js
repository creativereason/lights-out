import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import {
  createRecorder, ghostAt, encodeLap, decodeLap, storageKey, isBetterLap, saveIfBest, loadGhost,
} from '../../src/game/ghost.js';

const LEN = 1000;

function record(speed, lapS, hz = 20) {
  const r = createRecorder({ ...CONFIG.ghost, hz }, LEN);
  r.start();
  for (let t = 0; t <= lapS + 1e-9; t += 1 / 60) {
    r.sample(t, (900 + speed * t) % LEN, 0.25, -0.5, t > 1);
  }
  return r.lap();
}

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m };
}

describe('recorder', () => {
  it('records at the configured rate, not every step', () => {
    const lap = record(50, 2, 20);
    const n = lap.samples.length / 4;
    expect(n).toBeGreaterThanOrEqual(40);
    expect(n).toBeLessThanOrEqual(42);
    expect(lap.hz).toBe(20);
    expect(lap.lapS).toBeCloseTo(2, 1);
  });
  it('start() clears a previous attempt', () => {
    const r = createRecorder(CONFIG.ghost, LEN);
    r.sample(0, 1, 0, 0, false);
    r.start();
    expect(r.lap().samples.length).toBe(0);
  });
});

describe('ghostAt', () => {
  it('interpolates between samples', () => {
    const lap = { samples: [0, 0, 0, 0, 10, 1, 1, 1], hz: 10, lapS: 0.1, lengthM: LEN };
    const g = ghostAt(lap, 0.05);
    expect(g.z).toBeCloseTo(5);
    expect(g.x).toBeCloseTo(0.5);
    expect(g.steer).toBeCloseTo(0.5);
  });
  it('wraps z across the lap line', () => {
    const lap = { samples: [990, 0, 0, 0, 10, 0, 0, 0], hz: 10, lapS: 0.1, lengthM: LEN };
    expect(ghostAt(lap, 0.05).z).toBeCloseTo(0);
    expect(ghostAt(lap, 0.025).z).toBeCloseTo(995);
    expect(ghostAt(lap, 0.075).z).toBeCloseTo(5);
  });
  it('returns null past the end', () => {
    const lap = record(50, 2);
    expect(ghostAt(lap, 2.5)).toBeNull();
    expect(ghostAt(lap, 1)).not.toBeNull();
  });
});

describe('encoding', () => {
  it('round-trips', () => {
    const lap = record(50, 3);
    const back = decodeLap(encodeLap(lap));
    expect(back.hz).toBe(lap.hz);
    expect(back.lengthM).toBe(LEN);
    expect(back.lapS).toBeCloseTo(lap.lapS, 3);
    expect(back.samples.length).toBe(lap.samples.length);
    expect(back.samples[4]).toBeCloseTo(lap.samples[4], 2);
    expect(back.samples[7]).toBe(lap.samples[7]);
  });
  it('rejects bad and old-version data', () => {
    const str = encodeLap(record(50, 1));
    expect(decodeLap(null)).toBeNull();
    expect(decodeLap('')).toBeNull();
    expect(decodeLap('garbage')).toBeNull();
    const v = CONFIG.ghost.version;
    expect(str.startsWith(`${v};`)).toBe(true);
    expect(decodeLap(str)).not.toBeNull();
    expect(decodeLap(str.replace(/^\d+;/, `${v - 1};`))).toBeNull();
    expect(decodeLap(str.replace(/^\d+;/, `${v + 1};`))).toBeNull();
    expect(decodeLap(`${str} 1,2,x,0`)).toBeNull();
    expect(decodeLap(str.slice(0, str.length - 3))).toBeNull();
  });
  it('drops a lap stored before the corner grip limit (version 1, T-319)', () => {
    expect(CONFIG.ghost.version).toBeGreaterThanOrEqual(2);
    const old = encodeLap(record(50, 1), { ...CONFIG.ghost, version: 1 });
    expect(old.startsWith('1;')).toBe(true);
    expect(decodeLap(old)).toBeNull();
    const st = fakeStorage();
    st.setItem(storageKey('valle'), old);
    expect(loadGhost(st, 'valle')).toBeNull();
  });
  it('keys by track id', () => {
    expect(storageKey('valle')).toBe('lightsout.ghost.valle');
  });
});

describe('saving', () => {
  it('a slower lap does not replace a faster one', () => {
    const st = fakeStorage();
    const fast = record(60, 2);
    const slow = record(40, 3);
    saveIfBest(st, 'valle', fast);
    const kept = st.m.get('lightsout.ghost.valle');
    saveIfBest(st, 'valle', slow);
    expect(st.m.get('lightsout.ghost.valle')).toBe(kept);
    expect(loadGhost(st, 'valle').lapS).toBeCloseTo(2, 1);
  });
  it('a faster lap replaces a slower one', () => {
    const st = fakeStorage();
    saveIfBest(st, 'valle', record(40, 3));
    saveIfBest(st, 'valle', record(60, 2));
    expect(loadGhost(st, 'valle').lapS).toBeCloseTo(2, 1);
    expect(isBetterLap(record(40, 3), loadGhost(st, 'valle'))).toBe(false);
  });
  it('ignores an empty lap and survives missing storage', () => {
    const st = fakeStorage();
    saveIfBest(st, 'valle', { samples: [], hz: 20, lapS: 0, lengthM: LEN });
    expect(st.m.size).toBe(0);
    expect(loadGhost(null, 'valle')).toBeNull();
  });
});
