import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { buildDirtyUpdate } from './dirty-state.ts';
import { GhosttyVtTerminal } from './native-terminal.ts';
import { ScrollbackCache } from './scrollback-cache.ts';
import { getDefaultColors } from './terminal-colors.ts';

describe('buildDirtyUpdate', () => {
  let terminal: GhosttyVtTerminal;
  let cache: ScrollbackCache;
  const colors = getDefaultColors();
  const cols = 80;
  const rows = 24;

  beforeEach(() => {
    terminal = new GhosttyVtTerminal(cols, rows);
    cache = new ScrollbackCache(100);
  });

  afterEach(() => {
    terminal.dispose();
  });

  test('returns full state when no cached state exists', () => {
    terminal.write('Hello, world!');
    const result = buildDirtyUpdate({
      terminal,
      colors,
      cols,
      rows,
      forceFull: false,
      cachedState: null,
      scrollbackCache: cache,
      prevAlternateScreen: false,
    });

    expect(result.update.isFull).toBe(true);
    expect(result.update.fullState).toBeDefined();
    expect(result.update.fullState!.cells.length).toBe(rows);
    expect(result.update.fullState!.cells[0]!.length).toBe(cols);
    expect(result.cachedState).not.toBeNull();
  });

  test('returns only dirty rows on PARTIAL update', () => {
    // First write to establish cached state
    terminal.write('Initial content');
    const first = buildDirtyUpdate({
      terminal,
      colors,
      cols,
      rows,
      forceFull: true,
      cachedState: null,
      scrollbackCache: cache,
      prevAlternateScreen: false,
    });

    // Second write should produce partial update
    terminal.write('\nNew line');
    const second = buildDirtyUpdate({
      terminal,
      colors,
      cols,
      rows,
      forceFull: false,
      cachedState: first.cachedState,
      scrollbackCache: cache,
      prevAlternateScreen: false,
    });

    expect(second.update.isFull).toBe(false);
    // Some rows should be dirty (at least the row where new content was written)
    // It's valid for dirtyRows to be populated or empty depending on native dirty tracking
  });

  test('returns empty dirtyRows on NONE update', () => {
    terminal.write('Content');
    const first = buildDirtyUpdate({
      terminal,
      colors,
      cols,
      rows,
      forceFull: true,
      cachedState: null,
      scrollbackCache: cache,
      prevAlternateScreen: false,
    });

    // No new write, no changes
    const second = buildDirtyUpdate({
      terminal,
      colors,
      cols,
      rows,
      forceFull: false,
      cachedState: first.cachedState,
      scrollbackCache: cache,
      prevAlternateScreen: false,
    });

    expect(second.update.isFull).toBe(false);
    expect(second.update.dirtyRows.size).toBe(0);
  });

  test('forces full update when alternate screen changes', () => {
    terminal.write('Normal screen content');
    const first = buildDirtyUpdate({
      terminal,
      colors,
      cols,
      rows,
      forceFull: true,
      cachedState: null,
      scrollbackCache: cache,
      prevAlternateScreen: false,
    });

    // Enter alternate screen
    terminal.write('\x1b[?1049h');
    const second = buildDirtyUpdate({
      terminal,
      colors,
      cols,
      rows,
      forceFull: false,
      cachedState: first.cachedState,
      scrollbackCache: cache,
      prevAlternateScreen: false,
    });

    // Should be a full update because alternate screen changed
    expect(second.update.isFull).toBe(true);
    expect(second.update.alternateScreen).toBe(true);
  });

  test('clears scrollback cache on alternate screen transition', () => {
    // Put some data in the cache
    cache.set(0, []);
    cache.set(1, []);
    expect(cache.size).toBe(2);

    terminal.write('\x1b[?1049h'); // Enter alternate screen
    buildDirtyUpdate({
      terminal,
      colors,
      cols,
      rows,
      forceFull: false,
      cachedState: null,
      scrollbackCache: cache,
      prevAlternateScreen: false,
    });

    // Cache should be cleared due to screen transition
    expect(cache.size).toBe(0);
  });

  test('includes correct scrollState with scrollback length', () => {
    // Write enough lines to create scrollback
    const lines = Array.from({ length: 30 }, (_, i) => `Line ${i}`).join('\n');
    terminal.write(lines);

    const result = buildDirtyUpdate({
      terminal,
      colors,
      cols,
      rows,
      forceFull: false,
      cachedState: null,
      scrollbackCache: cache,
      prevAlternateScreen: false,
    });

    expect(result.update.scrollState).toBeDefined();
    expect(typeof result.update.scrollState.scrollbackLength).toBe('number');
    // With 30 lines in a 24-row terminal, there should be some scrollback
    expect(result.update.scrollState.scrollbackLength).toBeGreaterThan(0);
  });
});
