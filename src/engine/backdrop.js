// Three-layer parallax backdrop (T-109).
// Contract: docs/ARCHITECTURE.md, "engine/backdrop.js".

import { CONFIG } from '../config.js';
import { drawSprite } from './sprites.js';

const LAYER_ORDER = ['far', 'mid', 'near'];

/** Shift one layer offset by curveDelta times its parallax factor. */
export function shiftOffset(offset, curveDelta, factor) {
  return offset + curveDelta * factor;
}

function wrapOffset(offset, width) {
  const wrapped = offset % width;
  return wrapped < 0 ? wrapped + width : wrapped;
}

/**
 * layers: { far, mid, near } sprite names.
 * parallax: [far, mid, near] factors. Far moves the least.
 */
export function createBackdrop(layers, parallax) {
  const offsets = { far: 0, mid: 0, near: 0 };

  function update(curveDelta) {
    LAYER_ORDER.forEach((name, i) => {
      offsets[name] = shiftOffset(offsets[name], curveDelta, parallax[i]);
    });
  }

  function draw(ctx, viewport, horizonY) {
    const { artWidth, artHeight } = CONFIG.backdrop;
    const height = viewport.width * (artHeight / artWidth);
    const tileW = viewport.width;

    for (const name of LAYER_ORDER) {
      const shift = wrapOffset(offsets[name], tileW);
      // Cover the viewport plus one tile on each side so a scroll never shows a gap.
      for (let left = -shift - tileW; left < viewport.width; left += tileW) {
        drawSprite(ctx, layers[name], {
          x: left + tileW / 2,
          y: horizonY,
          height,
        });
      }
    }
  }

  return { update, draw };
}
