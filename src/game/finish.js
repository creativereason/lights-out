// Finish sequence timing (T-504). Pure: no DOM, no timers.
// Contract: docs/ARCHITECTURE.md, "game/finish.js (T-504)".

import { CONFIG } from '../config.js';

export function createFinish(config = CONFIG.finish) {
  const order = [
    ['flag', config.flagS],
    ['cut', config.cutS],
    ['parc', config.parcS],
  ];
  let phase = 'idle';
  let t = 0;
  let phaseT = 0;
  let position = null;
  let index = 0;

  function lengthOf(i) {
    return order[i][1];
  }

  return {
    start(pos) {
      phase = 'flag';
      index = 0;
      t = 0;
      phaseT = 0;
      position = pos;
    },
    update(dt) {
      if (phase === 'idle' || phase === 'done') return;
      t += dt;
      phaseT += dt;
      while (phase !== 'done' && phaseT >= lengthOf(index)) {
        phaseT -= lengthOf(index);
        index += 1;
        if (index >= order.length) {
          phase = 'done';
          phaseT = 0;
        } else {
          phase = order[index][0];
        }
      }
    },
    skip() {
      if (phase === 'idle') return;
      phase = 'done';
      phaseT = 0;
    },
    state() {
      let progress = 0;
      if (phase === 'done') progress = 1;
      else if (phase !== 'idle') progress = Math.min(1, Math.max(0, phaseT / lengthOf(index)));
      return { phase, t, phaseT, progress, position };
    },
  };
}

// Post-finish rule (T-307): when the race is fully over.
/**
 * Results show once every car has finished, or `finishTimeoutS` after the player finished.
 * `cars` is `race.state().cars`. `sincePlayerFinish` is seconds since the player finished, or null.
 */
export function isRaceOver(cars, sincePlayerFinish, config = CONFIG.race) {
  const player = cars.find((c) => c.isPlayer);
  if (!player || !player.finished || sincePlayerFinish == null) return false;
  return cars.every((c) => c.finished) || sincePlayerFinish >= config.finishTimeoutS;
}
