// Boot: load Valle, sprites and input, then drive with a lap timer (T-108, M1).

import { CONFIG } from './config.js';
import valle from './data/tracks/valle.json';
import teams from './data/teams.json';
import { createInput } from './input/input.js';
import { startLoop } from './engine/loop.js';
import { buildSegments, findSegment, projectAhead, renderRoad, renderSky, renderHaze, horizonY } from './engine/road.js';
import { loadSprites, drawSprite } from './engine/sprites.js';
import { SPRITES } from './engine/manifest.js';
import { createBackdrop } from './engine/backdrop.js';
import { createPlayerCar, spriteForSteer, countsAsLap } from './game/car.js';
import { BROADCAST } from './theme/broadcast.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CONFIG.render.width;
canvas.height = CONFIG.render.height;

const viewport = { width: CONFIG.render.width, height: CONFIG.render.height };
const segments = buildSegments(valle);
const lapLength = valle.length_m;
const playerTeam = teams.teams.find((t) => t.drivers.includes('You')) ?? teams.teams[0];

const input = createInput(window);
const car = createPlayerCar();
const camera = { z: 0, x: 0, height: CONFIG.road.cameraHeight };
const backdrop = createBackdrop(valle.backdrop, valle.backdrop.parallax);

let paused = false;
let timing = false;
let lap = 1;
let lapTime = 0;
let lastLap = null;
let bestLap = null;
let spritesReady = false;

function wrapLap(z) {
  const m = z % lapLength;
  return m < 0 ? m + lapLength : m;
}

function formatTime(seconds) {
  if (seconds == null) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function update(dt) {
  input.update(dt);
  if (input.pressed('pause')) paused = !paused;
  if (paused) return;

  if (!timing && input.state.throttle > 0) timing = true;

  const segment = findSegment(segments, car.z);
  const prevZ = car.z;
  car.update(dt, input.state, segment);
  backdrop.update(segment.curve * (car.speed * dt) / CONFIG.road.segmentLength);

  if (timing) lapTime += dt;

  if (car.z < 0 || car.z >= lapLength) {
    const finished = countsAsLap(prevZ, car.z, lapLength);
    car.z = wrapLap(car.z);
    if (timing && finished) {
      lastLap = lapTime;
      if (bestLap == null || lastLap < bestLap) bestLap = lastLap;
      lapTime = 0;
      lap += 1;
    }
  }

  camera.z = wrapLap(car.z - CONFIG.car.cameraLead);
  camera.x = car.x;
}

function drawHud() {
  const { pad, fontSize, lineHeight, fontFamily, color, shadow } = CONFIG.hud;
  const kmh = Math.round(car.speed * 3.6);
  const lines = [
    `${kmh} km/h`,
    `Lap ${lap}  ${formatTime(timing ? lapTime : 0)}`,
    `Last ${formatTime(lastLap)}   Best ${formatTime(bestLap)}`,
    paused ? 'Paused  Esc or P to resume' : 'Arrows or WASD drive  Esc or P pauses',
  ];

  ctx.font = `${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  lines.forEach((line, i) => {
    const y = pad + i * lineHeight;
    ctx.fillStyle = shadow;
    ctx.fillText(line, pad + 1, y + 1);
    ctx.fillStyle = color;
    ctx.fillText(line, pad, y);
  });
}

function drawCar() {
  const spot = projectAhead(segments, camera, viewport, CONFIG.car.cameraLead);
  if (!spot) return;
  const frame = spriteForSteer(car.steer);
  const pixelsPerMeter = spot.scale * (viewport.width / 2);
  const height = (pixelsPerMeter * CONFIG.car.spriteWidth) / CONFIG.car.spriteAspect;
  const y = spot.screenY + height * CONFIG.car.groundLineOffsetRatio;
  drawSprite(ctx, frame.name, {
    x: spot.screenX,
    y,
    height,
    color: playerTeam.color,
    flip: frame.flip,
  });
}

function render() {
  if (!spritesReady) {
    ctx.fillStyle = CONFIG.hud.shadow;
    ctx.fillRect(0, 0, viewport.width, viewport.height);
    ctx.fillStyle = CONFIG.hud.color;
    ctx.font = `${CONFIG.hud.fontSize}px ${CONFIG.hud.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Loading', viewport.width / 2, viewport.height / 2);
    return;
  }

  renderSky(ctx, viewport, BROADCAST);
  backdrop.draw(ctx, viewport, horizonY(viewport));
  renderRoad(ctx, segments, camera, viewport, BROADCAST, { skipSky: true });
  renderHaze(ctx, viewport, BROADCAST);
  drawCar();
  drawHud();
}

loadSprites(SPRITES)
  .then(() => {
    spritesReady = true;
  })
  .catch((err) => {
    console.error(err);
    spritesReady = true; // still drive; missing sprites draw nothing
  });

startLoop({ update, render });
