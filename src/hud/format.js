import { CONFIG } from '../config.js';
import { BROADCAST } from '../theme/broadcast.js';
import teamsData from '../data/teams.json';

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const ms = Math.round(Math.max(0, seconds) * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

export function formatGap(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '';
  return `+${Math.max(0, seconds).toFixed(3)}`;
}

export function shortName(name, chars = CONFIG.tower.nameChars) {
  return String(name ?? '').replace(/[^A-Za-z]/g, '').slice(0, chars).toUpperCase();
}

function teamInfo(team) {
  if (team && typeof team === 'object') return team;
  return teamsData.teams.find((t) => t.id === team) ?? null;
}

export function towerRows(raceState, playerId, config = CONFIG.tower) {
  const cars = (raceState?.cars ?? []).slice().sort((a, b) => a.position - b.position);
  return cars.map((c, i) => {
    const t = teamInfo(c.team);
    return {
      position: c.position,
      id: c.id,
      code: shortName(c.name, config.nameChars),
      team: t ? t.id : null,
      color: t ? t.color : BROADCAST.hud.fallbackTeam,
      isPlayer: c.id === playerId,
      gap: i === 0 ? '' : formatGap(c.gapAhead),
      lapText: i === 0 ? `Lap ${c.lap}/${raceState.laps}` : '',
      pit: Boolean(c.inPit), // T-601: PIT tag while in the lane
    };
  });
}
