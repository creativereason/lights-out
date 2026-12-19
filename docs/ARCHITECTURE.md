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
  hud/hud.js           timing tower, meters, lights, lower thirds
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

Keys: arrows or WASD to steer, throttle and brake; Space toggles aero; Shift holds boost; Esc or P pauses. Digital steering ramps from 0 to ±1 over `steerRampSeconds` and returns to 0 over `steerReturnSeconds`. Opposite keys held together cancel to 0.

## engine/road.js (T-103)

```js
export function buildSegments(track, config = CONFIG.road) // returns Segment[]
// Segment: { index, z: start meters, curve, y1, y2 (world elevation, meters), sectionId, aeroZone, color: 'light' | 'dark', sprites: [] }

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

Curves accumulate a horizontal offset per segment (the "dx" method on Lou's page). Hills come from per-segment elevation. Drawing goes near to far with a clip line so hills hide what is behind them. Kerbs alternate theme colors every `rumbleLength` segments.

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
// Car: { z, x, speed, steer, hold, offTime, leftZ, update(dt, inputState, segment) }

export function updateOffTrack(car, dt, exitZ, config = CONFIG.car) // true if the car was reset
export function countsAsLap(prevZ, nextZ, lapLength) // false when z moved backward
```

Throttle accelerates toward `maxSpeed`, brake decelerates, steering moves `x` scaled by speed, and segment curve pushes `x` outward (`centrifugal`). Off the road (`|x| > 1`) throttle does nothing and `offRoadDecel` slows the car to 0. Back on the road, throttle stays ignored for `offRoadHold` seconds. Still off after `offLimit` seconds, `updateOffTrack` places the car `resetBack` meters before the exit `z`, at `x` 0 and `speed` 0, then applies the same hold. The player and the AI call that one function. The car sprite frame comes from `steer`: straight, or turn (mirrored for left) beyond `±steerSpriteThreshold`. `z` is not wrapped here; the loop wraps the lap. `countsAsLap` is false when a reset moves `z` backward.

## engine/loop.js (T-108)

```js
export function startLoop({ update, render }, config = CONFIG.loop) // returns { stop() }
```

Fixed-step accumulator: `update(dt)` runs at 60 Hz regardless of frame rate, `render(alpha)` runs once per animation frame.

## M3 config blocks

New blocks in `src/config.js`. Each pure-module task adds its own block, nothing else. Names are fixed, values are starting points.

```js
start: { lights: 5, lightInterval: 1, holdMin: 0.2, holdMax: 3, jumpThrottle: 0.1, jumpPenaltyS: 5 },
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
  skills: [0.97, 0.95, 0.93, 0.91, 0.89], // pace factor per opponent, by opponent index
  lookAheadM: 150, brakeDecel: 28, // m/s^2 the AI plans to brake with (below car.brake)
  lineInset: 0.45, lineBlendM: 60, // apex x in half-widths, and meters over which the line blends
  steerGain: 2.5, throttleBand: 3, // steer per half-width of error; m/s over target before braking
  overtakeGapM: 18, overtakeShift: 0.5, shiftRate: 0.8, // trigger gap, lateral shift, half-widths per second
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

Phases: `'idle'` (grid, nothing lit, waits for the first `update`), `'lights'` (one more light each `lightInterval` seconds, up to `lights`), `'hold'` (all lit, waits a random time in `[holdMin, holdMax]` drawn once from `rng`), `'go'` (lights out). `lightsOn` is `0..lights`. In `'go'`, `reaction` is the seconds from lights out to the first step with `throttle >= jumpThrottle`, or `null` until then. If `throttle >= jumpThrottle` on any step before `'go'`, `jumpStart` becomes true for good, `penalty` becomes `jumpPenaltyS`, and the sequence still finishes. `penalty` is 0 otherwise. Pure logic: no DOM, no timers, no `Math.random` except as the default `rng`.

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

## game/ai.js (T-302)

```js
export function buildPaceMap(track, segments, config = CONFIG.ai) // returns PaceMap
// PaceMap: { corner: number[], line: number[] }, one value per segment.
//   corner[i]  speed cap in m/s from the section's apex_kmh / 3.6, or Infinity on straights
//   line[i]    racing-line x in half-widths: 0 on straights, toward the inside of the corner
//              (negative for left corners) by up to config.lineInset, blended over config.lineBlendM

export function createAiCar(team, gridSlot, config = CONFIG.ai) // returns AiCar
// AiCar is a Car (same shape and physics as createPlayerCar) plus:
//   { id, team, name, slot, skill, isAi: true, update(dt, segments, ctx) }
// ctx: { pace: PaceMap, cars: Car[] }   cars lists every other car, player included

export function gridSlotToSkill(index, config = CONFIG.ai) // config.skills[index], clamped to the list
```

`createAiCar` builds on `createPlayerCar` and drives it with a synthetic input `{ steer, throttle, brake }`, so the player physics and `updateOffTrack` apply unchanged. The AI never reimplements the off-track rule. `slot` is the grid slot (0 is pole). `skill` scales both the target speed and the throttle: `target = min(maxSpeed * skill, corner cap * skill)`.

Each step: find the segment, read `pace.line` for the target x, steer with `steerGain * (targetX - x)` clamped to `[-1, 1]`. Look ahead up to `lookAheadM`: for each segment ahead, the speed at which the car must be to hit that cap after braking at `brakeDecel` is `sqrt(cap^2 + 2 * brakeDecel * distance)`. The target speed is the minimum of those and the skill cap. Throttle full below the target, coast within `throttleBand`, brake above it. Overtaking: if a car ahead is closer than `overtakeGapM` in z and within `carWidth * 2` in x, shift the target x by `overtakeShift` toward the side with more room, at no more than `shiftRate` half-widths per second, and return to the line when clear. Clamp the target x to `[-0.85, 0.85]` so the AI stays on the road.

## game/race.js (T-305)

```js
export function gridPosition(slot, lapLength, config = CONFIG.race) // { z, x }
// z = lapLength - gridFirstM - slot * gridGapM, x = -gridLateral for even slots, +gridLateral for odd

export function createRace(entries, lapLength, config = CONFIG.race) // returns Race
// entries: [{ id, name, team, isPlayer }]
// Race: {
//   start()                      lights out: the clock runs
//   update(dt, positions)        positions: { [id]: { z, speed } }, once per fixed step
//   addPenalty(id, seconds)
//   state()                      { phase: 'grid' | 'racing' | 'over', time, laps, cars: RaceCar[] }  cars sorted by position
//   results()                    ResultRow[], classified order
// }
// RaceCar: { id, name, team, isPlayer, position, distance, lap, lapTime, lastLap, bestLap,
//            gapAhead, gapLeader, finished, finishTime, penalty }
// ResultRow: { position, id, name, team, isPlayer, laps, totalTime, bestLap, penalty, finished }
```

`distance` is continuous meters. It starts at `z - lapLength` for grid cars (they sit behind the line) and accumulates the wrapped step delta of `z`, so a lap wrap adds forward distance and a reset adds backward distance. `lap` is `clamp(floor(distance / lapLength) + 1, 1, laps)`. A lap time is recorded each time `distance` crosses a multiple of `lapLength` going forward past its previous maximum. A reset that moves a car back and forward again does not record a second time for the same line. `gapAhead` and `gapLeader` are seconds: distance to the car ahead (or leader) divided by `max(speed, intervalMinSpeed)`, `null` for the leader. A car finishes when `distance >= laps * lapLength`. `finishTime` is interpolated inside the step. `phase` becomes `'over'` when the player finishes. `results()` ranks finished cars by `finishTime + penalty`, then unfinished cars by distance. Pure: no DOM, no `performance.now`.

## game/collisions.js (T-303)

```js
export function carsOverlap(a, b, lapLength, config = CONFIG.collisions) // boolean, wraps z
export function startSpin(car, config = CONFIG.collisions) // sets car.spin and car.hold
export function resolveCollisions(cars, segments, dt, config = CONFIG.collisions) // returns CollisionEvent[]
// CollisionEvent: { type: 'car' | 'prop', car: Car, other?: Car, sprite?: object, spun: boolean }
```

All cars share one list. A car box is `carLength` meters along `z` and `carWidth` half-widths across `x`, centred on `(z, x)`. Two boxes overlap when `|dz| < carLength` (wrapped) and `|dx| < carWidth`. On overlap, the rear car (smaller z along the lap) has its `z` set to `front.z - carLength`, its speed capped at `front.speed * rearSpeedFactor`, and both cars push apart by `bumpPush` in `x`. If the closing speed exceeds `spinClosingSpeed`, the rear car spins.

Props: for each car, check `segment.sprites` of the segment under it and the next one. A sprite with `hitWidth > 0` hits when `|car.x - offset| < hitWidth / 2 + carWidth / 2`. A hit multiplies speed by `propSlowFactor`. Above `propSpinSpeed` it also spins. The car stores `car.lastProp` and `car.propCooldown` (seconds) so one prop hits once per `propHitCooldown`.

`startSpin` sets `car.spin = spinHold`, `car.speed *= spinSpeedFactor`, and `car.hold = max(car.hold, spinHold)`. The existing hold rule in `car.js` keeps the car stopped and ignoring throttle. `resolveCollisions` counts `car.spin` down by `dt` each step. Off-road slowdown and reset stay in `updateOffTrack`; collisions never reimplement them. Spin has no new physics in `car.js`.

## Track data

`src/data/tracks/valle.json` holds 22 sections (11 straights, 11 corners) totaling 4,200 m, plus sectors, aero zones, a first pass at prop placement, and backdrop layer names. Each section has `length_m`, `curve`, `elev_start_m`, `elev_end_m`, and for corners `dir`, `angle_deg`, `radius_m`, `apex_kmh`. The geometry was generated from real angles and radii, so the lap closes.
