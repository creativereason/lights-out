# Orchestration plan

Lights Out is built by several agents at once. One orchestrator (Claude Opus) plans, writes briefs, dispatches and reviews. Each task goes to the cheapest tier that can finish it well. Progress lives in `docs/TASKS.md`; session notes live in `docs/HANDOFF.md`.

## Model tiers

| Tier | Who | Give it | Keep it away from |
| --- | --- | --- | --- |
| **L** Local | Qwen 3.6 27B or Gemma 4 on the Mac via omlx, or Ollama | Mechanical work with an exact spec: splitting SVGs, data entry, config files, copy, docs formatting | Architecture, physics, anything needing judgment about feel |
| **C** Cursor | Grok or other Cursor agents | Visible UI features with a clear brief: HUD panels, screens, prop placement, sound hookup | Engine internals and shared contracts |
| **S** Haiku | Claude Haiku | Small single-module tasks with a fixed contract and tests: scaffold, input, start lights, deploy | Cross-module design |
| **M** Sonnet | Claude Sonnet | Medium features across one or two modules: sprites, car physics, gamepad, race manager, aero and battery | Core projection math, final feel tuning |
| **H** Opus | Claude Opus | Road renderer, game loop integration, AI, feel tuning, reviews, orchestration | Busywork a cheaper tier can do |

Rule of thumb: if a task's acceptance check is "matches the spec," it goes low. If the check is "feels right" or "holds up under every other module," it goes high.

## Level of effort

| LOE | Rough agent time | Example |
| --- | --- | --- |
| XS | under 1 hour | Split a backdrop SVG into three files |
| S | 1 to 2 hours | Keyboard input module with tests |
| M | half a day | Sprite rasterizer with livery cache |
| L | 1 to 2 days | Pseudo-3D road renderer with curves and hills |

## Phases and waves

Each phase ends with something playable in the browser. Inside a phase, tasks run in waves. Tasks in the same wave touch different files and depend only on contracts in `docs/ARCHITECTURE.md`, so they can run in parallel.

| Phase | Goal | Waves |
| --- | --- | --- |
| 0 Setup | Repo, docs, sprites, Valle data | Done by orchestrator |
| 1 Drivable road (M1) | Drive Valle on the keyboard with a lap timer, gray-box feel | W1: T-101. W2: T-102, T-103, T-104, T-105, T-106. W3: T-107, T-109. W4: T-108. W5: T-111 off-track recovery, then T-110 |
| 2 Race (M3) | AI field, collisions, lights-out start, five-lap race | W1: T-301, T-304. W2: T-302, T-303. W3: T-305 |
| 3 F1 layer (M4) | Active aero, battery boost, meters | T-401, T-402 in parallel, then T-403 |
| 4 Input polish (M2) | Tuned steering, gamepad and wheel | T-201, T-202 |
| 5 Weekend and style (M5) | Qualifying, broadcast HUD, results, finish sequence | T-501, T-502, T-503 in parallel, then T-504, T-505 |
| 6 Depth (M6), v1.1 | Tyres, pit stop, sound, ghost, two more circuits | All parallel |
| 7 Ship (M7) | Title screen, performance, deploy | T-701, T-702, then T-703 |
| Later | Rust and WebAssembly port | R-001 spike after M7 |

## Critical path

T-101 → T-103 → T-108 → T-110 is the spine of M1. Everything else in Phase 1 runs beside it. T-103 (road renderer) is the riskiest task in the project, so it goes to Opus first, and M1 is not done until Brian has driven it on a keyboard and signed off on feel.

## How dispatch works

1. The orchestrator moves a task to `ready` and writes `docs/tasks/T-xxx.md`: goal, files, contract, acceptance checks, out of scope.
2. A Claude subagent, a Cursor agent or a local model claims it (see `AGENTS.md`).
3. Work comes back as a branch or commit with the board set to `review`.
4. A reviewer one tier up checks it, runs `npm test` and either marks it `done` or returns it with notes.
5. The orchestrator updates the handoff log and opens the next wave.

### Running local-model tasks

Local tasks are written so a 27B model can finish them in one pass. Paste the brief from `docs/tasks/T-xxx.md` together with the files it names into the model, then save its output to the listed paths. A Haiku or Sonnet review is required before `done`.

### Running Cursor tasks

Open the repo in Cursor, point the agent at `AGENTS.md` and the brief, and let it claim the task on the board. Cursor work stays inside `src/hud/`, `src/ui/` and the data files unless the brief says otherwise.

## Review gates

- Anything under `src/engine/`: Opus review.
- Physics and AI (`src/game/`): Opus or Sonnet review, plus a short drive.
- HUD, UI, data and docs: one tier up.
- End of each phase: Brian plays it and the orchestrator records the verdict in `docs/HANDOFF.md`.
