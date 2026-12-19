import { CONFIG } from '../config.js';

export function createLowerThirds(config = CONFIG.lowerThirds) {
  const queue = [];
  const seen = new Set();
  let active = null; // { event, age }

  return {
    push(event) {
      if (!event || seen.has(event.id)) return;
      seen.add(event.id);
      queue.push(event);
      if (!active) active = { event: queue.shift(), age: 0 };
    },
    update(dt) {
      if (!active) return;
      active.age += dt;
      while (active && active.age >= config.showSeconds) {
        const carry = active.age - config.showSeconds;
        active = queue.length ? { event: queue.shift(), age: carry } : null;
      }
    },
    current() {
      if (!active) return null;
      const { age } = active;
      const f = config.fadeSeconds;
      const inT = f > 0 ? Math.min(1, age / f) : 1;
      const outT = f > 0 ? Math.min(1, (config.showSeconds - age) / f) : 1;
      const alpha = Math.max(0, Math.min(inT, outT));
      return { event: active.event, age, alpha, slide: inT };
    },
  };
}
