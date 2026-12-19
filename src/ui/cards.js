// Starting grid and results cards (T-503).
// Row builders are pure and tested. Drawing takes a ctx and is checked by eye.
// Layout numbers are local to this file: no v1 config block exists for cards.

// Layout tuning for the cards, as fractions of the viewport unless noted.
const LAYOUT = {
  dimAlpha: 0.55,
  panelWidthRatio: 0.72,
  panelMaxWidth: 760,
  titleSize: 26,
  rowHeight: 44,       // px, one grid cell or one results row
  rowGap: 8,           // px between rows
  barWidth: 6,         // px, team colour bar
  pad: 16,             // px, inner padding of the panel
  fontSize: 16,
  hintSize: 14,
  staggerRatio: 0.5,   // odd slots (0-based) lowered by this fraction of a row
  dnfText: 'DNF',
  noTimeText: '--:--.---',
};

// Format seconds as m:ss.mmm. Null gives the placeholder. Mirrors hud/format.js formatTime.
function formatTimeLocal(seconds) {
  if (seconds == null) return LAYOUT.noTimeText;
  const ms = Math.round(seconds * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

// Gap in seconds as '+3.214'. Null gives ''. Mirrors hud/format.js formatGap.
function formatGapLocal(seconds) {
  if (seconds == null) return '';
  return `+${seconds.toFixed(3)}`;
}

// Three-letter code from a display name. Mirrors hud/format.js shortName.
function codeFromName(name) {
  const letters = String(name ?? '').replace(/[^A-Za-z]/g, '');
  return letters.slice(0, 3).toUpperCase();
}

// GridRow[] -> [{ slot, text, code, color, isPlayer, timeText }]
// slot stays 0-based (pole is 0). text is the full display name. color is row.color, or null.
export function gridCardRows(grid) {
  return grid.map((g) => ({
    slot: g.slot,
    text: g.name,
    code: codeFromName(g.name),
    color: g.color ?? null,
    isPlayer: !!g.isPlayer,
    timeText: formatTimeLocal(g.time),
  }));
}

// ResultRow[] -> [{ position, code, color, isPlayer, timeText, bestText, penaltyText }]
// Winner shows total time. Other finished cars show the gap to the winner.
// Unfinished cars show DNF. penaltyText is '+5s' when penalty > 0, else ''.
export function resultsCardRows(results) {
  const winner = results.find((r) => r.finished && r.position === 1) ?? null;
  return results.map((r) => {
    let timeText;
    if (!r.finished) {
      timeText = LAYOUT.dnfText;
    } else if (winner && r.id === winner.id) {
      timeText = formatTimeLocal(r.totalTime);
    } else if (winner) {
      timeText = formatGapLocal(r.totalTime - winner.totalTime);
    } else {
      timeText = formatTimeLocal(r.totalTime);
    }
    return {
      position: r.position,
      code: codeFromName(r.name),
      color: r.color ?? null,
      isPlayer: !!r.isPlayer,
      timeText,
      bestText: formatTimeLocal(r.bestLap),
      penaltyText: r.penalty > 0 ? `+${r.penalty}s` : '',
    };
  });
}

// Dim the frame behind the card.
function dimFrame(ctx, viewport) {
  ctx.save();
  ctx.fillStyle = `rgba(0, 0, 0, ${LAYOUT.dimAlpha})`;
  ctx.fillRect(0, 0, viewport.width, viewport.height);
  ctx.restore();
}

// Draw the title and hint text for a card. Returns the y where content starts.
function drawHeader(ctx, viewport, theme, panel, { title, hint }) {
  ctx.save();
  ctx.fillStyle = theme.hud.text;
  ctx.font = `700 ${LAYOUT.titleSize}px ${theme.hud.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(title ?? '', panel.x + panel.w / 2, panel.y + LAYOUT.pad);
  ctx.restore();
  return panel.y + LAYOUT.pad + LAYOUT.titleSize + LAYOUT.pad;
}

function drawHintText(ctx, theme, panel, hint) {
  if (!hint) return;
  ctx.save();
  ctx.fillStyle = theme.hud.textDim;
  ctx.font = `${LAYOUT.hintSize}px ${theme.hud.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(hint, panel.x + panel.w / 2, panel.y + panel.h - LAYOUT.pad);
  ctx.restore();
}

// One row box with colour bar and player highlight. Returns nothing.
function drawRowBox(ctx, theme, x, y, w, h, color, isPlayer) {
  ctx.save();
  ctx.fillStyle = theme.hud.panel;
  ctx.fillRect(x, y, w, h);
  if (isPlayer) {
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = theme.hud.player;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = theme.hud.player;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  } else {
    ctx.strokeStyle = theme.hud.panelEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
  ctx.fillStyle = color ?? theme.hud.textDim;
  ctx.fillRect(x, y, LAYOUT.barWidth, h);
  ctx.restore();
}

// Draw one text run in a row. align is 'left', 'right' or 'center'.
function drawRowText(ctx, theme, text, x, midY, { align = 'left', mono = false, dim = false } = {}) {
  ctx.save();
  ctx.fillStyle = dim ? theme.hud.textDim : theme.hud.text;
  ctx.font = `${LAYOUT.fontSize}px ${mono ? theme.hud.numberFamily : theme.hud.fontFamily}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, midY);
  ctx.restore();
}

// Two-column starting grid. Pole is top left. Odd slots (0-based) sit lower, staggered.
export function drawGridCard(ctx, viewport, theme, rows, { title, hint } = {}) {
  dimFrame(ctx, viewport);
  const perCol = Math.ceil(rows.length / 2);
  const colW = Math.min(viewport.width * LAYOUT.panelWidthRatio, LAYOUT.panelMaxWidth) / 2 - LAYOUT.rowGap;
  const stagger = (LAYOUT.rowHeight + LAYOUT.rowGap) * LAYOUT.staggerRatio;
  const contentH = perCol * (LAYOUT.rowHeight + LAYOUT.rowGap) + stagger;
  const panelW = colW * 2 + LAYOUT.rowGap + LAYOUT.pad * 2;
  const panelH = LAYOUT.pad * 2 + LAYOUT.titleSize + LAYOUT.pad + contentH + LAYOUT.hintSize + LAYOUT.pad * 2;
  const panel = {
    x: (viewport.width - panelW) / 2,
    y: (viewport.height - panelH) / 2,
    w: panelW,
    h: panelH,
  };
  ctx.save();
  ctx.fillStyle = theme.hud.panel;
  ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
  ctx.restore();

  const top = drawHeader(ctx, viewport, theme, panel, { title, hint });
  const startX = panel.x + LAYOUT.pad;
  rows.forEach((row) => {
    const col = row.slot % 2;
    const index = Math.floor(row.slot / 2);
    const lower = row.slot % 2 === 1 ? stagger : 0;
    const x = startX + col * (colW + LAYOUT.rowGap);
    const y = top + index * (LAYOUT.rowHeight + LAYOUT.rowGap) + lower;
    drawRowBox(ctx, theme, x, y, colW, LAYOUT.rowHeight, row.color, row.isPlayer);
    const midY = y + LAYOUT.rowHeight / 2;
    drawRowText(ctx, theme, String(row.slot + 1), x + LAYOUT.barWidth + 8, midY, { mono: true, dim: true });
    drawRowText(ctx, theme, row.code, x + LAYOUT.barWidth + 44, midY);
    drawRowText(ctx, theme, row.timeText, x + colW - 10, midY, { align: 'right', mono: true });
  });
  drawHintText(ctx, theme, panel, hint);
}

// Classification table. One row per car, player highlighted.
export function drawResultsCard(ctx, viewport, theme, rows, { title, hint } = {}) {
  dimFrame(ctx, viewport);
  const tableW = Math.min(viewport.width * LAYOUT.panelWidthRatio, LAYOUT.panelMaxWidth);
  const rowsH = rows.length * (LAYOUT.rowHeight + LAYOUT.rowGap);
  const panelH = LAYOUT.pad * 2 + LAYOUT.titleSize + LAYOUT.pad + rowsH + LAYOUT.hintSize + LAYOUT.pad * 2;
  const panel = {
    x: (viewport.width - tableW) / 2,
    y: (viewport.height - panelH) / 2,
    w: tableW,
    h: panelH,
  };
  ctx.save();
  ctx.fillStyle = theme.hud.panel;
  ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
  ctx.restore();

  const top = drawHeader(ctx, viewport, theme, panel, { title, hint });
  const x0 = panel.x + LAYOUT.pad;
  const w = panel.w - LAYOUT.pad * 2;
  // Column anchors inside a row, from the left edge of the row.
  const colPos = x0 + LAYOUT.barWidth + 10;
  const colCode = x0 + LAYOUT.barWidth + 60;
  const colBest = x0 + w * 0.6;
  const colPen = x0 + w * 0.8;
  const colTime = x0 + w - 10;
  rows.forEach((row, i) => {
    const y = top + i * (LAYOUT.rowHeight + LAYOUT.rowGap);
    drawRowBox(ctx, theme, x0, y, w, LAYOUT.rowHeight, row.color, row.isPlayer);
    const midY = y + LAYOUT.rowHeight / 2;
    drawRowText(ctx, theme, String(row.position), colPos, midY, { mono: true, dim: true });
    drawRowText(ctx, theme, row.code, colCode, midY);
    drawRowText(ctx, theme, row.bestText, colBest, midY, { align: 'right', mono: true, dim: true });
    drawRowText(ctx, theme, row.penaltyText, colPen, midY, { align: 'right', mono: true });
    drawRowText(ctx, theme, row.timeText, colTime, midY, { align: 'right', mono: true });
  });
  drawHintText(ctx, theme, panel, hint);
}
