import { describe, test, expect } from 'bun:test';
import { convertCell, convertLine, parseCellsFromBuffer } from './cell-converter.ts';
import { CellFlags, CELL_SIZE } from './types.ts';
import type { GhosttyCell } from './types.ts';
import { getDefaultColors } from './terminal-colors.ts';

function makeCell(overrides: Partial<GhosttyCell> = {}): GhosttyCell {
  return {
    codepoint: 0,
    fg_r: 0, fg_g: 0, fg_b: 0,
    bg_r: 0, bg_g: 0, bg_b: 0,
    flags: 0,
    width: 1,
    hyperlink_id: 0,
    grapheme_len: 0,
    ...overrides,
  };
}

describe('cell-converter', () => {
  const colors = getDefaultColors();

  describe('convertCell', () => {
    test('converts GhosttyCell with basic ASCII codepoint to TerminalCell', () => {
      const cell = makeCell({ codepoint: 65, fg_r: 200, fg_g: 100, fg_b: 50 }); // 'A'
      const result = convertCell(cell, colors);
      expect(result.char).toBe('A');
      expect(result.fg).toEqual({ r: 200, g: 100, b: 50 });
      expect(result.width).toBe(1);
    });

    test('maps CellFlags bitmask to boolean attributes correctly', () => {
      const cell = makeCell({
        codepoint: 66,
        fg_r: 255, fg_g: 255, fg_b: 255,
        flags: CellFlags.BOLD | CellFlags.ITALIC | CellFlags.UNDERLINE,
      });
      const result = convertCell(cell, colors);
      expect(result.bold).toBe(true);
      expect(result.italic).toBe(true);
      expect(result.underline).toBe(true);
      expect(result.strikethrough).toBe(false);
      expect(result.inverse).toBe(false);
      expect(result.blink).toBe(false);
      expect(result.dim).toBe(false);
    });

    test('uses default colors when fg/bg are all zeros', () => {
      const cell = makeCell({ codepoint: 67 }); // all colors 0
      const result = convertCell(cell, colors);
      // Default foreground is 0xFFFFFF -> r:255, g:255, b:255
      expect(result.fg).toEqual({ r: 255, g: 255, b: 255 });
      // Default background is 0x000000 -> r:0, g:0, b:0
      expect(result.bg).toEqual({ r: 0, g: 0, b: 0 });
    });

    test('handles width=0 spacer cells as space with width 1', () => {
      const cell = makeCell({ codepoint: 0x4e2d, width: 0, fg_r: 100, fg_g: 100, fg_b: 100 });
      const result = convertCell(cell, colors);
      expect(result.char).toBe(' ');
      expect(result.width).toBe(1);
      expect(result.bold).toBe(false);
    });

    test('handles wide characters with width=2', () => {
      const cell = makeCell({ codepoint: 0x4e2d, width: 2, fg_r: 10, fg_g: 20, fg_b: 30 }); // CJK char
      const result = convertCell(cell, colors);
      expect(result.char).toBe(String.fromCodePoint(0x4e2d));
      expect(result.width).toBe(2);
    });
  });

  describe('convertLine', () => {
    test('converts a full row of cells to TerminalCell array', () => {
      const cells: GhosttyCell[] = [
        makeCell({ codepoint: 72, fg_r: 255, fg_g: 0, fg_b: 0 }), // 'H'
        makeCell({ codepoint: 105, fg_r: 0, fg_g: 255, fg_b: 0 }), // 'i'
      ];
      const row = convertLine(cells, 4, colors);
      expect(row.length).toBe(4);
      expect(row[0]!.char).toBe('H');
      expect(row[1]!.char).toBe('i');
      // Remaining cells filled with default
      expect(row[2]!.char).toBe(' ');
      expect(row[3]!.char).toBe(' ');
    });

    test('resolves grapheme clusters for cells with grapheme_len > 0', () => {
      const cells: GhosttyCell[] = [
        makeCell({ codepoint: 0x1f600, grapheme_len: 2, fg_r: 255, fg_g: 255, fg_b: 255 }),
      ];
      const row = convertLine(cells, 2, colors, (col) => {
        if (col === 0) return '\u{1f600}\u{200d}';
        return null;
      });
      expect(row[0]!.char).toBe('\u{1f600}\u{200d}');
    });
  });

  describe('parseCellsFromBuffer', () => {
    test('parses 16-byte binary cell data with correct endianness', () => {
      const buffer = Buffer.alloc(CELL_SIZE);
      const view = new DataView(buffer.buffer, buffer.byteOffset, CELL_SIZE);

      // codepoint = 65 (u32 LE)
      view.setUint32(0, 65, true);
      // fg = (200, 100, 50)
      buffer[4] = 200;
      buffer[5] = 100;
      buffer[6] = 50;
      // bg = (10, 20, 30)
      buffer[7] = 10;
      buffer[8] = 20;
      buffer[9] = 30;
      // flags = BOLD | ITALIC
      buffer[10] = CellFlags.BOLD | CellFlags.ITALIC;
      // width = 1
      buffer[11] = 1;
      // hyperlink_id = 42 (u16 LE)
      view.setUint16(12, 42, true);
      // grapheme_len = 0
      buffer[14] = 0;

      const cellPool: GhosttyCell[] = [makeCell()];
      parseCellsFromBuffer(buffer, 1, cellPool);

      expect(cellPool[0]!.codepoint).toBe(65);
      expect(cellPool[0]!.fg_r).toBe(200);
      expect(cellPool[0]!.fg_g).toBe(100);
      expect(cellPool[0]!.fg_b).toBe(50);
      expect(cellPool[0]!.bg_r).toBe(10);
      expect(cellPool[0]!.bg_g).toBe(20);
      expect(cellPool[0]!.bg_b).toBe(30);
      expect(cellPool[0]!.flags).toBe(CellFlags.BOLD | CellFlags.ITALIC);
      expect(cellPool[0]!.width).toBe(1);
      expect(cellPool[0]!.hyperlink_id).toBe(42);
      expect(cellPool[0]!.grapheme_len).toBe(0);
    });

    test('mutates cell pool in place without allocation', () => {
      const buffer = Buffer.alloc(CELL_SIZE * 2);
      const view = new DataView(buffer.buffer, buffer.byteOffset, CELL_SIZE * 2);

      // Cell 0: codepoint=72
      view.setUint32(0, 72, true);
      buffer[11] = 1;

      // Cell 1: codepoint=73
      view.setUint32(CELL_SIZE, 73, true);
      buffer[CELL_SIZE + 11] = 1;

      const cell0 = makeCell();
      const cell1 = makeCell();
      const cellPool = [cell0, cell1];

      parseCellsFromBuffer(buffer, 2, cellPool);

      // Same object references (mutated in place)
      expect(cellPool[0]).toBe(cell0);
      expect(cellPool[1]).toBe(cell1);
      expect(cell0.codepoint).toBe(72);
      expect(cell1.codepoint).toBe(73);
    });
  });
});
