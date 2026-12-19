// Boot: load Valle, sprites and input, then drive with a lap timer (T-108, M1).

import { CONFIG } from './config.js';
import valle from './data/tracks/valle.json';
import teams from './data/teams.json';
import { createInput } from './input/input.js';
import { startLoop } from './engine/loop.js';
import { buildSegments, findSegment, projectAhead, renderRoad, renderSky, renderHaze, horizonY } from './engine/road.js';
import { loadSprites, drawSprite, getSprite } from './engine/sprites.js';
import { SPRITES } from './engine/manifest.js';
import { createBackdrop } from './engine/backdrop.js';
import { createPlayerCar, spriteForSteer, combineMods } from './game/car.js';
import { createAero } from './game/aero.js';
import { createBattery } from './game/battery.js';
import { drawMeters } from './hud/meters.js';
import { createStartSound } from './audio/startSound.js';
import { createImpactSound } from './audio/impactSound.js';
import { createStart } from './game/start.js';
import { placeProps, sideOnStrips } from './game/props.js';
import { createAiCar, buildPaceMap } from './game/ai.js';
import { createRace, gridPosition } from './game/race.js';
import { isRaceOver } from './game/finish.js';
import { resolveCollisions } from './game/collisions.js';
import { BROADCAST } from './theme/broadcast.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CONFIG.render.width;
canvas.height = CONFIG.render.height;

const viewport = { width: CONFIG.render.width, height: CONFIG.render.height };
const segments = buildSegments(valle);
placeProps(segments, valle);
const sideOnProps = segments.flatMap((seg) => (seg.sprites ?? []).filter((sp) => sp.sideOn)); // drawn as walls, see drawSideOn
const pace = buildPaceMap(valle, segments);
const lapLength = valle.length_m;
const segLen = lapLength / segments.length;
const playerTeam = teams.teams.find((t) => t.drivers.includes('You')) ?? teams.teams[0];
const opponents = teams.teams.filter((t) => t !== playerTeam);

// Debug URL parameters: ?go=1 skips the start, ?ff=SECONDS fast-forwards with the player on
// autopilot, ?freeze=1 pauses after that, ?z=METERS puts the player at that z, ?auto=1 keeps the autopilot on.
// ?aero=1 holds the aero toggle on, ?boost=1 holds boost and throttle down (for screenshots).
const params = new URLSearchParams(window.location.search);
const debugAuto = params.has('ff') || params.get('auto') === '1';

const dbgAero = params.get('aero') === '1';
const dbgBoost = params.get('boost') === '1';

const input = createInput(window);
const aero = createAero();
const battery = createBattery();
const startSound = createStartSound();
const impactSound = createImpactSound();
let nowS = 0; // wall-clock seconds for meter flashing
let car = debugAuto ? createAiCar(playerTeam, 0) : createPlayerCar();
car.id = playerTeam.id;
const camera = { z: 0, x: 0, height: CONFIG.road.cameraHeight };
const backdrop = createBackdrop(valle.backdrop, valle.backdrop.parallax);
const start = createStart();

// Grid: slot order is the race order. The player takes playerSlot, opponents fill the rest in team order.
const aiCars = [];
const entries = [];
{
  let opp = 0;
  const total = opponents.length + 1;
  for (let slot = 0; slot < total; slot++) {
    if (slot === CONFIG.race.playerSlot) {
      entries.push({ id: car.id, name: 'You', team: playerTeam, isPlayer: true });
      const g = gridPosition(slot, lapLength);
      car.z = g.z;
      car.x = g.x;
    } else {
      const ai = createAiCar(opponents[opp], opp);
      const g = gridPosition(slot, lapLength);
      ai.z = g.z;
      ai.x = g.x;
      aiCars.push(ai);
      entries.push({ id: ai.id, name: ai.name, team: ai.team, isPlayer: false });
      opp++;
    }
  }
}
const race = createRace(entries, lapLength);
let allCars = [car, ...aiCars];
let playerFinishedAt = null; // race time when the player finished
let resultsShown = false;
const parked = new Set(); // ids of cars on cooldown autopilot

let paused = false;
let spritesReady = false;
let penaltyApplied = false;
let raceStarted = false;
let goTime = 0;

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

// Finished cars brake to a stop on the line. The player hands over to an autopilot.
function afterRaceUpdate() {
  const rs = race.state();
  for (const rc of rs.cars) {
    if (!rc.finished || parked.has(rc.id)) continue;
    parked.add(rc.id);
    if (rc.isPlayer) {
      playerFinishedAt = rs.time;
      if (!car.isAi) {
        const ai = createAiCar(playerTeam, 0);
        for (const k of ['z', 'x', 'speed', 'steer', 'hold', 'offTime', 'leftZ', 'spin', 'propCooldown']) ai[k] = car[k];
        ai.id = car.id;
        allCars = allCars.map((c) => (c === car ? ai : c));
        car = ai;
      }
      car.skill = CONFIG.race.cooldownSkill;
    } else {
      const ai = aiCars.find((a) => a.id === rc.id);
      if (ai) ai.skill = CONFIG.race.cooldownSkill;
    }
  }
  if (!resultsShown && isRaceOver(rs.cars, playerFinishedAt == null ? null : rs.time - playerFinishedAt)) resultsShown = true;
}

function step(dt, ctrl, canDrive) {
  start.update(dt, ctrl.throttle);
  const st = start.state();
  const go = st.phase === 'go';
  if (go && !raceStarted) {
    raceStarted = true;
    race.start();
  }
  if (raceStarted) goTime += dt;
  if (st.penalty > 0 && !penaltyApplied) {
    penaltyApplied = true;
    race.addPenalty(car.id, st.penalty);
  }

  startSound.update(st);

  const segment = findSegment(segments, car.z);
  const driving = go && playerFinishedAt == null && canDrive;
  const live = driving
    ? { ...ctrl, throttle: dbgBoost ? 1 : ctrl.throttle, aero: ctrl.aero || dbgAero, boost: ctrl.boost || dbgBoost }
    : { throttle: 0, brake: 0, steer: ctrl.steer, aero: false, boost: false };
  const me = race.state().cars.find((c) => c.isPlayer);
  aero.update(dt, { want: live.aero, inZone: segment.aeroZone, brake: live.brake });
  battery.update(dt, { brake: live.brake, throttle: car.isAi ? (go ? 1 : 0) : live.throttle, speed: car.speed, boost: live.boost, gapAhead: me?.gapAhead ?? null });
  if (debugAuto || car.isAi) {
    const ctx2 = { pace, cars: allCars };
    if (go) car.update(dt, segments, ctx2);
  } else {
    car.update(dt, live, segment, combineMods(aero.modifiers(), battery.modifiers()));
  }
  if (go) for (const ai of aiCars) ai.update(dt, segments, { pace, cars: allCars });

  impactSound.play(resolveCollisions(allCars.filter((c) => !parked.has(c.id)), segments, dt));
  for (const c of allCars) c.z = wrapLap(c.z);

  const positions = {};
  for (const c of allCars) positions[c.id] = { z: c.z, speed: c.speed };
  race.update(dt, positions);
  afterRaceUpdate();

  backdrop.update(segment.curve * (car.speed * dt) / CONFIG.road.segmentLength);
  camera.z = wrapLap(car.z - CONFIG.car.cameraLead);
  camera.x = car.x;
}

function update(dt) {
  input.update(dt);
  if (input.pressed('pause')) paused = !paused;
  if (paused) return;
  step(dt, input.state, true);
}

window.addEventListener('keydown', (e) => {
  startSound.unlock();
  impactSound.unlock();
  if (e.code === 'KeyR' && resultsShown) window.location.reload();
});

function drawText(lines, x, y, lineHeight, align = 'left') {
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  lines.forEach((line, i) => {
    ctx.fillStyle = CONFIG.hud.shadow;
    ctx.fillText(line, x + 1, y + i * lineHeight + 1);
    ctx.fillStyle = CONFIG.hud.color;
    ctx.fillText(line, x, y + i * lineHeight);
  });
}

function drawLights() {
  const st = start.state();
  if (st.phase === 'go') return;
  const { lightRadius, lightGap, lightTop, lightOn, lightOff } = CONFIG.hud;
  const n = CONFIG.start.lights;
  const span = n * lightRadius * 2 + (n - 1) * lightGap;
  const x0 = (viewport.width - span) / 2 + lightRadius;
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.arc(x0 + i * (lightRadius * 2 + lightGap), lightTop + lightRadius, lightRadius, 0, Math.PI * 2);
    ctx.fillStyle = i < st.lightsOn ? lightOn : lightOff;
    ctx.fill();
    ctx.strokeStyle = CONFIG.hud.shadow;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// The one place the full controls are listed. The meter hint under the meters repeats the aero and boost keys.
function controlsHint() {
  if (input.state.device === 'pad') {
    const l = CONFIG.input.pad.labels;
    return `${l.throttle} throttle · ${l.brake} brake · ${l.steer} steer · ${l.aero} aero · ${l.boost} boost · ${l.pause} pause`;
  }
  return '↑/W throttle · ↓/S brake · ←→ steer · Space aero · Shift boost · Esc pause';
}

function drawHud() {
  const { pad, fontSize, lineHeight, fontFamily, tableLineHeight } = CONFIG.hud;
  ctx.font = `${fontSize}px ${fontFamily}`;
  const rs = race.state();
  const me = rs.cars.find((c) => c.isPlayer);
  const kmh = Math.round(car.speed * 3.6);
  const gap = me.gapAhead == null ? 'Leader' : `+${me.gapAhead.toFixed(1)}s`;
  const lines = [
    `P${me.position}/${rs.cars.length}   Lap ${me.lap}/${rs.laps}`,
    `${kmh} km/h   Gap ${gap}`,
    `Last ${formatTime(me.lastLap)}   Best ${formatTime(me.bestLap)}`,
    paused ? 'Paused  Esc or P to resume' : controlsHint(),
  ];
  drawText(lines, pad, pad, lineHeight);

  const st = start.state();
  if (st.reaction != null && goTime < CONFIG.hud.reactionShowS) {
    drawText([`Reaction ${st.reaction.toFixed(3)}s`], viewport.width / 2, 70, lineHeight, 'center');
  }
  if (st.jumpStart) {
    drawText([`Jump start  +${st.penalty}s penalty`], viewport.width / 2, 92, lineHeight, 'center');
  }

  if (resultsShown) {
    const rows = race.results();
    const top = 130;
    ctx.fillStyle = 'rgba(13, 17, 23, 0.8)';
    ctx.fillRect(viewport.width / 2 - 260, top - 12, 520, (rows.length + 3) * tableLineHeight + 16);
    const out = ['Results'];
    for (const r of rows) {
      const time = r.finished ? formatTime(r.totalTime) : `${r.laps} laps`;
      const pen = r.penalty ? ` (+${r.penalty}s)` : '';
      out.push(`${r.position}. ${r.name.padEnd(10)} ${time}${pen}  best ${formatTime(r.bestLap)}${r.isPlayer ? '  <' : ''}`);
    }
    out.push('Press R to restart');
    ctx.font = `${fontSize}px monospace`;
    drawText(out, viewport.width / 2 - 244, top, tableLineHeight);
    ctx.font = `${fontSize}px ${fontFamily}`;
  }
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Screen position of a point on segment `seg` at z, interpolated between its near and far edges.
function projectOn(byIndex, seg, z) {
  const near = byIndex.get(seg.index);
  if (!near) return null;
  const far = byIndex.get((seg.index + 1) % segments.length) ?? near;
  const t = Math.min(1, Math.max(0, (z - seg.z) / segLen));
  return {
    screenX: lerp(near.screenX, far.screenX, t),
    screenY: lerp(near.screenY, far.screenY, t),
    screenW: lerp(near.screenW, far.screenW, t),
    scale: lerp(near.scale, far.scale, t),
    clipY: near.clipY,
  };
}

function drawCarSprite(frame, spot, color, flip) {
  const pixelsPerMeter = spot.scale * (viewport.width / 2);
  const height = (pixelsPerMeter * CONFIG.car.spriteWidth) / CONFIG.car.spriteAspect;
  const y = spot.screenY + height * CONFIG.car.groundLineOffsetRatio;
  drawSprite(ctx, frame, { x: spot.screenX, y, height, color, flip });
}

// Draw a stand or hoarding as a wall parallel to the road, facing it. Each strip is projected at its own
// depth, so the wall grows smoothly, stays on the ground and slides off the screen edge as it passes.
function drawSideOn(s, d, byIndex) {
  const cfg = CONFIG.props.sideOn;
  const halfW = viewport.width / 2;
  const farM = CONFIG.road.drawDistance * CONFIG.road.segmentLength;
  const planeX = s.offset - (s.side * s.depthM) / 2 / CONFIG.road.roadHalfWidth; // road-facing side
  const wallAt = (depth) => {
    const lane = projectAhead(segments, camera, viewport, depth);
    if (!lane) return null;
    return {
      x: lane.screenX + (planeX - camera.x) * lane.screenW,
      y: lane.screenY,
      h: s.heightM * s.scale * lane.scale * halfW,
    };
  };
  const mid = wallAt(Math.min(Math.max(d, cfg.nearM), farM));
  if (!mid) return;
  const lanePx = s.lengthM * s.scale * (mid.h / (s.heightM * s.scale));
  const count = Math.min(cfg.maxStrips, Math.max(1, Math.ceil(lanePx / cfg.stripPx)));
  const strips = sideOnStrips(d, s.lengthM * s.scale, s.side, count, cfg.nearM, farM);
  if (!strips.length) return;
  let prev = wallAt(strips[0].d0);
  if (!prev) return;
  const sprite = getSprite(s.name, { height: Math.min(Math.max(prev.h, 16), cfg.maxRasterPx) });
  if (!sprite) return;
  for (const st of strips) {
    const next = wallAt(st.d1);
    if (!prev || !next) break;
    const x0 = Math.min(prev.x, next.x);
    const x1 = Math.max(prev.x, next.x);
    const h = (prev.h + next.h) / 2;
    const y = (prev.y + next.y) / 2;
    if (x1 > 0 && x0 < viewport.width && h >= 1) {
      const seg = findSegment(segments, camera.z + (st.d0 + st.d1) / 2);
      const clipY = byIndex.get(seg.index)?.clipY ?? viewport.height;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, viewport.width, clipY);
      ctx.clip();
      // Shear the strip along the ground slope so the base and roof lines stay smooth, not stepped.
      const slope = x1 > x0 ? Math.abs(next.y - prev.y) / (x1 - x0) * Math.sign((next.y - prev.y) * (next.x - prev.x)) : 0;
      const xm = (x0 + x1) / 2;
      ctx.transform(1, slope, 0, 1, 0, -slope * xm);
      ctx.drawImage(sprite, st.u0 * sprite.width, 0, (st.u1 - st.u0) * sprite.width, sprite.height,
        x0, y - h, x1 - x0 + 0.75, h); // +0.75 px hides seams between strips
      ctx.restore();
    }
    prev = next;
  }
}

function drawScene(projected) {
  const byIndex = new Map();
  for (const p of projected) byIndex.set(p.segment.index, p);

  const items = [];
  const camZ = camera.z;
  const depthOf = (z) => (((z - camZ) % lapLength) + lapLength) % lapLength;

  for (const p of projected) {
    for (const s of p.segment.sprites ?? []) {
      if (s.sideOn) continue;
      items.push({ depth: depthOf(p.segment.z), kind: 'prop', p, s });
    }
  }
  const farM = CONFIG.road.drawDistance * CONFIG.road.segmentLength;
  for (const s of sideOnProps) {
    const d = ((((s.z - camZ + lapLength / 2) % lapLength) + lapLength) % lapLength) - lapLength / 2; // signed
    if (d + s.lengthM / 2 < CONFIG.props.sideOn.nearM || d - s.lengthM / 2 > farM) continue;
    items.push({ depth: Math.max(d, 0.01), kind: 'wall', s, d });
  }
  for (const ai of aiCars) {
    const d = depthOf(ai.z);
    if (d > lapLength / 2) continue; // behind the camera
    items.push({ depth: d, kind: 'ai', car: ai });
  }
  items.push({ depth: CONFIG.car.cameraLead, kind: 'player' });
  items.sort((a, b) => b.depth - a.depth);

  const halfW = viewport.width / 2;
  for (const it of items) {
    if (it.kind === 'wall') {
      drawSideOn(it.s, it.d, byIndex);
    } else if (it.kind === 'prop') {
      const { p, s } = it;
      const pxPerM = p.scale * halfW;
      const h = s.heightM * s.scale * pxPerM;
      if (h < 1) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, viewport.width, p.clipY);
      ctx.clip();
      drawSprite(ctx, s.name, {
        x: p.screenX + s.offset * p.screenW,
        y: p.screenY,
        height: h,
        flip: s.flip,
      });
      ctx.restore();
    } else if (it.kind === 'ai') {
      const ai = it.car;
      const seg = findSegment(segments, ai.z);
      let base = it.depth < CONFIG.race.nearDepthM ? null : projectOn(byIndex, seg, ai.z);
      let spot;
      if (base) {
        spot = { ...base, screenX: base.screenX + ai.x * base.screenW };
      } else {
        const lane = projectAhead(segments, camera, viewport, it.depth);
        if (!lane) continue;
        base = { clipY: viewport.height };
        spot = { ...lane, screenX: lane.screenX + (ai.x - camera.x) * lane.screenW };
      }
      const frame = spriteForSteer(ai.steer);
      const spinning = ai.spin > 0;
      if (spinning && Math.floor(ai.spin * 10) % 2 === 0) continue; // blink while spun
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, viewport.width, base.clipY);
      ctx.clip();
      drawCarSprite(frame.name, spot, ai.team.color, frame.flip);
      ctx.restore();
    } else {
      const spot = projectAhead(segments, camera, viewport, CONFIG.car.cameraLead);
      if (!spot) continue;
      if (car.spin > 0 && Math.floor(car.spin * 10) % 2 === 0) continue;
      const frame = spriteForSteer(car.steer, aero.state().open);
      drawCarSprite(frame.name, spot, playerTeam.color, frame.flip);
    }
  }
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
  const projected = renderRoad(ctx, segments, camera, viewport, BROADCAST, { skipSky: true });
  renderHaze(ctx, viewport, BROADCAST);
  drawScene(projected);
  drawLights();
  drawHud();
  nowS = performance.now() / 1000;
  drawMeters(ctx, viewport, BROADCAST, { aero: aero.state(), battery: battery.state(), device: input.state.device ?? 'keyboard' }, nowS);
}

function applyDebug() {
  if (params.has('ff')) {
    const secs = parseFloat(params.get('ff'));
    const stepS = CONFIG.loop.step;
    const none = { throttle: 0, brake: 0, steer: 0 };
    for (let t = 0; t < secs; t += stepS) step(stepS, none, true);
  }
  if (params.has('z')) {
    car.z = wrapLap(parseFloat(params.get('z')));
    camera.z = wrapLap(car.z - CONFIG.car.cameraLead);
  }
  if (params.get('go') === '1') {
    for (let i = 0; i < 2000 && start.state().phase !== 'go'; i++) step(CONFIG.loop.step, { throttle: 0, brake: 0, steer: 0 }, true);
  }
  if (params.get('freeze') === '1') paused = true;
}
applyDebug();

loadSprites(SPRITES)
  .then(() => {
    spritesReady = true;
  })
  .catch((err) => {
    console.error(err);
    spritesReady = true; // still drive; missing sprites draw nothing
  });

startLoop({ update, render });
