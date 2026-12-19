// Road segments and pseudo-3D renderer (T-103).
//
// Method: Lou's Pseudo 3D page and Jake Gordon's Javascript Racer (v2 curves, v3 hills).
// Curves use the dx/ddx accumulation: each segment adds its curve to dx, and dx to x.
// Hills come from per-segment world elevation, projected with a clip line so a crest
// hides the road behind it. Segments are drawn near to far.

import { CONFIG } from '../config.js';

// Re-export so existing tests and callers can keep reading DEFAULTS.
export const DEFAULTS = CONFIG.road;

function settings(config) {
  return config ? { ...DEFAULTS, ...config } : DEFAULTS;
}

function sortedSections(track) {
  return [...track.sections].sort((a, b) => a.start_m - b.start_m);
}

// Section containing distance z (0 <= z <= lap). z exactly at the lap end maps to the last section.
function sectionAt(sections, z) {
  let found = sections[0];
  for (const s of sections) {
    if (s.start_m <= z) found = s;
    else break;
  }
  return found;
}

function elevationIn(section, z) {
  const len = section.length_m;
  const t = len > 0 ? Math.min(1, Math.max(0, (z - section.start_m) / len)) : 0;
  return section.elev_start_m + (section.elev_end_m - section.elev_start_m) * t;
}

/**
 * Split track sections into fixed-length segments.
 * A segment belongs to the section that contains its start z. Section boundaries are not
 * multiples of segmentLength, so a segment may overlap the next section by up to one
 * segment length; it still takes its curve and aero zone from the start section.
 * Elevation y1 / y2 is interpolated by z at the segment's start and end, so hills are exact.
 */
export function buildSegments(track, config = CONFIG.road) {
  const cfg = settings(config);
  const sections = sortedSections(track);
  const lap = track.length_m;
  const count = Math.max(1, Math.round(lap / cfg.segmentLength));
  const segLen = lap / count; // equals segmentLength when the lap divides evenly (Valle: 840 x 5 m)

  const segments = new Array(count);
  for (let i = 0; i < count; i++) {
    const z = i * segLen;
    const zEnd = i === count - 1 ? lap : z + segLen;
    const section = sectionAt(sections, z);
    const endSection = sectionAt(sections, zEnd);
    segments[i] = {
      index: i,
      z,
      curve: section.curve ?? 0,
      y1: elevationIn(section, z),
      y2: elevationIn(endSection, zEnd),
      sectionId: section.id,
      aeroZone: Boolean(section.aero_zone),
      color: Math.floor(i / cfg.rumbleLength) % 2 === 0 ? 'light' : 'dark',
      sprites: [],
      runoff: { left: 'grass', right: 'grass' },
    };
  }
  applyRunoff(segments, track, sections, segLen);
  return segments;
}

// Resolve track.runoff (section-relative ranges) onto segment.runoff. Ranges may wrap the lap.
function applyRunoff(segments, track, sections, segLen) {
  if (!Array.isArray(track.runoff)) return;
  const lap = track.length_m;
  const SURFACES = new Set(['grass', 'gravel', 'asphalt']);
  for (const r of track.runoff) {
    const surface = SURFACES.has(r.surface) ? r.surface : 'grass'; // unknown names behave as grass
    const sec = sections.find((s) => s.id === r.section);
    if (!sec || (r.side !== 'left' && r.side !== 'right')) continue;
    const from = sec.start_m - (r.before_m ?? 0);
    const to = sec.start_m + sec.length_m + (r.after_m ?? 0);
    if (to - from >= lap) {
      for (const seg of segments) seg.runoff[r.side] = surface;
      continue;
    }
    for (const seg of segments) {
      const mid = seg.z + segLen / 2;
      // Test the segment midpoint against the range, shifted by whole laps to handle wrapping.
      for (const shift of [-lap, 0, lap]) {
        const m = mid + shift;
        if (m >= from && m < to) {
          seg.runoff[r.side] = surface;
          break;
        }
      }
    }
  }
}

function segmentLengthOf(segments) {
  return segments.length > 1 ? segments[1].z - segments[0].z : Infinity;
}

function wrap(z, lap) {
  const m = z % lap;
  return m < 0 ? m + lap : m;
}

/**
 * Project a point on the camera's lane, `distance` meters ahead of the camera.
 * Returns { screenX, screenY, screenW, scale } or null if it is past the draw distance.
 * screenX is the lane at camera.x, so the player stays centred on a straight while the road shifts.
 * Use this for the player car. The segment under the camera is clipped at nearPlane and projects
 * below the canvas.
 */
export function projectAhead(segments, camera, viewport, distance, config) {
  const cfg = settings(config);
  const halfW = viewport.width / 2;
  const halfH = viewport.height / 2;
  const count = segments.length;
  const segLen = segmentLengthOf(segments);
  const lap = segLen * count;
  const cameraDepth = 1 / Math.tan(((cfg.fieldOfView / 2) * Math.PI) / 180);
  const projScale = cameraDepth * halfW;
  const roadW = cfg.roadHalfWidth;

  const camZ = wrap(camera.z ?? 0, lap);
  const base = findSegment(segments, camZ);
  const basePct = (camZ - base.z) / segLen;
  const groundY = base.y1 + (base.y2 - base.y1) * basePct;
  const ey = cfg.elevationScale;
  const camY = groundY * ey + (camera.height ?? cfg.cameraHeight);
  const target = Math.max(distance, cfg.nearPlane);

  let x = 0;
  let dx = -(base.curve * cfg.curveScale * basePct);
  const draw = Math.min(cfg.drawDistance, count);

  for (let n = 0; n < draw; n++) {
    const seg = segments[(base.index + n) % count];
    const loop = base.index + n >= count ? lap : 0;
    const z1 = seg.z + loop - camZ;
    const z2 = z1 + segLen;
    const xa = x;
    const xb = x + dx;
    x = xb;
    dx += seg.curve * cfg.curveScale;
    if (z2 < target) continue;

    const span = z2 - z1;
    const t = span > 0 ? Math.min(1, Math.max(0, (target - z1) / span)) : 0;
    const z = Math.max(z1 + (z2 - z1) * t, cfg.nearPlane);
    const xw = xa + (xb - xa) * t;
    const yw = (seg.y1 + (seg.y2 - seg.y1) * t) * ey;
    const s = projScale / z;
    return {
      screenX: halfW + s * xw,
      screenY: halfH - s * (yw - camY),
      screenW: s * roadW,
      scale: s / halfW,
    };
  }
  return null;
}

/** Segment at distance z, wrapping past the lap end and for negative z. */
export function findSegment(segments, z) {
  const segLen = segmentLengthOf(segments);
  if (!Number.isFinite(segLen)) return segments[0];
  const lap = segLen * segments.length;
  const i = Math.floor(wrap(z, lap) / segLen);
  return segments[Math.min(i, segments.length - 1)];
}

function fillQuad(ctx, color, x1, y1, w1, x2, y2, w2) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1 - w1, y1);
  ctx.lineTo(x1 + w1, y1);
  ctx.lineTo(x2 + w2, y2);
  ctx.lineTo(x2 - w2, y2);
  ctx.closePath();
  ctx.fill();
}

// Fill the strip between fractions a and b of the road half-width (a < b), on one side.
function fillStrip(ctx, color, side, a, b, x1, y1, w1, x2, y2, w2) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1 + side * w1 * a, y1);
  ctx.lineTo(x1 + side * w1 * b, y1);
  ctx.lineTo(x2 + side * w2 * b, y2);
  ctx.lineTo(x2 + side * w2 * a, y2);
  ctx.closePath();
  ctx.fill();
}

function themeRoad(theme) {
  return theme.road ?? theme;
}

/** Horizon row in canvas pixels. Matches the projection in renderRoad. */
export function horizonY(viewport) {
  return viewport.height / 2;
}

/**
 * Sky above the horizon and a base grass fill below it.
 * Call this first when a backdrop needs a slot between sky and road.
 */
export function renderSky(ctx, viewport, theme) {
  const colors = themeRoad(theme);
  const { width, height } = viewport;
  const hy = horizonY(viewport);
  ctx.fillStyle = colors.sky;
  ctx.fillRect(0, 0, width, hy);
  ctx.fillStyle = colors.grass.dark;
  ctx.fillRect(0, hy, width, height - hy);
}

/** Faint haze band across the horizon, fading into sky above and ground below. */
export function renderHaze(ctx, viewport, theme, config) {
  const cfg = settings(config);
  const colors = themeRoad(theme);
  const { width } = viewport;
  const hy = horizonY(viewport);
  const top = hy - cfg.hazeAbove;
  const bottom = hy + cfg.hazeBelow;
  const grad = ctx.createLinearGradient(0, top, 0, bottom);
  const mid = cfg.hazeAbove / (cfg.hazeAbove + cfg.hazeBelow);
  grad.addColorStop(0, withAlpha(colors.haze, 0));
  grad.addColorStop(mid, withAlpha(colors.haze, cfg.hazeAlpha));
  grad.addColorStop(1, withAlpha(colors.haze, 0));
  ctx.fillStyle = grad;
  ctx.fillRect(0, top, width, bottom - top);
}

/**
 * Project and draw the road. Returns Projected[] far to near.
 * Projected values (screenX, screenY, screenW, scale) describe the segment's near edge
 * (its start z), clamped to the near plane for the segment under the camera.
 * The list holds every segment within drawDistance that is in front of the camera,
 * including ones hidden behind a crest: for those screenY >= clipY, and sprites.js
 * should clip each sprite at clipY (the clip line from nearer road) so tall props
 * still peek over a hill.
 *
 * By default this paints sky, ground, road and haze. Pass `{ skipSky: true }` to
 * skip sky, ground and haze so the caller can draw a backdrop between sky and road:
 * renderSky, backdrop, renderRoad(..., { skipSky: true }), renderHaze.
 */
export function renderRoad(ctx, segments, camera, viewport, theme, config) {
  const cfg = settings(config);
  const colors = themeRoad(theme);
  const { width, height } = viewport;
  const halfW = width / 2;
  const halfH = height / 2;
  const count = segments.length;
  const segLen = segmentLengthOf(segments);
  const lap = segLen * count;
  const cameraDepth = 1 / Math.tan(((cfg.fieldOfView / 2) * Math.PI) / 180);
  const projScale = cameraDepth * halfW; // uniform projection so pixels stay square
  const roadW = cfg.roadHalfWidth;

  const camZ = wrap(camera.z ?? 0, lap);
  const base = findSegment(segments, camZ);
  const basePct = (camZ - base.z) / segLen;
  const groundY = base.y1 + (base.y2 - base.y1) * basePct;
  const ey = cfg.elevationScale;
  const camY = groundY * ey + (camera.height ?? cfg.cameraHeight);
  const camX = (camera.x ?? 0) * roadW;

  if (!cfg.skipSky) renderSky(ctx, viewport, theme);

  const near = [];
  let maxY = height; // clip line: nothing nearer has drawn above this row yet
  let x = 0;
  let dx = -(base.curve * cfg.curveScale * basePct);
  const draw = Math.min(cfg.drawDistance, count);

  for (let n = 0; n < draw; n++) {
    const seg = segments[(base.index + n) % count];
    const loop = base.index + n >= count ? lap : 0;
    let z1 = seg.z + loop - camZ;
    const z2 = z1 + segLen;
    const xa = x;
    const xb = x + dx;
    x = xb;
    dx += seg.curve * cfg.curveScale;

    if (z2 <= cfg.nearPlane) continue;

    let y1w = seg.y1 * ey;
    let x1w = xa;
    if (z1 < cfg.nearPlane) {
      const t = (cfg.nearPlane - z1) / segLen;
      y1w = (seg.y1 + (seg.y2 - seg.y1) * t) * ey;
      x1w = xa + (xb - xa) * t;
      z1 = cfg.nearPlane;
    }

    const s1 = projScale / z1;
    const s2 = projScale / z2;
    let sx1 = halfW + s1 * (x1w - camX);
    let sy1 = Math.round(halfH - s1 * (y1w - camY));
    let sw1 = s1 * roadW;
    const sx2 = halfW + s2 * (xb - camX);
    const sy2 = Math.round(halfH - s2 * (seg.y2 * ey - camY));
    const sw2 = s2 * roadW;

    near.push({
      segment: seg,
      screenX: sx1,
      screenY: sy1,
      screenW: sw1,
      scale: s1 / halfW, // cameraDepth / distance, as in Jake Gordon's racer
      clipY: maxY,
    });

    if (sy2 >= maxY) continue; // hidden behind nearer road (a crest)

    // If the near edge sits below the clip line (road reappearing past a crest),
    // cut the quad at the clip line so it does not paint over nearer road.
    if (sy1 > maxY) {
      const t = (sy1 - maxY) / (sy1 - sy2);
      sx1 += (sx2 - sx1) * t;
      sw1 += (sw2 - sw1) * t;
      sy1 = maxY;
    }

    const c = seg.color;
    ctx.fillStyle = colors.grass[c];
    ctx.fillRect(0, sy2, width, sy1 - sy2);

    for (const side of [-1, 1]) {
      const kind = seg.runoff?.[side < 0 ? 'left' : 'right'];
      if (kind === 'gravel' || kind === 'asphalt') {
        const band = colors[kind === 'gravel' ? 'gravel' : 'runoff'];
        fillStrip(ctx, band[c], side, 1, cfg.runoffDrawWidth, sx1, sy1, sw1, sx2, sy2, sw2);
      }
    }

    const k = 1 + cfg.kerbWidthRatio;
    fillQuad(ctx, colors.kerb[c], sx1, sy1, sw1 * k, sx2, sy2, sw2 * k);
    fillQuad(ctx, colors.asphalt[c], sx1, sy1, sw1, sx2, sy2, sw2);

    const outer = 1 - cfg.edgeLineInsetRatio;
    const inner = outer - cfg.edgeLineRatio;
    fillStrip(ctx, colors.edgeLine, -1, inner, outer, sx1, sy1, sw1, sx2, sy2, sw2);
    fillStrip(ctx, colors.edgeLine, 1, inner, outer, sx1, sy1, sw1, sx2, sy2, sw2);

    maxY = sy2;
  }

  if (!cfg.skipSky) renderHaze(ctx, viewport, theme, cfg);

  return near.reverse();
}

const alphaCache = new Map();
function withAlpha(hex, a) {
  const key = hex + a;
  let v = alphaCache.get(key);
  if (!v) {
    const n = parseInt(hex.slice(1), 16);
    v = `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
    alphaCache.set(key, v);
  }
  return v;
}
