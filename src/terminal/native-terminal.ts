/**
 * GhosttyVtTerminal -- low-level 1:1 FFI wrapper for libghostty-vt.
 *
 * Provides a typed TypeScript API over the raw native terminal handle.
 * Uses a pre-allocated cell pool for zero-allocation viewport reads.
 */

import { ghostty } from './ffi.ts';
import { CELL_SIZE, DirtyState } from './types.ts';
import type { GhosttyCell } from './types.ts';
import { parseCellsFromBuffer } from './cell-converter.ts';

function toBuffer(data: Uint8Array): Buffer {
  return Buffer.isBuffer(data)
    ? data
    : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
}

export class GhosttyVtTerminal {
  private handle: ReturnType<typeof ghostty.symbols.ghostty_terminal_new>;
  private _cols: number;
  private _rows: number;
  private _disposed = false;
  private viewportBuffer: Buffer | null = null;
  private cellPool: GhosttyCell[] = [];
  private lineBuffer: Buffer | null = null;
  private encoder = new TextEncoder();

  constructor(cols: number, rows: number) {
    this._cols = cols;
    this._rows = rows;

    const handle = ghostty.symbols.ghostty_terminal_new(cols, rows);
    if (!handle) {
      throw new Error('Failed to create ghostty-vt terminal');
    }
    this.handle = handle;
    this.initCellPool();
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

  /** Write data to the terminal (parses VT sequences). */
  write(data: string | Uint8Array): void {
    if (this._disposed) return;
    const bytes = typeof data === 'string' ? this.encoder.encode(data) : data;
    if (bytes.length === 0) return;
    const buffer = toBuffer(bytes);
    ghostty.symbols.ghostty_terminal_write(this.handle, buffer, buffer.byteLength);
  }

  /** Resize terminal dimensions. Reinitializes cell pool if dimensions changed. */
  resize(cols: number, rows: number): void {
    if (this._disposed) return;
    if (cols === this._cols && rows === this._rows) return;
    this._cols = cols;
    this._rows = rows;
    ghostty.symbols.ghostty_terminal_resize(this.handle, cols, rows);
    this.viewportBuffer = null;
    this.lineBuffer = null;
    this.initCellPool();
  }

  /** Query render state for dirty tracking. Returns DirtyState enum. */
  update(): DirtyState {
    if (this._disposed) return DirtyState.NONE;
    return ghostty.symbols.ghostty_render_state_update(this.handle) as DirtyState;
  }

  /** Get cursor position and visibility from render state. */
  getCursor(): { x: number; y: number; visible: boolean } {
    if (this._disposed) return { x: 0, y: 0, visible: false };
    return {
      x: ghostty.symbols.ghostty_render_state_get_cursor_x(this.handle),
      y: ghostty.symbols.ghostty_render_state_get_cursor_y(this.handle),
      visible: ghostty.symbols.ghostty_render_state_get_cursor_visible(this.handle),
    };
  }

  /** Check if a specific viewport row is dirty. */
  isRowDirty(y: number): boolean {
    if (this._disposed) return false;
    return ghostty.symbols.ghostty_render_state_is_row_dirty(this.handle, y);
  }

  /** Mark all rows as clean after reading. */
  markClean(): void {
    if (this._disposed) return;
    ghostty.symbols.ghostty_render_state_mark_clean(this.handle);
  }

  /** Get the full viewport as parsed GhosttyCell array. Uses cell pool. */
  getViewport(): GhosttyCell[] {
    if (this._disposed) return this.cellPool;
    const totalCells = this._cols * this._rows;
    const neededSize = totalCells * CELL_SIZE;

    if (!this.viewportBuffer || this.viewportBuffer.byteLength < neededSize) {
      this.viewportBuffer = Buffer.alloc(neededSize);
    }

    const count = ghostty.symbols.ghostty_render_state_get_viewport(
      this.handle,
      this.viewportBuffer,
      totalCells,
    );

    if (count < 0) return this.cellPool;

    parseCellsFromBuffer(this.viewportBuffer, count, this.cellPool);
    return this.cellPool;
  }

  /** Get total scrollback line count. */
  getScrollbackLength(): number {
    if (this._disposed) return 0;
    return ghostty.symbols.ghostty_terminal_get_scrollback_length(this.handle);
  }

  /** Get a single scrollback line (newly allocated cells). */
  getScrollbackLine(offset: number): GhosttyCell[] | null {
    if (this._disposed) return null;
    const neededSize = this._cols * CELL_SIZE;
    if (!this.lineBuffer || this.lineBuffer.byteLength < neededSize) {
      this.lineBuffer = Buffer.alloc(neededSize);
    }

    const count = ghostty.symbols.ghostty_terminal_get_scrollback_line(
      this.handle,
      offset,
      this.lineBuffer,
      this._cols,
    );

    if (count < 0) return null;
    return this.parseCells(this.lineBuffer, count);
  }

  /** Trim oldest scrollback lines. */
  trimScrollback(lines: number): void {
    if (this._disposed || lines <= 0) return;
    ghostty.symbols.ghostty_terminal_trim_scrollback(this.handle, lines);
  }

  /** Check if terminal is in alternate screen buffer. */
  isAlternateScreen(): boolean {
    if (this._disposed) return false;
    return ghostty.symbols.ghostty_terminal_is_alternate_screen(this.handle);
  }

  /** Check if mouse tracking is enabled. */
  hasMouseTracking(): boolean {
    if (this._disposed) return false;
    return ghostty.symbols.ghostty_terminal_has_mouse_tracking(this.handle);
  }

  /** Query a DEC private mode. */
  getMode(mode: number, isAnsi = false): boolean {
    if (this._disposed) return false;
    return ghostty.symbols.ghostty_terminal_get_mode(this.handle, mode, isAnsi);
  }

  /** Get kitty keyboard protocol flags (mode 2048 stack). */
  getKittyKeyboardFlags(): number {
    if (this._disposed) return 0;
    return ghostty.symbols.ghostty_terminal_get_kitty_keyboard_flags(this.handle);
  }

  /** Get cursor key mode (DECCKM - DEC mode 1). */
  getCursorKeyMode(): 'normal' | 'application' {
    if (this._disposed) return 'normal';
    // DEC mode 1 = DECCKM (cursor keys)
    return this.getMode(1) ? 'application' : 'normal';
  }

  /** Get render state foreground color as 0xRRGGBB. */
  getFgColor(): number {
    if (this._disposed) return 0xffffff;
    return ghostty.symbols.ghostty_render_state_get_fg_color(this.handle);
  }

  /** Get render state background color as 0xRRGGBB. */
  getBgColor(): number {
    if (this._disposed) return 0x000000;
    return ghostty.symbols.ghostty_render_state_get_bg_color(this.handle);
  }

  /** Get a multi-codepoint grapheme cluster for a viewport cell. */
  getGrapheme(row: number, col: number): string {
    if (this._disposed) return '';
    const buffer = Buffer.alloc(64);
    const len = ghostty.symbols.ghostty_render_state_get_grapheme(
      this.handle,
      row,
      col,
      buffer,
      buffer.byteLength,
    );
    if (len <= 0) return '';
    return buffer.subarray(0, len).toString('utf8');
  }

  /** Get a multi-codepoint grapheme cluster for a scrollback cell. */
  getScrollbackGrapheme(offset: number, col: number): string {
    if (this._disposed) return '';
    const buffer = Buffer.alloc(64);
    const len = ghostty.symbols.ghostty_terminal_get_scrollback_grapheme(
      this.handle,
      offset,
      col,
      buffer,
      buffer.byteLength,
    );
    if (len <= 0) return '';
    return buffer.subarray(0, len).toString('utf8');
  }

  /** Free all native resources. */
  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    ghostty.symbols.ghostty_terminal_free(this.handle);
    this.viewportBuffer = null;
    this.lineBuffer = null;
    this.cellPool = [];
  }

  /** Pre-allocate the cell pool for zero-allocation viewport reads. */
  private initCellPool(): void {
    const totalCells = this._cols * this._rows;
    this.cellPool = [];
    for (let i = 0; i < totalCells; i++) {
      this.cellPool.push({
        codepoint: 0,
        fg_r: 0, fg_g: 0, fg_b: 0,
        bg_r: 0, bg_g: 0, bg_b: 0,
        flags: 0,
        width: 1,
        hyperlink_id: 0,
        grapheme_len: 0,
      });
    }
  }

  /** Parse binary buffer into newly-allocated cell array. */
  private parseCells(buffer: Buffer, count: number): GhosttyCell[] {
    const view = new DataView(buffer.buffer, buffer.byteOffset, count * CELL_SIZE);
    const cells: GhosttyCell[] = [];
    for (let i = 0; i < count; i++) {
      const offset = i * CELL_SIZE;
      cells.push({
        codepoint: view.getUint32(offset, true),
        fg_r: buffer[offset + 4]!,
        fg_g: buffer[offset + 5]!,
        fg_b: buffer[offset + 6]!,
        bg_r: buffer[offset + 7]!,
        bg_g: buffer[offset + 8]!,
        bg_b: buffer[offset + 9]!,
        flags: buffer[offset + 10]!,
        width: buffer[offset + 11]!,
        hyperlink_id: view.getUint16(offset + 12, true),
        grapheme_len: buffer[offset + 14]!,
      });
    }
    return cells;
  }
}
