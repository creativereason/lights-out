import { describe, it, expect } from 'vitest';
import { gridCardRows, resultsCardRows } from '../../src/ui/cards.js';

const grid = [
  { slot: 0, id: 'a', name: 'Kovalenko', team: 'Red', isPlayer: false, time: 73.5, opponentIndex: 0 },
  { slot: 1, id: 'p', name: 'Player', team: 'Blue', isPlayer: true, time: 74.382, opponentIndex: null },
  { slot: 2, id: 'c', name: 'Corvin', team: 'Red', isPlayer: false, time: null, opponentIndex: 2 },
];

describe('gridCardRows', () => {
  it('keeps grid order and slot numbers', () => {
    const rows = gridCardRows(grid);
    expect(rows.map((r) => r.slot)).toEqual([0, 1, 2]);
  });

  it('builds a three letter code and the display name', () => {
    const rows = gridCardRows(grid);
    expect(rows[0].code).toBe('KOV');
    expect(rows[0].text).toBe('Kovalenko');
  });

  it('formats qualifying times as m:ss.mmm', () => {
    const rows = gridCardRows(grid);
    expect(rows[0].timeText).toBe('1:13.500');
    expect(rows[1].timeText).toBe('1:14.382');
  });

  it('shows the placeholder for a null qualifying time', () => {
    expect(gridCardRows(grid)[2].timeText).toBe('--:--.---');
  });

  it('flags the player row', () => {
    const rows = gridCardRows(grid);
    expect(rows.map((r) => r.isPlayer)).toEqual([false, true, false]);
  });

  it('passes a row colour through, or null when absent', () => {
    const rows = gridCardRows([{ ...grid[0], color: '#ABCDEF' }, grid[1]]);
    expect(rows[0].color).toBe('#ABCDEF');
    expect(rows[1].color).toBeNull();
  });
});

const results = [
  { position: 1, id: 'p', name: 'Player', team: 'Blue', isPlayer: true, laps: 3, totalTime: 220.0, bestLap: 72.1, penalty: 0, finished: true },
  { position: 2, id: 'a', name: 'Kovalenko', team: 'Red', isPlayer: false, laps: 3, totalTime: 223.214, bestLap: 73.0, penalty: 5, finished: true },
  { position: 3, id: 'c', name: 'Corvin', team: 'Red', isPlayer: false, laps: 3, totalTime: 225.5, bestLap: null, penalty: 0, finished: true },
  { position: 4, id: 'd', name: 'Dorn', team: 'Green', isPlayer: false, laps: 1, totalTime: null, bestLap: 74.0, penalty: 0, finished: false },
];

describe('resultsCardRows', () => {
  const rows = resultsCardRows(results);

  it('keeps the classified order', () => {
    expect(rows.map((r) => r.position)).toEqual([1, 2, 3, 4]);
  });

  it('shows total time for the winner', () => {
    expect(rows[0].timeText).toBe('3:40.000');
  });

  it('shows the gap to the winner as +s.mmm for others', () => {
    expect(rows[1].timeText).toBe('+3.214');
    expect(rows[2].timeText).toBe('+5.500');
  });

  it('shows DNF when not finished', () => {
    expect(rows[3].timeText).toBe('DNF');
  });

  it('shows penalty as +5s only when penalty is above zero', () => {
    expect(rows[1].penaltyText).toBe('+5s');
    expect(rows[0].penaltyText).toBe('');
  });

  it('formats best lap, with the placeholder for null', () => {
    expect(rows[0].bestText).toBe('1:12.100');
    expect(rows[2].bestText).toBe('--:--.---');
  });

  it('flags the player row', () => {
    expect(rows.map((r) => r.isPlayer)).toEqual([true, false, false, false]);
  });

  it('builds codes from names', () => {
    expect(rows.map((r) => r.code)).toEqual(['PLA', 'KOV', 'COR', 'DOR']);
  });
});
