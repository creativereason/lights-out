# Handoff log

Newest entry first. Every agent adds an entry before ending a session: what changed, what is next, and anything the next agent must know.

## 2026-12-21 · claude/opus · T-325 mobile controls and fullscreen

**Done**
- Boost and aero moved left as taps; the right thumb has only gas and brake. Pause button is 68 px and dark. Hiding the page pauses.
- iPhone: Home Screen app (manifest, icons) plus a tip on the title. Android: fullscreen now asked on finger-up; the old request on finger-down was probably refused.

**Next**
- Brian: try it on the iPhone 17, in Safari and from the Home Screen. Home Screen apps may keep their own storage, so settings can start fresh there.
- T-326 wider view, if the side bars bother him.

## 2026-12-21 · claude/opus · T-323 Easy is arcade

**Done**
- Easy now changes the player's car, not only the AI. Overrides live in `CONFIG.settings.difficulty.player.easy`; `playerConfigFor` merges them. Corners take about 40% more speed than Normal, slides are gentle, dead tyres keep 0.93 grip, and only TOO FAST shows.
- Normal and Hard are unchanged. Easy best laps use their own ghost key.
- T-324: sound toggles from the pause overlay (M, pad left/right, or tap). Same saved setting as the Settings menu.

**Next**
- Brian: play Easy. `cornerMargin` (0.45) sets how much speed corners take. The AI on Easy laps several seconds slower than a tidy player; raise `scale.easy` if the race feels empty.

## 2026-12-20 · claude/opus (orchestrator) · Tyres and pit stops

**Done (pushed)**
- T-601: tyre wear always on (from 2 laps; off in qualifying), optional pit stop with an 80 km/h limiter and an automatic 2.5 s stop at the team box, AI strategy, tyre meter, PIT tags. Pit lane fixes: exit before T1 braking, gantry legs on the pit wall line, lane no longer resets the car, solid pit wall.

- Finish skip fix: Enter on the finish runs the field to the flag and shows results at once (was waiting up to `finishTimeoutS`).
- T-319 corner grip limit: the player can no longer corner 25 to 50% over apex speeds; AI recalibrated (Normal 1.3 to 3.7% off a perfect lap). Quali times use `paceExponent` 0.7. Old ghosts dropped (v2).
- T-322: forgiving understeer slide, approach brake cue (Brake hints setting), squeal, smoke, shake, braking boards for every slow corner. Replaces the harsh T-319 slide Brian hit.
- Open source: MIT `LICENSE` (code and assets), `CONTRIBUTING.md` (fictional-only and original-assets rules), `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1 by reference), `SECURITY.md`, README license and not-affiliated notice. GitHub detects MIT. Repo was already public.
- T-321 crowd and victory music merged (status `review`, not listened to).
- T-320 sound variation merged (status `review`, not listened to).

**Next**
- Brian: play a 3- and 5-lap race; judge the tyre cliff (grip 0.63 dead, `CONFIG.tyres.minGrip`) and the pit entry from the T11 exit (`pit.entry_m` 3780, `blend_m` [140, 60]).
- Brian: listen to T-602, T-320 and T-321 (crowd near stands, win music); phone check T-206; then decide T-207 and the T-604 circuit 2 design.

## 2026-12-19 · claude/opus (orchestrator) · Pit lane, AI follow-ups, touch HUD, mobile shell

**Done (all pushed)**
- T-317 AI follow-ups: AI wings open, `?auto=1` HUD reads the autopilot car, qualifying follows difficulty, `ai.defendBoost`.
- T-208 touch HUD layout (`hudTouch` config) and qualifying tap skip.
- T-206 mobile shell (`src/mobile.js`, viewport, rotate overlay with pause, fullscreen, audio unlock on touch, `touchPixelRatio`). Status `review`: needs Brian on a real iPhone and Android phone.
- T-314 pit lane: lane band, pit wall, garages in team colours. Scenery only.

- T-603 best-lap ghost in qualifying.
- T-602 engine, wind and crowd sound (status `review`: nobody has listened to it yet).
- T-318 polish: sprite pre-warm and bucket cap (early stalls gone), touch hint fades, quit to title from pause (Q, pad Back, touch button).

**Know this**
- Agents symlink `node_modules` into worktrees. `.gitignore` had `node_modules/`, which does not match a symlink, so T-603 committed it and the merge replaced the real folder with a self-link. Fixed (`node_modules` pattern, `npm ci`). Check `git ls-files node_modules` is empty after merges.

**Next**
- Brian: phone check for T-206; decide T-207 (tilt, auto-throttle) after.
- T-601 tyres and pit stop now has a lane to use; see the T-314 notes on the board (gantry leg, exit blend in T1 braking, `wallEdge`).

## 2026-12-19 · claude/opus (orchestrator) · Track, limits, AI and stands merged and live

**Done (all pushed; Brian asked for a push after every task)**
- T-312 track pass: 3,930 m, back straight 949 m with a kink and crest, 168 props, stands at T1, T7 hairpin and main straight left.
- T-315 track limits by surface: kerb margin, escapable grass, gravel traps (right of T1, T4, T7, T11), wall limit, hold only after a reset.
- T-316 competitive AI: same car, aero and battery per AI car, real braking plan; Normal is +1% to +4% off a simulated good human (63.3 s); `referenceLapS` 64.4.
- T-313 3D stands and hoardings in `src/engine/sideOn.js`.

**Next**
- T-314 pit lane is ready (refresh the brief: left of the main straight 0 to 400 m is clear; use `sideOn.js` boxes for pit wall and garages; road band like the T-315 run-off band).
- T-317 AI follow-ups and T-208 touch HUD layout both edit `main.js`: run one at a time. Then T-206 mobile shell.

**Know this**
- A good lap is now about 1:03 to 1:04; Brian's yardstick was 1:20 to 2:00. If he wants longer laps, lengthen the T1 to T6 section rather than the straights.
- Headless screenshots of a race auto-pause (focus loss): press Escape in the script, or use puppeteer.

## 2026-12-19 · claude/opus (orchestrator) · T-205 merged; track and stands wave started

**Done**
- T-205 (Sonnet) merged: touch overlay, tap menus, back buttons, touch hints. 331 tests. Screenshots reviewed (844x390 touch emulation). Overlay covers some HUD; follow-up T-208.
- Pushed T-311 and T-204 to `main` (deploy). T-205 merged locally, not pushed yet.

**In progress**
- T-312 (Sonnet): back straight to about 950 m, kink and crest, denser trackside, more stands, `referenceLapS` recalibration.
- T-313 (Opus subagent): 3D grandstands and hoardings in new `src/engine/sideOn.js`.

**Next**
- T-314 pit lane after both land (refresh its brief first). Then T-208 touch HUD layout, then T-206 mobile shell.

**Know this**
- Lap analysis: skill-1 lap 73.9 s on 4.2 km (about 205 km/h average) is realistic; the back straight was 16.1 s with one prop beside it. Brian's call: shorten it a bit and add life, plus stands and a pit lane.
- Many stale worktrees under `.claude/worktrees/` from earlier waves; safe to prune once their branches are confirmed merged.

## 2026-12-19 · claude/opus (orchestrator) · T-311 and T-204 merged

**Done**
- T-311 (Haiku): jump start on any throttle before go (`jumpThrottle` 0, strict `>`), reaction timed at `reactThrottle` 0.5, shown to 2 decimals.
- T-204 (Sonnet): `src/input/touch.js` (`touchLayout`, `readTouch`, `createTouch`) and the touch merge in `createInput(..., touch)`. 324 tests, build passes. Merged locally, not pushed.

**Next**
- T-205 (Sonnet) is ready: overlay, tap menus, hints, `main.js` wiring. Hooks from T-204: `createTouch(canvas)` as the 4th arg to `createInput`; draw from `touchLayout(CONFIG.render)` plus `readTouch(touch.pointers(), layout)`; read `touch.taps()` once per frame for menus; `touch-action: none` on the canvas (T-206 owns the CSS, but T-205 needs it to test drags in DevTools).

**Know this**
- Subagent worktrees branch from the commit they were spawned at. Commit briefs before dispatching, or the agent will not see them (T-311 worked from the dispatch summary; T-204 fast-forwarded to main itself).

## 2026-12-19 · claude/opus (orchestrator) · Plan v1.1: start fairness and mobile controls

**Done**
- Added T-311 (start fairness) and T-204 to T-207 (mobile) to the board, with briefs for T-311, T-204, T-205, T-206.
- Contracts changed in `docs/ARCHITECTURE.md`: `CONFIG.start` gains `reactThrottle: 0.5` and `jumpThrottle` goes to 0 with a strict `>`; new `input/touch.js (T-204)` section and `CONFIG.input.touch` block; `input.js` ownership now T-201 then T-204; `main.js` order after v1 is T-311, T-205, T-206. `src/config.js` is not changed yet; T-311 and T-204 add their blocks.

**Next**
- Run T-311 (Haiku) and T-204 (Sonnet) in parallel worktrees. Then T-205, then T-206.

**Know this**
- T-311 comes from an outside comment on T-304: with the 0.08 pad deadzone, a trigger held at raw 0.17 reads 0.098, under the old 0.1 jump threshold. The car gets no throttle before go, so the effect was a flattered reaction time and jitter jump starts, not an early launch.
- Steering choice for mobile: drag thumb (analog, anchor where the thumb lands). Tilt is deferred to T-207.

## 2026-12-19 · claude/opus (orchestrator) · v1 complete and live

**Done**
- v1 is live at https://creativereason.github.io/lights-out/. Every push to `main` redeploys through `.github/workflows/deploy.yml`.
- Scope shipped: M1 drivable road, M3 race (lights, props, AI, collisions, results), M4 F1 layer (aero, battery, meters), input polish (gamepad, controls screen), M5 weekend (qualifying, grid, broadcast tower, lower thirds, finish sequence, results), M7 (title, settings, perf pass, deploy). Plus playtest items: grandstands as side-on walls (T-308), start and collision sounds (T-309), braking feel (T-310), full control hints.
- 297 tests. Work done by Haiku and Sonnet subagents in parallel worktrees; Opus planned, reviewed and merged.

**Owed by Brian**
- A hand-driven weekend. Nothing has been driven by a person since T-108. Feel values to judge: `cameraHeight` 4, `centrifugal` 0.37, `steerRate` 0.7, braking (T-310), aero penalty in corners, battery refill rate (`harvestPerSecond` 0.25, maybe 0.15).
- Try a real gamepad or wheel (T-201 is tested with fake pads only).

**Open items for v1.1**
- M6 depth: T-601 tyres and pit stop, T-602 engine and crowd sound, T-603 ghost, T-604 and T-605 second circuit.
- First-sight sprite raster stalls (pre-warm sprites at load). Front-on props still step per 5 m segment; start gantry is a billboard. Parked cars overlap after the finish. No quit-to-title from pause. Impact volume does not scale with closing speed (needs a `closing` field in collisions events). Settings persistence across reload not checked in a browser.
- Debug URL params for testing: `?skipq=1`, `?go=1`, `?ff=S`, `?qff=S`, `?z=M`, `?auto=1`, `?aero=1`, `?boost=1`, `?freeze=1`, `?stage=grid|flag|cut|parc|results`, `?title=1`, `?perf=1`.

## 2026-12-18 · claude/opus (orchestrator) · resumed; autonomous run to v1

**Decision**
- Brian asked for an unattended run to a first version. v1 scope: M1 with a provisional feel pass, M3 race, M4 F1 layer, input polish (T-201, T-202), M5 weekend and style, M7 ship (T-701 to T-703). M6 depth (T-601 to T-605) moves to v1.1.
- T-110 runs as a provisional tuning pass by Sonnet. Brian's drive and sign-off are still owed and can overrule any value.
- Cheapest tier first: Haiku and Sonnet do the work, Opus orchestrates and reviews.

**Merged**
- T-110 provisional pass: `cameraHeight` 4, `cameraLead` 7.5, `centrifugal` 0.37. Hold rule: full steer holds while `|curve| * centrifugal * speed / maxSpeed <= steerRate`. Tightest margin T5 at 1.17. Brian has not driven it.
- Headless Chrome screenshots need `--timeout=6000`; with `--virtual-time-budget` sprites never load.

- M3 contracts and briefs (Sonnet): contracts for `game/start.js`, `game/props.js`, `game/ai.js`, `game/race.js`, `game/collisions.js` in `docs/ARCHITECTURE.md`; briefs T-301 to T-306. AI cars wrap `createPlayerCar` with synthetic input, so `updateOffTrack` stays the one off-track rule. Spin-out reuses `car.hold`. Only T-306 edits `main.js`.
- All M3 config blocks are pre-added to `src/config.js` by the orchestrator, so parallel tasks only change values inside their own block.

- T-301 props, T-302 AI, T-304 start, T-305 race merged. 90+ tests. T-301 and T-305 subagents returned empty reports; the orchestrator reviewed their commits directly.
- For T-306: pass the opponent index (0 to 4) to `createAiCar`, not the grid slot. Prop sizes are unchecked in a browser.

- T-303 collisions merged. 119 tests.

- T-306 M3 integration merged: three-lap race against five AI cars, start lights, props, collisions, text HUD with results. Screenshot check only; nobody has hand-driven a race yet. Headless screenshots need `--timeout=15000`.
- M3 is playable at `npm run dev`. Brian's drive is owed for M1 and M3 feel.

- v1 contracts and briefs merged (M4, M5, M7). New tasks T-404 and T-506 are the only M4 and M5 tasks that edit `main.js`; T-701 follows them. All v1 config blocks and `BROADCAST.hud` are pre-added by the orchestrator.

**In progress**
- T-307 M3 polish (Sonnet).
- Wave A merged: T-402, T-201, T-501, T-502, T-504, T-403, T-202, T-503, plus T-307. 224 tests. T-307 and T-504 both created `game/finish.js`; the orchestrator merged them into one module.
- Merged: T-401 aero, T-308 grandstands (side-on walls), T-505 theme, T-309 sounds. 266 tests.
- Merged: T-404 M4 integration and T-310 braking (lift-off 15 m/s² at top speed, brake 47). `meters.showKeyHint` false: the full hint line names every key. `session.referenceLapS` 72.5 after the drag change. 269 tests.
- Merged: T-506 weekend: qualifying, grid card, race with tower and lower thirds, flag, side cut, parc fermé, results, Enter to race again. Debug `?skipq=1`, `?qff=`, `?stage=grid|flag|cut|parc|results`. Headless screenshots with sprites need the CDP script the T-506 agent wrote (scratchpad `cdp.mjs`, not committed).
- Merged: T-701 title, settings (laps, difficulty, sound), controls and pause overlays, readable readout and hint panels.
- Merged: T-703. GitHub Pages enabled (Source: GitHub Actions) by the orchestrator via the API. First deploy run passed test, build and deploy. Live at https://creativereason.github.io/lights-out/; page, bundle and sprites return 200. Every push to `main` redeploys.
- Now running: T-702 performance pass (Sonnet). Its merge redeploys automatically.
- Brian playtest feedback: grandstands look wrong when driving past (T-308, after T-307), and the start needs sound (T-309, Haiku, hooked in by T-404).

## 2026-12-18 · cursor/grok (orchestrator) · T-111 done, T-110 ready

**Merged**
- T-111 on `task/T-111-off-track`. Leaving the road ignores throttle and slows to 0 with `offRoadDecel`. Back on the road, throttle stays ignored for `offRoadHold` (3 s). Still off after `offLimit` (4 s), the car is placed `resetBack` (80 m) before the exit, at `x` 0 and `speed` 0, then held. `updateOffTrack` is the one function the AI will call. A backward `z` does not count a lap.
- 61 tests passed. In the browser the car left the road at 108 km/h, stopped at 0 km/h on the grass, then sat back on the asphalt.
- Reviewed by cursor/grok. `src/game/car.js` has not been re-checked by Claude Opus.
- Input polish moved to phase 4, after the race and the F1 layer. T-201 and T-202 depend on T-403.

**Next**
- T-110 is ready. Brian drives Valle (`npm run dev`) and signs off. Brief: `docs/tasks/T-110.md`.
- Do not start T-201, T-202, or the race tasks until that sign-off.

## 2026-12-18 · cursor/grok (orchestrator) · input polish after race and F1

**Changed**
- Phase order is now race, then F1 layer, then input polish. Task IDs stay T-201, T-202, T-301, T-401.
- T-201 and T-202 depend on T-403. Do not dispatch them until the aero and battery meters are in. Keyboard driving covers M1, the race, and the F1 layer.

**Next**
- Finish T-111 on `task/T-111-off-track`. Then T-110 with Brian.

## 2026-12-18 · cursor/grok (orchestrator) · T-111 off-track recovery

**Added**
- T-111, ready. Brief: `docs/tasks/T-111.md`. Leaving the road forces a stop. Throttle does nothing off the road, and the stop holds for `offRoadHold` (3 s) after the car gets back on. Still off after `offLimit` (4 s), the car is placed `resetBack` (80 m) before the point it left, at `x` 0 and `speed` 0, then held.
- The player and the AI share that rule. T-303 depends on T-111 and must not invent a second one.
- T-110 now depends on T-111. Do not sign M1 off while grass is still a 25 m/s cruise.

**Next**
- Dispatch T-111 (Sonnet). Then T-110 with Brian.

## 2026-12-18 · cursor/grok (orchestrator) · T-109 done, T-110 ready

**Merged**
- T-109 on `main`. Far, mid, and near layers draw between sky and road. `CONFIG.backdrop` is `artWidth` 1504 and `artHeight` 140.
- Checked in the browser: mountains, the village tower, and trees sit on the horizon at the start. At 342 km/h the road still bends and the backdrop stays in place. 57 tests passed.
- Reviewed by cursor/grok. `src/engine/backdrop.js` has not been re-checked by Claude Opus.

**Next**
- T-110 is ready. Brian drives Valle (`npm run dev`) and signs off. Brief: `docs/tasks/T-110.md`.
- Open feel items: `cameraHeight` about 4 instead of 2.2, `elevationScale` 2, `curveScale` 0.11, `cameraLead` 4.2, `steerRate` 0.7, `centrifugal` 0.3 (still stronger than full steer on a fast corner).
- Do not start T-201 or T-202 until that sign-off.

## 2026-12-18 · cursor/grok (orchestrator) · merged to main

**Merged**
- `task/T-108-loop` into `main`. That brings T-106, T-107, the sky slot, and T-108.
- `task/T-105-backdrop` into `main`. `valle-far.svg`, `valle-mid.svg`, `valle-near.svg`.

**Next**
- T-109 is ready. Brief: `docs/tasks/T-109.md`.
- T-110 waits on T-109. Brian can already drive `main` for a first feel pass. Sign-off waits for the backdrop.
- Phase 2 briefs exist. Do not start T-201 or T-202 until T-110 is signed off.

## 2026-12-18 · cursor/grok (orchestrator) · T-106, T-107, T-108 reviewed

**Reviewed**
- T-106, T-107, and T-108 are done. Reviewed by cursor/grok acting as orchestrator, not by Claude Opus. Brian can ask Opus to re-check `src/engine/` and `src/game/car.js`.
- `npm test` 55 passed. `npm run build` is clean.
- The fixed `playerCarGroundY` of 500 is gone. The camera sits `cameraLead` 4.2 m behind the car. `projectAhead` places the sprite. The segment under the camera is clipped at `nearPlane` 0.3 m and projects below the canvas, which is why a pixel ground line was wrong.
- `steerRate` is 0.7. Full lock at max speed reaches the edge in about 1.4 s. A short steer at 220 km/h stayed on the main straight.
- `bucketStep` 8 and `maxCacheEntries` 400 now live on `CONFIG.render`.
- Production preview at `npm run preview`: all 16 sprite SVGs from `manifest.js` returned HTTP 200, and the car drew.
- Frame time in Cursor's Chromium (Chrome 150), 960 x 540, 300 segments, while driving: about 60 fps, slowest frame about 56. Not a separate Chrome window.

**Next**
- Merge `task/T-105-backdrop` (three layer SVGs, checked against the combined file). Then T-109.
- T-110 is the M1 sign-off with Brian. Brief: `docs/tasks/T-110.md`. `centrifugal` 0.3 still beats full steer on a curve of 4 at full speed.
- Phase 2 briefs are written (`T-201`, `T-202`). Do not dispatch them until T-110 is signed off.

**Know this**
- `main` will get T-108 (which contains T-106, the sky slot, and the loop) and then T-105.

## 2026-12-18 · cursor/grok · T-108 M1 loop in review

**Done**
- T-108: `startLoop` fixed-step accumulator. `main.js` drives Valle on the keyboard with a lap timer, pause, speed in km/h, and the Solstice car.
- `npm test` 52 passed. `npm run build` is clean.
- Checked in the browser: start line at 0 km/h, throttle to 218 km/h with the timer running, steer swaps to the turn sprite and the car leaves the road, off-road holds 90 km/h, Esc pauses and freezes the timer. Road preview still draws the T4 crest and the T7 hairpin at 60 fps after the sky split.

**Next**
- Review T-106, T-107, the sky slot, and T-108. Then T-110 feel with Brian, and T-105 so T-109 can draw the backdrop.
- T-110 should try `cameraHeight` around 4 and a lower `steerRate`. Full lock at 95 m/s crosses a road half-width in about 0.45 s.

**Know this**
- Branches, not merged to `main`: `task/T-107-car`, `task/T-109-sky-slot`, `task/T-108-loop` (current). `task/T-106-config` was merged to `main`.
- The player car sits at `CONFIG.render.playerCarGroundY` (500). `drawSprite` is shifted up by `height * groundLineOffsetRatio` (5/72).
- Lap time starts on the first throttle. `car.z` wraps in `main.js`, not in `car.js`.
- T-105 backdrop split is still ready and untouched.

## 2026-12-18 · cursor/grok · road sky slot for T-109

**Done**
- Split sky and haze out of `renderRoad`. New exports: `renderSky`, `renderHaze`, `horizonY`.
- Default `renderRoad` still paints sky, ground, road and haze. `{ skipSky: true }` skips the atmosphere so a backdrop can sit between sky and road.
- Draw order for T-109: `renderSky`, backdrop, `renderRoad` with `skipSky`, `renderHaze`. Recorded in `docs/ARCHITECTURE.md` and on T-109.

**Next**
- T-105 layer SVGs, then T-109. T-108 can proceed without the backdrop.

## 2026-12-18 · cursor/grok · T-107 car physics in review

**Done**
- T-107: `src/game/car.js` with throttle, brake, coast, steering scaled by speed, centrifugal push, off-road cap. `spriteForSteer` picks closed or turn (mirrored for left).
- `CONFIG.car` gained `coastDecel` 6, `steerSpriteThreshold` 0.3, `groundLineOffsetRatio` 5/72.
- 13 tests in `tests/game/car.test.js`. `npm test` 48 passed.

**Next**
- Review T-106 and T-107. Then split sky out of `renderRoad` for T-109, then T-108.

**Know this**
- Car `z` is not wrapped in `car.js`. The loop must wrap the lap.
- Draw the player car with `y` shifted up by `height * CONFIG.car.groundLineOffsetRatio`.

## 2026-12-18 · cursor/grok · T-106 config in review

**Done**
- T-106: `src/config.js` holds every tuning number. Copied the architecture block and added T-103 renderer tunables to `CONFIG.road`.
- `createInput` defaults to `CONFIG.input`. `sprites.js` rasterizes at `CONFIG.render.pixelRatio`. `road.js` reads `CONFIG.road` and still exports `DEFAULTS`.
- `docs/ARCHITECTURE.md` config block now lists the extra `road` keys.

**Next**
- Review T-106. Then T-107 car physics.

**Know this**
- `sprites.js` still has local `bucketStep` 8 and `maxCacheEntries` 400. Move them if a later task wants every number in config.

## 2026-12-18 · claude/opus (orchestrator) · T-101 done, Wave 2 done

**Done**
- T-101 scaffold merged to `main`: Vite 6, Vitest 3 with jsdom, `index.html` with a 16:9 canvas, placeholder `src/main.js`, empty stubs for every Phase 1 module, smoke test on `valle.json`. `npm test` and `npm run build` pass.

**Merged**
- T-102 input (Haiku) reviewed and merged. 14 tests. Follow-up for T-106: make `createInput`'s default `config` `CONFIG.input`, and `sprites.js` use `CONFIG.render.pixelRatio`.

- T-104 sprites (Sonnet) reviewed and merged, plus a one-line fix by Opus: failed rasters are no longer retried every frame. 9 tests. Not yet checked by eye: trackside rows and the flipped `rear-turn-right` in `/dev/sprites-preview.html`. Production asset URLs from `src/engine/manifest.js` are untested until `main.js` imports it (T-108).
- Car SVGs put the ground line at y=59 of a 64-unit viewBox. `drawSprite` bottom-centre therefore sits about 5 units low; offset it when placing the car (T-107/T-108).

- T-103 road renderer (Opus) reviewed and merged. 11 tests. Preview at `/dev/road-preview.html` with `?z=`, `?x=`, `?h=` URL params and a section jump list. Checked with headless Chrome screenshots: straight at z=0, T4 crest hides the road beyond from about 1,545 m, T7 hairpin bends hard left. Real-Chrome fps not measured yet.
- Added `road.js` tunables: curveScale 0.11, kerbWidthRatio 0.12, edgeLineRatio 0.025, edgeLineInsetRatio 0.03, nearPlane 0.3, hazeAbove 40, hazeBelow 24, hazeAlpha 0.6, elevationScale 2 (draw-only; segment y stays in true meters).

**Next**
- Ready now: T-107 car physics (Sonnet, needs a brief), T-106 config (local or Haiku), T-105 backdrop split (local).
- Before T-109: `renderRoad` paints the sky, so the backdrop needs a slot. Small `road.js` change by Opus.
- T-110: try a higher `cameraHeight`; distant road bunches up at 2.2 m.

**Process**
- Wave 2 ran as three parallel subagents in git worktrees under `.claude/worktrees/` (gitignored). Subagents did not edit the board or handoff; the orchestrator did on merge.

**Know this**
- `npm install` warns that the esbuild postinstall script was skipped. Build and tests still work.
- `dev/*.html` preview pages run under `npm run dev` only; `vite build` bundles `index.html` alone.

## 2026-12-18 · claude/opus (orchestrator) · Phase 0 setup

**Done**
- Repo created with README, AGENTS, CLAUDE, architecture contracts, orchestration plan and task board.
- Sprites exported from the design canvas: 5 car frames (rear closed, rear open, rear turn right, side closed, side open) and 10 trackside sprites, plus the combined Valle backdrop.
- `src/data/tracks/valle.json` generated from the track plan geometry: 4,200 m, 22 sections, 11 corners, elevation from -8 m to +18 m, sectors, aero zones and a first pass at props.
- `src/data/teams.json` with six fictional teams and livery colors.

**Next**
- Wave 1: T-101 scaffold (Haiku).
- Wave 2 in parallel once T-101 lands: T-102 input (Haiku), T-103 road renderer (Opus), T-104 sprites (Sonnet).
- Local-model tasks ready now: T-105 backdrop split, and T-106 config once T-101 lands. Run them on Qwen or Gemma with the brief pasted in.

**Know this**
- Design source of truth: the "Lights Out style storyboards" canvas in Claude (Round 3 page: circuit kit, side view, Valle track plan).
- Left-turn car frame is `rear-turn-right.svg` mirrored. Livery is `currentColor` in every car SVG.
