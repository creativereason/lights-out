// Trackside prop placement (T-301).
// Turns track.props into segment.sprites entries: { name, offset, hitWidth, heightM, widthM, scale, flip }.

import { CONFIG } from '../config.js';
import { findSegment } from '../engine/road.js';

// Small seeded generator (mulberry32). Same seed gives the same layout.
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fill segment.sprites from track.props. Clears existing sprites first, so repeat calls are safe.
 * Returns the number of entries placed.
 */
export function placeProps(segments, track, config = CONFIG.props) {
  const road = CONFIG.road;
  const lap = track.length_m;
  const rng = makeRng(config.seed);
  for (const seg of segments) seg.sprites = [];

  let placed = 0;
  for (const prop of track.props ?? []) {
    const def = config.sprites[prop.sprite];
    if (!def) {
      console.warn(`placeProps: unknown sprite "${prop.sprite}", skipped`);
      continue;
    }
    const steps = prop.repeat ? prop.repeat.count : 1;
    const every = prop.repeat ? prop.repeat.every_m : 0;
    const [jMin, jMax] = prop.scale_jitter ?? [1, 1];
    const over = prop.side === 'over';
    const sides = over ? [0] : prop.side === 'both' ? [-1, 1] : [prop.side === 'left' ? -1 : 1];
    // Smallest |offset| that keeps the sprite off the kerb.
    const clear = 1 + road.kerbWidthRatio + def.widthM / 2 / road.roadHalfWidth + config.margin;
    const mag = Math.max(prop.offset ?? 0, config.minOffset, clear);

    for (let i = 0; i < steps; i++) {
      const z = (((prop.at_m + i * every) % lap) + lap) % lap;
      const seg = findSegment(segments, z);
      for (const side of sides) {
        const scale = jMin + (jMax - jMin) * rng();
        seg.sprites.push({
          name: prop.sprite,
          offset: over ? 0 : side * mag,
          hitWidth: over ? 0 : def.hitWidth,
          heightM: def.heightM,
          widthM: def.widthM,
          scale,
          flip: side < 0,
        });
        placed++;
      }
    }
  }
  return placed;
}
