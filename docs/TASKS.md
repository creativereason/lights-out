# Task board

Single source of truth for progress. Update it when you claim, finish or block a task (see `AGENTS.md`). Tiers and LOE are defined in `docs/PLAN.md`.

Statuses: `todo` · `ready` · `in-progress` · `review` · `done` · `blocked`

## Phase 0: Setup

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-001 | Repo, README, AGENTS, CLAUDE, architecture, plan, board | H | S | | done | claude/opus, 2026-12-18 | |
| T-002 | Export sprites from the design canvas to SVG | H | S | | done | claude/opus, 2026-12-18 | 5 car frames, 10 trackside, combined Valle backdrop |
| T-003 | Valle track data (`src/data/tracks/valle.json`) | H | S | | done | claude/opus, 2026-12-18 | 22 sections, 4,200 m, generated from real geometry |

## Phase 1: Drivable road (M1)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-101 | Vite scaffold, npm scripts, Vitest, `index.html`, empty module stubs | S | XS | | done | claude/opus, 2026-12-18 | Brief: `docs/tasks/T-101.md`. Done by orchestrator directly (XS). Vite 6, Vitest 3, jsdom 25 |
| T-102 | `src/input/input.js`: keyboard with steering ramp, tests | S | S | T-101 | done | claude/haiku, 2026-12-18 | Brief: `docs/tasks/T-102.md`. Reviewed by Opus. `config` defaults to `{}` over local DEFAULTS; switch the default to `CONFIG.input` when T-106 lands. Aero toggles on keydown |
| T-103 | `src/engine/road.js`: segments, projection, curves, hills, kerbs | H | L | T-101 | done | claude/opus, 2026-12-18 | Brief: `docs/tasks/T-103.md`. Reviewed by Opus orchestrator. Checked with headless Chrome screenshots (straight, T4 crest, T7 hairpin); 57 to 60 fps headless, not yet measured in real Chrome. `renderRoad` takes an optional 6th `config` arg. Projected includes crest-hidden segments (`screenY > clipY`) |
| T-104 | `src/engine/sprites.js`: SVG load, livery tint, 2x raster cache | M | M | T-101 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-104.md`. Reviewed by Opus; added a failed-key set so a broken sprite is not re-rasterized every frame. Trackside rows and flipped turn frame not yet checked by eye. Car ground line is y=59 of a 64-unit viewBox, so bottom-centre anchors 5 units low (T-107/T-108 to offset). Switch `DEFAULTS.pixelRatio` to `CONFIG.render.pixelRatio` in T-106 |
| T-105 | Split `valle-combined.svg` into far, mid and near layer SVGs | L | XS | | done | cursor/grok-low, 2026-12-18 | Brief: `docs/tasks/T-105.md`. Merged. Orchestrator checked the three files against `valle-combined.svg`. No c2pa metadata. |
| T-106 | `src/config.js` with the values in `docs/ARCHITECTURE.md` | L | XS | T-101 | done | cursor/grok, 2026-12-18 | Reviewed by cursor/grok as orchestrator. `bucketStep` and `maxCacheEntries` moved to `CONFIG.render`. Engine file not re-checked by Claude Opus. |
| T-107 | `src/game/car.js`: throttle, brake, steering, off-road, centrifugal push | M | M | T-102, T-103 | done | cursor/grok, 2026-12-18 | Brief: `docs/tasks/T-107.md`. Reviewed by cursor/grok with a short drive. `steerRate` lowered from 2.2 to 0.7. `centrifugal` 0.3 still pushes harder than full steer on a fast corner. Not re-checked by Claude Opus. |
| T-108 | `src/engine/loop.js` and M1 integration in `main.js`: drive Valle with a lap timer | H | M | T-102 to T-107 | done | cursor/grok, 2026-12-18 | Brief: `docs/tasks/T-108.md`. Reviewed by cursor/grok. Camera sits `cameraLead` 4.2 m behind the car and the sprite comes from `projectAhead`. Not re-checked by Claude Opus. |
| T-109 | `src/engine/backdrop.js`: three-layer parallax | C | S | T-104, T-105 | done | cursor/grok, 2026-12-18 | Brief: `docs/tasks/T-109.md`. Reviewed by cursor/grok. Mountains, village, and trees sit on the horizon. Engine file not re-checked by Claude Opus. |
| T-110 | M1 playtest and feel tuning with Brian | H | S | T-108, T-109, T-111 | done | claude/sonnet, 2026-12-18 | Provisional pass, Brian's drive still owed. cameraHeight 2.2 to 4, cameraLead 4.2 to 7.5, centrifugal 0.3 to 0.37. Full steer holds every corner at apex_kmh (margin 1.17 to 1.54); curve 3+ corners need braking. |
| T-111 | Off-track: long stop, then reset behind the exit point | M | S | T-108 | done | cursor/grok, 2026-12-18 | Brief: `docs/tasks/T-111.md`. Reviewed by cursor/grok. 61 tests. Drove onto the grass: speed bled to 0, then the car was placed back on the asphalt. `src/game/car.js` has not been re-checked by Claude Opus. |

## Phase 2: Race (M3)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-301 | Place props from `valle.json`, tune offsets, add hit boxes | M | M | T-110 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-301.md`. Reviewed by Opus. `placeProps` with seeded jitter, kerb clearance from sprite width. Sizes and offsets not checked in a browser yet; T-306 checks them when it draws props |
| T-302 | `src/game/ai.js`: racing line, pace from `apex_kmh`, overtaking | M | M | T-110 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-302.md`. Reviewed by Opus. Solo Valle laps: skill 1 73.9 s, 0.97 75.6 s, 0.89 80.7 s, no off-track. Steering adds a centrifugal feed-forward. `createAiCar` second arg is the opponent index into `ai.skills`, not the grid slot. Caller wraps `car.z` |
| T-303 | Car-to-car and prop collisions, spin-out | M | M | T-301, T-302, T-111 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-303.md`. Reviewed by Opus. 17 tests. Spinning cars are not re-spun; prop cooldown is per prop. car.js does not count down `hold` while off the road |
| T-304 | Lights-out start: five lights, random delay, jump-start penalty, reaction time | S | S | T-110 | done | claude/haiku, 2026-12-18 | Brief: `docs/tasks/T-304.md`. Reviewed by Opus. Throttle on the step that reaches go counts as a jump start; reaction counts from steps that begin in go |
| T-305 | `src/game/race.js`: laps, positions, intervals, results data | M | M | T-302 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-305.md`. Reviewed by Opus. Lap count uses wrapped deltas and max distance, so a backward reset never adds a lap |
| T-306 | M3 integration: lights, AI field, props, collisions, race and text HUD in `src/main.js` | M | M | T-301, T-302, T-303, T-304, T-305 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-306.md`. Reviewed by Opus from screenshots. Playable 3-lap race vs 5 AI. Debug params in main.js: `?ff=`, `?auto=1`, `?go=1`, `?z=`, `?freeze=1`. Follow-ups in T-307 |
| T-307 | M3 polish: freeze player after finish, finish AI cars for results, draw cars just behind the camera, count down `hold` off-road | M | S | T-306 | done | claude/sonnet, 2026-12-18 | Reviewed by Opus. Player and finished AI park on autopilot; race ends when all finish or after `finishTimeoutS` 30 s (`isRaceOver` in `game/finish.js`). Cars alongside drawn via `nearDepthM`. `hold` counts down off-road. Jump start and spin checked by headless sim. Parked cars overlap; autopilot brakes hard |
| T-308 | Fix grandstands and wide props as the car drives past (Brian playtest) | M | S | T-307 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-308.md`. Reviewed by Opus. Grandstands and hoardings are now side-on walls drawn in depth strips (`sideOnStrips` in props.js, `drawSideOn` in main.js), kept until the far end passes, clearance by depth. Small stair-steps up close; front-on props still step per 5 m segment; gantry still a billboard |
| T-309 | Start-lights sound: a beep per light and a lights-out cue, Web Audio synth, no audio files | S | S | T-304 | done | claude/haiku, 2026-12-18 | Brief: `docs/tasks/T-309.md`. Reviewed by Opus. `audio/startSound.js` (beep per light, lights-out cue, jump buzz) and `audio/impactSound.js` (bump, spin crunch, prop knock, rate-limited), one shared AudioContext. Hooked in by T-404. Volume does not scale with closing speed: collisions events carry no `closing` field |
| T-310 | Braking feel: speed-dependent drag on lift-off and a stronger high-speed brake | M | S | T-401 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-310.md`. Reviewed by Opus. Lift-off 6 to 15 m/s² at 95 m/s; brake 47 at 95, 28.5 at 30 (`brakeLowFactor` 0.6, `dragCoeff` 0.001, `throttleDragShare` 0.4). 0 to 94 m/s now 7.4 s. AI laps about 0.8 s slower, all clean; `session.referenceLapS` nudged 71.7 to 72.5 |

## Phase 3: F1 layer (M4)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-401 | Active aero: toggle, drag and grip model, `rear-open` sprite swap | M | M | T-305 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-401.md`. Reviewed by Opus. `createAero`, `NO_MODS`, `combineMods`, `Car.update(..., mods)`. Unchanged behavior without mods. With aero open, full steer cannot hold most corners at apex speed (by design: close it before corners; braking auto-closes). T-404: pass `aero.state().open` to `spriteForSteer` for the player |
| T-402 | Battery: harvest under braking, boost within 1 s of the car ahead | M | M | T-305 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-402.md`. Reviewed by Opus. Full charge boosts about 4.9 s; one full-brake stop from 90 m/s refills about 0.4. Lower `harvestPerSecond` to 0.15 in tuning if boost feels too plentiful |
| T-403 | HUD meters for aero state and battery | S | S | T-401, T-402 contracts | done | claude/haiku, 2026-12-18 | Brief: `docs/tasks/T-403.md`. Reviewed by Opus. Low battery flash wins over boost color. Some layout multipliers inline. Seen only through a mock context; T-404 checks on screen |
| T-404 | M4 integration: aero, battery and meters in `src/main.js` | M | S | T-306, T-401, T-402, T-403 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-404.md`. Reviewed by Opus. Aero, battery (with overtake from race gap), combined mods, open-wing sprite, meters, full hint line with brake and pad labels, start and impact sounds unlocked on first keydown. Debug `?aero=1`, `?boost=1`. Not hand-driven |

## Phase 4: Input polish (M2)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-201 | Gamepad and wheel through the Gamepad API, G29 axis mapping | M | M | T-306 | done | claude/sonnet, 2026-12-18 | Reviewed by Opus. `device` switches to pad when one is connected; the pad then owns steer, throttle and brake. Deadzone rescaled; buttons held at connect are not presses. Menu actions from keys (Enter, Backspace, C, arrows) and pad. Not tried with a real pad or wheel |
| T-202 | Controls screen showing the key map | S | S | contracts only | done | claude/haiku, 2026-12-18 | Brief: `docs/tasks/T-202.md`. Reviewed by Opus. `controlsRows`, `drawControlsScreen`. Not seen in a browser yet; T-701 checks it in game. A few layout literals are local constants |

## Phase 5: Weekend and style (M5)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-501 | Qualifying lap that sets the grid | M | M | T-305 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-501.md`. Reviewed by Opus. `referenceLapS` calibrated 74 to 71.7 (rolling-start solo lap at skill 1). AI quali 73.9 to 80.6 s. A reset behind the line restarts the lap |
| T-502 | Timing tower and lower thirds in the Broadcast refined style | M | M | T-305 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-502.md`. Reviewed by Opus. Tower, lower thirds, lights checked in a headless screenshot. `towerRows` returns all cars; `drawTower` swaps the player into the last row if outside the top 6. Event ids `${kind}:${carId}:${lap}` |
| T-503 | Starting grid and results cards | S | S | T-305 | done | claude/haiku, 2026-12-18 | Brief: `docs/tasks/T-503.md`. Reviewed by Opus. Local format helpers until `hud/format.js`; grid rows need a team color from T-506. Layout literals in a LAYOUT const. Not seen in a browser yet |
| T-504 | Finish sequence: side-view camera cut, chequered flag, parc fermé | M | M | T-305 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-504.md`. Reviewed by Opus. `createFinish` shares `game/finish.js` with T-307 `isRaceOver`. Flag, side cut and parc fermé checked in headless screenshots. Layout literals in `ui/finishScene.js` |
| T-505 | Theme pass: Broadcast refined colors and type everywhere | S | S | T-403, T-502, T-503, T-504 | done | claude/haiku, 2026-12-18 | Brief: `docs/tasks/T-505.md`. Reviewed by Opus. HUD and UI colors moved to `BROADCAST.hud`; layout literals to `CONFIG.meters`, `cards`, `controls`, `finishScene`. Visual check waits for T-506 |
| T-506 | M5 integration: qualifying, grid, broadcast HUD, finish and results in `src/main.js`, plus `src/hud/hud.js` | M | M | T-404, T-501, T-502, T-503, T-504 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-506.md`. Reviewed by Opus from screenshots. Stages quali, grid, race, finish, results in main.js; `hud/hud.js` facade; cards and finish use `hud/format.js`. Debug `?skipq=1`, `?qff=`, `?stage=`. Flag covers the tower; hint line hard to read over the road edge; not hand-driven |

## Phase 6: Depth (M6)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-601 | Tyre wear and one pit stop | M | M | M5 | todo |  | Deferred to v1.1 |
| T-602 | Sound: engine pitch by speed, crowd and wind | C | M | M5 | todo |  | Deferred to v1.1 |
| T-603 | Best-lap ghost | S | S | M5 | todo |  | Deferred to v1.1 |
| T-604 | Circuit 2 design (layout, plan, kit) | H | M | M5 | todo |  | Deferred to v1.1 |
| T-605 | Circuit 2 data entry from the design | L | S | T-604 | todo |  | Deferred to v1.1 |

## Phase 7: Ship (M7)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-701 | Title screen and settings | M | M | T-201, T-202, T-506 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-701.md`. Reviewed by Opus. `createScreens` flow: title, settings (laps, difficulty, sound; localStorage), controls overlay (C), pause overlay with controls. Debug params bypass the title; `?title=1` forces it. Readout and hint on panels; tower hidden under the flag. No quit-to-title from pause; reload persistence and pad navigation untested |
| T-702 | Performance pass | M | S | T-701 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-702.md`. Reviewed by Opus. Already at 60 fps headless; render about 0.8 ms per frame. Reused draw-list allocations, cached hint widths, `?perf=1` overlay. See `docs/PERF.md`. First-sight sprite rasterizing stalls up to about 150 ms early in a run |
| T-703 | Deploy to GitHub Pages via GitHub Actions | S | XS | T-701, T-702 | done | claude/sonnet, 2026-12-18 | Brief: `docs/tasks/T-703.md`. Reviewed by Opus. `.github/workflows/deploy.yml`: test, build, deploy-pages on push to main. Pages enabled with Source GitHub Actions by the orchestrator. Subpath build checked: all 17 assets load under /lights-out/ |

## v1.1: Start fairness and mobile

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-311 | Start fairness: jump start on any throttle (`jumpThrottle` 0, strict), reaction timed at `reactThrottle` 0.5, reaction shown to 2 decimals | S | XS | T-304 | done | claude/haiku, 2026-12-19 | Brief: `docs/tasks/T-311.md`. Reviewed by Opus. 302 tests. Haiku's worktree predated the brief commit and worked from the dispatch summary; diff matches the brief. From outside review: a trigger held at raw 0.17 reads 0.098 after the deadzone, under the old 0.1 threshold, so a pad could pre-load with no penalty and flatter its reaction time |
| T-204 | `src/input/touch.js`: drag-thumb steering, pedals, aero, boost, pause; merged into `createInput` as `device: 'touch'` | M | M | T-201 | done | claude/sonnet, 2026-12-19 | Brief: `docs/tasks/T-204.md`. Reviewed by Opus. 324 tests after merge. Touch mode turns on with any touch and off on a key down or pad activity past the deadzone (an idle pad no longer claims the device once touch is used). Zones scale with viewport. Steer deadzone is rescaled, so the brief's "-0.5" case reads -0.457. Not tried on a device: T-205 wires it |
| T-205 | Touch overlay drawing, tap menus, touch hints, integration in `main.js` | M | M | T-204, T-311 | done | claude/sonnet, 2026-12-19 | Brief: `docs/tasks/T-205.md`. Reviewed by Opus from headless touch screenshots (844x390). 331 tests. Tap menus on every screen, back button on settings and results, overlay dimmed under pause. Not played end to end by touch. Overlay covers HUD: see T-208 |
| T-206 | Mobile shell: audio unlock on touch, no zoom, portrait overlay and pause, fullscreen, `touchPixelRatio` 1.5, safe areas | S | S | T-205 | todo |  | Brief: `docs/tasks/T-206.md`. Needs Brian on a real iPhone and Android phone |
| T-208 | Touch HUD layout: pedals cover the aero and battery meters, pause button covers km/h, steer zone overlaps tower row 6 and lower thirds; quali has no touch skip and says "Enter to skip". Move HUD for `device === 'touch'`, slim the steer zone drawing | S | S | T-205, T-317 | in progress | claude/sonnet, 2026-12-19 | Brief: `docs/tasks/T-208.md`. Owns `main.js` until merged; then T-206 |
| T-207 | Optional: tilt steering (iOS permission prompt) and an auto-throttle setting | M | M | T-206 | todo |  | No brief yet. Decide after Brian plays T-206 on a phone |
| T-312 | Valle track pass: back straight 1,219 to about 950 m, flat-out kink and crest at its start, denser trackside (trees, marshals, hoardings, tyre walls), more grandstands (T1, T7 hairpin, main straight left), recalibrate `referenceLapS` | M | M | T-301 | done | claude/sonnet, 2026-12-19 | Brief: `docs/tasks/T-312.md`. Reviewed by Opus from screenshots. Lap 3,930 m (786 segments); back straight 949 m = 120 m right kink + two 415 m aero straights with a 3 m crest; skill-1 lap 72.5 to 69.7 s (`referenceLapS` 69.7); 168 placed props (was 56), 20 stand units incl. T1, T7 hairpin, main straight left at 420 to 580 m; render +0.1 ms. Kink adds 20 degrees of heading, so the lap no longer closes geometrically (no engine impact; matters only for a future track map). Brian: straights feel long, not enough going on. Leaves 0 to 400 m left of the main straight for the pit lane |
| T-313 | 3D grandstands and hoardings: fascia, raked seating, roof, end caps, projected with the road; move side-on drawing to `src/engine/sideOn.js` | H | M | T-308 | done | claude/opus, 2026-12-19 | Brief: `docs/tasks/T-313.md`. Reviewed by Opus from screenshots, plus a combined check on the merged track (T7 ring, T1, gravel). 361 tests. Projected solids from shared depth samples: fascia with sponsor band, raked crowd face (crowd painted in code), roof slab on posts, end caps; hoardings as thin boxes; triangle-mapped textures, no stair steps. Render cost within noise. Limits: stands on the inside of a bend use a flat-shaded back view; crest clip is stepped; `sideOnStrips` now unused except by tests. From Brian's title-screen screenshot: stands read as a flat wall |
| T-314 | Pit lane, visual only: lane band in `road.js`, pit wall, garages in team colours | H | M | T-312, T-313, T-315 | in progress | claude/opus, 2026-12-19 | Brief: `docs/tasks/T-314.md`. No `main.js` edits (props are data-driven). Usable stop is T-601 |
| T-315 | Track limits by surface: kerb and margin drivable with a light penalty; grass slows but is escapable; gravel traps beach the car and reset it; wall limit; no hold after rejoining yourself. Track-level `runoff` list resolved onto segments, gravel and asphalt run-off drawn in `road.js` | M | M | T-111, T-310 | done | claude/sonnet, 2026-12-19 | Brief: `docs/tasks/T-315.md`. Reviewed by Opus. 344 tests. Grass rejoin from 60 m/s keeps 25 to 31 m/s with no hold; gravel stops a 60 m/s car in about 51 m, then resets after 1.5 s. `minSteerSpeedRatio` 0.5 (0.35 could not steer back from x 1.9). Orchestrator added the Valle `runoff` list (gravel right of T1, T4, T7, T11), set `runoffDrawWidth` 2.5 to match `wallEdge`, and mapped unknown surface names to grass. `gravelMaxSpeed` is unreachable with these values; tune by feel. Asphalt run-off colour not checked by eye. Brian playtest: slightly over the lines and the car is stuck; grass should be escapable, gravel not. Code only; Valle run-off data (gravel outside T1, T4, T7, T11) added by the orchestrator after T-312 merges |
| T-316 | Competitive AI: full car top speed and throttle, realistic braking plan, AI uses aero and battery, skill shows in corners and braking; recalibrate `referenceLapS`, skills, difficulty | H | M | T-302, T-401, T-402, T-312, T-315 | done | claude/opus, 2026-12-19 | Brief: `docs/tasks/T-316.md`. Reviewed by Opus. 350 tests. Simulated good-human lap 63.3 s; Normal AI 63.95 to 65.83 s (+1% to +4%), all reach 363 km/h with the wing open; `ai.skills` [1.007..0.979], `referenceLapS` 64.4, hard 1.02, `maxSkill` 1.04. 3-lap sims clean, many order changes. Passing may be easy (P6 to lead in a lap with attack boost). Follow-ups in T-317 | Brian playtest: competitors too slow. AI top speed was `maxSpeed * skill`, no aero or boost, braking planned at 12 m/s², throttle = skill |
| T-317 | AI follow-ups in `main.js` and session: AI open-wing sprite (`ai.aero.state().open`), `?auto=1` HUD reads the autopilot car's aero and battery, qualifying AI times use difficulty-scaled skills, optional AI defending with boost if passing feels too easy | M | S | T-316, T-313 | done | claude/sonnet, 2026-12-19 | Brief: `docs/tasks/T-317.md`. Reviewed by Opus. 366 tests. AI wings open in zones; HUD reads the autopilot car under `?auto=1`; quali follows difficulty (normal 63.95 to 65.83 s, easy 68.0 to 70.0, hard 62.7 to 64.5); `ai.defendBoost` on (3-lap sim: player P2 from P6 instead of P1). Player sprite may lag the OPEN state, not investigated |

## Later

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R-001 | Rust and WebAssembly spike with Macroquad, loading `valle.json` | H | L | M7 | todo | | Brian wants to learn Rust here |
