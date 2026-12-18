// Fixed-step game loop (T-108).
// Contract: docs/ARCHITECTURE.md, engine/loop.js.

import { CONFIG } from '../config.js';

/**
 * Run `update(dt)` at a fixed step and `render(alpha)` once per animation frame.
 * `alpha` is the leftover accumulator as a fraction of the step, in [0, 1).
 */
export function startLoop({ update, render }, config = CONFIG.loop) {
  const step = config.step;
  const maxFrameTime = config.maxFrameTime;
  let running = true;
  let last = performance.now();
  let acc = 0;
  let raf = 0;

  function frame(now) {
    if (!running) return;
    let frameTime = (now - last) / 1000;
    last = now;
    if (frameTime > maxFrameTime) frameTime = maxFrameTime;
    if (frameTime < 0) frameTime = 0;
    acc += frameTime;
    while (acc >= step) {
      update(step);
      acc -= step;
    }
    render(acc / step);
    raf = requestAnimationFrame(frame);
  }

  raf = requestAnimationFrame(frame);

  return {
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
  };
}
