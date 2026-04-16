---
phase: 04-terminal-view-rendering
plan: 01
subsystem: ui
tags: [opentui, terminal-rendering, rgba-cache, renderAfter, solid-js, buffer-writing]

# Dependency graph
requires:
  - phase: 03-context-layer-integration
    provides: TerminalContext reactive bridge with version signals, getEmulator, getScrollState
  - phase: 02-terminal-emulation
    provides: ITerminalEmulator with getDirtyUpdate for incremental cell data
provides:
  - RGBA color cache (getCachedRGBA, BLACK, WHITE) for zero-allocation terminal rendering
  - Row-level cell renderer (renderRow) handling colors, attributes, dim, inverse, wide chars, cursor
  - TerminalView component using renderAfter buffer writing pattern
  - ContentArea wired to display active agent terminal output
affects: [04-02, 05-input-forwarding, activity-indicators, tab-switching]

# Tech tracking
tech-stack:
  added: []
  patterns: [renderAfter buffer writing, RGBA caching, dirty-row optimization, row cache for tab switching]

key-files:
  created:
    - src/lib/rgba-cache.ts
    - src/lib/cell-renderer.ts
    - src/components/TerminalView.tsx
    - src/lib/__tests__/rgba-cache.test.ts
    - src/lib/__tests__/cell-renderer.test.ts
  modified:
    - src/components/ContentArea.tsx

key-decisions:
  - "Used @opentui/core TextAttributes bitmask values (BOLD=1, DIM=2, ITALIC=4, UNDERLINE=8, STRIKETHROUGH=128) directly from library"
  - "Block cursor rendered as reverse video (swap fg/bg, bg=WHITE) matching openmux pattern"
  - "Row cache array stores last-seen row data for instant tab switching without full re-render"
  - "onSizeChange callback on container box tracks dimensions for TerminalView props"

patterns-established:
  - "RGBA cache: Map<packed-int, RGBA> with pre-allocated BLACK/WHITE constants and fast-path checks"
  - "renderAfter pattern: createEffect(on(version, () => renderer.requestRender())) drives OpenTUI re-renders"
  - "Dirty-row rendering: full updates fill rowCache, incremental updates only touch dirtyRows"
  - "Resize macrotask defer: setTimeout(() => requestRender(), 0) ensures emulator resize arrives first"

requirements-completed: [ACTV-01, ACTV-02]

# Metrics
duration: 7min
completed: 2026-04-16
---

# Phase 4 Plan 01: Terminal View Rendering Summary

**Live terminal cell rendering via renderAfter buffer writing with RGBA caching, dirty-row optimization, and row cache for instant tab switching**

## Performance

- **Duration:** 7 min
- **Started:** 2026-04-15T22:53:01Z
- **Completed:** 2026-04-16T00:21:43Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- RGBA color cache eliminates per-cell allocation pressure with Map-based caching and pre-allocated BLACK/WHITE constants
- Row-level cell renderer correctly handles all terminal attributes: bold, italic, underline, strikethrough, dim (halves fg), inverse (swaps fg/bg), wide characters (spacer cells via drawChar), and cursor overlay (reverse video block cursor)
- TerminalView component uses OpenTUI's renderAfter pattern to write directly to OptimizedBuffer, triggered by version signal changes from TerminalContext
- ContentArea wired to show full-pane terminal output for active agent with no extra borders/padding, instant tab switching via row cache
- 15 unit tests covering all cell rendering scenarios pass

## Task Commits

Each task was committed atomically:

1. **Task 1: Create RGBA cache and cell renderer with tests** - `c9183af` (feat)
2. **Task 2: Create TerminalView component and wire into ContentArea** - `1841a55` (feat)

## Files Created/Modified
- `src/lib/rgba-cache.ts` - RGBA color cache with getCachedRGBA, BLACK, WHITE exports
- `src/lib/cell-renderer.ts` - renderRow function for row-level terminal cell rendering
- `src/components/TerminalView.tsx` - Terminal rendering component using renderAfter buffer writing
- `src/components/ContentArea.tsx` - Content area wired with TerminalView for active agent
- `src/lib/__tests__/rgba-cache.test.ts` - 5 tests for RGBA cache reference equality and caching behavior
- `src/lib/__tests__/cell-renderer.test.ts` - 10 tests for cell rendering (colors, attributes, dim, inverse, wide chars, cursor, empty cells)

## Decisions Made
- Used @opentui/core TextAttributes values directly (BOLD=1, DIM=2, ITALIC=4, UNDERLINE=8, STRIKETHROUGH=128) rather than openmux's custom constants, since we write to @opentui/core's buffer
- Block cursor rendered as reverse video: fg becomes resolved bg color, bg becomes WHITE -- matches openmux pattern and standard terminal behavior
- Row cache stored outside renderAfter callback but inside component closure; filled on full updates (tab switch), used for non-dirty rows on incremental updates
- Used onSizeChange callback with BoxRenderable `this` binding to track container dimensions rather than computing from parent

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Terminal rendering pipeline complete and ready for Phase 4 Plan 02 (activity indicators, git panel)
- TerminalView consumes version signals from TerminalContext; any future changes to emulator output will automatically trigger re-renders
- Row cache pattern established for instant tab switching; activity indicators can build on version signal tracking
- Input forwarding (Phase 5) can wire keyboard events to the TerminalView component

## Self-Check: PASSED

All 6 created files verified on disk. Both task commits (c9183af, 1841a55) verified in git log.

---
*Phase: 04-terminal-view-rendering*
*Completed: 2026-04-16*
