// Screen state machine and menu model (T-701). Pure: no DOM, canvas or timers.
// Contract: docs/ARCHITECTURE.md, "ui/screens.js, ui/title.js, ui/settings.js (T-701)".

const SCREENS = ['title', 'quali', 'grid', 'race', 'finish', 'results'];

// Screen changes: event -> { from screen -> to screen }.
const MOVES = {
  start: { title: 'quali' },
  qualiDone: { quali: 'grid' },
  go: { grid: 'race' },
  raceOver: { race: 'finish' },
  finishDone: { finish: 'results' },
  restart: { results: 'quali', finish: 'results' },
  toTitle: { results: 'title' },
};

export function createScreens(initial = 'title') {
  let screen = SCREENS.includes(initial) ? initial : 'title';
  let overlay = null;

  function send(event) {
    if (event === 'pause') {
      if (screen !== 'quali' && screen !== 'race') return false;
      if (overlay === null) overlay = 'pause';
      else if (overlay === 'pause') overlay = null;
      else return false;
      return true;
    }
    if (event === 'quit') {
      // Quit to title from the pause overlay (T-318). Only a paused quali or race can quit.
      if (overlay !== 'pause' || (screen !== 'quali' && screen !== 'race')) return false;
      screen = 'title';
      overlay = null;
      return true;
    }
    if (event === 'back') {
      if (overlay !== null) {
        overlay = null;
        return true;
      }
      if (screen === 'finish') {
        screen = 'results';
        return true;
      }
      return false;
    }
    if (event === 'openControls') {
      const ok = (screen === 'title' || screen === 'quali' || screen === 'race') && (overlay === null || overlay === 'pause');
      if (ok) overlay = 'controls';
      return ok;
    }
    if (event === 'openSettings') {
      const ok = (screen === 'title' && overlay === null) || overlay === 'pause';
      if (ok) overlay = 'settings';
      return ok;
    }
    const table = MOVES[event];
    if (!table || overlay !== null || !(screen in table)) return false;
    screen = table[screen];
    return true;
  }

  return {
    state: () => ({ screen, overlay }),
    send,
    isPlaying: () => (screen === 'quali' || screen === 'race') && overlay === null,
    isRacing: () => screen === 'race' && overlay === null,
  };
}

// items: [{ id, label, kind: 'action' | 'choice', options? }]. Choices start on options[0].
export function createMenu(items) {
  const values = new Map();
  for (const it of items) if (it.kind === 'choice') values.set(it.id, it.options?.[0]);
  const menu = {
    index: 0,
    items,
    move(delta) {
      const n = items.length;
      if (n) menu.index = (((menu.index + delta) % n) + n) % n;
      return menu.index;
    },
    activate() {
      const it = items[menu.index];
      return it && it.kind === 'action' ? it.id : null;
    },
    change(delta) {
      const it = items[menu.index];
      if (!it || it.kind !== 'choice' || !it.options?.length) return null;
      const n = it.options.length;
      const at = Math.max(0, it.options.indexOf(values.get(it.id)));
      const value = it.options[(((at + delta) % n) + n) % n];
      values.set(it.id, value);
      return { id: it.id, value };
    },
    value: (id) => values.get(id),
    setValue(id, v) {
      const it = items.find((i) => i.id === id);
      if (it?.kind === 'choice' && it.options.includes(v)) values.set(id, v);
    },
  };
  return menu;
}
