/**
 * Cell conversion: GhosttyCell binary data -> TerminalCell.
 *
 * Converts the native 16-byte cell format into our internal
 * TerminalCell representation with resolved colors and attributes.
 */

import { CellFlags, CELL_SIZE } from './types.ts';
import type { GhosttyCell, TerminalCell, RGB } from './types.ts';
import type { TerminalColors } from './terminal-colors.ts';
import { rgbFromPacked } from './terminal-colors.ts';

/** Safely build an RGB value, coercing NaN/undefined to 0. */
function safeRgb(r: number, g: number, b: number): RGB {
  return {
    r: typeof r === 'number' && !Number.isNaN(r) ? r : 0,
    g: typeof g === 'number' && !Number.isNaN(g) ? g : 0,
    b: typeof b === 'number' && !Number.isNaN(b) ? b : 0,
  };
}

/** Check if an RGB triplet is all zeros (meaning "use default"). */
function isZeroColor(r: number, g: number, b: number): boolean {
  return r === 0 && g === 0 && b === 0;
}

/**
 * Convert a single GhosttyCell to TerminalCell.
 *
 * Handles: default color resolution, width=0 spacer cells,
 * flag bitmask decoding, and basic codepoint-to-char conversion.
 */
export function convertCell(cell: GhosttyCell, colors: TerminalColors): TerminalCell {
  const fgRaw = safeRgb(cell.fg_r, cell.fg_g, cell.fg_b);
  const bgRaw = safeRgb(cell.bg_r, cell.bg_g, cell.bg_b);

  // Use default colors when native reports all zeros
  const fg = isZeroColor(cell.fg_r, cell.fg_g, cell.fg_b)
    ? rgbFromPacked(colors.foreground)
    : fgRaw;
  const bg = isZeroColor(cell.bg_r, cell.bg_g, cell.bg_b)
    ? rgbFromPacked(colors.background)
    : bgRaw;

  // Width=0 cells are spacer/continuation cells for wide characters
  if (cell.width === 0) {
    return {
      char: ' ',
      fg,
      bg,
      bold: false,
      italic: false,
      underline: false,
      strikethrough: false,
      inverse: false,
      blink: false,
      dim: false,
      width: 1,
    };
  }

  // INVISIBLE flag: render as space but keep colors
  const isInvisible = (cell.flags & CellFlags.INVISIBLE) !== 0;
  const char = isInvisible
    ? ' '
    : String.fromCodePoint(cell.codepoint || 32);

  return {
    char,
    fg,
    bg,
    bold: (cell.flags & CellFlags.BOLD) !== 0,
    italic: (cell.flags & CellFlags.ITALIC) !== 0,
    underline: (cell.flags & CellFlags.UNDERLINE) !== 0,
    strikethrough: (cell.flags & CellFlags.STRIKETHROUGH) !== 0,
    inverse: (cell.flags & CellFlags.INVERSE) !== 0,
    blink: (cell.flags & CellFlags.BLINK) !== 0,
    dim: (cell.flags & CellFlags.FAINT) !== 0,
    width: cell.width as 1 | 2,
    hyperlinkId: cell.hyperlink_id || undefined,
  };
}

/**
 * Convert a full row of GhosttyCell to TerminalCell array.
 *
 * Fills remaining columns with default-colored spaces if the
 * native row is shorter than the terminal width.
 *
 * @param graphemeResolver Optional callback to resolve multi-codepoint
 *   grapheme clusters for cells where grapheme_len > 0.
 */
export function convertLine(
  cells: GhosttyCell[],
  cols: number,
  colors: TerminalColors,
  graphemeResolver?: (col: number) => string | null,
): TerminalCell[] {
  const row: TerminalCell[] = [];
  const lineLength = Math.min(cells.length, cols);

  for (let x = 0; x < lineLength; x++) {
    const cell = cells[x]!;
    const converted = convertCell(cell, colors);

    // Resolve grapheme cluster if the cell has one
    if (cell.grapheme_len > 0 && graphemeResolver) {
      const grapheme = graphemeResolver(x);
      if (grapheme) {
        converted.char = grapheme;
      }
    }

    row.push(converted);
  }

  // Fill remaining columns with default background
  if (lineLength < cols) {
    const fg = rgbFromPacked(colors.foreground);
    const bg = rgbFromPacked(colors.background);

    for (let x = lineLength; x < cols; x++) {
      row.push({
        char: ' ',
        fg,
        bg,
        bold: false,
        italic: false,
        underline: false,
        strikethrough: false,
        inverse: false,
        blink: false,
        dim: false,
        width: 1,
      });
    }
  }

  return row;
}

/**
 * Parse binary cell buffer into a cell pool in place (zero allocation).
 *
 * Each cell is 16 bytes in little-endian format:
 *   bytes 0-3: codepoint (u32 LE)
 *   bytes 4-6: fg_r, fg_g, fg_b
 *   bytes 7-9: bg_r, bg_g, bg_b
 *   byte 10:   flags
 *   byte 11:   width
 *   bytes 12-13: hyperlink_id (u16 LE)
 *   byte 14:   grapheme_len
 *   byte 15:   _pad
 */
export function parseCellsFromBuffer(
  buffer: Buffer,
  count: number,
  cellPool: GhosttyCell[],
): void {
  const view = new DataView(buffer.buffer, buffer.byteOffset, count * CELL_SIZE);
  for (let i = 0; i < count; i++) {
    const offset = i * CELL_SIZE;
    const cell = cellPool[i];
    if (!cell) continue;
    cell.codepoint = view.getUint32(offset, true);
    cell.fg_r = buffer[offset + 4]!;
    cell.fg_g = buffer[offset + 5]!;
    cell.fg_b = buffer[offset + 6]!;
    cell.bg_r = buffer[offset + 7]!;
    cell.bg_g = buffer[offset + 8]!;
    cell.bg_b = buffer[offset + 9]!;
    cell.flags = buffer[offset + 10]!;
    cell.width = buffer[offset + 11]!;
    cell.hyperlink_id = view.getUint16(offset + 12, true);
    cell.grapheme_len = buffer[offset + 14]!;
  }
}
