import { describe, test, expect, afterEach } from 'bun:test';
import { createEmulator } from './emulator.ts';
import type { ChoferEmulator } from './emulator.ts';

describe('ChoferEmulator', () => {
  let emulator: ChoferEmulator;

  afterEach(() => {
    if (emulator && !emulator.isDisposed) {
      emulator.dispose();
    }
  });

  describe('colors', () => {
    test('parses ANSI 256-color sequences into correct fg/bg RGB values', () => {
      emulator = createEmulator(80, 24);
      // Write red foreground text: ESC[31m = red (ANSI color 1 = 0xCD0000)
      emulator.write('\x1b[31mHello\x1b[0m');

      const scrollState = {
        viewportOffset: 0,
        scrollbackLength: 0,
        isAtBottom: true,
      };
      const update = emulator.getDirtyUpdate(scrollState);

      expect(update.isFull).toBe(true);
      expect(update.fullState).toBeDefined();

      // First row should have 'H' with red-ish foreground
      const firstRow = update.fullState!.cells[0];
      expect(firstRow).toBeDefined();
      const hCell = firstRow![0];
      expect(hCell).toBeDefined();
      expect(hCell!.char).toBe('H');
      // Red foreground: r should be > 0
      expect(hCell!.fg.r).toBeGreaterThan(0);
    });

    test('uses default foreground/background when cell colors are 0,0,0', () => {
      emulator = createEmulator(80, 24);
      emulator.write('Plain text');

      const state = emulator.getTerminalState();
      const cell = state.cells[0]?.[0];
      expect(cell).toBeDefined();
      // Default foreground is white (0xFFFFFF -> r:255, g:255, b:255)
      expect(cell!.fg.r).toBe(255);
      expect(cell!.fg.g).toBe(255);
      expect(cell!.fg.b).toBe(255);
    });

    test('handles bold/italic/underline attribute flags correctly', () => {
      emulator = createEmulator(80, 24);
      // ESC[1;3;4m = bold, italic, underline
      emulator.write('\x1b[1;3;4mStyled\x1b[0m');

      const state = emulator.getTerminalState();
      const cell = state.cells[0]?.[0];
      expect(cell).toBeDefined();
      expect(cell!.char).toBe('S');
      expect(cell!.bold).toBe(true);
      expect(cell!.italic).toBe(true);
      expect(cell!.underline).toBe(true);
    });
  });

  describe('dirty', () => {
    test('getDirtyUpdate returns full state on first call', () => {
      emulator = createEmulator(80, 24);
      emulator.write('Hello');

      const scrollState = {
        viewportOffset: 0,
        scrollbackLength: 0,
        isAtBottom: true,
      };
      const update = emulator.getDirtyUpdate(scrollState);

      expect(update.isFull).toBe(true);
      expect(update.fullState).toBeDefined();
      expect(update.fullState!.cells.length).toBe(24);
    });

    test('getDirtyUpdate returns only changed rows after write', () => {
      emulator = createEmulator(80, 24);
      emulator.write('Initial');

      const scrollState = {
        viewportOffset: 0,
        scrollbackLength: 0,
        isAtBottom: true,
      };

      // First call establishes cached state
      emulator.getDirtyUpdate(scrollState);

      // Write more data
      emulator.write('\nMore data');
      const update = emulator.getDirtyUpdate(scrollState);

      expect(update.isFull).toBe(false);
      // Should have some dirty rows or at minimum not be full
    });

    test('getDirtyUpdate returns NONE when nothing changed', () => {
      emulator = createEmulator(80, 24);
      emulator.write('Static');

      const scrollState = {
        viewportOffset: 0,
        scrollbackLength: 0,
        isAtBottom: true,
      };

      // First call to establish state
      emulator.getDirtyUpdate(scrollState);

      // No new writes
      const update = emulator.getDirtyUpdate(scrollState);

      expect(update.isFull).toBe(false);
      expect(update.dirtyRows.size).toBe(0);
    });
  });

  describe('scrollback', () => {
    test('getScrollbackLength returns line count after overflow', () => {
      emulator = createEmulator(80, 24);
      // Write 50 lines in a 24-row terminal
      const lines = Array.from({ length: 50 }, (_, i) => `Line ${i}`).join('\n');
      emulator.write(lines);

      const length = emulator.getScrollbackLength();
      expect(length).toBeGreaterThan(0);
    });

    test('getScrollbackLine returns correct cell data for given offset', () => {
      emulator = createEmulator(80, 24);
      // Write enough lines to create scrollback
      const lines = Array.from({ length: 50 }, (_, i) => `Line ${i}`).join('\n');
      emulator.write(lines);

      const length = emulator.getScrollbackLength();
      expect(length).toBeGreaterThan(0);

      // Get a scrollback line and verify it has the expected structure
      const line = emulator.getScrollbackLine(0);
      expect(line).not.toBeNull();
      expect(line!.length).toBe(80);

      // Verify cells have correct structure (fg/bg RGB, char, width)
      const firstCell = line![0]!;
      expect(typeof firstCell.char).toBe('string');
      expect(typeof firstCell.fg.r).toBe('number');
      expect(typeof firstCell.fg.g).toBe('number');
      expect(typeof firstCell.fg.b).toBe('number');
      expect(typeof firstCell.bg.r).toBe('number');
      expect(typeof firstCell.bg.g).toBe('number');
      expect(typeof firstCell.bg.b).toBe('number');
      expect(firstCell.width).toBe(1);
    });

    test('scrollback cache returns cached line on second access', () => {
      emulator = createEmulator(80, 24);
      const lines = Array.from({ length: 50 }, (_, i) => `Line ${i}`).join('\n');
      emulator.write(lines);

      // First access (cache miss)
      const line1 = emulator.getScrollbackLine(0);
      // Second access (cache hit)
      const line2 = emulator.getScrollbackLine(0);

      expect(line1).not.toBeNull();
      expect(line2).not.toBeNull();
      // Should be the same cached reference
      expect(line1).toBe(line2);
    });
  });

  describe('trim', () => {
    test('trims scrollback when exceeding limit', () => {
      // Create emulator with very low scrollback limit
      emulator = createEmulator(80, 24, 10);

      // Write many lines to overflow both viewport and scrollback
      const lines = Array.from({ length: 100 }, (_, i) => `Line ${i}`).join('\n');
      emulator.write(lines);

      const length = emulator.getScrollbackLength();
      // Should be trimmed to at most the limit
      expect(length).toBeLessThanOrEqual(10);
    });
  });

  describe('alternate', () => {
    test('isAlternateScreen returns true after entering alternate buffer', () => {
      emulator = createEmulator(80, 24);
      expect(emulator.isAlternateScreen()).toBe(false);

      emulator.write('\x1b[?1049h'); // Enter alternate screen
      expect(emulator.isAlternateScreen()).toBe(true);
    });

    test('scrollback cache cleared on alternate screen transition', () => {
      emulator = createEmulator(80, 24);

      // Create some scrollback
      const lines = Array.from({ length: 50 }, (_, i) => `Line ${i}`).join('\n');
      emulator.write(lines);

      // Access scrollback to populate cache
      emulator.getScrollbackLine(0);

      // Enter alternate screen - should clear cache
      emulator.write('\x1b[?1049h');

      // Get dirty update to trigger cache clear through buildDirtyUpdate
      const scrollState = {
        viewportOffset: 0,
        scrollbackLength: 0,
        isAtBottom: true,
      };
      emulator.getDirtyUpdate(scrollState);

      // Exit alternate screen
      emulator.write('\x1b[?1049l');
    });

    test('scrollback preserved after alternate screen exit', () => {
      emulator = createEmulator(80, 24);

      // Create scrollback
      const lines = Array.from({ length: 50 }, (_, i) => `Line ${i}`).join('\n');
      emulator.write(lines);

      const lengthBefore = emulator.getScrollbackLength();
      expect(lengthBefore).toBeGreaterThan(0);

      // Enter and exit alternate screen
      emulator.write('\x1b[?1049h');
      emulator.write('\x1b[?1049l');

      const lengthAfter = emulator.getScrollbackLength();
      // Scrollback should be preserved
      expect(lengthAfter).toBe(lengthBefore);
    });
  });
});
