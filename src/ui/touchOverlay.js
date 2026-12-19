// Touch controls drawn over the race (T-205). Drawing is checked by eye; the geometry helpers are pure.

import { CONFIG } from '../config.js';

export function pointInRect(rect, x, y) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

// The back button, scaled from the 960x540 authoring size to the viewport.
export function touchBackRect(viewport = CONFIG.render, config = CONFIG.screens) {
  const sx = (viewport?.width ?? CONFIG.render.width) / CONFIG.render.width;
  const sy = (viewport?.height ?? CONFIG.render.height) / CONFIG.render.height;
  const r = config.touchBack;
  return { x: r.x * sx, y: r.y * sy, w: r.w * sx, h: r.h * sy };
}

// The pause overlay's "Quit to title" button, scaled like the back button (T-318).
export function pauseQuitRect(viewport = CONFIG.render, config = CONFIG.screens) {
  const sx = (viewport?.width ?? CONFIG.render.width) / CONFIG.render.width;
  const sy = (viewport?.height ?? CONFIG.render.height) / CONFIG.render.height;
  const r = config.pauseQuit;
  return { x: r.x * sx, y: r.y * sy, w: r.w * sx, h: r.h * sy };
}

// The qualifying banner, also the touch skip target (T-208).
export function qualiBannerRect(viewport = CONFIG.render, w = CONFIG.weekend) {
  return { x: (viewport.width - w.qualiBannerW) / 2, y: w.qualiBannerY, w: w.qualiBannerW, h: w.qualiBannerH };
}

function zoneRect(ctx, rect, radius, fill, alpha, edgeAlpha) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, radius);
  ctx.fill();
  ctx.globalAlpha = edgeAlpha;
  ctx.strokeStyle = fill;
  ctx.lineWidth = 2;
  ctx.stroke();
}

// state is readTouch output. A held zone draws at activeAlpha, an idle one at alpha.
export function drawTouchOverlay(ctx, layout, theme, state, config = CONFIG.input.touch) {
  const hud = theme.hud;
  const held = {
    steer: state.steer !== 0,
    throttle: state.throttle > 0,
    brake: state.brake > 0,
    aero: !!state.buttons?.aero,
    boost: !!state.buttons?.boost,
    pause: !!state.buttons?.pause,
  };
  const fills = { steer: hud.text, throttle: hud.accent, brake: hud.danger, aero: hud.accent, boost: hud.boost, pause: hud.text };
  const labels = { throttle: 'GAS', brake: 'BRAKE', aero: 'AERO', boost: 'BOOST' };
  ctx.save();
  ctx.font = `700 ${config.labelSize}px ${hud.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const name of ['throttle', 'brake', 'aero', 'boost', 'pause']) {
    const r = layout[name];
    zoneRect(ctx, r, config.radius, fills[name], held[name] ? config.activeAlpha : config.alpha, config.edgeAlpha);
    ctx.globalAlpha = 1;
    ctx.fillStyle = hud.text;
    if (name === 'pause') {
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      ctx.fillRect(cx - config.pauseBarGap / 2 - config.pauseBarW, cy - config.pauseBarH / 2, config.pauseBarW, config.pauseBarH);
      ctx.fillRect(cx + config.pauseBarGap / 2, cy - config.pauseBarH / 2, config.pauseBarW, config.pauseBarH);
    } else {
      ctx.fillText(labels[name], r.x + r.w / 2, r.y + r.h / 2);
    }
  }
  // Steering strip: the zone is faint, the arrow on the steered side lights up.
  const s = layout.steer;
  zoneRect(ctx, s, config.radius, fills.steer, held.steer ? config.activeAlpha / 2 : config.alpha / 2, config.edgeAlpha / 2);
  ctx.globalAlpha = 1;
  ctx.font = `700 ${config.arrowSize}px ${hud.fontFamily}`;
  ctx.fillStyle = hud.text;
  const my = s.y + s.h / 2;
  ctx.globalAlpha = state.steer < 0 ? config.activeAlpha + 0.3 : config.alpha + 0.12;
  ctx.fillText('◀', s.x + s.w * 0.25, my);
  ctx.globalAlpha = state.steer > 0 ? config.activeAlpha + 0.3 : config.alpha + 0.12;
  ctx.fillText('▶', s.x + s.w * 0.75, my);
  ctx.restore();
}

// A back button for menu screens that have no Back row (settings, results).
export function drawBackButton(ctx, viewport, theme, config = CONFIG.input.touch) {
  const hud = theme.hud;
  const r = touchBackRect(viewport);
  ctx.save();
  ctx.fillStyle = hud.panel;
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, config.radius);
  ctx.fill();
  ctx.strokeStyle = hud.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = hud.text;
  ctx.font = `700 ${config.labelSize + 2}px ${hud.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`‹  ${CONFIG.screens.touchBackText}`, r.x + r.w / 2, r.y + r.h / 2);
  ctx.restore();
}

// "Quit to title" button on the pause overlay, touch only (T-318).
export function drawQuitButton(ctx, viewport, theme, config = CONFIG.input.touch) {
  const hud = theme.hud;
  const r = pauseQuitRect(viewport);
  ctx.save();
  ctx.fillStyle = hud.panel;
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, config.radius);
  ctx.fill();
  ctx.strokeStyle = hud.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = hud.text;
  ctx.font = `700 ${config.labelSize + 2}px ${hud.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(CONFIG.screens.pauseQuitText, r.x + r.w / 2, r.y + r.h / 2);
  ctx.restore();
}

// Opacity of the touch hint line `elapsedS` seconds into a session: 1 for holdS, then a linear fade over fadeS (T-318).
export function touchHintAlpha(elapsedS, holdS = CONFIG.weekend.touchHintHoldS, fadeS = CONFIG.weekend.touchHintFadeS) {
  if (elapsedS <= holdS) return 1;
  if (fadeS <= 0) return 0;
  return Math.max(0, 1 - (elapsedS - holdS) / fadeS);
}
