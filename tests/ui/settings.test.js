import { describe, it, expect } from 'vitest';
import { loadSettings, saveSettings, aiConfigFor, settingsMenu, settingsFromMenu, defaultSettings } from '../../src/ui/settings.js';
import { CONFIG } from '../../src/config.js';

const memory = (initial = {}) => {
  const data = { ...initial };
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; }, data };
};
const KEY = CONFIG.settings.storageKey;

describe('loadSettings', () => {
  it('gives defaults for empty storage or none', () => {
    expect(loadSettings(memory())).toEqual(defaultSettings());
    expect(loadSettings(null)).toEqual(defaultSettings());
  });

  it('falls back on corrupt JSON', () => {
    expect(loadSettings(memory({ [KEY]: '{nope' }))).toEqual(defaultSettings());
    expect(loadSettings(memory({ [KEY]: 'null' }))).toEqual(defaultSettings());
  });

  it('rejects out-of-range or wrong-typed fields one by one', () => {
    const d = defaultSettings();
    const s = loadSettings(memory({ [KEY]: JSON.stringify({ laps: 99, difficulty: 'hard', sound: 'yes' }) }));
    expect(s).toEqual({ ...d, difficulty: 'hard' });
    expect(loadSettings(memory({ [KEY]: JSON.stringify({ laps: 2.5, difficulty: 'toString' }) }))).toEqual(d);
    expect(loadSettings(memory({ [KEY]: JSON.stringify({ laps: 0 }) })).laps).toBe(d.laps);
  });

  it('survives a throwing storage', () => {
    const bad = { getItem() { throw new Error('blocked'); } };
    expect(loadSettings(bad)).toEqual(defaultSettings());
  });
});

describe('brake hints setting (T-322)', () => {
  it('defaults on, keeps a stored boolean, and ignores other types', () => {
    expect(defaultSettings().brakeHints).toBe(true);
    expect(loadSettings(memory({ [KEY]: JSON.stringify({ brakeHints: false }) })).brakeHints).toBe(false);
    expect(loadSettings(memory({ [KEY]: JSON.stringify({ brakeHints: 'no' }) })).brakeHints).toBe(true);
    // Settings saved before T-322 have no brakeHints: on.
    expect(loadSettings(memory({ [KEY]: JSON.stringify({ laps: 2, sound: true }) })).brakeHints).toBe(true);
  });

  it('is a menu row that toggles on and off', () => {
    const m = settingsMenu(defaultSettings());
    expect(m.value('brakeHints')).toBe('on');
    expect(settingsFromMenu(m).brakeHints).toBe(true);
    m.setValue('brakeHints', 'off');
    expect(settingsFromMenu(m).brakeHints).toBe(false);
  });
});

describe('saveSettings', () => {
  it('round-trips', () => {
    const st = memory();
    saveSettings(st, { laps: 2, difficulty: 'hard', sound: false, brakeHints: false });
    expect(loadSettings(st)).toEqual({ laps: 2, difficulty: 'hard', sound: false, brakeHints: false });
  });

  it('swallows storage errors', () => {
    const bad = { setItem() { throw new Error('full'); } };
    expect(() => saveSettings(bad, defaultSettings())).not.toThrow();
  });
});

describe('aiConfigFor', () => {
  it('leaves normal skills unchanged', () => {
    expect(aiConfigFor({ difficulty: 'normal' }).skills).toEqual(CONFIG.ai.skills);
  });

  it('scales and caps', () => {
    const hard = aiConfigFor({ difficulty: 'hard' }).skills;
    hard.forEach((s, i) => expect(s).toBeCloseTo(Math.min(CONFIG.settings.difficulty.maxSkill, CONFIG.ai.skills[i] * CONFIG.settings.difficulty.scale.hard)));
    const big = aiConfigFor({ difficulty: 'hard' }, { skills: [2, 0.5] }).skills;
    expect(big[0]).toBe(CONFIG.settings.difficulty.maxSkill);
    expect(aiConfigFor({ difficulty: 'easy' }).skills[0]).toBeLessThan(CONFIG.ai.skills[0]);
  });

  it('keeps other ai fields and does not mutate its input', () => {
    const input = { skills: [0.9, 0.8], lookAheadM: 7 };
    const before = JSON.stringify(input);
    const out = aiConfigFor({ difficulty: 'hard' }, input);
    expect(out.lookAheadM).toBe(7);
    expect(JSON.stringify(input)).toBe(before);
    const cfgBefore = JSON.stringify(CONFIG.ai);
    aiConfigFor({ difficulty: 'hard' });
    expect(JSON.stringify(CONFIG.ai)).toBe(cfgBefore);
  });
});

describe('settings menu', () => {
  it('mirrors the settings both ways', () => {
    const s = { laps: 4, difficulty: 'easy', sound: false, brakeHints: false };
    const m = settingsMenu(s);
    expect(settingsFromMenu(m)).toEqual(s);
    m.change(1);
    expect(settingsFromMenu(m).laps).toBe(5);
    m.change(1);
    expect(settingsFromMenu(m).laps).toBe(1);
    expect(m.items.map((i) => i.id)).toEqual(['laps', 'difficulty', 'sound', 'brakeHints', 'back']);
  });
});
