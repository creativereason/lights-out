import { describe, it, expect } from 'vitest';
import { controlsRows, drawControlsScreen } from '../../src/ui/controls.js';
import { CONFIG } from '../../src/config.js';

const ORDER = ['steer', 'throttle', 'brake', 'aero', 'boost', 'pause', 'controls'];

describe('controlsRows', () => {
  it('lists seven rows in order for the keyboard', () => {
    const rows = controlsRows('keyboard');
    expect(rows.map((r) => r.action)).toEqual(ORDER);
  });

  it('gives the keyboard key text', () => {
    const keys = Object.fromEntries(controlsRows('keyboard').map((r) => [r.action, r.keys]));
    expect(keys).toEqual({
      steer: 'Left / Right or A / D',
      throttle: 'Up or W',
      brake: 'Down or S',
      aero: 'Space',
      boost: 'Shift',
      pause: 'Esc or P',
      controls: 'C',
    });
  });

  it('defaults to the keyboard map', () => {
    expect(controlsRows()).toEqual(controlsRows('keyboard'));
  });

  it('lists seven rows in order for the pad', () => {
    const rows = controlsRows('pad');
    expect(rows.map((r) => r.action)).toEqual(ORDER);
  });

  it('gives the pad labels from config', () => {
    const keys = Object.fromEntries(controlsRows('pad').map((r) => [r.action, r.keys]));
    expect(keys).toEqual({
      steer: 'Left stick',
      throttle: 'RT',
      brake: 'LT',
      aero: 'X',
      boost: 'RB',
      pause: 'Start',
      controls: 'Back',
    });
  });

  it('falls back to the action name when a pad label is missing', () => {
    const config = { pad: { labels: { aero: 'X' } } };
    const keys = Object.fromEntries(controlsRows('pad', config).map((r) => [r.action, r.keys]));
    expect(keys.aero).toBe('X');
    expect(keys.boost).toBe('boost');
    expect(keys.steer).toBe('steer');
  });

  it('uses CONFIG.input by default for the pad', () => {
    const rows = controlsRows('pad');
    expect(rows.find((r) => r.action === 'throttle').keys).toBe(CONFIG.input.pad.labels.throttle);
  });
});
