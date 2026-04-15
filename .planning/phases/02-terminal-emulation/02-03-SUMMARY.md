---
phase: 02-terminal-emulation
plan: 03
subsystem: terminal
tags: [pty, terminal-emulator, libghostty-vt, lifecycle, onData]

# Dependency graph
requires:
  - phase: 02-terminal-emulation (plan 02)
    provides: "ChoferEmulator + createEmulator factory from src/terminal/"
  - phase: 01-native-pty (plan 02)
    provides: "PTY service with spawnAgent/killAgent/killAllAgents"
provides:
  - "Emulator service (activeEmulators Map) managing per-agent emulator instances"
  - "Automatic PTY-to-emulator data wiring via onData callback"
  - "Emulator lifecycle tied to PTY lifecycle (create/dispose)"
  - "getAgentEmulator() API for Phase 3 context layer consumption"
affects: [03-terminal-context, 04-terminal-rendering]

# Tech tracking
tech-stack:
  added: []
  patterns: ["Service-layer emulator management parallel to PTY pattern", "onData wiring for PTY-to-emulator data flow"]

key-files:
  created: ["src/services/emulator.ts"]
  modified: ["src/services/pty.ts", "src/services/index.ts"]

key-decisions:
  - "10,000 line scrollback limit per emulator (user decision from planning)"
  - "Idempotent dispose pattern -- double-dispose safe via isDisposed guard"
  - "Emulator created before activePtys.set() to ensure wiring before any data arrives"

patterns-established:
  - "Service-layer Map pattern: activeEmulators mirrors activePtys for 1:1 agent lifecycle"
  - "Idempotent cleanup: disposeAgentEmulator safe to call from both onExit and killAgent"

requirements-completed: [TERM-01, TERM-02, TERM-03]

# Metrics
duration: 2min
completed: 2026-04-15
---

# Phase 2 Plan 3: Emulator-PTY Integration Summary

**Emulator service wiring PTY onData into per-agent ChoferEmulator instances with full lifecycle management**

## Performance

- **Duration:** 2 min
- **Started:** 2026-04-15T21:12:17Z
- **Completed:** 2026-04-15T21:14:13Z
- **Tasks:** 1
- **Files modified:** 3

## Accomplishments
- Created emulator service managing activeEmulators Map keyed by agent ID
- Wired PTY onData callback to emulator.write() so all agent output is automatically parsed
- Tied emulator lifecycle to PTY lifecycle (create on spawn, dispose on exit/kill/shutdown)
- Exposed getAgentEmulator() for Phase 3 context layer consumption

## Task Commits

Each task was committed atomically:

1. **Task 1: Create emulator service and wire into PTY lifecycle** - `019a8d2` (feat)

**Plan metadata:** `8cada11` (docs: complete plan)

## Files Created/Modified
- `src/services/emulator.ts` - Emulator service managing activeEmulators Map with create/get/dispose/disposeAll
- `src/services/pty.ts` - Modified spawnAgent (emulator create + onData wiring), killAgent (dispose), killAllAgents (disposeAll), onExit (dispose)
- `src/services/index.ts` - Added emulatorService barrel export

## Decisions Made
- Followed plan exactly with 10,000 line scrollback limit per user decision
- Emulator created before activePtys.set() to guarantee wiring is in place before data can arrive
- Idempotent dispose pattern allows safe double-dispose from both onExit and killAgent paths

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Every spawned agent now has an emulator instance receiving parsed terminal output
- getAgentEmulator() ready for Phase 3 (terminal context) to consume emulator state
- Phase 2 complete: native libghostty-vt + TypeScript emulator layer + PTY integration all wired

## Self-Check: PASSED

- [x] src/services/emulator.ts exists
- [x] Commit 019a8d2 exists in git log
- [x] 02-03-SUMMARY.md exists

---
*Phase: 02-terminal-emulation*
*Completed: 2026-04-15*
