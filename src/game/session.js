import { CONFIG } from '../config.js';

function wrapDelta(d, lapLength) {
  const half = lapLength / 2;
  let r = d % lapLength;
  if (r > half) r -= lapLength;
  else if (r <= -half) r += lapLength;
  return r;
}

/** Deterministic AI qualifying time for opponent `opponentIndex`, in seconds. */
export function aiQualifyingTime(opponentIndex, config = CONFIG.session, aiConfig = CONFIG.ai) {
  const skills = aiConfig.skills ?? CONFIG.ai.skills;
  const i = Math.min(skills.length - 1, Math.max(0, Math.floor(opponentIndex)));
  const offsets = config.aiOffsetsS ?? [];
  // Lap time scales as skill^paceExponent: the shared corner limit (T-319) flattens the gain from skill.
  return config.referenceLapS / skills[i] ** (config.paceExponent ?? 1) + (offsets[i] ?? 0);
}

/** Sort timed entries into grid rows. Null times (DNF) sort last, ties keep input order. */
export function buildGrid(times) {
  return times
    .map((t, i) => ({ t, i }))
    .sort((a, b) => {
      const an = a.t.time === null || a.t.time === undefined;
      const bn = b.t.time === null || b.t.time === undefined;
      if (an !== bn) return an ? 1 : -1;
      if (an) return a.i - b.i;
      return a.t.time - b.t.time || a.i - b.i;
    })
    .map(({ t }, slot) => ({
      slot,
      id: t.id,
      name: t.name,
      team: t.team,
      isPlayer: !!t.isPlayer,
      time: t.time ?? null,
      opponentIndex: t.isPlayer ? null : (t.opponentIndex ?? null),
    }));
}

/** Rolling start state for the player car, runUpM before the line. */
export function qualifyingStart(lapLength, config = CONFIG.session) {
  return { z: lapLength - config.runUpM, x: 0, speed: config.rollingSpeed };
}

export function createQualifying(lapLength, config = CONFIG.session) {
  let phase = 'ready';
  let elapsed = 0;
  let lapTime = null;
  let bestLap = null;
  let playerTime = null;
  let prevZ = null;
  let dist = 0; // wrapped distance travelled since start()
  let clock = 0; // time since crossing the line

  function finish(time) {
    phase = 'done';
    playerTime = time;
    bestLap = time;
    lapTime = time;
  }

  return {
    start() {
      phase = 'out';
      elapsed = 0;
      lapTime = null;
      bestLap = null;
      playerTime = null;
      dist = 0;
      clock = 0;
      prevZ = qualifyingStart(lapLength, config).z;
    },
    update(dt, { z }) {
      if (phase === 'ready' || phase === 'done') return;
      elapsed += dt;
      dist += wrapDelta(z - prevZ, lapLength);
      prevZ = z;
      const line = config.runUpM;
      if (dist >= line) {
        if (phase === 'out') phase = 'timed';
        clock += dt;
        lapTime = clock;
        if (dist >= line + lapLength) {
          finish(clock);
          return;
        }
      } else if (phase === 'timed') {
        // A reset moved the car back before the line: restart the clock.
        phase = 'out';
        clock = 0;
        lapTime = null;
      }
      if (elapsed >= config.maxSeconds) finish(null);
    },
    skip() {
      if (phase === 'ready' || phase !== 'done') finish(null);
    },
    state() {
      return {
        phase,
        elapsed,
        lapTime,
        bestLap,
        timeLeft: Math.max(0, config.maxSeconds - elapsed),
      };
    },
    result() {
      return phase === 'done' ? { playerTime } : null;
    },
  };
}

export function createWeekend(teams, config = CONFIG.session, aiConfigDefault = CONFIG.ai) {
  let grid = null;
  const entries = [];
  let opp = 0;
  for (const team of teams) {
    if (team.drivers?.includes('You')) {
      entries.push({ id: team.id, name: 'You', team, isPlayer: true, opponentIndex: null });
    } else {
      entries.push({ id: team.id, name: team.drivers?.[0] ?? team.name, team, isPlayer: false, opponentIndex: opp++ });
    }
  }

  return {
    // aiConfig: the difficulty-scaled AI config (aiConfigFor); defaults to the raw one.
    finishQualifying(playerTime, aiConfig = aiConfigDefault) {
      grid = buildGrid(entries.map((e) => ({
        ...e,
        time: e.isPlayer ? (playerTime ?? null) : aiQualifyingTime(e.opponentIndex, config, aiConfig),
      })));
      return grid;
    },
    grid() {
      return grid;
    },
    playerSlot() {
      return grid ? grid.findIndex((r) => r.isPlayer) : null;
    },
    reset() {
      grid = null;
    },
  };
}
