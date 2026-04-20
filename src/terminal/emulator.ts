/**
 * ChoferEmulator -- ITerminalEmulator implementation backed by libghostty-vt.
 *
 * Wraps GhosttyVtTerminal with scrollback caching, dirty tracking,
 * OSC stripping, and automatic scrollback trimming.
 */

import type { ITerminalEmulator } from './emulator-interface.ts';
import type {
  TerminalCell,
  TerminalState,
  TerminalScrollState,
  DirtyTerminalUpdate,
  TerminalModes,
} from './types.ts';
import type { TerminalColors } from './terminal-colors.ts';
import { getDefaultColors, rgbFromPacked } from './terminal-colors.ts';
import { GhosttyVtTerminal } from './native-terminal.ts';
import { ScrollbackCache } from './scrollback-cache.ts';
import { buildDirtyUpdate } from './dirty-state.ts';
import { stripProblematicOscSequences } from './osc-stripping.ts';
import { convertLine } from './cell-converter.ts';

export class ChoferEmulator implements ITerminalEmulator {
  private terminal: GhosttyVtTerminal;
  private _cols: number;
  private _rows: number;
  private _disposed = false;
  private colors: TerminalColors;
  private scrollbackLimit: number;

  private cachedState: TerminalState | null = null;
  private prevAlternateScreen = false;

  private scrollbackCache = new ScrollbackCache(1000);
  private updateCallbacks = new Set<() => void>();
  private modeChangeCallbacks = new Set<(modes: TerminalModes, prevModes?: TerminalModes) => void>();
  private currentModes: TerminalModes = {
    mouseTracking: false,
    alternateScreen: false,
    inBandResize: false,
    cursorKeyMode: 'normal',
  };

  constructor(cols: number, rows: number, scrollbackLimit = 10_000) {
    this._cols = cols;
    this._rows = rows;
    this.scrollbackLimit = scrollbackLimit;
    this.colors = getDefaultColors();
    this.terminal = new GhosttyVtTerminal(cols, rows);
  }

  get cols(): number {
    return this._cols;
  }

  get rows(): number {
    return this._rows;
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  /** Write data to terminal. Strips problematic OSC sequences, trims scrollback. */
  write(data: string | Uint8Array): void {
    if (this._disposed) return;

    if (typeof data === 'string') {
      const stripped = stripProblematicOscSequences(data);
      if (stripped.length === 0) return;
      this.terminal.write(stripped);
    } else {
      if (data.length === 0) return;
      this.terminal.write(data);
    }

    // Trim scrollback if over limit
    const scrollbackLen = this.terminal.getScrollbackLength();
    if (scrollbackLen > this.scrollbackLimit) {
      this.terminal.trimScrollback(scrollbackLen - this.scrollbackLimit);
      this.scrollbackCache.clear();
    }

    // Detect mode changes before notifying
    this.checkModeChanges();

    // Notify update subscribers
    for (const cb of this.updateCallbacks) {
      cb();
    }
  }

  /** Force next getDirtyUpdate to return a full update (e.g. after switching views). */
  markFullDirty(): void {
    this.cachedState = null;
  }

  /** Resize terminal. Forces full rebuild on next getDirtyUpdate. */
  resize(cols: number, rows: number): void {
    if (this._disposed) return;
    if (cols === this._cols && rows === this._rows) return;

    this._cols = cols;
    this._rows = rows;
    this.terminal.resize(cols, rows);
    this.cachedState = null; // Force full rebuild
    this.scrollbackCache.clear();

    for (const cb of this.updateCallbacks) {
      cb();
    }
  }

  /** Reset the emulator to clean state. */
  reset(): void {
    if (this._disposed) return;
    this.terminal.dispose();
    this.terminal = new GhosttyVtTerminal(this._cols, this._rows);
    this.cachedState = null;
    this.scrollbackCache.clear();
    this.prevAlternateScreen = false;

    for (const cb of this.updateCallbacks) {
      cb();
    }
  }

  /** Free all resources. */
  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    this.terminal.dispose();
    this.cachedState = null;
    this.updateCallbacks.clear();
    this.modeChangeCallbacks.clear();
    this.scrollbackCache.clear();
  }

  /** Get total scrollback lines available. */
  getScrollbackLength(): number {
    if (this._disposed) return 0;
    return this.terminal.getScrollbackLength();
  }

  /** Get a scrollback line, using cache when available. */
  getScrollbackLine(offset: number): TerminalCell[] | null {
    if (this._disposed) return null;

    // Check cache first
    const cached = this.scrollbackCache.get(offset);
    if (cached) return cached;

    // Fetch from native terminal
    const rawCells = this.terminal.getScrollbackLine(offset);
    if (!rawCells) return null;

    // Convert and cache
    const graphemeResolver = (col: number) => this.terminal.getScrollbackGrapheme(offset, col);
    const converted = convertLine(rawCells, this._cols, this.colors, graphemeResolver);
    this.scrollbackCache.set(offset, converted);
    return converted;
  }

  /** Get incremental dirty update with only changed rows. */
  getDirtyUpdate(scrollState: TerminalScrollState): DirtyTerminalUpdate {
    if (this._disposed) {
      return this.emptyUpdate(scrollState);
    }

    const result = buildDirtyUpdate({
      terminal: this.terminal,
      colors: this.colors,
      cols: this._cols,
      rows: this._rows,
      forceFull: !this.cachedState,
      cachedState: this.cachedState,
      scrollbackCache: this.scrollbackCache,
      prevAlternateScreen: this.prevAlternateScreen,
    });

    this.cachedState = result.cachedState;
    this.prevAlternateScreen = result.modes.alternateScreen;

    // Merge caller's scroll state
    const update = result.update;
    update.scrollState = {
      ...scrollState,
      scrollbackLength: update.scrollState.scrollbackLength,
      isAtScrollbackLimit: update.scrollState.isAtScrollbackLimit,
    };

    return update;
  }

  /** Get full terminal state (forces complete rebuild). */
  getTerminalState(): TerminalState {
    if (this._disposed && this.cachedState) {
      return { ...this.cachedState };
    }

    if (this._disposed) {
      return {
        cols: this._cols,
        rows: this._rows,
        cells: [],
        cursor: { x: 0, y: 0, visible: false },
        alternateScreen: false,
        mouseTracking: false,
        cursorKeyMode: 'normal',
      };
    }

    const result = buildDirtyUpdate({
      terminal: this.terminal,
      colors: this.colors,
      cols: this._cols,
      rows: this._rows,
      forceFull: true,
      cachedState: null,
      scrollbackCache: this.scrollbackCache,
      prevAlternateScreen: this.prevAlternateScreen,
    });

    this.cachedState = result.cachedState;
    this.prevAlternateScreen = result.modes.alternateScreen;

    if (result.cachedState) {
      return { ...result.cachedState };
    }

    return {
      cols: this._cols,
      rows: this._rows,
      cells: [],
      cursor: { x: 0, y: 0, visible: false },
      alternateScreen: false,
      mouseTracking: false,
      cursorKeyMode: 'normal',
    };
  }

  /** Get cursor position and visibility. */
  getCursor(): { x: number; y: number; visible: boolean } {
    if (this._disposed) {
      return this.cachedState?.cursor ?? { x: 0, y: 0, visible: false };
    }
    return this.terminal.getCursor();
  }

  /** Check if in alternate screen buffer. */
  isAlternateScreen(): boolean {
    if (this._disposed) return false;
    return this.terminal.isAlternateScreen();
  }

  /** Get cursor key mode (DECCKM). */
  getCursorKeyMode(): 'normal' | 'application' {
    if (this._disposed) return 'normal';
    return this.terminal.getCursorKeyMode();
  }

  /** Get kitty keyboard protocol flags (mode 2048 stack). */
  getKittyKeyboardFlags(): number {
    if (this._disposed) return 0;
    return this.terminal.getKittyKeyboardFlags();
  }

  /** Query a specific DEC private mode (e.g., 2004 for bracketed paste). */
  getMode(mode: number): boolean {
    if (this._disposed) return false;
    return this.terminal.getMode(mode);
  }

  /** Subscribe to terminal updates. Returns unsubscribe function. */
  onUpdate(callback: () => void): () => void {
    this.updateCallbacks.add(callback);
    return () => {
      this.updateCallbacks.delete(callback);
    };
  }

  /** Subscribe to mode changes. Returns unsubscribe function. */
  onModeChange(callback: (modes: TerminalModes, prevModes?: TerminalModes) => void): () => void {
    this.modeChangeCallbacks.add(callback);
    return () => {
      this.modeChangeCallbacks.delete(callback);
    };
  }

  /** Get the configured default background color. */
  getBackgroundColor(): { r: number; g: number; b: number } {
    return rgbFromPacked(this.colors.background);
  }

  /** Check for mode changes and notify subscribers. */
  private checkModeChanges(): void {
    if (this._disposed) return;

    const newModes: TerminalModes = {
      mouseTracking: this.terminal.hasMouseTracking(),
      alternateScreen: this.terminal.isAlternateScreen(),
      inBandResize: this.terminal.getMode(2048),
      cursorKeyMode: this.terminal.getCursorKeyMode(),
    };

    if (
      newModes.mouseTracking !== this.currentModes.mouseTracking ||
      newModes.alternateScreen !== this.currentModes.alternateScreen ||
      newModes.inBandResize !== this.currentModes.inBandResize ||
      newModes.cursorKeyMode !== this.currentModes.cursorKeyMode
    ) {
      const prevModes = this.currentModes;
      this.currentModes = newModes;
      for (const cb of this.modeChangeCallbacks) {
        cb(newModes, prevModes);
      }
    }
  }

  /** Create an empty dirty update for disposed state. */
  private emptyUpdate(scrollState: TerminalScrollState): DirtyTerminalUpdate {
    return {
      dirtyRows: new Map(),
      cursor: this.cachedState?.cursor ?? { x: 0, y: 0, visible: false },
      scrollState,
      cols: this._cols,
      rows: this._rows,
      isFull: false,
      alternateScreen: false,
      mouseTracking: false,
      cursorKeyMode: 'normal',
      inBandResize: false,
    };
  }
}

/** Factory function to create a configured ChoferEmulator. */
export function createEmulator(
  cols: number,
  rows: number,
  scrollbackLimit?: number,
): ChoferEmulator {
  return new ChoferEmulator(cols, rows, scrollbackLimit);
}
