// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { startLoop } from '../../src/engine/loop.js';

describe('startLoop', () => {
  let now;
  let queue;
  let nextId;

  beforeEach(() => {
    now = 0;
    queue = [];
    nextId = 1;
    vi.stubGlobal('performance', { now: () => now });
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      const id = nextId++;
      queue.push({ id, cb });
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id) => {
      queue = queue.filter((item) => item.id !== id);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function flush(at) {
    now = at;
    const pending = queue.splice(0, queue.length);
    for (const item of pending) item.cb(now);
  }

  it('calls update with the fixed step and render once per frame', () => {
    const updates = [];
    const renders = [];
    const loop = startLoop({
      update: (dt) => updates.push(dt),
      render: (alpha) => renders.push(alpha),
    });

    flush(0);
    expect(updates).toEqual([]);
    expect(renders).toHaveLength(1);

    flush(CONFIG.loop.step * 1000);
    expect(updates).toEqual([CONFIG.loop.step]);
    expect(renders).toHaveLength(2);
    expect(renders[1]).toBeGreaterThanOrEqual(0);
    expect(renders[1]).toBeLessThan(1);

    loop.stop();
  });

  it('runs two updates when a frame lasts two steps', () => {
    const updates = [];
    const loop = startLoop({
      update: (dt) => updates.push(dt),
      render: () => {},
    });

    flush(0);
    flush(CONFIG.loop.step * 2 * 1000);
    expect(updates).toHaveLength(2);
    expect(updates.every((dt) => dt === CONFIG.loop.step)).toBe(true);
    loop.stop();
  });

  it('clamps a long frame to maxFrameTime', () => {
    const updates = [];
    const loop = startLoop({
      update: (dt) => updates.push(dt),
      render: () => {},
    });

    flush(0);
    flush(10_000);
    const maxSteps = Math.floor(CONFIG.loop.maxFrameTime / CONFIG.loop.step);
    expect(updates.length).toBe(maxSteps);
    loop.stop();
  });

  it('stop() cancels further frames', () => {
    const renders = [];
    const loop = startLoop({
      update: () => {},
      render: () => renders.push(1),
    });

    flush(0);
    expect(renders).toHaveLength(1);
    loop.stop();
    flush(CONFIG.loop.step * 1000);
    expect(renders).toHaveLength(1);
  });
});
