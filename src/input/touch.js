// Touch input. Pure layout and reading, plus a thin DOM wrapper.
// Contract: docs/ARCHITECTURE.md, input/touch.js (T-204).

import { CONFIG } from '../config.js';

const ZONE_NAMES = ['steer', 'throttle', 'brake', 'aero', 'boost', 'pause'];
// Smaller buttons first so they win any overlap with the big steer area.
const HIT_ORDER = ['pause', 'aero', 'boost', 'throttle', 'brake', 'steer'];

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function inside(rect, x, y) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

// Zones are authored in canvas px of CONFIG.render; scale them to the viewport.
export function touchLayout(viewport = CONFIG.render, config = CONFIG.input.touch) {
  const sx = (viewport?.width ?? CONFIG.render.width) / CONFIG.render.width;
  const sy = (viewport?.height ?? CONFIG.render.height) / CONFIG.render.height;
  const out = {};
  for (const name of ZONE_NAMES) {
    const z = config.zones[name];
    out[name] = { x: z.x * sx, y: z.y * sy, w: z.w * sx, h: z.h * sy };
  }
  return out;
}

function zoneAt(layout, x, y) {
  for (const name of HIT_ORDER) {
    if (inside(layout[name], x, y)) return name;
  }
  return null;
}

export function readTouch(pointers, layout, config = CONFIG.input.touch) {
  const out = { steer: 0, throttle: 0, brake: 0, buttons: { aero: false, boost: false, pause: false } };
  let steerDone = false;
  for (const p of pointers ?? []) {
    const zone = zoneAt(layout, p.startX, p.startY);
    if (zone === 'steer') {
      if (steerDone) continue; // two touches in steer: the first wins
      steerDone = true;
      const raw = clamp((p.x - p.startX) / config.steerRadius, -1, 1);
      const mag = Math.abs(raw);
      out.steer = mag <= config.steerDeadzone
        ? 0
        : Math.sign(raw) * Math.min(1, (mag - config.steerDeadzone) / (1 - config.steerDeadzone));
    } else if (zone === 'throttle') {
      out.throttle = 1;
    } else if (zone === 'brake') {
      out.brake = 1;
    } else if (zone) {
      out.buttons[zone] = true;
    }
  }
  return out;
}

export function createTouch(canvas, config = CONFIG.input.touch) {
  const active = new Map(); // id -> { id, x, y, startX, startY, startT }
  let tapList = [];
  let used = false;

  function toCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || CONFIG.render.width;
    const h = rect.height || CONFIG.render.height;
    return {
      x: ((event.clientX - (rect.left || 0)) * CONFIG.render.width) / w,
      y: ((event.clientY - (rect.top || 0)) * CONFIG.render.height) / h,
    };
  }

  function onDown(event) {
    if (event.pointerType !== 'touch') return;
    event.preventDefault();
    used = true;
    const { x, y } = toCanvas(event);
    active.set(event.pointerId, { id: event.pointerId, x, y, startX: x, startY: y, startT: event.timeStamp });
    try {
      canvas.setPointerCapture?.(event.pointerId);
    } catch {
      // Capture can fail for a pointer that already ended. The touch still works without it.
    }
  }

  function onMove(event) {
    if (event.pointerType !== 'touch') return;
    const p = active.get(event.pointerId);
    if (!p) return;
    event.preventDefault();
    const { x, y } = toCanvas(event);
    p.x = x;
    p.y = y;
  }

  function end(event, isTap) {
    if (event.pointerType !== 'touch') return;
    const p = active.get(event.pointerId);
    if (!p) return;
    event.preventDefault();
    active.delete(event.pointerId);
    if (!isTap) return;
    const { x, y } = toCanvas(event);
    const dist = Math.hypot(x - p.startX, y - p.startY);
    if ((event.timeStamp - p.startT) / 1000 <= config.tapMaxS && dist <= config.tapMaxPx) {
      tapList.push({ x: p.startX, y: p.startY });
    }
  }

  const onUp = (event) => end(event, true);
  const onCancel = (event) => end(event, false);

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);

  return {
    pointers: () => Array.from(active.values()),
    get used() {
      return used;
    },
    taps() {
      const out = tapList;
      tapList = [];
      return out;
    },
    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      active.clear();
      tapList = [];
    },
  };
}
