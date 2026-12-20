import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { buildSegments } from '../../src/engine/road.js';
import { buildPaceMap, createAiCar, gridSlotToSkill, brakeFromSpeed, skillPace } from '../../src/game/ai.js';
import { createPlayerCar } from '../../src/game/car.js';
import { createQualifying, qualifyingStart } from '../../src/game/session.js';
import { aiConfigFor } from '../../src/ui/settings.js';
import { createRace, gridPosition } from '../../src/game/race.js';
import { resolveCollisions } from '../../src/game/collisions.js';
import valle from '../../src/data/tracks/valle.json';

const team = { id: 'aurora', name: 'Aurora', color: '#1FA39A', drivers: ['Kovac', 'Ruiz'] };
const DT = CONFIG.loop.step;
// Good human reference: the AI driving logic at the car's own corner limit (gripSpeed * (1 + cornerMargin), T-319)
// with the full brake curve and boost whenever no corner is within 100 m (T-316). Drive it at HUMAN_SKILL.
// Not a game config; a yardstick for the AI.
const HUMAN = { brakeShare: 1, brakeShareGain: 0, cornerSkillGain: 1, boostCharge: 0, boostStraightM: 100 };
const HUMAN_SKILL = 1 + CONFIG.car.cornerMargin;
// Top speed with the wing open and the overtake boost, the most the car can reach.
const TOP = CONFIG.car.maxSpeed * CONFIG.aero.openMaxSpeedScale * CONFIG.battery.overtakeMaxSpeedScale;

function flatTrack(length = 3000, apexAt = null, aeroZone = false) {
  const sections = [{ id: 'a', type: 'straight', start_m: 0, length_m: length, curve: 0, elev_start_m: 0, elev_end_m: 0, aero_zone: aeroZone }];
  if (apexAt) {
    sections.length = 0;
    sections.push({ id: 's1', type: 'straight', start_m: 0, length_m: apexAt, curve: 0, elev_start_m: 0, elev_end_m: 0 });
    sections.push({ id: 'c1', type: 'corner', start_m: apexAt, length_m: 100, curve: -3, apex_kmh: 90, elev_start_m: 0, elev_end_m: 0 });
    sections.push({ id: 's2', type: 'straight', start_m: apexAt + 100, length_m: length - apexAt - 100, curve: 0, elev_start_m: 0, elev_end_m: 0 });
  }
  return { length_m: length, sections };
}

function driveLap(skill, track, segments, config = CONFIG.ai) {
  const pace = buildPaceMap(track, segments, config);
  const car = createAiCar(team, 0, config);
  car.skill = skill;
  let t = 0;
  let maxOff = 0;
  let maxX = 0;
  while (car.z < track.length_m && t < 300) {
    car.update(DT, segments, { pace, cars: [] });
    t += DT;
    maxOff = Math.max(maxOff, car.offTime);
    maxX = Math.max(maxX, Math.abs(car.x));
  }
  return { t, maxOff, maxX, car };
}

// Flying lap from the qualifying run-up, as T-501 calibrates referenceLapS.
function flyingLap(skill, track, segments, config = CONFIG.ai) {
  const lap = track.length_m;
  const pace = buildPaceMap(track, segments, config);
  const car = createAiCar(team, 0, config);
  car.skill = skill;
  Object.assign(car, qualifyingStart(lap));
  const q = createQualifying(lap);
  q.start();
  let maxX = 0;
  let maxOff = 0;
  for (let n = 0; q.state().phase !== 'done' && n < 60 * 300; n++) {
    car.update(DT, segments, { pace, cars: [] });
    car.z = ((car.z % lap) + lap) % lap;
    q.update(DT, { z: car.z, speed: car.speed });
    maxX = Math.max(maxX, Math.abs(car.x));
    maxOff = Math.max(maxOff, car.offTime);
  }
  return { t: q.result().playerTime, maxX, maxOff };
}

describe('buildPaceMap', () => {
  const segments = buildSegments(valle);
  const pace = buildPaceMap(valle, segments);
  it('caps corners from segment.gripSpeed (apex_kmh, blended at the ends) and leaves others Infinity', () => {
    const t1 = valle.sections.find((s) => s.id === 'T1');
    const t1segs = segments.filter((s) => s.sectionId === 'T1');
    const mid = t1segs[Math.floor(t1segs.length / 2)];
    expect(pace.corner[mid.index]).toBeCloseTo(t1.apex_kmh / 3.6, 6);
    for (const seg of t1segs) expect(pace.corner[seg.index]).toBe(seg.gripSpeed);
    expect(pace.corner[t1segs[0].index]).toBeGreaterThan(t1.apex_kmh / 3.6);
    expect(pace.corner[10]).toBe(Infinity);
    const t2 = segments.find((s) => s.sectionId === 'T2');
    expect(pace.corner[t2.index]).toBe(Infinity);
  });
  it('line is 0 mid-straight and negative in a left corner, positive in a right', () => {
    const mid = segments.find((s) => s.z > 200 && s.z < 300);
    expect(pace.line[mid.index]).toBe(0);
    const left = segments.filter((s) => s.sectionId === 'T1');
    expect(pace.line[left[Math.floor(left.length / 2)].index]).toBeLessThan(0);
    const right = segments.filter((s) => s.sectionId === 'T5');
    expect(pace.line[right[Math.floor(right.length / 2)].index]).toBeGreaterThan(0);
  });
});

describe('braking plan', () => {
  it('brakeFromSpeed is the cap at zero distance and rises with distance', () => {
    expect(brakeFromSpeed(30, 0, 1)).toBeCloseTo(30, 1);
    expect(brakeFromSpeed(30, 100, 1)).toBeGreaterThan(brakeFromSpeed(30, 50, 1));
    expect(brakeFromSpeed(30, 100, 0.6)).toBeLessThan(brakeFromSpeed(30, 100, 1));
  });
  it('share 1 matches the real car under full brake', () => {
    const car = createPlayerCar();
    car.speed = 90;
    const seg = { curve: 0 };
    while (car.speed > 30) car.update(DT, { brake: 1 }, seg);
    // The car needed car.z meters to go from 90 to 30, so the plan says 90 m/s is the limit there.
    expect(brakeFromSpeed(30, car.z, 1)).toBeCloseTo(90, 0);
  });
  it('skill scales corner speed and the braking share', () => {
    const hi = skillPace(1.02);
    const lo = skillPace(0.9);
    expect(hi.corner).toBeGreaterThan(lo.corner);
    expect(hi.share).toBeGreaterThan(lo.share);
    expect(hi.share).toBeLessThanOrEqual(1);
    expect(skillPace(1).corner).toBe(1);
    expect(skillPace(1).share).toBe(CONFIG.ai.brakeShare);
  });
});

describe('createAiCar', () => {
  it('has the contract shape', () => {
    const car = createAiCar(team, 2);
    expect(car).toMatchObject({ id: 'aurora', name: 'Kovac', slot: 2, isAi: true, skill: CONFIG.ai.skills[2] });
    expect(typeof car.update).toBe('function');
    expect(typeof car.aero.state).toBe('function');
    expect(typeof car.battery.state).toBe('function');
  });
  it('gridSlotToSkill clamps', () => {
    expect(gridSlotToSkill(0)).toBe(CONFIG.ai.skills[0]);
    expect(gridSlotToSkill(99)).toBe(CONFIG.ai.skills.at(-1));
  });
  it('reaches the car top speed whatever its skill', () => {
    const track = flatTrack(6000);
    const segments = buildSegments(track);
    const pace = buildPaceMap(track, segments);
    for (const skill of [0.85, 1]) {
      const car = createAiCar(team, 0);
      car.skill = skill;
      for (let i = 0; i < 60 * 14; i++) car.update(DT, segments, { pace, cars: [] });
      expect(car.speed).toBeGreaterThan(CONFIG.car.maxSpeed - 3);
      expect(car.speed).toBeLessThanOrEqual(TOP + 0.01);
    }
  });
  it('opens the wing in an aero zone and goes past maxSpeed', () => {
    const track = flatTrack(6000, null, true);
    const segments = buildSegments(track);
    const pace = buildPaceMap(track, segments);
    const car = createAiCar(team, 0, { ...CONFIG.ai, boostCharge: 2 });
    for (let i = 0; i < 60 * 20; i++) car.update(DT, segments, { pace, cars: [] });
    expect(car.aero.state().open).toBe(true);
    expect(car.battery.state().boosting).toBe(false);
    expect(car.speed).toBeGreaterThan(CONFIG.car.maxSpeed + 1);
  });
  it('brakes to the corner cap, closing the wing', () => {
    const track = flatTrack(3000, 2000);
    const segments = buildSegments(track);
    const pace = buildPaceMap(track, segments);
    const car = createAiCar(team, 0);
    let atCorner = null;
    // Past the corner's entry blend (T-319), where the cap is the full apex speed.
    for (let i = 0; i < 60 * 60 && atCorner == null; i++) {
      car.update(DT, segments, { pace, cars: [] });
      if (car.z >= 2000 + CONFIG.road.gripBlendM[0]) atCorner = car.speed;
    }
    expect(atCorner).not.toBeNull();
    const cap = (90 / 3.6) * skillPace(car.skill).corner;
    expect(atCorner).toBeLessThanOrEqual(cap + CONFIG.ai.throttleBand + CONFIG.ai.brakeBand);
    expect(atCorner).toBeGreaterThan(cap - 3);
    expect(car.aero.state().open).toBe(false);
  });
  it('a higher skill brakes later and finishes sooner', () => {
    const track = flatTrack(3000, 1500);
    const segments = buildSegments(track);
    const pace = buildPaceMap(track, segments);
    const brakePoint = (skill) => {
      const car = createAiCar(team, 0);
      car.skill = skill;
      for (let i = 0; i < 60 * 60; i++) {
        const before = car.battery.state().charge;
        car.update(DT, segments, { pace, cars: [] });
        if (car.battery.state().charge > before) return car.z; // harvesting means braking
      }
      return null;
    };
    expect(brakePoint(1)).toBeGreaterThan(brakePoint(0.9));
    expect(driveLap(0.97, track, segments).t).toBeLessThan(driveLap(0.89, track, segments).t);
  });
  it('harvests under braking and boosts with the overtake bonus when close behind', () => {
    const track = flatTrack(6000);
    const segments = buildSegments(track);
    const pace = buildPaceMap(track, segments);
    const car = createAiCar(team, 0);
    car.speed = 60;
    car.x = 0.6;
    const ahead = createPlayerCar();
    ahead.z = 30;
    ahead.speed = 60;
    let overtake = false;
    for (let i = 0; i < 60; i++) {
      ahead.update(DT, { throttle: 0.5 }, { curve: 0 });
      car.update(DT, segments, { pace, cars: [ahead] });
      if (car.battery.state().overtake) overtake = true;
    }
    expect(overtake).toBe(true);
  });
  it('defends with boost when a car is right behind, and not when defendBoost is off', () => {
    const track = flatTrack(6000);
    const segments = buildSegments(track);
    const pace = buildPaceMap(track, segments);
    const run = (cfg) => {
      const car = createAiCar(team, 0, { ...cfg, boostCharge: 2 }); // no straight spending
      car.z = 1000;
      car.speed = 60;
      const behind = createPlayerCar();
      behind.z = 1000 - 30;
      behind.speed = 60;
      let boosted = false;
      for (let i = 0; i < 60; i++) {
        behind.z = car.z - 30;
        car.update(DT, segments, { pace, cars: [behind, car] });
        if (car.battery.state().boosting) boosted = true;
      }
      return boosted;
    };
    expect(run({ ...CONFIG.ai, defendBoost: true })).toBe(true);
    expect(run({ ...CONFIG.ai, defendBoost: false })).toBe(false);
  });
  it('does not boost on a long straight when charge is low and nobody is ahead', () => {
    const track = flatTrack(6000);
    const segments = buildSegments(track);
    const pace = buildPaceMap(track, segments);
    const car = createAiCar(team, 0, { ...CONFIG.ai, boostCharge: 0.9 });
    let boosted = false;
    for (let i = 0; i < 60 * 5; i++) {
      car.update(DT, segments, { pace, cars: [] });
      if (car.battery.state().boosting) boosted = true;
    }
    expect(boosted).toBe(false);
  });
  it('shifts and passes a stopped car without leaving the road', () => {
    const track = flatTrack(4000);
    const segments = buildSegments(track);
    const pace = buildPaceMap(track, segments);
    const car = createAiCar(team, 0);
    const blocker = createPlayerCar();
    blocker.z = 1500;
    blocker.x = 0;
    let shifted = false;
    let maxX = 0;
    for (let i = 0; i < 60 * 60 && car.z < 1700; i++) {
      car.update(DT, segments, { pace, cars: [blocker] });
      if (Math.abs(car.targetX) > 0.3) shifted = true;
      maxX = Math.max(maxX, Math.abs(car.x));
    }
    expect(shifted).toBe(true);
    expect(car.z).toBeGreaterThan(1600);
    expect(maxX).toBeLessThanOrEqual(1);
  });
  it('uses the shared off-track rule when forced off the road', () => {
    const track = flatTrack(4000);
    const segments = buildSegments(track);
    const car = createAiCar(team, 0);
    car.z = 500;
    car.x = 1.6;
    car.speed = 30;
    car.update(DT, segments, { pace: buildPaceMap(track, segments), cars: [] });
    expect(car.leftZ).not.toBeNull();
    for (let i = 0; i < 60 * 5; i++) {
      car.x = 1.6;
      car.update(DT, segments, { cars: [] });
      if (car.hold > 0) break;
    }
    expect(car.hold).toBeGreaterThan(0);
    expect(car.leftZ).toBeNull();
  });
});

describe('Valle lap', () => {
  const segments = buildSegments(valle);
  const skills = new Set([1, ...['easy', 'normal', 'hard'].flatMap((d) => aiConfigFor({ difficulty: d }).skills)]);
  it('every difficulty skill laps clean (no off-track, stays on the asphalt)', () => {
    for (const skill of [...skills, CONFIG.settings.difficulty.maxSkill]) {
      const { t, maxOff, maxX, car } = driveLap(skill, valle, segments);
      expect(car.z, `skill ${skill}`).toBeGreaterThanOrEqual(valle.length_m);
      expect(t).toBeLessThan(110);
      expect(maxOff, `skill ${skill}`).toBe(0);
      expect(maxX, `skill ${skill}`).toBeLessThanOrEqual(1);
    }
  });
  it('lap time falls as skill rises', () => {
    const times = [0.89, 0.95, 1, 1.03].map((s) => driveLap(s, valle, segments).t);
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeLessThan(times[i - 1]);
  });
  it('Normal is a race for a good human: best AI about 1.3% off, slowest about 4%', () => {
    const human = flyingLap(HUMAN_SKILL, valle, segments, { ...CONFIG.ai, ...HUMAN });
    const normal = aiConfigFor({ difficulty: 'normal' }).skills;
    const best = flyingLap(Math.max(...normal), valle, segments).t;
    const worst = flyingLap(Math.min(...normal), valle, segments).t;
    console.log(`T-316 Valle flying laps: human ${human.t.toFixed(2)} s, Normal best ${best.toFixed(2)} s, slowest ${worst.toFixed(2)} s`);
    expect(human.maxOff).toBe(0);
    expect(best / human.t - 1).toBeGreaterThan(0.008);
    expect(best / human.t - 1).toBeLessThan(0.018);
    expect(worst / human.t - 1).toBeGreaterThan(0.03);
    expect(worst / human.t - 1).toBeLessThan(0.05);
  });
  it('Easy is clearly slower than Normal, and Hard faster', () => {
    const best = (d) => flyingLap(Math.max(...aiConfigFor({ difficulty: d }).skills), valle, segments).t;
    const easy = best('easy');
    const normal = best('normal');
    const hard = best('hard');
    expect(easy / normal - 1).toBeGreaterThan(0.04);
    // The AI never plans past the car's corner limit (T-319), so Hard's best tops out near a good human's pace.
    expect(normal / hard - 1).toBeGreaterThan(0.006);
  });
});

describe('Normal race in traffic', () => {
  const sim = (defendBoost) => {
    const segments = buildSegments(valle);
    const lap = valle.length_m;
    const aiCfg = { ...aiConfigFor({ difficulty: 'normal' }), defendBoost };
    const pace = buildPaceMap(valle, segments, aiCfg);
    const cars = aiCfg.skills.map((_, i) => createAiCar({ ...team, id: `ai${i}`, drivers: [`Ai${i}`] }, i, aiCfg));
    const you = createAiCar({ ...team, id: 'you', drivers: ['You'] }, 0, { ...aiCfg, ...HUMAN, skills: [HUMAN_SKILL] });
    cars.push(you);
    cars.forEach((c, slot) => Object.assign(c, gridPosition(slot, lap)));
    const race = createRace(cars.map((c) => ({ id: c.id, name: c.name, team, isPlayer: c === you })), lap, { ...CONFIG.race, laps: 3 });
    race.start();
    let aiOff = false;
    for (let n = 0; n < 60 * 300 && !race.state().cars.every((c) => c.finished); n++) {
      for (const c of cars) c.update(DT, segments, { pace, cars });
      resolveCollisions(cars, segments, DT);
      const pos = {};
      for (const c of cars) {
        c.z = ((c.z % lap) + lap) % lap;
        if (c !== you && c.leftZ != null) aiOff = true;
        pos[c.id] = { z: c.z, speed: c.speed };
      }
      race.update(DT, pos);
    }
    return { res: race.results(), aiOff };
  };
  it('defend boost keeps a sensible spread and the human-reference player can still win', () => {
    for (const on of [false, true]) {
      const { res, aiOff } = sim(on);
      const t = res.map((r) => r.totalTime);
      const you = res.find((r) => r.isPlayer);
      console.log(`T-317 defendBoost=${on}: ${res.map((r) => `${r.name} ${r.totalTime.toFixed(2)}`).join(', ')}; you P${res.indexOf(you) + 1}`);
      expect(aiOff).toBe(false);
      expect(res.every((r) => r.finished)).toBe(true);
      expect(Math.max(...t) - Math.min(...t)).toBeLessThan(10);
      expect(res.indexOf(you)).toBeLessThanOrEqual(2); // not made unbeatable: stays in the podium fight
    }
  });
  it('3 laps from the back: no AI off-track, positions change, field stays close', () => {
    const segments = buildSegments(valle);
    const lap = valle.length_m;
    const aiCfg = aiConfigFor({ difficulty: 'normal' });
    const pace = buildPaceMap(valle, segments, aiCfg);
    const cars = aiCfg.skills.map((_, i) => {
      const c = createAiCar({ ...team, id: `ai${i}`, drivers: [`Ai${i}`] }, i, aiCfg);
      return c;
    });
    const you = createAiCar({ ...team, id: 'you', drivers: ['You'] }, 0, { ...aiCfg, ...HUMAN, skills: [HUMAN_SKILL] });
    cars.push(you);
    cars.forEach((c, slot) => Object.assign(c, gridPosition(slot, lap)));
    const race = createRace(cars.map((c) => ({ id: c.id, name: c.name, team, isPlayer: c === you })), lap, { ...CONFIG.race, laps: 3 });
    race.start();
    let prev = null;
    let changes = 0;
    let aiOff = false;
    for (let n = 0; n < 60 * 300 && !race.state().cars.every((c) => c.finished); n++) {
      for (const c of cars) c.update(DT, segments, { pace, cars });
      resolveCollisions(cars, segments, DT);
      const pos = {};
      for (const c of cars) {
        c.z = ((c.z % lap) + lap) % lap;
        if (c !== you && c.leftZ != null) aiOff = true;
        pos[c.id] = { z: c.z, speed: c.speed };
      }
      race.update(DT, pos);
      const st = race.state();
      const order = st.cars.map((c) => c.id).join();
      if (prev && order !== prev && st.time > 8) changes++;
      prev = order;
    }
    const res = race.results();
    console.log(`T-316 Normal 3-lap race from P6: ${res.map((r) => `${r.name} ${r.totalTime.toFixed(2)}`).join(', ')}; ${changes} order changes`);
    expect(res.every((r) => r.finished)).toBe(true);
    expect(aiOff).toBe(false);
    expect(changes).toBeGreaterThan(3);
    const fastestAi = Math.min(...res.filter((r) => !r.isPlayer).map((r) => r.totalTime));
    const youTime = res.find((r) => r.isPlayer).totalTime;
    expect(Math.abs(fastestAi - youTime)).toBeLessThan(3);
  });
});
