// Finish sequence drawing (T-504). Checked by eye; see dev preview notes in T-504.
// Contract: docs/ARCHITECTURE.md, "ui/finishScene.js (drawing)".

import { CONFIG } from '../config.js';
import { drawSprite } from '../engine/sprites.js';

const CAR_ASPECT = 240 / 72; // side sprites: viewBox 240 x 72
// Layout numbers live in CONFIG.finishScene (T-505). Shade overlays are drawn as rgba(r,g,b,a) from these RGB triples.
const F = CONFIG.finishScene;
const SHADE_DARK = '0,0,0';
const SHADE_LIGHT = '255,255,255';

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
  const bandH = height / F.flagBandDiv;
  const cell = F.flagCell;
  const rows = Math.ceil(bandH / cell);
  const cols = Math.ceil(width / cell) + 1;
  // The flag sweeps in over the first flagSweepShare of the phase and holds; the wave runs the whole phase.
  const sweep = Math.min(1, progress / F.flagSweepShare);
  const slide = (1 - easeOut(sweep)) * width;
  const phase = progress * Math.PI * F.flagWaves;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, bandH + cell);
  ctx.clip();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wave = Math.sin(c * F.flagWaveFreq + phase) * cell * F.flagWaveAmp;
      const shade = Math.cos(c * F.flagWaveFreq + phase) * F.flagShade;
      const dark = (r + c) % 2 === 0;
      const x = c * cell - slide;
      const y = r * cell + wave;
      ctx.fillStyle = dark ? theme.hud.flagDark : theme.hud.flagLight;
      ctx.fillRect(x, y, cell + 1, cell + 1);
      ctx.fillStyle = shade > 0 ? `rgba(${SHADE_DARK},${shade})` : `rgba(${SHADE_LIGHT},${-shade})`;
      ctx.fillRect(x, y, cell + 1, cell + 1);
    }
  }
  ctx.restore();
  const hud = theme.hud;
  const label = 'FINISH';
  ctx.save();
  ctx.font = `700 ${F.flagLabelSize}px ${hud.fontFamily}`;
  const tw = ctx.measureText(label).width + F.flagLabelPadX;
  const tx = width / 2 - tw / 2;
  const ty = bandH + F.flagLabelTop;
  ctx.fillStyle = hud.panel;
  ctx.fillRect(tx, ty, tw, F.flagLabelH);
  ctx.fillStyle = hud.accent;
  ctx.fillRect(tx, ty, 4, F.flagLabelH);
  ctx.fillStyle = hud.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, width / 2 + F.flagLabelTextX, ty + F.flagLabelTextY);
  ctx.restore();
}

function drawBackdropBands(ctx, viewport, theme) {
  const { width, height } = viewport;
  const ground = height * F.groundRatio;
  const grassTop = ground + height * F.grassRatio;
  ctx.fillStyle = theme.road.sky;
  ctx.fillRect(0, 0, width, ground);
  ctx.fillStyle = theme.road.haze;
  ctx.fillRect(0, ground - height * F.hazeRatio, width, height * F.hazeRatio);
  ctx.fillStyle = theme.road.grass.light;
  ctx.fillRect(0, ground, width, height * F.grassRatio);
  ctx.fillStyle = theme.road.asphalt.light;
  ctx.fillRect(0, grassTop, width, height - ground - height * F.grassRatio);
  ctx.fillStyle = theme.road.edgeLine;
  ctx.fillRect(0, grassTop, width, F.edgeLineH);
  return grassTop + height * F.carLineRatio; // y of the car's ground line (on the asphalt)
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

  const fade = Math.min(1, progress / F.parcFadeShare);
  const bw = Math.min(width * F.parcWidthRatio, F.parcMaxWidth);
  const bh = F.parcH;
  const bx = width * F.parcXRatio;
  const by = height * F.parcYRatio;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = hud.panel;
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = hud.panelEdge;
  ctx.fillRect(bx, by, bw, F.edgeLineH);
  ctx.fillStyle = hud.accent;
  ctx.fillRect(bx, by + F.edgeLineH, F.parcAccentW, bh - F.edgeLineH);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = hud.textDim;
  ctx.font = `700 ${F.parcLabelSize}px ${hud.fontFamily}`;
  ctx.fillText('PARC FERMÉ', bx + F.parcPadX, by + F.parcLabelY);
  ctx.fillStyle = hud.player;
  ctx.font = `700 ${F.parcPosSize}px ${hud.numberFamily}`;
  ctx.fillText(`P${position}`, bx + F.parcPadX, by + F.parcPosY);
  ctx.fillStyle = hud.text;
  ctx.font = `600 ${F.parcNameSize}px ${hud.fontFamily}`;
  ctx.fillText(name, bx + F.parcPadX, by + F.parcNameY);
  ctx.fillStyle = hud.textDim;
  ctx.font = `${F.parcTimeSize}px ${hud.numberFamily}`;
  ctx.textAlign = 'right';
  ctx.fillText(formatTimeText(time), bx + bw - F.parcPadRight, by + F.parcNameY);
  ctx.restore();
}
