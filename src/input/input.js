// Keyboard input. Turns key events into a normalized control state.
// Contract: docs/ARCHITECTURE.md, input/input.js (T-102).

import { CONFIG } from '../config.js';
import { touchLayout, readTouch } from './touch.js';
import { readPad, pickPad, createPadRest } from './gamepad.js';

const LEFT_KEYS = ['ArrowLeft', 'KeyA'];
const RIGHT_KEYS = ['ArrowRight', 'KeyD'];
const THROTTLE_KEYS = ['ArrowUp', 'KeyW'];
const BRAKE_KEYS = ['ArrowDown', 'KeyS'];
const AERO_KEYS = ['Space'];
const BOOST_KEYS = ['ShiftLeft', 'ShiftRight'];
const PAUSE_KEYS = ['Escape', 'KeyP'];

const CONFIRM_KEYS = ['Enter'];
const BACK_KEYS = ['Backspace'];
const CONTROLS_KEYS = ['KeyC'];
const QUIT_KEYS = ['KeyQ'];
const SOUND_KEYS = ['KeyM']; // T-324

const MAPPED_KEYS = new Set([
  ...CONFIRM_KEYS,
  ...BACK_KEYS,
  ...CONTROLS_KEYS,
  ...QUIT_KEYS,
  ...SOUND_KEYS,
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
  confirm: CONFIRM_KEYS,
  back: BACK_KEYS,
  controls: CONTROLS_KEYS,
  quit: QUIT_KEYS,
  sound: SOUND_KEYS,
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: LEFT_KEYS,
  right: RIGHT_KEYS,
};

const PAD_PRESS_ACTIONS = ['aero', 'boost', 'pause', 'confirm', 'back', 'controls', 'up', 'down', 'left', 'right'];

export function createInput(target = window, config = CONFIG.input, getPads = () => navigator.getGamepads?.() ?? [], touch = null) {
  const cfg = { ...CONFIG.input, ...config };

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
    device: 'keyboard',
  };

  let padRest = createPadRest();
  let padRef = null;
  let prevButtons = null;
  // Touch mode: set by a touch, cleared by a key down or pad activity. Until a touch is used,
  // a connected pad counts as the device, as before.
  let touchMode = false;
  let touchSeen = false;
  let prevTouchButtons = null;
  let boostLatch = false; // T-325: a touch tap switches boost on until a tap, the brake or endBoost()

  function isHeld(keys) {
    return keys.some((code) => held.has(code));
  }

  function onKeyDown(event) {
    if (!MAPPED_KEYS.has(event.code)) return;
    event.preventDefault();

    if (event.repeat) return;

    held.add(event.code);
    pendingDown.add(event.code);
    touchMode = false;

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

  // live false (menus, pause): touch presses are read but do not switch aero or boost.
  function update(dt, live = true) {
    const rawPad = pickPad(getPads());
    if (rawPad !== padRef && !(rawPad && padRef && rawPad.index === padRef.index && rawPad.id === padRef.id)) {
      padRest = createPadRest();
      prevButtons = null;
    }
    padRef = rawPad;
    const pad = rawPad ? readPad(rawPad, padRest, cfg.pad) : null;

    // Last used device wins. Pad activity is a reading past the deadzone or a button edge.
    if (touchMode && pad) {
      const moved = pad.steer !== 0 || pad.throttle !== 0 || pad.brake !== 0;
      const pressedNow = prevButtons ? Object.keys(pad.buttons).some((k) => pad.buttons[k] && !prevButtons[k]) : false;
      if (moved || pressedNow) touchMode = false;
    }
    const touches = touch ? touch.pointers() : [];
    if (touch && (touches.length > 0 || (touch.used && !touchSeen))) touchMode = true;
    if (touch && touch.used) touchSeen = true;

    if (touchMode) {
      const layout = touchLayout(CONFIG.render, cfg.touch);
      const read = readTouch(touches, layout, cfg.touch);
      state.device = 'touch';
      state.steer = read.steer; // the thumb is analog: no ramp
      state.throttle = read.throttle;
      state.brake = read.brake;

      justPressed = new Set();
      for (const [action, keys] of Object.entries(PRESS_ACTIONS)) {
        if (keys.some((code) => pendingDown.has(code))) justPressed.add(action);
      }
      pendingDown = new Set();
      const prev = prevTouchButtons ?? {};
      for (const name of ['aero', 'boost', 'pause']) {
        if (read.buttons[name] && !prev[name]) {
          justPressed.add(name);
          if (name === 'aero' && live) state.aero = !state.aero;
          if (name === 'boost' && live) boostLatch = !boostLatch;
        }
      }
      if (read.brake > 0) boostLatch = false;
      state.boost = isHeld(BOOST_KEYS) || boostLatch;
      prevTouchButtons = read.buttons;
      prevButtons = pad ? pad.buttons : null;
      return;
    }
    prevTouchButtons = null;
    boostLatch = false;

    if (pad) {
      state.device = 'pad';
      state.steer = pad.steer;
      state.throttle = pad.throttle;
      state.brake = pad.brake;
      state.boost = isHeld(BOOST_KEYS) || pad.buttons.boost;
    } else {
      state.device = 'keyboard';
    }

    // Digital steering: ramp toward the target, faster when returning to centre.
    const target = pad ? state.steer : steerTarget();
    const seconds = target === 0 ? cfg.steerReturnSeconds : cfg.steerRampSeconds;
    const step = dt / seconds;
    if (state.steer < target) {
      state.steer = Math.min(target, state.steer + step);
    } else if (state.steer > target) {
      state.steer = Math.max(target, state.steer - step);
    }
    state.steer = Math.min(1, Math.max(-1, state.steer));

    if (!pad) {
      state.throttle = isHeld(THROTTLE_KEYS) ? 1 : 0;
      state.brake = isHeld(BRAKE_KEYS) ? 1 : 0;
      state.boost = isHeld(BOOST_KEYS);
    }

    // Presses belong to the update that follows the keydown only.
    justPressed = new Set();
    for (const [action, keys] of Object.entries(PRESS_ACTIONS)) {
      if (keys.some((code) => pendingDown.has(code))) {
        justPressed.add(action);
      }
    }
    pendingDown = new Set();

    if (pad) {
      // The first reading only records the held buttons, so a held button is not a press.
      if (prevButtons) {
        for (const name of PAD_PRESS_ACTIONS) {
          if (pad.buttons[name] && !prevButtons[name]) {
            justPressed.add(name);
            if (name === 'aero') state.aero = !state.aero;
          }
        }
      }
      prevButtons = pad.buttons;
    }
  }

  /** Switch a tapped boost off (battery empty, new session). Keys and pad buttons are held, so they are unaffected. */
  function endBoost() {
    boostLatch = false;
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

  return { update, state, pressed, endBoost, dispose };
}
