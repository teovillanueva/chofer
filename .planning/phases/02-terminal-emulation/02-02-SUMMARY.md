---
phase: 02-terminal-emulation
plan: 02
subsystem: terminal
tags: [typescript, ffi, libghostty-vt, terminal-emulation, bun-ffi, dirty-tracking, scrollback]

# Dependency graph
requires:
  - phase: 02-terminal-emulation
    plan: 01
    provides: libghostty-vt.dylib native library (62 C API symbols)
provides:
  - ChoferEmulator class implementing ITerminalEmulator interface
  - Complete src/terminal/ module with 11 TypeScript files
  - FFI bindings for libghostty-vt via Bun dlopen
  - Cell converter (GhosttyCell binary -> TerminalCell)
  - Dirty-state builder (incremental row updates)
  - ScrollbackCache with LRU eviction
  - OSC sequence stripping
  - 256-color terminal palette
affects: [03-terminal-context-wiring, 04-terminal-rendering, 05-input-handling]

# Tech tracking
tech-stack:
  added: [bun:ffi, dlopen]
  patterns: [zero-allocation-cell-pool, dirty-row-tracking, lru-scrollback-cache, osc-stripping]

key-files:
  created:
    - src/terminal/types.ts
    - src/terminal/emulator-interface.ts
    - src/terminal/ffi.ts
    - src/terminal/native-terminal.ts
    - src/terminal/cell-converter.ts
    - src/terminal/terminal-colors.ts
    - src/terminal/osc-stripping.ts
    - src/terminal/scrollback-cache.ts
    - src/terminal/dirty-state.ts
    - src/terminal/emulator.ts
    - src/terminal/index.ts
    - src/terminal/emulator.test.ts
    - src/terminal/cell-converter.test.ts
    - src/terminal/dirty-state.test.ts

key-decisions:
  - "Simplified ITerminalEmulator to v1 subset (12 required methods, no search/kitty/title)"
  - "Zero-allocation cell pool pattern for viewport reads (reuse GhosttyCell objects)"
  - "Default color resolution in convertCell when native reports (0,0,0) RGB"

patterns-established:
  - "FFI library loading: env var > relative to source > relative to cwd"
  - "Cell conversion pipeline: binary buffer -> parseCellsFromBuffer -> convertLine -> TerminalCell[]"
  - "Dirty update flow: terminal.update() -> buildDirtyUpdate() -> DirtyTerminalUpdate"
  - "ScrollbackCache with LRU eviction and invalidation on alternate screen transitions"

requirements-completed: [TERM-01, TERM-02, TERM-03]

# Metrics
duration: 10min
completed: 2026-04-15
---

# Phase 2 Plan 2: TypeScript Emulator Layer Summary

**ChoferEmulator wrapping libghostty-vt via Bun FFI with dirty-row tracking, LRU scrollback cache, and 256-color cell conversion**

## Performance

- **Duration:** 10 min
- **Started:** 2026-04-15T20:57:49Z
- **Completed:** 2026-04-15T21:08:18Z
- **Tasks:** 3
- **Files modified:** 14

## Accomplishments
- Complete src/terminal/ module with 11 production TypeScript files and 3 test files
- ChoferEmulator implements ITerminalEmulator v1 interface: write, resize, dispose, getDirtyUpdate, getScrollbackLine, getTerminalState, getCursor, isAlternateScreen, getCursorKeyMode, onUpdate, onModeChange
- FFI bindings load libghostty-vt.dylib with 28 native symbols (lifecycle, render state, scrollback, modes, responses)
- Cell converter parses 16-byte binary GhosttyCell format into TerminalCell with default color resolution and flag decoding
- Dirty-state builder produces incremental DirtyTerminalUpdate with only changed rows (FULL/PARTIAL/NONE states)
- ScrollbackCache (1000-line LRU) with invalidation on alternate screen transitions and scrollback shifts
- 28 tests pass: 9 cell-converter, 6 dirty-state, 13 emulator integration tests

## Task Commits

Each task was committed atomically:

1. **Task 0: Create test stubs for Nyquist-compliant verification** - `d112913` (test)
2. **Task 1: Create type definitions, ITerminalEmulator interface, FFI bindings, and cell converter** - `be7df9a` (feat)
3. **Task 2: Create GhosttyVtTerminal, ScrollbackCache, dirty-state builder, and ChoferEmulator** - `8620385` (feat)

## Files Created/Modified
- `src/terminal/types.ts` - TerminalCell, TerminalState, DirtyTerminalUpdate, GhosttyCell, CELL_SIZE, CellFlags, DirtyState
- `src/terminal/emulator-interface.ts` - ITerminalEmulator v1 interface (12 required methods)
- `src/terminal/ffi.ts` - Bun FFI dlopen bindings for 28 libghostty-vt symbols
- `src/terminal/native-terminal.ts` - GhosttyVtTerminal class wrapping FFI with zero-allocation cell pool
- `src/terminal/cell-converter.ts` - convertCell, convertLine, parseCellsFromBuffer
- `src/terminal/terminal-colors.ts` - 256-color palette generation, getDefaultColors, rgbFromPacked
- `src/terminal/osc-stripping.ts` - stripProblematicOscSequences (title, cwd, notification, color-set)
- `src/terminal/scrollback-cache.ts` - ScrollbackCache with LRU eviction and shift invalidation
- `src/terminal/dirty-state.ts` - buildDirtyUpdate for incremental rendering
- `src/terminal/emulator.ts` - ChoferEmulator implementing ITerminalEmulator, createEmulator factory
- `src/terminal/index.ts` - Public API barrel file
- `src/terminal/emulator.test.ts` - 13 integration tests (colors, dirty tracking, scrollback, trim, alternate screen)
- `src/terminal/cell-converter.test.ts` - 9 unit tests (convertCell, convertLine, parseCellsFromBuffer)
- `src/terminal/dirty-state.test.ts` - 6 unit tests (full/partial/none updates, alternate screen, scrollState)

## Decisions Made
- **Simplified ITerminalEmulator to v1 subset:** Removed search, kitty graphics, title tracking, setColors, setUpdateEnabled, refresh, drainResponses. These are v2 features not needed for core terminal rendering.
- **Zero-allocation cell pool:** GhosttyVtTerminal pre-allocates GhosttyCell objects and mutates them in place via parseCellsFromBuffer, avoiding GC pressure on every viewport read.
- **Default color resolution in cell converter:** When native terminal reports (0,0,0) for fg/bg, convertCell substitutes the TerminalColors defaults (white on black), matching the openmux pattern.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- src/terminal/ module fully operational with ChoferEmulator and createEmulator factory
- Ready for Phase 02 Plan 03: Integration testing
- Ready for Phase 03: Terminal context wiring (TerminalContext, TerminalView)
- ITerminalEmulator interface provides the abstraction layer for context consumers

## Self-Check: PASSED

All artifacts verified:
- src/terminal/types.ts: FOUND
- src/terminal/emulator-interface.ts: FOUND
- src/terminal/ffi.ts: FOUND
- src/terminal/native-terminal.ts: FOUND
- src/terminal/cell-converter.ts: FOUND
- src/terminal/terminal-colors.ts: FOUND
- src/terminal/osc-stripping.ts: FOUND
- src/terminal/scrollback-cache.ts: FOUND
- src/terminal/dirty-state.ts: FOUND
- src/terminal/emulator.ts: FOUND
- src/terminal/index.ts: FOUND
- src/terminal/emulator.test.ts: FOUND
- src/terminal/cell-converter.test.ts: FOUND
- src/terminal/dirty-state.test.ts: FOUND
- 02-02-SUMMARY.md: FOUND
- Commit d112913 (Task 0): FOUND
- Commit be7df9a (Task 1): FOUND
- Commit 8620385 (Task 2): FOUND

---
*Phase: 02-terminal-emulation*
*Completed: 2026-04-15*
