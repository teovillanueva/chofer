# Feature Landscape

**Domain:** Terminal-based AI agent management and multiplexing
**Researched:** 2026-04-15

## Table Stakes

Features users expect from terminal multiplexers and AI agent management tools. Missing these makes the product feel incomplete.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **PTY-based agent execution** | Core functionality - agents must run as real terminal processes with proper TTY support | High | Requires native PTY bindings (zig-pty or node-pty), terminal emulator integration |
| **Terminal rendering** | Users must see live agent output with colors, cursor positioning, ANSI codes | High | VT parsing required (libghostty-vt from openmux reference) |
| **Session persistence** | Sessions must survive app restart - industry standard (tmux, zellij) | Medium | SQLite already in place, needs worktree path persistence |
| **Multiple concurrent agents** | Core value prop - parallel agent execution across repos | Medium | Already architected, needs PTY lifecycle management |
| **Keyboard navigation** | Fast navigation without mouse - tmux/zellij users expect this | Low | Already exists (Alt+arrows, Alt+1-9) |
| **Input forwarding to focused agent** | Must be able to type into agent terminals | Medium | Requires PTY write + focus tracking |
| **Agent status visibility** | See which agents are running/stopped/errored at a glance | Low | Status indicators in sidebar/tab bar |
| **Process cleanup on exit** | Agents should terminate when app closes (v1) | Low | PTY cleanup on shutdown |
| **Repository isolation** | Agents work in separate worktrees - no file conflicts | Low | Already exists via git worktrees |
| **Sidebar tree view** | Hierarchical view of repos → sessions → agents (familiar from IDEs, file managers) | Low | Already exists |
| **Terminal resize handling** | Terminal dimension changes must propagate to PTYs | Medium | PTY resize API + signal handling |
| **Command palette** | Quick command access via Ctrl+K (VSCode pattern, widely adopted) | Low | Already exists |
| **Confirmation dialogs** | Destructive operations need confirmation (delete repo, remove session) | Low | Already exists |
| **Error visibility** | Clear error messages when operations fail | Low | Toast system exists |

## Differentiators

Features that set Chofer apart from alternatives. Not expected by default, but highly valued.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **No custom AI harness** | Run raw CLI tools (claude, codex) - simpler, more flexible, no API key management | Low | Architectural decision - just spawn processes |
| **Cross-repository agent overview** | See all agent statuses across all repos in one view (aggregate view) | Medium | openmux pattern - snapshot-first, no background PTY materialization |
| **Auto-spawn agents on creation** | Reduce friction - adding agent = it starts immediately | Low | Spawn PTY on agent insert |
| **Terminal scrollback** | Review agent history (build logs, error traces) | Medium | Emulator must maintain scrollback buffer |
| **Session templates** | Quick-start common setups (frontend + backend agents, test + dev) | Medium | JSON templates for session + agent configurations |
| **Agent pause/resume** | Pause long-running agent, resume later (vs kill/restart) | High | SIGSTOP/SIGCONT, preserve PTY state |
| **Terminal search** | Find text in agent output (especially logs, errors) | Medium | Emulator search API (libghostty-vt has this) |
| **Copy mode** | Select and copy terminal text with keyboard (tmux copy-mode pattern) | Medium | Selection state + clipboard integration |
| **Split panes within session** | Multiple agent views side-by-side (vs tabs only) | High | Layout management (vertical/horizontal splits), coordinate calculation |
| **Activity indicators** | Visual shimmer/badge when agent has new output | Low | PTY data event → UI indicator |
| **Keyboard shortcuts everywhere** | No mouse required for any operation | Low | Extension of existing command system |
| **Detach/reattach (v2)** | Background persistence - close terminal, agents keep running | Very High | Shim process architecture (openmux pattern), out of scope v1 |
| **Agent output filtering** | Hide verbose output, show only errors/warnings | Medium | PTY data interception + regex filtering |
| **Workspace-level commands** | Run command across all agents in a session | Medium | Broadcast input to multiple PTYs |
| **Git branch awareness** | Show current branch in session/agent display | Low | Parse git status in worktree |
| **Terminal image support** | Render images in agent output (Kitty graphics protocol) | High | Kitty protocol parser (openmux has this) |

## Anti-Features

Features to explicitly NOT build. These add complexity without aligning with core value proposition.

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| **Built-in git operations** | Scope creep - users have agents to do git operations, git CLI, or IDEs | Let agents handle git via commands |
| **Agent-to-agent communication** | Complexity explosion - coordination, message passing, race conditions | Keep agents independent; users orchestrate via separate commands |
| **Web/mobile UI** | Completely different tech stack, maintenance burden, not terminal-native | Terminal-only is the differentiator |
| **Custom AI API integration** | Becomes an AI platform instead of a multiplexer, requires API key management | Run CLI tools only - simpler, more flexible |
| **Plugin system (v1)** | Increases surface area, security concerns, testing burden | Wait for clear plugin use cases to emerge |
| **Built-in file browser** | Agents can list/edit files, terminal has ls/cd, IDEs exist | Sidebar shows repos/sessions/agents only |
| **Syntax highlighting in terminal** | Terminal emulator job, not multiplexer job | Agents' CLI tools handle their own display |
| **Real-time collaboration** | Massive complexity - conflict resolution, presence, networking | Single-user tool; users can share screen if needed |
| **Agent marketplace** | Premature - need product-market fit first | Users configure agents manually |
| **Background persistence (v1)** | Shim process architecture is complex, defer to v2 (see openmux pattern) | Kill agents on exit for v1 |

## Feature Dependencies

```
PTY execution → Terminal rendering (must have PTY output to render)
Terminal rendering → Input forwarding (can't send input without terminal state)
Terminal rendering → Terminal resize (emulator needs resize events)
PTY execution → Agent status (status derived from PTY lifecycle)
Session persistence → Repository isolation (sessions tied to worktrees)
Terminal rendering → Terminal scrollback (scrollback is emulator feature)
Terminal rendering → Terminal search (search operates on emulator state)
Terminal rendering → Copy mode (selection operates on emulator state)
Split panes → Layout management (panes need coordinate system)
Detach/reattach → Shim process (requires background server architecture)
Terminal rendering → Terminal images (Kitty protocol is VT extension)
```

## MVP Recommendation

### Phase 1: Core Execution (Active milestone)
Prioritize getting agents running and visible:
1. **PTY-based agent execution** - Core functionality
2. **Terminal rendering** - See agent output
3. **Input forwarding** - Interact with agents
4. **Agent lifecycle tracking** - Know what's running
5. **Terminal resize** - Handle viewport changes
6. **Process cleanup** - Proper shutdown

### Phase 2: Enhanced UX
After core execution works:
1. **Terminal scrollback** - Review history
2. **Agent status overview** - Cross-repo visibility (aggregate view pattern)
3. **Activity indicators** - See which agents are active
4. **Auto-spawn on creation** - Reduce friction
5. **Terminal search** - Find in output

### Phase 3: Power User Features
For users managing many agents:
1. **Copy mode** - Terminal text selection
2. **Session templates** - Quick-start configs
3. **Split panes** - Side-by-side views
4. **Agent pause/resume** - Control execution
5. **Git branch awareness** - Context in UI

### Defer to v2
Complex features requiring major architecture:
- **Detach/reattach** - Requires shim process (openmux pattern)
- **Agent output filtering** - Needs clear use cases first
- **Workspace-level commands** - Broadcast complexity
- **Terminal images** - Kitty protocol support

## Comparison to Existing Tools

### vs tmux/zellij (Terminal Multiplexers)
**Chofer adds:**
- AI agent-specific lifecycle (not just shells)
- Repository/session hierarchy (not just flat panes)
- Agent status tracking (running/stopped/error)
- Cross-repository overview

**Chofer removes:**
- Generic session management (focused on AI agents only)
- Complex keybinding customization (opinionated defaults)

### vs Conductor.build (AI Agent Manager)
**Chofer adds:**
- Terminal-native UI (no web browser)
- Raw CLI tool support (no custom AI harness)
- Offline operation (no cloud dependency)

**Chofer removes:**
- Web UI (terminal only)
- Agent orchestration DSL (manual configuration)
- Multi-user collaboration (single-user)

### vs Claude Code CLI (standalone)
**Chofer adds:**
- Multiple agents in parallel
- Repository isolation
- Persistent sessions
- Agent overview across repos

**Claude Code remains better for:**
- Single focused task
- No overhead
- Simplest possible setup

## Implementation Notes

### Terminal Emulation Strategy
Reference: openmux uses libghostty-vt (native Zig library) for VT parsing
- **Recommended:** Extract ITerminalEmulator pattern from openmux
- **Key interfaces:** write(), resize(), getDirtyUpdate(), getTerminalState(), search()
- **Optimization:** Dirty terminal updates (only changed rows, not full state)
- **Already proven:** Works with Bun + @opentui/solid stack

### Agent Lifecycle States
```
[Created] → [Starting] → [Running] → [Stopped]
                ↓            ↓
            [Error]      [Error]
```

States:
- **Created**: Agent record exists, no PTY yet
- **Starting**: PTY spawning in progress
- **Running**: PTY alive, process active
- **Stopped**: PTY exited cleanly (exit code 0), keep in list
- **Error**: PTY spawn failed or crashed (exit code ≠ 0)

### Aggregate View Pattern (from openmux)
For cross-repository agent overview:
- **Snapshot-first**: Don't materialize background PTYs
- **Stable identity**: sessionId + agentId as row key
- **Live overlay**: Active session gets live PTY data
- **Activity tracking**: Subscribe to PTY events, mirror to saved rows
- **Preview on demand**: Load agent terminal when selected

Avoids pitfalls:
- Background PTY materialization (memory/CPU waste)
- Ghost rows for non-existent agents
- Wrong metadata following wrong rows
- Unstable selection during fast navigation

## Sources

**HIGH confidence:**
- openmux architecture (reference codebase at `/references/openmux/`)
- Chofer existing codebase (command palette, sidebar, SQLite, contexts)
- Terminal multiplexer patterns (PTY management, terminal emulation, session persistence)

**MEDIUM confidence:**
- tmux/zellij feature expectations (based on training data, widely documented)
- Claude Code CLI capabilities (based on official Anthropic releases)
- Terminal emulation best practices (VT parsing, scrollback, copy mode)

**LOW confidence (needs validation):**
- Conductor.build specific features (limited public information, no web access)
- Codex CLI current status (OpenAI product may have changed since training cutoff)
- Agent pause/resume complexity (implementation details TBD)

## Confidence Assessment

| Area | Level | Rationale |
|------|-------|-----------|
| Table stakes | HIGH | openmux reference + terminal multiplexer patterns well-established |
| Core differentiators | HIGH | Architectural decisions already in PROJECT.md + proven patterns |
| Advanced features | MEDIUM | Patterns proven (openmux) but Chofer-specific adaptation needed |
| Anti-features | HIGH | Clear scope boundaries from PROJECT.md + openmux lessons |
| Dependencies | HIGH | Direct from technical architecture requirements |
