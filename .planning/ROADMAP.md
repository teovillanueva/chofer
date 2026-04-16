# Roadmap: Chofer

**Created:** 2026-04-15
**Granularity:** Standard
**Total Phases:** 7

## Overview

This roadmap delivers PTY-based AI agent execution with terminal rendering in a TUI multiplexer. Phases follow bottom-up dependency order: native layer → emulation → context → rendering → input → lifecycle → resize.

## Phases

- [x] **Phase 1: Native PTY Integration** - Spawn agent processes with PTY, read/write I/O, cleanup
- [x] **Phase 2: Terminal Emulation** - Parse VT sequences, maintain screen buffer, scrollback
- [x] **Phase 3: Context Layer Integration** - Bridge PTY layer with Solid.js reactivity, subscription management
- [x] **Phase 4: Terminal View Rendering** - Render agent output in TUI with dirty-row optimization
- [x] **Phase 5: Input Forwarding** - Route keyboard input to focused agent PTY (completed 2026-04-16)
- [ ] **Phase 6: Lifecycle Management** - Track agent status, restart agents, exit cleanup
- [ ] **Phase 7: Terminal Resize** - Propagate dimension changes to PTYs

## Phase Details

### Phase 1: Native PTY Integration
**Goal:** Agents run as real terminal processes with full I/O lifecycle management

**Depends on:** Nothing (foundation phase)

**Requirements:** PTY-01, PTY-02, PTY-03, PTY-04, LIFE-04

**Success Criteria** (what must be TRUE):
1. User creates a claude agent and the CLI spawns automatically in the session worktree
2. User creates a codex agent and the CLI spawns automatically in the session worktree
3. Agent CLI session ID is persisted to SQLite so it can resume after Chofer restarts
4. When Chofer exits, all agent processes terminate cleanly with no zombie processes
5. PTY file descriptors are properly closed when agents are removed (no FD leaks)

**Plans:** 2 plans

Plans:
- [x] 01-01-PLAN.md — Extract zig-pty native library, extend DB schema and Agent type for PTY tracking
- [x] 01-02-PLAN.md — Create PTY service, wire spawn/cleanup into SessionContext and exit handlers

---

### Phase 2: Terminal Emulation
**Goal:** Agent terminal output is correctly parsed and buffered with ANSI/VT support

**Depends on:** Phase 1

**Requirements:** TERM-01, TERM-02, TERM-03

**Success Criteria** (what must be TRUE):
1. User sees agent terminal output with colors, bold, cursor positioning intact (not raw ANSI codes)
2. Terminal updates render only changed rows (dirty-row optimization working)
3. User can scroll up through agent terminal history beyond visible viewport
4. Terminal correctly handles alternate screen (vim, less) and restores to normal screen on exit

**Plans:** 3/3 plans executed

Plans:
- [x] 02-01-PLAN.md — Extract and build native libghostty-vt library with Ghostty submodule
- [x] 02-02-PLAN.md — Create TypeScript emulator layer (types, FFI bindings, ChoferEmulator)
- [x] 02-03-PLAN.md — Wire emulator into PTY service for automatic output parsing

---

### Phase 3: Context Layer Integration
**Goal:** PTY lifecycle is managed through Solid.js reactive context with proper cleanup

**Depends on:** Phase 1, Phase 2

**Requirements:** (Enables multi-agent coordination, no direct requirement mappings)

**Success Criteria** (what must be TRUE):
1. User can create multiple agents in the same session and all PTYs remain accessible
2. When user switches between sessions, each session's agents persist their PTY references
3. When user deletes an agent, PTY subscription is cleaned up and no memory leaks occur
4. Agent PTY state is accessible across components via TerminalContext

**Plans:** 1 plan

Plans:
- [x] 03-01-PLAN.md — Create TerminalContext with version-signal bridge, scroll state, and lifecycle wiring

---

### Phase 4: Terminal View Rendering
**Goal:** Agent terminal output renders in the TUI content area with activity indicators

**Depends on:** Phase 1, Phase 2, Phase 3

**Requirements:** ACTV-01, ACTV-02, GIT-01

**Success Criteria** (what must be TRUE):
1. User sees live agent terminal output rendering smoothly in the content area (no flicker)
2. When agent has new unread output, a visual activity indicator appears in sidebar and tabs
3. When user focuses an agent with new output, the activity indicator clears
4. Current git branch displays in the session/agent UI
5. Multiple agents can be viewed in different tabs without rendering interference

**Plans:** 2 plans

Plans:
- [x] 04-01-PLAN.md — Terminal rendering core (RGBA cache, cell renderer, TerminalView) wired into ContentArea
- [x] 04-02-PLAN.md — Activity indicators in tabs/sidebar, git context panel, toggle command

---

### Phase 5: Input Forwarding
**Goal:** Keyboard input routes to focused agent with correct encoding for interactive CLIs

**Depends on:** Phase 4

**Requirements:** INPT-01, INPT-02, INPT-03

**Success Criteria** (what must be TRUE):
1. User can type into the focused agent and text appears in the agent's terminal
2. Special keys (Ctrl+C, arrow keys, Tab) are correctly encoded and forwarded to the PTY
3. TUI shortcuts (Ctrl+K for palette, Alt+arrows for navigation) intercept before reaching PTY
4. User can use interactive CLI tools (vim, interactive prompts) within agent terminals without conflicts

**Plans:** 2/2 plans complete

Plans:
- [ ] 05-01-PLAN.md — Key encoding infrastructure (FFI symbols, emulator interface, native + fallback encoder)
- [ ] 05-02-PLAN.md — Focus mode state, keyboard forwarding, paste, UI feedback (cyan border, status bar, cursor removal)

---

### Phase 6: Lifecycle Management
**Goal:** Agent status is tracked and visible, agents can be restarted, exit cleanup is robust

**Depends on:** Phase 1, Phase 2, Phase 3, Phase 4, Phase 5

**Requirements:** LIFE-01, LIFE-02, LIFE-03

**Success Criteria** (what must be TRUE):
1. Agent status updates in real-time (idle → running → stopped/error visible in UI)
2. When agent CLI process exits, agent remains in the list marked "stopped" (not removed)
3. User can restart a stopped agent and it resumes the CLI session using stored session ID
4. Multiple agents run concurrently in the same session worktree without process conflicts
5. Exit handlers fire on SIGINT/SIGTERM/uncaughtException and clean up all agent processes

**Plans:** TBD

---

### Phase 7: Terminal Resize
**Goal:** Terminal dimension changes propagate to all PTYs without visual corruption

**Depends on:** Phase 4

**Requirements:** RSIZ-01, RSIZ-02

**Success Criteria** (what must be TRUE):
1. When user resizes the terminal window, all active agent PTYs receive updated dimensions
2. Terminal emulator and PTY resize happen atomically (no visual corruption or cursor misalignment)
3. Resize events are debounced to avoid excessive SIGWINCH signals during drag
4. After resize, agent terminal output continues rendering correctly at new dimensions

**Plans:** TBD

---

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Native PTY Integration | 2/2 | Complete | 2026-04-15 |
| 2. Terminal Emulation | 3/3 | Complete | 2026-04-15 |
| 3. Context Layer Integration | 1/1 | Complete | 2026-04-15 |
| 4. Terminal View Rendering | 2/2 | Complete | 2026-04-16 |
| 5. Input Forwarding | 2/2 | Complete   | 2026-04-16 |
| 6. Lifecycle Management | 0/0 | Not started | - |
| 7. Terminal Resize | 0/0 | Not started | - |

**Overall Progress:** 4/7 phases complete (57%)

## Notes

- Phases 1-2 (Native PTY + Terminal Emulation) may require deeper research during planning due to native library extraction complexity (zig-pty, libghostty-vt)
- All other phases use standard patterns (Solid.js contexts, OpenTUI rendering, Unix signals)
- Research identified AsyncDisposableStack pattern from openmux for resource cleanup - skipped for Phase 1 in favor of simpler Map + explicit cleanup (per research recommendation)
- Phase 3 has no direct requirement mappings but is essential for multi-agent coordination and subscription management

---
*Last updated: 2026-04-16*
