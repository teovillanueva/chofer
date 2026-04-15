# Phase 1: Native PTY Integration - Context

**Gathered:** 2026-04-15
**Status:** Ready for planning

<domain>
## Phase Boundary

Spawn agent processes (claude/codex CLI) with PTY in session worktrees, manage I/O lifecycle, persist CLI session IDs for resume, and clean up all processes on exit. This phase delivers the process execution foundation — no terminal rendering, no input forwarding, no UI changes.

</domain>

<decisions>
## Implementation Decisions

### Agent CLI commands
- Claude CLI invoked as `claude --session-id <uuid>` with cwd set to session worktree path
- Codex CLI flags deferred to research — researcher should investigate exact codex invocation and session resume mechanism
- Agents start with empty session — no initial prompt passed on spawn
- Agent PTY inherits user's environment plus Chofer-specific extras: `CHOFER_AGENT_ID`, `CHOFER_SESSION_ID`

### Session ID persistence
- UUID v4 generated at agent creation time (before process spawns)
- Stored in new `cli_session_id` TEXT column in the agents table
- On restart, if stored session ID is invalid (CLI data cleared), generate a new UUID and log a warning — agent keeps running with fresh session
- PID stored in new `pid` INTEGER column in agents table for orphan tracking

### Process cleanup
- Both app exit and individual agent removal use the same strategy: SIGTERM → wait → SIGKILL
- Grace period timeout at Claude's discretion (research can inform the right value)
- On Chofer startup, check DB for agents with stored PIDs — if process still running, kill orphans
- AsyncDisposableStack pattern from openmux for structured resource cleanup (PTY FDs, process handles)

### Spawn failure handling
- No pre-validation (no `which` check) — attempt spawn directly, handle failure
- On spawn failure, set agent status to "error" with in-memory error message
- No auto-retry — user manually restarts after fixing the issue (installing CLI, fixing PATH)
- Error messages stored in reactive state only, not persisted to DB

### Claude's Discretion
- SIGTERM → SIGKILL timeout duration
- Exact Chofer environment variable names and values beyond CHOFER_AGENT_ID/CHOFER_SESSION_ID
- PTY default dimensions on initial spawn (before any resize events)
- Internal PTY service architecture and module structure

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `Agent` type (`src/services/types.ts`): Has id, name, status, command, createdAt — needs cli_session_id and pid columns added
- `addAgent()` (`src/services/agent.ts`): Creates agent in DB and sets as active — hook point for auto-spawn trigger
- `choferDb.updateAgentStatus()` (`src/services/db.ts`): Ready for idle→running→stopped→error transitions
- Session `path` field: Contains worktree path — used as cwd for PTY spawn

### Established Patterns
- SQLite with prepared statements (`bun:sqlite`) — new columns follow existing pattern in db.ts
- ID generation via `getNextId()`/`setNextId()` — agent IDs already managed, CLI session IDs use UUID v4
- Service modules in `src/services/` — new PTY service follows same pattern (export functions, import db)

### Integration Points
- `addAgent()` in `src/services/agent.ts` — trigger PTY spawn after DB insert
- `removeAgent()` in `src/services/agent.ts` — trigger process cleanup before DB delete
- `SessionContext` in `src/contexts/SessionContext.tsx` — reactive state will need to hold PTY references and error messages
- App exit handler in `src/index.tsx` — register cleanup for all active PTYs
- openmux reference at `references/openmux/native/zig-pty/` — extract PTY spawning logic

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches. User wants the spawn to be straightforward: create agent → CLI starts running in worktree → session ID persisted for resume.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 01-native-pty-integration*
*Context gathered: 2026-04-15*
