// Mobile shell helpers (T-206). Pure where possible; the DOM and matchMedia are read only in mediaMatches.

export const COARSE_QUERY = '(pointer: coarse)';
export const PORTRAIT_QUERY = '(orientation: portrait) and (pointer: coarse)';

/** True when the media query matches. False when matchMedia is missing (jsdom, old browsers). */
export function mediaMatches(query, win = globalThis.window) {
  if (typeof win?.matchMedia !== 'function') return false;
  return Boolean(win.matchMedia(query)?.matches);
}

/** The render pixel ratio for a device. Coarse pointers (phones, tablets) get the lower ratio. */
export function pixelRatioFor(coarse, render) {
  return coarse ? render.touchPixelRatio : render.pixelRatio;
}
