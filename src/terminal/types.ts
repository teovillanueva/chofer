/**
 * Terminal type system for Chofer.
 *
 * Defines the core types used throughout the terminal emulation layer:
 * TerminalCell for rendered output, GhosttyCell for native FFI data,
 * and various state types for dirty tracking and scrollback.
 */

/** Size of a single GhosttyCell in the native binary format (bytes). */
export const CELL_SIZE = 16;

/** Bitmask flags for cell text attributes in the native GhosttyCell format. */
export const enum CellFlags {
  BOLD = 1 << 0,
  ITALIC = 1 << 1,
  UNDERLINE = 1 << 2,
  STRIKETHROUGH = 1 << 3,
  INVERSE = 1 << 4,
  INVISIBLE = 1 << 5,
  BLINK = 1 << 6,
  FAINT = 1 << 7,
}

/** Native render state dirty tracking result. */
export const enum DirtyState {
  NONE = 0,
  PARTIAL = 1,
  FULL = 2,
}

/** RGB color triplet. */
export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** A single rendered terminal cell with resolved colors and attributes. */
export interface TerminalCell {
  char: string;
  fg: RGB;
  bg: RGB;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  inverse: boolean;
  blink: boolean;
  dim: boolean;
  width: 1 | 2;
  hyperlinkId?: number;
}

/** Terminal cursor position and visibility. */
export interface TerminalCursor {
  x: number;
  y: number;
  visible: boolean;
}

/** Full terminal viewport state. */
export interface TerminalState {
  cols: number;
  rows: number;
  cells: TerminalCell[][];
  cursor: TerminalCursor;
  alternateScreen: boolean;
  mouseTracking: boolean;
  cursorKeyMode: 'normal' | 'application';
}

/** Scroll position and buffer state. */
export interface TerminalScrollState {
  viewportOffset: number;
  scrollbackLength: number;
  isAtBottom: boolean;
  isAtScrollbackLimit?: boolean;
}

/** Incremental terminal update containing only changed rows. */
export interface DirtyTerminalUpdate {
  dirtyRows: Map<number, TerminalCell[]>;
  cursor: TerminalCursor;
  scrollState: TerminalScrollState;
  cols: number;
  rows: number;
  isFull: boolean;
  fullState?: TerminalState;
  alternateScreen: boolean;
  mouseTracking: boolean;
  cursorKeyMode: 'normal' | 'application';
  inBandResize: boolean;
}

/** Terminal mode flags communicated from emulator to UI. */
export interface TerminalModes {
  mouseTracking: boolean;
  alternateScreen: boolean;
  inBandResize: boolean;
  cursorKeyMode: 'normal' | 'application';
}

/** Raw native cell as read from the libghostty-vt binary buffer. */
export interface GhosttyCell {
  codepoint: number;
  fg_r: number;
  fg_g: number;
  fg_b: number;
  bg_r: number;
  bg_g: number;
  bg_b: number;
  flags: number;
  width: number;
  hyperlink_id: number;
  grapheme_len: number;
}
