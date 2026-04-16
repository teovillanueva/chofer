---
phase: 05-input-forwarding
plan: 01
subsystem: terminal
tags: [key-encoding, ffi, ghostty, vt-sequences, kitty-protocol]

# Dependency graph
requires:
  - phase: 02-terminal-emulation
    provides: libghostty-vt.dylib with key_encode and key_event symbols, FFI bindings, GhosttyVtTerminal
provides:
  - encodeKeyForEmulator() adapter with native Ghostty + TypeScript fallback dual-path
  - KeyEncoderOptions and KeyboardEvent type interfaces
  - ITerminalEmulator extended with getKittyKeyboardFlags() and getMode()
  - 13 key encoding FFI symbol declarations
affects: [05-input-forwarding plan 02, focus mode, PTY input forwarding]

# Tech tracking
tech-stack:
  added: []
  patterns: [dual-path encoder with native FFI primary and TypeScript fallback, mode-aware VT encoding]

key-files:
  created:
    - src/terminal/key-encoder-types.ts
    - src/terminal/key-encoder-fallback.ts
    - src/terminal/key-encoder-native.ts
    - src/terminal/key-encoder.ts
    - src/terminal/__tests__/key-encoder-fallback.test.ts
  modified:
    - src/terminal/ffi.ts
    - src/terminal/emulator-interface.ts
    - src/terminal/emulator.ts
    - src/terminal/native-terminal.ts
    - src/contexts/__tests__/mock-emulator.ts

key-decisions:
  - "Replaced errore dependency with try/catch for native encoder fallback (simpler, no external dependency)"
  - "Mock emulator updated with getKittyKeyboardFlags and getMode for interface compliance"

patterns-established:
  - "Dual-path encoding: native Ghostty FFI encoder tried first, TypeScript fallback when unavailable"
  - "Mode-aware key encoding: cursor key mode, keypad mode, kitty keyboard flags queried from emulator"

requirements-completed: [INPT-02]

# Metrics
duration: 5min
completed: 2026-04-16
---

# Phase 5 Plan 1: Key Encoding Infrastructure Summary

**VT key encoding pipeline with native Ghostty FFI encoder and TypeScript fallback for mode-aware PTY input encoding**

## Performance

- **Duration:** 5 min
- **Started:** 2026-04-16T01:59:17Z
- **Completed:** 2026-04-16T02:05:00Z
- **Tasks:** 2
- **Files modified:** 10

## Accomplishments
- Extended ITerminalEmulator with getKittyKeyboardFlags() and getMode() for mode-aware encoding
- Added 13 key encoder/event FFI symbol declarations to ffi.ts for native Ghostty encoder
- Ported complete key encoder module from openmux: types, fallback, native, and adapter
- 34 unit tests verify fallback encoding for Ctrl sequences, arrows in both cursor modes, special keys, printable text, Alt prefix, and release events

## Task Commits

Each task was committed atomically:

1. **Task 1: Add FFI symbols and extend emulator interface** - `1315402` (feat)
   - RED test: `7a0e8c1` (test)
2. **Task 2: Port key encoder module from openmux** - `b095779` (feat)

**Plan metadata:** (pending final commit)

_Note: TDD tasks have multiple commits (test -> feat)_

## Files Created/Modified
- `src/terminal/key-encoder-types.ts` - KeyEncoderOptions and KeyboardEvent interfaces
- `src/terminal/key-encoder-fallback.ts` - Conservative TypeScript fallback encoder for common keys
- `src/terminal/key-encoder-native.ts` - Native Ghostty FFI encoder with GhosttyKeyEncoder class
- `src/terminal/key-encoder.ts` - Adapter combining native + fallback with mode queries
- `src/terminal/__tests__/key-encoder-fallback.test.ts` - 34 unit tests for fallback encoder
- `src/terminal/ffi.ts` - Added 13 key encoding FFI symbol declarations
- `src/terminal/emulator-interface.ts` - Added getKittyKeyboardFlags() and getMode() to interface
- `src/terminal/emulator.ts` - ChoferEmulator implements new interface methods
- `src/terminal/native-terminal.ts` - GhosttyVtTerminal gains getKittyKeyboardFlags()
- `src/contexts/__tests__/mock-emulator.ts` - Updated mock with new interface methods

## Decisions Made
- Replaced openmux's `errore` error handling with standard try/catch -- simpler, no external dependency needed for the encoder's fallback logic
- Updated mock emulator in existing test infrastructure to implement new interface methods (deviation Rule 3 -- blocking)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Updated mock-emulator.ts for interface compliance**
- **Found during:** Task 1 (Extend emulator interface)
- **Issue:** Adding getKittyKeyboardFlags() and getMode() to ITerminalEmulator broke the existing mock-emulator.ts type
- **Fix:** Added stub implementations returning 0 and false respectively
- **Files modified:** src/contexts/__tests__/mock-emulator.ts
- **Verification:** TypeScript compiles without new errors in src/
- **Committed in:** 1315402 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Necessary for type correctness after interface extension. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Key encoding infrastructure complete, ready for Plan 02 (focus mode + input forwarding)
- encodeKeyForEmulator() is the main entry point Plan 02 will call from the keyboard handler
- ITerminalEmulator now has all methods needed for mode-aware encoding (getCursorKeyMode, getKittyKeyboardFlags, getMode)

## Self-Check: PASSED

- All 10 files verified present on disk
- All 3 commits (1315402, 7a0e8c1, b095779) verified in git log
- 34/34 fallback encoder tests passing
- No new TypeScript errors in src/

---
*Phase: 05-input-forwarding*
*Completed: 2026-04-16*
