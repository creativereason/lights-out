import { describe, it, expect } from 'vitest';
import { createScreens, createMenu } from '../../src/ui/screens.js';

const walk = (s, events) => events.forEach((e) => s.send(e));

describe('createScreens', () => {
  it('starts on the title with no overlay', () => {
    expect(createScreens().state()).toEqual({ screen: 'title', overlay: null });
  });

  it('follows the weekend flow', () => {
    const s = createScreens();
    const seen = [];
    for (const e of ['start', 'qualiDone', 'go', 'raceOver', 'finishDone']) {
      expect(s.send(e)).toBe(true);
      seen.push(s.state().screen);
    }
    expect(seen).toEqual(['quali', 'grid', 'race', 'finish', 'results']);
  });

  it('restarts to quali and returns to the title from results', () => {
    const s = createScreens('results');
    expect(s.send('restart')).toBe(true);
    expect(s.state().screen).toBe('quali');
    const t = createScreens('results');
    expect(t.send('toTitle')).toBe(true);
    expect(t.state().screen).toBe('title');
  });

  it('ignores events that do not apply and changes nothing', () => {
    const s = createScreens();
    for (const e of ['qualiDone', 'go', 'raceOver', 'finishDone', 'restart', 'toTitle', 'back', 'pause', 'nope']) {
      expect(s.send(e)).toBe(false);
    }
    expect(s.state()).toEqual({ screen: 'title', overlay: null });
  });

  it('opens controls and settings from the title and closes with back', () => {
    const s = createScreens();
    expect(s.send('openSettings')).toBe(true);
    expect(s.state().overlay).toBe('settings');
    expect(s.send('openControls')).toBe(false);
    expect(s.send('back')).toBe(true);
    expect(s.send('openControls')).toBe(true);
    expect(s.state().overlay).toBe('controls');
    expect(s.send('back')).toBe(true);
    expect(s.state().overlay).toBeNull();
  });

  it('allows controls but not settings in quali and race', () => {
    for (const screen of ['quali', 'race']) {
      const s = createScreens(screen);
      expect(s.send('openSettings')).toBe(false);
      expect(s.send('openControls')).toBe(true);
    }
  });

  it('refuses controls on grid, finish and results', () => {
    for (const screen of ['grid', 'finish', 'results']) {
      expect(createScreens(screen).send('openControls')).toBe(false);
    }
  });

  it('pause toggles in quali and race only', () => {
    const s = createScreens('race');
    expect(s.send('pause')).toBe(true);
    expect(s.state().overlay).toBe('pause');
    expect(s.send('pause')).toBe(true);
    expect(s.state().overlay).toBeNull();
    for (const screen of ['title', 'grid', 'finish', 'results']) expect(createScreens(screen).send('pause')).toBe(false);
  });

  it('opens controls and settings from pause', () => {
    const s = createScreens('quali');
    s.send('pause');
    expect(s.send('openControls')).toBe(true);
    expect(s.state().overlay).toBe('controls');
    const t = createScreens('race');
    t.send('pause');
    expect(t.send('openSettings')).toBe(true);
  });

  it('pause does not close a controls overlay', () => {
    const s = createScreens('race');
    s.send('openControls');
    expect(s.send('pause')).toBe(false);
    expect(s.state().overlay).toBe('controls');
  });

  it('freezes screen changes while an overlay is open', () => {
    const s = createScreens('race');
    s.send('pause');
    expect(s.send('raceOver')).toBe(false);
    expect(s.state().screen).toBe('race');
  });

  it('back does nothing on grid and skips the finish', () => {
    const g = createScreens('grid');
    expect(g.send('back')).toBe(false);
    expect(g.state().screen).toBe('grid');
    const f = createScreens('finish');
    expect(f.send('back')).toBe(true);
    expect(f.state().screen).toBe('results');
    const r = createScreens('finish');
    expect(r.send('restart')).toBe(true);
    expect(r.state().screen).toBe('results');
  });

  it('reports isPlaying and isRacing', () => {
    const s = createScreens();
    expect(s.isPlaying()).toBe(false);
    walk(s, ['start']);
    expect([s.isPlaying(), s.isRacing()]).toEqual([true, false]);
    walk(s, ['qualiDone']);
    expect(s.isPlaying()).toBe(false);
    walk(s, ['go']);
    expect([s.isPlaying(), s.isRacing()]).toEqual([true, true]);
    s.send('pause');
    expect([s.isPlaying(), s.isRacing()]).toEqual([false, false]);
    s.send('pause');
    walk(s, ['raceOver']);
    expect([s.isPlaying(), s.isRacing()]).toEqual([false, false]);
  });

  it('falls back to the title for an unknown initial screen', () => {
    expect(createScreens('bogus').state().screen).toBe('title');
  });
});

describe('createMenu', () => {
  const items = [
    { id: 'a', label: 'A', kind: 'action' },
    { id: 'c', label: 'C', kind: 'choice', options: [1, 2, 3] },
    { id: 'z', label: 'Z', kind: 'action' },
  ];

  it('wraps when moving', () => {
    const m = createMenu(items);
    m.move(-1);
    expect(m.index).toBe(2);
    m.move(1);
    expect(m.index).toBe(0);
  });

  it('activates actions and returns null on choices', () => {
    const m = createMenu(items);
    expect(m.activate()).toBe('a');
    m.move(1);
    expect(m.activate()).toBeNull();
  });

  it('cycles choices with wrap and reports the change', () => {
    const m = createMenu(items);
    expect(m.change(1)).toBeNull(); // on an action row
    m.move(1);
    expect(m.value('c')).toBe(1);
    expect(m.change(1)).toEqual({ id: 'c', value: 2 });
    m.change(1);
    expect(m.change(1)).toEqual({ id: 'c', value: 1 });
    expect(m.change(-1)).toEqual({ id: 'c', value: 3 });
  });

  it('setValue accepts only listed options', () => {
    const m = createMenu(items);
    m.setValue('c', 3);
    expect(m.value('c')).toBe(3);
    m.setValue('c', 9);
    expect(m.value('c')).toBe(3);
  });
});
