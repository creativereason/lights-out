# Architecture and module contracts

Agents build these modules in parallel, so the exported names and shapes below are fixed. Change one only through the orchestrator, and update every dependent task when you do.

## Layout

```
index.html
src/
  main.js              boot: load config, track, sprites; start the loop
  config.js            every tuning number
  input/input.js       keyboard (and later gamepad) to a normalized control state
  engine/loop.js       fixed-step game loop
  engine/road.js       track sections to segments; pseudo-3D projection and drawing
  engine/sprites.js    SVG loading, livery tint, rasterizing, cached drawing
  engine/backdrop.js   three-layer parallax horizon
  game/car.js          player car physics
  game/ai.js           opponent driving (M3)
  game/race.js         sessions, laps, positions, timing (M3)
  game/aero.js         active aero state and physics modifiers (M4)
  game/battery.js      harvest, boost, overtake boost (M4)
  game/tyres.js        tyre wear and grip (T-601)
  game/pit.js          pit lane: limiter, team boxes, the stop (T-601)
  game/session.js      qualifying and the grid it sets (M5)
  game/finish.js       finish sequence timing (M5)
  input/gamepad.js     Gamepad API reader, merged by input.js (M2)
  hud/meters.js        aero, battery and tyre meters (M4, T-601)
  hud/tower.js, lights.js, lowerthirds.js, events.js, format.js   broadcast HUD (M5)
  hud/hud.js           one drawHud facade over the hud modules (M5)
  ui/screens.js        screen state machine and menu model (M7)
  ui/controls.js, cards.js, finishScene.js, title.js, settings.js   screens
  theme/broadcast.js   colors and fonts for the Broadcast refined look
  data/tracks/*.json   circuits
  data/teams.json      teams and livery colors
assets/sprites/        SVG sprites
tests/                 Vitest unit tests, mirroring src/
```

## Shared conventions

- Distance along the track: meters from the start line, `0 ≤ z < track.length_m`, wrapping each lap.
- Lateral position: `x` in road half-widths. `-1` left edge, `0` centre, `1` right edge. Beyond `±1` is grass.
- Elevation: meters, from `elev_start_m` and `elev_end_m` on each section.
- Speed: meters per second internally.
- Time: seconds. `dt` is always the fixed step from `CONFIG.loop.step` (1/60).

## config.js

```js
export const CONFIG = {
  loop: { step: 1 / 60, maxFrameTime: 0.25 },
  road: {
    segmentLength: 5, drawDistance: 300, roadHalfWidth: 7, cameraHeight: 2.2, fieldOfView: 100, rumbleLength: 3,
    curveScale: 0.11, kerbWidthRatio: 0.12, edgeLineRatio: 0.025, edgeLineInsetRatio: 0.03,
    elevationScale: 2, nearPlane: 0.3, hazeAbove: 40, hazeBelow: 24, hazeAlpha: 0.6,
  },
  input: { steerRampSeconds: 0.15, steerReturnSeconds: 0.1 },
  car: {
    maxSpeed: 95, accel: 14, brake: 38, coastDecel: 6, offRoadDecel: 30,
    offRoadHold: 3, offLimit: 4, resetBack: 80,
    steerRate: 0.7, centrifugal: 0.3, steerSpriteThreshold: 0.3, groundLineOffsetRatio: 5 / 72,
    cameraLead: 4.2, spriteWidth: 2, spriteAspect: 120 / 72,
  },
  render: { width: 960, height: 540, pixelRatio: 2, bucketStep: 8, maxCacheEntries: 400 },
  backdrop: { artWidth: 1504, artHeight: 140 },
  hud: { pad: 16, fontSize: 16, lineHeight: 22, fontFamily: 'system-ui, sans-serif', color: '#E6EFF6', shadow: '#0D1117' },
};
```

Values are starting points. T-106 creates this file; tuning tasks change values, never names. The extra `road` keys after `rumbleLength` are T-103 renderer tunables.

## input/input.js (T-102)

```js
export function createInput(target = window, config = CONFIG.input) // returns Input
// Input:
//   update(dt)            advance smoothing; call once per fixed step
//   state                 { steer: -1..1, throttle: 0..1, brake: 0..1, aero: boolean, boost: boolean }
//   pressed(action)       true only on the step the key went down: 'aero' | 'pause' | 'boost'
//   dispose()             remove listeners
```

Keys: arrows or WASD to steer, throttle and brake; Space toggles aero; Shift holds boost; Esc or P pauses. While paused, M toggles sound (T-324; also pad left/right, or a tap on the Sound button) and saves the setting. Digital steering ramps from 0 to ±1 over `steerRampSeconds` and returns to 0 over `steerReturnSeconds`. Opposite keys held together cancel to 0.

## engine/road.js (T-103)

```js
export function buildSegments(track, config = CONFIG.road) // returns Segment[]
// Segment: { index, z: start meters, curve, y1, y2 (world elevation, meters), sectionId, aeroZone, color: 'light' | 'dark', sprites: [], runoff: { left, right }, gripSpeed, pit? } // runoff: 'grass' | 'gravel' | 'asphalt'; pit: see Track data (T-314)
// gripSpeed (T-319): reference corner speed in m/s from the section's apex_kmh, blended at the corner's ends; Infinity
// on straights and flat-out corners (no apex_kmh). See "Corner grip limit" under game/car.js.

export function findSegment(segments, z) // Segment at distance z, wrapping

export function renderRoad(ctx, segments, camera, viewport, theme) // returns Projected[]
// camera:   { z: meters, x: half-widths, height: meters above road }
// viewport: { width, height }
// Projected: { segment, screenX, screenY, screenW, scale, clipY } for every drawn segment, far to near,
//            so sprites.js can draw props and cars in the right order
// Optional 6th arg `config` merges over CONFIG.road. `{ skipSky: true }` skips sky, ground and haze.

export function renderSky(ctx, viewport, theme) // sky above the horizon, base grass below
export function renderHaze(ctx, viewport, theme, config = CONFIG.road) // horizon haze band
export function horizonY(viewport) // viewport.height / 2

export function projectAhead(segments, camera, viewport, distance, config = CONFIG.road)
// { screenX, screenY, screenW, scale } for a point `distance` meters ahead, on the camera's lane.
// The player car uses this. The segment under the camera is clipped at nearPlane and projects off the bottom.
```

Curves accumulate a horizontal offset per segment (the "dx" method on Lou's page). Hills come from per-segment elevation. Drawing goes near to far with a clip line so hills hide what is behind them. Kerbs alternate theme colors every `rumbleLength` segments. Gravel and asphalt run-off bands are drawn after the grass and before the kerb (T-315).

By default `renderRoad` paints sky, ground, road and haze, same as T-103. For the backdrop (T-109): `renderSky`, then `backdrop.draw`, then `renderRoad` with `{ skipSky: true }`, then `renderHaze`.

## engine/sprites.js (T-104)

```js
export async function loadSprites(manifest) // manifest: { name: url }; resolves when all SVGs are loaded as text
export function getSprite(name, { color, height }) // returns a canvas, rasterized at height * CONFIG.render.pixelRatio, cached by name+color+height bucket
export function drawSprite(ctx, name, { x, y, height, color, flip = false, anchor = 'bottom-center' })
```

Livery: replace `currentColor` in the SVG text with the team color before rasterizing. Cache size buckets in steps of `CONFIG.render.bucketStep` (8 px) so scaling does not rasterize every frame. The cache holds `CONFIG.render.maxCacheEntries` (400).

## engine/backdrop.js (T-109)

```js
export function createBackdrop(layers, parallax) // layers: { far, mid, near } sprite names
// update(curveDelta)   shift each layer by curveDelta * its parallax factor
// draw(ctx, viewport, horizonY)
```

## game/car.js (T-107)

```js
export function createPlayerCar(config = CONFIG.car) // returns Car
// Car: { z, x, speed, steer, hold, offTime, gravelTime, leftZ, surface, wallHit, wallCooldown, slide, slidePeak, sliding, update(dt, inputState, segment) }

export function surfaceAt(x, segment, config = CONFIG.car) // 'track' | 'kerb' | 'grass' | 'gravel' | 'asphalt'
export function pitOnSide(x, segment) // segment.pit if the lane is on x's side, else null (T-601)
export function wallLimit(x, segment, config = CONFIG.car) // half-widths; past it the car resets (T-601)
export function pitWallClamp(car, prevX, segment, config = CONFIG.car) // true on a pit wall contact (T-601)
export function cornerLimit(segment, grip = 1, mods = NO_MODS, config = CONFIG.car) // m/s, Infinity off corners (T-319)
export function overLimit(speed, limit) // speed / limit - 1, or 0 at or under the limit (T-319)
export function updateOffTrack(car, dt, exitZ, config = CONFIG.car, surface, segment) // true if the car was reset
export function countsAsLap(prevZ, nextZ, lapLength) // false when z moved backward
```

Throttle accelerates toward `maxSpeed`, brake decelerates, steering moves `x` scaled by speed, and segment curve pushes `x` outward (`centrifugal`). The surface comes from `x` in road half-widths (T-315): `abs(x) <= 1` is `track`; up to `kerbEdge` is `kerb`; up to `wallEdge` is the segment's run-off for that side (`segment.runoff.left|right`, default `grass`); past the wall limit the car resets at once, on every surface. The wall limit (`wallLimit(x, segment)`, T-601) is `wallEdge`, except on the pit lane side of a segment with `pit`, where it is `max(wallEdge, max(pit.outer, pit.outerEnd) + pitWallMargin)`. **Pit wall (T-601):** where `segment.pit.wallX` is set, `pitWallClamp` keeps the car centre `collisions.carWidth / 2` clear of the wall line on the side it came from, in both directions. On contact the car keeps `pitWallSpeedKeep` of its speed (at most once per `pitWallCooldown` s) and `car.wallHit` is true for that step (main.js plays the T-309 prop knock for the player). Entry and exit are only through the blends, which have no `wallX`. `car.surface` holds the current surface for later sound and dust.

- **kerb** and **asphalt** run-off: normal controls, no timer. Kerb adds `kerbDrag` and caps throttle at `kerbMaxSpeedScale` of top speed; asphalt caps at `asphaltMaxSpeedScale`. A car already faster than the cap is not snapped down.
- **grass** (escapable): throttle gives `grassAccel` up to `grassMaxSpeed`; above that speed falls at `grassOverDecel`; coasting drops `grassDecel`; brake is half strength. `offTime` runs and the car resets after `offLimit`.
- **gravel** (a trap): speed drops at `gravelDecel`, throttle adds only `gravelAccel` up to `gravelMaxSpeed`, steering is scaled by `gravelSteerScale`. Below `gravelStuckSpeed`, `gravelTime` runs and the car resets after `gravelLimit` (`offTime` runs too).
- Steering off the track uses `max(speedRatio, minSteerSpeedRatio)` when `speed > minSteerSpeed`, on every surface but gravel, so a slow car can turn back.

**Corner grip limit (T-319).** One rule for the player and every AI car (the AI drives through the same `car.update`). `buildSegments` gives each segment `gripSpeed` (m/s): in a section with `apex_kmh`, `apex_kmh / 3.6 / sqrt(w)`, where `w` is a smoothstep from 0 at the section's ends to 1 inside, over the first `CONFIG.road.gripBlendM[0]` and the last `gripBlendM[1]` meters (blending curvature, so the limit falls from Infinity to the apex speed with no step); a segment takes the value at its midpoint. Elsewhere `gripSpeed` is Infinity. The car's limit is `cornerLimit(segment, grip, mods) = gripSpeed * grip * (1 + cornerMargin) / sqrt(mods.centrifugalScale)`, with `grip` the T-601 tyre grip. On track, kerb and asphalt:
- the throttle never takes the car past the limit (it caps like `kerbMaxSpeedScale`: a faster car is not snapped down), so a car held on the throttle mid corner rides the limit and holds its line;
- a car carried past it understeers (T-322): `over = speed / limit - 1`. While `over > 0` it drifts outward, on top of the centrifugal push, sized against its steer authority at that speed, `steerAuth = steerRate * steerScale * steerRatio` (half-widths per second at full lock): `drift = spare * over / slideHoldOver + steerAuth * slideGain * max(0, over - slideHoldOver)`, where `spare = max(0, steerAuth - |push| / grip)` is the steer left after the centrifugal push. So full lock into the corner holds the line up to `slideHoldOver` (0.07) over, steering less or out of the corner adds to the drift, and past it the drift grows fast whatever the steering.
- `car.sliding` turns on when `over > 0`; `car.slidePeak` holds the slide's peak `over` and `car.slide` the current `over` while sliding (0 otherwise; the audio and visual cues read it). While sliding the tyres scrub `scrubDecel` m/s^2 and the throttle adds nothing, until the speed is down to `limit * (1 - slideHysteresis - slideRecover * slidePeak)`: then the slide ends and the throttle works again. With `scrubDecel` 15 that takes about 0.25 to 0.6 s at 5% over. The slide also ends where the limit ends (corner exit) and on grass or gravel. Tyre wear sees `lateral + slideWear * slide`.
- The existing centrifugal push still applies below the limit, for feel.

So carrying speed in never pays: the scrub takes the car under the limit by about twice the peak overspeed (the braking it skipped). Sims (T-322): a bot braking each corner to limit x 1.05 / 1.1 / 1.15 loses 0.2 / 0.9 / 2.3 s a lap, x 1.2 leaves the track; with full lock 5% over holds the line everywhere, 10% runs at most 0.1 half-widths wide, 20 to 25% leaves the track in T1, T4 and T11 (T7, the slow hairpin, from about 30%).
- Rejoining the kerb or track clears `leftZ`, `offTime` and `gravelTime` with no hold and no speed loss. A reset (timer or wall) puts the car `resetBack` meters before the exit `z`, at `x` 0 and `speed` 0, and sets `hold = offRoadHold`. `hold` pins speed at 0 only while the car is on the track or kerb. The player and the AI share `updateOffTrack`. The car sprite frame comes from `steer`: straight, or turn (mirrored for left) beyond `±steerSpriteThreshold`. `z` is not wrapped here; the loop wraps the lap. `countsAsLap` is false when a reset moves `z` backward.

## Slide and brake feedback (T-322)

```js
// game/brakeCue.js (pure)
export function brakingDistance(speed, target, grip = 1, carCfg = CONFIG.car) // m, full brake curve; inverse of ai.brakeFromSpeed
export function brakeCue({ z, speed }, segments, grip = 1, config = CONFIG.brakeCue, carCfg = CONFIG.car)
// -> { state: 'none' | 'info' | 'brake' | 'late' | 'over', sectionId, dir (-1 left, 1 right), targetKmh, distance (m, 0 inside) }
// hud/brakeCue.js
export function brakeCueRect(viewport, config = CONFIG.brakeCue.hud) // { x, y, w, h }, top centre under the lights and quali banner
export function cueAlpha(prev, cue, dt, config = CONFIG.brakeCue.hud) // 0..1, fades in while state !== 'none'
export function drawBrakeCue(ctx, viewport, theme, cue, alpha, nowS)
// audio/squealSound.js
export function squealFor(slide, speed, surface, config = CONFIG.audio.squeal) // { level, hz, toneGain, hissGain, scrubGain }
export function createSquealSound(config = CONFIG.audio, audioContextFactory, beepConfig = CONFIG.brakeCue.beep) // { update({ active, slide, speed, surface }), beep(), unlock, setMuted, dispose }
// hud/meters.js
export function tyreMeterColor(state, theme, sliding, nowS) // flashes danger/text while sliding, else tyreColor
```

- **Brake cue.** For the next limited corner within `lookAheadM` (or the one the car is in), using `cornerLimit` per segment and `brakeFromSpeed` with share = tyre grip: `brake` when some segment is within `brakeScale` x the full-brake distance plus `reactionS * speed`; `late` when full braking now still ends over `limit * (1 + lateOver)`; `over` when in the corner more than `overMin` past the limit. `main.js` computes it once per rendered frame for the player in quali and in the race after lights out (not in the pit lane, not with an overlay), draws the chip (neutral info, amber pulsing BRAKE, red TOO FAST) and calls `squealSound.beep()` on entering `brake` from `none` or `info`. `settings.brakeHints` off hides both. On Easy (`warnOnly`, T-323) `info` and `brake` are reported as `none`: no chip and no beep until the car is far too fast.
- **Squeal.** `main.js` feeds `car.slide`, speed and surface once per frame. Level from `startOver` to `fullOver`; tone pitch rises with it; a low scrub on the kerb. Nodes are made once. Muted with the sound setting.
- **Visuals.** While `car.sliding`, the player sprite shakes sideways (`CONFIG.slideFx.shakePx` at `shakeHz`); above `smokeOver`, grey puffs from a fixed pool rise from the rear wheels; the tyre meter flashes and reads SLIDING (`hud.sliding`).
- **Debug.** `?slide=0.12` holds `car.slide` (cues only, not physics). `?z=..&speed=<km/h>` sets the start speed after lights out; `&hold=1` pins the car there.
- **Braking boards.** Every corner under 200 km/h has 150, 100 and 50 boards on its approach, except where the spot lies in another bend or before another slow corner (T5 and T6 have only the 50, T8 has 100 and 50).

## engine/loop.js (T-108)

```js
export function startLoop({ update, render }, config = CONFIG.loop) // returns { stop() }
```

Fixed-step accumulator: `update(dt)` runs at 60 Hz regardless of frame rate, `render(alpha)` runs once per animation frame.

## M3 config blocks

New blocks in `src/config.js`. Each pure-module task adds its own block, nothing else. Names are fixed, values are starting points.

```js
start: { lights: 5, lightInterval: 1, holdMin: 0.2, holdMax: 3, jumpThrottle: 0, reactThrottle: 0.5, jumpPenaltyS: 5 }, // T-311
props: {
  seed: 1301, minOffset: 1.3, margin: 0.15,
  // heightM and widthM are world meters. hitWidth is in road half-widths, 0 means no hit box.
  sprites: {
    'trackside/start-gantry': { heightM: 9, widthM: 25, hitWidth: 0 },
    'trackside/grandstand': { heightM: 10, widthM: 25, hitWidth: 0 },
    'trackside/board-50': { heightM: 3.5, widthM: 2.2, hitWidth: 0.1 },
    'trackside/board-100': { heightM: 3.5, widthM: 2.2, hitWidth: 0.1 },
    'trackside/board-150': { heightM: 3.5, widthM: 2.2, hitWidth: 0.1 },
    'trackside/tyre-wall': { heightM: 1.4, widthM: 7, hitWidth: 0.5 },
    'trackside/marshal-post': { heightM: 4, widthM: 5, hitWidth: 0.3 },
    'trackside/hoarding': { heightM: 3, widthM: 12, hitWidth: 0 },
    'trackside/cypress': { heightM: 12, widthM: 4, hitWidth: 0.15 },
    'trackside/umbrella-pine': { heightM: 8, widthM: 5, hitWidth: 0.2 },
  },
},
ai: {
  skills: [1.025, 1.017, 1.009, 1.001, 0.993], // pace factor per opponent, by opponent index (T-316, T-319)
  lookAheadM: 400,
  cornerSkillGain: 0.75, // corner cap = apex * min(cornerMax, 1 + gain * (skill - 1))
  cornerMax: null, // null: 1 + car.cornerMargin, the car's own limit (T-319)
  brakeShare: 0.8, brakeShareGain: 5, brakeShareMin: 0.5, // planned share of the real brake curve
  brakeLeadS: 0.1, // plan braking to end this early (T-319)
  lineInset: 0.45, lineBlendM: 60, // apex x in half-widths, and meters over which the line blends
  steerGain: 2.5, throttleBand: 0.5, brakeBand: 1.5, // steer per half-width; m/s over target before braking; to full brake
  overtakeGapM: 45, overtakeShift: 0.5, shiftRate: 0.8, // trigger gap, lateral shift, half-widths per second
  gapMinSpeed: 10, boostAttackM: 150, boostCharge: 0.3, boostStraightM: 200, // battery use
},
collisions: {
  carLength: 5, carWidth: 0.3, // meters along z, half-widths across x
  bumpPush: 0.15, rearSpeedFactor: 0.9, // x push per bump, rear car speed cap as a share of front speed
  spinClosingSpeed: 20, spinHold: 2.5, spinSpeedFactor: 0.2, // m/s, seconds, speed share kept on spin
  propSlowFactor: 0.3, propSpinSpeed: 35, propHitCooldown: 1, // speed share kept, m/s, seconds
},
race: { laps: 3, playerSlot: 3, gridFirstM: 10, gridGapM: 8, gridLateral: 0.35, intervalMinSpeed: 10 },
```

## game/start.js (T-304)

```js
export function createStart(config = CONFIG.start, rng = Math.random) // returns Start
// Start: {
//   update(dt, throttle)   advance the sequence; call once per fixed step
//   state()                { phase, lightsOn, holdLeft, jumpStart, reaction, penalty }
//   reset()                back to phase 'idle'
// }
```

Phases: `'idle'` (grid, nothing lit, waits for the first `update`), `'lights'` (one more light each `lightInterval` seconds, up to `lights`), `'hold'` (all lit, waits a random time in `[holdMin, holdMax]` drawn once from `rng`), `'go'` (lights out). `lightsOn` is `0..lights`. In `'go'`, `reaction` is the seconds from lights out to the first step with `throttle >= reactThrottle`, or `null` until then. If `throttle > jumpThrottle` on any step before `'go'` (with `jumpThrottle` 0: any throttle past the input deadzone, so a partly held trigger counts), `jumpStart` becomes true for good, `penalty` becomes `jumpPenaltyS`, and the sequence still finishes. `penalty` is 0 otherwise. Two thresholds on purpose (T-311): the jump check catches any pre-load, and reaction is timed to a committed press, so an analog trigger held just under a single threshold cannot flatter the reaction time or dodge the penalty. Reaction is quantized to the fixed step, so it is shown to two decimals. Pure logic: no DOM, no timers, no `Math.random` except as the default `rng`.

## game/props.js (T-301)

```js
export function placeProps(segments, track, config = CONFIG.props) // returns number of sprite entries placed
// Fills segment.sprites. Segment entry: { name, offset, hitWidth, heightM, widthM, scale, flip }
```

Reads `track.props` from `valle.json`. Each prop has `sprite`, `at_m`, `side` (`left`, `right`, `both`, `over`), `offset`, optional `repeat: { every_m, count }` and `scale_jitter: [min, max]`. Each placement goes on the segment at `at_m` (wrapped into the lap, found with `findSegment`).

- `offset` is signed in road half-widths: negative left, positive right. `both` makes one entry per side. `over` makes one entry at `0` with `hitWidth` 0.
- The stored `|offset|` is at least `max(json offset, minOffset, 1 + kerbWidthRatio + widthM / 2 / roadHalfWidth + margin)`, so no sprite overlaps the kerb. Gantries (`over`) skip this rule.
- `hitWidth`, `heightM` and `widthM` come from `config.sprites[name]`. `scale` is 1, or a value in `scale_jitter` drawn from a seeded generator (`config.seed`) so the layout is the same every run. `flip` is true for left-side sprites that need mirroring.
- An unknown sprite name is skipped with a `console.warn`.

Drawing (T-306): for each `Projected` `p` from `renderRoad`, far to near, draw every entry in `p.segment.sprites` with `drawSprite` at `x = p.screenX + offset * p.screenW`, `y = p.screenY`, `height = heightM * scale * p.scale * viewport.width / 2`. Clip each draw to `y < p.clipY` (`ctx.save(); ctx.beginPath(); ctx.rect(0, 0, viewport.width, p.clipY); ctx.clip(); ... ctx.restore()`) so props behind a crest peek over it. Skip entries when `height` is below 2 px.

## engine/sideOn.js (T-313)

```js
export function drawSideOn(ctx, s, d, view) // s: a side-on segment.sprites entry; d: meters from the camera to its centre (signed)
// view: { segments, camera, viewport, byIndex, theme }. byIndex maps segment index to renderRoad's Projected (crest clip).
// Pure helpers, tested: sampleDepths, stripCount, sideOnLayout, uAt, postRanges, garageBays.
```

Stands and hoardings (`sideOn: true` in `CONFIG.props.sprites`) are drawn as flat-shaded solids parallel to the road. `main.js` `drawScene` calls `drawSideOn` in its far-to-near item order.

- Depth samples: `projectAhead` per sample, spaced evenly in 1/depth (about `stripPx` apart on screen, `minStrips` to `maxStrips`). The near end is trimmed by bisection to where the prop leaves the screen. At a sample, any point is `x = screenX + (offset - camera.x) * screenW`, `y = screenY - heightM * scale * width / 2`, so every edge comes from the same samples.
- Stand (`stand` block): fascia (sponsor band from `grandstand.svg`), raked seating face (procedural crowd texture), roof posts, roof slab (underside or top, front edge), and the end cap at the near end when it faces the camera. Hoarding (`box` block): end cap, top when the camera is above it, and the sprite on the road face.
- Textures: each sample interval is split in 1/depth until perspective error is under `texTolPx` (`crowdTolPx` for the crowd); each sub-strip is two triangles filled with the image as a pattern under the triangle's exact affine map.
- A stand on the inside of a bend can turn its back to the camera. Then it is drawn interval by interval, far to near, flat shaded, showing the back wall where it faces the camera.
- Crest clipping: when a sample's `clipY` is above its ground line, everything is clipped to a stepped line through the samples' `clipY`.
- Pit wall (`wall` block) and garages (`garage` block, T-314): flat boxes with no sprite file. The wall has a top stripe and a see-through debris fence; the garage face has one door bay per `bayM`, framed in team colours (`garageBays`, tested). No sprite hit boxes: the pit wall hit comes from `segment.pit.wallX` in `game/car.js` (T-601). The start gantry (`trackside/start-gantry`, T-601) is sized so its legs stand on the pit wall line (`legX` is the leg centre in sprite heights).
- Colours: `BROADCAST.trackside`. `sideOnStrips` in `game/props.js` is no longer used by the renderer; it stays for its tests.

## game/ai.js (T-302)

```js
export function buildPaceMap(track, segments, config = CONFIG.ai) // returns PaceMap
// PaceMap: { corner: number[], line: number[] }, one value per segment.
//   corner[i]  speed cap in m/s: segment.gripSpeed (T-319; apex_kmh / 3.6 blended at the corner ends), or Infinity
//   line[i]    racing-line x in half-widths: 0 on straights, toward the inside of the corner
//              (negative for left corners) by up to config.lineInset, blended over config.lineBlendM

export function createAiCar(team, gridSlot, config = CONFIG.ai) // returns AiCar
// AiCar is a Car (same shape and physics as createPlayerCar) plus:
//   { id, team, name, slot, skill, isAi: true, update(dt, segments, ctx) }
// ctx: { pace: PaceMap, cars: Car[] }   cars lists every other car, player included

export function gridSlotToSkill(index, config = CONFIG.ai) // config.skills[index], clamped to the list
export function skillPace(skill, config = CONFIG.ai)        // { corner, share } (T-316)
export function brakeFromSpeed(cap, distance, share, carCfg = CONFIG.car) // m/s (T-316)
```

`createAiCar` builds on `createPlayerCar` and drives it with a synthetic input `{ steer, throttle, brake }`, so the player physics and `updateOffTrack` apply unchanged. The AI never reimplements the off-track rule. `slot` is the grid slot (0 is pole).

**Same car, skill in the driving (T-316).** Each AI car owns a `createAero()` and a `createBattery()`, exposed as `car.aero` and `car.battery`, and passes `combineMods(aero.modifiers(), battery.modifiers())` to the car update, exactly as `main.js` does for the player. Top speed and throttle are the car's: no skill scaling. `skill` is a pace factor (1 is the reference driver; lap time is close to `referenceLapS / skill`), and it shows in two places from `skillPace(skill)`:
- corner speed: `corner = min(cornerMax, 1 + cornerSkillGain * (skill - 1))`, and each cap is `pace.corner[i] * corner`. `cornerMax` (null) defaults to `1 + car.cornerMargin`: the AI never plans past the car's own corner limit (T-319), so a high skill gains only in braking past that point;
- braking point: the AI plans with `share = clamp(brakeShare + brakeShareGain * (skill - 1), brakeShareMin, 1)` of the real full-brake decel (`car.brake` curve with `brakeLowFactor`, plus drag).

Each step: find the segment, read `pace.line` for the target x, steer with `steerGain * (targetX - x)` plus a feed-forward against centrifugal drift (scaled by the aero mods), clamped to `[-1, 1]`. Look ahead up to `lookAheadM`: for each capped segment ahead, `brakeFromSpeed(cap * corner, max(0, distance - speed * brakeLeadS), share)` is the highest speed from which the car can still brake to the cap (`brakeLeadS`, T-319, absorbs the brake band's lag so the car does not arrive over the limit). The target is the minimum of those (Infinity on a clear straight). Throttle 1 below the target, coast within `throttleBand` above it, then brake rising to 1 over `brakeBand`.

Aero: the AI asks to open whenever the segment is an aero zone and it is not braking; the shared auto-close on brake applies. Battery: harvest under braking as the player does. Boost while on throttle when either the car ahead (nearest by z, any lane) is within `battery.overtakeGapS` (gap = dz / max(speed, gapMinSpeed)) and no corner cap is within `boostAttackM`, or charge is at least `boostCharge` and no corner cap is within `boostStraightM`, or (with `ai.defendBoost`, T-317) the nearest car behind is within `battery.overtakeGapS` and no corner cap is within `boostAttackM`. The gap is passed to the battery, so the overtake bonus applies.

**Pit strategy (T-601).** `buildPaceMap` also returns `pit` (track.pit) and `lap`. With `car.pit` attached and `ctx.race = { laps, distance(id) }`, the AI decides once per lap, when it passes `aiDecideM` before `pit.entry_m`: `wantsPit({ distance, laps, lap, wear, rate }, pitPlan(id, skill))` stops when, at the reference wear rate (`tyres.rate * tyres.refLoad` per meter), the car would run more than `plan.cliffLaps` laps past the cliff before the finish, at least `aiPitMinLapsLeft` laps remain, and `plan.pitAt` of the race is done. `pitPlan` seeds `cliffLaps` from `aiCliffLaps` (plus `aiCliffLapsSkillGain * (skill - 1)`) and `pitAt` from `aiPitAt` per car id. On Valle this gives: 2 laps, nobody stops; 3 laps, about half the field; 5 laps, everyone, on different laps. A pitting car moves to `±0.85` on the pit side `aiApproachM` before the entry, then targets the lane centre and brakes (its normal braking plan) to the limit at the entry limiter line; in the lane it holds the limit. After its stop it hugs the lane's inner edge (`aiLaneHug`) until the wall ends, then rejoins its line. If it reaches the wall still on the track side, it gives up the stop for that lap. Cars in the lane and cars on the track ignore each other for overtaking.

Overtaking: if a car ahead is closer than `overtakeGapM` in z and within `carWidth * 2` in x, shift the target x by `overtakeShift` toward the side with more room, at no more than `shiftRate` half-widths per second, and return to the line when clear. Clamp the target x to `[-0.85, 0.85]` so the AI stays on the road.

## game/race.js (T-305)

```js
export function gridPosition(slot, lapLength, config = CONFIG.race) // { z, x }
// z = lapLength - gridFirstM - slot * gridGapM, x = -gridLateral for even slots, +gridLateral for odd

export function createRace(entries, lapLength, config = CONFIG.race) // returns Race
// entries: [{ id, name, team, isPlayer }]
// Race: {
//   start()                      lights out: the clock runs
//   update(dt, positions)        positions: { [id]: { z, speed, inPit?, pitStops? } }, once per fixed step
//   addPenalty(id, seconds)
//   state()                      { phase: 'grid' | 'racing' | 'over', time, laps, cars: RaceCar[] }  cars sorted by position
//   results()                    ResultRow[], classified order
// }
// RaceCar: { id, name, team, isPlayer, position, distance, lap, lapTime, lastLap, bestLap,
//            gapAhead, gapLeader, finished, finishTime, penalty, pitStops, inPit }
// ResultRow: { position, id, name, team, isPlayer, laps, totalTime, bestLap, penalty, finished, pitStops }
```

`distance` is continuous meters. It starts at `z - lapLength` for grid cars (they sit behind the line) and accumulates the wrapped step delta of `z`, so a lap wrap adds forward distance and a reset adds backward distance. `lap` is `clamp(floor(distance / lapLength) + 1, 1, laps)`. A lap time is recorded each time `distance` crosses a multiple of `lapLength` going forward past its previous maximum. A reset that moves a car back and forward again does not record a second time for the same line. `gapAhead` and `gapLeader` are seconds: distance to the car ahead (or leader) divided by `max(speed, intervalMinSpeed)`, `null` for the leader. A car finishes when `distance >= laps * lapLength`. `finishTime` is interpolated inside the step. `phase` becomes `'over'` when the player finishes. `results()` ranks finished cars by `finishTime + penalty`, then unfinished cars by distance. `pitStops` and `inPit` (T-601) are copied from `positions` when given (default 0 and false); the lane runs beside the straight, so timing needs no pit case. Pure: no DOM, no `performance.now`.

## game/collisions.js (T-303)

```js
export function carsOverlap(a, b, lapLength, config = CONFIG.collisions) // boolean, wraps z
export function startSpin(car, config = CONFIG.collisions) // sets car.spin and car.hold
export function resolveCollisions(cars, segments, dt, config = CONFIG.collisions) // returns CollisionEvent[]
// CollisionEvent: { type: 'car' | 'prop', car: Car, other?: Car, sprite?: object, spun: boolean }
```

All cars share one list. A car box is `carLength` meters along `z` and `carWidth` half-widths across `x`, centred on `(z, x)`. Two boxes overlap when `|dz| < carLength` (wrapped) and `|dx| < carWidth`. On overlap, the rear car (smaller z along the lap) has its `z` set to `front.z - carLength`, its speed capped at `front.speed * rearSpeedFactor`, and both cars push apart by `bumpPush` in `x`. If the closing speed exceeds `spinClosingSpeed`, the rear car spins.

Props: for each car, check `segment.sprites` of the segment under it and the next one. A sprite with `hitWidth > 0` hits when `|car.x - offset| < hitWidth / 2 + carWidth / 2`. A hit multiplies speed by `propSlowFactor`. Above `propSpinSpeed` it also spins. The car stores `car.lastProp` and `car.propCooldown` (seconds) so one prop hits once per `propHitCooldown`.

Pit lane (T-601): two cars never touch when either has `car.inPit`, or when the segment under the first has `pit.wallX` and they are on opposite sides of the wall line. Cars in the lane ghost, so a car held at its box never blocks the lane.

`startSpin` sets `car.spin = spinHold`, `car.speed *= spinSpeedFactor`, and `car.hold = max(car.hold, spinHold)`. The existing hold rule in `car.js` keeps the car stopped and ignoring throttle. `resolveCollisions` counts `car.spin` down by `dt` each step. Off-road slowdown and reset stay in `updateOffTrack`; collisions never reimplement them. Spin has no new physics in `car.js`.

## game/pit.js (T-601)

```js
export function createPitLane(track, segments, teams, config = CONFIG.pit) // returns PitLane, one per race
// PitLane: { boxes: Map<teamId, z>, limit: m/s, attach(car), update(cars, dt) }
// car.pit: { phase: 'out' | 'stopped' | 'served', inLane, limiter, stops, hold, stopS, boxZ, prevZ, x }; car.inPit: boolean
export function pitBoxes(track, teams, config = CONFIG.props) // Map teamId -> box z
export function inPitLane(x, segment)    // past segment.pit.wallX where walled, past pit.inner in the blends
export function inLimiterZone(z, track)  // between track.pit.limiter_m[0] and [1], wrapping the lap
export function toLimiterLine(z, track)  // meters forward to the entry limiter line
export function seededRandom(seed), hashSeed(text) // deterministic spreads for the AI
```

A stop is optional: no rule requires one. Boxes: each team's box is the centre of the first garage bay framed in its colour (the first `trackside/garage` prop, split by the T-314 `garageBays`; bay `j` is team `j` of `data/teams.json`). On Valle the boxes sit at 0, 10, ..., 50 m, all inside the walled, limited lane.

`main.js` creates the `PitLane` in `buildRace`, attaches every car, and calls `update(allCars, dt)` once per step after the cars moved, collisions ran and `z` was wrapped. Per car: `inLane` from `inPitLane`; `limiter` is `inLane && inLimiterZone`; while it is on, speed above `limitKmh` falls at `limiterDecel` to the limit (player and AI, any throttle). A car in the lane in phase `out` whose step crosses its `boxZ` stops: `z = boxZ`, speed 0, held for `stopS` (AI: `stopS ± aiStopSpreadS`, seeded by car id and stop count). Then `car.tyres.fit()`, `stops += 1`, phase `served`, and the car drives out under the limiter. `served` resets to `out` once the car leaves the pit range, so there is one stop per pass. The stop is automatic: no extra controls on keyboard, pad or touch. Qualifying has no `PitLane` (no limiter, no stop).

The measured cost of a stop on Valle (skill-1 reference, no wear, stop on lap 1 of 2) is 19.7 s against staying out.

HUD: `drawHud` takes `pitLabel` (`'PIT LIMITER'`, or `'PIT STOP 1.7'` while held), drawn as a panel at the top centre (`CONFIG.pit.hud`). The tower shows a `PIT` tag next to a car with `inPit` (`TowerRow.pit`). `deriveEvents` adds a `pit` lower third when the player or the leader turns into the lane (`inPit` false to true), id `pit:${carId}:${stopNumber}`.

## Track data

`src/data/tracks/valle.json` holds 24 sections (12 straights, 12 corners) totaling 3,930 m, plus sectors, aero zones, a first pass at prop placement, and backdrop layer names. Each section has `length_m`, `curve`, `elev_start_m`, `elev_end_m`, and for corners `dir`, `angle_deg`, `radius_m`, `apex_kmh`. The geometry was generated from real angles and radii, so the lap closes.

An optional track-level `runoff` list sets the surface beside the road (T-315), relative to sections so it survives edits:

```json
"runoff": [{ "section": "T1", "side": "right", "surface": "gravel", "before_m": 120, "after_m": 40 }]
```

`surface` is `grass`, `gravel` or `asphalt`; `buildSegments` maps any other name to grass. The range runs from `before_m` before the section start to `after_m` past its end and may wrap the start line. `buildSegments` sets `segment.runoff = { left, right }` on every segment (default `'grass'`). The outside of a left (`curve < 0`) corner is `'right'`. `renderRoad` paints non-grass run-off from the road edge out to `CONFIG.road.runoffDrawWidth` (2.5, same as `CONFIG.car.wallEdge`), using theme keys `gravel` and `runoff` ({ light, dark }).

An optional track-level `pit` object adds a pit lane beside the road (T-314; drivable since T-601):

```json
"pit": { "side": "left", "entry_m": 3780, "exit_m": 510, "offset": 1.6, "width_m": 9, "blend_m": [140, 60], "wall_offset": 1.38, "limiter_m": [3925, 440] }
```

`offset` is the lane's inner edge in road half-widths from the centre line, `width_m` its width, `blend_m` the length over which the outer edge grows from the inner edge at the entry and shrinks back at the exit (smoothstep); one number for both, or `[entry, exit]` (T-601: Valle's entry blend is 140 m so a car can cross from the racing line into the lane before the wall starts). The range runs from `entry_m` to `exit_m` and may wrap the start line. `buildSegments` sets `segment.pit = { side, inner, outer, outerEnd }` (half-widths; `outer` at the segment start, `outerEnd` at its end) on every segment whose midpoint is in range, plus `limitAt` (meters into the segment) where a `limiter_m` line falls. Other segments have no `pit` field. Over the whole range (blends included, T-601), `segment.runoff[side]` is `'asphalt'`, so the entry and exit roads drive as asphalt. Where the lane is full width, `segment.pit.wallX` is `wall_offset` (half-widths): the pit wall line (T-601). On Valle the lane ends (exit blend done) at 510 m, before the T1 150 m board at 518 m; the full-width lane and the wall run 3920 m to 450 m; the limiter lines sit at 3925 m and 440 m. On the lane side of a `pit` segment the run-off band is drawn out to the wall limit (`pit.outer + CONFIG.car.pitWallMargin`, at least `runoffDrawWidth`). `renderRoad` paints the lane after the run-off band and before the kerb: asphalt (`pitLane`), a white edge line on each side (`pitLine`, `CONFIG.road.pitLineRatio`) and the speed-limit lines (`CONFIG.road.pitLimiterM` long). The pit wall and garages are `sideOn` props in `track.props` (`trackside/pit-wall`, `trackside/garage`), drawn by `engine/sideOn.js`; garage door frames cycle through the colours in `data/teams.json`.

## v1 contracts (M4, M5, M7)

These contracts cover everything left for v1. Config blocks and theme keys for all of them are listed in `v1 config blocks` below. The orchestrator adds them to `src/config.js` and `src/theme/broadcast.js` before the first v1 wave, as it did for M3, so parallel tasks only change values inside their own block.

### Who edits what

- `src/main.js`: only integration tasks, one at a time, in this order: T-306, T-404, T-506, T-701. T-702 may make small edits last. After v1: T-311 (one line, reaction format), then T-205, then T-206. No other task touches `main.js`. A module task that needs a hook there writes it under Notes.
- `src/game/car.js`: T-401, then T-315 (surfaces), then T-601 (pit wall, wall limit, tyre grip).
- `src/input/input.js`: T-201, then T-204 (touch merge).
- `src/theme/broadcast.js`: keys are pre-added; T-505 changes values and swaps hard-coded colors for theme keys in the hud and ui modules.
- Every other new file has one owning task, named in its section.
- Pure logic modules (`aero`, `battery`, `session`, `finish`, `gamepad` parsing, `hud/format`, `hud/events`, `hud/lowerthirds`, `ui/screens`, `ui/settings` logic) import no DOM, canvas, `window`, `navigator`, `performance.now` or `Math.random`. They are tested in Vitest with plain objects. Drawing modules take a `ctx` and are checked by eye.

### Car modifiers (car.js, T-401)

```js
// Mods: { accelScale, maxSpeedScale, centrifugalScale, steerScale }, every field defaults to 1.
export const NO_MODS = { accelScale: 1, maxSpeedScale: 1, centrifugalScale: 1, steerScale: 1 };
export function combineMods(...mods) // multiplies each field; undefined entries are skipped

// Car.update gains an optional 4th argument:
//   update(dt, inputState, segment, mods = NO_MODS)
// accel uses cfg.accel * accelScale. The throttle speed cap is cfg.maxSpeed * maxSpeedScale. The curve push uses
// cfg.centrifugal * centrifugalScale. Steering uses cfg.steerRate * steerScale. speedRatio stays speed / cfg.maxSpeed
// (the unscaled value), so it may pass 1 under boost. With no 4th argument the car behaves exactly as before.

export function spriteForSteer(steer, aeroOpen = false, config = CONFIG.car)
// aeroOpen true and |steer| <= threshold returns { name: 'car/rear-open', flip: false }. Turn frames and the closed
// frame are unchanged. Existing two-argument callers that pass a config object as arg 2 must be updated by T-401.
```

AI cars never pass `mods`. They stay closed and boost-free in v1.

### game/tyres.js (T-601)

```js
export function createTyres(config = {}) // returns Tyres. config: CONFIG.tyres overrides plus { laps, lapLength } or { rate }, and optional { wear }
// Tyres: {
//   rate                                         wear per meter of reference driving; 0 = wear off
//   update(dt, { speed, lateral, brake, throttle, surface })   once per fixed step (car.js calls it)
//   state()                                      { wear: 0..1, grip, cliff }   cliff: wear >= warnShare * cliffWear
//   fit()                                        fresh tyres: wear 0, grip 1
//   setWear(w)                                   debug and tests
// }
export function wearRate(laps, lapLength, config) // cliffWear / (cliffShare * laps * lapLength * refLoad); 0 below minLaps
export function gripAt(wear, config)              // 1 -> gripAtCliff (linear) at cliffWear -> minGrip at 1 (fast fall, 1 - (1 - t)^2)
export function wearStep(dt, input, config)        // speed * dt * load + spinM * spin * dt
export function surfaceScale(surface, config)      // kerbScale on kerbs, offScale on any run-off, else 1
```

Pure, no DOM. `load = (1 + lateralGain * |lateral| + brakeGain * brake) * surfaceScale(surface)`; `lateral` is the share of the steer limit the corner uses (`curve * centrifugal * centrifugalScale * speedRatio^2 / (steerRate * steerScale)`), `spin = throttle * max(0, 1 - speed / spinSpeed)`. `refLoad` is the mean load of a clean skill-1 lap of Valle (measured 1.22; 1.18 after T-319), so with no stop a reference driver reaches the cliff at `cliffShare` of the race distance at any lap count from 2 to 5. Races shorter than `minLaps` (2) and qualifying have no wear. Wear is always on in a race: there is no setting for it.

Every car (player and AI) holds `car.tyres` (main.js sets it per session; `createPlayerCar` starts with `null`, meaning grip 1 and no wear). `car.update` reads `grip` and applies it: the curve push is divided by `grip` (corner speed at the slide limit scales with grip), brake decel is multiplied by `grip`, and throttle accel by `traction = grip + (1 - grip) * min(1, speed / tractionSpeed)`. Top speed is unchanged. The AI multiplies its corner caps and its planned brake share by its grip (quantized to 0.005) and divides its centrifugal feed-forward by it.

T-319 recheck (corner grip limit, good human at `gripSpeed * 1.03` with full braking): pit loss 19.9 s; lap loss at wear 0.5 / 0.8 / 1: 1.35 / 10.8 / 21.1 s. 3 laps: no stop 210.4 s, best one stop (end of lap 2) 211.3 s. 2 laps: no stop wins by 6.1 s. 5 laps: one stop (lap 2 or 3) wins by 13.2 s. Tyre values unchanged but `refLoad`.

Grip is steep on purpose. Corner speed is linear in grip here, and a stop costs about 19.7 s; for worn tyres to cost about what a stop does on 3 laps, dead tyres must lose about 20 s a lap (T-601 sim, good-driver reference: grip 0.88 costs 5.3 s a lap; wear 0.5 / 0.8 / 1 cost 1.4 / 11.5 / 22.4 s). Result on 3 laps: no stop 214.7 s, best one stop 215.6 s. 2 laps: no stop wins by 6.4 s. 5 laps: one stop wins by 12 s.

### game/aero.js (T-401)

```js
export function createAero(config = CONFIG.aero) // returns Aero
// Aero: {
//   update(dt, { want, inZone, brake })   once per fixed step. want = input.state.aero, inZone = segment.aeroZone
//   state()                               { open: boolean, amount: 0..1, inZone, armed }
//   modifiers()                           Mods, blended by amount
//   reset()                               closed, amount 0
// }
```

`open` is true when `want && inZone && brake < autoCloseBrake`. `amount` moves toward 1 when open and toward 0 otherwise, at `1 / switchSeconds` per second. `armed` is `want && !inZone` (the toggle is on and waiting for a zone). Open mode is the low-drag straight mode: `modifiers()` lerps from `NO_MODS` to `{ accelScale: openAccelScale, maxSpeedScale: openMaxSpeedScale, centrifugalScale: openCentrifugalScale, steerScale: openSteerScale }` by `amount`. Closed mode is the default downforce mode, so a missed toggle never costs speed in a corner. Zones come from `valle.json` sections with `aero_zone` (`segment.aeroZone`).

### game/battery.js (T-402)

```js
export function createBattery(config = CONFIG.battery) // returns Battery
// Battery: {
//   update(dt, { brake, throttle, speed, boost, gapAhead })
//   state()       { charge: 0..1, boosting, overtake, empty, low }
//   modifiers()   Mods, NO_MODS unless boosting
//   reset()       charge = startCharge
// }
```

`charge` is a unitless 0..1. Harvest: while `brake > 0`, `charge += harvestPerSecond * brake * min(1, speed / harvestRefSpeed) * dt`. Boost: `boosting` is true when `boost && throttle > 0 && charge > minToBoost`; then `charge -= drainPerSecond * dt` (never below 0). `overtake` is true while boosting and `gapAhead != null && gapAhead <= overtakeGapS` (`gapAhead` is the player's `RaceCar.gapAhead`). Boost modifiers are `{ accelScale: boostAccelScale, maxSpeedScale: boostMaxSpeedScale }`. Overtake modifiers are `{ accelScale: overtakeAccelScale, maxSpeedScale: overtakeMaxSpeedScale }`. `empty` is `charge <= minToBoost`. `low` is `charge <= lowWarn`. Charge clamps to `[0, 1]`. The battery never changes `car.speed` directly. The player alone uses it in v1.

### hud/meters.js (T-403)

```js
export function meterLayout(viewport, config = CONFIG.meters, device) // { aero, battery, tyres }: Rect = { x, y, w, h }
export function batteryColor(state, theme, nowS) // string; accent normally, warn when low (flashes at flashHz), boost color while boosting
export function tyreColor(state, theme, config = CONFIG.tyres) // accent; warn from warnShare * cliffWear; danger from cliffWear (T-601)
export function drawMeters(ctx, viewport, theme, data, nowS = 0) // draws the meters
// data: { aero: Aero.state(), battery: Battery.state(), tyres?: Tyres.state(), device: 'keyboard' | 'pad' | 'touch' }
```

Tyre meter (T-601): `TYRES` label, `WEAR n%` on the right, and a bar showing the life left (`1 - wear`) in `tyreColor`. On keyboard and pad it sits `gap` above the aero meter; on touch (`hudTouch`) `gap` below the battery, clear of the touch zones.

Layout and `batteryColor` are pure and tested. The aero meter is a labelled pill: `OPEN` (accent), `CLOSED` (neutral) or `ARMED` (outline), with a thin bar for `amount`. The battery meter is a horizontal bar with a `BOOST` or `OVERTAKE` tag while active. Colors come from `theme.hud`.

### input/gamepad.js (T-201)

```js
export function readPad(pad, rest, config = CONFIG.input.pad) // returns PadState | null
// PadState: { steer, throttle, brake, buttons: { aero, boost, pause, confirm, back, controls, up, down, left, right } }
//   steer -1..1, throttle and brake 0..1, every button a boolean (held)
export function pickPad(pads) // first connected gamepad or null; pads is navigator.getGamepads() output
export function createPadRest() // { captured: false, values: {} }; readPad fills it on the first reading of a pad
```

`createInput(target = window, config = CONFIG.input, getPads = () => navigator.getGamepads?.() ?? [])` merges the pad into the same state. `Input.state` keeps `{ steer, throttle, brake, aero, boost }` and gains `device: 'keyboard' | 'pad'`. When `pickPad(getPads())` returns a pad, `device` is `'pad'` and the pad owns steer, throttle and brake (0 when idle, even with arrow keys down). Pad buttons feed `aero` (toggle on press, like Space), `boost` (held) and `pressed()`. Keyboard presses for aero, boost and pause still work with a pad connected. `pressed(action)` gains these actions, from keys and pad buttons: `'confirm'` (Enter; pad A), `'back'` (Backspace; pad B), `'controls'` (C; pad Back), `'up'`, `'down'`, `'left'`, `'right'` (arrows and WASD presses; pad d-pad). `'pause'` stays Esc or P, pad Start. Screens decide what `pause` and `back` mean in context. Axis map and button indices live in `CONFIG.input.pad`. The rest value of each throttle and brake axis is the first reading after the pad connects (wheels often rest at -1 or +1). Full throw is 1. With a `standard` mapped pad, triggers 6 and 7 read through `button.value`.

### Broadcast HUD (T-502)

```js
// hud/format.js (pure)
export function formatTime(seconds)                // '1:14.382', or '--:--.---' for null
export function formatGap(seconds)                 // '+1.482', '' for null
export function shortName(name, chars = CONFIG.tower.nameChars) // 'KOV'
export function towerRows(raceState, playerId, config = CONFIG.tower) // TowerRow[]
// TowerRow: { position, id, code, team, color, isPlayer, gap, lapText, pit }   pit: car in the pit lane (T-601)  gap is gapLeader for the leader row blank, else gapAhead

// hud/events.js (pure)
export function deriveEvents(prev, next, playerId) // LowerThirdEvent[]; prev may be null
// LowerThirdEvent: { kind: 'fastest-lap' | 'personal-best' | 'overtake' | 'penalty' | 'final-lap' | 'pit', title, subtitle, id }

// hud/lowerthirds.js (pure queue)
export function createLowerThirds(config = CONFIG.lowerThirds) // returns LowerThirds
// LowerThirds: { push(event), update(dt), current() }   current(): { event, age, alpha: 0..1, slide: 0..1 } | null
//   one card at a time, FIFO, each shown for showSeconds with fadeSeconds in and out; a duplicate id is dropped

// hud/tower.js, hud/lights.js (drawing)
export function drawTower(ctx, viewport, theme, rows, config = CONFIG.tower)
export function drawLowerThird(ctx, viewport, theme, current)
export function drawLights(ctx, viewport, theme, startState, config = CONFIG.lights) // five circles from Start.state().lightsOn
```

`deriveEvents` compares two `Race.state()` snapshots: a new best lap for any car is `fastest-lap` when it is the overall best, `personal-best` for the player otherwise; a position change of the player is `overtake` (gained) only; a new `penalty` is `penalty`; the leader starting the last lap is `final-lap` once. Event ids are `${kind}:${carId}:${lap}`.

### hud/hud.js (T-506)

```js
export function drawHud(ctx, viewport, theme, hud, nowS) // draws tower, meters, lights, lower third and the lap and speed readout
// hud: { race: Race.state(), playerId, start: Start.state(), aero, battery, tyres?, pitLabel?, device, lowerThird, speed, lapTime, showTower }
```

This file only composes the modules above. T-506 writes it. Until then `main.js` imports `meters.js`, `tower.js` and `lights.js` directly.

### game/session.js (T-501)

```js
export function aiQualifyingTime(opponentIndex, config = CONFIG.session, aiConfig = CONFIG.ai) // seconds
export function buildGrid(times) // times: [{ id, name, team, isPlayer, time, opponentIndex }] -> GridRow[] sorted by time, slot 0 is pole
// GridRow: { slot, id, name, team, isPlayer, time, opponentIndex }   opponentIndex is null for the player

export function createQualifying(lapLength, config = CONFIG.session) // returns Qualifying
// Qualifying: {
//   start()                          rolling start state; the car should be placed with qualifyingStart()
//   update(dt, { z, speed })          once per fixed step; z is the lap-wrapped position
//   skip()                           ends the session with no time set (player times as dnf)
//   state()                          { phase: 'ready' | 'out' | 'timed' | 'done', elapsed, lapTime, bestLap, timeLeft }
//   result()                         { playerTime: number | null } once phase is 'done', else null
// }
export function qualifyingStart(lapLength, config = CONFIG.session) // { z, x, speed } for the player car

export function createWeekend(teams, config = CONFIG.session) // returns Weekend
// Weekend: {
//   finishQualifying(playerTime, aiConfig?) builds the grid from AI times and the player's time (null sorts last)
//   grid()                           GridRow[] | null
//   playerSlot()                     number | null
//   reset()
// }
```

`aiQualifyingTime(i) = referenceLapS / skills[i] ** paceExponent + aiOffsetsS[i]` (`paceExponent` 0.7 since T-319), using `aiConfig.skills` (main.js passes the difficulty-scaled `aiConfigFor(settings)`, T-317; default `CONFIG.ai`). It is deterministic, so no AI car is simulated during qualifying. Phases: `ready` until `start()`, `out` while the car runs up to the line, `timed` after it crosses the line (the lap clock runs), `done` when one full lap is timed, when `maxSeconds` of `elapsed` pass (then `playerTime` is null), or on `skip()`. Distance uses wrapped `z` deltas as `race.js` does, so a reset does not double count. `createWeekend` takes the `teams` array from `teams.json`, finds the player team by driver `"You"`, and gives each AI team an `opponentIndex` in team order, matching T-306. The grid rows feed `gridPosition(slot, ...)`, and T-506 replaces the fixed `CONFIG.race.playerSlot`.

### game/finish.js (T-504)

```js
export function createFinish(config = CONFIG.finish) // returns Finish
// Finish: {
//   start(position)       begin; position is the player's classified position
//   update(dt)            once per fixed step
//   skip()                jump to 'done'
//   state()               { phase: 'idle' | 'flag' | 'cut' | 'parc' | 'done', t, phaseT, progress, position }
// }
```

Phases and lengths come from `CONFIG.finish`: `flag` (`flagS`, normal view with the chequered flag overlay), `cut` (`cutS`, side-view scene), `parc` (`parcS`, car at rest, parc fermé board), then `done`. `progress` is 0..1 inside the current phase. The finish sequence starts when `Race.state().phase` becomes `'over'`. Owner of the sequence state is `finish.js`; owner of its drawing is `ui/finishScene.js`; owner of the hook-up is T-506. During `flag` and `cut` the player car coasts with `throttle 0` and `brake 0.3`, and the AI keep driving.

```js
// ui/finishScene.js (drawing)
export function drawChequeredFlag(ctx, viewport, theme, progress)            // waving flag overlay for the 'flag' phase
export function drawSideCut(ctx, viewport, theme, progress, { color, open })  // 'cut': side car slides across, uses car/side-open or car/side-closed
export function drawParcFerme(ctx, viewport, theme, progress, { position, name, time, color }) // 'parc'
```

### ui/cards.js (T-503)

```js
export function gridCardRows(grid) // GridRow[] -> [{ slot, text, code, color, isPlayer, timeText }]
export function resultsCardRows(results) // ResultRow[] -> [{ position, code, color, isPlayer, timeText, bestText, penaltyText }]
export function drawGridCard(ctx, viewport, theme, rows, { title, hint })    // two-column starting grid, player row highlighted
export function drawResultsCard(ctx, viewport, theme, rows, { title, hint }) // classification table, player row highlighted
```

Row builders are pure and tested. `timeText` uses `formatTime` from `hud/format.js` and a gap form for results (`+3.214`). A row with `finished` false shows `DNF`. The cards draw on the same canvas over a dimmed frame.

### input/touch.js (T-204)

```js
export function touchLayout(viewport, config = CONFIG.input.touch) // pure
// -> { steer: Rect, throttle: Rect, brake: Rect, aero: Rect, boost: Rect, pause: Rect }   Rect: { x, y, w, h } in canvas px
export function readTouch(pointers, layout, config = CONFIG.input.touch) // pure
// pointers: Array<{ id, x, y, startX, startY }> in canvas px, the touches down right now
// -> { steer: -1..1, throttle: 0|1, brake: 0|1, buttons: { aero, boost, pause } }  buttons are booleans (held)
export function createTouch(canvas, config = CONFIG.input.touch) // DOM wrapper
// -> { pointers(), used, dispose() }
//    pointers() returns the current touch list in canvas px (client coords scaled by canvas.getBoundingClientRect to render size)
//    used is true once any pointerdown with pointerType 'touch' has happened
//    pressed taps: taps(), which returns and clears [{ x, y }] for touches that ended within tapMaxS and tapMaxPx of their start
```

Steering is a drag thumb: a touch that **starts** inside `steer` owns steering until it lifts; `steer = clamp((x - startX) / steerRadius, -1, 1)`, 0 inside `steerDeadzone` (as a fraction of `steerRadius`, rescaled like the pad deadzone). A touch is assigned to the zone it started in and keeps it while it moves. Throttle and brake are 1 while a touch that started in their rect is down. Two touches in `steer` use the first.

`createInput(target, config, getPads, touch = null)` gains a 4th argument. `device` becomes `'keyboard' | 'pad' | 'touch'`. Last used wins: a touch sets `'touch'`, a key down sets `'keyboard'`, a pad reading past its deadzone or a button press sets `'pad'`. When `device` is `'touch'`, touch owns steer, throttle and brake. Touch `aero` toggles on press. Touch `boost` is a tap that stays on (T-325) until another tap, the brake, or `input.endBoost()` (`main.js` calls it when the battery is empty and at each new session); on keys and pads it is held. `update(dt, live)` with `live` false (menus, pause) does not switch touch aero or boost. `pause` feeds `pressed('pause')`. Menu taps are not `Input`'s job: `main.js` reads `touch.taps()` and hit-tests them against screen row rects (T-205).

Touch UI helpers (T-205), all pure except the draw functions: `ui/touchOverlay.js` exports `drawTouchOverlay(ctx, layout, theme, state)`, `drawBackButton(ctx, viewport, theme)`, `touchBackRect(viewport)`, `pointInRect(rect, x, y)`. `ui/title.js` exports `menuRowRects`, `titleRowRects(viewport, menu)`, `rowIndexAt(rects, x, y)`; `drawMenuPanel` draws from `menuRowRects` so hit rects match. `ui/settings.js` exports `settingsRowRects(viewport, menu)` and `settingsTap(viewport, menu, point)` returning `{ index, delta, back }`. `controlsRows('touch')` lists the touch controls.

Best-lap ghost (T-603): `game/ghost.js` is pure logic. `createRecorder(config, lengthM)` has `start()`, `sample(t, z, x, steer, open)` (keeps one sample per `1/CONFIG.ghost.hz`) and `lap()` -> `{ samples, hz, lapS, lengthM }`, where `samples` is a flat array of z (wrapped), x, steer, open per sample. `ghostAt(lap, t)` interpolates (z wraps across the lap line) and returns null past `lapS`. `encodeLap` writes `version;hz;lapS;lengthM;z,x,steer,open ...`; `decodeLap` returns null for bad data or a version other than `CONFIG.ghost.version` (2 since T-319: laps stored under the old physics are dropped). `storageKey(trackId)` is `lightsout.ghost.<trackId>`. `saveIfBest(storage, trackId, lap)` stores only a strictly faster lap. main.js records while the qualifying phase is `timed` (a reset drops back to `out` and restarts the recording), saves on a timed finish, and draws the stored lap as a translucent copy of the player car (`CONFIG.ghost.alpha`) in the AI depth sort during qualifying. `?noghost=1` hides it.

Touch HUD layout (T-208): `CONFIG.hudTouch` holds the positions used when `device === 'touch'`; keyboard and pad layouts are unchanged. `meterLayout(viewport, config, device)` puts the aero and battery meters in a column under the speed panel (right edge 88 px in, top y 100). `readoutRect(viewport, hasLap, device)` (hud/hud.js) moves the speed panel left of the pause button. The tower shows 5 rows at y 10 so it ends above the steer zone (y 140); `towerConfig()` and `lowerThirdConfig()` (hud/tower.js) merge the touch overrides, and the lower third sits at x 410, width 280, above y 470. `qualiBannerRect(viewport)` (ui/touchOverlay.js) is the qualifying banner and the touch skip target; its text reads "Tap here to skip (no time)" on touch. `tests/hud/touchHud.test.js` checks every rect against `touchLayout`.

Mobile shell (T-325): `mobile.js` exports `isStandalone(win)`, `needsHomeScreenTip(win)` (iPhone browser, not installed) and `enterFullscreen(win)` (fullscreen then landscape lock, refusals ignored). `main.js` calls `enterFullscreen` on a touch `pointerup` outside play and on turning to landscape. iPhone Safari has no page fullscreen: `index.html` `#tip` points to Add to Home Screen, on the title only, until dismissed (`CONFIG.screens.tipStorageKey`). `public/` holds the web app manifest and icons. Hiding the page pauses quali and race.

### ui/controls.js (T-202)

```js
export function controlsRows(device = 'keyboard', config = CONFIG.input) // [{ action, keys }]  pure
export function drawControlsScreen(ctx, viewport, theme, rows, { title, hint })
```

Rows: steer, throttle, brake, aero, boost, pause, controls. For `'pad'` the keys column names the configured buttons ('A', 'RT') from `CONFIG.input.pad.labels`. No `main.js` edit; T-701 owns the key hook.

### ui/screens.js, ui/title.js, ui/settings.js (T-701)

```js
// screens.js (pure)
export function createScreens(initial = 'title') // returns Screens
// Screens: {
//   state()          { screen, overlay }   screen: 'title' | 'quali' | 'grid' | 'race' | 'finish' | 'results'; overlay: null | 'controls' | 'settings' | 'pause'
//   send(event)      returns true if the event changed state. Events: 'start' | 'qualiDone' | 'go' | 'raceOver' | 'finishDone' | 'restart' | 'toTitle' | 'openControls' | 'openSettings' | 'back' | 'pause'
//   isPlaying()      true when screen is 'quali' or 'race' and overlay is null (the car may move)
//   isRacing()       true when screen is 'race' and overlay is null
// }
export function createMenu(items) // items: [{ id, label, kind: 'action' | 'choice', options? }] -> Menu
// Menu: { index, move(delta), activate() -> id | null, change(delta) -> { id, value } | null, value(id), setValue(id, v), items }
```

Transitions: `title` --start--> `quali` --qualiDone--> `grid` --go--> `race` --raceOver--> `finish` --finishDone--> `results` --restart--> `quali` or --toTitle--> `title`. `openControls` and `openSettings` set the overlay from `title`, `quali` (controls only), `race` (controls only) or `pause`. `pause` toggles the `'pause'` overlay in `quali` and `race`; `back` closes any overlay, or from `grid` does nothing. In `finish`, `back` or `restart` maps to `finishDone` (skip). The main loop calls `finish.update` only in `finish`, `race.update` only when `isRacing()`.

```js
// settings.js (pure, storage injected)
export function loadSettings(storage, config = CONFIG.settings) // Settings
export function saveSettings(storage, settings, config = CONFIG.settings) // void; storage is anything with getItem and setItem; failures are swallowed
export function aiConfigFor(settings, aiConfig = CONFIG.ai, config = CONFIG.settings) // CONFIG.ai copy with skills scaled by the difficulty and capped at maxSkill
export function playerConfigFor(settings, base = CONFIG, config = CONFIG.settings) // { car, tyres, brakeCue, ghostSuffix } (T-323)
// playerConfigFor: the player's own tuning from CONFIG.settings.difficulty.player[difficulty]; only Easy has overrides. AI cars
// keep CONFIG.car, so on Easy the player and the AI do not share the corner limit. main.js reads it with each new player car.
// ghostSuffix ('.easy') is added to the track id, so Easy best laps are stored apart.
// Settings: { laps: number, difficulty: 'easy' | 'normal' | 'hard', sound: boolean, brakeHints: boolean } // brakeHints (T-322): the brake cue chip and beep, default on
// title.js, settings.js (drawing)
export function drawTitle(ctx, viewport, theme, menu, nowS)
export function drawSettings(ctx, viewport, theme, menu, device)
```

`main.js` gives `race` `laps: settings.laps` through the race config copy, and `aiConfigFor` to `buildPaceMap` and `createAiCar`. Settings are saved on leaving the settings overlay.

### audio/engineSound.js (T-602)

```js
export function createEngineSound(config = CONFIG.audio, audioContextFactory) // returns EngineSound
// EngineSound: update({ speed, maxSpeed, throttle, boost, open, crowd, duck, active }), unlock(), setMuted(bool), dispose()
export function engineHz(speed, maxSpeed, config = CONFIG.audio.engine)        // pitch, sawtooth over CONFIG.audio.engine.gears gears
export function crowdLevel(distanceM, config = CONFIG.audio.crowd)             // 0..1
export function nearestSpriteDistances(segments, segmentLength, name)          // per-segment metres to nearest sprite, once
```

Engine (saw + detuned square, low-pass opened by throttle), wind (noise, rises with speed squared) and crowd (band-passed noise, swell) all run under one master gain. `main.js` calls `update` once per rendered frame; `active` is true only in quali and race with no overlay, so pause, title, finish and results fade out. `duck` halves engine and wind while the start lights show. Every parameter change uses `setTargetAtTime`. The context is created lazily on the first active, unmuted update. Main passes one `sharedAudioContext()` getter to all three sound modules. Tuning lives in `CONFIG.audio.engine|wind|crowd|duck`.

### audio/crowdSound.js and audio/music.js (T-321)
`createCrowdSound(config, factory)` returns `{ update, cheer, setCelebration, unlock, setMuted, dispose }`. One persistent graph on the shared context: formant-swept noise swells (0.6 to 1.5 s), two detuned saw air horns, and noise-tick claps, panned to the nearest stand's side. Envelopes run in JS per frame, so no node is created per burst. State: `{ active, paused, crowd, side }`. `cheer('go' | 'overtake' | 'finish', pan)` plays one event cheer on the next update; `setCelebration('roar' | 'applause' | 'polite' | null)` holds a sustained crowd for the finish and results. `crowdLevel` has a new curve (silent at 400 m, `midLevel` at 210 m, full at 60 m) and `nearestSpriteTable` returns per-segment distance and side. `music.js` holds the original tune as note data (G major, 132 BPM: 2-bar fanfare, 16-bar loop), `createScheduler` (look-ahead of 100 ms against `currentTime`, pure, takes `now` and `play`), `celebrationFor(position)` (P1 tune and roar, P2 and P3 short fanfare and applause, P4 and below polite applause) and `createMusic` with `play(name)`, `stop()`, `update({ paused })`. Music voices are one-shot nodes created on schedule; the buses are persistent. `main.js` starts the celebration when the finish sequence starts and stops it on any session reset or the title. Tuning: `CONFIG.audio.crowd|crowdLife|music`.

### audio/roadSound.js (T-320)
`createRoadSound(config, audioContextFactory)` returns `{ update, unlock, setMuted, dispose }`. Its own graph on the shared context: surface rumble (noise, low-passed; kerb buzz at speed/`stripeM` Hz; tar seams every `seamEveryM` on `track`; random bumps on grass; per-frame crunch on gravel; pit lane counts as `asphalt`), a landing thump on a compression, and one passing-car voice (saw, doppler, `StereoPannerNode` when available) for the nearest AI car within `doppler.rangeM`. State: `{ active, speed, maxSpeed, surface, crest, other, duck }`. Pure helpers: `rumbleFor`, `seamRate`, `dopplerRatio`, `crestFor`, `slopeOf`, `nearestCar`. `createEngineSound` also takes `steer` and `crest`, and now has pitch wobble, load, a whine harmonic near top speed, wind gusts, wing-open thinning and a stands slapback delay (`CONFIG.audio.engineLife`). Tuning: `CONFIG.audio.road|doppler|engineLife`. Nodes are created once; per frame only parameters change.

### Integration summary

| Task | Edits `main.js` | What it wires |
| --- | --- | --- |
| T-306 | yes | M3 race (existing) |
| T-404 | yes | aero, battery, meters, `mods` into `car.update`, `rear-open` sprite |
| T-506 | yes | qualifying and grid from `createWeekend`, tower, lights, lower thirds via `drawHud`, grid and results cards, finish sequence |
| T-701 | yes | screen state machine, title, settings, controls overlay, pause overlay, restart |
| T-702 | small | measured fixes only, after T-701 |

Gamepad (T-201) needs no `main.js` edit: `createInput` default arguments already read the pad.

## v1 config blocks

New blocks in `src/config.js` and new theme keys. Names are fixed, values are starting points. The orchestrator pre-adds all of them.

```js
aero: {
  switchSeconds: 0.4, autoCloseBrake: 0.3,
  openAccelScale: 1.1, openMaxSpeedScale: 1.06, openCentrifugalScale: 1.35, openSteerScale: 0.85,
},
battery: {
  startCharge: 0.5, harvestPerSecond: 0.25, harvestRefSpeed: 60, drainPerSecond: 0.2, minToBoost: 0.02, lowWarn: 0.15,
  boostAccelScale: 1.5, boostMaxSpeedScale: 1.04,
  overtakeGapS: 1, overtakeAccelScale: 1.8, overtakeMaxSpeedScale: 1.08,
},
meters: { pad: 16, barWidth: 150, barHeight: 10, gap: 8, flashHz: 3, labelSize: 12 },
tyres: { // T-601, see game/tyres.js
  cliffWear: 0.7, gripAtCliff: 0.95, minGrip: 0.63, cliffShare: 0.6, minLaps: 2,
  lateralGain: 1, brakeGain: 0.5, spinSpeed: 30, spinM: 20, kerbScale: 1.5, offScale: 2,
  refLoad: 1.18, tractionSpeed: 40, warnShare: 0.85, // refLoad remeasured in T-319
},
pit: { // T-601, see game/pit.js and the AI pit strategy
  limitKmh: 80, limiterDecel: 40, stopS: 2.5, aiStopSpreadS: 0.4,
  aiDecideM: 450, aiPitMinLapsLeft: 1, aiCliffLaps: [0.9, 1.5], aiPitAt: [0.2, 0.55], aiCliffLapsSkillGain: 2,
  aiApproachM: 250, aiLaneHug: 0.06, debugLaneM: 200, hud: { y: 20, h: 34, size: 18, padX: 16 },
},
// car (T-601): pitWallMargin: 0.15, pitWallSpeedKeep: 0.85, pitWallCooldown: 0.5
// car (T-319, T-322): cornerMargin: 0.03, slideHoldOver: 0.07, slideGain: 150, scrubDecel: 15, slideRecover: 2, slideHysteresis: 0.015, slideWear: 10
// road (T-319): gripBlendM: [10, 10]
tower: { x: 16, y: 16, width: 190, rowHeight: 24, rows: 6, nameChars: 3, fontSize: 14 },
lowerThirds: { showSeconds: 4, fadeSeconds: 0.35, x: 16, bottom: 24, width: 360, height: 56 },
lights: { y: 48, radius: 16, gap: 14, panelPad: 12 },
input: { // extends the existing keys
  pad: {
    deadzone: 0.08, steerAxis: 0, throttleAxis: 2, brakeAxis: 3, // used when the pad is not 'standard' mapped
    triggerThrottle: 7, triggerBrake: 6, // standard mapping: button.value
    buttons: { aero: 2, boost: 5, pause: 9, confirm: 0, back: 1, controls: 8, up: 12, down: 13, left: 14, right: 15 },
    labels: { aero: 'X', boost: 'RB', pause: 'Start', confirm: 'A', back: 'B', controls: 'Back', throttle: 'RT', brake: 'LT', steer: 'Left stick' },
  },
  touch: { // T-204; rects in 960x540 canvas px
    steerRadius: 70, steerDeadzone: 0.08, tapMaxS: 0.3, tapMaxPx: 16,
    zones: {
      steer: { x: 0, y: 140, w: 400, h: 400 },
      brake: { x: 700, y: 380, w: 110, h: 150 }, throttle: { x: 830, y: 330, w: 120, h: 200 },
      // T-325 moved every zone: boost and aero sit left, above steer; pedals only on the right. Values in config.js.
      pause: { x: 900, y: 12, w: 48, h: 48 },
    },
    alpha: 0.28, activeAlpha: 0.55,
  },
},
session: {
  referenceLapS: 63.4, aiOffsetsS: [0, 0.12, -0.08, 0.2, 0.05], // referenceLapS is the solo lap at skill 1; T-501 calibrates it, T-319 recalibrated it
  runUpM: 150, rollingSpeed: 38, maxSeconds: 150, // rollingSpeed is under the T11 corner limit, where the run-up starts (T-319)
},
finish: { flagS: 2.5, cutS: 4, parcS: 3, brakeInput: 0.3, cutCarFrom: -0.3, cutCarTo: 0.55, carWidthRatio: 0.38 },
settings: {
  storageKey: 'lights-out.settings.v1',
  laps: { min: 1, max: 5, default: 3 },
  difficulty: { default: 'normal', scale: { easy: 0.94, normal: 1, hard: 1.02 }, maxSkill: 1.04, player: { easy: { car, tyres, brakeCue } } }, // player: T-323, values in config.js
  brakeHints: { default: true }, // T-322
},
screens: { fadeSeconds: 0.25, titleBlinkHz: 1, menuWidth: 360, menuRowHeight: 40 },
```

Theme keys, added to `BROADCAST` in `src/theme/broadcast.js`:

```js
hud: {
  panel: 'rgba(13, 17, 23, 0.78)', panelEdge: '#2A3340', text: '#E6EFF6', textDim: '#9AA8B6',
  accent: '#1FA39A', warn: '#E9803A', boost: '#E8B53A', danger: '#D94545', player: '#E8B53A',
  fontFamily: 'system-ui, sans-serif', numberFamily: 'ui-monospace, Menlo, Consolas, monospace',
},
```

Lap count: `CONFIG.race.laps` stays the default. T-701 passes `settings.laps` in a config copy. The player's grid slot comes from `Weekend.playerSlot()`; `CONFIG.race.playerSlot` is the fallback when qualifying is skipped.
