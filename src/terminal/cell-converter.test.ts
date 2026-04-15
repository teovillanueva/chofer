import { describe, test } from 'bun:test';

describe('cell-converter', () => {
  describe('convertCell', () => {
    test.todo('converts GhosttyCell with basic ASCII codepoint to TerminalCell');
    test.todo('maps CellFlags bitmask to boolean attributes correctly');
    test.todo('uses default colors when fg/bg are all zeros');
    test.todo('handles width=0 spacer cells as space with width 1');
    test.todo('handles wide characters with width=2');
  });

  describe('convertLine', () => {
    test.todo('converts a full row of cells to TerminalCell array');
    test.todo('resolves grapheme clusters for cells with grapheme_len > 0');
  });

  describe('parseCellsFromBuffer', () => {
    test.todo('parses 16-byte binary cell data with correct endianness');
    test.todo('mutates cell pool in place without allocation');
  });
});
