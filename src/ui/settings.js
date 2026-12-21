// Settings: load, save, validation, the settings menu and its drawing (T-701).
// Logic is pure (storage is injected). drawSettings takes a ctx and is checked by eye.

import { CONFIG } from '../config.js';
import { createMenu } from './screens.js';
import { drawMenuPanel, menuRowRects, rowIndexAt } from './title.js';

export function defaultSettings(config = CONFIG.settings) {
  return { laps: config.laps.default, difficulty: config.difficulty.default, sound: config.sound.default, brakeHints: config.brakeHints.default };
}

export function loadSettings(storage, config = CONFIG.settings) {
  const settings = defaultSettings(config);
  try {
    const raw = storage?.getItem(config.storageKey);
    if (raw == null) return settings;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return settings;
    if (Number.isInteger(data.laps) && data.laps >= config.laps.min && data.laps <= config.laps.max) settings.laps = data.laps;
    if (typeof data.difficulty === 'string' && Object.hasOwn(config.difficulty.scale, data.difficulty)) settings.difficulty = data.difficulty;
    if (typeof data.sound === 'boolean') settings.sound = data.sound;
    if (typeof data.brakeHints === 'boolean') settings.brakeHints = data.brakeHints;
  } catch {
    return defaultSettings(config);
  }
  return settings;
}

export function saveSettings(storage, settings, config = CONFIG.settings) {
  try {
    storage.setItem(config.storageKey, JSON.stringify(settings));
  } catch {
    // Storage may be full, blocked or missing. Settings then last for this session only.
  }
}

// Returns a copy of aiConfig with every skill scaled by the difficulty and capped at maxSkill.
export function aiConfigFor(settings, aiConfig = CONFIG.ai, config = CONFIG.settings) {
  const d = config.difficulty;
  const scale = d.scale[settings?.difficulty] ?? d.scale[d.default] ?? 1;
  return { ...aiConfig, skills: aiConfig.skills.map((s) => Math.min(d.maxSkill, s * scale)) };
}

// The player's own tuning at a difficulty (T-323): { car, tyres, brakeCue, ghostSuffix }. car and brakeCue are full
// config blocks, tyres is the overrides for createTyres. The base values where the difficulty has no overrides.
// ghostSuffix keeps best laps driven with an altered car apart from the rest.
export function playerConfigFor(settings, base = CONFIG, config = CONFIG.settings) {
  const id = settings?.difficulty;
  const own = config.difficulty.player && Object.hasOwn(config.difficulty.player, id) ? config.difficulty.player[id] : null;
  return {
    car: { ...base.car, ...own?.car },
    tyres: { ...own?.tyres },
    brakeCue: { ...base.brakeCue, ...own?.brakeCue },
    ghostSuffix: own ? `.${id}` : '',
  };
}

export function settingsMenu(settings, config = CONFIG.settings) {
  const laps = [];
  for (let n = config.laps.min; n <= config.laps.max; n++) laps.push(n);
  const menu = createMenu([
    { id: 'laps', label: 'Laps', kind: 'choice', options: laps },
    { id: 'difficulty', label: 'Difficulty', kind: 'choice', options: Object.keys(config.difficulty.scale) },
    { id: 'sound', label: 'Sound', kind: 'choice', options: ['on', 'off'] },
    { id: 'brakeHints', label: 'Brake hints', kind: 'choice', options: ['on', 'off'] }, // T-322
    { id: 'back', label: 'Back', kind: 'action' },
  ]);
  menu.setValue('laps', settings.laps);
  menu.setValue('difficulty', settings.difficulty);
  menu.setValue('sound', settings.sound ? 'on' : 'off');
  menu.setValue('brakeHints', settings.brakeHints === false ? 'off' : 'on');
  return menu;
}

export function settingsFromMenu(menu) {
  return { laps: menu.value('laps'), difficulty: menu.value('difficulty'), sound: menu.value('sound') === 'on', brakeHints: menu.value('brakeHints') === 'on' };
}

const SETTINGS_PANEL = { title: 'Settings', hint: 'hint' }; // truthy: the panel has a title row and a hint row

export function settingsRowRects(viewport, menu) {
  return menuRowRects(viewport, menu, SETTINGS_PANEL).rows;
}

// What a tap on the settings panel does: { index, delta, back }. index is -1 when no row was hit.
// delta is -1 on the left share of a choice row, +1 on the right share, 0 in the middle.
// back is true on an action row (the Back row).
export function settingsTap(viewport, menu, tap, config = CONFIG.screens) {
  const rects = settingsRowRects(viewport, menu);
  const index = rowIndexAt(rects, tap.x, tap.y);
  if (index < 0) return { index: -1, delta: 0, back: false };
  const item = menu.items[index];
  if (item.kind !== 'choice') return { index, delta: 0, back: true };
  const r = rects[index];
  const side = r.w * config.settingsSideRatio;
  const delta = tap.x < r.x + side ? -1 : tap.x > r.x + r.w - side ? 1 : 0;
  return { index, delta, back: false };
}

export function drawSettings(ctx, viewport, theme, menu, device = 'keyboard') {
  const cfg = CONFIG.screens;
  const hint = device === 'touch' ? cfg.settingsHintTouch : device === 'pad' ? cfg.settingsHintPad : cfg.settingsHintKeyboard;
  drawMenuPanel(ctx, viewport, theme, menu, { title: SETTINGS_PANEL.title, hint });
}
