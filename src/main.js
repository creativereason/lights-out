// Boot: load Valle, sprites and input, then run the race weekend (T-108, M1; T-506, M5).
// Stages: quali -> grid -> race -> finish -> results. The stage code lives in one block (see "Weekend stages")
// so T-701 can swap it for createScreens().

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
import { drawHud } from './hud/hud.js';
import { formatTime } from './hud/format.js';
import { deriveEvents } from './hud/events.js';
import { createLowerThirds } from './hud/lowerthirds.js';
import { createStartSound } from './audio/startSound.js';
import { createImpactSound } from './audio/impactSound.js';
import { createStart } from './game/start.js';
import { placeProps, sideOnStrips } from './game/props.js';
import { createAiCar, buildPaceMap } from './game/ai.js';
import { createRace, gridPosition } from './game/race.js';
import { createFinish, isRaceOver } from './game/finish.js';
import { createWeekend, createQualifying, qualifyingStart } from './game/session.js';
import { resolveCollisions } from './game/collisions.js';
import { gridCardRows, resultsCardRows, drawGridCard, drawResultsCard } from './ui/cards.js';
import { drawChequeredFlag, drawSideCut, drawParcFerme } from './ui/finishScene.js';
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

// Debug URL parameters:
//   ?skipq=1 skips qualifying and the grid card (race at CONFIG.race.playerSlot). ?go=1 and ?ff= imply it.
//   ?ff=SECONDS fast-forwards the race with the player on autopilot. ?freeze=1 pauses after that.
//   ?z=METERS puts the player at that z. ?auto=1 keeps the player on autopilot. ?qff=SECONDS fast-forwards qualifying (use with ?auto=1).
//   ?stage=grid|flag|cut|parc|results jumps to that stage with the player on autopilot.
//   ?aero=1 holds the aero toggle on, ?boost=1 holds boost and throttle down (for screenshots).
const params = new URLSearchParams(window.location.search);
const dbgStage = params.get('stage');
const debugAuto = params.has('ff') || params.get('auto') === '1' || ['flag', 'cut', 'parc', 'results'].includes(dbgStage);
const dbgRace = params.get('skipq') === '1' || params.has('ff') || params.get('go') === '1' || ['flag', 'cut', 'parc', 'results'].includes(dbgStage);
const dbgAero = params.get('aero') === '1';
const dbgBoost = params.get('boost') === '1';

const input = createInput(window);
const startSound = createStartSound();
const impactSound = createImpactSound();
const weekend = createWeekend(teams.teams);
const camera = { z: 0, x: 0, height: CONFIG.road.cameraHeight };
const backdrop = createBackdrop(valle.backdrop, valle.backdrop.parallax);
let nowS = 0; // wall-clock seconds for meter flashing

// Per-session state. beginQuali() and buildRace() reset it.
let car = null;
let aiCars = [];
let allCars = [];
let aero = createAero();
let battery = createBattery();
let start = createStart();
let race = null;
let quali = null;
let finish = createFinish();
let lowerThirds = createLowerThirds();
let prevRace = null;
let resultsRows = null;
let playerFinishedAt = null; // race time when the player finished
let parked = new Set(); // ids of cars on cooldown autopilot
let penaltyApplied = false;
let raceStarted = false;
let goTime = 0;
let paused = false;
let spritesReady = false;

function wrapLap(z) {
  const m = z % lapLength;
  return m < 0 ? m + lapLength : m;
}

// ---- Weekend stages: 'quali' | 'grid' | 'race' | 'finish' | 'results' ----
let stage = 'quali';

function makeCar() {
  const c = debugAuto ? createAiCar(playerTeam, 0) : createPlayerCar();
  c.id = playerTeam.id;
  return c;
}

function resetSession() {
  aero = createAero();
  battery = createBattery();
  paused = false;
  prevRace = null;
  lowerThirds = createLowerThirds();
  finish = createFinish();
  resultsRows = null;
}

function beginQuali() {
  resetSession();
  car = makeCar();
  aiCars = [];
  allCars = [car];
  race = null;
  const s = qualifyingStart(lapLength);
  car.z = s.z;
  car.x = s.x;
  car.speed = s.speed;
  quali = createQualifying(lapLength);
  quali.start();
  stage = 'quali';
  syncCamera();
}

// Grid order without qualifying: opponents fill the slots around CONFIG.race.playerSlot in team order.
function defaultSlots() {
  const opponents = teams.teams.filter((t) => t !== playerTeam);
  const slots = [];
  let opp = 0;
  for (let slot = 0; slot < opponents.length + 1; slot++) {
    if (slot === CONFIG.race.playerSlot) slots.push({ id: playerTeam.id, name: 'You', team: playerTeam, isPlayer: true, opponentIndex: null, slot, time: null });
    else {
      slots.push({ id: opponents[opp].id, name: opponents[opp].drivers[0], team: opponents[opp], isPlayer: false, opponentIndex: opp, slot, time: null });
      opp++;
    }
  }
  return slots;
}

// Place every car on the grid and make a fresh race and start sequence.
function buildRace(slots) {
  resetSession();
  car = makeCar();
  aiCars = [];
  const entries = [];
  slots.forEach((row, slot) => {
    const g = gridPosition(slot, lapLength);
    if (row.isPlayer) {
      car.z = g.z;
      car.x = g.x;
      entries.push({ id: car.id, name: 'You', team: playerTeam, isPlayer: true });
    } else {
      const ai = createAiCar(row.team, row.opponentIndex);
      ai.z = g.z;
      ai.x = g.x;
      aiCars.push(ai);
      entries.push({ id: ai.id, name: ai.name, team: ai.team, isPlayer: false });
    }
  });
  allCars = [car, ...aiCars];
  race = createRace(entries, lapLength);
  start = createStart();
  startSound.update(start.state()); // re-arms the cues
  playerFinishedAt = null;
  parked = new Set();
  penaltyApplied = false;
  raceStarted = false;
  goTime = 0;
  syncCamera();
}

function gridSlots() {
  return weekend.grid() ?? defaultSlots();
}

function enterGrid() {
  buildRace(gridSlots());
  stage = 'grid';
}

function startRace() {
  if (!race) buildRace(gridSlots());
  stage = 'race';
}

function syncCamera() {
  camera.z = wrapLap(car.z - CONFIG.car.cameraLead);
  camera.x = car.x;
}

function withColor(rows) {
  return rows.map((r) => ({ ...r, color: r.team?.color ?? null }));
}

function playerRow() {
  return race.state().cars.find((c) => c.isPlayer);
}

// Finished cars brake to a stop on the line. A human player coasts with the finish brake instead (see stepWorld).
function afterRaceUpdate() {
  const rs = race.state();
  for (const rc of rs.cars) {
    if (!rc.finished || parked.has(rc.id)) continue;
    parked.add(rc.id);
    if (rc.isPlayer) {
      playerFinishedAt = rs.time;
      if (car.isAi) car.skill = CONFIG.race.cooldownSkill;
    } else {
      const ai = aiCars.find((a) => a.id === rc.id);
      if (ai) ai.skill = CONFIG.race.cooldownSkill;
    }
  }
  if (stage === 'race' && rs.phase === 'over') {
    finish.start(playerRow().position);
    stage = 'finish';
  }
}

function raceIsOver() {
  return isRaceOver(race.state().cars, playerFinishedAt == null ? null : race.state().time - playerFinishedAt);
}

// One physics step for the car(s). `live` is the control set for the player.
function driveCars(dt, live, go) {
  const segment = findSegment(segments, car.z);
  aero.update(dt, { want: live.aero, inZone: segment.aeroZone, brake: live.brake });
  const me = race?.state().cars.find((c) => c.isPlayer);
  battery.update(dt, { brake: live.brake, throttle: car.isAi ? (go ? 1 : 0) : live.throttle, speed: car.speed, boost: live.boost, gapAhead: me?.gapAhead ?? null });
  if (car.isAi) {
    if (go) car.update(dt, segments, { pace, cars: allCars });
  } else {
    car.update(dt, live, segment, combineMods(aero.modifiers(), battery.modifiers()));
  }
  if (go) for (const ai of aiCars) ai.update(dt, segments, { pace, cars: allCars });
  impactSound.play(resolveCollisions(allCars.filter((c) => !parked.has(c.id)), segments, dt));
  for (const c of allCars) c.z = wrapLap(c.z);
  backdrop.update(segment.curve * (car.speed * dt) / CONFIG.road.segmentLength);
  syncCamera();
}

function stepQuali(dt, ctrl, confirm) {
  const live = { ...ctrl, throttle: dbgBoost ? 1 : ctrl.throttle, aero: ctrl.aero || dbgAero, boost: ctrl.boost || dbgBoost };
  driveCars(dt, live, true);
  quali.update(dt, { z: car.z, speed: car.speed });
  if (confirm) quali.skip();
  const result = quali.result();
  if (result) {
    weekend.finishQualifying(result.playerTime);
    enterGrid();
  }
}

function stepRace(dt, ctrl) {
  const racing = stage === 'race';
  if (racing) start.update(dt, ctrl.throttle);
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

  let live;
  if (racing && go) live = { ...ctrl, throttle: dbgBoost ? 1 : ctrl.throttle, aero: ctrl.aero || dbgAero, boost: ctrl.boost || dbgBoost };
  else if (!racing) live = { throttle: 0, brake: CONFIG.finish.brakeInput, steer: ctrl.steer, aero: false, boost: false };
  else live = { throttle: 0, brake: 0, steer: ctrl.steer, aero: false, boost: false };
  driveCars(dt, live, go);

  const positions = {};
  for (const c of allCars) positions[c.id] = { z: c.z, speed: c.speed };
  race.update(dt, positions);
  const rs = race.state();
  for (const ev of deriveEvents(prevRace, rs, car.id)) lowerThirds.push(ev);
  prevRace = rs;
  lowerThirds.update(dt);
  afterRaceUpdate();
}

// Advance the weekend one fixed step. `confirm` is a fresh Enter press.
function tick(dt, ctrl, confirm) {
  switch (stage) {
    case 'quali':
      stepQuali(dt, ctrl, confirm);
      break;
    case 'grid':
      if (confirm) startRace();
      break;
    case 'race':
      stepRace(dt, ctrl);
      break;
    case 'finish':
      if (confirm) finish.skip();
      stepRace(dt, ctrl);
      finish.update(dt);
      if (finish.state().phase === 'done' && raceIsOver()) {
        resultsRows = resultsCardRows(withColor(race.results()));
        stage = 'results';
      }
      break;
    case 'results':
      if (confirm) {
        weekend.reset();
        beginQuali();
      }
      break;
    default:
  }
}

function update(dt) {
  input.update(dt);
  if (input.pressed('pause') && (stage === 'quali' || stage === 'race')) paused = !paused;
  if (paused) return;
  tick(dt, input.state, input.pressed('confirm'));
}

window.addEventListener('keydown', () => {
  startSound.unlock();
  impactSound.unlock();
});

// ---- Drawing ----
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

// The one place the full controls are listed. The meters carry no key hint of their own.
function controlsHint() {
  if (input.state.device === 'pad') {
    const l = CONFIG.input.pad.labels;
    return `${l.throttle} throttle · ${l.brake} brake · ${l.steer} steer · ${l.aero} aero · ${l.boost} boost · ${l.pause} pause`;
  }
  return '↑/W throttle · ↓/S brake · ←→ steer · Space aero · Shift boost · Esc pause';
}

function drawHintLine(text) {
  const w = CONFIG.weekend;
  ctx.save();
  ctx.font = `${w.hintSize}px ${BROADCAST.hud.fontFamily}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = BROADCAST.hud.shadow;
  ctx.fillText(text, w.hintLeft + 1, viewport.height - w.hintBottom + 1);
  ctx.fillStyle = BROADCAST.hud.textDim;
  ctx.fillText(text, w.hintLeft, viewport.height - w.hintBottom);
  ctx.restore();
}

function drawQualiBanner() {
  const h = BROADCAST.hud;
  const w = CONFIG.weekend;
  const qs = quali.state();
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const line1 = qs.phase === 'timed' ? `Lap ${formatTime(qs.lapTime)}` : 'Out lap: cross the line to start your timed lap';
  const line2 = `Session ${mmss(qs.timeLeft)} left · Enter to skip (no time)`;
  const bw = w.qualiBannerW;
  const bh = w.qualiBannerH;
  const bx = (viewport.width - bw) / 2;
  ctx.save();
  ctx.fillStyle = h.panel;
  ctx.fillRect(bx, w.qualiBannerY, bw, bh);
  ctx.fillStyle = h.accent;
  ctx.fillRect(bx, w.qualiBannerY, 4, bh);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = h.text;
  ctx.font = `700 ${w.qualiTitleSize}px ${h.fontFamily}`;
  ctx.fillText('QUALIFYING', viewport.width / 2, w.qualiBannerY + 28);
  ctx.font = `${w.qualiTextSize}px ${h.numberFamily}`;
  ctx.fillText(line1, viewport.width / 2, w.qualiBannerY + 52);
  ctx.fillStyle = h.textDim;
  ctx.fillText(line2, viewport.width / 2, w.qualiBannerY + 70);
  ctx.restore();
}

function drawBroadcastHud() {
  const rs = race ? race.state() : null;
  const me = rs?.cars.find((c) => c.isPlayer);
  const racing = stage === 'race' || stage === 'finish' || stage === 'results';
  const qs = quali?.state();
  drawHud(ctx, viewport, BROADCAST, {
    race: rs,
    playerId: car.id,
    start: start.state(),
    aero: aero.state(),
    battery: battery.state(),
    device: input.state.device ?? 'keyboard',
    lowerThird: racing ? lowerThirds.current() : null,
    speed: car.speed * 3.6,
    lapTime: stage === 'quali' ? qs.lapTime : me?.lapTime ?? null,
    showTower: racing,
    showLights: stage === 'race' && start.state().phase !== 'go',
  }, nowS);
  const st = start.state();
  const lh = CONFIG.hud.lineHeight;
  ctx.font = `${CONFIG.hud.fontSize}px ${CONFIG.hud.fontFamily}`;
  if (stage === 'race' && st.reaction != null && goTime < CONFIG.hud.reactionShowS) {
    drawText([`Reaction ${st.reaction.toFixed(3)}s`], viewport.width / 2, 86, lh, 'center');
  }
  if (stage === 'race' && st.jumpStart) {
    drawText([`Jump start  +${st.penalty}s penalty`], viewport.width / 2, 108, lh, 'center');
  }
  if (stage === 'quali') drawQualiBanner();
  drawHintLine(paused ? 'Paused  Esc or P to resume' : stage === 'finish' || stage === 'results' ? 'Enter to skip' : controlsHint());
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

function drawWorld() {
  renderSky(ctx, viewport, BROADCAST);
  backdrop.draw(ctx, viewport, horizonY(viewport));
  const projected = renderRoad(ctx, segments, camera, viewport, BROADCAST, { skipSky: true });
  renderHaze(ctx, viewport, BROADCAST);
  drawScene(projected);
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
  nowS = performance.now() / 1000;
  const w = CONFIG.weekend;
  const fs = finish.state();
  if (stage === 'finish' && fs.phase === 'cut') {
    drawSideCut(ctx, viewport, BROADCAST, fs.progress, { color: playerTeam.color, open: aero.state().open });
    return;
  }
  if (stage === 'finish' && fs.phase === 'parc') {
    const me = race.results().find((r) => r.isPlayer);
    drawParcFerme(ctx, viewport, BROADCAST, fs.progress, {
      position: fs.position, name: playerTeam.name, time: me?.finished ? formatTime(me.totalTime) : '--:--.---', color: playerTeam.color,
    });
    return;
  }
  drawWorld();
  if (stage !== 'grid' && stage !== 'results') drawBroadcastHud();
  if (stage === 'finish' && fs.phase === 'flag') drawChequeredFlag(ctx, viewport, BROADCAST, fs.progress);
  if (stage === 'grid') {
    const rows = gridCardRows(withColor(gridSlots()));
    const slot = weekend.playerSlot() ?? CONFIG.race.playerSlot;
    const mine = weekend.grid()?.[slot]?.time;
    const info = mine == null ? 'No qualifying time' : `Your lap ${formatTime(mine)}`;
    drawGridCard(ctx, viewport, BROADCAST, rows, { title: w.gridTitle, hint: `${info} · starting P${slot + 1} · ${w.gridHint}` });
  }
  if (stage === 'results' && resultsRows) drawResultsCard(ctx, viewport, BROADCAST, resultsRows, { title: w.resultsTitle, hint: w.resultsHint });
}

function applyDebug() {
  const stepS = CONFIG.loop.step;
  const none = { throttle: 0, brake: 0, steer: 0 };
  const w = CONFIG.weekend;
  if (dbgStage === 'grid') {
    weekend.finishQualifying(CONFIG.session.referenceLapS + w.debugQualiOffsetS);
    enterGrid();
  } else if (dbgRace) {
    buildRace(defaultSlots());
    startRace();
  } else {
    beginQuali();
  }
  if (params.has('qff') && stage === 'quali') {
    const secs = parseFloat(params.get('qff'));
    for (let t = 0; t < secs && stage === 'quali'; t += stepS) tick(stepS, none, false);
  }
  if (params.has('ff')) {
    const secs = parseFloat(params.get('ff'));
    for (let t = 0; t < secs; t += stepS) tick(stepS, none, false);
  }
  if (params.has('z')) {
    car.z = wrapLap(parseFloat(params.get('z')));
    syncCamera();
  }
  if (params.get('go') === '1') {
    for (let i = 0; i < 2000 && start.state().phase !== 'go'; i++) tick(stepS, none, false);
  }
  if (['flag', 'cut', 'parc', 'results'].includes(dbgStage)) {
    // Run the race on autopilot until the player finishes, then land in the requested finish phase.
    const maxSteps = Math.round(w.debugMaxRaceS / stepS);
    for (let i = 0; i < maxSteps && stage === 'race'; i++) tick(stepS, none, false);
    if (dbgStage === 'results') finish.skip();
    for (let i = 0; i < maxSteps && stage === 'finish'; i++) {
      const fs = finish.state();
      if (dbgStage === fs.phase && fs.phaseT >= w.debugAfterPhaseS) break;
      tick(stepS, none, false);
    }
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
