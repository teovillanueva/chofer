/**
 * ITerminalEmulator -- v1 interface for terminal emulator implementations.
 *
 * Abstracts the native libghostty-vt backend so higher layers
 * (contexts, UI) are decoupled from the concrete emulator.
 */

import type {
  TerminalCell,
  TerminalState,
  TerminalScrollState,
  DirtyTerminalUpdate,
  TerminalModes,
  RGB,
} from './types.ts';

/** v1 terminal emulator interface. */
export interface ITerminalEmulator {
  /** Current terminal width in columns. */
  readonly cols: number;

  /** Current terminal height in rows. */
  readonly rows: number;

  /** Whether the emulator has been disposed. */
  readonly isDisposed: boolean;

  /** Write data to terminal (parses VT sequences). */
  write(data: string | Uint8Array): void;

  /** Resize terminal dimensions. */
  resize(cols: number, rows: number): void;

  /** Reset the emulator to a clean state. */
  reset(): void;

  /** Free all resources. After this the emulator must not be used. */
  dispose(): void;

  /** Get the total number of lines in the scrollback buffer. */
  getScrollbackLength(): number;

  /** Get a line from the scrollback buffer (0 = oldest). */
  getScrollbackLine(offset: number): TerminalCell[] | null;

  /** Get incremental dirty update (only changed rows). */
  getDirtyUpdate(scrollState: TerminalScrollState): DirtyTerminalUpdate;

  /** Force next getDirtyUpdate to return a full update (e.g. after switching views). */
  markFullDirty(): void;

  /** Get full terminal state (forces complete rebuild). */
  getTerminalState(): TerminalState;

  /** Get cursor position and visibility. */
  getCursor(): { x: number; y: number; visible: boolean };

  /** Check if in alternate screen buffer. */
  isAlternateScreen(): boolean;

  /** Get cursor key mode (DECCKM - DEC mode 1). */
  getCursorKeyMode(): 'normal' | 'application';

  /** Get kitty keyboard protocol flags (mode 2048 stack). */
  getKittyKeyboardFlags(): number;

  /** Query a specific DEC private mode (e.g., 2004 for bracketed paste). */
  getMode(mode: number): boolean;

  /** Subscribe to terminal state updates (fires after write completes). */
  onUpdate(callback: () => void): () => void;

  /** Subscribe to terminal mode changes (DECSET/DECRST). */
  onModeChange(callback: (modes: TerminalModes, prevModes?: TerminalModes) => void): () => void;

  /** Get the configured default background color (from host terminal detection). */
  getBackgroundColor(): RGB;
}
