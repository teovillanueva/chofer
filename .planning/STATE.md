# Project State: Chofer

**Last Updated:** 2026-04-15
**Status:** Planning

## Project Reference

**Core Value:** Developers can spawn, monitor, and interact with multiple AI coding agents across repos from a single organized TUI

**Current Focus:** Phase 1 - Native PTY Integration (pending planning)

**Key Context:**
- Terminal multiplexer for AI agents (claude, codex) running in embedded PTYs
- Stack: Bun + Solid.js + @opentui + zig-pty + libghostty-vt
- Reference implementation: openmux (proven patterns for PTY lifecycle, terminal emulation)
- Existing: TUI skeleton, repo/session/agent CRUD, command palette, sidebar, SQLite persistence
- Missing: PTY execution, terminal rendering (all active requirements)

## Current Position

**Phase:** Not started
**Plan:** None
**Task:** None
**Status:** Awaiting `/gsd:plan-phase 1`

**Progress:**
```
[░░░░░░░░░░░░░░░░░░░░] 0% (0/7 phases complete)
```

## Performance Metrics

**Phases:**
- Total: 7
- Complete: 0
- In progress: 0
- Remaining: 7

**Requirements:**
- Total v1: 19
- Complete: 0
- In progress: 0
- Remaining: 19

**Plans:**
- Total: 0 (phases not yet planned)
- Complete: 0
- Failed: 0

**Velocity:** N/A (no completed phases)

## Accumulated Context

### Decisions Made

| Date | Decision | Rationale | Impact |
|------|----------|-----------|--------|
| 2026-04-15 | Use zig-pty + libghostty-vt for PTY/emulation | Proven in openmux, Bun-compatible, avoids node-pty issues | Foundation for Phase 1-2 |
| 2026-04-15 | Bottom-up phase order (native → service → context → UI) | Dependencies require foundation before higher layers | 7-phase structure |
| 2026-04-15 | AsyncDisposableStack pattern for cleanup | Prevents FD leaks and zombie processes (openmux lesson) | Built into Phase 1 from start |
| 2026-04-15 | Kill agents on exit (v1), defer background persistence to v2 | Simplifies lifecycle, reduces complexity | LIFE-04 in Phase 1 |

### Active TODOs

- [ ] Plan Phase 1 (Native PTY Integration) - 5 requirements
- [ ] Extract zig-pty and libghostty-vt from openmux reference
- [ ] Set up Zig build toolchain for native libraries

### Known Blockers

None currently. Research complete, roadmap approved.

### Research Insights

**From research/SUMMARY.md:**
- Phase 1-2 need deeper research (native library extraction, FFI bindings)
- Phases 3-7 use standard patterns (Solid.js contexts, OpenTUI, Unix signals)
- Critical pitfalls: FD leaks, zombie processes, resize races, input conflicts, buffer overflow
- All pitfalls have proven mitigation patterns in openmux

**Risk areas:**
- Native library extraction complexity (Medium risk, mitigate with extra Phase 1 time)
- Scrollback archiving strategy (Low risk, defer to v2 if needed)

## Session Continuity

### What Just Happened
- Roadmap created with 7 phases (standard granularity)
- All 19 v1 requirements mapped to phases (100% coverage)
- Success criteria derived using goal-backward thinking (2-5 observable behaviors per phase)
- STATE.md initialized for project memory

### Next Steps
1. Run `/gsd:plan-phase 1` to decompose Phase 1 into executable plans
2. Phase 1 will create plans for: zig-pty extraction, PTY service layer, spawn/cleanup lifecycle
3. After Phase 1 complete, proceed to Phase 2 (Terminal Emulation)

### Context for Next Session
If resuming after interruption:
- Roadmap structure: 7 phases, bottom-up dependency order
- Current milestone: Phase 1 (Native PTY Integration)
- Phase 1 scope: PTY-01, PTY-02, PTY-03, PTY-04, LIFE-04 (5 requirements)
- Reference code: `/Users/teovillanueva/chofer/references/openmux/native/zig-pty/`
- Success criteria: Agents spawn automatically, session IDs persist, clean exit, no FD leaks

---
*State tracking initialized: 2026-04-15*
