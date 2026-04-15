---
phase: 01-native-pty-integration
plan: 01
subsystem: native
tags: [zig, pty, ffi, sqlite, bun]

# Dependency graph
requires: []
provides:
  - Built zig-pty shared library (libzig_pty.dylib) for PTY spawning via Bun FFI
  - TypeScript FFI bindings (Terminal class, spawn/spawnAsync, lib-loader)
  - Extended Agent type with cliSessionId and pid fields
  - DB schema migration for cli_session_id and pid columns
  - updateAgentCliSessionId and updateAgentPid DB methods
affects: [01-02-PLAN, 02-terminal-emulation]

# Tech tracking
tech-stack:
  added: [zig-pty (native), pthreads sync wrapper]
  patterns: [idempotent ALTER TABLE migrations, pthread-based sync for Zig 0.16]

key-files:
  created:
    - native/zig-pty/build.zig
    - native/zig-pty/src/main.zig
    - native/zig-pty/src/util/sync.zig
    - native/zig-pty/ts/terminal.ts
    - native/zig-pty/ts/index.ts
    - native/zig-pty/ts/lib-loader.ts
    - native/zig-pty/ts/types.ts
    - native/zig-pty/ts/event-emitter.ts
  modified:
    - .gitignore
    - src/services/types.ts
    - src/services/db.ts
    - src/services/agent.ts

key-decisions:
  - "Created sync.zig wrapping pthreads for Zig 0.16 compatibility (std.Thread.Mutex/Condition/sleep removed)"
  - "Used std.mem.zeroes for pthread initializer values (PTHREAD_MUTEX_INITIALIZER macro not translatable by Zig cImport)"

patterns-established:
  - "sync.zig: centralized synchronization primitives for native Zig code"
  - "Idempotent DB migrations via try/catch ALTER TABLE pattern"

requirements-completed: []

# Metrics
duration: 25min
completed: 2026-04-15
---

# Phase 01 Plan 01: Native PTY Library and Schema Summary

**zig-pty native library extracted from openmux, built for Zig 0.16 with pthread sync wrappers, Agent type extended with cliSessionId/pid for PTY lifecycle tracking**

## Performance

- **Duration:** 25 min
- **Started:** 2026-04-15T18:23:38Z
- **Completed:** 2026-04-15T18:49:22Z
- **Tasks:** 2
- **Files modified:** 31

## Accomplishments
- Extracted zig-pty native library from openmux reference, removing errore dependency and appearance watcher exports
- Fixed Zig 0.16 compatibility by creating sync.zig module wrapping pthreads (replacing removed std.Thread.Mutex/Condition/sleep)
- Built libzig_pty.dylib (~5MB) via `zig build -Doptimize=ReleaseFast`
- Extended Agent interface with `cliSessionId: string | null` and `pid: number | null` fields
- Added idempotent ALTER TABLE migrations and new DB methods for PTY tracking columns

## Task Commits

Each task was committed atomically:

1. **Task 1: Extract and build zig-pty native library** - `858db9c` (feat)
2. **Task 2: Extend Agent type and database schema for PTY tracking** - `fbaf2fc` (feat, pre-existing commit)

## Files Created/Modified
- `native/zig-pty/build.zig` - Zig build definition for shared library
- `native/zig-pty/src/main.zig` - FFI export entry point
- `native/zig-pty/src/util/sync.zig` - Pthread-based Mutex/Condition/sleep for Zig 0.16
- `native/zig-pty/src/core/async_spawn.zig` - Background thread spawn (updated for sync.zig)
- `native/zig-pty/src/core/handle_registry.zig` - Handle management (updated for sync.zig)
- `native/zig-pty/src/core/ring_buffer.zig` - Lock-free SPSC ring buffer (updated for sync.zig)
- `native/zig-pty/src/core/pty.zig` - PTY handle with background reader (updated for sync.zig)
- `native/zig-pty/ts/terminal.ts` - Terminal class with PTY spawn/kill/IO (errore removed)
- `native/zig-pty/ts/index.ts` - Public API: spawn, spawnAsync, Terminal (simplified)
- `native/zig-pty/ts/lib-loader.ts` - FFI library loading with path resolution
- `native/zig-pty/ts/types.ts` - IPty, IPtyForkOptions, IExitEvent interfaces
- `native/zig-pty/ts/event-emitter.ts` - Simple typed event emitter
- `.gitignore` - Added zig-out/ and .zig-cache/ exclusions
- `src/services/types.ts` - Agent interface with cliSessionId and pid fields
- `src/services/db.ts` - ALTER TABLE migrations, updated statements, new update methods
- `src/services/agent.ts` - Agent creation with null cliSessionId and pid

## Decisions Made
- Created `sync.zig` wrapping pthreads instead of attempting to use Zig 0.16's new `std.Io.Mutex` API, because the Io-based API requires an Io context parameter and would require restructuring the entire codebase
- Used `std.mem.zeroes()` for pthread_mutex_t/pthread_cond_t initialization because macOS SDK's `PTHREAD_MUTEX_INITIALIZER` macro uses brace syntax that Zig's cImport cannot translate

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Zig 0.16 removed std.Thread.Mutex, Condition, and sleep**
- **Found during:** Task 1 (building zig-pty)
- **Issue:** Zig 0.16.0 moved synchronization primitives from std.Thread to std.Io (with incompatible API requiring Io context). std.Thread.sleep was also removed.
- **Fix:** Created `native/zig-pty/src/util/sync.zig` wrapping pthread_mutex, pthread_cond, and nanosleep from libc. Updated async_spawn.zig, handle_registry.zig, ring_buffer.zig, and pty.zig to use the new sync module.
- **Files modified:** native/zig-pty/src/util/sync.zig (new), native/zig-pty/src/core/async_spawn.zig, native/zig-pty/src/core/handle_registry.zig, native/zig-pty/src/core/ring_buffer.zig, native/zig-pty/src/core/pty.zig
- **Verification:** `zig build -Doptimize=ReleaseFast` succeeds, produces libzig_pty.dylib
- **Committed in:** 858db9c (Task 1 commit)

**2. [Rule 3 - Blocking] PTHREAD_MUTEX_INITIALIZER macro not translatable by Zig cImport**
- **Found during:** Task 1 (building zig-pty)
- **Issue:** macOS SDK's `PTHREAD_MUTEX_INITIALIZER` and `PTHREAD_COND_INITIALIZER` use brace-initializer syntax that Zig's @cImport cannot translate, causing compile error.
- **Fix:** Used `std.mem.zeroes(c.pthread_mutex_t)` and `std.mem.zeroes(c.pthread_cond_t)` for initialization, which is equivalent to the POSIX initializer macros on all POSIX platforms.
- **Files modified:** native/zig-pty/src/util/sync.zig
- **Verification:** Build succeeds after change
- **Committed in:** 858db9c (Task 1 commit)

---

**Total deviations:** 2 auto-fixed (2 blocking issues - Rule 3)
**Impact on plan:** Both auto-fixes necessary to build on Zig 0.16. No scope creep. Sync wrapper is a clean abstraction that future code can use.

## Issues Encountered
None beyond the auto-fixed deviations above.

## User Setup Required
None - no external service configuration required. Zig must be installed (already present via Homebrew).

## Next Phase Readiness
- zig-pty shared library built and ready for FFI usage
- TypeScript bindings ready for PTY service layer (Plan 02)
- Agent type extended with cliSessionId and pid for PTY lifecycle tracking
- DB schema ready to persist PTY session state

## Self-Check: PASSED

All files verified present. Both commits (858db9c, fbaf2fc) verified in git log.

---
*Phase: 01-native-pty-integration*
*Completed: 2026-04-15*
