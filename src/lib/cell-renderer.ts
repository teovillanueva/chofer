/**
 * Row-level terminal cell rendering to OptimizedBuffer.
 *
 * Renders a single row of TerminalCell data into an OpenTUI OptimizedBuffer,
 * handling colors, text attributes, dim, inverse, and wide characters.
 */

import type { OptimizedBuffer, RGBA } from '@opentui/core';
import { TextAttributes } from '@opentui/core';
import type { TerminalCell, TerminalCursor } from '../terminal/types';
import { getCachedRGBA, BLACK } from './rgba-cache';

/**
 * Render a single row of terminal cells into the buffer.
 *
 * @param buffer - The OptimizedBuffer to write cells into
 * @param row - Array of TerminalCell for this row, or null for an empty row
 * @param rowIndex - The row's y-index in terminal coordinates
 * @param cols - Number of columns to render
 * @param offsetX - X offset in buffer coordinates
 * @param offsetY - Y offset in buffer coordinates
 * @param cursor - Cursor position and visibility
 * @param isAtBottom - Whether the viewport is at the bottom (cursor only shown when true)
 * @param emptyBg - Background color for empty/null cells (defaults to BLACK)
 */
export function renderRow(
  buffer: OptimizedBuffer,
  row: TerminalCell[] | null,
  rowIndex: number,
  cols: number,
  offsetX: number,
  offsetY: number,
  cursor: TerminalCursor,
  isAtBottom: boolean,
  emptyBg?: RGBA,
): void {
  const bgFill = emptyBg ?? BLACK;
  let prevCellWasWide = false;
  let prevBg = bgFill;

  for (let x = 0; x < cols; x++) {
    const cell = row?.[x] ?? null;

    // Null cell: render empty space with default background
    if (!cell) {
      // Spacer cell after wide character
      if (prevCellWasWide) {
        buffer.drawChar(0, x + offsetX, rowIndex + offsetY, prevBg, prevBg, 0);
        prevCellWasWide = false;
        continue;
      }
      buffer.setCell(x + offsetX, rowIndex + offsetY, ' ', bgFill, bgFill, 0);
      prevCellWasWide = false;
      continue;
    }

    // Skip spacer cell after wide character
    if (prevCellWasWide) {
      buffer.drawChar(0, x + offsetX, rowIndex + offsetY, prevBg, prevBg, 0);
      prevCellWasWide = false;
      continue;
    }

    // Resolve colors
    let fgR = cell.fg.r;
    let fgG = cell.fg.g;
    let fgB = cell.fg.b;
    let bgR = cell.bg.r;
    let bgG = cell.bg.g;
    let bgB = cell.bg.b;

    // Apply dim: halve fg RGB values
    if (cell.dim) {
      fgR = Math.floor(fgR * 0.5);
      fgG = Math.floor(fgG * 0.5);
      fgB = Math.floor(fgB * 0.5);
    }

    // Apply inverse: swap fg and bg
    if (cell.inverse) {
      [fgR, bgR] = [bgR, fgR];
      [fgG, bgG] = [bgG, fgG];
      [fgB, bgB] = [bgB, fgB];
    }

    const fg = getCachedRGBA(fgR, fgG, fgB);
    const bg = getCachedRGBA(bgR, bgG, bgB);

    // Build text attributes bitmask
    let attributes = 0;
    if (cell.bold) attributes |= TextAttributes.BOLD;
    if (cell.italic) attributes |= TextAttributes.ITALIC;
    if (cell.underline) attributes |= TextAttributes.UNDERLINE;
    if (cell.strikethrough) attributes |= TextAttributes.STRIKETHROUGH;

    // Write cell to buffer
    buffer.setCell(
      x + offsetX,
      rowIndex + offsetY,
      cell.char || ' ',
      fg,
      bg,
      attributes,
    );

    // Track wide character state for next iteration
    prevBg = bg;
    prevCellWasWide = cell.width === 2;
  }
}
