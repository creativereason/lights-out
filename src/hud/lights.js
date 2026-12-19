import { CONFIG } from '../config.js';

export function drawLights(ctx, viewport, theme, startState, config = CONFIG.lights) {
  const h = theme.hud;
  const n = CONFIG.start.lights;
  const on = startState?.lightsOn ?? 0;
  const d = config.radius * 2;
  const w = n * d + (n - 1) * config.gap + config.panelPad * 2;
  const ph = d + config.panelPad * 2;
  const px = (viewport.width - w) / 2;
  const py = config.y - config.radius - config.panelPad;
  ctx.save();
  ctx.fillStyle = h.panel;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(px, py, w, ph, 10); else ctx.rect(px, py, w, ph);
  ctx.fill();
  ctx.strokeStyle = h.panelEdge;
  ctx.stroke();
  for (let i = 0; i < n; i++) {
    const cx = px + config.panelPad + config.radius + i * (d + config.gap);
    ctx.beginPath();
    ctx.arc(cx, config.y, config.radius, 0, Math.PI * 2);
    ctx.fillStyle = i < on ? h.danger : 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.strokeStyle = h.panelEdge;
    ctx.stroke();
  }
  ctx.restore();
}
