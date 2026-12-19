// Title screen and the shared menu panel drawing (T-701). Drawing only, checked by eye.

import { CONFIG } from '../config.js';

function cap(v) {
  const s = String(v);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Panel and row geometry, shared by drawing and tap hit-tests so the two always match.
// Rows are { id, x, y, w, h } in canvas px. Pass title and hint as truthy values when the panel has them.
export function menuRowRects(viewport, menu, { title = null, hint = null, top = null } = {}) {
  const cfg = CONFIG.screens;
  const rows = menu.items.length;
  const w = cfg.menuWidth;
  const h = cfg.menuRowHeight * (rows + (title ? 1 : 0) + (hint ? 1 : 0)) + cfg.menuPad * 2;
  const x = (viewport.width - w) / 2;
  const y = top ?? (viewport.height - h) / 2;
  const first = y + cfg.menuPad + (title ? cfg.menuRowHeight : 0);
  return {
    panel: { x, y, w, h },
    rows: menu.items.map((it, i) => ({ id: it.id, x, y: first + i * cfg.menuRowHeight, w, h: cfg.menuRowHeight })),
  };
}

export function titleRowRects(viewport, menu) {
  return menuRowRects(viewport, menu, { top: CONFIG.screens.menuTop }).rows;
}

// Index of the row under (x, y), or -1.
export function rowIndexAt(rects, x, y) {
  return rects.findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
}

// A centred panel with a title, one row per menu item and a hint line. The selected row is highlighted.
export function drawMenuPanel(ctx, viewport, theme, menu, { title, hint, top = null } = {}) {
  const cfg = CONFIG.screens;
  const hud = theme.hud;
  const { x, y, w, h } = menuRowRects(viewport, menu, { title, hint, top }).panel;
  ctx.save();
  ctx.fillStyle = hud.panel;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = hud.panelEdge;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.textBaseline = 'middle';
  let rowY = y + cfg.menuPad;
  if (title) {
    ctx.textAlign = 'left';
    ctx.fillStyle = hud.text;
    ctx.font = `700 ${cfg.menuTitleSize}px ${hud.fontFamily}`;
    ctx.fillText(title, x + cfg.menuPad, rowY + cfg.menuRowHeight / 2);
  }
  if (title) rowY += cfg.menuRowHeight;
  ctx.font = `${cfg.menuFontSize}px ${hud.fontFamily}`;
  menu.items.forEach((it, i) => {
    const mid = rowY + cfg.menuRowHeight / 2;
    if (i === menu.index) {
      ctx.fillStyle = hud.accent;
      ctx.fillRect(x + 4, rowY + 4, 4, cfg.menuRowHeight - 8);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(x + 8, rowY + 2, w - 16, cfg.menuRowHeight - 4);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = i === menu.index ? hud.text : hud.textDim;
    ctx.fillText(it.label, x + cfg.menuPad + 8, mid);
    if (it.kind === 'choice') {
      ctx.textAlign = 'right';
      ctx.fillStyle = i === menu.index ? hud.accent : hud.text;
      const v = cap(menu.value(it.id));
      ctx.fillText(i === menu.index ? `‹  ${v}  ›` : v, x + w - cfg.menuPad, mid);
    }
    rowY += cfg.menuRowHeight;
  });
  if (hint) {
    ctx.textAlign = 'left';
    ctx.fillStyle = hud.textDim;
    ctx.font = `${cfg.hintSize}px ${hud.fontFamily}`;
    ctx.fillText(hint, x + cfg.menuPad, y + h - cfg.menuPad - cfg.hintSize / 2);
  }
  ctx.restore();
}

export function drawTitle(ctx, viewport, theme, menu, nowS = 0, device = 'keyboard') {
  const cfg = CONFIG.screens;
  const hud = theme.hud;
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, 0, viewport.height);
  g.addColorStop(0, `rgba(0,0,0,${cfg.titleDimTop})`);
  g.addColorStop(1, `rgba(0,0,0,${cfg.titleDimBottom})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, viewport.width, viewport.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = hud.text;
  ctx.font = `800 ${cfg.titleSize}px ${hud.fontFamily}`;
  ctx.fillText(cfg.titleText, viewport.width / 2, cfg.titleY);
  ctx.fillStyle = hud.accent;
  ctx.fillRect(viewport.width / 2 - cfg.titleRuleW / 2, cfg.titleY + 12, cfg.titleRuleW, 4);
  ctx.fillStyle = hud.text;
  ctx.font = `${cfg.subtitleSize}px ${hud.fontFamily}`;
  ctx.fillText(cfg.subtitleText, viewport.width / 2, cfg.titleY + 42);
  ctx.restore();
  drawMenuPanel(ctx, viewport, theme, menu, { top: cfg.menuTop, hint: null });
  const on = Math.floor(nowS * cfg.titleBlinkHz * 2) % 2 === 0;
  if (on) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = hud.text;
    ctx.font = `600 ${cfg.pressSize}px ${hud.fontFamily}`;
    ctx.fillText(device === 'touch' ? cfg.tapPromptTouch : device === 'pad' ? cfg.tapPromptPad : cfg.tapPromptKeyboard, viewport.width / 2, cfg.menuTop + cfg.menuPad * 2 + cfg.menuRowHeight * menu.items.length + cfg.pressGap);
    ctx.restore();
  }
}
