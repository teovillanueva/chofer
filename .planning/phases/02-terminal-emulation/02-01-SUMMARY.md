---
phase: 02-terminal-emulation
plan: 01
subsystem: native
tags: [zig, ghostty, libghostty-vt, terminal-emulation, ffi, dylib]

# Dependency graph
requires:
  - phase: 01-native-pty-integration
    provides: Zig build toolchain pattern (zig-pty), native library build conventions
provides:
  - libghostty-vt.dylib native terminal emulation library
  - Ghostty git submodule at vendor/ghostty/
  - Complete zig-ghostty-wrapper source tree with C API exports
  - C header defining GhosttyCell struct and API for FFI consumers
affects: [02-terminal-emulation, 03-terminal-context-wiring]

# Tech tracking
tech-stack:
  added: [ghostty, libghostty-vt, zig@0.15]
  patterns: [native-library-ffi-wrapper, git-submodule-vendoring, multi-zig-version-builds]

key-files:
  created:
    - native/zig-ghostty-wrapper/build.zig
    - native/zig-ghostty-wrapper/build.zig.zon
    - native/zig-ghostty-wrapper/src/main.zig
    - native/zig-ghostty-wrapper/src/terminal.zig
    - native/zig-ghostty-wrapper/src/allocator.zig
    - native/zig-ghostty-wrapper/src/terminal/lifecycle.zig
    - native/zig-ghostty-wrapper/src/terminal/render_state.zig
    - native/zig-ghostty-wrapper/src/terminal/scrollback.zig
    - native/zig-ghostty-wrapper/src/terminal/modes.zig
    - native/zig-ghostty-wrapper/src/terminal/state.zig
    - native/zig-ghostty-wrapper/src/terminal/response.zig
    - native/zig-ghostty-wrapper/src/terminal/response_handler.zig
    - native/zig-ghostty-wrapper/include/zig-ghostty-wrapper/terminal.h
  modified:
    - .gitignore
    - .gitmodules

key-decisions:
  - "Pin Ghostty to commit 79a470d (openmux-compatible, Zig 0.15.2 required)"
  - "Use Zig 0.15.2 for zig-ghostty-wrapper (Ghostty requires minor==15)"
  - "Include key_event.zig and key_encode.zig for complete export table"

patterns-established:
  - "Multi-Zig-version builds: zig-pty uses Zig 0.16, zig-ghostty-wrapper uses Zig 0.15"
  - "Build command: cd native/zig-ghostty-wrapper && /opt/homebrew/opt/zig@0.15/bin/zig build -Doptimize=ReleaseFast"

requirements-completed: [TERM-01, TERM-02, TERM-03]

# Metrics
duration: 9min
completed: 2026-04-15
---

# Phase 2 Plan 1: Ghostty VT Library Build Summary

**Built libghostty-vt.dylib (62 exported symbols) from Ghostty VT parser via zig-ghostty-wrapper with Zig 0.15.2**

## Performance

- **Duration:** 9 min
- **Started:** 2026-04-15T20:44:05Z
- **Completed:** 2026-04-15T20:53:23Z
- **Tasks:** 2
- **Files modified:** 26

## Accomplishments
- Ghostty git submodule initialized at vendor/ghostty/ pinned to commit 79a470d
- Complete zig-ghostty-wrapper source tree extracted from openmux reference (15 Zig source files, 1 C header)
- libghostty-vt.dylib built successfully, exporting 62 ghostty_* symbols covering terminal lifecycle, render state, scrollback, modes, responses, key events, and kitty graphics

## Task Commits

Each task was committed atomically:

1. **Task 1: Set up Ghostty submodule and extract zig-ghostty-wrapper native source** - `7f75843` (feat)
2. **Task 2: Build libghostty-vt.dylib and verify native library loads** - `eca5e74` (feat)

## Files Created/Modified
- `vendor/ghostty/` - Ghostty git submodule (VT parser source)
- `native/zig-ghostty-wrapper/build.zig` - Zig build definition for ghostty-vt
- `native/zig-ghostty-wrapper/build.zig.zon` - Zig dependency manifest
- `native/zig-ghostty-wrapper/src/main.zig` - FFI export table (62 C API symbols)
- `native/zig-ghostty-wrapper/src/terminal.zig` - Module re-exports
- `native/zig-ghostty-wrapper/src/allocator.zig` - Custom allocator bridge
- `native/zig-ghostty-wrapper/src/key_event.zig` - Key event wrapper
- `native/zig-ghostty-wrapper/src/key_encode.zig` - Key encoder wrapper
- `native/zig-ghostty-wrapper/src/result.zig` - Result enum for C API
- `native/zig-ghostty-wrapper/src/terminal/lifecycle.zig` - Terminal new/free/resize/write
- `native/zig-ghostty-wrapper/src/terminal/render_state.zig` - Dirty tracking, viewport cells, cursor state
- `native/zig-ghostty-wrapper/src/terminal/scrollback.zig` - Scrollback line access
- `native/zig-ghostty-wrapper/src/terminal/modes.zig` - Alternate screen, mouse tracking, mode queries
- `native/zig-ghostty-wrapper/src/terminal/state.zig` - TerminalWrapper struct
- `native/zig-ghostty-wrapper/src/terminal/response.zig` - DSR response buffer
- `native/zig-ghostty-wrapper/src/terminal/response_handler.zig` - VT sequence handler
- `native/zig-ghostty-wrapper/src/terminal/kitty_graphics.zig` - Kitty image protocol
- `native/zig-ghostty-wrapper/src/terminal/types.zig` - GhosttyCell, config types
- `native/zig-ghostty-wrapper/include/zig-ghostty-wrapper/terminal.h` - C header for FFI
- `.gitmodules` - Ghostty submodule registration
- `.gitignore` - Added zig-ghostty-wrapper build artifact exclusions

## Decisions Made
- **Ghostty pinned to commit 79a470d:** Current HEAD requires Zig 0.15.2 (minor version check). This commit matches the openmux reference exactly, ensuring all wrapper source files are compatible.
- **Zig 0.15.2 for ghostty-vt builds:** Zig 0.16.0 breaks Ghostty's build system (removed APIs: linkLibC, linkLibCpp, captureStdOut). Installed zig@0.15 via brew; build command uses explicit path `/opt/homebrew/opt/zig@0.15/bin/zig`.
- **Include key_event.zig and key_encode.zig:** main.zig imports these for the complete export table. Including them keeps the build working and provides key encoding for Phase 5 (input handling) without additional extraction work.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Ghostty HEAD incompatible with Zig 0.16**
- **Found during:** Task 2 (build attempt)
- **Issue:** Ghostty HEAD and all recent commits require Zig 0.15.x (minor version check: `current.minor != required.minor`). Zig 0.16 changed build system APIs (`linkLibC`, `captureStdOut`, `modules.put` signatures).
- **Fix:** Installed Zig 0.15.2 via `brew install zig@0.15`. Pinned Ghostty submodule to commit 79a470d (openmux-compatible). Build uses explicit path `/opt/homebrew/opt/zig@0.15/bin/zig`.
- **Files modified:** vendor/ghostty (submodule pin), .gitignore
- **Verification:** Build completes, 62 symbols exported
- **Committed in:** eca5e74 (Task 2 commit)

**2. [Rule 3 - Blocking] Reverted utfcpp removal after pinning to compatible commit**
- **Found during:** Task 2 (after pinning submodule)
- **Issue:** Initially removed utfcpp from build.zig.zon (absent from Ghostty HEAD). After pinning to 79a470d, utfcpp pkg exists again.
- **Fix:** Restored utfcpp dependency in build.zig.zon and addSimdDeps in build.zig. Restored link_libcpp.
- **Files modified:** native/zig-ghostty-wrapper/build.zig, native/zig-ghostty-wrapper/build.zig.zon
- **Verification:** Build succeeds with all dependencies resolved
- **Committed in:** eca5e74 (Task 2 commit)

---

**Total deviations:** 2 auto-fixed (2 blocking)
**Impact on plan:** Both fixes necessary to resolve Zig version incompatibility. No scope creep. Build command now requires explicit Zig 0.15 path.

## Issues Encountered
- Ghostty's build system enforces exact minor version match (`current.minor != required.minor`), not a >= check. This means Zig 0.16 cannot build any Ghostty code until upstream adds 0.16 support.
- The zig-pty library (Phase 1) was built with Zig 0.16, while zig-ghostty-wrapper requires Zig 0.15. Both coexist fine as the output .dylib files are ABI-compatible.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- libghostty-vt.dylib is ready for FFI binding in Phase 2 Plan 2 (TypeScript emulator layer)
- C header at `native/zig-ghostty-wrapper/include/zig-ghostty-wrapper/terminal.h` defines the complete API surface
- Key symbols verified: terminal lifecycle, render state with dirty tracking, scrollback access, mode queries

## Self-Check: PASSED

All artifacts verified:
- native/zig-ghostty-wrapper/build.zig: FOUND
- native/zig-ghostty-wrapper/build.zig.zon: FOUND
- native/zig-ghostty-wrapper/src/main.zig: FOUND
- native/zig-ghostty-wrapper/include/zig-ghostty-wrapper/terminal.h: FOUND
- native/zig-ghostty-wrapper/zig-out/lib/libghostty-vt.dylib: FOUND
- vendor/ghostty/: FOUND
- 02-01-SUMMARY.md: FOUND
- Commit 7f75843 (Task 1): FOUND
- Commit eca5e74 (Task 2): FOUND

---
*Phase: 02-terminal-emulation*
*Completed: 2026-04-15*
