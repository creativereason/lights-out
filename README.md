# Lights Out

A browser racing game in the spirit of Pole Position, with a modern F1 race weekend on top. You qualify, start from your grid slot when the five red lights go out, and race fictional teams around fictional circuits. It plays fully on a keyboard. A gamepad or a wheel such as a Logitech G29 is optional.

The road uses the classic pseudo-3D strip technique on a single HTML canvas, so there is no 3D engine. Two mechanics come from the 2026 F1 rules: you switch active aero yourself (low drag on straights, downforce in corners), and you harvest battery energy under braking and spend it to overtake within a second of the car ahead.

Working title. All teams, drivers, sponsors and circuits are invented.

## Status

Early build. Design is done, engine work has started. See [docs/TASKS.md](docs/TASKS.md) for exactly where things stand and [docs/HANDOFF.md](docs/HANDOFF.md) for the latest session notes.

## Run it

```sh
npm install
npm run dev      # local dev server
npm test         # unit tests
npm run build    # static site in dist/
```

## Play

The game is published at https://creativereason.github.io/lights-out/ and updates on every push to `main`.

## Deploy

`.github/workflows/deploy.yml` runs the tests, builds with Vite and publishes `dist/` to GitHub Pages. It also runs on demand from the Actions tab (workflow_dispatch). One-time setup: in the repository settings, open Pages and set Source to GitHub Actions. The build uses relative asset paths (`base: './'`), so it works under the `/lights-out/` sub-path.

## Controls

| Action | Keyboard | Alternate |
| --- | --- | --- |
| Steer | Left / Right arrows | A / D |
| Throttle | Up arrow | W |
| Brake | Down arrow | S |
| Active aero | Space | |
| Boost | Shift | |
| Pause | Esc | P |

## Repo map

| Path | What lives there |
| --- | --- |
| `src/` | Game code: plain JavaScript modules, no framework |
| `src/data/tracks/` | Circuit definitions. `valle.json` is the first circuit |
| `src/data/teams.json` | Fictional teams and livery colors |
| `assets/sprites/` | SVG sprites: cars, trackside objects, backdrops |
| `docs/PLAN.md` | Orchestration plan: phases, model tiers, assignments |
| `docs/TASKS.md` | The task board. Single source of truth for progress |
| `docs/ARCHITECTURE.md` | Module contracts every agent codes against |
| `docs/HANDOFF.md` | Session log for picking up where the last agent stopped |
| `docs/tasks/` | Detailed briefs for tasks that are ready to dispatch |

## Design references

The visual direction is "Broadcast refined": detailed vector cars with a two-element rear wing, tapered kerbs, and slim translucent TV-style HUD panels. Storyboards, the sprite study, the Valle circuit kit and the Valle track plan live on the design canvas in Claude.

## Future

A Rust and WebAssembly port (Macroquad) is the candidate for version 2. Track and team data stay in plain JSON so both versions can load the same circuits.
