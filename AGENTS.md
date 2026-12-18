# Agent guide

This file is for every coding agent on this repo: Claude (Opus, Sonnet, Haiku), Cursor agents (Grok and others), and local models (Qwen, Gemma). Read it before touching code. `CLAUDE.md` points here.

## Start of every session

1. Read `docs/HANDOFF.md`, newest entry first. It says what just happened and what is next.
2. Open `docs/TASKS.md`. Find your task, or the next `ready` task for your tier.
3. Read the task's brief in `docs/tasks/T-xxx.md` if one exists, and the module contract in `docs/ARCHITECTURE.md`.
4. Only then open code.

## Claiming and finishing work

- **Claim.** Set the task's status to `in-progress` and fill Owner as `tool/model, YYYY-MM-DD` (for example `claude/sonnet, 2026-12-18` or `cursor/grok, 2026-12-19`). Commit that change on its own: `chore(tasks): claim T-104`.
- **Branch.** Work on `task/T-xxx-short-name`. Small docs and data fixes may go straight to `main`.
- **Stay in scope.** Touch only the files the brief lists. If you need a change elsewhere, write it down under Notes on the task instead of making it.
- **Finish.** Tests pass (`npm test`), then set status to `review`, list what changed and anything left open under Notes, and add a dated entry to the top of `docs/HANDOFF.md`.
- **Blocked.** Set status to `blocked` and say what you need in Notes. Do not guess at a contract; ask.

Statuses: `todo` (not ready, dependencies open), `ready` (can start now), `in-progress`, `review`, `done`, `blocked`.

Reviews go one tier up, or to Opus for anything under `src/engine/`. The reviewer moves `review` to `done` or back to `in-progress` with notes.

## Code conventions

- Plain JavaScript ES modules. No framework, no TypeScript, no game engine.
- One HTML canvas. Draw with the 2D context.
- Units inside the game: meters, seconds, meters per second. Convert to km/h only for display.
- Lateral position on the road: `-1` is the left edge, `0` the centre line, `1` the right edge.
- Curve values follow `valle.json`: negative bends left, positive right, magnitude 1 (kink) to 6 (hairpin).
- Every tuning number lives in `src/config.js`. No magic numbers in modules.
- Pure logic (input smoothing, physics, race order, timing) gets unit tests with Vitest. Rendering code does not need tests but needs a visible check.
- Keep modules small and importable on their own. Follow the exported function names in `docs/ARCHITECTURE.md` exactly, because other tasks build against them in parallel.
- Keyboard first. Never add a feature that only works with a mouse or a gamepad.
- Commits: `feat(scope): …`, `fix(scope): …`, `chore(scope): …`, `docs: …`, with the task ID in the body.

## Assets

- Sprites are SVG in `assets/sprites/`. The livery color is `currentColor`; `src/engine/sprites.js` swaps in team colors when it rasterizes.
- A sprite's origin is its base centre (trackside) or the ground line (cars). Read the comment at the top of each SVG.
- Invented names only. No real teams, drivers, sponsors, logos or F1 trademarks anywhere, including test data.

## Tiers

`docs/PLAN.md` explains which tier takes which kind of task. If a task turns out harder than its tier, stop, set it back to `ready`, and bump its tier with a note. That is a good outcome, not a failure.

## Writing style for docs and notes

Short, direct sentences in active voice. No em dashes. Concrete over abstract: name the file, the function, the number.
