# Handoff log

Newest entry first. Every agent adds an entry before ending a session: what changed, what is next, and anything the next agent must know.

## 2026-12-18 · claude/opus (orchestrator) · T-101 done, Wave 2 dispatched

**Done**
- T-101 scaffold merged to `main`: Vite 6, Vitest 3 with jsdom, `index.html` with a 16:9 canvas, placeholder `src/main.js`, empty stubs for every Phase 1 module, smoke test on `valle.json`. `npm test` and `npm run build` pass.

**Merged**
- T-102 input (Haiku) reviewed and merged. 14 tests. Follow-up for T-106: make `createInput`'s default `config` `CONFIG.input`, and `sprites.js` use `CONFIG.render.pixelRatio`.

- T-104 sprites (Sonnet) reviewed and merged, plus a one-line fix by Opus: failed rasters are no longer retried every frame. 9 tests. Not yet checked by eye: trackside rows and the flipped `rear-turn-right` in `/dev/sprites-preview.html`. Production asset URLs from `src/engine/manifest.js` are untested until `main.js` imports it (T-108).
- Car SVGs put the ground line at y=59 of a 64-unit viewBox. `drawSprite` bottom-centre therefore sits about 5 units low; offset it when placing the car (T-107/T-108).

**In progress**
- Wave 2 running in parallel, each in its own git worktree and branch: T-102 input (Haiku, `task/T-102-input`), T-103 road renderer (Opus, `task/T-103-road`), T-104 sprites (Sonnet, `task/T-104-sprites`).
- Subagents do not edit `docs/TASKS.md` or `docs/HANDOFF.md`; the orchestrator moves the board on review and merge.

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
