// Road segments and pseudo-3D renderer (T-103).
//
// Method: Lou's Pseudo 3D page and Jake Gordon's Javascript Racer (v2 curves, v3 hills).
// Curves use the dx/ddx accumulation: each segment adds its curve to dx, and dx to x.
// Hills come from per-segment world elevation, projected with a clip line so a crest
// hides the road behind it. Segments are drawn near to far.

// Until T-106 creates src/config.js, road defaults live here. The first six keys match
// the `road` block in docs/ARCHITECTURE.md. The rest are renderer tunables that T-106
// may move into CONFIG.road under the same names.
export const DEFAULTS = {
  segmentLength: 5, // meters per segment
  drawDistance: 300, // segments drawn ahead of the camera
  roadHalfWidth: 7, // meters from centre line to asphalt edge
  cameraHeight: 2.2, // meters above the road surface, used when camera.height is missing
  fieldOfView: 100, // horizontal field of view, degrees
  rumbleLength: 3, // segments per light or dark band (kerbs, grass, asphalt)

  // Lateral meters per segment squared for each unit of curve. Valle curves run -6..6.
  // A circle of radius R gives roughly 25 / R here (5 m segments), so the hairpin
  // (R 44.6 m, curve -6) is about 0.093 per unit. 0.11 exaggerates slightly so a
  // hairpin wraps hard off screen while a curve 1 kink still reads as a gentle bend.
  curveScale: 0.11,
  kerbWidthRatio: 0.12, // kerb width outside the asphalt, as a fraction of road half-width
  edgeLineRatio: 0.025, // white edge line width, as a fraction of road half-width
  edgeLineInsetRatio: 0.03, // gap between kerb and edge line, fraction of road half-width
  // Vertical exaggeration of track elevation when drawing. Valle spans -8..18 m over
  // 4.2 km, which reads almost flat from a 2.2 m camera; 2 makes the Turn 4 crest and
  // the drop to the back straight visible. Segment y1 / y2 stay in true meters.
  elevationScale: 2,
  nearPlane: 0.3, // meters; geometry closer than this to the camera is clipped
  hazeAbove: 40, // px of haze band above the horizon, fading to sky
  hazeBelow: 24, // px of haze band below the horizon, fading over the ground
  hazeAlpha: 0.6, // haze opacity at the horizon line
};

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
export function buildSegments(track, config) {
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
    };
  }
  return segments;
}

function segmentLengthOf(segments) {
  return segments.length > 1 ? segments[1].z - segments[0].z : Infinity;
}

function wrap(z, lap) {
  const m = z % lap;
  return m < 0 ? m + lap : m;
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

/**
 * Project and draw the road. Returns Projected[] far to near.
 * Projected values (screenX, screenY, screenW, scale) describe the segment's near edge
 * (its start z), clamped to the near plane for the segment under the camera.
 * The list holds every segment within drawDistance that is in front of the camera,
 * including ones hidden behind a crest: for those screenY >= clipY, and sprites.js
 * should clip each sprite at clipY (the clip line from nearer road) so tall props
 * still peek over a hill.
 */
export function renderRoad(ctx, segments, camera, viewport, theme, config) {
  const cfg = settings(config);
  const colors = theme.road ?? theme;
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
  const horizonY = halfH;

  // Sky and base ground. The ground fill covers anything past the draw distance.
  ctx.fillStyle = colors.sky;
  ctx.fillRect(0, 0, width, horizonY);
  ctx.fillStyle = colors.grass.dark;
  ctx.fillRect(0, horizonY, width, height - horizonY);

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

    const k = 1 + cfg.kerbWidthRatio;
    fillQuad(ctx, colors.kerb[c], sx1, sy1, sw1 * k, sx2, sy2, sw2 * k);
    fillQuad(ctx, colors.asphalt[c], sx1, sy1, sw1, sx2, sy2, sw2);

    const outer = 1 - cfg.edgeLineInsetRatio;
    const inner = outer - cfg.edgeLineRatio;
    fillStrip(ctx, colors.edgeLine, -1, inner, outer, sx1, sy1, sw1, sx2, sy2, sw2);
    fillStrip(ctx, colors.edgeLine, 1, inner, outer, sx1, sy1, sw1, sx2, sy2, sw2);

    maxY = sy2;
  }

  // Faint haze band across the horizon, fading into sky above and ground below.
  const top = horizonY - cfg.hazeAbove;
  const bottom = horizonY + cfg.hazeBelow;
  const grad = ctx.createLinearGradient(0, top, 0, bottom);
  const mid = cfg.hazeAbove / (cfg.hazeAbove + cfg.hazeBelow);
  grad.addColorStop(0, withAlpha(colors.haze, 0));
  grad.addColorStop(mid, withAlpha(colors.haze, cfg.hazeAlpha));
  grad.addColorStop(1, withAlpha(colors.haze, 0));
  ctx.fillStyle = grad;
  ctx.fillRect(0, top, width, bottom - top);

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
