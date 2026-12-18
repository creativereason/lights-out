# Handoff log

Newest entry first. Every agent adds an entry before ending a session: what changed, what is next, and anything the next agent must know.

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
