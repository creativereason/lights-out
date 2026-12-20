import { CONFIG } from '../config.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

// Touch variants of the tower and lower-third configs (T-208).
export function towerConfig() {
  return { ...CONFIG.tower, ...CONFIG.hudTouch.tower };
}
export function lowerThirdConfig() {
  return { ...CONFIG.lowerThirds, ...CONFIG.hudTouch.lowerThirds };
}
// Tower panel rect for `n` shown rows, and the lower third panel rect (at rest, slide = 1).
export function towerRect(n, config = CONFIG.tower) {
  return { x: config.x, y: config.y, w: config.width, h: config.rowHeight * Math.min(n, config.rows) + 8 };
}
export function lowerThirdRect(viewport, config = CONFIG.lowerThirds) {
  return { x: config.x, y: viewport.height - config.bottom - config.height, w: config.width, h: config.height };
}

export function drawTower(ctx, viewport, theme, rows, config = CONFIG.tower) {
  const h = theme.hud;
  let shown = rows.slice(0, config.rows);
  const player = rows.find((r) => r.isPlayer);
  if (player && !shown.includes(player) && shown.length) shown = [...shown.slice(0, -1), player];
  if (!shown.length) return;
  const { x, y, width, rowHeight: rh } = config;
  ctx.save();
  ctx.fillStyle = h.panel;
  roundRect(ctx, x, y, width, rh * shown.length + 8, 6);
  ctx.fill();
  ctx.strokeStyle = h.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  shown.forEach((r, i) => {
    const ry = y + 4 + i * rh;
    const cy = ry + rh / 2;
    if (r.isPlayer) {
      ctx.fillStyle = h.player;
      ctx.globalAlpha = 0.22;
      ctx.fillRect(x + 4, ry, width - 8, rh);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = r.color;
    ctx.fillRect(x + 6, ry + 3, 3, rh - 6);
    ctx.font = `600 ${config.fontSize}px ${h.numberFamily}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = h.textDim;
    ctx.fillText(String(r.position), x + 34, cy);
    ctx.textAlign = 'left';
    ctx.font = `700 ${config.fontSize}px ${h.fontFamily}`;
    ctx.fillStyle = r.isPlayer ? h.player : h.text;
    ctx.fillText(r.code, x + 44, cy);
    if (r.pit) {
      // T-601: PIT tag after the name while the car is in the lane.
      ctx.font = `700 ${config.fontSize - 3}px ${h.fontFamily}`;
      ctx.fillStyle = h.warn;
      ctx.fillText('PIT', x + 86, cy);
    }
    ctx.textAlign = 'right';
    ctx.font = `${config.fontSize - 1}px ${h.numberFamily}`;
    ctx.fillStyle = r.lapText ? h.accent : h.textDim;
    ctx.fillText(r.lapText || r.gap, x + width - 10, cy);
  });
  ctx.restore();
}

export function drawLowerThird(ctx, viewport, theme, current, config = CONFIG.lowerThirds) {
  if (!current) return;
  const h = theme.hud;
  const { x, width, height } = config;
  const y = viewport.height - config.bottom - height;
  const dx = -(1 - current.slide) * (width + x);
  ctx.save();
  ctx.globalAlpha = current.alpha;
  ctx.translate(dx, 0);
  ctx.fillStyle = h.panel;
  roundRect(ctx, x, y, width, height, 6);
  ctx.fill();
  ctx.strokeStyle = h.panelEdge;
  ctx.stroke();
  const kindColor = { 'fastest-lap': h.accent, 'personal-best': h.boost, overtake: h.accent, penalty: h.danger, 'final-lap': h.warn, pit: h.warn }[current.event.kind] ?? h.accent;
  ctx.fillStyle = kindColor;
  ctx.fillRect(x, y + 6, 4, height - 12);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = h.text;
  ctx.font = `700 22px ${h.fontFamily}`;
  ctx.fillText(current.event.title, x + 16, y + 26);
  ctx.fillStyle = h.textDim;
  ctx.font = `13px ${h.numberFamily}`;
  ctx.fillText(current.event.subtitle, x + 16, y + 45);
  ctx.restore();
}
