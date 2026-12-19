import { describe, it, expect } from 'vitest';
import { CONFIG } from '../../src/config.js';
import { createStart } from '../../src/game/start.js';

const DT = 1 / 60;
const LOW = 0;   // no throttle
const HIGH = 1;  // full throttle

// rng stub: returns a fixed value in [0, 1).
function fixedRng(value) {
  return () => value;
}

// Run `seconds` of steps with a throttle value, return the start object.
function run(start, seconds, throttle = LOW) {
  return steps(start, Math.round(seconds / DT), throttle);
}

// Run an exact number of fixed steps.
function steps(start, count, throttle = LOW) {
  for (let i = 0; i < count; i++) start.update(DT, throttle);
  return start;
}

describe('createStart', () => {
  it('starts idle with nothing lit', () => {
    const start = createStart(CONFIG.start, fixedRng(0));
    expect(start.state()).toEqual({
      phase: 'idle', lightsOn: 0, holdLeft: 0, jumpStart: false, reaction: null, penalty: 0,
    });
  });

  it('first update leaves idle', () => {
    const start = createStart(CONFIG.start, fixedRng(0.5));
    start.update(DT, LOW);
    expect(start.state().phase).toBe('lights');
  });

  it('lights come on at 1, 2, 3, 4 and 5 seconds', () => {
    const start = createStart(CONFIG.start, fixedRng(0.5));
    // Step k is k/60 seconds after the first update. Light n comes on at n seconds.
    for (let k = 1; k <= 300; k++) {
      start.update(DT, LOW);
      expect(start.state().lightsOn).toBe(Math.min(5, Math.floor(k / 60 + 1e-6)));
    }
    expect(start.state().phase).toBe('hold');
  });

  it('draws the hold from rng in [holdMin, holdMax]', () => {
    // 300 steps is exactly 5 s: all lights on, hold just drawn with no time spent in it.
    const low = steps(createStart(CONFIG.start, fixedRng(0)), 300);
    expect(low.state().phase).toBe('hold');
    expect(low.state().holdLeft).toBeCloseTo(CONFIG.start.holdMin, 2);

    const high = steps(createStart(CONFIG.start, fixedRng(0.999999)), 300);
    expect(high.state().phase).toBe('hold');
    expect(high.state().holdLeft).toBeCloseTo(CONFIG.start.holdMax, 2);
  });

  it('goes after the hold, with holdMin when rng returns 0', () => {
    const start = createStart(CONFIG.start, fixedRng(0));
    // Lights full at 5 s, hold is holdMin (0.2 s), so go lands at about 5.2 s.
    steps(start, 300 + 11);
    expect(start.state().phase).toBe('hold');
    steps(start, 1);
    expect(start.state().phase).toBe('go');
    expect(start.state().lightsOn).toBe(CONFIG.start.lights);
  });

  it('goes after holdMax when rng returns just under 1', () => {
    const start = createStart(CONFIG.start, fixedRng(0.999999));
    run(start, 5 + CONFIG.start.holdMax - 0.1);
    expect(start.state().phase).toBe('hold');
    run(start, 0.2);
    expect(start.state().phase).toBe('go');
  });

  it('measures reaction from go to the first throttle step', () => {
    const start = createStart(CONFIG.start, fixedRng(0));
    // Hold of 0.2 s from 5 s: go at 312 steps (5.2 s).
    steps(start, 312);
    expect(start.state().phase).toBe('go');
    expect(start.state().reaction).toBeNull();
    steps(start, 15);
    expect(start.state().reaction).toBeNull();
    start.update(DT, HIGH);
    // 16 steps after lights out, the throttle step is the 16th.
    const r = start.state().reaction;
    expect(r).not.toBeNull();
    expect(r).toBeCloseTo(16 * DT, 6);
    // Reaction is set once and not overwritten by later throttle.
    run(start, 0.5, HIGH);
    expect(start.state().reaction).toBe(r);
  });

  it('sets jumpStart and penalty for throttle during lights', () => {
    const start = createStart(CONFIG.start, fixedRng(0));
    run(start, 2, HIGH);
    const s = start.state();
    expect(s.jumpStart).toBe(true);
    expect(s.penalty).toBe(CONFIG.start.jumpPenaltyS);
    expect(s.phase).toBe('lights');
  });

  it('sets jumpStart and penalty for throttle during hold, and still reaches go', () => {
    const start = createStart(CONFIG.start, fixedRng(0.5));
    run(start, 5.2);
    expect(start.state().phase).toBe('hold');
    start.update(DT, HIGH);
    expect(start.state().jumpStart).toBe(true);
    expect(start.state().penalty).toBe(CONFIG.start.jumpPenaltyS);
    run(start, 5);
    expect(start.state().phase).toBe('go');
    expect(start.state().jumpStart).toBe(true);
  });

  it('jump start is set for good even after throttle is released', () => {
    const start = createStart(CONFIG.start, fixedRng(0));
    start.update(DT, HIGH);
    run(start, 1, LOW);
    expect(start.state().jumpStart).toBe(true);
    expect(start.state().penalty).toBe(CONFIG.start.jumpPenaltyS);
  });

  it('no throttle gives reaction null and penalty 0', () => {
    const start = createStart(CONFIG.start, fixedRng(0.3));
    run(start, 20, LOW);
    const s = start.state();
    expect(s.phase).toBe('go');
    expect(s.reaction).toBeNull();
    expect(s.penalty).toBe(0);
    expect(s.jumpStart).toBe(false);
  });

  it('reset returns to idle and clears everything', () => {
    const start = createStart(CONFIG.start, fixedRng(0));
    run(start, 2, HIGH);
    run(start, 5, HIGH);
    start.reset();
    expect(start.state()).toEqual({
      phase: 'idle', lightsOn: 0, holdLeft: 0, jumpStart: false, reaction: null, penalty: 0,
    });
    run(start, 1, LOW);
    expect(start.state().phase).toBe('lights');
    expect(start.state().jumpStart).toBe(false);
  });

  it('uses CONFIG.start by default', () => {
    const start = createStart(undefined, fixedRng(0));
    run(start, 5.1);
    expect(start.state().lightsOn).toBe(CONFIG.start.lights);
  });

  it('jump threshold is strict: throttle equal to jumpThrottle before go is not a jump', () => {
    const cfg = { ...CONFIG.start, jumpThrottle: 0.1 };
    const equal = createStart(cfg, fixedRng(0));
    run(equal, 2, 0.1);
    expect(equal.state().jumpStart).toBe(false);
    expect(equal.state().penalty).toBe(0);

    const above = createStart(cfg, fixedRng(0));
    run(above, 2, 0.11);
    expect(above.state().jumpStart).toBe(true);
  });

  it('any throttle above zero before go is a jump start with the default config', () => {
    const start = createStart(CONFIG.start, fixedRng(0));
    run(start, 2, 0.01);
    expect(start.state().jumpStart).toBe(true);
    expect(start.state().penalty).toBe(CONFIG.start.jumpPenaltyS);
  });

  it('throttle below reactThrottle before go is still a jump start, and reaction stays null', () => {
    const start = createStart(CONFIG.start, fixedRng(0));
    run(start, 2, 0.3);
    expect(start.state().jumpStart).toBe(true);
    run(start, 4, LOW);
    expect(start.state().phase).toBe('go');
    expect(start.state().reaction).toBeNull();
  });

  it('throttle below reactThrottle in go does not set reaction or penalty', () => {
    const start = createStart(CONFIG.start, fixedRng(0));
    steps(start, 312);
    expect(start.state().phase).toBe('go');
    run(start, 1, 0.4);
    const s = start.state();
    expect(s.reaction).toBeNull();
    expect(s.jumpStart).toBe(false);
    expect(s.penalty).toBe(0);
  });

  it('reaction is the first go step at or above reactThrottle', () => {
    const start = createStart(CONFIG.start, fixedRng(0));
    steps(start, 312);
    start.update(DT, 0.49);
    start.update(DT, 0.49);
    start.update(DT, 0.49);
    expect(start.state().reaction).toBeNull();
    start.update(DT, CONFIG.start.reactThrottle);
    // Fourth step after lights out, and the threshold is inclusive.
    expect(start.state().reaction).toBeCloseTo(4 * DT, 6);
  });
});
