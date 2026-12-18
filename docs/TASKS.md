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
| T-105 | Split `valle-combined.svg` into far, mid and near layer SVGs | L | XS | | ready | | Brief: `docs/tasks/T-105.md` |
| T-106 | `src/config.js` with the values in `docs/ARCHITECTURE.md` | L | XS | T-101 | review | cursor/grok, 2026-12-18 | `src/config.js` created. Renderer tunables live on `CONFIG.road`. `input.js`, `sprites.js` and `road.js` default to `CONFIG`. `road.js` still exports `DEFAULTS` as `CONFIG.road`. `sprites.js` still keeps local `bucketStep` 8 and `maxCacheEntries` 400. `npm test` 35 passed. Needs review. |
| T-107 | `src/game/car.js`: throttle, brake, steering, off-road, centrifugal push | M | M | T-102, T-103 | review | cursor/grok, 2026-12-18 | Brief: `docs/tasks/T-107.md`. `createPlayerCar` and `spriteForSteer`. Added `coastDecel`, `steerSpriteThreshold`, `groundLineOffsetRatio` to `CONFIG.car`. 13 car tests. `npm test` 48 passed. Needs physics review and a drive in T-108. |
| T-108 | `src/engine/loop.js` and M1 integration in `main.js`: drive Valle with a lap timer | H | M | T-102 to T-107 | review | cursor/grok, 2026-12-18 | Brief: `docs/tasks/T-108.md`. Loop tests pass. Drove in the browser: throttle, steer, off-road slowdown, pause. Player car uses `playerCarGroundY` 500 because the camera segment projects below the canvas. Full steer at speed leaves the road in under half a second. Needs Opus review and T-110 feel. |
| T-109 | `src/engine/backdrop.js`: three-layer parallax | C | S | T-104, T-105 | todo | | Sky slot is in: `renderSky`, `renderHaze`, `horizonY`, and `renderRoad(..., { skipSky: true })`. Draw order: `renderSky`, backdrop, `renderRoad` with `skipSky`, `renderHaze`. Still blocked on T-105 layer SVGs. |
| T-110 | M1 playtest and feel tuning with Brian | H | S | T-108, T-109 | todo | | Sign-off gate for M1. Try `cameraHeight` around 4 (`?h=4` in road preview reads better than 2.2) and review `elevationScale` 2 and `curveScale` 0.11 |

## Phase 2: Input polish (M2)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-201 | Gamepad and wheel through the Gamepad API, G29 axis mapping | M | M | T-110 | todo | | |
| T-202 | Controls screen showing the key map | C | S | T-110 | todo | | |

## Phase 3: Race (M3)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-301 | Place props from `valle.json`, tune offsets, add hit boxes | C | M | T-110 | todo | | |
| T-302 | `src/game/ai.js`: racing line, pace from `apex_kmh`, overtaking | H | L | T-110 | todo | | |
| T-303 | Car-to-car and prop collisions, spin-out | M | M | T-301, T-302 | todo | | |
| T-304 | Lights-out start: five lights, random delay, jump-start penalty, reaction time | S | S | T-110 | todo | | |
| T-305 | `src/game/race.js`: laps, positions, intervals, results data | M | M | T-302 | todo | | |

## Phase 4: F1 layer (M4)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-401 | Active aero: toggle, drag and grip model, `rear-open` sprite swap | M | M | T-305 | todo | | |
| T-402 | Battery: harvest under braking, boost within 1 s of the car ahead | M | M | T-305 | todo | | |
| T-403 | HUD meters for aero state and battery | C | S | T-401, T-402 | todo | | |

## Phase 5: Weekend and style (M5)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-501 | Qualifying lap that sets the grid | M | M | T-305 | todo | | |
| T-502 | Timing tower and lower thirds in the Broadcast refined style | C | M | T-305 | todo | | |
| T-503 | Starting grid and results cards | C | S | T-501 | todo | | |
| T-504 | Finish sequence: side-view camera cut, chequered flag, parc fermé | M | M | T-305 | todo | | Uses `car/side-*.svg` |
| T-505 | Theme pass: Broadcast refined colors and type everywhere | M | S | T-502, T-503 | todo | | |

## Phase 6: Depth (M6)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-601 | Tyre wear and one pit stop | M | M | M5 | todo | | |
| T-602 | Sound: engine pitch by speed, crowd and wind | C | M | M5 | todo | | |
| T-603 | Best-lap ghost | S | S | M5 | todo | | |
| T-604 | Circuit 2 design (layout, plan, kit) | H | M | M5 | todo | | |
| T-605 | Circuit 2 data entry from the design | L | S | T-604 | todo | | |

## Phase 7: Ship (M7)

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-701 | Title screen and settings | C | S | M6 | todo | | |
| T-702 | Performance pass | H | S | M6 | todo | | |
| T-703 | Deploy to GitHub Pages, link from creativereason.com | S | XS | T-701, T-702 | todo | | |

## Later

| ID | Task | Tier | LOE | Depends | Status | Owner | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R-001 | Rust and WebAssembly spike with Macroquad, loading `valle.json` | H | L | M7 | todo | | Brian wants to learn Rust here |
