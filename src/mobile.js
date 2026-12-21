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

/** True when the game runs from the Home Screen (or an installed app), so there are no browser bars to hide. */
export function isStandalone(win = globalThis.window) {
  return win?.navigator?.standalone === true || mediaMatches('(display-mode: standalone)', win) || mediaMatches('(display-mode: fullscreen)', win);
}

/** iPhone browsers have no fullscreen for pages. The Home Screen is the only way, so the title shows a tip (T-325). */
export function needsHomeScreenTip(win = globalThis.window) {
  return /iPhone|iPod/.test(win?.navigator?.userAgent ?? '') && !isStandalone(win);
}

/**
 * Fullscreen, then landscape lock, where the browser has them (Android). Call it from a finger-up event: a touch
 * going down does not count as a user gesture. Refusals are ignored; the next call tries again.
 */
export async function enterFullscreen(win = globalThis.window) {
  const doc = win?.document;
  if (!doc || doc.fullscreenElement || isStandalone(win) || typeof doc.documentElement?.requestFullscreen !== 'function') return false;
  try {
    await doc.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    return false;
  }
  try {
    await win.screen?.orientation?.lock?.('landscape');
  } catch {
    // No lock here: the player rotates the phone.
  }
  return true;
}
