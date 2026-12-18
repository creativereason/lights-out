# CLAUDE.md

Read `AGENTS.md` first. Everything there applies to you. This file adds what is specific to Claude.

## Your roles here

- **Opus** orchestrates: keeps `docs/PLAN.md` and `docs/TASKS.md` current, writes briefs in `docs/tasks/`, dispatches work to cheaper tiers, reviews engine code, and owns the hard tasks (road renderer, game loop, AI, feel tuning).
- **Sonnet** takes medium tasks: features that cross one or two modules, with tests.
- **Haiku** takes small, well-specified tasks: scaffolding, single modules with a clear contract, simple screens.

## When orchestrating

1. Pick `ready` tasks whose dependencies are `done` or whose contracts are fixed in `docs/ARCHITECTURE.md`. Parallel work is fine when tasks touch different files.
2. Write or refresh the brief in `docs/tasks/T-xxx.md`: goal, files to touch, contract, acceptance checks, out of scope.
3. Dispatch to the tier listed on the task. Use the cheapest tier that can finish it.
4. When work comes back, review it, run `npm test`, update the board and `docs/HANDOFF.md`, and commit.
5. If Brian switches tools mid-stream, the board and the handoff log must be enough for the next agent to continue. Update them before ending any session.

## Commands

```sh
npm run dev
npm test
npm run build
```

## Things to avoid

- Changing a contract in `docs/ARCHITECTURE.md` without updating every task that depends on it.
- Large refactors bundled into feature tasks.
- Real F1 names, teams, logos or fonts.
