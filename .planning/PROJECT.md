# Chofer

## What This Is

A terminal-based multiplexer for managing multiple AI coding agents (Claude CLI, Codex CLI) across multiple repositories in parallel. Think Conductor.build but native to the terminal — no custom AI harness, just raw CLI tools running in embedded PTYs. Built with Bun, Solid.js, and @opentui/solid.

## Core Value

Developers can spawn, monitor, and interact with multiple AI coding agents across repos from a single organized TUI — replacing the chaos of scattered terminal tabs with structured oversight.

## Requirements

### Validated

<!-- Shipped and confirmed valuable. Inferred from existing codebase. -->

- ✓ Repository management — clone repos via URL, store at `~/.chofer/repositories/`, remove repos (cascades sessions) — existing
- ✓ Session management — create git worktrees per session, track per-repo, remove with cleanup — existing
- ✓ Agent data model — create agents with command type (claude/codex), persist to SQLite, assign to sessions — existing
- ✓ Navigation — sidebar with repo/session/agent tree, keyboard nav (Alt+arrows, Alt+1-9), tab bar for agents — existing
- ✓ Command palette — Ctrl+K palette with registry pattern, effects (submenu/input/confirm), keyboard shortcuts — existing
- ✓ Persistence — SQLite at `~/.chofer/data.db`, app state (active session, sidebar visibility), survives restarts — existing
- ✓ TUI layout — sidebar + content area, toggle sidebar, busy spinner, toast messages, confirm dialogs — existing

### Active

<!-- Current scope. Building toward these. -->

- [ ] PTY-based agent execution — spawn claude/codex as real terminal processes in session worktrees
- [ ] Terminal emulation — render live agent terminal output in the content area (full terminal pane)
- [ ] Agent lifecycle — auto-spawn on creation, track running/stopped/error status, mark stopped on exit (keep in list)
- [ ] Multi-agent concurrency — multiple agents running simultaneously in the same session worktree
- [ ] Input forwarding — pass keyboard input to the focused agent's PTY
- [ ] Agent status overview — see which agents across all repos are busy, done, or errored at a glance
- [ ] Terminal resize — handle terminal dimension changes, propagate to PTY

### Out of Scope

- Background persistence (detach/reattach like openmux shim) — complex, revisit post-v1
- Custom AI harness / API integration — Chofer runs raw CLI tools, not its own AI layer
- Mobile / web UI — terminal-native only
- Built-in git operations beyond worktree management — users handle git via agents
- Agent-to-agent communication — each agent is independent

## Context

- **Existing codebase**: TUI skeleton with repo/session/agent CRUD, command palette, sidebar navigation. All data-layer work done. Missing: actual process execution and terminal rendering.
- **Reference project**: openmux (in `references/openmux/`) — terminal multiplexer with PTY management via zig-pty + Ghostty VT parser. Key patterns to extract: PTY spawning, terminal emulator interface, dirty-row update optimization, subscription-based rendering.
- **Terminal emulation approach**: Extract PTY/emulation logic from openmux rather than building from scratch. Adapt their `ITerminalEmulator` interface, PTY session factory, and data handler pipeline.
- **Target CLIs**: `claude` (Claude Code CLI) and `codex` (OpenAI Codex CLI) — both are interactive terminal apps with rich output (colors, cursor movement, line editing).

## Constraints

- **Runtime**: Bun — all native APIs must be Bun-compatible (zig-pty from openmux uses Bun FFI)
- **UI framework**: Solid.js + @opentui/solid — rendering must work within OpenTUI's terminal rendering model
- **No custom AI**: Chofer spawns CLI processes, never calls AI APIs directly
- **Single machine**: v1 runs locally, no remote/distributed agents

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Run raw CLI tools instead of custom AI harness | Simpler, leverages existing CLI features, no API key management | — Pending |
| Extract PTY code from openmux | Proven terminal emulation, Bun-compatible, same UI framework | — Pending |
| Git worktrees for session isolation | Multiple agents can work on same repo without conflicts | ✓ Good |
| Auto-spawn agent on creation | Reduces friction — adding agent = it starts working | — Pending |
| Kill agents on app exit (v1) | Simplifies lifecycle, defer background persistence to v2 | — Pending |

---
*Last updated: 2026-04-15 after initialization*
