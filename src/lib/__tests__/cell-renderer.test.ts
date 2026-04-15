import { describe, expect, it } from 'bun:test';
import { TextAttributes } from '@opentui/core';
import { renderRow } from '../cell-renderer';
import { BLACK, WHITE, getCachedRGBA } from '../rgba-cache';
import type { TerminalCell, TerminalCursor } from '../../terminal/types';
import type { RGBA } from '@opentui/core';

// ---------------------------------------------------------------------------
// Mock buffer
// ---------------------------------------------------------------------------

interface SetCellCall {
  x: number;
  y: number;
  char: string;
  fg: RGBA;
  bg: RGBA;
  attributes: number;
}

interface DrawCharCall {
  char: number;
  x: number;
  y: number;
  fg: RGBA;
  bg: RGBA;
  attributes: number;
}

function createMockBuffer() {
  const setCellCalls: SetCellCall[] = [];
  const drawCharCalls: DrawCharCall[] = [];

  return {
    setCellCalls,
    drawCharCalls,
    setCell(x: number, y: number, char: string, fg: RGBA, bg: RGBA, attributes?: number) {
      setCellCalls.push({ x, y, char, fg, bg, attributes: attributes ?? 0 });
    },
    drawChar(char: number, x: number, y: number, fg: RGBA, bg: RGBA, attributes?: number) {
      drawCharCalls.push({ x, y, char, fg, bg, attributes: attributes ?? 0 });
    },
  };
}

// ---------------------------------------------------------------------------
// Helper: make a TerminalCell
// ---------------------------------------------------------------------------

function makeCell(overrides: Partial<TerminalCell> = {}): TerminalCell {
  return {
    char: 'A',
    fg: { r: 255, g: 255, b: 255 },
    bg: { r: 0, g: 0, b: 0 },
    bold: false,
    italic: false,
    underline: false,
    strikethrough: false,
    inverse: false,
    blink: false,
    dim: false,
    width: 1,
    ...overrides,
  };
}

const noCursor: TerminalCursor = { x: -1, y: -1, visible: false };
const cursorAt = (x: number, y: number): TerminalCursor => ({ x, y, visible: true });

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('cell renderer - renderRow', () => {
  it('null row fills buffer with spaces + BLACK bg', () => {
    const buf = createMockBuffer();
    renderRow(buf as any, null, 0, 4, 0, 0, noCursor, true);

    expect(buf.setCellCalls).toHaveLength(4);
    for (let x = 0; x < 4; x++) {
      const call = buf.setCellCalls[x]!;
      expect(call.x).toBe(x);
      expect(call.y).toBe(0);
      expect(call.char).toBe(' ');
      expect(call.fg).toBe(BLACK);
      expect(call.bg).toBe(BLACK);
      expect(call.attributes).toBe(0);
    }
  });

  it('basic cell writes char with correct fg/bg colors', () => {
    const buf = createMockBuffer();
    const cell = makeCell({
      char: 'X',
      fg: { r: 200, g: 100, b: 50 },
      bg: { r: 10, g: 20, b: 30 },
    });
    renderRow(buf as any, [cell], 2, 1, 0, 0, noCursor, true);

    expect(buf.setCellCalls).toHaveLength(1);
    const call = buf.setCellCalls[0]!;
    expect(call.char).toBe('X');
    expect(call.fg).toBe(getCachedRGBA(200, 100, 50));
    expect(call.bg).toBe(getCachedRGBA(10, 20, 30));
  });

  it('bold/italic/underline sets correct TextAttributes bitmask', () => {
    const buf = createMockBuffer();
    const cell = makeCell({ bold: true, italic: true, underline: true });
    renderRow(buf as any, [cell], 0, 1, 0, 0, noCursor, true);

    const expected = TextAttributes.BOLD | TextAttributes.ITALIC | TextAttributes.UNDERLINE;
    expect(buf.setCellCalls[0]!.attributes).toBe(expected);
  });

  it('strikethrough sets correct TextAttributes bitmask', () => {
    const buf = createMockBuffer();
    const cell = makeCell({ strikethrough: true });
    renderRow(buf as any, [cell], 0, 1, 0, 0, noCursor, true);

    expect(buf.setCellCalls[0]!.attributes).toBe(TextAttributes.STRIKETHROUGH);
  });

  it('dim cell halves the fg RGB values', () => {
    const buf = createMockBuffer();
    const cell = makeCell({
      dim: true,
      fg: { r: 200, g: 100, b: 50 },
    });
    renderRow(buf as any, [cell], 0, 1, 0, 0, noCursor, true);

    const call = buf.setCellCalls[0]!;
    expect(call.fg).toBe(getCachedRGBA(100, 50, 25));
  });

  it('inverse cell swaps fg and bg', () => {
    const buf = createMockBuffer();
    const cell = makeCell({
      inverse: true,
      fg: { r: 200, g: 100, b: 50 },
      bg: { r: 10, g: 20, b: 30 },
    });
    renderRow(buf as any, [cell], 0, 1, 0, 0, noCursor, true);

    const call = buf.setCellCalls[0]!;
    // After inverse: fg becomes old bg, bg becomes old fg
    expect(call.fg).toBe(getCachedRGBA(10, 20, 30));
    expect(call.bg).toBe(getCachedRGBA(200, 100, 50));
  });

  it('wide character (width=2) skips the next cell position (spacer cell)', () => {
    const buf = createMockBuffer();
    const wide = makeCell({ char: '\u4e16', width: 2, bg: { r: 0, g: 0, b: 0 } });
    const normal = makeCell({ char: 'B' });
    // cols=4: wide at 0, spacer at 1 (drawChar), normal at 2, pad at 3
    renderRow(buf as any, [wide, null as any, normal], 0, 4, 0, 0, noCursor, true);

    // First cell: the wide char
    expect(buf.setCellCalls[0]!.char).toBe('\u4e16');
    // Second cell (index 1): drawChar spacer
    expect(buf.drawCharCalls).toHaveLength(1);
    expect(buf.drawCharCalls[0]!.x).toBe(1);
    expect(buf.drawCharCalls[0]!.char).toBe(0);
    // Third cell: normal 'B'
    expect(buf.setCellCalls[1]!.char).toBe('B');
    expect(buf.setCellCalls[1]!.x).toBe(2);
  });

  it('cursor rendered as reverse video at cursor position when isAtBottom', () => {
    const buf = createMockBuffer();
    const cell = makeCell({
      fg: { r: 200, g: 100, b: 50 },
      bg: { r: 10, g: 20, b: 30 },
    });
    const cursor = cursorAt(0, 0);
    renderRow(buf as any, [cell], 0, 1, 0, 0, cursor, true);

    const call = buf.setCellCalls[0]!;
    // Cursor swaps: fg becomes resolved bg, bg becomes WHITE
    expect(call.fg).toBe(getCachedRGBA(10, 20, 30));
    expect(call.bg).toBe(WHITE);
  });

  it('does NOT render cursor when scrolled back (isAtBottom=false)', () => {
    const buf = createMockBuffer();
    const cell = makeCell({
      fg: { r: 200, g: 100, b: 50 },
      bg: { r: 10, g: 20, b: 30 },
    });
    const cursor = cursorAt(0, 0);
    renderRow(buf as any, [cell], 0, 1, 0, 0, cursor, false);

    const call = buf.setCellCalls[0]!;
    // No cursor: colors are normal (fg=white equiv, bg=black equiv)
    expect(call.fg).toBe(getCachedRGBA(200, 100, 50));
    expect(call.bg).toBe(getCachedRGBA(10, 20, 30));
  });

  it('handles empty char by rendering space', () => {
    const buf = createMockBuffer();
    const cell = makeCell({ char: '' });
    renderRow(buf as any, [cell], 0, 1, 0, 0, noCursor, true);

    expect(buf.setCellCalls[0]!.char).toBe(' ');
  });
});
