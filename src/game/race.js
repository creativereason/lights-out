import { CONFIG } from '../config.js';

export function gridPosition(slot, lapLength, config = CONFIG.race) {
  return {
    z: lapLength - config.gridFirstM - slot * config.gridGapM,
    x: slot % 2 === 0 ? -config.gridLateral : config.gridLateral,
  };
}

function wrapDelta(d, lapLength) {
  const half = lapLength / 2;
  let r = d % lapLength;
  if (r > half) r -= lapLength;
  else if (r <= -half) r += lapLength;
  return r;
}

export function createRace(entries, lapLength, config = CONFIG.race) {
  const total = config.laps * lapLength;
  let phase = 'grid';
  let time = 0;

  const cars = entries.map((e, i) => {
    const z = gridPosition(i, lapLength, config).z;
    return {
      id: e.id, name: e.name, team: e.team, isPlayer: !!e.isPlayer,
      grid: i, z, speed: 0,
      distance: z - lapLength, maxDistance: z - lapLength,
      lapStart: 0, lastLap: null, bestLap: null,
      finished: false, finishTime: null, penalty: 0,
      pitStops: 0, inPit: false, // T-601
    };
  });
  const byId = new Map(cars.map((c) => [c.id, c]));

  function order() {
    return cars.slice().sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished) return a.finishTime - b.finishTime || a.grid - b.grid;
      return b.distance - a.distance || a.grid - b.grid;
    });
  }

  function recordCrossings(c, prevDist, dt) {
    if (c.distance <= c.maxDistance) return;
    const from = c.maxDistance;
    const span = c.distance - prevDist;
    for (let k = Math.floor(from / lapLength) + 1; k * lapLength <= c.distance; k++) {
      const target = k * lapLength;
      if (target <= from || k < 1 || k > config.laps) continue;
      const frac = span > 0 ? (target - prevDist) / span : 1;
      const t = time - dt + frac * dt;
      const lap = t - c.lapStart;
      c.lastLap = lap;
      c.bestLap = c.bestLap === null ? lap : Math.min(c.bestLap, lap);
      c.lapStart = t;
      if (k === config.laps && !c.finished) {
        c.finished = true;
        c.finishTime = t;
        if (c.isPlayer) phase = 'over';
      }
    }
    c.maxDistance = c.distance;
  }

  return {
    start() {
      if (phase === 'grid') phase = 'racing';
    },
    update(dt, positions) {
      if (phase !== 'grid') time += dt;
      for (const c of cars) {
        const p = positions[c.id];
        if (!p) continue;
        c.speed = p.speed;
        if (p.pitStops != null) c.pitStops = p.pitStops;
        if (p.inPit != null) c.inPit = Boolean(p.inPit);
        const prevDist = c.distance;
        if (!c.finished) c.distance += wrapDelta(p.z - c.z, lapLength);
        c.z = p.z;
        if (phase === 'grid' || c.finished) continue;
        recordCrossings(c, prevDist, dt);
        if (c.finished) c.distance = total;
      }
    },
    addPenalty(id, seconds) {
      const c = byId.get(id);
      if (c) c.penalty += seconds;
    },
    state() {
      const sorted = order();
      const leader = sorted[0];
      return {
        phase, time, laps: config.laps,
        cars: sorted.map((c, i) => {
          const ahead = i > 0 ? sorted[i - 1] : null;
          const spd = Math.max(c.speed, config.intervalMinSpeed);
          return {
            id: c.id, name: c.name, team: c.team, isPlayer: c.isPlayer,
            position: i + 1,
            distance: c.distance,
            lap: Math.min(Math.max(Math.floor(c.distance / lapLength) + 1, 1), config.laps),
            lapTime: phase === 'grid' ? 0 : time - c.lapStart,
            lastLap: c.lastLap, bestLap: c.bestLap,
            gapAhead: ahead ? (ahead.distance - c.distance) / spd : null,
            gapLeader: ahead ? (leader.distance - c.distance) / spd : null,
            finished: c.finished, finishTime: c.finishTime, penalty: c.penalty,
            pitStops: c.pitStops, inPit: c.inPit,
          };
        }),
      };
    },
    results() {
      const rows = cars.map((c) => ({
        c, total: c.finished ? c.finishTime + c.penalty : null,
      }));
      rows.sort((a, b) => {
        if (a.c.finished !== b.c.finished) return a.c.finished ? -1 : 1;
        if (a.c.finished) return a.total - b.total || a.c.grid - b.c.grid;
        return b.c.distance - a.c.distance || a.c.grid - b.c.grid;
      });
      return rows.map(({ c, total }, i) => ({
        position: i + 1, id: c.id, name: c.name, team: c.team, isPlayer: c.isPlayer,
        laps: Math.min(config.laps, Math.max(0, Math.floor(c.distance / lapLength))),
        totalTime: total, bestLap: c.bestLap, penalty: c.penalty, finished: c.finished, pitStops: c.pitStops,
      }));
    },
  };
}
