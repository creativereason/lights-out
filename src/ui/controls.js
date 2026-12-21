// Controls screen: the key map, or the pad map when a pad is connected. T-202.
// controlsRows is pure. drawControlsScreen draws over the current frame and is checked by eye.

import { CONFIG } from '../config.js';

const ACTIONS = ['steer', 'throttle', 'brake', 'aero', 'boost', 'pause', 'controls'];

const ACTION_NAMES = {
  steer: 'Steer',
  throttle: 'Throttle',
  brake: 'Brake',
  aero: 'Aero',
  boost: 'Boost',
  pause: 'Pause',
  controls: 'Controls',
};

const KEYBOARD_KEYS = {
  steer: 'Left / Right or A / D',
  throttle: 'Up or W',
  brake: 'Down or S',
  aero: 'Space',
  boost: 'Shift',
  pause: 'Esc or P',
  controls: 'C',
};

const TOUCH_KEYS = {
  steer: 'Drag on the left side',
  throttle: 'Hold lower right pedal',
  brake: 'Hold the pedal beside it',
  aero: 'Tap Aero',
  boost: 'Tap Boost, again to stop',
  pause: 'Pause button, top right',
  controls: 'Title menu',
};

// Pad keys come from config.pad.labels. A missing label falls back to the action name.
export function controlsRows(device = 'keyboard', config = CONFIG.input) {
  return ACTIONS.map((action) => {
    if (device === 'pad') {
      const label = config?.pad?.labels?.[action];
      return { action, keys: label ? String(label) : action };
    }
    if (device === 'touch') return { action, keys: TOUCH_KEYS[action] };
    return { action, keys: KEYBOARD_KEYS[action] };
  });
}

// Dims the frame behind the panel. Opacity is a draw constant, not tuning (T-505: named here, not in config).
const DIM_FILL = 'rgba(0, 0, 0, 0.6)';
// Title size, key column and header row count live in CONFIG.controls (T-505).
const CONTROLS = CONFIG.controls;

export function drawControlsScreen(ctx, viewport, theme, rows, { title = 'Controls', hint = 'C or Esc to close' } = {}) {
  const hud = theme.hud;
  const { width, height } = viewport;
  const pad = CONFIG.hud.pad;
  const fontSize = CONFIG.hud.fontSize;
  const rowHeight = CONFIG.screens.menuRowHeight;
  const panelWidth = CONFIG.screens.menuWidth;
  const panelHeight = rowHeight * (rows.length + CONTROLS.headerRows) + pad * 2;
  const left = (width - panelWidth) / 2;
  const top = (height - panelHeight) / 2;
  const keyColumn = left + panelWidth * CONTROLS.keyColumnRatio;

  // Dimmed frame.
  ctx.save();
  ctx.fillStyle = DIM_FILL;
  ctx.fillRect(0, 0, width, height);

  // Panel.
  ctx.fillStyle = hud.panel;
  ctx.fillRect(left, top, panelWidth, panelHeight);
  ctx.strokeStyle = hud.panelEdge;
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, top + 0.5, panelWidth - 1, panelHeight - 1);

  // Title.
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = hud.text;
  ctx.font = `bold ${Math.round(fontSize * CONTROLS.titleScale)}px ${hud.fontFamily}`;
  ctx.fillText(title, left + pad, top + pad);

  // Column headers.
  let y = top + pad + rowHeight;
  ctx.font = `${fontSize}px ${hud.fontFamily}`;
  ctx.fillStyle = hud.textDim;
  ctx.fillText('Action', left + pad, y);
  ctx.fillText('Keys', keyColumn, y);
  y += rowHeight;

  // Rows.
  for (const row of rows) {
    ctx.fillStyle = hud.text;
    ctx.fillText(ACTION_NAMES[row.action] ?? row.action, left + pad, y);
    ctx.fillStyle = hud.accent;
    ctx.fillText(row.keys, keyColumn, y);
    y += rowHeight;
  }

  // Hint, bottom of the panel.
  ctx.fillStyle = hud.textDim;
  ctx.fillText(hint, left + pad, top + panelHeight - pad - fontSize);
  ctx.restore();
}
