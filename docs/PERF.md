# Performance (T-702)

## Method

- Production build: `npx vite build && npx vite preview --port 5191 --strictPort`.
- Headless Chrome 960 x 540, deviceScaleFactor 1, driven over CDP (scripts kept out of the repo).
- Scene: `?skipq=1&auto=1&ff=20` (race, six cars, props, stands, full HUD, drawDistance 300). Also `?z=` sweeps around the lap.
- Frame time: `requestAnimationFrame` deltas over 600 frames. Script time: `Performance.getMetrics` `ScriptDuration` and `TaskDuration` deltas per frame. CPU: `Profiler` sampling at 100 us for 5 s.
- New `?perf=1` overlay (off by default) shows frame time (avg, p95 over 120 frames), `render()` CPU time (avg, p95) and sprite cache size. `window.__perf` exposes the same numbers for scripts.

## Numbers

Headless Chrome is capped at 60 Hz, so frame time is a pass/fail check; `render()` CPU time and script time are the useful numbers. Quoted numbers come from a single Mac session and move by about 0.1 ms run to run.

| Metric | Before | After |
| --- | --- | --- |
| Frame p50 / p95 (600 frames) | 16.7 / 16.7 ms | 16.7 / 16.8 ms |
| Script per frame | 0.7 to 1.8 ms | 0.7 to 2.1 ms (noise) |
| `render()` CPU, z=0 | 0.96 ms avg, 1.3 p95 | 0.84 ms avg, 1.3 p95 |
| `render()` CPU, z=3200 (stands) | 0.68 ms avg | 0.69 ms avg |
| Main thread busy (profiler) | about 5% | about 5% |

The game already met the target before any change: 60 fps, p95 under 20 ms, about 1 ms of JS per frame (6 percent of the 16.7 ms budget). CPU profile at a stands view: 95 percent idle; the visible costs are `drawImage` 0.6%, GC 0.3%, `fillText` 0.2%.

## What changed

- `?perf=1` overlay and `spriteCacheSize()` export in `engine/sprites.js`; tuning in `CONFIG.perf`.
- `drawScene` reuses one `Map` and one items array instead of allocating them every frame (less GC).
- `drawHintLine` caches `measureText` results by string.

Visuals are unchanged.

## Remaining hotspots

1. First-sight sprite rasterization: a new sprite size bucket is rasterized from SVG on demand, which shows as a one-off stall (p99 up to 80 ms, max 150 ms in the first seconds of a run). Pre-warming common sprites at load would remove it.
2. `drawSideOn` calls `projectAhead` per strip (up to 64 strips, each walking up to 300 segments) for every visible stand or hoarding. Cheap today, but it is the one loop that scales badly if wall count grows.
3. Per-sprite `ctx.save`/`clip`/`restore` for props and cars.
4. Per-segment `fillRect` plus three quads in `renderRoad` (about 1200 path fills per frame). A GPU-backed canvas absorbs this; a software canvas would not.
5. GPU raster time is not visible in these numbers. Headless Chrome has no real display, so check the overlay on the real machine.

## After T-312 (shorter back straight, 168 placed props vs 56)

Dev server, headless Chrome 960 x 540, `?perf=1`, 6 s per scene. `render()` CPU avg / p95 in ms, before to after: z=0 0.56/0.9 to 0.69/1.0; z=2300 (back straight) 0.40/0.7 to 0.49/0.6; z=2780 (T7 stands) 0.41/0.7 to 0.50/0.6; z=640 (T1) 0.50/0.8 to 0.48/0.6. Frame time stays 16.7 ms (p95 17.5). Cost rose by about 0.1 ms; the `ff=20` run shows more first-sight sprite rasterization stalls (cache 346 vs 131) in the first seconds, as hotspot 1 above predicts.


## T-318 sprite pre-warm (2026-12-19)

`?perf=1&ff=20`, 6 s headless, 3 runs: frames over 25 ms 12 to 15 before, 1 after (page startup); worst frame 117 to 217 ms before, 83 to 100 ms after. Main cause was near props requesting buckets up to about 19,000 px; `CONFIG.render.maxBucket` 512 caps them. Pre-warm plan in `engine/sprites.js` (`prewarmPlan`, `createPrewarmer`), tuning in `CONFIG.render.prewarm`.
