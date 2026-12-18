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

## Track data

`src/data/tracks/valle.json` holds 22 sections (11 straights, 11 corners) totaling 4,200 m, plus sectors, aero zones, a first pass at prop placement, and backdrop layer names. Each section has `length_m`, `curve`, `elev_start_m`, `elev_end_m`, and for corners `dir`, `angle_deg`, `radius_m`, `apex_kmh`. The geometry was generated from real angles and radii, so the lap closes.
