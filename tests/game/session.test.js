import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { buildSegments } from '../../src/engine/road.js';
import { buildPaceMap, createAiCar } from '../../src/game/ai.js';
import {
  aiQualifyingTime, buildGrid, qualifyingStart, createQualifying, createWeekend,
} from '../../src/game/session.js';
import teamsFile from '../../src/data/teams.json';
import { aiConfigFor } from '../../src/ui/settings.js';
import valle from '../../src/data/tracks/valle.json';

const LAP = 2000;
const DT = 1 / 60;
const cfg = { ...CONFIG.session, runUpM: 150, rollingSpeed: 45, maxSeconds: 150 };

// Drive the qualifying at constant speed v; returns the summed dt after the line.
function run(q, v, lapLength, maxSteps = 100000) {
  const s = qualifyingStart(lapLength, cfg);
  let z = s.z;
  q.start();
  for (let i = 0; i < maxSteps && q.state().phase !== 'done'; i++) {
    z = (z + v * DT) % lapLength;
    q.update(DT, { z, speed: v });
  }
}

describe('qualifyingStart', () => {
  it('places the car runUpM before the line', () => {
    expect(qualifyingStart(LAP, cfg)).toEqual({ z: LAP - 150, x: 0, speed: 45 });
  });
});

describe('createQualifying', () => {
  it('is ready until start, then walks out, timed, done', () => {
    const q = createQualifying(LAP, cfg);
    expect(q.state().phase).toBe('ready');
    expect(q.result()).toBeNull();
    q.start();
    expect(q.state().phase).toBe('out');
    let z = qualifyingStart(LAP, cfg).z;
    let sawTimed = false;
    while (q.state().phase !== 'done') {
      z = (z + 50 * DT) % LAP;
      q.update(DT, { z, speed: 50 });
      if (q.state().phase === 'timed') sawTimed = true;
    }
    expect(sawTimed).toBe(true);
    expect(q.result().playerTime).toBeCloseTo(LAP / 50, 1);
  });

  it('lap time matches the summed dt', () => {
    const q = createQualifying(LAP, cfg);
    q.start();
    let z = qualifyingStart(LAP, cfg).z;
    let after = 0;
    let crossed = false;
    while (q.state().phase !== 'done') {
      const prev = z;
      z = (z + 40 * DT) % LAP;
      q.update(DT, { z, speed: 40 });
      if (z < prev) crossed = true;
      if (crossed && q.state().phase !== 'done') after += DT;
    }
    const t = q.result().playerTime;
    expect(Math.abs(t - after)).toBeLessThan(3 * DT);
    expect(q.state().bestLap).toBe(t);
  });

  it('maxSeconds ends the session with a null time', () => {
    const q = createQualifying(LAP, { ...cfg, maxSeconds: 5 });
    q.start();
    for (let i = 0; i < 400 && q.state().phase !== 'done'; i++) q.update(DT, { z: LAP - 150, speed: 0 });
    expect(q.state().phase).toBe('done');
    expect(q.result()).toEqual({ playerTime: null });
    expect(q.state().timeLeft).toBe(0);
  });

  it('skip ends with a null time', () => {
    const q = createQualifying(LAP, cfg);
    q.start();
    q.skip();
    expect(q.state().phase).toBe('done');
    expect(q.result()).toEqual({ playerTime: null });
  });

  it('a reset back 80 m does not end the lap early or double count', () => {
    const v = 50;
    const a = createQualifying(LAP, cfg);
    run(a, v, LAP);
    const b = createQualifying(LAP, cfg);
    b.start();
    let z = qualifyingStart(LAP, cfg).z;
    let resetDone = false;
    let steps = 0;
    while (b.state().phase !== 'done' && steps++ < 100000) {
      z = (z + v * DT) % LAP;
      if (!resetDone && b.state().phase === 'timed' && b.state().lapTime > 10) {
        z = (z - 80 + LAP) % LAP;
        resetDone = true;
      }
      b.update(DT, { z, speed: v });
    }
    expect(resetDone).toBe(true);
    // The reset costs 80 m, so the lap takes about 80 / v longer.
    expect(b.result().playerTime).toBeGreaterThan(a.result().playerTime + 80 / v - 0.2);
    expect(b.result().playerTime).toBeLessThan(a.result().playerTime + 80 / v + 0.2);
  });
});

describe('buildGrid', () => {
  it('sorts by time, DNF last, ties keep order', () => {
    const rows = buildGrid([
      { id: 'a', name: 'A', time: 80, isPlayer: false, opponentIndex: 0 },
      { id: 'p', name: 'P', time: null, isPlayer: true, opponentIndex: null },
      { id: 'b', name: 'B', time: 75, isPlayer: false, opponentIndex: 1 },
      { id: 'c', name: 'C', time: 80, isPlayer: false, opponentIndex: 2 },
    ]);
    expect(rows.map((r) => r.id)).toEqual(['b', 'a', 'c', 'p']);
    expect(rows.map((r) => r.slot)).toEqual([0, 1, 2, 3]);
    expect(rows[3].opponentIndex).toBeNull();
  });
});

describe('aiQualifyingTime', () => {
  it('rises as skill falls', () => {
    const skills = CONFIG.ai.skills;
    const flat = { ...cfg, aiOffsetsS: skills.map(() => 0) };
    for (let i = 1; i < skills.length; i++) {
      expect(aiQualifyingTime(i, flat)).toBeGreaterThan(aiQualifyingTime(i - 1, flat));
    }
  });
  it('uses the formula', () => {
    expect(aiQualifyingTime(1, cfg)).toBeCloseTo(cfg.referenceLapS / CONFIG.ai.skills[1] ** (cfg.paceExponent ?? 1) + cfg.aiOffsetsS[1], 9);
  });
  it('tracks the T-319 flying laps within 0.2 s (offsets aside)', () => {
    const measured = [[1.025, 62.32], [1.009, 63.0], [0.993, 63.78], [1.04, 61.83]];
    for (const [skill, lap] of measured) {
      const t = aiQualifyingTime(0, { ...CONFIG.session, aiOffsetsS: [0] }, { skills: [skill] });
      expect(Math.abs(t - lap)).toBeLessThan(0.2);
    }
  });
});

describe('aiQualifyingTime difficulty', () => {
  const times = (d) => [0, 1, 2, 3, 4].map((i) => aiQualifyingTime(i, CONFIG.session, aiConfigFor({ difficulty: d })));
  it('normal matches the unscaled default', () => {
    expect(times('normal')).toEqual([0, 1, 2, 3, 4].map((i) => aiQualifyingTime(i)));
  });
  it('is slower on easy and faster on hard', () => {
    const [easy, normal, hard] = ['easy', 'normal', 'hard'].map(times);
    console.log('T-317 quali easy', easy.map((t) => t.toFixed(2)).join(' '), '| normal', normal.map((t) => t.toFixed(2)).join(' '), '| hard', hard.map((t) => t.toFixed(2)).join(' '));
    for (let i = 0; i < 5; i++) {
      expect(easy[i]).toBeGreaterThan(normal[i]);
      expect(hard[i]).toBeLessThan(normal[i]);
    }
  });
  it('the weekend grid uses the config it is given', () => {
    const w = createWeekend(teamsFile.teams);
    const fast = [...times('hard')].sort((a, b) => a - b)[0];
    w.finishQualifying(fast + 0.001, aiConfigFor({ difficulty: 'hard' }));
    expect(w.playerSlot()).toBe(1);
    w.finishQualifying(fast + 0.001);
    expect(w.playerSlot()).toBe(0);
  });
});

describe('createWeekend', () => {
  const ai = [0, 1, 2, 3, 4].map((i) => aiQualifyingTime(i));
  it('assigns opponent indexes in file order and finds the player', () => {
    const w = createWeekend(teamsFile.teams);
    expect(w.grid()).toBeNull();
    expect(w.playerSlot()).toBeNull();
    w.finishQualifying(null);
    const g = w.grid();
    expect(g).toHaveLength(6);
    expect(g.at(-1).isPlayer).toBe(true);
    expect(g.filter((r) => !r.isPlayer).map((r) => r.id)).toHaveLength(5);
    const aurora = g.find((r) => r.id === 'aurora');
    expect(aurora.opponentIndex).toBe(0);
    expect(g.find((r) => r.id === 'meridian').opponentIndex).toBe(4);
    w.reset();
    expect(w.grid()).toBeNull();
  });
  it('gives pole, middle and last slots for fast, middle and slow times', () => {
    const w = createWeekend(teamsFile.teams);
    w.finishQualifying(Math.min(...ai) - 1);
    expect(w.playerSlot()).toBe(0);
    w.finishQualifying([...ai].sort((a, b) => a - b)[2] + 0.001);
    expect(w.playerSlot()).toBe(3);
    w.finishQualifying(Math.max(...ai) + 5);
    expect(w.playerSlot()).toBe(5);
  });
});

describe('referenceLapS calibration', () => {
  it('matches a skill 1 solo AI lap from qualifyingStart', () => {
    const segments = buildSegments(valle);
    const lap = valle.length_m;
    const pace = buildPaceMap(valle, segments);
    const team = { id: 'x', name: 'X', color: '#fff', drivers: ['X'] };
    const car = createAiCar(team, 0);
    car.skill = 1;
    const s = qualifyingStart(lap, CONFIG.session);
    car.z = s.z;
    car.x = s.x;
    car.speed = s.speed;
    const q = createQualifying(lap, CONFIG.session);
    q.start();
    let n = 0;
    while (q.state().phase !== 'done' && n++ < 60 * 300) {
      car.update(DT, segments, { pace, cars: [] });
      car.z = ((car.z % lap) + lap) % lap;
      q.update(DT, { z: car.z, speed: car.speed });
    }
    const t = q.result().playerTime;
    console.log(`T-501 skill 1 flying lap on Valle: ${t.toFixed(2)} s`);
    expect(t).not.toBeNull();
    expect(Math.abs(CONFIG.session.referenceLapS - t)).toBeLessThan(1);
  });
});
