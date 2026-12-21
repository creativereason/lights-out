// Boot: load Valle, sprites and input, then run the race weekend (T-108, M1; T-506, M5).
// Screens (ui/screens.js): title -> quali -> grid -> race -> finish -> results, with controls, settings and pause overlays.

import { CONFIG } from './config.js';
import valle from './data/tracks/valle.json';
import teams from './data/teams.json';
import { createInput } from './input/input.js';
import { createTouch, touchLayout, readTouch } from './input/touch.js';
import { startLoop } from './engine/loop.js';
import { buildSegments, findSegment, projectAhead, renderRoad, renderSky, renderHaze, horizonY } from './engine/road.js';
import { loadSprites, drawSprite, spriteCacheSize, prewarmPlan, createPrewarmer } from './engine/sprites.js';
import { SPRITES } from './engine/manifest.js';
import { createBackdrop } from './engine/backdrop.js';
import { createPlayerCar, spriteForSteer, combineMods } from './game/car.js';
import { createAero } from './game/aero.js';
import { createBattery } from './game/battery.js';
import { createTyres } from './game/tyres.js';
import { createPitLane } from './game/pit.js';
import { drawHud } from './hud/hud.js';
import { formatTime } from './hud/format.js';
import { deriveEvents } from './hud/events.js';
import { createLowerThirds } from './hud/lowerthirds.js';
import { createStartSound } from './audio/startSound.js';
import { createImpactSound } from './audio/impactSound.js';
import { createEngineSound, crowdLevel, nearestSpriteTable } from './audio/engineSound.js';
import { createCrowdSound } from './audio/crowdSound.js';
import { createMusic, celebrationFor } from './audio/music.js';
import { createRoadSound, crestFor, slopeOf, nearestCar } from './audio/roadSound.js';
import { sharedAudioContext } from './audio/audioContext.js';
import { createSquealSound } from './audio/squealSound.js';
import { brakeCue } from './game/brakeCue.js';
import { drawBrakeCue, cueAlpha } from './hud/brakeCue.js';
import { createStart } from './game/start.js';
import { placeProps } from './game/props.js';
import { drawSideOn } from './engine/sideOn.js';
import { createAiCar, buildPaceMap } from './game/ai.js';
import { createRace, gridPosition } from './game/race.js';
import { createFinish, isRaceOver } from './game/finish.js';
import { createRecorder, ghostAt, loadGhost, saveIfBest } from './game/ghost.js';
import { createWeekend, createQualifying, qualifyingStart } from './game/session.js';
import { resolveCollisions } from './game/collisions.js';
import { gridCardRows, resultsCardRows, drawGridCard, drawResultsCard } from './ui/cards.js';
import { drawChequeredFlag, drawSideCut, drawParcFerme } from './ui/finishScene.js';
import { BROADCAST } from './theme/broadcast.js';
import { createScreens } from './ui/screens.js';
import { createMenu } from './ui/screens.js';
import { loadSettings, saveSettings, aiConfigFor, playerConfigFor, settingsMenu, settingsFromMenu, drawSettings, settingsTap } from './ui/settings.js';
import { drawTitle, titleRowRects, rowIndexAt } from './ui/title.js';
import { drawTouchOverlay, drawBackButton, drawPauseButtons, pauseQuitRect, pauseSoundRect, touchHintAlpha, touchBackRect, pointInRect, qualiBannerRect } from './ui/touchOverlay.js';
import { controlsRows, drawControlsScreen } from './ui/controls.js';
import { COARSE_QUERY, PORTRAIT_QUERY, mediaMatches, pixelRatioFor, needsHomeScreenTip, enterFullscreen } from './mobile.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CONFIG.render.width;
canvas.height = CONFIG.render.height;
// Phones and tablets rasterize sprites at the lower touch ratio. sprites.js reads CONFIG.render at draw time (T-206).
CONFIG.render.pixelRatio = pixelRatioFor(mediaMatches(COARSE_QUERY), CONFIG.render);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

const viewport = { width: CONFIG.render.width, height: CONFIG.render.height };
const segments = buildSegments(valle);
placeProps(segments, valle);
const sideOnProps = segments.flatMap((seg) => (seg.sprites ?? []).filter((sp) => sp.sideOn)); // drawn as walls, see drawSideOn
let pace = buildPaceMap(valle, segments);
const lapLength = valle.length_m;
const segLen = lapLength / segments.length;
const playerTeam = teams.teams.find((t) => t.drivers.includes('You')) ?? teams.teams[0];

// Debug URL parameters:
//   ?skipq=1 skips qualifying and the grid card (race at CONFIG.race.playerSlot). ?go=1 and ?ff= imply it.
//   ?ff=SECONDS fast-forwards the race with the player on autopilot. ?freeze=1 pauses after that.
//   ?z=METERS puts the player at that z. ?auto=1 keeps the player on autopilot. ?qff=SECONDS fast-forwards qualifying (use with ?auto=1).
//   ?stage=grid|flag|cut|parc|results jumps to that stage with the player on autopilot.
//   ?noghost=1 hides the best-lap ghost in qualifying (T-603).
//   ?aero=1 holds the aero toggle on, ?boost=1 holds boost and throttle down (for screenshots).
//   ?wear=0..1 sets the player's race tyre wear at the start (T-601).
//   ?pit=1 starts the race (after lights out) with the player in the pit lane under the limiter, past the boxes; ?pit=box stopped at
//   its box; ?pit=exit just past the exit limiter line, after a stop (T-601). Implies ?skipq=1&go=1.
const params = new URLSearchParams(window.location.search);
const dbgStage = params.get('stage');
const debugAuto = params.has('ff') || params.get('auto') === '1' || ['flag', 'cut', 'parc', 'results'].includes(dbgStage);
const dbgPit = params.get('pit');
const dbgRace = params.get('skipq') === '1' || params.has('ff') || params.get('go') === '1' || dbgPit != null || ['flag', 'cut', 'parc', 'results'].includes(dbgStage);
const dbgNoGhost = params.get('noghost') === '1';
const dbgAero = params.get('aero') === '1';
const dbgBoost = params.get('boost') === '1';
const dbgWear = params.has('wear') ? parseFloat(params.get('wear')) : null;
const dbgSlide = params.has('slide') ? parseFloat(params.get('slide')) : null; // T-322: hold car.slide for the slide cues (visual and audio only)
const dbgSpeed = params.has('speed') ? parseFloat(params.get('speed')) / 3.6 : null; // T-322: start speed in km/h, with ?z=
const dbgHold = params.get('hold') === '1' && params.has('z'); // T-322: pin the player at ?z= (and ?speed=) for HUD screenshots
const dbgPin = { z: null, x: 0, speed: 0 };

// Any debug parameter bypasses the title screen. ?title=1 forces it.
const DEBUG_KEYS = ['stage', 'skipq', 'ff', 'go', 'z', 'auto', 'qff', 'noghost', 'aero', 'boost', 'freeze', 'wear', 'pit', 'slide', 'speed'];
const bypassTitle = DEBUG_KEYS.some((k) => params.has(k)) && params.get('title') !== '1';
const initialScreen = !bypassTitle ? 'title' : dbgStage === 'grid' ? 'grid' : dbgRace ? 'race' : 'quali';
const screens = createScreens(initialScreen);
const screenName = () => screens.state().screen;
const overlayName = () => screens.state().overlay;
const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();
let settings = loadSettings(storage);
let aiCfg = aiConfigFor(settings);
let playerCfg = playerConfigFor(settings); // T-323: refreshed with every new player car
let settingsMenuModel = null;
const titleMenu = createMenu([
  { id: 'race', label: 'Race', kind: 'action' },
  { id: 'settings', label: 'Settings', kind: 'action' },
  { id: 'controls', label: 'Controls', kind: 'action' },
]);

const touch = createTouch(canvas);
const touchZones = touchLayout(viewport);
const input = createInput(window, CONFIG.input, undefined, touch);
const audioContext = sharedAudioContext(); // one context for every sound module
const startSound = createStartSound(CONFIG.audio, audioContext);
const impactSound = createImpactSound(CONFIG.audio, audioContext);
const engineSound = createEngineSound(CONFIG.audio, audioContext);
const roadSound = createRoadSound(CONFIG.audio, audioContext); // road texture, crests, passing-car voice (T-320)
const crowdSound = createCrowdSound(CONFIG.audio, audioContext); // swells, horns, claps, event cheers, finish roar (T-321)
const music = createMusic(CONFIG.audio, audioContext); // victory fanfare and tune (T-321)
const squealSound = createSquealSound(CONFIG.audio, audioContext); // tyre squeal and the brake cue beep (T-322)
const grandstands = nearestSpriteTable(segments, segLen); // per segment: distance and side of the nearest stand, computed once (T-602, T-321)
const grandstandDistance = grandstands.distance;
let prevStartPhase = 'idle';
function applySound() {
  startSound.setMuted(!settings.sound);
  impactSound.setMuted(!settings.sound);
  engineSound.setMuted(!settings.sound);
  roadSound.setMuted(!settings.sound);
  crowdSound.setMuted(!settings.sound);
  music.setMuted(!settings.sound);
  squealSound.setMuted(!settings.sound);
}

// Pause overlay toggle (T-324). Saved, so it matches the Sound row in Settings.
function toggleSound() {
  settings = { ...settings, sound: !settings.sound };
  saveSettings(storage, settings);
  applySound();
}

// T-321: crowd level and stand side at the player, from the per-segment table.
function crowdAtPlayer() {
  const i = findSegment(segments, car.z).index;
  return { level: crowdLevel(grandstandDistance[i]), side: grandstands.side[i] };
}

// T-321: the finish line. Cheer, then a roar and a tune for a win, applause for the rest.
function startCelebration(position) {
  const c = celebrationFor(position);
  if (c.cheer) crowdSound.cheer('finish');
  crowdSound.setCelebration(c.crowd);
  if (c.music) music.play(c.music);
}

function stopCelebration() {
  crowdSound.setCelebration(null);
  music.stop();
}
// Once per rendered frame. Sound runs in quali and race only; pause, title, finish and results fade it out.
function updateEngineSound() {
  const { screen, overlay } = screens.state();
  const active = (screen === 'quali' || screen === 'race') && overlay === null;
  const phase = screen === 'race' ? start.state().phase : 'go';
  const aeroOpen = playerAero().state().open;
  const seg = findSegment(segments, car.z);
  const next = segments[(seg.index + 1) % segments.length];
  const crest = crestFor(slopeOf(seg, segLen), slopeOf(next, segLen), segLen, car.speed);
  const duck = phase === 'lights' || phase === 'hold';
  roadSound.update({
    speed: car.speed,
    maxSpeed: CONFIG.car.maxSpeed,
    surface: car.surface,
    crest,
    other: active ? nearestCar(car, aiCars, lapLength) : null,
    duck,
    active,
  });
  engineSound.update({
    crest,
    steer: input.state.steer,
    speed: car.speed,
    maxSpeed: CONFIG.car.maxSpeed,
    throttle: input.state.throttle,
    boost: input.state.boost,
    open: Boolean(aeroOpen),
    crowd: crowdAtPlayer().level,
    duck: phase === 'lights' || phase === 'hold',
    active,
  });
  squealSound.update({ active, slide: car.slide, speed: car.speed, surface: car.surface }); // T-322
  const near = crowdAtPlayer();
  crowdSound.update({ active, paused: overlay !== null, crowd: near.level, side: near.side });
  music.update({ paused: overlay !== null });
}
applySound();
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
let ghostRecorder = null;
let ghostLap = null; // stored best qualifying lap on this track (T-603)
let ghostPose = null; // ghost state this frame, or null
let finish = createFinish();
let pitLane = null; // pit limiter and stops for the race (T-601); null in qualifying
let lowerThirds = createLowerThirds();
let prevRace = null;
let resultsRows = null;
let playerFinishedAt = null; // race time when the player finished
let parked = new Set(); // ids of cars on cooldown autopilot
let penaltyApplied = false;
let raceStarted = false;
let goTime = 0;
let spritesReady = false;

function wrapLap(z) {
  const m = z % lapLength;
  return m < 0 ? m + lapLength : m;
}

// ---- Weekend stages live in `screens` ----

function makeCar() {
  playerCfg = playerConfigFor(debugAuto ? null : settings); // the autopilot drives the base car
  const c = debugAuto ? createAiCar(playerTeam, 0, aiCfg) : createPlayerCar(playerCfg.car);
  c.id = playerTeam.id;
  return c;
}

// On ?auto=1 the player car is an AI car with its own aero and battery; the HUD and sprites read those.
function playerAero() {
  return car.aero ?? aero;
}

function playerBattery() {
  return car.battery ?? battery;
}

function resetSession() {
  stopCelebration();
  aero = createAero();
  battery = createBattery();
  input.endBoost();
  prevRace = null;
  lowerThirds = createLowerThirds();
  finish = createFinish();
  resultsRows = null;
}

let touchHintT = 0; // seconds of play since the session or race began; the touch hint fades with it (T-318)

function beginQuali() {
  resetSession();
  touchHintT = 0;
  car = makeCar();
  car.tyres = createTyres(); // qualifying: fresh tyres, wear off (T-601)
  pitLane = null;
  aiCars = [];
  allCars = [car];
  race = null;
  const s = qualifyingStart(lapLength);
  car.z = s.z;
  car.x = s.x;
  car.speed = s.speed;
  quali = createQualifying(lapLength);
  quali.start();
  ghostRecorder = createRecorder(CONFIG.ghost, lapLength);
  ghostRecorder.start();
  ghostLap = dbgNoGhost ? null : loadGhost(storage, valle.id + playerCfg.ghostSuffix);
  ghostPose = null;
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
  aiCfg = aiConfigFor(settings);
  pace = buildPaceMap(valle, segments, aiCfg);
  const entries = [];
  slots.forEach((row, slot) => {
    const g = gridPosition(slot, lapLength);
    if (row.isPlayer) {
      car.z = g.z;
      car.x = g.x;
      entries.push({ id: car.id, name: 'You', team: playerTeam, isPlayer: true });
    } else {
      const ai = createAiCar(row.team, row.opponentIndex, aiCfg);
      ai.z = g.z;
      ai.x = g.x;
      aiCars.push(ai);
      entries.push({ id: ai.id, name: ai.name, team: ai.team, isPlayer: false });
    }
  });
  allCars = [car, ...aiCars];
  // Tyres (T-601): every car starts the race on fresh tyres; the wear rate comes from the lap count.
  for (const c of allCars) c.tyres = createTyres({ ...(c === car ? playerCfg.tyres : null), laps: settings.laps, lapLength });
  if (dbgWear != null) car.tyres.setWear(dbgWear);
  pitLane = createPitLane(valle, segments, teams.teams);
  for (const c of allCars) pitLane.attach(c);
  race = createRace(entries, lapLength, { ...CONFIG.race, laps: settings.laps });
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
  screens.send('qualiDone');
}

function startRace() {
  if (!race) buildRace(gridSlots());
  touchHintT = 0;
  screens.send('go');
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
  if (screenName() === 'race' && rs.phase === 'over') {
    finish.start(playerRow().position);
    startCelebration(playerRow().position);
    screens.send('raceOver');
  }
}

function raceIsOver() {
  return isRaceOver(race.state().cars, playerFinishedAt == null ? null : race.state().time - playerFinishedAt);
}

// One physics step for the car(s). `live` is the control set for the player.
function driveCars(dt, live, go) {
  const segment = findSegment(segments, car.z);
  aero.update(dt, { want: live.aero, inZone: segment.aeroZone, brake: live.brake });
  const rs = race?.state();
  const me = rs?.cars.find((c) => c.isPlayer);
  battery.update(dt, { brake: live.brake, throttle: car.isAi ? (go ? 1 : 0) : live.throttle, speed: car.speed, boost: live.boost, gapAhead: me?.gapAhead ?? null });
  if (battery.state().empty) input.endBoost(); // a tapped boost stops with the charge and does not restart by itself (T-325)
  // AI pit strategy reads race distance and laps (T-601).
  const raceCtx = rs ? { laps: rs.laps, distance: (id) => rs.cars.find((c) => c.id === id)?.distance ?? null } : null;
  const aiCtx = { pace, cars: allCars, race: raceCtx };
  if (car.isAi) {
    if (go) car.update(dt, segments, aiCtx);
  } else {
    car.update(dt, live, segment, combineMods(aero.modifiers(), battery.modifiers()));
  }
  if (go) for (const ai of aiCars) ai.update(dt, segments, aiCtx);
  impactSound.play(resolveCollisions(allCars.filter((c) => !parked.has(c.id)), segments, dt));
  if (car.wallHit) impactSound.play([{ type: 'prop', car, spun: false }]); // pit wall contact (T-601), player only
  for (const c of allCars) c.z = wrapLap(c.z);
  pitLane?.update(allCars, dt); // limiter, box stop, fresh tyres (T-601)
  backdrop.update(segment.curve * (car.speed * dt) / CONFIG.road.segmentLength);
  if (dbgHold && dbgPin.z != null) {
    car.z = dbgPin.z;
    car.x = dbgPin.x;
    car.speed = dbgPin.speed;
  }
  if (dbgSlide != null) {
    car.slide = dbgSlide;
    car.sliding = dbgSlide > 0;
  }
  syncCamera();
}

function stepQuali(dt, ctrl, confirm) {
  const live = { ...ctrl, throttle: dbgBoost ? 1 : ctrl.throttle, aero: ctrl.aero || dbgAero, boost: ctrl.boost || dbgBoost };
  driveCars(dt, live, true);
  quali.update(dt, { z: car.z, speed: car.speed });
  if (confirm) quali.skip();
  const qs = quali.state();
  if (qs.phase === 'timed' || (qs.phase === 'done' && qs.lapTime != null)) {
    ghostRecorder.sample(qs.lapTime, wrapLap(car.z), car.x, car.steer, playerAero().state().open);
  } else if (qs.phase === 'out') {
    ghostRecorder.start(); // a reset restarts the timed lap, so drop what was recorded
  }
  ghostPose = ghostLap && qs.phase === 'timed' ? ghostAt(ghostLap, qs.lapTime) : null;
  const result = quali.result();
  if (result) {
    if (result.playerTime != null && !debugAuto) saveIfBest(storage, valle.id + playerCfg.ghostSuffix, ghostRecorder.lap()); // autopilot laps are not yours
    weekend.finishQualifying(result.playerTime, aiConfigFor(settings));
    enterGrid();
  }
}

function stepRace(dt, ctrl) {
  const racing = screenName() === 'race';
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
  if (racing && go && prevStartPhase !== 'go') crowdSound.cheer('go'); // lights out
  prevStartPhase = st.phase;

  let live;
  if (racing && go) live = { ...ctrl, throttle: dbgBoost ? 1 : ctrl.throttle, aero: ctrl.aero || dbgAero, boost: ctrl.boost || dbgBoost };
  else if (!racing) live = { throttle: 0, brake: CONFIG.finish.brakeInput, steer: ctrl.steer, aero: false, boost: false };
  else live = { throttle: 0, brake: 0, steer: ctrl.steer, aero: false, boost: false };
  driveCars(dt, live, go);

  const positions = {};
  for (const c of allCars) positions[c.id] = { z: c.z, speed: c.speed, inPit: c.inPit, pitStops: c.pit?.stops ?? 0 };
  race.update(dt, positions);
  const rs = race.state();
  for (const ev of deriveEvents(prevRace, rs, car.id)) {
    lowerThirds.push(ev);
    if (ev.kind === 'overtake') {
      const near = crowdAtPlayer();
      if (near.level > CONFIG.audio.crowdLife.overtakeCrowdMin) crowdSound.cheer('overtake', near.side * 0.6);
    }
  }
  prevRace = rs;
  lowerThirds.update(dt);
  afterRaceUpdate();
}

// Enter on the finish: end the sequence and run the rest of the field to the flag at once, so the
// results show now instead of after the last car (up to finishTimeoutS later).
function skipFinish(dt, ctrl) {
  finish.skip();
  const maxSteps = Math.ceil(CONFIG.race.finishTimeoutS / dt) + 1;
  for (let i = 0; i < maxSteps && !raceIsOver(); i++) stepRace(dt, ctrl);
}

// Advance the weekend one fixed step. `confirm` is a fresh Enter press.
function tick(dt, ctrl, confirm) {
  switch (screenName()) {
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
      if (confirm) skipFinish(dt, ctrl);
      stepRace(dt, ctrl);
      finish.update(dt);
      if (finish.state().phase === 'done' && raceIsOver()) {
        resultsRows = resultsCardRows(withColor(race.results()));
        screens.send('finishDone');
      }
      break;
    case 'results':
      if (confirm) {
        weekend.reset();
        screens.send('restart');
        beginQuali();
      }
      break;
    default:
  }
}

function menuInput(menu) {
  if (input.pressed('up')) menu.move(-1);
  if (input.pressed('down')) menu.move(1);
  if (input.pressed('left')) menu.change(-1);
  if (input.pressed('right')) menu.change(1);
}

function closeSettings() {
  settings = settingsFromMenu(settingsMenuModel);
  saveSettings(storage, settings);
  applySound();
  screens.send('back');
}

// Ends the session behind the pause overlay and shows the title with a fresh cruising car (T-318).
function quitToTitle() {
  if (!screens.send('quit')) return;
  resetSession();
  car = makeCar();
  aiCars = [];
  allCars = [car];
  race = null;
  quali = null;
  ghostRecorder = null;
  ghostPose = null;
  car.z = wrapLap(camera.z + CONFIG.car.cameraLead);
}

function startFromTitle() {
  weekend.reset();
  screens.send('start');
  beginQuali();
}

function openSettings() {
  settingsMenuModel = settingsMenu(settings);
  screens.send('openSettings');
}

function activateTitleRow() {
  const id = titleMenu.activate();
  if (id === 'race') startFromTitle();
  else if (id === 'settings') openSettings();
  else if (id === 'controls') screens.send('openControls');
}

const inDrivingZone = (t) => Object.values(touchZones).some((r) => pointInRect(r, t.x, t.y));

function update(dt) {
  input.update(dt, screens.isPlaying());
  updateTip();
  // Drain taps every frame so old ones never pile up. Only a touch device acts on them.
  const allTaps = touch.taps();
  const taps = input.state.device === 'touch' ? allTaps : [];
  const { screen, overlay } = screens.state();
  if (overlay === 'settings') {
    menuInput(settingsMenuModel);
    for (const t of taps) {
      if (pointInRect(touchBackRect(viewport), t.x, t.y)) {
        closeSettings();
        return;
      }
      const hit = settingsTap(viewport, settingsMenuModel, t);
      if (hit.index < 0) continue;
      settingsMenuModel.index = hit.index;
      if (hit.back) {
        closeSettings();
        return;
      }
      if (hit.delta) settingsMenuModel.change(hit.delta);
    }
    settings = settingsFromMenu(settingsMenuModel);
    applySound();
    if (input.pressed('back') || input.pressed('pause') || (input.pressed('confirm') && settingsMenuModel.activate() === 'back')) closeSettings();
    return;
  }
  if (overlay === 'controls') {
    if (taps.length > 0 || ['back', 'controls', 'pause', 'confirm'].some((a) => input.pressed(a))) screens.send('back');
    return;
  }
  if (overlay === 'pause') {
    // Held upright: the rotate overlay covers the game, so nothing may resume behind it (T-206).
    if (portraitNow) return;
    // Quit to title: Q, the pad's Back button, or a tap on the button (T-318).
    const quitRect = pauseQuitRect(viewport);
    if (input.pressed('quit') || (input.state.device === 'pad' && input.pressed('controls')) || taps.some((t) => pointInRect(quitRect, t.x, t.y))) {
      quitToTitle();
      return;
    }
    // Sound on or off without leaving the pause: M, the pad's left or right, or a tap on the button (T-324).
    const soundRect = pauseSoundRect(viewport);
    const padSound = input.state.device === 'pad' && (input.pressed('left') || input.pressed('right'));
    if (input.pressed('sound') || padSound || taps.some((t) => pointInRect(soundRect, t.x, t.y))) {
      toggleSound();
      return;
    }
    // The touch that opened the pause overlay ends on the pause button; that release must not resume.
    const resumeTap = taps.some((t) => !pointInRect(touchZones.pause, t.x, t.y));
    if (resumeTap || input.pressed('pause') || input.pressed('confirm') || input.pressed('back')) screens.send('pause');
    return;
  }
  if (screen === 'title') {
    camera.z = wrapLap(camera.z + CONFIG.screens.cruiseMps * dt);
    car.z = wrapLap(camera.z + CONFIG.car.cameraLead);
    backdrop.update(findSegment(segments, camera.z).curve * (CONFIG.screens.cruiseMps * dt) / CONFIG.road.segmentLength);
    menuInput(titleMenu);
    if (input.pressed('controls')) screens.send('openControls');
    const rowTap = taps.map((t) => rowIndexAt(titleRowRects(viewport, titleMenu), t.x, t.y)).find((i) => i >= 0);
    if (rowTap !== undefined) {
      titleMenu.index = rowTap;
      activateTitleRow();
    } else if (input.pressed('confirm')) {
      activateTitleRow();
    }
    return;
  }
  if (screen === 'quali' || screen === 'race') {
    if (input.pressed('pause')) {
      screens.send('pause');
      return;
    }
    if (input.pressed('controls')) {
      screens.send('openControls');
      return;
    }
  }
  // Touch: tap anywhere to confirm on grid and results, anywhere outside the driving zones to skip the finish.
  // On results, the back button goes to the title.
  const backTap = screen === 'results' && taps.some((t) => pointInRect(touchBackRect(viewport), t.x, t.y));
  const confirmTap = taps.some((t) => (screen === 'grid' || screen === 'results' ? !pointInRect(touchBackRect(viewport), t.x, t.y) : screen === 'finish' && !inDrivingZone(t)));
  const bannerTap = screen === 'quali' && taps.some((t) => pointInRect(qualiBannerRect(viewport), t.x, t.y));
  const confirm = input.pressed('confirm') || confirmTap || bannerTap;
  if (screen === 'finish' && input.pressed('back')) finish.skip();
  if (screen === 'results' && (input.pressed('back') || backTap)) {
    stopCelebration();
    screens.send('toTitle');
    return;
  }
  if (screens.isPlaying()) touchHintT += dt;
  tick(dt, input.state, confirm);
}

// Audio: any key or press unlocks it. iOS only allows the unlock inside a gesture handler (T-206).
const unlockAudio = () => {
  // iOS leaves the context 'interrupted' after a call or a lock; the modules only resume a 'suspended' one (T-325).
  const audio = audioContext();
  if (audio?.state === 'interrupted') audio.resume?.()?.catch?.(() => {});
  startSound.unlock();
  impactSound.unlock();
  engineSound.unlock();
  roadSound.unlock();
  crowdSound.unlock();
  music.unlock();
  squealSound.unlock();
};
window.addEventListener('keydown', unlockAudio);
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('pointerup', unlockAudio); // a finger going down is not a gesture to the browser; lifting it is

// Fullscreen on a finger-up in the menus or the pause overlay, so never mid-corner (T-325). No-op on iPhone.
window.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch' && !screens.isPlaying()) enterFullscreen();
});

// Leaving the app, the tab or locking the phone pauses. No frames run while hidden, so fade the sound here (T-325).
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || overlayName() !== null) return;
  if (screens.send('pause')) updateEngineSound();
});

// iPhone tip: Safari cannot go fullscreen, the Home Screen app can. Title screen only, until dismissed (T-325).
const tip = document.getElementById('tip');
let tipWanted = Boolean(tip) && needsHomeScreenTip() && !tipDismissed();
function tipDismissed() {
  try {
    return storage?.getItem(CONFIG.screens.tipStorageKey) === '1';
  } catch {
    return false;
  }
}
tip?.querySelector('button').addEventListener('click', () => {
  tipWanted = false;
  tip.hidden = true;
  try {
    storage?.setItem(CONFIG.screens.tipStorageKey, '1');
  } catch {
    // Storage blocked: the tip returns next visit.
  }
});
function updateTip() {
  const hidden = !(tipWanted && screenName() === 'title' && overlayName() === null);
  if (tip && tip.hidden !== hidden) tip.hidden = hidden;
}

// Held upright on a phone: the CSS rotate overlay covers the game, so pause it (T-206).
let portraitNow = false;
function onPortrait(on) {
  portraitNow = on;
  if (on && overlayName() !== 'pause') screens.send('pause'); // send() ignores this outside quali and race
  if (!on) enterFullscreen(); // some browsers allow it on a rotation; refused elsewhere, then the next tap does it
}
if (typeof window.matchMedia === 'function') {
  const portraitMq = window.matchMedia(PORTRAIT_QUERY);
  const onChange = (e) => onPortrait(e.matches);
  if (portraitMq.addEventListener) portraitMq.addEventListener('change', onChange);
  else if (portraitMq.addListener) portraitMq.addListener(onChange);
  if (portraitMq.matches) onPortrait(true);
}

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
  if (input.state.device === 'touch') return CONFIG.weekend.hintTouch;
  if (input.state.device === 'pad') {
    const l = CONFIG.input.pad.labels;
    return `${l.throttle} throttle · ${l.brake} brake · ${l.steer} steer · ${l.aero} aero · ${l.boost} boost · ${l.pause} pause`;
  }
  return '↑/W throttle · ↓/S brake · ←→ steer · Space aero · Shift boost · Esc pause';
}

const hintWidths = new Map(); // measureText is slow-ish; the hint strings repeat every frame
function drawHintLine(text) {
  const w = CONFIG.weekend;
  ctx.save();
  ctx.font = `${w.hintSize}px ${BROADCAST.hud.fontFamily}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const base = viewport.height - w.hintBottom;
  let tw = hintWidths.get(text);
  if (tw === undefined) {
    tw = ctx.measureText(text).width;
    hintWidths.set(text, tw);
  }
  ctx.fillStyle = BROADCAST.hud.panel;
  ctx.fillRect(w.hintLeft - w.hintPadX, base - w.hintSize - w.hintPadY, tw + w.hintPadX * 2, w.hintSize + w.hintPadY * 2 + 2);
  ctx.fillStyle = BROADCAST.hud.text;
  ctx.fillText(text, w.hintLeft, base);
  ctx.restore();
}

function drawQualiBanner() {
  const h = BROADCAST.hud;
  const w = CONFIG.weekend;
  const qs = quali.state();
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const line1 = qs.phase === 'timed' ? `Lap ${formatTime(qs.lapTime)}` : 'Out lap: cross the line to start your timed lap';
  const skipText = input.state.device === 'touch' ? CONFIG.hudTouch.qualiSkipText : 'Enter to skip (no time)';
  const line2 = `Session ${mmss(qs.timeLeft)} left · ${skipText}`;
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

// T-601: 'PIT LIMITER' in the lane between the lines, the hold countdown while stopped at the box.
function pitLabel() {
  const p = car.pit;
  if (!p || screenName() !== 'race') return null;
  if (p.phase === 'stopped') return `PIT STOP ${p.hold.toFixed(1)}`;
  return p.limiter ? 'PIT LIMITER' : null;
}

// T-322 approach brake cue: computed once per rendered frame for the player, faded in and out, a beep on 'brake'.
const brakeHud = { cue: null, alpha: 0, state: 'none', at: null };
function updateBrakeCue() {
  const dt = brakeHud.at == null ? 0 : Math.min(0.1, Math.max(0, nowS - brakeHud.at));
  brakeHud.at = nowS;
  const screen = screenName();
  const driving = (screen === 'quali' || (screen === 'race' && start.state().phase === 'go')) && overlayName() === null;
  const cue = settings.brakeHints && driving && !car.inPit ? brakeCue({ z: car.z, speed: car.speed }, segments, car.tyres ? car.tyres.state().grip : 1, playerCfg.brakeCue, playerCfg.car) : null;
  const state = cue?.state ?? 'none';
  if (state === 'brake' && (brakeHud.state === 'none' || brakeHud.state === 'info')) squealSound.beep();
  brakeHud.state = state;
  brakeHud.alpha = cueAlpha(brakeHud.alpha, cue, dt);
  if (cue && cue.state !== 'none') brakeHud.cue = cue; // the last corner stays on the chip while it fades out
}

function drawBroadcastHud() {
  const rs = race ? race.state() : null;
  const me = rs?.cars.find((c) => c.isPlayer);
  const racing = screenName() === 'race' || screenName() === 'finish' || screenName() === 'results';
  const qs = quali?.state();
  drawHud(ctx, viewport, BROADCAST, {
    race: rs,
    playerId: car.id,
    start: start.state(),
    aero: playerAero().state(),
    battery: playerBattery().state(),
    tyres: car.tyres ? car.tyres.state() : null,
    sliding: car.sliding,
    pitLabel: pitLabel(),
    device: input.state.device ?? 'keyboard',
    lowerThird: racing ? lowerThirds.current() : null,
    speed: car.speed * 3.6,
    lapTime: screenName() === 'quali' ? qs.lapTime : me?.lapTime ?? null,
    showTower: racing && !(screenName() === 'finish' && finish.state().phase === 'flag'),
    showLights: screenName() === 'race' && start.state().phase !== 'go',
  }, nowS);
  const st = start.state();
  const lh = CONFIG.hud.lineHeight;
  ctx.font = `${CONFIG.hud.fontSize}px ${CONFIG.hud.fontFamily}`;
  if (screenName() === 'race' && st.reaction != null && goTime < CONFIG.hud.reactionShowS) {
    drawText([`Reaction ${st.reaction.toFixed(2)}s`], viewport.width / 2, 86, lh, 'center');
  }
  if (screenName() === 'race' && st.jumpStart) {
    // Below the brake cue chip (T-322).
    const below = CONFIG.brakeCue.hud.y + CONFIG.brakeCue.hud.h + 6;
    drawText([`Jump start  +${st.penalty}s penalty`], viewport.width / 2, below, lh, 'center');
  }
  updateBrakeCue();
  drawBrakeCue(ctx, viewport, BROADCAST, brakeHud.cue, brakeHud.alpha, nowS);
  if (screenName() === 'quali') drawQualiBanner();
  const touchDevice = input.state.device === 'touch';
  if (screenName() === 'finish') drawHintLine(touchDevice ? CONFIG.weekend.hintTouchSkip : 'Enter to skip');
  else if (screenName() === 'results') { /* the results card carries its own hint */ }
  else if (!touchDevice) drawHintLine(controlsHint() + ' · C controls');
  else {
    const a = touchHintAlpha(touchHintT);
    if (a > 0) {
      ctx.save();
      ctx.globalAlpha = a;
      drawHintLine(controlsHint());
      ctx.restore();
    }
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

// T-322: a light sideways shake of the player sprite while sliding.
function shaken(spot) {
  if (!car.sliding) return spot;
  const fx = CONFIG.slideFx;
  const level = Math.max(fx.minShare, Math.min(1, car.slide / fx.fullOver));
  return { ...spot, screenX: spot.screenX + fx.shakePx * level * Math.sin(2 * Math.PI * fx.shakeHz * nowS) };
}

// T-322: tyre smoke at the rear wheels above slideFx.smokeOver. A fixed pool; nothing is allocated per frame.
const smoke = Array.from({ length: CONFIG.slideFx.smokeCount }, () => ({ age: 0, life: 0, x: 0, y: 0, vx: 0, vy: 0 }));
const smokeClock = { at: null, owed: 0, side: 1 };
function updateSmoke() {
  const fx = CONFIG.slideFx;
  const dt = smokeClock.at == null ? 0 : Math.min(0.1, Math.max(0, nowS - smokeClock.at));
  smokeClock.at = nowS;
  for (const p of smoke) {
    if (p.life <= 0) continue;
    p.age += dt;
    if (p.age >= p.life) p.life = 0;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  const screen = screenName();
  const live = (screen === 'quali' || screen === 'race' || screen === 'finish') && overlayName() === null;
  if (!live || !(car.slide >= fx.smokeOver) || car.surface === 'grass' || car.surface === 'gravel') {
    smokeClock.owed = 0;
    return;
  }
  smokeClock.owed += fx.smokeRate * Math.min(1, car.slide / (2 * fx.smokeOver)) * dt;
  for (const p of smoke) {
    if (smokeClock.owed < 1) break;
    if (p.life > 0) continue;
    smokeClock.owed -= 1;
    smokeClock.side = -smokeClock.side;
    p.age = 0;
    p.life = fx.smokeLifeS * (0.7 + 0.6 * Math.random());
    p.x = smokeClock.side * fx.wheelX;
    p.y = 0;
    p.vx = smokeClock.side * fx.smokeSpread * Math.random();
    p.vy = -fx.smokeRise * (0.6 + 0.8 * Math.random());
  }
  smokeClock.owed = Math.min(smokeClock.owed, 1);
}

function drawSmoke(spot) {
  const fx = CONFIG.slideFx;
  const pixelsPerMeter = spot.scale * (viewport.width / 2);
  const height = (pixelsPerMeter * CONFIG.car.spriteWidth) / CONFIG.car.spriteAspect;
  const width = height * CONFIG.car.spriteAspect;
  ctx.save();
  ctx.fillStyle = fx.smokeColor;
  for (const p of smoke) {
    if (p.life <= 0) continue;
    const t = p.age / p.life;
    const r = (fx.smokeSize[0] + (fx.smokeSize[1] - fx.smokeSize[0]) * t) * height;
    ctx.globalAlpha = fx.smokeAlpha * (1 - t) * (1 - t);
    ctx.beginPath();
    ctx.arc(spot.screenX + p.x * width, spot.screenY + p.y * height - r * 0.5, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const sceneByIndex = new Map(); // reused each frame to avoid allocating a Map and array per frame
const sceneItems = [];
function drawScene(projected) {
  const byIndex = sceneByIndex;
  byIndex.clear();
  for (const p of projected) byIndex.set(p.segment.index, p);

  const items = sceneItems;
  items.length = 0;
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
  if (ghostPose && screenName() === 'quali') {
    const d = depthOf(ghostPose.z);
    if (d <= lapLength / 2) {
      items.push({ depth: d, kind: 'ai', car: { ...ghostPose, team: playerTeam, spin: 0, aero: { state: () => ({ open: ghostPose.open }) }, ghost: true } });
    }
  }
  items.push({ depth: CONFIG.car.cameraLead, kind: 'player' });
  items.sort((a, b) => b.depth - a.depth);

  const halfW = viewport.width / 2;
  for (const it of items) {
    if (it.kind === 'wall') {
      drawSideOn(ctx, it.s, it.d, { segments, camera, viewport, byIndex, theme: BROADCAST });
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
      const frame = spriteForSteer(ai.steer, ai.aero.state().open);
      const spinning = ai.spin > 0;
      if (spinning && Math.floor(ai.spin * 10) % 2 === 0) continue; // blink while spun
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, viewport.width, base.clipY);
      ctx.clip();
      if (ai.ghost) ctx.globalAlpha = CONFIG.ghost.alpha;
      drawCarSprite(frame.name, spot, ai.team.color, frame.flip);
      ctx.restore();
    } else {
      const spot = projectAhead(segments, camera, viewport, CONFIG.car.cameraLead);
      if (!spot) continue;
      if (car.spin > 0 && Math.floor(car.spin * 10) % 2 === 0) continue;
      const frame = spriteForSteer(car.steer, playerAero().state().open);
      drawCarSprite(frame.name, shaken(spot), playerTeam.color, frame.flip);
      drawSmoke(spot);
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

function drawOverlay() {
  const overlay = overlayName();
  if (overlay === 'settings') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(0, 0, viewport.width, viewport.height);
    drawSettings(ctx, viewport, BROADCAST, settingsMenuModel, input.state.device);
    if (input.state.device === 'touch') drawBackButton(ctx, viewport, BROADCAST);
  } else if (overlay === 'controls') {
    drawControlsScreen(ctx, viewport, BROADCAST, controlsRows(input.state.device), { title: 'Controls', hint: input.state.device === 'touch' ? 'Tap to close' : 'C or Esc to close' });
  } else if (overlay === 'pause') {
    drawControlsScreen(ctx, viewport, BROADCAST, controlsRows(input.state.device), { title: 'Paused', hint: input.state.device === 'touch' ? 'Tap to resume' : input.state.device === 'pad' ? `${CONFIG.input.pad.labels.pause} to resume` : 'Esc or P to resume' });
    drawPauseButtons(ctx, viewport, BROADCAST, settings.sound, input.state.device);
  }
}

// ?perf=1 overlay: frame interval and render() CPU time over a rolling window, plus sprite cache size.
const perfOn = params.get('perf') === '1';
const perfFrames = [];
const perfCpu = [];
let perfLast = 0;
function perfRecord(cpuMs) {
  const now = performance.now();
  if (perfLast) perfFrames.push(now - perfLast);
  perfLast = now;
  perfCpu.push(cpuMs);
  if (perfFrames.length > CONFIG.perf.window) perfFrames.shift();
  if (perfCpu.length > CONFIG.perf.window) perfCpu.shift();
}
function perfStats(list) {
  if (!list.length) return { avg: 0, p95: 0 };
  const sorted = [...list].sort((a, b) => a - b);
  return { avg: list.reduce((a, b) => a + b, 0) / list.length, p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] };
}
function drawPerf() {
  const c = CONFIG.perf;
  const f = perfStats(perfFrames);
  const r = perfStats(perfCpu);
  const lines = [
    `frame ${f.avg.toFixed(1)} ms  p95 ${f.p95.toFixed(1)} ms`,
    `render ${r.avg.toFixed(2)} ms  p95 ${r.p95.toFixed(2)} ms`,
    `sprite cache ${spriteCacheSize()}`,
  ];
  ctx.save();
  ctx.font = `${c.fontSize}px monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = c.bg;
  ctx.fillRect(c.x, c.y, c.width, lines.length * c.lineHeight + 6);
  ctx.fillStyle = c.color;
  lines.forEach((l, i) => ctx.fillText(l, c.x + 4, c.y + 3 + i * c.lineHeight));
  ctx.restore();
  window.__perf = { frame: f, render: r, cache: spriteCacheSize() };
}

function render() {
  updateEngineSound();
  updateSmoke();
  if (!perfOn) return renderFrame();
  const t0 = performance.now();
  renderFrame();
  perfRecord(performance.now() - t0);
  drawPerf();
}

function renderFrame() {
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
  prewarmer?.step();
  const w = CONFIG.weekend;
  const fs = finish.state();
  if (screenName() === 'finish' && fs.phase === 'cut') {
    drawSideCut(ctx, viewport, BROADCAST, fs.progress, { color: playerTeam.color, open: playerAero().state().open });
    return;
  }
  if (screenName() === 'finish' && fs.phase === 'parc') {
    const me = race.results().find((r) => r.isPlayer);
    drawParcFerme(ctx, viewport, BROADCAST, fs.progress, {
      position: fs.position, name: playerTeam.name, time: me?.finished ? formatTime(me.totalTime) : '--:--.---', color: playerTeam.color,
    });
    return;
  }
  drawWorld();
  if (screenName() === 'title') {
    if (overlayName() === null) drawTitle(ctx, viewport, BROADCAST, titleMenu, nowS, input.state.device);
    drawOverlay();
    return;
  }
  if (screenName() !== 'grid' && screenName() !== 'results') drawBroadcastHud();
  if (input.state.device === 'touch' && (screenName() === 'quali' || screenName() === 'race')) {
    drawTouchOverlay(ctx, touchZones, BROADCAST, readTouch(touch.pointers(), touchZones), { aero: input.state.aero, boost: input.state.boost });
  }
  if (screenName() === 'finish' && fs.phase === 'flag') drawChequeredFlag(ctx, viewport, BROADCAST, fs.progress);
  if (screenName() === 'grid') {
    const rows = gridCardRows(withColor(gridSlots()));
    const slot = weekend.playerSlot() ?? CONFIG.race.playerSlot;
    const mine = weekend.grid()?.[slot]?.time;
    const info = mine == null ? 'No qualifying time' : `Your lap ${formatTime(mine)}`;
    drawGridCard(ctx, viewport, BROADCAST, rows, { title: w.gridTitle, hint: `${info} · starting P${slot + 1} · ${input.state.device === 'touch' ? w.gridHintTouch : w.gridHint}` });
  }
  if (screenName() === 'results' && resultsRows) drawResultsCard(ctx, viewport, BROADCAST, resultsRows, { title: w.resultsTitle, hint: input.state.device === 'touch' ? w.resultsHintTouch : w.resultsHint });
  if (screenName() === 'results' && input.state.device === 'touch') drawBackButton(ctx, viewport, BROADCAST);
  drawOverlay();
}

// ?pit= (T-601): put the player in the pit lane for screenshots and checks.
function placeInPit(mode, stepS, none) {
  const p = valle.pit;
  const side = p.side === 'left' ? -1 : 1;
  const inner = p.offset;
  const outer = inner + p.width_m / CONFIG.road.roadHalfWidth;
  car.speed = pitLane.limit;
  if (mode === 'exit') {
    car.z = wrapLap(p.limiter_m[1] - 10);
    car.x = side * (inner + CONFIG.pit.aiLaneHug);
    car.pit.phase = 'served';
    car.pit.stops = 1;
  } else if (mode === 'box') {
    car.z = wrapLap(car.pit.boxZ - 0.2);
    car.x = side * (inner + outer) / 2;
    for (let i = 0; i < 5 && car.pit.phase !== 'stopped'; i++) tick(stepS, none, false);
  } else {
    car.z = wrapLap(CONFIG.pit.debugLaneM); // past every box, under the limiter
    car.x = side * (inner + outer) / 2;
    car.pit.phase = 'served';
    car.pit.stops = 1;
  }
  car.pit.prevZ = car.z;
  syncCamera();
}

function applyDebug() {
  if (screenName() === 'title') {
    car = makeCar();
    allCars = [car];
    syncCamera();
    return;
  }
  const stepS = CONFIG.loop.step;
  const none = { throttle: 0, brake: 0, steer: 0 };
  const w = CONFIG.weekend;
  if (dbgStage === 'grid') {
    weekend.finishQualifying(CONFIG.session.referenceLapS + w.debugQualiOffsetS, aiConfigFor(settings));
    enterGrid();
  } else if (dbgRace) {
    buildRace(defaultSlots());
    startRace();
  } else {
    beginQuali();
  }
  if (params.has('qff') && screenName() === 'quali') {
    const secs = parseFloat(params.get('qff'));
    for (let t = 0; t < secs && screenName() === 'quali'; t += stepS) tick(stepS, none, false);
  }
  if (params.has('ff')) {
    const secs = parseFloat(params.get('ff'));
    for (let t = 0; t < secs; t += stepS) tick(stepS, none, false);
  }
  if (params.has('z')) {
    car.z = wrapLap(parseFloat(params.get('z')));
    syncCamera();
  }
  if (params.get('go') === '1' || dbgPit != null) {
    for (let i = 0; i < 2000 && start.state().phase !== 'go'; i++) tick(stepS, none, false);
  }
  if (dbgPit != null && pitLane) placeInPit(dbgPit, stepS, none);
  if (dbgSpeed != null) car.speed = dbgSpeed; // after the start: the grid holds the car until lights out
  if (dbgHold) Object.assign(dbgPin, { z: car.z, x: car.x, speed: car.speed });
  if (['flag', 'cut', 'parc', 'results'].includes(dbgStage)) {
    // Run the race on autopilot until the player finishes, then land in the requested finish phase.
    const maxSteps = Math.round(w.debugMaxRaceS / stepS);
    for (let i = 0; i < maxSteps && screenName() === 'race'; i++) tick(stepS, none, false);
    if (dbgStage === 'results') finish.skip();
    for (let i = 0; i < maxSteps && screenName() === 'finish'; i++) {
      const fs = finish.state();
      if (dbgStage === fs.phase && fs.phaseT >= w.debugAfterPhaseS) break;
      tick(stepS, none, false);
    }
  }
  if (params.get('freeze') === '1') screens.send('pause');
}
applyDebug();

let prewarmer = null; // T-318: rasterizes the likely sprite sizes a few per frame once the SVGs are loaded
loadSprites(SPRITES)
  .then(() => {
    prewarmer = createPrewarmer(prewarmPlan(teams.teams.map((t) => t.color)), CONFIG.render.prewarm);
    spritesReady = true;
  })
  .catch((err) => {
    console.error(err);
    spritesReady = true; // still drive; missing sprites draw nothing
  });

startLoop({ update, render });
