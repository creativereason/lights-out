// Lights-out race start state machine (T-304).
// Contract: docs/ARCHITECTURE.md, game/start.js (T-304).

import { CONFIG } from '../config.js';

// Absorbs float error so a step that lands on a boundary counts as reaching it.
const EPS = 1e-9;

/**
 * Create a start sequence.
 * `rng` returns a number in [0, 1). It is called once per start, to draw the hold time.
 */
export function createStart(config = CONFIG.start, rng = Math.random) {
  let phase;
  let lightsOn;
  let holdLeft;
  let jumpStart;
  let reaction;
  let penalty;
  let timer;
  let goElapsed;

  function reset() {
    phase = 'idle';
    lightsOn = 0;
    holdLeft = 0;
    jumpStart = false;
    reaction = null;
    penalty = 0;
    timer = 0;
    goElapsed = 0;
  }

  // Advance the sequence by one fixed step of `dt` seconds.
  function update(dt, throttle) {
    if (phase === 'go') {
      goElapsed += dt;
      if (reaction === null && throttle >= config.jumpThrottle) reaction = goElapsed;
      return;
    }

    if (phase === 'idle') phase = 'lights';
    if (throttle >= config.jumpThrottle) {
      jumpStart = true;
      penalty = config.jumpPenaltyS;
    }

    let rest = dt;
    if (phase === 'lights') {
      timer += dt;
      lightsOn = Math.min(config.lights, Math.floor(timer / config.lightInterval + EPS));
      if (lightsOn < config.lights) return;
      // All lights are on. Draw the hold once and carry the time past the last light into it.
      phase = 'hold';
      holdLeft = config.holdMin + rng() * (config.holdMax - config.holdMin);
      rest = timer - config.lights * config.lightInterval;
    }

    if (phase === 'hold') {
      holdLeft -= rest;
      if (holdLeft > EPS) return;
      // Lights out. The overshoot past the hold is the first time already spent in 'go'.
      phase = 'go';
      goElapsed = -holdLeft;
      holdLeft = 0;
      lightsOn = config.lights;
    }
  }

  function state() {
    return { phase, lightsOn, holdLeft, jumpStart, reaction, penalty };
  }

  reset();
  return { update, state, reset };
}
