// SVG sprite loading, livery tint and raster cache (T-104).
// Contract: docs/ARCHITECTURE.md, "engine/sprites.js".

import { CONFIG } from '../config.js';

export const DEFAULTS = {
  pixelRatio: CONFIG.render.pixelRatio,
  bucketStep: CONFIG.render.bucketStep,
  maxCacheEntries: CONFIG.render.maxCacheEntries,
};

// ---- Pure helpers (tested) ----

/** Replace currentColor and the root `color` attribute with `color`. */
export function applyColor(svgText, color) {
  if (!color) return svgText;
  let out = svgText.replace(/currentColor/g, color);
  out = out.replace(/<svg\b[^>]*>/, (tag) =>
    /\scolor\s*=\s*("[^"]*"|'[^']*')/.test(tag)
      ? tag.replace(/(\scolor\s*=\s*)("[^"]*"|'[^']*')/, `$1"${color}"`)
      : tag.replace(/<svg\b/, `<svg color="${color}"`),
  );
  return out;
}

/** Round height up to the next multiple of step. */
export function bucketHeight(height, step = DEFAULTS.bucketStep) {
  return Math.max(step, Math.ceil(height / step) * step);
}

/** Round height up to the next step multiple, capped at maxBucket (T-318). */
export function cappedBucket(height, step = DEFAULTS.bucketStep, max = CONFIG.render.maxBucket) {
  return Math.min(bucketHeight(height, step), max);
}

/**
 * Pre-warm work list (T-318): every team colour at every car frame and bucket from carHeights[0]
 * to carHeights[1], then each prop at every bucket from propHeights[0] to propHeights[1].
 * Near sizes come first so the likeliest rasters are ready earliest.
 */
export function prewarmPlan(colors, config = CONFIG.render.prewarm, step = DEFAULTS.bucketStep) {
  const steps = (lo, hi) => {
    const out = [];
    for (let h = bucketHeight(lo, step); h <= hi; h += step) out.push(h);
    return out;
  };
  const items = [];
  for (const h of steps(...config.carHeights)) {
    for (const name of config.carFrames) for (const color of colors) items.push({ name, color, height: h });
  }
  for (const h of steps(...config.propHeights)) {
    for (const name of config.props) items.push({ name, color: undefined, height: h });
  }
  return items;
}

export function cacheKey(name, color, bucket) {
  return `${name}|${color ?? ''}|${bucket}`;
}

/** Aspect ratio (width / height) from viewBox, else width/height attributes. */
export function parseAspect(svgText) {
  const tag = (svgText.match(/<svg\b[^>]*>/) || [''])[0];
  const vb = tag.match(/viewBox\s*=\s*["']\s*([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)\s*["']/);
  if (vb && +vb[3] > 0 && +vb[4] > 0) return +vb[3] / +vb[4];
  const w = tag.match(/\swidth\s*=\s*["']([\d.]+)/);
  const h = tag.match(/\sheight\s*=\s*["']([\d.]+)/);
  if (w && h && +h[1] > 0) return +w[1] / +h[1];
  return 1;
}

/** Set root width/height so the Image renders at the exact raster size. */
export function setSvgSize(svgText, width, height) {
  return svgText.replace(/<svg\b[^>]*>/, (tag) => {
    let t = tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/g, '');
    return t.replace(/<svg\b/, `<svg width="${width}" height="${height}"`);
  });
}

/** Least-recently-used map. get() and set() mark an entry as most recent. */
export class LRUCache {
  constructor(max = DEFAULTS.maxCacheEntries) {
    this.max = max;
    this.map = new Map();
  }
  get size() { return this.map.size; }
  has(key) { return this.map.has(key); }
  get(key) {
    if (!this.map.has(key)) return undefined;
    const v = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, v);
    return v;
  }
  set(key, value) {
    this.map.delete(key);
    this.map.set(key, value);
    while (this.map.size > this.max) {
      this.map.delete(this.map.keys().next().value);
    }
  }
}

// ---- Module state ----

const svgSources = new Map(); // name -> svg text
const cache = new LRUCache(DEFAULTS.maxCacheEntries);
const pending = new Set(); // keys being rasterized
const failed = new Set(); // keys that failed once; not retried every frame

export async function loadSprites(manifest) {
  await Promise.all(
    Object.entries(manifest).map(async ([name, url]) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`sprite ${name}: HTTP ${res.status}`);
      svgSources.set(name, await res.text());
    }),
  );
}

function rasterize(svgText, width, height) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgText], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('sprite rasterize failed'));
    };
    img.src = url;
  });
}

/** Number of cached rasters (for the ?perf=1 overlay). */
export function spriteCacheSize() {
  return cache.size;
}

/** Returns a cached canvas, or null while the raster is being made. */
export function getSprite(name, { color, height }) {
  const bucket = cappedBucket(height);
  const key = cacheKey(name, color, bucket);
  const hit = cache.get(key);
  if (hit) return hit;
  if (pending.has(key) || failed.has(key)) return null;
  const src = svgSources.get(name);
  if (!src) return null;
  const px = bucket * CONFIG.render.pixelRatio;
  const w = Math.max(1, Math.round(px * parseAspect(src)));
  pending.add(key);
  rasterize(setSvgSize(applyColor(src, color), w, px), w, px)
    .then((canvas) => cache.set(key, canvas))
    .catch((err) => {
      failed.add(key);
      console.warn(`[sprites] ${key}:`, err.message);
    })
    .finally(() => pending.delete(key));
  return null;
}

export function drawSprite(ctx, name, { x, y, height, color, flip = false, anchor = 'bottom-center' }) {
  const sprite = getSprite(name, { color, height });
  if (!sprite) return;
  const h = height;
  const w = h * (sprite.width / sprite.height);
  let dx = x - w / 2;
  let dy = y - h;
  if (anchor === 'center') dy = y - h / 2;
  else if (anchor === 'top-center') dy = y;
  ctx.save();
  if (flip) {
    ctx.translate(x, 0);
    ctx.scale(-1, 1);
    ctx.translate(-x, 0);
  }
  ctx.drawImage(sprite, dx, dy, w, h);
  ctx.restore();
}

/**
 * Spread a pre-warm list across frames (T-318). Call step() once per frame: it starts up to `perFrame`
 * rasters, and none while `maxPending` are still in flight. Rasters already cached cost nothing.
 */
export function createPrewarmer(items, { perFrame = 2, maxPending = 4, get = getSprite, pendingCount = () => pending.size } = {}) {
  let next = 0;
  return {
    step() {
      let started = 0;
      while (next < items.length && started < perFrame && pendingCount() < maxPending) {
        get(items[next].name, items[next].color === undefined ? { height: items[next].height } : items[next]);
        next++;
        started++;
      }
      return started;
    },
    done: () => next >= items.length,
    remaining: () => items.length - next,
  };
}
