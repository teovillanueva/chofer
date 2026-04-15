import { describe, test } from 'bun:test';

describe('buildDirtyUpdate', () => {
  test.todo('returns full state when no cached state exists');
  test.todo('returns only dirty rows on PARTIAL update');
  test.todo('returns empty dirtyRows on NONE update');
  test.todo('forces full update when alternate screen changes');
  test.todo('clears scrollback cache on alternate screen transition');
  test.todo('includes correct scrollState with scrollback length');
});
