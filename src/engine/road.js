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
  applyGrip(segments, track, sections, cfg, segLen);
  applyPit(segments, track, cfg, segLen);
  return segments;
}

/** Smoothstep 0..1, used for the pit lane blend. */
function smooth(t) {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

/**
 * Resolve track.pit onto segment.pit = { side, inner, outer, outerEnd, wallX? } (T-314, T-601), in road half-widths.
 * inner is fixed; outer (at the segment start) and outerEnd (at its end) blend from inner to
 * inner + width over blend_m at the entry and the exit (blend_m may be [entry, exit], T-601). The range wraps the lap. A segment is in range
 * when its midpoint is. The run-off on that side becomes asphalt over the whole range, blends included,
 * so the entry and exit roads drive as asphalt (T-315, T-601).
 * wallX (from pit.wall_offset) is set only over the full-width part: the pit wall line no car may cross.
 * limitAt, when set, is the distance in meters from the segment start to a speed-limit line.
 */
function applyPit(segments, track, cfg, segLen) {
  const pit = track.pit;
  if (!pit || (pit.side !== 'left' && pit.side !== 'right')) return;
  const lap = track.length_m;
  const len = wrap(pit.exit_m - pit.entry_m, lap);
  if (!(len > 0)) return;
  const inner = pit.offset;
  const width = pit.width_m / cfg.roadHalfWidth;
  // blend_m: one length for both ends, or [entry, exit] (T-601).
  const [b0, b1] = Array.isArray(pit.blend_m) ? pit.blend_m : [pit.blend_m ?? 0, pit.blend_m ?? 0];
  const blendIn = Math.min(b0, len / 2);
  const blendOut = Math.min(b1, len / 2);
  const along = (z) => wrap(z - pit.entry_m, lap); // meters past the entry
  const ramp = (d, b) => (b > 0 ? smooth(d / b) : 1);
  const share = (u) => (u < 0 || u > len ? 0 : Math.min(ramp(u, blendIn), ramp(len - u, blendOut)));
  const limits = (pit.limiter_m ?? []).map((m) => wrap(m, lap));

  for (const seg of segments) {
    const u = along(seg.z + segLen / 2);
    if (u >= len) continue;
    const u0 = u - segLen / 2;
    const u1 = u + segLen / 2;
    const f0 = share(u0);
    const f1 = share(u1);
    seg.pit = { side: pit.side, inner, outer: inner + width * f0, outerEnd: inner + width * f1 };
    seg.runoff[pit.side] = 'asphalt';
    if (f0 >= 1 && f1 >= 1 && pit.wall_offset != null) seg.pit.wallX = pit.wall_offset;
    for (const m of limits) {
      const k = wrap(m - seg.z, lap);
      if (k < segLen) seg.pit.limitAt = k;
    }
  }
}

/**
 * Resolve each corner's apex_kmh onto segment.gripSpeed (T-319), in m/s: the reference corner speed the shared
 * corner limit in game/car.js builds on. Sections without apex_kmh (straights, flat-out kinks) leave Infinity.
 * Inside a corner the limit blends in over the first gripBlendM[0] meters and out over the last gripBlendM[1], in
 * curvature terms: gripSpeed = apex / sqrt(w), with w a smoothstep from 0 at the corner's ends to 1 inside, so the
 * limit falls from Infinity to the apex speed with no step. A segment takes the value at its midpoint.
 */
function applyGrip(segments, track, sections, cfg, segLen) {
  for (const seg of segments) seg.gripSpeed = Infinity;
  const [bIn, bOut] = Array.isArray(cfg.gripBlendM) ? cfg.gripBlendM : [cfg.gripBlendM ?? 0, cfg.gripBlendM ?? 0];
  const lap = track.length_m;
  for (const sec of sections) {
    if (!(sec.apex_kmh > 0)) continue;
    const apex = sec.apex_kmh / 3.6;
    const len = sec.length_m;
    for (const seg of segments) {
      const u = wrap(seg.z + segLen / 2 - sec.start_m, lap);
      if (u >= len) continue;
      const w = Math.min(bIn > 0 ? smooth(u / bIn) : 1, bOut > 0 ? smooth((len - u) / bOut) : 1);
      seg.gripSpeed = w > 0 ? apex / Math.sqrt(w) : Infinity;
    }
  }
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

// Fill between fractions (a1, b1) at the near edge and (a2, b2) at the far edge, on one side.
function fillTaper(ctx, color, side, a1, b1, a2, b2, x1, y1, w1, x2, y2, w2) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1 + side * w1 * a1, y1);
  ctx.lineTo(x1 + side * w1 * b1, y1);
  ctx.lineTo(x2 + side * w2 * b2, y2);
  ctx.lineTo(x2 + side * w2 * a2, y2);
  ctx.closePath();
  ctx.fill();
}

// Pit lane band (T-314): asphalt from inner to outer, a white line along each edge.
// tNear is the share of the segment cut off at the near edge, so the blend stays exact when clipped.
function drawPit(ctx, pit, colors, cfg, c, tNear, x1, y1, w1, x2, y2, w2) {
  const side = pit.side === 'left' ? -1 : 1;
  const a = pit.inner;
  const b1 = pit.outer + (pit.outerEnd - pit.outer) * tNear;
  const b2 = pit.outerEnd;
  if (b1 <= a && b2 <= a) return;
  fillTaper(ctx, colors.pitLane[c], side, a, b1, a, b2, x1, y1, w1, x2, y2, w2);
  const lw = cfg.pitLineRatio;
  const lineColor = colors.pitLine;
  fillTaper(ctx, lineColor, side, a, Math.min(a + lw, b1), a, Math.min(a + lw, b2), x1, y1, w1, x2, y2, w2);
  fillTaper(ctx, lineColor, side, Math.max(a, b1 - lw), b1, Math.max(a, b2 - lw), b2, x1, y1, w1, x2, y2, w2);
}

// Speed-limit line across the pit lane, pitLimiterM long, starting seg.pit.limitAt meters into the segment.
function drawLimiter(ctx, seg, colors, cfg, segLen, zSeg, xa, xb, camX, camY, halfW, halfH, projScale, roadW, maxY) {
  const pit = seg.pit;
  const ends = [pit.limitAt, pit.limitAt + cfg.pitLimiterM];
  const pts = [];
  for (const m of ends) {
    const z = zSeg + m;
    if (z <= cfg.nearPlane) return;
    const f = Math.min(1, m / segLen);
    const s = projScale / z;
    const y = halfH - s * ((seg.y1 + (seg.y2 - seg.y1) * f) * cfg.elevationScale - camY);
    if (y > maxY) return; // behind a crest
    pts.push({ x: halfW + s * (xa + (xb - xa) * f - camX), y, w: s * roadW, f });
  }
  const side = pit.side === 'left' ? -1 : 1;
  const [p, q] = pts;
  const o1 = pit.outer + (pit.outerEnd - pit.outer) * p.f;
  const o2 = pit.outer + (pit.outerEnd - pit.outer) * q.f;
  fillTaper(ctx, colors.pitLine, side, pit.inner, o1, pit.inner, o2, p.x, p.y, p.w, q.x, q.y, q.w);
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

    const zSeg = z1; // unclipped start depth, for the pit limiter lines
    let tNear = 0; // fraction of the segment cut away at the near edge (near plane, crest)
    let y1w = seg.y1 * ey;
    let x1w = xa;
    if (z1 < cfg.nearPlane) {
      const t = (cfg.nearPlane - z1) / segLen;
      tNear = t;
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
      tNear += (1 - tNear) * t;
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
        const pit = seg.pit && (seg.pit.side === 'left') === (side < 0) ? seg.pit : null;
        if (pit) {
          // T-601: the band reaches the pit-side wall limit, so the drawn asphalt matches where a car may drive.
          const m = CONFIG.car.pitWallMargin;
          const o1 = Math.max(cfg.runoffDrawWidth, pit.outer + (pit.outerEnd - pit.outer) * tNear + m);
          const o2 = Math.max(cfg.runoffDrawWidth, pit.outerEnd + m);
          fillTaper(ctx, band[c], side, 1, o1, 1, o2, sx1, sy1, sw1, sx2, sy2, sw2);
        } else {
          fillStrip(ctx, band[c], side, 1, cfg.runoffDrawWidth, sx1, sy1, sw1, sx2, sy2, sw2);
        }
      }
    }

    if (seg.pit) {
      drawPit(ctx, seg.pit, colors, cfg, c, tNear, sx1, sy1, sw1, sx2, sy2, sw2);
      if (seg.pit.limitAt != null) {
        drawLimiter(ctx, seg, colors, cfg, segLen, zSeg, xa, xb, camX, camY, halfW, halfH, projScale, roadW, maxY);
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
