---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: planning
stopped_at: Phase 3 context gathered
last_updated: "2026-04-15T21:26:57.315Z"
progress:
  total_phases: 7
  completed_phases: 2
  total_plans: 5
  completed_plans: 5
---

# Project State: Chofer

**Last Updated:** 2026-04-15
**Status:** Ready to plan

## Project Reference

**Core Value:** Developers can spawn, monitor, and interact with multiple AI coding agents across repos from a single organized TUI

**Current Focus:** Phase 2 - Terminal Emulation (Complete - 3 of 3 plans done)

**Key Context:**
- Terminal multiplexer for AI agents (claude, codex) running in embedded PTYs
- Stack: Bun + Solid.js + @opentui + zig-pty + libghostty-vt
- Reference implementation: openmux (proven patterns for PTY lifecycle, terminal emulation)
- Existing: TUI skeleton, repo/session/agent CRUD, command palette, sidebar, SQLite persistence
- Missing: PTY execution, terminal rendering (all active requirements)

## Current Position

**Phase:** 02-terminal-emulation
**Plan:** 3 of 3 complete
**Task:** All tasks complete for Plan 03
**Status:** Phase 02 Complete

**Progress:**
```
[██████████] 100% (5/5 plans complete)
```

## Performance Metrics

**Phases:**
- Total: 7
- Complete: 2
- In progress: 0
- Remaining: 5

**Requirements:**
- Total v1: 19
- Complete: 8
- In progress: 0
- Remaining: 11

**Plans:**
- Total: 5 (Phase 1: 2, Phase 2: 3)
- Complete: 5
- Failed: 0

| Phase | Plan | Duration | Tasks | Files |
|-------|------|----------|-------|-------|
| 01    | 01   | 25min    | 2     | 31    |
| 01    | 02   | 28min    | 2     | 5     |
| 02    | 01   | 9min     | 2     | 26    |
| 02    | 02   | 10min    | 3     | 14    |
| 02    | 03   | 2min     | 1     | 3     |

**Velocity:** 15min per plan (5 samples)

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
| 2026-04-15 | Pin Ghostty to commit 79a470d (openmux-compatible) | Current HEAD requires Zig 0.15.2 exact minor match | Stable build baseline for Phase 2 |
| 2026-04-15 | Use Zig 0.15.2 for zig-ghostty-wrapper builds | Ghostty enforces minor==15 version check | Multi-Zig-version build system |
| 2026-04-15 | Include key_event.zig and key_encode.zig in wrapper | main.zig imports them for complete export table | Avoids future Phase 5 re-extraction |
| 2026-04-15 | Simplified ITerminalEmulator to v1 subset (12 methods) | Skip search/kitty/title for v1, add later | Clean interface for Phase 3 consumers |
| 2026-04-15 | Zero-allocation cell pool for viewport reads | Reuse GhosttyCell objects, avoid GC pressure | High-frequency terminal output performance |
| 2026-04-15 | Default color resolution when native reports (0,0,0) | Matches openmux pattern, correct for unset colors | Consistent cell rendering |
| 2026-04-15 | 10,000 line scrollback limit per emulator | User decision from planning phase | Consistent memory usage per agent |
| 2026-04-15 | Idempotent dispose pattern for emulator cleanup | Double-dispose safe from onExit + killAgent paths | No resource leak edge cases |

### Active TODOs

- [x] Extract zig-pty from openmux reference
- [x] Set up Zig build toolchain for native libraries
- [x] Extend Agent type and DB schema for PTY tracking
- [x] Execute Plan 02: PTY service layer and spawn lifecycle
- [x] Begin Phase 02: Terminal Emulation
- [x] Build libghostty-vt.dylib from Ghostty source
- [x] Execute Plan 02: TypeScript emulator layer (FFI bindings)
- [x] Execute Plan 03: Emulator-PTY integration wiring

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
- Plan 02-03 executed: Emulator-PTY integration wiring
- Created src/services/emulator.ts managing activeEmulators Map keyed by agent ID
- Wired PTY onData -> emulator.write() in spawnAgent
- Tied emulator lifecycle to PTY lifecycle (create/dispose on spawn/exit/kill)
- Phase 02 (Terminal Emulation) fully complete: 3/3 plans done

### Last Session
- **Stopped at:** Phase 3 context gathered
- **Timestamp:** 2026-04-15T21:14:13Z

### Next Steps
1. Begin Phase 03: Terminal context wiring
2. Connect emulator state to Solid.js reactive context

### Context for Next Session
If resuming after interruption:
- Phase 01 complete: zig-pty built with Zig 0.16, PTY service wired
- Phase 02 complete: libghostty-vt built, TypeScript emulator layer operational, PTY-emulator integration wired
- Key files: src/terminal/ (11 production files), src/services/emulator.ts, native/zig-ghostty-wrapper/
- Emulator service: createAgentEmulator/getAgentEmulator/disposeAgentEmulator from src/services/emulator.ts
- Entry point: `createEmulator(cols, rows)` from `src/terminal/index.ts`
- Interface: `ITerminalEmulator` in `src/terminal/emulator-interface.ts`
- Build ghostty-vt: `cd native/zig-ghostty-wrapper && /opt/homebrew/opt/zig@0.15/bin/zig build -Doptimize=ReleaseFast`
- Build zig-pty: `cd native/zig-pty && zig build -Doptimize=ReleaseFast`
- Run tests: `bun test src/terminal/`

---
*State tracking initialized: 2026-04-15*
*Last updated: 2026-04-15T21:14:13Z*
