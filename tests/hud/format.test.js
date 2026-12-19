import { describe, it, expect } from 'vitest';
import { formatTime, formatGap, shortName, towerRows } from '../../src/hud/format.js';

const car = (id, name, position, extra = {}) => ({ id, name, team: 'aurora', position, lap: 2, gapAhead: position > 1 ? 1.4816 : null, ...extra });

describe('format', () => {
  it('formatTime', () => {
    expect(formatTime(74.382)).toBe('1:14.382');
    expect(formatTime(null)).toBe('--:--.---');
    expect(formatTime(5.0004)).toBe('0:05.000');
  });
  it('formatGap', () => {
    expect(formatGap(1.4816)).toBe('+1.482');
    expect(formatGap(null)).toBe('');
    expect(formatGap(0)).toBe('+0.000');
  });
  it('shortName', () => {
    expect(shortName('Ostrander')).toBe('OST');
    expect(shortName('Al', 3)).toBe('AL');
  });
  it('towerRows orders, colors and blanks the leader gap', () => {
    const state = { laps: 3, cars: [car('b', 'Ruiz', 2), car('a', 'Kovac', 1), car('p', 'You', 3, { team: { id: 'solstice', color: '#E8B53A' } })] };
    const rows = towerRows(state, 'p');
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'p']);
    expect(rows[0]).toMatchObject({ code: 'KOV', gap: '', lapText: 'Lap 2/3', color: '#1FA39A', isPlayer: false });
    expect(rows[1]).toMatchObject({ gap: '+1.482', lapText: '' });
    expect(rows[2]).toMatchObject({ isPlayer: true, color: '#E8B53A', team: 'solstice' });
  });
});
