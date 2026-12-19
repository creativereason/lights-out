// Side-on trackside solids: grandstands and hoardings (T-313).
// Contract: docs/ARCHITECTURE.md, "engine/sideOn.js".
//
// A side-on prop runs parallel to the road. Every depth sample is projected once with projectAhead;
// at a fixed depth the projection is linear in lateral offset and height, so the front edge, back edge,
// rake, roof and posts all come from the same samples. Faces are filled as whole polygons through the
// samples (smooth silhouettes, no stair steps). Textures are mapped in strips between samples, each an
// affine ctx transform, inside a clip to the face polygon.

import { CONFIG } from '../config.js';
import { projectAhead, findSegment } from './road.js';
import { getSprite } from './sprites.js';
import TEAMS from '../data/teams.json';

// Garage door frames cycle through the team colours (T-314).
const TEAM_COLORS = TEAMS.teams.map((t) => t.color);

// ---- Pure geometry (tested) ----

/**
 * Depths for a prop spanning [start, end] meters ahead, clamped to [nearM, farM].
 * Returns count + 1 depths from near to far, spaced evenly in 1/depth so they are roughly evenly
 * spaced on screen. Returns [] when no part lies between nearM and farM.
 */
export function sampleDepths(start, end, nearM, farM, count) {
  const a = Math.max(start, nearM);
  const b = Math.min(end, farM);
  if (!(b > a)) return [];
  const n = Math.max(1, Math.floor(count));
  const ia = 1 / a;
  const ib = 1 / b;
  const out = new Array(n + 1);
  for (let k = 0; k <= n; k++) out[k] = 1 / (ia + ((ib - ia) * k) / n);
  out[0] = a;
  out[n] = b;
  return out;
}

/** Number of depth intervals for a prop spanning `px` screen pixels. */
export function stripCount(px, cfg = CONFIG.props.sideOn) {
  if (!Number.isFinite(px)) return cfg.maxStrips;
  return Math.min(cfg.maxStrips, Math.max(cfg.minStrips, Math.ceil(px / cfg.stripPx)));
}

/**
 * Lateral layout of a side-on prop in road half-widths, plus heights in meters.
 * front is the road-facing plane, back the far plane. roofFront overhangs past the front.
 */
export function sideOnLayout(s, def, roadHalfWidth = CONFIG.road.roadHalfWidth) {
  const side = s.side < 0 ? -1 : 1;
  const half = s.depthM / 2 / roadHalfWidth;
  const k = s.scale ?? 1;
  const out = {
    side,
    depthM: s.depthM,
    front: s.offset - side * half,
    back: s.offset + side * half,
    heightM: s.heightM * k,
    lengthM: s.lengthM * k,
  };
  const st = def?.stand;
  if (st) {
    out.fasciaM = st.fasciaM * k;
    out.roofFront = out.front - (side * st.roofOverhangM) / roadHalfWidth;
    out.roofBottomM = out.heightM + st.roofGapM * k;
    out.roofTopM = out.roofBottomM + st.roofThickM * k;
  }
  const box = def?.box ?? (st ? null : { bottom: 0, top: 1 });
  if (box) {
    out.boardBottomM = out.heightM * box.bottom;
    out.boardTopM = out.heightM * box.top;
  }
  // The lateral offset nearest the road: if it is off screen at some depth, the whole prop is.
  const inner = out.roofFront ?? out.front;
  out.inner = side > 0 ? Math.min(inner, out.front) : Math.max(inner, out.front);
  return out;
}

/**
 * Texture coordinate u (0..1 across the sprite) at depth d for a prop starting at `start`.
 * Mapped so the art reads left to right when seen from the road: on the right u grows toward the camera.
 */
export function uAt(d, start, lengthM, side) {
  const t = (d - start) / lengthM;
  return side > 0 ? 1 - t : t;
}

/** Depth ranges [d0, d1] of roof posts, evenly spaced from end to end, clamped to [a, b]. */
export function postRanges(start, lengthM, everyM, widthM, a, b) {
  const gaps = Math.max(1, Math.round(lengthM / everyM));
  const out = [];
  for (let i = 0; i <= gaps; i++) {
    const c = start + widthM / 2 + ((lengthM - widthM) * i) / gaps;
    const d0 = Math.max(c - widthM / 2, a);
    const d1 = Math.min(c + widthM / 2, b);
    if (d1 > d0) out.push([d0, d1]);
  }
  return out;
}

// ---- Per-frame sample buffers (reused, no allocation per frame) ----

const MAX = CONFIG.props.sideOn.maxStrips + 1;
const D = new Float64Array(MAX); // depth
const BX = new Float64Array(MAX); // screen x of lateral offset 0 relative to the camera
const SW = new Float64Array(MAX); // px per road half-width
const GY = new Float64Array(MAX); // ground screen y
const PM = new Float64Array(MAX); // px per meter
const CY = new Float64Array(MAX); // crest clip line
let N = 0; // last sample index

const FULL = [0, 0, 1, 1];
const layouts = new WeakMap(); // prop -> layout, built once

function layoutOf(s) {
  let l = layouts.get(s);
  if (!l) {
    l = sideOnLayout(s, CONFIG.props.sprites[s.name]);
    layouts.set(s, l);
  }
  return l;
}

const px = (i, off) => BX[i] + off * SW[i];
const py = (i, h) => GY[i] - h * PM[i];

function lane(view, d) {
  return projectAhead(view.segments, view.camera, view.viewport, d);
}

function storeSample(view, i, d, p) {
  D[i] = d;
  BX[i] = p.screenX - view.camera.x * p.screenW;
  SW[i] = p.screenW;
  GY[i] = p.screenY;
  PM[i] = p.scale * (view.viewport.width / 2);
}

// Nearest depth in [a, b] where the inner edge is on screen. The inner edge only moves outward
// as depth shrinks, so bisection works.
function trimNear(view, l, a, b, steps) {
  const W = view.viewport.width;
  const onScreen = (d) => {
    const p = lane(view, d);
    if (!p) return true;
    const x = p.screenX + (l.inner - view.camera.x) * p.screenW;
    return l.side > 0 ? x < W : x > 0;
  };
  if (onScreen(a)) return a;
  let lo = a;
  let hi = b;
  for (let k = 0; k < steps; k++) {
    const m = (lo + hi) / 2;
    if (onScreen(m)) hi = m;
    else lo = m;
  }
  return lo; // last depth known to be off screen, so the polygon still reaches the edge
}

// Fill samples for depths [start, end]. Returns false when nothing is drawable.
function sample(view, l, start, end) {
  const cfg = CONFIG.props.sideOn;
  const farM = CONFIG.road.drawDistance * CONFIG.road.segmentLength;
  let a = Math.max(start, cfg.nearM);
  const b = Math.min(end, farM);
  if (!(b > a)) return false;
  a = trimNear(view, l, a, b, cfg.trimSteps);
  const pa = lane(view, a);
  const pb = lane(view, b);
  if (!pa || !pb) return false;
  const top = l.roofTopM ?? l.heightM;
  const xa = pa.screenX + (l.back - view.camera.x) * pa.screenW;
  const xb = pb.screenX + (l.back - view.camera.x) * pb.screenW;
  const ya = pa.screenY - top * pa.scale * (view.viewport.width / 2);
  const yb = pb.screenY - top * pb.scale * (view.viewport.width / 2);
  const span = Math.max(Math.abs(xa - xb), Math.abs(ya - yb));
  const depths = sampleDepths(a, b, 0, farM, stripCount(span, cfg));
  let n = 0;
  for (let i = 0; i < depths.length; i++) {
    const p = i === 0 ? pa : i === depths.length - 1 ? pb : lane(view, depths[i]);
    if (!p) break;
    storeSample(view, n, depths[i], p);
    const seg = findSegment(view.segments, view.camera.z + depths[i]);
    CY[n] = view.byIndex?.get(seg.index)?.clipY ?? view.viewport.height;
    n++;
  }
  N = n - 1;
  return N >= 1;
}

// Horizontal cull on the samples' inner and back edges.
function offScreen(l, W) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i <= N; i++) {
    const x0 = px(i, l.inner);
    const x1 = px(i, l.back);
    lo = Math.min(lo, x0, x1);
    hi = Math.max(hi, x0, x1);
  }
  return hi < 0 || lo > W;
}

// Clip to the crest clip line when a crest hides part of the prop. Returns true if a clip was pushed.
function crestClip(ctx, l) {
  let needed = false;
  for (let i = 0; i <= N; i++) if (CY[i] < GY[i] - 2) needed = true;
  if (!needed) return false;
  const far = 1e5 * l.side;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(px(0, l.inner) + far, -10);
  ctx.lineTo(px(0, l.inner) + far, CY[0]);
  for (let i = 0; i < N; i++) {
    ctx.lineTo(px(i, l.inner), CY[i]);
    ctx.lineTo(px(i + 1, l.inner), CY[i]);
  }
  ctx.lineTo(px(N, l.inner) - far, CY[N]);
  ctx.lineTo(px(N, l.inner) - far, -10);
  ctx.closePath();
  ctx.clip();
  return true;
}

// Path along samples at (offA, hA) near to far, then back along (offB, hB).
function bandPath(ctx, offA, hA, offB, hB) {
  ctx.beginPath();
  ctx.moveTo(px(0, offA), py(0, hA));
  for (let i = 1; i <= N; i++) ctx.lineTo(px(i, offA), py(i, hA));
  for (let i = N; i >= 0; i--) ctx.lineTo(px(i, offB), py(i, hB));
  ctx.closePath();
}

function fillBand(ctx, color, offA, hA, offB, hB) {
  ctx.fillStyle = color;
  bandPath(ctx, offA, hA, offB, hB);
  ctx.fill();
}

// Quad at sample i between two (offset, height) points and two more: an end cap.
function fillCap(ctx, color, i, pts) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(px(i, pts[0]), py(i, pts[1]));
  for (let k = 2; k < pts.length; k += 2) ctx.lineTo(px(i, pts[k]), py(i, pts[k + 1]));
  ctx.closePath();
  ctx.fill();
}

// Perpendicular corner error, in px, of an interval drawn as one parallelogram.
function stripError(i, offTop, hTop, offBot, hBot) {
  const v0x = px(i, offBot) - px(i, offTop);
  const v0y = py(i, hBot) - py(i, hTop);
  const v1x = px(i + 1, offBot) - px(i + 1, offTop);
  const v1y = py(i + 1, hBot) - py(i + 1, hTop);
  return Math.hypot(v1x - v0x, v1y - v0y) / 2;
}

const patterns = new WeakMap(); // canvas -> CanvasPattern
const patternMatrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; // reused DOMMatrix2DInit

function patternOf(ctx, img) {
  let p = patterns.get(img);
  if (!p) {
    p = ctx.createPattern(img, 'repeat');
    patterns.set(img, p);
  }
  return p;
}

/**
 * Paint a source rect `uv` of `img` onto the face between (offTop, hTop) and (offBot, hBot).
 * Each sample interval is split into sub-strips while the face's height changes by more than tolPx
 * across one (a measure of how strongly perspective bends the texture there). Screen positions are
 * linear in 1/depth between samples (exact on a straight, level road), and u comes from each sub-strip's
 * true depth, so the texture keeps its perspective. Each sub-strip is two triangles filled with the
 * image as a pattern under the triangle's exact affine map, grown by seamPx so edges leave no hairline.
 */
function textureStrips(ctx, img, uv, l, start, offTop, hTop, offBot, hBot, W, tolPx) {
  const cfg = CONFIG.props.sideOn;
  const iw = img.width;
  const ih = img.height;
  const su0 = uv[0] * iw;
  const suw = (uv[2] - uv[0]) * iw;
  const sv0 = uv[1] * ih;
  const svh = (uv[3] - uv[1]) * ih;
  const pattern = patternOf(ctx, img);
  if (!pattern) return;
  const mtx = patternMatrix;
  ctx.fillStyle = pattern;
  for (let i = 0; i < N; i++) {
    const tx0 = px(i, offTop);
    const tx1 = px(i + 1, offTop);
    const bx0 = px(i, offBot);
    const bx1 = px(i + 1, offBot);
    if (Math.max(tx0, tx1, bx0, bx1) < 0 || Math.min(tx0, tx1, bx0, bx1) > W) continue;
    const ty0 = py(i, hTop);
    const ty1 = py(i + 1, hTop);
    const by0 = py(i, hBot);
    const by1 = py(i + 1, hBot);
    const k = Math.min(cfg.maxSplit, Math.max(1, Math.ceil(stripError(i, offTop, hTop, offBot, hBot) / tolPx)));
    const inv0 = 1 / D[i];
    const inv1 = 1 / D[i + 1];
    const pad = cfg.seamPx;
    for (let j = 0; j < k; j++) {
      const ta = j / k;
      const tb = (j + 1) / k;
      const ua = uAt(1 / (inv0 + (inv1 - inv0) * ta), start, l.lengthM, l.side);
      const ub = uAt(1 / (inv0 + (inv1 - inv0) * tb), start, l.lengthM, l.side);
      if (Math.abs(ub - ua) < 1e-6) continue;
      // Corners: top and bottom at ta and tb. Source x at ua and ub, source y sv0 (top) and sv1 (bottom).
      const Ax = tx0 + (tx1 - tx0) * ta;
      const Ay = ty0 + (ty1 - ty0) * ta;
      const Bx = tx0 + (tx1 - tx0) * tb;
      const By = ty0 + (ty1 - ty0) * tb;
      const Cx = bx0 + (bx1 - bx0) * tb;
      const Cy = by0 + (by1 - by0) * tb;
      const Dx = bx0 + (bx1 - bx0) * ta;
      const Dy = by0 + (by1 - by0) * ta;
      const sa = su0 + ua * suw;
      const sb = su0 + ub * suw;
      // Two triangles, each an exact affine map of its source corners, so neighbours meet seamlessly.
      // Triangle A-B-D: source (sa, sv0), (sb, sv0), (sa, sv1).
      mtx.a = (Bx - Ax) / (sb - sa);
      mtx.b = (By - Ay) / (sb - sa);
      mtx.c = (Dx - Ax) / svh;
      mtx.d = (Dy - Ay) / svh;
      mtx.e = Ax - mtx.a * sa - mtx.c * sv0;
      mtx.f = Ay - mtx.b * sa - mtx.d * sv0;
      pattern.setTransform(mtx);
      tri(ctx, Ax, Ay, Bx, By, Dx, Dy, pad);
      // Triangle B-C-D: source (sb, sv0), (sb, sv1), (sa, sv1).
      mtx.a = (Cx - Dx) / (sb - sa);
      mtx.b = (Cy - Dy) / (sb - sa);
      mtx.c = (Cx - Bx) / svh;
      mtx.d = (Cy - By) / svh;
      mtx.e = Bx - mtx.a * sb - mtx.c * sv0;
      mtx.f = By - mtx.b * sb - mtx.d * sv0;
      pattern.setTransform(mtx);
      tri(ctx, Bx, By, Cx, Cy, Dx, Dy, pad);
    }
  }
}

// Fill a triangle grown by `grow` px away from its centroid, so shared edges leave no hairline.
function tri(ctx, x0, y0, x1, y1, x2, y2, grow) {
  const cx = (x0 + x1 + x2) / 3;
  const cy = (y0 + y1 + y2) / 3;
  const g0 = grow / (Math.hypot(x0 - cx, y0 - cy) || 1);
  const g1 = grow / (Math.hypot(x1 - cx, y1 - cy) || 1);
  const g2 = grow / (Math.hypot(x2 - cx, y2 - cy) || 1);
  ctx.beginPath();
  ctx.moveTo(x0 + (x0 - cx) * g0, y0 + (y0 - cy) * g0);
  ctx.lineTo(x1 + (x1 - cx) * g1, y1 + (y1 - cy) * g1);
  ctx.lineTo(x2 + (x2 - cx) * g2, y2 + (y2 - cy) * g2);
  ctx.closePath();
  ctx.fill();
}

function rasterFor(name, facePx, vFrac) {
  const cfg = CONFIG.props.sideOn;
  return getSprite(name, { height: Math.min(Math.max(facePx / vFrac, 16), cfg.maxRasterPx) });
}

// Seeded generator (mulberry32), so the crowd is the same every run.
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
 * Crowd texture for a rake of lengthM x slantM: rows of seated fans, top row at the back.
 * Painted once per stand size in the style of grandstand.svg's crowd pattern, then halved into
 * smaller levels so far stands do not shimmer. Returns canvases from largest to smallest.
 */
function paintCrowd(lengthM, slantM, c, theme) {
  const w = Math.max(8, Math.round(lengthM * c.pxPerM));
  const h = Math.max(8, Math.round(slantM * c.pxPerM));
  const top = document.createElement('canvas');
  top.width = w;
  top.height = h;
  const g = top.getContext('2d');
  const rng = makeRng(c.seed);
  g.fillStyle = theme.standBase;
  g.fillRect(0, 0, w, h);
  const rows = Math.max(1, Math.round(slantM / c.rowM));
  const cols = Math.max(1, Math.round(lengthM / c.seatM));
  const rh = h / rows;
  const cw = w / cols;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    g.fillStyle = theme.crowdStep;
    g.fillRect(0, y + rh * 0.82, w, rh * 0.18);
    for (let k = 0; k < cols; k++) {
      if (rng() < c.emptyShare) continue;
      const x = k * cw + (rng() - 0.5) * cw * 0.15;
      g.fillStyle = theme.crowdShirts[Math.floor(rng() * theme.crowdShirts.length)];
      g.fillRect(x + cw * 0.14, y + rh * 0.4, cw * 0.72, rh * 0.44);
      g.fillStyle = theme.crowdHeads[Math.floor(rng() * theme.crowdHeads.length)];
      g.beginPath();
      g.arc(x + cw * 0.5, y + rh * 0.28, Math.min(cw, rh) * 0.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  const levels = [top];
  // Average colour, for stands too small on screen to texture.
  const dot = document.createElement('canvas');
  dot.width = 1;
  dot.height = 1;
  const dg = dot.getContext('2d');
  dg.imageSmoothingQuality = 'high';
  dg.drawImage(top, 0, 0, 1, 1);
  const [r, gg, b] = dg.getImageData(0, 0, 1, 1).data;
  levels.average = `rgb(${r}, ${gg}, ${b})`;
  let prev = top;
  while (prev.width > 32 && prev.height > 8) {
    const next = document.createElement('canvas');
    next.width = Math.max(1, Math.round(prev.width / 2));
    next.height = Math.max(1, Math.round(prev.height / 2));
    const ng = next.getContext('2d');
    ng.imageSmoothingQuality = 'high';
    ng.drawImage(prev, 0, 0, next.width, next.height);
    levels.push(next);
    prev = next;
  }
  return levels;
}

const crowds = new Map(); // `${lengthM}x${slantM}` -> canvases, largest first

// Smallest crowd level at least as tall as the rake on screen, or the crowd's average colour (a string)
// when the rake is under minTexturePx.
function crowdFor(l, c, theme, facePx) {
  if (typeof document === 'undefined') return null;
  const slantM = Math.hypot(l.depthM, l.heightM - l.fasciaM);
  const key = `${l.lengthM}x${slantM.toFixed(2)}`;
  let levels = crowds.get(key);
  if (!levels) {
    levels = paintCrowd(l.lengthM, slantM, c, theme);
    crowds.set(key, levels);
  }
  if (facePx < CONFIG.props.sideOn.minTexturePx) return levels.average;
  let pick = levels[0];
  for (const lv of levels) if (lv.height >= facePx) pick = lv;
  return pick;
}

function drawStand(ctx, s, l, start, capOn, view, theme) {
  const st = CONFIG.props.sprites[s.name].stand;
  const W = view.viewport.width;
  const halfH = view.viewport.height / 2;
  const { front, back, fasciaM: fh, heightM: H, roofFront, roofBottomM: rb, roofTopM: rt } = l;

  // Body: an under-fill, then the rake (crowd), then the fascia (sponsor band).
  fillBand(ctx, theme.standBase, front, 0, back, H);

  ctx.save();
  bandPath(ctx, front, fh, back, H);
  ctx.clip();
  const rakePx = Math.hypot(px(0, back) - px(0, front), py(0, H) - py(0, fh));
  const crowd = crowdFor(l, st.crowd, theme, rakePx);
  if (typeof crowd === 'string') fillBand(ctx, crowd, front, fh, back, H);
  else if (crowd) textureStrips(ctx, crowd, FULL, l, start, back, H, front, fh, W, CONFIG.props.sideOn.crowdTolPx);
  // The roof shades the back rows.
  const f = 1 - st.shadeShare;
  fillBand(ctx, theme.roofShade, front + (back - front) * f, fh + (H - fh) * f, back, H);
  ctx.restore();

  ctx.save();
  bandPath(ctx, front, 0, front, fh);
  ctx.clip();
  ctx.fillStyle = theme.standFascia;
  ctx.fill();
  const fasciaPx = py(0, 0) - py(0, fh);
  const band = fasciaPx < CONFIG.props.sideOn.minTexturePx ? null : rasterFor(s.name, fasciaPx, st.fasciaUV[3] - st.fasciaUV[1]);
  if (band) textureStrips(ctx, band, st.fasciaUV, l, start, front, fh, front, 0, W, CONFIG.props.sideOn.texTolPx);
  ctx.restore();

  // Camera-facing end wall: the stand's side profile.
  if (capOn) {
    fillCap(ctx, theme.standCap, 0, [front, 0, front, fh, back, H, back, 0]);
    ctx.strokeStyle = theme.standCapEdge;
    ctx.lineWidth = Math.max(1, (PM[0] * 0.15));
    ctx.beginPath();
    ctx.moveTo(px(0, front), py(0, fh));
    ctx.lineTo(px(0, back), py(0, H));
    ctx.stroke();
  }

  // Roof posts on the fascia, at the front edge.
  ctx.fillStyle = theme.post;
  const a = D[0];
  const b = D[N];
  const postOff = front + (roofFront - front) * 0.5;
  for (const [d0, d1] of postRanges(start, l.lengthM, st.postEveryM, st.postWidthM, a, b)) {
    const p0 = lane(view, d0);
    const p1 = lane(view, d1);
    if (!p0 || !p1) continue;
    const s0 = view.viewport.width / 2;
    const x0 = p0.screenX + (postOff - view.camera.x) * p0.screenW;
    const x1 = p1.screenX + (postOff - view.camera.x) * p1.screenW;
    if (Math.max(x0, x1) < 0 || Math.min(x0, x1) > W) continue;
    ctx.beginPath();
    ctx.moveTo(x0, p0.screenY - fh * p0.scale * s0);
    ctx.lineTo(x0, p0.screenY - rb * p0.scale * s0);
    ctx.lineTo(x1, p1.screenY - rb * p1.scale * s0);
    ctx.lineTo(x1, p1.screenY - fh * p1.scale * s0);
    ctx.closePath();
    ctx.fill();
  }

  // Roof slab: underside (or top when the camera is above it), front edge, camera-facing end.
  if (py(0, rb) < halfH) fillBand(ctx, theme.roofUnder, roofFront, rb, back, rb);
  else fillBand(ctx, theme.roofTop, roofFront, rt, back, rt);
  fillBand(ctx, theme.roofEdge, roofFront, rb, roofFront, rt);
  if (capOn) fillCap(ctx, theme.roofEdge, 0, [roofFront, rb, roofFront, rt, back, rt, back, rb]);
}

// True when the road-facing plane at lateral `off` turns its back to the camera in interval i.
// On a straight the plane's screen x runs toward the centre with depth; on the inside of a bend it
// can run outward, and then the camera sees the prop from behind.
function turnedAway(i, off, side) {
  return side * (px(i + 1, off) - px(i, off)) > 0;
}

function anyTurnedAway(off, side) {
  for (let i = 0; i < N; i++) if (turnedAway(i, off, side)) return true;
  return false;
}

// Quad of interval i between (offA, hA) and (offB, hB), filled and outlined in one colour so
// neighbouring quads leave no seams.
function quad(ctx, color, i, offA, hA, offB, hB) {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(px(i, offA), py(i, hA));
  ctx.lineTo(px(i + 1, offA), py(i + 1, hA));
  ctx.lineTo(px(i + 1, offB), py(i + 1, hB));
  ctx.lineTo(px(i, offB), py(i, hB));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/**
 * A stand on the inside of a bend folds on screen: part of it shows its back. Draw it interval by
 * interval, far to near, with only the faces that face the camera in each interval. Flat shades only.
 */
function drawStandFolded(ctx, l, capOn, view, theme) {
  const halfH = view.viewport.height / 2;
  const { side, front, back, fasciaM: fh, heightM: H, roofFront, roofBottomM: rb, roofTopM: rt } = l;
  ctx.lineWidth = 1;
  for (let i = N - 1; i >= 0; i--) {
    if (turnedAway(i, back, side)) quad(ctx, theme.standCap, i, back, 0, back, H);
    if (!turnedAway(i, front, side)) {
      quad(ctx, theme.standBase, i, front, fh, back, H);
      quad(ctx, theme.standFascia, i, front, 0, front, fh);
    }
    if (py(i, rb) < halfH) quad(ctx, theme.roofUnder, i, roofFront, rb, back, rb);
    else quad(ctx, theme.roofTop, i, roofFront, rt, back, rt);
    const edge = turnedAway(i, roofFront, side) ? back : roofFront;
    quad(ctx, theme.roofEdge, i, edge, rb, edge, rt);
  }
  if (capOn) {
    fillCap(ctx, theme.standCap, 0, [front, 0, front, fh, back, H, back, 0]);
    fillCap(ctx, theme.roofEdge, 0, [roofFront, rb, roofFront, rt, back, rt, back, rb]);
  }
}

function drawHoarding(ctx, s, l, start, capOn, view, theme) {
  const W = view.viewport.width;
  const halfH = view.viewport.height / 2;
  const { front, back, heightM: H, boardBottomM: bb, boardTopM: bt } = l;
  if (capOn) fillCap(ctx, theme.hoardingCap, 0, [front, bb, front, bt, back, bt, back, bb]);
  if (py(0, bt) > halfH) fillBand(ctx, theme.hoardingTop, front, bt, back, bt);
  fillBand(ctx, theme.hoardingBoard, front, bb, front, bt);
  const facePx = py(0, 0) - py(0, H);
  const img = facePx < CONFIG.props.sideOn.minTexturePx ? null : rasterFor(s.name, facePx, 1);
  if (!img) return;
  ctx.save();
  bandPath(ctx, front, 0, front, H);
  ctx.clip();
  textureStrips(ctx, img, FULL, l, start, front, H, front, 0, W, CONFIG.props.sideOn.texTolPx);
  ctx.restore();
  // Inside a bend the board can show its back: paint those intervals plain.
  if (!anyTurnedAway(front, l.side)) return;
  ctx.lineWidth = 1;
  for (let i = 0; i < N; i++) if (turnedAway(i, front, l.side)) quad(ctx, theme.hoardingBoard, i, back, bb, back, bt);
}

// ---- Pit wall and garages (T-314) ----

let TI = 0; // sample interval found by seek
let TT = 0; // position inside it, 0..1, linear in 1/depth

// Locate depth d (clamped to the samples) for qx / qy. Exact on a straight, level road.
function seek(d) {
  let i = 0;
  while (i < N - 1 && D[i + 1] < d) i++;
  const a = 1 / D[i];
  const b = 1 / D[i + 1];
  TI = i;
  TT = b !== a ? Math.min(1, Math.max(0, (1 / d - a) / (b - a))) : 0;
}
const qx = (off) => px(TI, off) + (px(TI + 1, off) - px(TI, off)) * TT;
const qy = (h) => py(TI, h) + (py(TI + 1, h) - py(TI, h)) * TT;

/**
 * Bays of a garage block of length lengthM starting at `start` (depth of its near end), clamped to
 * the depths [a, b]. Each bay is bayM long with gapM of plain wall between doors (half at each end).
 * Returns [{ d0, d1, team }] near to far; team cycles through `teams` colours from the block's first bay.
 */
export function garageBays(start, lengthM, bayM, gapM, a, b, teams = TEAM_COLORS.length) {
  const count = Math.max(1, Math.round(lengthM / bayM));
  const step = lengthM / count;
  const out = [];
  for (let j = 0; j < count; j++) {
    const d0 = Math.max(start + j * step + gapM / 2, a);
    const d1 = Math.min(start + (j + 1) * step - gapM / 2, b);
    if (d1 > d0) out.push({ d0, d1, team: j % teams });
  }
  return out;
}

// Quad on the plane at lateral `off`, between depths d0 and d1 and heights h0 and h1.
function faceQuad(ctx, color, off, d0, d1, h0, h1) {
  seek(d0);
  const x0 = qx(off);
  const y00 = qy(h0);
  const y01 = qy(h1);
  seek(d1);
  const x1 = qx(off);
  const y10 = qy(h0);
  const y11 = qy(h1);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x0, y00);
  ctx.lineTo(x0, y01);
  ctx.lineTo(x1, y11);
  ctx.lineTo(x1, y10);
  ctx.closePath();
  ctx.fill();
}

// A plain box drawn interval by interval when a bend turns part of it away from the camera.
function drawBoxFolded(ctx, l, H, faceColor, backColor, topColor, capColor, capOn, halfH) {
  ctx.lineWidth = 1;
  for (let i = N - 1; i >= 0; i--) {
    if (turnedAway(i, l.back, l.side)) quad(ctx, backColor, i, l.back, 0, l.back, H);
    if (py(i, H) > halfH) quad(ctx, topColor, i, l.front, H, l.back, H);
    if (!turnedAway(i, l.front, l.side)) quad(ctx, faceColor, i, l.front, 0, l.front, H);
  }
  if (capOn) fillCap(ctx, capColor, 0, [l.front, 0, l.front, H, l.back, H, l.back, 0]);
}

// Garage block: a long low building with one door bay per team, framed in the team colour.
function drawGarage(ctx, s, l, start, capOn, view, theme) {
  const g = CONFIG.props.sprites[s.name].garage;
  const halfH = view.viewport.height / 2;
  const { front, back, heightM: H } = l;
  const folded = anyTurnedAway(front, l.side) || anyTurnedAway(back, l.side);
  if (folded) {
    drawBoxFolded(ctx, l, H, theme.garageWall, theme.garageCap, theme.garageTop, theme.garageCap, capOn, halfH);
  } else {
    if (capOn) fillCap(ctx, theme.garageCap, 0, [front, 0, front, H, back, H, back, 0]);
    if (py(0, H) > halfH) fillBand(ctx, theme.garageTop, front, H, back, H);
    fillBand(ctx, theme.garageWall, front, 0, front, H);
  }
  const facePx = py(0, 0) - py(0, H);
  if (facePx >= CONFIG.props.sideOn.minTexturePx) {
    const W = view.viewport.width;
    for (const bay of garageBays(start, l.lengthM, g.bayM, g.gapM, D[0], D[N])) {
      seek(bay.d0);
      const xa = qx(front);
      const i0 = TI;
      seek(bay.d1);
      const xb = qx(front);
      if (Math.max(xa, xb) < 0 || Math.min(xa, xb) > W) continue;
      if (folded && facesAway(i0, TI, front, l.side)) continue; // the bend shows this bay from behind
      const team = TEAM_COLORS[bay.team];
      faceQuad(ctx, team, front, bay.d0, bay.d1, 0, g.doorM + g.frameM);
      faceQuad(ctx, team, front, bay.d0, bay.d1, g.bandM[0], g.bandM[1]);
      const f0 = Math.min(bay.d0 + g.frameM, bay.d1);
      const f1 = Math.max(bay.d1 - g.frameM, f0);
      faceQuad(ctx, theme.garageDoor, front, f0, f1, 0, g.doorM);
    }
  }
  if (!folded) fillBand(ctx, theme.garageRoof, front, H - g.roofM, front, H);
}

function facesAway(i0, i1, off, side) {
  for (let i = i0; i <= i1; i++) if (turnedAway(i, off, side)) return true;
  return false;
}

// Pit wall: a low concrete box with a coloured stripe and a see-through debris fence on top.
function drawPitWall(ctx, s, l, capOn, view, theme) {
  const w = CONFIG.props.sprites[s.name].wall;
  const halfH = view.viewport.height / 2;
  const { front, back, heightM: H } = l;
  const mid = (front + back) / 2;
  const F = H + w.fenceM;
  if (anyTurnedAway(front, l.side) || anyTurnedAway(back, l.side)) {
    drawBoxFolded(ctx, l, H, theme.pitWall, theme.pitWallCap, theme.pitWallTop, theme.pitWallCap, capOn, halfH);
  } else {
    if (capOn) fillCap(ctx, theme.pitWallCap, 0, [front, 0, front, H, back, H, back, 0]);
    if (py(0, H) > halfH) fillBand(ctx, theme.pitWallTop, front, H, back, H);
    fillBand(ctx, theme.pitWall, front, 0, front, H);
    fillBand(ctx, theme.pitWallStripe, front, H - w.stripeM, front, H);
  }
  fillBand(ctx, theme.pitFence, mid, H, mid, F);
  fillBand(ctx, theme.pitFenceRail, mid, F - w.railM, mid, F);
}

/**
 * Draw one side-on prop (stand, hoarding, pit wall or garage) whose centre is `d` meters ahead of the camera
 * (negative once the centre has passed). view: { segments, camera, viewport, byIndex, theme },
 * where byIndex maps segment index to the Projected entry from renderRoad (for crest clipping)
 * and theme is the broadcast theme (uses theme.trackside).
 */
export function drawSideOn(ctx, s, d, view) {
  const l = layoutOf(s);
  const start = d - l.lengthM / 2;
  const end = d + l.lengthM / 2;
  if (!sample(view, l, start, end)) return;
  if (offScreen(l, view.viewport.width)) return;
  const capOn = D[0] === start && start >= CONFIG.props.sideOn.nearM;
  const theme = view.theme.trackside;
  const clipped = crestClip(ctx, l);
  const def = CONFIG.props.sprites[s.name];
  if (def.garage) drawGarage(ctx, s, l, start, capOn, view, theme);
  else if (def.wall) drawPitWall(ctx, s, l, capOn, view, theme);
  else if (l.fasciaM != null) {
    if (anyTurnedAway(l.front, l.side) || anyTurnedAway(l.back, l.side)) drawStandFolded(ctx, l, capOn, view, theme);
    else drawStand(ctx, s, l, start, capOn, view, theme);
  }
  else drawHoarding(ctx, s, l, start, capOn, view, theme);
  if (clipped) ctx.restore();
}
