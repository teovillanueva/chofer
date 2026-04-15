/**
 * ScrollbackCache -- LRU cache for scrollback lines.
 *
 * Caches converted TerminalCell[] rows to avoid redundant FFI calls
 * and cell conversion when scrolling through scrollback.
 */

import type { TerminalCell } from './types.ts';

export class ScrollbackCache {
  private cache = new Map<number, TerminalCell[]>();
  private maxSize: number;
  private lastScrollbackLength = 0;

  constructor(maxSize = 1000) {
    this.maxSize = maxSize;
  }

  /** Get a cached scrollback line, or null if not cached. */
  get(offset: number): TerminalCell[] | null {
    return this.cache.get(offset) ?? null;
  }

  /** Cache a scrollback line at the given offset. */
  set(offset: number, cells: TerminalCell[]): void {
    this.cache.set(offset, cells);
    this.prune();
  }

  /** Clear all cached lines. */
  clear(): void {
    this.cache.clear();
  }

  /** Number of currently cached lines. */
  get size(): number {
    return this.cache.size;
  }

  /**
   * Handle scrollback length changes and determine if cache should be cleared.
   *
   * - Growing scrollback: cache is still valid (lines at same absolute offsets).
   * - Same length at limit: old lines evicted, content shifted, must clear.
   * - Shrinking: reset/trim occurred, must clear.
   *
   * Returns true if cache was cleared.
   */
  handleScrollbackChange(newLength: number, prevLength: number, isAtLimit: boolean): boolean {
    const delta = newLength - prevLength;

    const contentShifted =
      delta < 0 ||
      (delta === 0 && isAtLimit && prevLength > 0);

    if (contentShifted) {
      this.clear();
    }

    this.lastScrollbackLength = newLength;
    return contentShifted;
  }

  /** Evict oldest entries when over capacity. */
  private prune(): void {
    if (this.cache.size > this.maxSize) {
      const excess = this.cache.size - this.maxSize;
      const iterator = this.cache.keys();
      for (let i = 0; i < excess; i++) {
        const key = iterator.next().value;
        if (key !== undefined) {
          this.cache.delete(key);
        }
      }
    }
  }
}
