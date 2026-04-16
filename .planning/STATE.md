---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: executing
stopped_at: "Completed 05-01-PLAN.md"
last_updated: "2026-04-16T02:05:00Z"
progress:
  total_phases: 7
  completed_phases: 4
  total_plans: 10
  completed_plans: 9
  percent: 90
---

# Project State: Chofer

**Last Updated:** 2026-04-16
**Status:** Executing Phase 05

## Project Reference

**Core Value:** Developers can spawn, monitor, and interact with multiple AI coding agents across repos from a single organized TUI

**Current Focus:** Phase 5 - Input Forwarding (1 of 2 plans done)

**Key Context:**
- Terminal multiplexer for AI agents (claude, codex) running in embedded PTYs
- Stack: Bun + Solid.js + @opentui + zig-pty + libghostty-vt
- Reference implementation: openmux (proven patterns for PTY lifecycle, terminal emulation)
- Existing: TUI skeleton, repo/session/agent CRUD, command palette, sidebar, SQLite persistence
- Missing: PTY execution, terminal rendering (all active requirements)

## Current Position

**Phase:** 05-input-forwarding
**Plan:** 1 of 2 complete
**Task:** All tasks complete for Plan 01
**Status:** Plan 05-01 Complete

**Progress:**
[█████████░] 90%
[█████████░] 90% (9/10 plans complete)

## Performance Metrics

**Phases:**
- Total: 7
- Complete: 4
- In progress: 1
- Remaining: 2

**Requirements:**
- Total v1: 19
- Complete: 11
- In progress: 0
- Remaining: 8

**Plans:**
- Total: 10 (Phase 1: 2, Phase 2: 3, Phase 3: 1, Phase 4: 2, Phase 5: 2)
- Complete: 9
- Failed: 0

| Phase | Plan | Duration | Tasks | Files |
|-------|------|----------|-------|-------|
| 01    | 01   | 25min    | 2     | 31    |
| 01    | 02   | 28min    | 2     | 5     |
| 02    | 01   | 9min     | 2     | 26    |
| 02    | 02   | 10min    | 3     | 14    |
| 02    | 03   | 2min     | 1     | 3     |
| 03    | 01   | 6min     | 3     | 6     |
| 04    | 01   | 7min     | 2     | 6     |

| 04    | 02   | 4min     | 2     | 10    |
| 05    | 01   | 5min     | 2     | 10    |

**Velocity:** 10min per plan (9 samples)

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
| 2026-04-15 | DI-based createTerminalManager for testability | Tests instantiate manager directly with mock emulators, no JSX/component tree needed | Clean unit tests for reactive bridge |
| 2026-04-15 | Module-level bridge for TerminalContext lifecycle | Avoids circular SessionContext<->TerminalContext imports | Safe cross-context communication |
| 2026-04-15 | Added [test] preload to bunfig.toml | bun test needs explicit preload for @opentui/solid JSX transform | Tests can import .tsx modules |
- [Phase 03]: DI-based createTerminalManager for testability (tests instantiate directly with mock emulators)
- [Phase 03]: Module-level bridge functions avoid circular SessionContext<->TerminalContext imports
- [Phase 04]: Used @opentui/core TextAttributes bitmask values directly (BOLD=1, DIM=2, ITALIC=4, UNDERLINE=8, STRIKETHROUGH=128)
- [Phase 04]: Block cursor as reverse video (swap fg/bg, bg=WHITE) matching openmux pattern
- [Phase 04]: Row cache for instant tab switching; filled on full updates, reused on incremental
- [Phase 04]: onSizeChange callback with BoxRenderable `this` binding for dimension tracking
- [Phase 04]: Shared activity state helper in src/lib/activity.ts for TabBar and Sidebar
- [Phase 04]: v1 activity heuristic: active/idle/none states; needs-input deferred to future version
- [Phase 04]: Git panel polling with skip-if-running guard prevents overlapping git commands
- [Phase 04]: Activity dots use TerminalContext version vs last-seen-version for unread detection
- [Phase 05]: Replaced errore dependency with try/catch for native encoder fallback (simpler, no external dependency)
- [Phase 05]: Dual-path key encoding: native Ghostty FFI encoder tried first, TypeScript fallback when unavailable

### Active TODOs

- [x] Extract zig-pty from openmux reference
- [x] Set up Zig build toolchain for native libraries
- [x] Extend Agent type and DB schema for PTY tracking
- [x] Execute Plan 02: PTY service layer and spawn lifecycle
- [x] Begin Phase 02: Terminal Emulation
- [x] Build libghostty-vt.dylib from Ghostty source
- [x] Execute Plan 02: TypeScript emulator layer (FFI bindings)
- [x] Execute Plan 03: Emulator-PTY integration wiring
- [x] Execute Plan 03-01: TerminalContext reactive bridge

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
- Plan 05-01 executed: Key encoding infrastructure
- Created src/terminal/key-encoder-types.ts with KeyEncoderOptions and KeyboardEvent interfaces
- Created src/terminal/key-encoder-fallback.ts with conservative TypeScript fallback encoder
- Created src/terminal/key-encoder-native.ts with native Ghostty FFI encoder
- Created src/terminal/key-encoder.ts adapter with encodeKeyForEmulator() entry point
- Extended ITerminalEmulator with getKittyKeyboardFlags() and getMode()
- Added 13 key encoding FFI symbol declarations to ffi.ts
- 34 unit tests pass for fallback encoder

### Last Session
- **Stopped at:** Completed 05-01-PLAN.md
- **Timestamp:** 2026-04-16T02:05:00Z

### Next Steps
1. Execute Plan 05-02: Focus mode, input forwarding, paste handling, visual feedback
2. Continue to Phase 06: Lifecycle Management

### Context for Next Session
If resuming after interruption:
- Phase 01-04 complete: zig-pty, libghostty-vt, PTY service, emulator layer, TerminalContext, rendering, activity, git panel
- Phase 05 Plan 01 complete: Key encoding infrastructure (encodeKeyForEmulator, dual-path native + fallback)
- Key new files: src/terminal/key-encoder.ts, key-encoder-types.ts, key-encoder-fallback.ts, key-encoder-native.ts
- encodeKeyForEmulator() is the main entry point Plan 02 will use in the keyboard handler
- ITerminalEmulator now has getKittyKeyboardFlags() and getMode() for mode-aware encoding
- Run tests: `bun test src/terminal/__tests__/key-encoder-fallback.test.ts`

---
*State tracking initialized: 2026-04-15*
*Last updated: 2026-04-16T00:28:52Z*
