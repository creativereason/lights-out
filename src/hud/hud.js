// Broadcast HUD facade (T-506). Composes tower, lights, lower third, meters and the speed readout.
// Drawing only. Contract: docs/ARCHITECTURE.md, "hud/hud.js (T-506)".

import { CONFIG } from '../config.js';
import { drawTower, drawLowerThird } from './tower.js';
import { drawLights } from './lights.js';
import { drawMeters } from './meters.js';
import { towerRows, formatTime } from './format.js';

// hud: { race, playerId, start, aero, battery, device, lowerThird, speed (km/h), lapTime, showTower, showLights }
export function drawHud(ctx, viewport, theme, hud, nowS = 0) {
  const cfg = CONFIG.readout;
  if (hud.showTower && hud.race) drawTower(ctx, viewport, theme, towerRows(hud.race, hud.playerId));
  if (hud.showLights && hud.start) drawLights(ctx, viewport, theme, hud.start);

  const h = theme.hud;
  ctx.save();
  // Backing panel so the readout passes contrast over any sky.
  const hasLap = hud.lapTime != null;
  const panelH = cfg.speedSize + cfg.panelPad * 2 + (hasLap ? cfg.panelLapRow : 0);
  ctx.fillStyle = h.panel;
  ctx.fillRect(viewport.width - cfg.pad - cfg.panelWidth, cfg.pad, cfg.panelWidth, panelH);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  const x = viewport.width - cfg.pad - cfg.panelPad;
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

  if (hud.lowerThird) drawLowerThird(ctx, viewport, theme, hud.lowerThird);
  drawMeters(ctx, viewport, theme, { aero: hud.aero, battery: hud.battery, device: hud.device }, nowS);
}
