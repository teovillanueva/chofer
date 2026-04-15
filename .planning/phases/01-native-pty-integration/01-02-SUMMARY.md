---
phase: 01-native-pty-integration
plan: 02
subsystem: services
tags: [pty, lifecycle, signals, solid-js, bun]

# Dependency graph
requires:
  - phase: 01-native-pty-integration (plan 01)
    provides: zig-pty native library, Terminal class, Agent type with cliSessionId/pid, DB schema
provides:
  - PTY service module (spawnAgent, killAgent, killAllAgents, getAgentPty, cleanupOrphans)
  - Auto-spawn PTY on addAgent in SessionContext
  - PTY kill on removeAgent in SessionContext
  - Exit handler registration (SIGINT, SIGTERM, exit) for clean shutdown
  - Orphan process cleanup on startup
affects: [02-terminal-emulation, 03-terminal-rendering]

# Tech tracking
tech-stack:
  added: [node:crypto randomUUID]
  patterns: [PTY singleton map, SIGTERM->SIGKILL escalation, reactive state + DB dual update]

key-files:
  created:
    - src/services/pty.ts
  modified:
    - src/services/index.ts
    - src/services/agent.ts
    - src/contexts/SessionContext.tsx
    - src/index.tsx

key-decisions:
  - "UUID v4 generated at agent creation time via randomUUID (before process spawns)"
  - "killAllAgents is synchronous for use in exit handlers (SIGINT/SIGTERM/exit)"
  - "Spawn failures set agent status to error with no auto-retry"
  - "onExit PTY listener updates reactive state to stopped (separate from DB update in pty.ts)"

patterns-established:
  - "PTY singleton map: activePtys Map<string, IPty> keyed by agentId"
  - "Dual update pattern: DB update + reactive state update for agent status changes"
  - "SIGTERM->SIGKILL escalation: 3s grace period before force kill"
  - "Cleanup guard: cleanupCalled flag prevents double cleanup in exit handlers"

requirements-completed: [PTY-01, PTY-02, PTY-03, PTY-04, LIFE-04]

# Metrics
duration: 28min
completed: 2026-04-15
---

# Phase 01 Plan 02: PTY Service and Spawn Lifecycle Summary

**PTY service module with spawn/kill/cleanup lifecycle, wired into SessionContext for auto-spawn on addAgent and exit handlers for clean shutdown**

## Performance

- **Duration:** 28 min
- **Started:** 2026-04-15T19:17:32Z
- **Completed:** 2026-04-15T19:45:31Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Created PTY service module with full lifecycle management (spawn, kill, killAll, orphan cleanup)
- Wired addAgent in SessionContext to automatically spawn PTY process with correct CLI args (claude --session-id, codex --cd)
- Added exit handlers (SIGINT/SIGTERM/exit) for clean shutdown and orphan cleanup on startup
- Agent status reactively updates to "running" on spawn, "stopped" on exit, "error" on spawn failure

## Task Commits

Each task was committed atomically:

1. **Task 1: Create PTY service module** - `abcfab0` (feat)
2. **Task 2: Wire PTY lifecycle into SessionContext and exit handlers** - `4d9a22e` (feat)

## Files Created/Modified
- `src/services/pty.ts` - PTY service: spawnAgent, killAgent, killAllAgents, getAgentPty, cleanupOrphans
- `src/services/index.ts` - Added ptyService export
- `src/services/agent.ts` - Generate UUID v4 cliSessionId at agent creation
- `src/contexts/SessionContext.tsx` - PTY spawn on addAgent, PTY kill on removeAgent, onExit reactive updates
- `src/index.tsx` - SIGINT/SIGTERM/exit handlers, orphan cleanup on startup

## Decisions Made
- UUID v4 generated at agent creation time via `randomUUID()` (before process spawns) -- ensures cliSessionId is always available for spawn
- killAllAgents is synchronous for exit handlers -- SIGINT/SIGTERM need fast cleanup before process.exit()
- Spawn failures set agent status to "error" in both DB and reactive state, with no auto-retry -- follows user decision from planning
- Separate onExit handler in SessionContext updates reactive state, while pty.ts onExit handler updates DB -- avoids coupling service layer to UI framework

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- PTY service fully operational: spawn, kill, cleanup lifecycle complete
- SessionContext wired: addAgent auto-spawns, removeAgent auto-kills
- Exit handlers registered: SIGINT/SIGTERM/exit all clean up PTYs
- Ready for Phase 2 (Terminal Emulation): getAgentPty provides access to PTY for terminal data piping
- Ready for terminal rendering: onData event on IPty instances available for emulator input

## Self-Check: PASSED

All files verified present. Both commits (abcfab0, 4d9a22e) verified in git log.

---
*Phase: 01-native-pty-integration*
*Completed: 2026-04-15*
