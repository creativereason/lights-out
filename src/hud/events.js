function byId(state) {
  return new Map((state?.cars ?? []).map((c) => [c.id, c]));
}

export function deriveEvents(prev, next, playerId) {
  if (!prev || !next || !prev.cars || !next.cars) return [];
  const before = byId(prev);
  const events = [];
  const overall = next.cars.reduce((m, c) => (c.bestLap !== null && c.bestLap !== undefined ? Math.min(m, c.bestLap) : m), Infinity);
  const fmt = (s) => {
    const ms = Math.round(s * 1000);
    return `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
  };

  for (const c of next.cars) {
    const p = before.get(c.id);
    if (!p) continue;
    const improved = c.bestLap != null && (p.bestLap == null || c.bestLap < p.bestLap);
    if (improved) {
      if (c.bestLap === overall) {
        events.push({ kind: 'fastest-lap', title: 'Fastest lap', subtitle: `${c.name} ${fmt(c.bestLap)}`, id: `fastest-lap:${c.id}:${c.lap}` });
      } else if (c.id === playerId) {
        events.push({ kind: 'personal-best', title: 'Personal best', subtitle: fmt(c.bestLap), id: `personal-best:${c.id}:${c.lap}` });
      }
    }
    if (c.id === playerId && c.position < p.position) {
      const behind = next.cars.find((o) => o.position === c.position + 1);
      events.push({ kind: 'overtake', title: `Up to P${c.position}`, subtitle: behind ? `Passed ${behind.name}` : 'Overtake', id: `overtake:${c.id}:${c.lap}` });
    }
    // T-601: the player or the leader turning into the pit lane.
    if (c.inPit && !p.inPit && (c.id === playerId || c.position === 1)) {
      const stop = (c.pitStops ?? 0) + 1;
      events.push({ kind: 'pit', title: c.id === playerId ? 'Box, box' : 'Leader pits', subtitle: `${c.name} · stop ${stop}`, id: `pit:${c.id}:${stop}` });
    }
    if ((c.penalty ?? 0) > (p.penalty ?? 0)) {
      const added = c.penalty - (p.penalty ?? 0);
      events.push({ kind: 'penalty', title: 'Penalty', subtitle: `${c.name} +${added}s`, id: `penalty:${c.id}:${c.lap}` });
    }
  }

  const lead = next.cars.find((c) => c.position === 1);
  if (lead && next.laps > 0) {
    const pl = before.get(lead.id) ?? prev.cars.find((c) => c.position === 1);
    const prevLap = pl ? pl.lap : 0;
    if (prevLap < next.laps && lead.lap >= next.laps) {
      events.push({ kind: 'final-lap', title: 'Final lap', subtitle: `${lead.name} leads`, id: `final-lap:${lead.id}:${lead.lap}` });
    }
  }
  return events;
}
