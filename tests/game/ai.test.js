import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { buildSegments } from '../../src/engine/road.js';
import { buildPaceMap, createAiCar, gridSlotToSkill } from '../../src/game/ai.js';
import { createPlayerCar } from '../../src/game/car.js';
import valle from '../../src/data/tracks/valle.json';

const team = { id: 'aurora', name: 'Aurora', color: '#1FA39A', drivers: ['Kovac', 'Ruiz'] };
const DT = CONFIG.loop.step;

function flatTrack(length = 3000, apexAt = null) {
  const sections = [{ id: 'a', type: 'straight', start_m: 0, length_m: length, curve: 0, elev_start_m: 0, elev_end_m: 0 }];
  if (apexAt) {
    sections.length = 0;
    sections.push({ id: 's1', type: 'straight', start_m: 0, length_m: apexAt, curve: 0, elev_start_m: 0, elev_end_m: 0 });
    sections.push({ id: 'c1', type: 'corner', start_m: apexAt, length_m: 100, curve: -3, apex_kmh: 90, elev_start_m: 0, elev_end_m: 0 });
    sections.push({ id: 's2', type: 'straight', start_m: apexAt + 100, length_m: length - apexAt - 100, curve: 0, elev_start_m: 0, elev_end_m: 0 });
  }
  return { length_m: length, sections };
}

function driveLap(skill, track, segments) {
  const pace = buildPaceMap(track, segments);
  const car = createAiCar(team, 0);
  car.skill = skill;
  let t = 0;
  let maxOff = 0;
  while (car.z < track.length_m && t < 300) {
    car.update(DT, segments, { pace, cars: [] });
    t += DT;
    maxOff = Math.max(maxOff, car.offTime);
  }
  return { t, maxOff, car };
}

describe('buildPaceMap', () => {
  const segments = buildSegments(valle);
  const pace = buildPaceMap(valle, segments);
  it('caps corners from apex_kmh and leaves others Infinity', () => {
    const t1 = valle.sections.find((s) => s.id === 'T1');
    const seg = segments.find((s) => s.sectionId === 'T1');
    expect(pace.corner[seg.index]).toBeCloseTo(t1.apex_kmh / 3.6, 6);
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

describe('createAiCar', () => {
  it('has the contract shape', () => {
    const car = createAiCar(team, 2);
    expect(car).toMatchObject({ id: 'aurora', name: 'Kovac', slot: 2, isAi: true, skill: CONFIG.ai.skills[2] });
    expect(typeof car.update).toBe('function');
  });
  it('gridSlotToSkill clamps', () => {
    expect(gridSlotToSkill(0)).toBe(CONFIG.ai.skills[0]);
    expect(gridSlotToSkill(99)).toBe(CONFIG.ai.skills.at(-1));
  });
  it('accelerates toward maxSpeed * skill on a flat straight', () => {
    const track = flatTrack(6000);
    const segments = buildSegments(track);
    const pace = buildPaceMap(track, segments);
    const car = createAiCar(team, 0);
    for (let i = 0; i < 60 * 12; i++) car.update(DT, segments, { pace, cars: [] });
    expect(car.speed).toBeGreaterThan(CONFIG.car.maxSpeed * car.skill - 5);
    expect(car.speed).toBeLessThanOrEqual(CONFIG.car.maxSpeed * car.skill + CONFIG.ai.throttleBand + 1);
  });
  it('brakes to the corner cap', () => {
    const track = flatTrack(3000, 2000);
    const segments = buildSegments(track);
    const pace = buildPaceMap(track, segments);
    const car = createAiCar(team, 0);
    let atCorner = null;
    for (let i = 0; i < 60 * 60 && atCorner == null; i++) {
      car.update(DT, segments, { pace, cars: [] });
      if (car.z >= 2000) atCorner = car.speed;
    }
    expect(atCorner).not.toBeNull();
    expect(atCorner).toBeLessThanOrEqual((90 / 3.6) * car.skill + CONFIG.ai.throttleBand + 2);
  });
  it('a faster skill finishes sooner', () => {
    const track = flatTrack(3000, 1500);
    const segments = buildSegments(track);
    expect(driveLap(0.97, track, segments).t).toBeLessThan(driveLap(0.89, track, segments).t);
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
    car.x = 1.2;
    car.speed = 30;
    car.update(DT, segments, { pace: buildPaceMap(track, segments), cars: [] });
    expect(car.leftZ).not.toBeNull();
    for (let i = 0; i < 60 * 5; i++) {
      car.x = 1.2;
      car.update(DT, segments, { cars: [] });
      if (car.hold > 0) break;
    }
    expect(car.hold).toBeGreaterThan(0);
    expect(car.leftZ).toBeNull();
  });
});

describe('Valle lap', () => {
  const segments = buildSegments(valle);
  for (const skill of [1, 0.97, 0.89]) {
    it(`skill ${skill} completes a lap without off-track trouble`, () => {
      const { t, maxOff, car } = driveLap(skill, valle, segments);
      console.log(`Valle lap skill ${skill}: ${t.toFixed(1)} s`);
      expect(car.z).toBeGreaterThanOrEqual(valle.length_m);
      expect(maxOff).toBeLessThan(CONFIG.car.offLimit);
      expect(car.leftZ).toBeNull();
    });
  }
  it('skill 0.89 is slower than 0.97', () => {
    expect(driveLap(0.89, valle, segments).t).toBeGreaterThan(driveLap(0.97, valle, segments).t);
  });
  it('skill 1 lap is plausible', () => {
    const { t } = driveLap(1, valle, segments);
    expect(t).toBeGreaterThan(60);
    expect(t).toBeLessThan(110);
  });
});
