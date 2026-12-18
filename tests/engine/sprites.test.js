import { describe, it, expect } from 'vitest';
import { applyColor, bucketHeight, cacheKey, parseAspect, setSvgSize, LRUCache } from '../../src/engine/sprites.js';

const SVG = '<svg xmlns="x" viewBox="0 -8 120 72" width="240" height="144" color="#E8B53A"><path fill="currentColor"/><rect stroke="currentColor"/></svg>';

describe('applyColor', () => {
  it('replaces currentColor and the root color attribute', () => {
    const out = applyColor(SVG, '#112233');
    expect(out).not.toContain('currentColor');
    expect(out).not.toContain('#E8B53A');
    expect(out.match(/#112233/g).length).toBe(3);
  });
  it('adds a color attribute when the root has none', () => {
    expect(applyColor('<svg viewBox="0 0 1 1"></svg>', '#fff')).toContain('<svg color="#fff"');
  });
  it('leaves text alone without a color', () => {
    expect(applyColor(SVG, undefined)).toBe(SVG);
  });
});

describe('bucketHeight', () => {
  it('rounds up to multiples of 8', () => {
    expect(bucketHeight(1)).toBe(8);
    expect(bucketHeight(8)).toBe(8);
    expect(bucketHeight(8.1)).toBe(16);
    expect(bucketHeight(100)).toBe(104);
  });
});

describe('cacheKey', () => {
  it('joins name, color and bucket', () => {
    expect(cacheKey('car/rear-closed', '#fff', 64)).toBe('car/rear-closed|#fff|64');
  });
});

describe('svg sizing', () => {
  it('reads aspect from viewBox', () => expect(parseAspect(SVG)).toBeCloseTo(120 / 72));
  it('rewrites root width and height', () => {
    const out = setSvgSize(SVG, 100, 60);
    expect(out).toContain('width="100"');
    expect(out).toContain('height="60"');
    expect(out).not.toContain('width="240"');
  });
});

describe('LRUCache', () => {
  it('evicts the least recently used entry past max', () => {
    const c = new LRUCache(3);
    c.set('a', 1); c.set('b', 2); c.set('c', 3);
    c.get('a');
    c.set('d', 4);
    expect(c.has('b')).toBe(false);
    expect(c.has('a')).toBe(true);
    expect(c.size).toBe(3);
  });
  it('defaults to 400 entries', () => {
    const c = new LRUCache();
    for (let i = 0; i < 450; i++) c.set(i, i);
    expect(c.size).toBe(400);
    expect(c.has(49)).toBe(false);
    expect(c.has(50)).toBe(true);
  });
});
