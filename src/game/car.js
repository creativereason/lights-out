// Player car physics (T-107).
// Contract: docs/ARCHITECTURE.md, game/car.js.

import { CONFIG } from '../config.js';

/**
 * Sprite frame for a steer value.
 * Straight uses rear-closed. Beyond ±threshold uses rear-turn-right, mirrored for left.
 */
export function spriteForSteer(steer, config = CONFIG.car) {
  const threshold = config.steerSpriteThreshold;
  if (steer > threshold) return { name: 'car/rear-turn-right', flip: false };
  if (steer < -threshold) return { name: 'car/rear-turn-right', flip: true };
  return { name: 'car/rear-closed', flip: false };
}

export function createPlayerCar(config = CONFIG.car) {
  const cfg = { ...CONFIG.car, ...config };

  const car = {
    z: 0,
    x: 0,
    speed: 0,
    steer: 0,

    update(dt, inputState, segment) {
      const throttle = inputState.throttle ?? 0;
      const brake = inputState.brake ?? 0;
      car.steer = inputState.steer ?? 0;

      if (throttle > 0) car.speed += cfg.accel * throttle * dt;
      if (brake > 0) car.speed -= cfg.brake * brake * dt;
      if (throttle === 0 && brake === 0) car.speed -= cfg.coastDecel * dt;

      const offRoad = Math.abs(car.x) > 1;
      if (offRoad) {
        if (car.speed > cfg.offRoadMaxSpeed) {
          car.speed -= cfg.offRoadDecel * dt;
          car.speed = Math.max(car.speed, cfg.offRoadMaxSpeed);
        } else {
          car.speed = Math.min(car.speed, cfg.offRoadMaxSpeed);
        }
      } else {
        car.speed = Math.min(car.speed, cfg.maxSpeed);
      }
      car.speed = Math.max(0, car.speed);

      const speedRatio = cfg.maxSpeed > 0 ? car.speed / cfg.maxSpeed : 0;
      car.x += car.steer * cfg.steerRate * speedRatio * dt;

      const curve = segment?.curve ?? 0;
      car.x -= curve * cfg.centrifugal * speedRatio * speedRatio * dt;

      car.z += car.speed * dt;
    },
  };

  return car;
}
