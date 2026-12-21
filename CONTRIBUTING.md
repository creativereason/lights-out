# Contributing to Lights Out

Thanks for your interest. Lights Out is a small browser racing game in plain JavaScript and canvas. Bug reports, playtest notes, new circuits and code changes are all welcome.

## Getting started

```sh
npm install
npm run dev      # local dev server at http://localhost:5173
npm test         # unit tests (Vitest)
npm run build    # static site in dist/
```

You need Node 20 or newer. The game has no runtime dependencies: Vite and Vitest are only for development.

## Before you open a pull request

- Read the module contracts in `docs/ARCHITECTURE.md`. Code against them. If your change needs a contract to change, say so in the pull request and update the document.
- `npm test` and `npm run build` must pass. Add tests for new logic: pure functions in `src/game/`, `src/engine/` and `src/hud/` are easy to test.
- Keep one change per pull request. Do not bundle a large refactor into a feature.
- Match the existing style: ES modules, no framework, tunable numbers in `src/config.js` rather than inline.
- Describe what you changed and how you checked it. A screenshot helps for anything visual; the debug URL parameters listed at the top of `src/main.js` (for example `?skipq=1&go=1&z=300`) jump straight to a scene.

## What fits the project

- **Fictional only.** No real Formula 1 names, teams, drivers, sponsors, logos, liveries, fonts, circuit layouts or broadcast graphics. Invent your own. This keeps the project clear of trademarks and lets anyone reuse it.
- **Original assets only.** Sprites are hand-written SVG and every sound is synthesized with Web Audio. Do not add images, fonts, music or sound files unless you made them yourself and license them under this project's MIT license.
- **Runs in a browser with no build-time services.** Keyboard first; gamepad and touch are supported.

## Reporting bugs and ideas

Open an issue with what you did, what you expected, what happened, and your browser and device. For gameplay feel, the lap time, difficulty setting and a screenshot of the HUD help a lot.

## How the project is organised

`docs/TASKS.md` is the task board and `docs/HANDOFF.md` the session log. Much of the code was written with AI coding agents working from briefs in `docs/tasks/`; `AGENTS.md` and `CLAUDE.md` describe that workflow. You do not need to use it, but the board is the best place to see what is planned and what is in progress.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
