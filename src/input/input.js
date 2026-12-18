// Keyboard input. Turns key events into a normalized control state.
// Contract: docs/ARCHITECTURE.md, input/input.js (T-102).

const DEFAULTS = {
  steerRampSeconds: 0.15,
  steerReturnSeconds: 0.1,
};

const LEFT_KEYS = ['ArrowLeft', 'KeyA'];
const RIGHT_KEYS = ['ArrowRight', 'KeyD'];
const THROTTLE_KEYS = ['ArrowUp', 'KeyW'];
const BRAKE_KEYS = ['ArrowDown', 'KeyS'];
const AERO_KEYS = ['Space'];
const BOOST_KEYS = ['ShiftLeft', 'ShiftRight'];
const PAUSE_KEYS = ['Escape', 'KeyP'];

const MAPPED_KEYS = new Set([
  ...LEFT_KEYS,
  ...RIGHT_KEYS,
  ...THROTTLE_KEYS,
  ...BRAKE_KEYS,
  ...AERO_KEYS,
  ...BOOST_KEYS,
  ...PAUSE_KEYS,
]);

// Single-press actions and the key codes that trigger them.
const PRESS_ACTIONS = {
  aero: AERO_KEYS,
  pause: PAUSE_KEYS,
  boost: BOOST_KEYS,
};

export function createInput(target = window, config = {}) {
  const cfg = { ...DEFAULTS, ...config };

  const held = new Set();
  // Codes that went down since the last update (ignores key repeat).
  let pendingDown = new Set();
  // Actions that went down during the most recent update window.
  let justPressed = new Set();

  const state = {
    steer: 0,
    throttle: 0,
    brake: 0,
    aero: false,
    boost: false,
  };

  function isHeld(keys) {
    return keys.some((code) => held.has(code));
  }

  function onKeyDown(event) {
    if (!MAPPED_KEYS.has(event.code)) return;
    event.preventDefault();

    if (event.repeat) return;

    held.add(event.code);
    pendingDown.add(event.code);

    if (AERO_KEYS.includes(event.code)) {
      state.aero = !state.aero;
    }
    state.boost = isHeld(BOOST_KEYS);
  }

  function onKeyUp(event) {
    if (!MAPPED_KEYS.has(event.code)) return;
    event.preventDefault();

    held.delete(event.code);
    state.boost = isHeld(BOOST_KEYS);
  }

  function onBlur() {
    held.clear();
    pendingDown = new Set();
    state.boost = false;
    state.throttle = 0;
    state.brake = 0;
  }

  function steerTarget() {
    const left = isHeld(LEFT_KEYS);
    const right = isHeld(RIGHT_KEYS);
    if (left === right) return 0;
    return right ? 1 : -1;
  }

  function update(dt) {
    // Digital steering: ramp toward the target, faster when returning to centre.
    const target = steerTarget();
    const seconds = target === 0 ? cfg.steerReturnSeconds : cfg.steerRampSeconds;
    const step = dt / seconds;
    if (state.steer < target) {
      state.steer = Math.min(target, state.steer + step);
    } else if (state.steer > target) {
      state.steer = Math.max(target, state.steer - step);
    }
    state.steer = Math.min(1, Math.max(-1, state.steer));

    state.throttle = isHeld(THROTTLE_KEYS) ? 1 : 0;
    state.brake = isHeld(BRAKE_KEYS) ? 1 : 0;
    state.boost = isHeld(BOOST_KEYS);

    // Presses belong to the update that follows the keydown only.
    justPressed = new Set();
    for (const [action, keys] of Object.entries(PRESS_ACTIONS)) {
      if (keys.some((code) => pendingDown.has(code))) {
        justPressed.add(action);
      }
    }
    pendingDown = new Set();
  }

  function pressed(action) {
    return justPressed.has(action);
  }

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('blur', onBlur);

  function dispose() {
    target.removeEventListener('keydown', onKeyDown);
    target.removeEventListener('keyup', onKeyUp);
    target.removeEventListener('blur', onBlur);
  }

  return { update, state, pressed, dispose };
}
