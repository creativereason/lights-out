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
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  const x = viewport.width - cfg.pad;
  ctx.fillStyle = h.text;
  ctx.font = `700 ${cfg.speedSize}px ${h.numberFamily}`;
  ctx.fillText(String(Math.round(hud.speed ?? 0)), x - cfg.unitGap, cfg.pad + cfg.speedSize);
  ctx.fillStyle = h.textDim;
  ctx.font = `${cfg.unitSize}px ${h.fontFamily}`;
  ctx.fillText('km/h', x, cfg.pad + cfg.speedSize);
  if (hud.lapTime != null) {
    ctx.font = `${cfg.lapSize}px ${h.numberFamily}`;
    ctx.fillText(formatTime(hud.lapTime), x, cfg.pad + cfg.speedSize + cfg.lapSize + 6);
  }
  ctx.restore();

  if (hud.lowerThird) drawLowerThird(ctx, viewport, theme, hud.lowerThird);
  drawMeters(ctx, viewport, theme, { aero: hud.aero, battery: hud.battery, device: hud.device }, nowS);
}
