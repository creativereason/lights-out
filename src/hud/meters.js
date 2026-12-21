// Aero, battery and tyre meters, bottom right of the canvas (tyres: T-601). Contract: docs/ARCHITECTURE.md, "hud/meters.js (T-403)".
// meterLayout and batteryColor are pure. drawMeters only draws; it has no tests.
import { CONFIG } from '../config.js';

// Each meter is a label row (labelRows labelSize tall, T-505) with a bar along its bottom edge.
function labelRowHeight(config) {
  return config.labelSize * config.labelRows;
}

function meterHeight(config) {
  return labelRowHeight(config) + config.barHeight;
}

// Rect = { x, y, w, h }. The meters share one column on the right edge. The key hint sits below the battery,
// one labelSize tall, so the battery ends `gap` above it. The tyre meter (T-601) sits above the aero meter on
// keyboard and pad, and below the battery on touch.
export function meterLayout(viewport, config = CONFIG.meters, device = 'keyboard') {
  const h = meterHeight(config);
  if (device === 'touch') {
    // T-208: a column under the speed readout, clear of the touch zones.
    const t = CONFIG.hudTouch.meters;
    const tx = viewport.width - t.right - config.barWidth;
    const taero = { x: tx, y: t.top, w: config.barWidth, h };
    const tbattery = { x: tx, y: taero.y + h + config.gap, w: config.barWidth, h };
    return { aero: taero, battery: tbattery, tyres: { x: tx, y: tbattery.y + h + config.gap, w: config.barWidth, h } };
  }
  const x = viewport.width - config.pad - config.barWidth;
  const hintTop = viewport.height - config.pad - config.labelSize;
  const battery = { x, y: hintTop - config.gap - h, w: config.barWidth, h };
  const aero = { x, y: battery.y - config.gap - h, w: config.barWidth, h };
  const tyres = { x, y: aero.y - config.gap - h, w: config.barWidth, h };
  return { aero, battery, tyres };
}

// Tyre bar colour (T-601): accent on good tyres, warn from tyres.warnShare of the cliff, danger past the cliff.
export function tyreColor(state, theme, config = CONFIG.tyres) {
  if (state.wear >= config.cliffWear) return theme.hud.danger;
  if (state.wear >= config.cliffWear * config.warnShare) return theme.hud.warn;
  return theme.hud.accent;
}

// Tyre bar colour while the car slides past the corner limit (T-322): flashes between danger and text at
// 2 x flashHz; otherwise tyreColor.
export function tyreMeterColor(state, theme, sliding, nowS) {
  if (sliding) return Math.sin(2 * Math.PI * 2 * CONFIG.meters.flashHz * nowS) >= 0 ? theme.hud.danger : theme.hud.text;
  return tyreColor(state, theme);
}

// Battery bar colour. A low battery flashes between warn and textDim at flashHz. Otherwise boosting shows the
// boost colour, and the normal state shows accent.
export function batteryColor(state, theme, nowS) {
  if (state.low) {
    const phase = Math.sin(2 * Math.PI * CONFIG.meters.flashHz * nowS);
    return phase >= 0 ? theme.hud.warn : theme.hud.textDim;
  }
  if (state.boosting) return theme.hud.boost;
  return theme.hud.accent;
}

// Canvas 2D rounded rectangle path, using arcTo so it works in every context.
function pillPath(ctx, x, y, w, h) {
  const r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBar(ctx, rect, fraction, fillColor, trackColor, barHeight) {
  const y = rect.y + rect.h - barHeight;
  ctx.fillStyle = trackColor;
  ctx.fillRect(rect.x, y, rect.w, barHeight);
  ctx.fillStyle = fillColor;
  ctx.fillRect(rect.x, y, rect.w * Math.max(0, Math.min(1, fraction)), barHeight);
}

function drawAero(ctx, rect, theme, aero, config) {
  const rowH = labelRowHeight(config);
  const label = aero.open ? 'OPEN' : aero.armed ? 'ARMED' : 'CLOSED';
  const fontPx = config.labelSize;

  ctx.font = `600 ${fontPx}px ${theme.hud.fontFamily}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const textW = ctx.measureText(label).width;
  const pillW = textW + fontPx * config.pillScale;
  const pillH = fontPx * config.pillScale;
  const pillY = rect.y + (rowH - pillH) / 2;

  if (aero.open) {
    ctx.fillStyle = theme.hud.accent;
    pillPath(ctx, rect.x, pillY, pillW, pillH);
    ctx.fill();
    ctx.fillStyle = theme.hud.panel;
  } else if (aero.armed) {
    ctx.strokeStyle = theme.hud.text;
    ctx.lineWidth = 1;
    pillPath(ctx, rect.x + 0.5, pillY + 0.5, pillW - 1, pillH - 1);
    ctx.stroke();
    ctx.fillStyle = theme.hud.text;
  } else {
    ctx.fillStyle = theme.hud.panelEdge;
    pillPath(ctx, rect.x, pillY, pillW, pillH);
    ctx.fill();
    ctx.fillStyle = theme.hud.textDim;
  }
  ctx.fillText(label, rect.x + fontPx * config.pillInset, rect.y + rowH / 2);

  // Thin bar: a fraction of the meter bar height (aeroBarScale), filled to amount.
  drawBar(ctx, rect, aero.amount, theme.hud.accent, theme.hud.panelEdge, config.barHeight * config.aeroBarScale);
}

function drawBattery(ctx, rect, theme, battery, nowS, config) {
  const rowH = labelRowHeight(config);
  const fontPx = config.labelSize;
  ctx.font = `600 ${fontPx}px ${theme.hud.fontFamily}`;
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillStyle = theme.hud.textDim;
  ctx.fillText('CHARGE', rect.x, rect.y + rowH / 2);

  const tag = battery.overtake ? 'OVERTAKE' : battery.boosting ? 'BOOST' : '';
  if (tag) {
    ctx.textAlign = 'right';
    ctx.fillStyle = theme.hud.boost;
    ctx.fillText(tag, rect.x + rect.w, rect.y + rowH / 2);
  }

  drawBar(ctx, rect, battery.charge, batteryColor(battery, theme, nowS), theme.hud.panelEdge, config.barHeight);
}

// Tyre meter (T-601): the bar is the life left (1 - wear), the right label the wear in percent.
function drawTyres(ctx, rect, theme, tyres, config, sliding = false, nowS = 0) {
  const rowH = labelRowHeight(config);
  ctx.font = `600 ${config.labelSize}px ${theme.hud.fontFamily}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.hud.textDim;
  ctx.fillText('TYRES', rect.x, rect.y + rowH / 2);
  const color = tyreMeterColor(tyres, theme, sliding, nowS);
  ctx.textAlign = 'right';
  ctx.fillStyle = color === theme.hud.accent ? theme.hud.textDim : color;
  ctx.fillText(sliding ? 'SLIDING' : `WEAR ${Math.round(tyres.wear * 100)}%`, rect.x + rect.w, rect.y + rowH / 2);
  drawBar(ctx, rect, 1 - tyres.wear, color, theme.hud.panelEdge, config.barHeight);
}

function keyHint(device) {
  if (device === 'pad') {
    const labels = CONFIG.input.pad.labels;
    return `${labels.aero} aero  ${labels.boost} boost`;
  }
  return 'Space aero  Shift boost';
}

export function drawMeters(ctx, viewport, theme, data, nowS = 0) {
  const config = CONFIG.meters;
  const layout = meterLayout(viewport, config, data.device);

  ctx.save();
  drawAero(ctx, layout.aero, theme, data.aero, config);
  drawBattery(ctx, layout.battery, theme, data.battery, nowS, config);
  if (data.tyres) drawTyres(ctx, layout.tyres, theme, data.tyres, config, Boolean(data.sliding), nowS);

  ctx.font = `${config.labelSize}px ${theme.hud.fontFamily}`;
  ctx.fillStyle = theme.hud.textDim;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  if (config.showKeyHint && data.device !== 'touch') ctx.fillText(keyHint(data.device), layout.battery.x + layout.battery.w, viewport.height - config.pad);
  ctx.restore();
}
