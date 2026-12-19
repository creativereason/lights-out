// Post-finish rules (T-307): when the race is fully over.

import { CONFIG } from '../config.js';

/**
 * Results show once every car has finished, or `finishTimeoutS` after the player finished.
 * `cars` is `race.state().cars`. `sincePlayerFinish` is seconds since the player finished, or null.
 */
export function isRaceOver(cars, sincePlayerFinish, config = CONFIG.race) {
  const player = cars.find((c) => c.isPlayer);
  if (!player || !player.finished || sincePlayerFinish == null) return false;
  return cars.every((c) => c.finished) || sincePlayerFinish >= config.finishTimeoutS;
}
