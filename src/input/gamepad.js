// Gamepad and wheel parsing. Pure: takes a Gamepad-like object, returns a PadState.
// Contract: docs/ARCHITECTURE.md, input/gamepad.js (T-201).

import { CONFIG } from '../config.js';

const BUTTON_NAMES = ['aero', 'boost', 'pause', 'confirm', 'back', 'controls', 'up', 'down', 'left', 'right'];

export function createPadRest() {
  return { captured: false, values: {} };
}

export function pickPad(pads) {
  if (!pads) return null;
  for (let i = 0; i < pads.length; i += 1) {
    const pad = pads[i];
    if (pad && pad.connected !== false) return pad;
  }
  return null;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

// Remove the deadzone and rescale so full throw still reaches 1.
function applyDeadzone(v, deadzone) {
  const mag = Math.abs(v);
  if (mag <= deadzone) return 0;
  return Math.sign(v) * Math.min(1, (mag - deadzone) / (1 - deadzone));
}

// 0 at the rest value, 1 at full throw. Full throw is the end of the axis away from rest.
function axisTravel(value, rest) {
  const full = rest > 0.5 ? -1 : 1;
  const span = full - rest;
  return clamp((value - rest) / span, 0, 1);
}

export function readPad(pad, rest, config = CONFIG.input.pad) {
  if (!pad) return null;
  const axes = pad.axes ?? [];
  const buttons = pad.buttons ?? [];
  const axis = (i) => (typeof axes[i] === 'number' ? axes[i] : 0);

  if (rest && !rest.captured) {
    rest.values[config.throttleAxis] = axis(config.throttleAxis);
    rest.values[config.brakeAxis] = axis(config.brakeAxis);
    rest.captured = true;
  }
  const restOf = (i) => (rest && typeof rest.values[i] === 'number' ? rest.values[i] : 0);

  const steer = applyDeadzone(clamp(axis(config.steerAxis), -1, 1), config.deadzone);
  let throttle;
  let brake;

  if (pad.mapping === 'standard') {
    throttle = buttons[config.triggerThrottle]?.value ?? 0;
    brake = buttons[config.triggerBrake]?.value ?? 0;
  } else if (config.throttleAxis === config.brakeAxis) {
    // One shared axis: one direction from rest is throttle, the other is brake.
    const r = restOf(config.throttleAxis);
    const d = axis(config.throttleAxis) - r;
    throttle = clamp(d, 0, 1);
    brake = clamp(-d, 0, 1);
  } else {
    throttle = axisTravel(axis(config.throttleAxis), restOf(config.throttleAxis));
    brake = axisTravel(axis(config.brakeAxis), restOf(config.brakeAxis));
  }
  throttle = applyDeadzone(clamp(throttle, 0, 1), config.deadzone);
  brake = applyDeadzone(clamp(brake, 0, 1), config.deadzone);

  const out = {};
  for (const name of BUTTON_NAMES) {
    const b = buttons[config.buttons[name]];
    out[name] = !!(b && (b.pressed || b.value > 0.5));
  }
  return { steer, throttle, brake, buttons: out };
}
