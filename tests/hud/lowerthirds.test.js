import { describe, it, expect } from 'vitest';
import { createLowerThirds } from '../../src/hud/lowerthirds.js';

const cfg = { showSeconds: 4, fadeSeconds: 0.5 };
const ev = (id) => ({ kind: 'overtake', title: id, subtitle: '', id });

describe('lowerthirds', () => {
  it('is empty at start', () => {
    expect(createLowerThirds(cfg).current()).toBeNull();
  });
  it('fades in, holds, fades out', () => {
    const q = createLowerThirds(cfg);
    q.push(ev('a'));
    expect(q.current()).toMatchObject({ alpha: 0, slide: 0 });
    q.update(0.25);
    expect(q.current().alpha).toBeCloseTo(0.5);
    q.update(1);
    expect(q.current()).toMatchObject({ alpha: 1, slide: 1 });
    q.update(2.5); // age 3.75
    expect(q.current().alpha).toBeCloseTo(0.5);
    q.update(0.3);
    expect(q.current()).toBeNull();
  });
  it('is FIFO, one at a time', () => {
    const q = createLowerThirds(cfg);
    q.push(ev('a')); q.push(ev('b'));
    expect(q.current().event.id).toBe('a');
    q.update(4.1);
    expect(q.current().event.id).toBe('b');
    expect(q.current().age).toBeCloseTo(0.1);
    q.update(4);
    expect(q.current()).toBeNull();
  });
  it('drops duplicate ids', () => {
    const q = createLowerThirds(cfg);
    q.push(ev('a')); q.push(ev('a'));
    q.update(4.1);
    expect(q.current()).toBeNull();
  });
});
