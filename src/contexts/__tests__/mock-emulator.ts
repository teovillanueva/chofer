import type { ITerminalEmulator } from '../../terminal/emulator-interface';
import type {
  TerminalScrollState,
  TerminalState,
  DirtyTerminalUpdate,
  TerminalCell,
  TerminalModes,
} from '../../terminal/types';

export interface MockEmulator extends ITerminalEmulator {
  /** Trigger all registered onUpdate callbacks (simulates PTY data arriving) */
  triggerUpdate(): void;
  /** Get the number of registered onUpdate listeners (for leak detection) */
  listenerCount(): number;
  /** Set the scrollback length for testing scroll behavior */
  setScrollbackLength(length: number): void;
}

export function createMockEmulator(cols = 80, rows = 24): MockEmulator {
  const updateCallbacks: Array<() => void> = [];
  let disposed = false;
  let scrollbackLength = 0;

  return {
    get cols() {
      return cols;
    },
    get rows() {
      return rows;
    },
    get isDisposed() {
      return disposed;
    },

    write(_data: string | Uint8Array): void {
      // no-op
    },

    resize(_cols: number, _rows: number): void {
      // no-op
    },

    markFullDirty(): void {
      // no-op
    },

    reset(): void {
      // no-op
    },

    dispose(): void {
      disposed = true;
    },

    getScrollbackLength(): number {
      return scrollbackLength;
    },

    getScrollbackLine(_offset: number): TerminalCell[] | null {
      return null;
    },

    getDirtyUpdate(scrollState: TerminalScrollState): DirtyTerminalUpdate {
      return {
        dirtyRows: new Map(),
        cursor: { x: 0, y: 0, visible: true },
        scrollState: { ...scrollState },
        cols,
        rows,
        isFull: false,
        alternateScreen: false,
        mouseTracking: false,
        cursorKeyMode: 'normal',
        inBandResize: false,
      };
    },

    getTerminalState(): TerminalState {
      return {
        cols,
        rows,
        cells: [],
        cursor: { x: 0, y: 0, visible: true },
        alternateScreen: false,
        mouseTracking: false,
        cursorKeyMode: 'normal',
      };
    },

    getCursor(): { x: number; y: number; visible: boolean } {
      return { x: 0, y: 0, visible: true };
    },

    isAlternateScreen(): boolean {
      return false;
    },

    getCursorKeyMode(): 'normal' | 'application' {
      return 'normal';
    },

    getKittyKeyboardFlags(): number {
      return 0;
    },

    getMode(_mode: number): boolean {
      return false;
    },

    onUpdate(callback: () => void): () => void {
      updateCallbacks.push(callback);
      return () => {
        const idx = updateCallbacks.indexOf(callback);
        if (idx !== -1) updateCallbacks.splice(idx, 1);
      };
    },

    onModeChange(
      _callback: (modes: TerminalModes, prevModes?: TerminalModes) => void,
    ): () => void {
      return () => {};
    },

    getBackgroundColor(): { r: number; g: number; b: number } {
      return { r: 0, g: 0, b: 0 };
    },

    // MockEmulator-specific methods
    triggerUpdate(): void {
      for (const cb of [...updateCallbacks]) {
        cb();
      }
    },

    listenerCount(): number {
      return updateCallbacks.length;
    },

    setScrollbackLength(length: number): void {
      scrollbackLength = length;
    },
  };
}
