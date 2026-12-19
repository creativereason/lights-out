// Finish sequence drawing (T-504). Checked by eye; see dev preview notes in T-504.
// Contract: docs/ARCHITECTURE.md, "ui/finishScene.js (drawing)".

import { CONFIG } from '../config.js';
import { drawSprite } from '../engine/sprites.js';

const CAR_ASPECT = 240 / 72; // side sprites: viewBox 240 x 72
const FLAG_CELL = 28;

function easeOut(p) {
  const q = 1 - Math.min(1, Math.max(0, p));
  return 1 - q * q * q;
}

function formatTimeText(time) {
  if (typeof time === 'string') return time;
  if (!Number.isFinite(time)) return '--:--.---';
  const m = Math.floor(time / 60);
  const s = time - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function drawChequeredFlag(ctx, viewport, theme, progress) {
  const { width, height } = viewport;
  const bandH = height / 3;
  const rows = Math.ceil(bandH / FLAG_CELL);
  const cols = Math.ceil(width / FLAG_CELL) + 1;
  // The flag sweeps in over the first 25% and holds; the wave runs the whole phase.
  const sweep = Math.min(1, progress / 0.25);
  const slide = (1 - easeOut(sweep)) * width;
  const phase = progress * Math.PI * 6;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, bandH + FLAG_CELL);
  ctx.clip();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wave = Math.sin(c * 0.35 + phase) * FLAG_CELL * 0.45;
      const shade = Math.cos(c * 0.35 + phase) * 0.12;
      const dark = (r + c) % 2 === 0;
      const x = c * FLAG_CELL - slide;
      const y = r * FLAG_CELL + wave;
      ctx.fillStyle = dark ? '#0D1117' : '#FFFFFF';
      ctx.fillRect(x, y, FLAG_CELL + 1, FLAG_CELL + 1);
      ctx.fillStyle = shade > 0 ? `rgba(0,0,0,${shade})` : `rgba(255,255,255,${-shade})`;
      ctx.fillRect(x, y, FLAG_CELL + 1, FLAG_CELL + 1);
    }
  }
  ctx.restore();
  const hud = theme.hud;
  const label = 'FINISH';
  ctx.save();
  ctx.font = `700 18px ${hud.fontFamily}`;
  const tw = ctx.measureText(label).width + 24;
  const tx = width / 2 - tw / 2;
  const ty = bandH + 10;
  ctx.fillStyle = hud.panel;
  ctx.fillRect(tx, ty, tw, 30);
  ctx.fillStyle = hud.accent;
  ctx.fillRect(tx, ty, 4, 30);
  ctx.fillStyle = hud.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, width / 2 + 2, ty + 16);
  ctx.restore();
}

function drawBackdropBands(ctx, viewport, theme) {
  const { width, height } = viewport;
  const ground = height * 0.72;
  ctx.fillStyle = theme.road.sky;
  ctx.fillRect(0, 0, width, ground);
  ctx.fillStyle = theme.road.haze;
  ctx.fillRect(0, ground - height * 0.12, width, height * 0.12);
  ctx.fillStyle = theme.road.grass.light;
  ctx.fillRect(0, ground, width, height * 0.06);
  ctx.fillStyle = theme.road.asphalt.light;
  ctx.fillRect(0, ground + height * 0.06, width, height - ground - height * 0.06);
  ctx.fillStyle = theme.road.edgeLine;
  ctx.fillRect(0, ground + height * 0.06, width, 3);
  return ground + height * 0.06 + height * 0.1; // y of the car's ground line (on the asphalt)
}

function carSpriteHeight(viewport) {
  return (viewport.width * CONFIG.finish.carWidthRatio) / CAR_ASPECT;
}

export function drawSideCut(ctx, viewport, theme, progress, { color, open }) {
  const { width } = viewport;
  const groundY = drawBackdropBands(ctx, viewport, theme);
  const f = CONFIG.finish;
  const cx = (f.cutCarFrom + (f.cutCarTo - f.cutCarFrom) * easeOut(progress)) * width;
  drawSprite(ctx, open ? 'car/side-open' : 'car/side-closed', {
    x: cx, y: groundY, height: carSpriteHeight(viewport), color,
  });
}

export function drawParcFerme(ctx, viewport, theme, progress, { position, name, time, color }) {
  const { width, height } = viewport;
  const groundY = drawBackdropBands(ctx, viewport, theme);
  const hud = theme.hud;
  const f = CONFIG.finish;
  drawSprite(ctx, 'car/side-closed', {
    x: f.cutCarTo * width, y: groundY, height: carSpriteHeight(viewport), color,
  });

  const fade = Math.min(1, progress / 0.2);
  const bw = Math.min(width * 0.4, 380);
  const bh = 150;
  const bx = width * 0.04;
  const by = height * 0.1;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = hud.panel;
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = hud.panelEdge;
  ctx.fillRect(bx, by, bw, 3);
  ctx.fillStyle = hud.accent;
  ctx.fillRect(bx, by + 3, 5, bh - 3);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = hud.textDim;
  ctx.font = `700 15px ${hud.fontFamily}`;
  ctx.fillText('PARC FERMÉ', bx + 22, by + 32);
  ctx.fillStyle = hud.player;
  ctx.font = `700 56px ${hud.numberFamily}`;
  ctx.fillText(`P${position}`, bx + 22, by + 90);
  ctx.fillStyle = hud.text;
  ctx.font = `600 20px ${hud.fontFamily}`;
  ctx.fillText(name, bx + 22, by + 120);
  ctx.fillStyle = hud.textDim;
  ctx.font = `18px ${hud.numberFamily}`;
  ctx.textAlign = 'right';
  ctx.fillText(formatTimeText(time), bx + bw - 18, by + 120);
  ctx.restore();
}
