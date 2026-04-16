# Requirements: Chofer

**Defined:** 2026-04-15
**Core Value:** Developers can spawn, monitor, and interact with multiple AI coding agents across repos from a single organized TUI

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### PTY Execution

- [x] **PTY-01**: User can spawn a claude CLI agent in a session's worktree as a real terminal process
- [x] **PTY-02**: User can spawn a codex CLI agent in a session's worktree as a real terminal process
- [x] **PTY-03**: Agent PTY is spawned automatically when user creates an agent
- [x] **PTY-04**: Agent's CLI session ID (UUID) is stored so conversations can be resumed after restart

### Terminal Rendering

- [x] **TERM-01**: User can see live agent terminal output with colors and ANSI formatting
- [x] **TERM-02**: Terminal rendering uses dirty-row updates (only changed rows re-render)
- [x] **TERM-03**: User can scroll up through agent's terminal history (scrollback buffer)

### Input

- [x] **INPT-01**: User can type into the focused agent's terminal (keyboard input forwarded to PTY)
- [x] **INPT-02**: Special keys (Ctrl+C, arrows, etc.) are correctly encoded and forwarded to PTY
- [x] **INPT-03**: TUI shortcuts (Ctrl+K, Alt+arrows) are intercepted before reaching the PTY

### Agent Lifecycle

- [ ] **LIFE-01**: Agent status updates in real-time (idle → running → stopped/error)
- [ ] **LIFE-02**: When agent's CLI process exits, agent is marked "stopped" and kept in the list
- [ ] **LIFE-03**: User can restart a stopped agent, resuming the CLI session via stored session ID
- [x] **LIFE-04**: All agent processes are killed when Chofer exits

### Terminal Resize

- [ ] **RSIZ-01**: Terminal dimension changes propagate to all active PTYs
- [ ] **RSIZ-02**: Resize is debounced and atomic (emulator + PTY synchronized)

### Activity & Status

- [x] **ACTV-01**: Agents with new unread output show a visual activity indicator in sidebar/tabs
- [x] **ACTV-02**: Activity indicator clears when user views that agent's terminal

### Git Context

- [x] **GIT-01**: Current git branch is displayed in session/agent UI

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Overview

- **OVER-01**: Cross-repo agent status overview (aggregate view across all repos)

### Enhanced Terminal

- **TERM-04**: User can search text in agent terminal output
- **TERM-05**: User can select and copy terminal text with keyboard (copy mode)

### Power User

- **POWR-01**: User can create sessions from templates (predefined agent configurations)
- **POWR-02**: User can pause/resume agents (SIGSTOP/SIGCONT)
- **POWR-03**: Split panes — multiple agent views side-by-side within a session

### Background Persistence

- **BKGD-01**: Agent processes survive Chofer exit (detach/reattach via shim process)
- **BKGD-02**: User can reattach to running background agents on Chofer restart

## Out of Scope

| Feature | Reason |
|---------|--------|
| Custom AI harness / API integration | Chofer runs raw CLI tools, not its own AI layer |
| Agent-to-agent communication | Complexity explosion, agents stay independent |
| Web / mobile UI | Terminal-native is the differentiator |
| Built-in git operations | Agents handle git; users have CLI and IDEs |
| Plugin system | Premature — wait for clear use cases |
| Built-in file browser | Agents can list/edit files, terminal has ls/cd |
| Real-time collaboration | Single-user tool |
| Terminal image support (Kitty) | Complex, defer until core is solid |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| PTY-01 | Phase 1 | Complete |
| PTY-02 | Phase 1 | Complete |
| PTY-03 | Phase 1 | Complete |
| PTY-04 | Phase 1 | Complete |
| TERM-01 | Phase 2 | Complete |
| TERM-02 | Phase 2 | Complete |
| TERM-03 | Phase 2 | Complete |
| INPT-01 | Phase 5 | Complete |
| INPT-02 | Phase 5 | Complete |
| INPT-03 | Phase 5 | Complete |
| LIFE-01 | Phase 6 | Pending |
| LIFE-02 | Phase 6 | Pending |
| LIFE-03 | Phase 6 | Pending |
| LIFE-04 | Phase 1 | Complete |
| RSIZ-01 | Phase 7 | Pending |
| RSIZ-02 | Phase 7 | Pending |
| ACTV-01 | Phase 4 | Complete |
| ACTV-02 | Phase 4 | Complete |
| GIT-01 | Phase 4 | Complete |

**Coverage:**
- v1 requirements: 19 total
- Mapped to phases: 19 ✓
- Unmapped: 0

**Phase distribution:**
- Phase 1 (Native PTY Integration): 5 requirements
- Phase 2 (Terminal Emulation): 3 requirements
- Phase 3 (Context Layer Integration): 0 requirements (enables coordination)
- Phase 4 (Terminal View Rendering): 3 requirements
- Phase 5 (Input Forwarding): 3 requirements
- Phase 6 (Lifecycle Management): 3 requirements
- Phase 7 (Terminal Resize): 2 requirements

---
*Requirements defined: 2026-04-15*
*Last updated: 2026-04-15 after roadmap creation*
