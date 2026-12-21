// Broadcast HUD facade (T-506). Composes tower, lights, lower third, meters and the speed readout.
// Drawing only. Contract: docs/ARCHITECTURE.md, "hud/hud.js (T-506)".

import { CONFIG } from '../config.js';
import { drawTower, drawLowerThird } from './tower.js';
import { drawLights } from './lights.js';
import { drawMeters } from './meters.js';
import { towerRows, formatTime } from './format.js';
import { towerConfig, lowerThirdConfig } from './tower.js';

// The speed panel rect. Touch devices move it left of the pause button (T-208).
export function readoutRect(viewport, hasLap, device = 'keyboard', cfg = CONFIG.readout) {
  const right = device === 'touch' ? CONFIG.hudTouch.readout.right : cfg.pad;
  const h = cfg.speedSize + cfg.panelPad * 2 + (hasLap ? cfg.panelLapRow : 0);
  return { x: viewport.width - right - cfg.panelWidth, y: cfg.pad, w: cfg.panelWidth, h };
}

// T-601: pit limiter / stop label, a panel at the top centre.
function drawPitLabel(ctx, viewport, theme, text) {
  const c = CONFIG.pit.hud;
  const h = theme.hud;
  ctx.save();
  ctx.font = `700 ${c.size}px ${h.fontFamily}`;
  const w = ctx.measureText(text).width + c.padX * 2;
  const x = (viewport.width - w) / 2;
  ctx.fillStyle = h.panel;
  ctx.fillRect(x, c.y, w, c.h);
  ctx.fillStyle = h.warn;
  ctx.fillRect(x, c.y, 4, c.h);
  ctx.fillStyle = h.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, viewport.width / 2 + 2, c.y + c.h / 2 + 1);
  ctx.restore();
}

// hud: { race, playerId, start, aero, battery, tyres?, sliding? (T-322), pitLabel?, device, lowerThird, speed (km/h), lapTime, showTower, showLights }
export function drawHud(ctx, viewport, theme, hud, nowS = 0) {
  const cfg = CONFIG.readout;
  const touch = hud.device === 'touch';
  if (hud.showTower && hud.race) drawTower(ctx, viewport, theme, towerRows(hud.race, hud.playerId), touch ? towerConfig() : CONFIG.tower);
  if (hud.showLights && hud.start) drawLights(ctx, viewport, theme, hud.start);

  const h = theme.hud;
  ctx.save();
  // Backing panel so the readout passes contrast over any sky.
  const hasLap = hud.lapTime != null;
  const pr = readoutRect(viewport, hasLap, hud.device);
  ctx.fillStyle = h.panel;
  ctx.fillRect(pr.x, pr.y, pr.w, pr.h);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  const x = pr.x + pr.w - cfg.panelPad;
  const base = cfg.pad + cfg.panelPad + cfg.speedSize;
  ctx.fillStyle = h.text;
  ctx.font = `700 ${cfg.speedSize}px ${h.numberFamily}`;
  ctx.fillText(String(Math.round(hud.speed ?? 0)), x - cfg.unitGap, base);
  ctx.fillStyle = h.textDim;
  ctx.font = `${cfg.unitSize}px ${h.fontFamily}`;
  ctx.fillText('km/h', x, base);
  if (hasLap) {
    ctx.font = `${cfg.lapSize}px ${h.numberFamily}`;
    ctx.fillText(formatTime(hud.lapTime), x, base + cfg.lapSize + 4);
  }
  ctx.restore();

  if (hud.pitLabel) drawPitLabel(ctx, viewport, theme, hud.pitLabel);
  if (hud.lowerThird) drawLowerThird(ctx, viewport, theme, hud.lowerThird, touch ? lowerThirdConfig() : CONFIG.lowerThirds);
  drawMeters(ctx, viewport, theme, { aero: hud.aero, battery: hud.battery, tyres: hud.tyres, sliding: hud.sliding, device: hud.device }, nowS);
}
