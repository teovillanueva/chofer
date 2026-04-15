/**
 * Dirty-state builder.
 *
 * Builds a DirtyTerminalUpdate from the native terminal's render state,
 * converting only changed rows for incremental rendering.
 */

import { DirtyState } from './types.ts';
import type {
  TerminalCell,
  TerminalState,
  TerminalCursor,
  TerminalScrollState,
  DirtyTerminalUpdate,
  TerminalModes,
} from './types.ts';
import type { TerminalColors } from './terminal-colors.ts';
import { rgbFromPacked } from './terminal-colors.ts';
import type { GhosttyVtTerminal } from './native-terminal.ts';
import type { ScrollbackCache } from './scrollback-cache.ts';
import { convertLine } from './cell-converter.ts';

export interface BuildDirtyUpdateParams {
  terminal: GhosttyVtTerminal;
  colors: TerminalColors;
  cols: number;
  rows: number;
  forceFull: boolean;
  cachedState: TerminalState | null;
  scrollbackCache: ScrollbackCache;
  prevAlternateScreen: boolean;
}

/** Get current terminal modes from native state. */
function getModes(terminal: GhosttyVtTerminal): TerminalModes {
  return {
    mouseTracking: terminal.hasMouseTracking(),
    alternateScreen: terminal.isAlternateScreen(),
    inBandResize: terminal.getMode(2048),
    cursorKeyMode: terminal.getCursorKeyMode(),
  };
}

/**
 * Build a DirtyTerminalUpdate from the current native terminal state.
 *
 * Algorithm:
 * 1. Call terminal.update() to get the dirty state enum
 * 2. Check if alternate screen changed (clear cache, force full)
 * 3. FULL/forceFull: convert all viewport rows
 * 4. PARTIAL: convert only dirty rows
 * 5. NONE: return cursor-only update
 * 6. Mark clean after reading
 */
export function buildDirtyUpdate(params: BuildDirtyUpdateParams): {
  update: DirtyTerminalUpdate;
  cachedState: TerminalState | null;
  modes: TerminalModes;
} {
  const { terminal, colors, cols, rows, cachedState, scrollbackCache, prevAlternateScreen } = params;
  let forceFull = params.forceFull;

  const dirtyState = terminal.update();
  const modes = getModes(terminal);
  const cursor: TerminalCursor = terminal.getCursor();

  // Detect alternate screen transitions
  if (modes.alternateScreen !== prevAlternateScreen) {
    scrollbackCache.clear();
    forceFull = true;
  }

  const scrollbackLength = terminal.getScrollbackLength();
  const scrollState: TerminalScrollState = {
    viewportOffset: 0,
    scrollbackLength,
    isAtBottom: true,
    isAtScrollbackLimit: false,
  };

  const shouldBuildFull = forceFull || dirtyState === DirtyState.FULL || !cachedState;

  if (shouldBuildFull) {
    // Full update: convert entire viewport
    const viewport = terminal.getViewport();
    const cells: TerminalCell[][] = [];

    for (let y = 0; y < rows; y++) {
      const start = y * cols;
      const line = viewport.slice(start, start + cols);
      const graphemeResolver = (col: number) => terminal.getGrapheme(y, col);
      cells.push(convertLine(line, cols, colors, graphemeResolver));
    }

    const fullState: TerminalState = {
      cols,
      rows,
      cells,
      cursor,
      alternateScreen: modes.alternateScreen,
      mouseTracking: modes.mouseTracking,
      cursorKeyMode: modes.cursorKeyMode,
    };

    terminal.markClean();

    return {
      update: {
        dirtyRows: new Map(),
        cursor,
        scrollState,
        cols,
        rows,
        isFull: true,
        fullState,
        alternateScreen: modes.alternateScreen,
        mouseTracking: modes.mouseTracking,
        cursorKeyMode: modes.cursorKeyMode,
        inBandResize: modes.inBandResize,
      },
      cachedState: fullState,
      modes,
    };
  }

  if (dirtyState === DirtyState.PARTIAL) {
    // Partial update: convert only dirty rows
    const viewport = terminal.getViewport();
    const dirtyRows = new Map<number, TerminalCell[]>();

    for (let y = 0; y < rows; y++) {
      if (!terminal.isRowDirty(y)) continue;
      const start = y * cols;
      const line = viewport.slice(start, start + cols);
      const graphemeResolver = (col: number) => terminal.getGrapheme(y, col);
      dirtyRows.set(y, convertLine(line, cols, colors, graphemeResolver));
    }

    // Update cached state in place
    let newCachedState = cachedState;
    if (newCachedState) {
      for (const [rowIdx, rowCells] of dirtyRows) {
        newCachedState.cells[rowIdx] = rowCells;
      }
      newCachedState.cursor = cursor;
      newCachedState.alternateScreen = modes.alternateScreen;
      newCachedState.mouseTracking = modes.mouseTracking;
      newCachedState.cursorKeyMode = modes.cursorKeyMode;
    }

    terminal.markClean();

    return {
      update: {
        dirtyRows,
        cursor,
        scrollState,
        cols,
        rows,
        isFull: false,
        alternateScreen: modes.alternateScreen,
        mouseTracking: modes.mouseTracking,
        cursorKeyMode: modes.cursorKeyMode,
        inBandResize: modes.inBandResize,
      },
      cachedState: newCachedState,
      modes,
    };
  }

  // NONE: no content changes, only cursor may have moved
  if (cachedState) {
    cachedState.cursor = cursor;
  }

  terminal.markClean();

  return {
    update: {
      dirtyRows: new Map(),
      cursor,
      scrollState,
      cols,
      rows,
      isFull: false,
      alternateScreen: modes.alternateScreen,
      mouseTracking: modes.mouseTracking,
      cursorKeyMode: modes.cursorKeyMode,
      inBandResize: modes.inBandResize,
    },
    cachedState,
    modes,
  };
}
