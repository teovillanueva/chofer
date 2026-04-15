---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: executing
stopped_at: Phase 2 context gathered
last_updated: "2026-04-15T20:04:48.891Z"
progress:
  total_phases: 7
  completed_phases: 1
  total_plans: 2
  completed_plans: 2
---

# Project State: Chofer

**Last Updated:** 2026-04-15
**Status:** In Progress

## Project Reference

**Core Value:** Developers can spawn, monitor, and interact with multiple AI coding agents across repos from a single organized TUI

**Current Focus:** Phase 1 - Native PTY Integration (COMPLETE - all plans done)

**Key Context:**
- Terminal multiplexer for AI agents (claude, codex) running in embedded PTYs
- Stack: Bun + Solid.js + @opentui + zig-pty + libghostty-vt
- Reference implementation: openmux (proven patterns for PTY lifecycle, terminal emulation)
- Existing: TUI skeleton, repo/session/agent CRUD, command palette, sidebar, SQLite persistence
- Missing: PTY execution, terminal rendering (all active requirements)

## Current Position

**Phase:** 01-native-pty-integration
**Plan:** 2 of 2 complete
**Task:** All tasks complete for Plan 02
**Status:** Phase 01 complete, ready for Phase 02

**Progress:**
```
[███░░░░░░░░░░░░░░░░░] 14% (1/7 phases complete)
```

## Performance Metrics

**Phases:**
- Total: 7
- Complete: 1
- In progress: 0
- Remaining: 6

**Requirements:**
- Total v1: 19
- Complete: 5
- In progress: 0
- Remaining: 14

**Plans:**
- Total: 2 (Phase 1)
- Complete: 2
- Failed: 0

| Phase | Plan | Duration | Tasks | Files |
|-------|------|----------|-------|-------|
| 01    | 01   | 25min    | 2     | 31    |
| 01    | 02   | 28min    | 2     | 5     |

**Velocity:** 26min per plan (2 samples)

## Accumulated Context

### Decisions Made

| Date | Decision | Rationale | Impact |
|------|----------|-----------|--------|
| 2026-04-15 | Use zig-pty + libghostty-vt for PTY/emulation | Proven in openmux, Bun-compatible, avoids node-pty issues | Foundation for Phase 1-2 |
| 2026-04-15 | Bottom-up phase order (native → service → context → UI) | Dependencies require foundation before higher layers | 7-phase structure |
| 2026-04-15 | AsyncDisposableStack pattern for cleanup | Prevents FD leaks and zombie processes (openmux lesson) | Built into Phase 1 from start |
| 2026-04-15 | Kill agents on exit (v1), defer background persistence to v2 | Simplifies lifecycle, reduces complexity | LIFE-04 in Phase 1 |
| 2026-04-15 | Created sync.zig wrapping pthreads for Zig 0.16 | std.Thread.Mutex/Condition/sleep removed in Zig 0.16; Io-based API too invasive | All native sync uses sync.zig |
| 2026-04-15 | Used std.mem.zeroes for pthread init | PTHREAD_MUTEX_INITIALIZER macro not translatable by Zig cImport | Portable POSIX-compliant |
| 2026-04-15 | UUID v4 generated at agent creation time | cliSessionId available before PTY spawn, stored in DB immediately | All agents have CLI session IDs |
| 2026-04-15 | killAllAgents synchronous for exit handlers | SIGINT/SIGTERM need fast cleanup before process.exit() | Clean shutdown guaranteed |
| 2026-04-15 | Spawn failures set agent status to error, no auto-retry | User decision from planning phase | Explicit error state in UI |
| 2026-04-15 | Separate onExit handlers: pty.ts for DB, SessionContext for reactive state | Avoids coupling service layer to UI framework | Clean separation of concerns |

### Active TODOs

- [x] Extract zig-pty from openmux reference
- [x] Set up Zig build toolchain for native libraries
- [x] Extend Agent type and DB schema for PTY tracking
- [x] Execute Plan 02: PTY service layer and spawn lifecycle
- [ ] Begin Phase 02: Terminal Emulation

### Known Blockers

None currently.

### Research Insights

**From research/SUMMARY.md:**
- Phase 1-2 need deeper research (native library extraction, FFI bindings)
- Phases 3-7 use standard patterns (Solid.js contexts, OpenTUI, Unix signals)
- Critical pitfalls: FD leaks, zombie processes, resize races, input conflicts, buffer overflow
- All pitfalls have proven mitigation patterns in openmux

**Risk areas:**
- Native library extraction complexity (Medium risk -- RESOLVED in Plan 01)
- Scrollback archiving strategy (Low risk, defer to v2 if needed)

## Session Continuity

### What Just Happened
- Plan 02 executed: PTY service module created, wired into SessionContext and exit handlers
- spawnAgent/killAgent/killAllAgents/cleanupOrphans lifecycle fully functional
- Exit handlers (SIGINT/SIGTERM/exit) registered for clean shutdown
- Phase 01 (Native PTY Integration) is now COMPLETE

### Last Session
- **Stopped at:** Phase 2 context gathered
- **Timestamp:** 2026-04-15T19:45:31Z

### Next Steps
1. Phase 01 complete -- proceed to Phase 02 (Terminal Emulation)
2. Plan Phase 02 if not already planned

### Context for Next Session
If resuming after interruption:
- Phase 01 complete: zig-pty built, PTY service wired, spawn lifecycle operational
- Key files: native/zig-pty/, src/services/pty.ts, src/contexts/SessionContext.tsx, src/index.tsx
- Build: `cd native/zig-pty && zig build -Doptimize=ReleaseFast`
- PTY service exports: spawnAgent, killAgent, killAllAgents, getAgentPty, cleanupOrphans

---
*State tracking initialized: 2026-04-15*
*Last updated: 2026-04-15T19:45:31Z*
