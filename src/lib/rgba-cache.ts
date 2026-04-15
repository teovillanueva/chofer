/**
 * RGBA color cache to avoid per-cell allocation pressure.
 *
 * Terminal rendering creates 2 RGBA objects (fg+bg) per cell per frame.
 * At 80x24 = 3840 allocations per frame at 30fps, GC pressure is significant.
 * This cache ensures each unique RGB color is only allocated once.
 */

import { RGBA } from '@opentui/core';

/** Pre-allocated black constant. */
export const BLACK = RGBA.fromInts(0, 0, 0);

/** Pre-allocated white constant. */
export const WHITE = RGBA.fromInts(255, 255, 255);

/**
 * Internal cache keyed by packed RGB integer.
 * Pre-populated with BLACK (key 0) and WHITE (key 0xffffff).
 */
const cache = new Map<number, RGBA>();
cache.set(0, BLACK);
cache.set(0xffffff, WHITE);

/**
 * Get a cached RGBA object for the given RGB values.
 * Returns the same object reference for identical inputs.
 */
export function getCachedRGBA(r: number, g: number, b: number): RGBA {
  // Fast path for black
  if ((r | g | b) === 0) return BLACK;
  // Fast path for white
  if (r === 255 && g === 255 && b === 255) return WHITE;

  const key = (r << 16) | (g << 8) | b;
  let cached = cache.get(key);
  if (!cached) {
    cached = RGBA.fromInts(r, g, b);
    cache.set(key, cached);
  }
  return cached;
}
