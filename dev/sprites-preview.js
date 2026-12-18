import { SPRITES } from '../src/engine/manifest.js';
import { loadSprites, getSprite, drawSprite } from '../src/engine/sprites.js';
import teams from '../src/data/teams.json';

const SIZES = [48, 96, 192];
const GRAY = '#8a8f98';
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const dpr = window.devicePixelRatio || 1;
const W = 1400;

// Layout: one row per sprite; car rows repeat per team color.
const rows = [];
for (const name of Object.keys(SPRITES)) {
  if (name.startsWith('backdrop/')) {
    rows.push({ name, color: GRAY, heights: [64, 140], label: name });
  } else if (name.startsWith('car/')) {
    for (const t of teams.teams) rows.push({ name, color: t.color, heights: SIZES, label: `${name} (${t.id})` });
  } else {
    rows.push({ name, color: GRAY, heights: SIZES, label: name });
  }
}
rows.push(...teams.teams.map((t) => ({ name: 'car/rear-turn-right', flip: true, color: t.color, heights: SIZES, label: `car/rear-turn-right flipped (${t.id})` })));

const PAD = 24;
const rowH = (r) => Math.max(...r.heights) + PAD + 14;
const H = rows.reduce((s, r) => s + rowH(r), 10);
canvas.width = W * dpr;
canvas.height = H * dpr;
canvas.style.width = W + 'px';
canvas.style.height = H + 'px';

function frame() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.font = '11px sans-serif';
  let y = 10;
  let missing = 0;
  for (const r of rows) {
    ctx.fillStyle = '#ddd';
    ctx.fillText(r.label, 8, y + 10);
    const base = y + 14 + Math.max(...r.heights);
    let x = 20;
    for (const h of r.heights) {
      const s = getSprite(r.name, { color: r.color, height: h });
      if (!s) missing++;
      else {
        const w = h * (s.width / s.height);
        drawSprite(ctx, r.name, { x: x + w / 2, y: base, height: h, color: r.color, flip: !!r.flip });
        x += w + 24;
      }
      if (!s) x += h + 24;
    }
    y += rowH(r);
  }
  if (missing) requestAnimationFrame(frame);
}

loadSprites(SPRITES).then(() => requestAnimationFrame(frame));
