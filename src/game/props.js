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
    // Side-on props only reach out by their depth, not their length.
    const reach = def.sideOn ? def.depthM : def.widthM;
    const clear = 1 + road.kerbWidthRatio + reach / 2 / road.roadHalfWidth + config.margin;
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
          z, // exact position along the lap, for smooth drawing between segment edges
          sideOn: !!def.sideOn,
          lengthM: def.lengthM ?? def.widthM,
          depthM: def.depthM ?? 0,
          side,
        });
        placed++;
      }
    }
  }
  return placed;
}

/**
 * Split a side-on prop of length lengthM centred at `depth` (meters ahead of the camera, may be
 * negative once the centre has passed) into vertical strips between nearM and farM.
 * Returns [{ d0, d1, u0, u1 }] ordered from the near end, where d is depth and u0 < u1 are the
 * source fractions (0..1) across the sprite. side is 1 for a prop right of the road, -1 for left:
 * the sprite is mapped so it reads correctly from the road, so on the right u grows toward the camera.
 * Returns [] when no part lies between nearM and farM.
 */
export function sideOnStrips(depth, lengthM, side, stripCount, nearM, farM) {
  const start = depth - lengthM / 2;
  const end = depth + lengthM / 2;
  const a = Math.max(start, nearM);
  const b = Math.min(end, farM);
  if (b <= a) return [];
  const n = Math.max(1, Math.floor(stripCount));
  const out = [];
  for (let i = 0; i < n; i++) {
    const d0 = a + ((b - a) * i) / n;
    const d1 = a + ((b - a) * (i + 1)) / n;
    const t0 = (d0 - start) / lengthM; // 0 at the near end
    const t1 = (d1 - start) / lengthM;
    out.push(side > 0 ? { d0, d1, u0: 1 - t1, u1: 1 - t0 } : { d0, d1, u0: t0, u1: t1 });
  }
  return out;
}
