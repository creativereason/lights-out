// Approach brake cue chip (T-322), top centre under the start lights and the quali banner.
// brakeCueRect and cueAlpha are pure; drawBrakeCue only draws. The cue itself comes from game/brakeCue.js.
import { CONFIG } from '../config.js';

export function brakeCueRect(viewport, config = CONFIG.brakeCue.hud) {
  return { x: Math.round((viewport.width - config.w) / 2), y: config.y, w: config.w, h: config.h };
}

/** Chip opacity after dt: fades in while the cue shows a corner, out on straights ('none'). */
export function cueAlpha(prev, cue, dt, config = CONFIG.brakeCue.hud) {
  const on = Boolean(cue) && cue.state !== 'none';
  const next = on ? prev + dt / config.fadeInS : prev - dt / config.fadeOutS;
  return Math.max(0, Math.min(1, next));
}

function arrow(ctx, x, cy, size, dir) {
  // A filled triangle pointing the way the corner turns.
  ctx.beginPath();
  ctx.moveTo(x + (dir < 0 ? 0 : size), cy);
  ctx.lineTo(x + (dir < 0 ? size : 0), cy - size * 0.6);
  ctx.lineTo(x + (dir < 0 ? size : 0), cy + size * 0.6);
  ctx.closePath();
  ctx.fill();
}

/**
 * cue: { state, sectionId, dir, targetKmh, distance } from brakeCue(); the last shown cue is kept while it fades out.
 * Neutral in 'info'; amber pulsing BRAKE in 'brake'; red TOO FAST in 'late' and 'over'.
 */
export function drawBrakeCue(ctx, viewport, theme, cue, alpha, nowS = 0, config = CONFIG.brakeCue.hud) {
  if (!cue || !cue.sectionId || alpha <= 0) return;
  const h = theme.hud;
  const r = brakeCueRect(viewport, config);
  const hot = cue.state === 'brake' || cue.state === 'late' || cue.state === 'over';
  const tooFast = cue.state === 'late' || cue.state === 'over';
  const pulse = 0.5 + 0.5 * Math.sin(2 * Math.PI * config.pulseHz * nowS);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = h.panel;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  if (hot) {
    ctx.globalAlpha = alpha * (tooFast ? 0.85 : 0.45 + 0.45 * pulse);
    ctx.fillStyle = tooFast ? h.danger : h.warn;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.globalAlpha = alpha;
  } else {
    ctx.fillStyle = h.textDim;
    ctx.fillRect(r.x, r.y, 4, r.h);
  }
  const cy = r.y + r.h / 2 + 1;
  ctx.textBaseline = 'middle';
  let x = r.x + 12;
  if (hot) {
    ctx.fillStyle = h.text;
    ctx.font = `800 ${config.size}px ${h.fontFamily}`;
    ctx.textAlign = 'left';
    const label = tooFast ? 'TOO FAST' : 'BRAKE';
    ctx.fillText(label, x, cy);
    x += ctx.measureText(label).width + 12;
  }
  ctx.fillStyle = hot ? h.text : h.textDim;
  arrow(ctx, x, cy, config.size * 0.7, cue.dir);
  x += config.size * 0.7 + 6;
  ctx.textAlign = 'left';
  ctx.font = `700 ${config.size}px ${h.fontFamily}`;
  ctx.fillStyle = h.text;
  ctx.fillText(cue.sectionId, x, cy);
  x += ctx.measureText(cue.sectionId).width + 10;
  ctx.font = `700 ${config.size}px ${h.numberFamily}`;
  ctx.fillText(String(Math.round(cue.targetKmh)), x, cy);
  x += ctx.measureText(String(Math.round(cue.targetKmh))).width + 3;
  ctx.font = `${config.smallSize}px ${h.fontFamily}`;
  ctx.fillStyle = hot ? h.text : h.textDim;
  ctx.fillText('km/h', x, cy + 1);
  if (cue.distance > 0) {
    ctx.textAlign = 'right';
    ctx.font = `${config.smallSize + 1}px ${h.numberFamily}`;
    ctx.fillText(`${Math.round(cue.distance / 10) * 10} m`, r.x + r.w - 10, cy);
  }
  ctx.restore();
}
