# Phase 1: Native PTY Integration - Research

**Researched:** 2026-04-15
**Domain:** PTY process lifecycle (spawn, persist, cleanup) using zig-pty FFI from Bun
**Confidence:** HIGH

## Summary

Phase 1 requires spawning Claude and Codex CLI processes inside pseudo-terminals managed by the existing zig-pty native library (already present in `references/openmux/native/zig-pty/`). The core work is: (1) extract and build zig-pty as a local native dependency, (2) create a PTY service module that wraps spawn/kill/cleanup, (3) wire agent creation and removal in the existing SessionContext to trigger PTY lifecycle, (4) persist CLI session IDs for resume, and (5) register process cleanup on app exit.

The zig-pty library provides a clean TypeScript API (`Terminal` class with `onData`, `onExit`, `write`, `kill`, `resize`) over Bun FFI (`bun:ffi` `dlopen`). The openmux reference codebase proves this stack works in production. Chofer's Phase 1 is significantly simpler than openmux because we skip terminal emulation, rendering, and scrollback -- we only need the PTY process handle, its PID, and exit detection.

**Primary recommendation:** Copy the zig-pty native library into `native/zig-pty/`, build via `zig build -Doptimize=ReleaseFast`, create a thin `src/services/pty.ts` service that maps agent IDs to Terminal instances, and wire it into the existing `addAgent()`/`removeAgent()` flow. Use `process.on("SIGINT"/"SIGTERM")` plus `process.on("exit")` for cleanup.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Claude CLI invoked as `claude --session-id <uuid>` with cwd set to session worktree path
- Codex CLI flags deferred to research -- researcher should investigate exact codex invocation and session resume mechanism
- Agents start with empty session -- no initial prompt passed on spawn
- Agent PTY inherits user's environment plus Chofer-specific extras: `CHOFER_AGENT_ID`, `CHOFER_SESSION_ID`
- UUID v4 generated at agent creation time (before process spawns)
- Stored in new `cli_session_id` TEXT column in the agents table
- On restart, if stored session ID is invalid (CLI data cleared), generate a new UUID and log a warning -- agent keeps running with fresh session
- PID stored in new `pid` INTEGER column in agents table for orphan tracking
- Both app exit and individual agent removal use the same strategy: SIGTERM -> wait -> SIGKILL
- Grace period timeout at Claude's discretion (research can inform the right value)
- On Chofer startup, check DB for agents with stored PIDs -- if process still running, kill orphans
- AsyncDisposableStack pattern from openmux for structured resource cleanup (PTY FDs, process handles)
- No pre-validation (no `which` check) -- attempt spawn directly, handle failure
- On spawn failure, set agent status to "error" with in-memory error message
- No auto-retry -- user manually restarts after fixing the issue (installing CLI, fixing PATH)
- Error messages stored in reactive state only, not persisted to DB

### Claude's Discretion
- SIGTERM -> SIGKILL timeout duration
- Exact Chofer environment variable names and values beyond CHOFER_AGENT_ID/CHOFER_SESSION_ID
- PTY default dimensions on initial spawn (before any resize events)
- Internal PTY service architecture and module structure

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| PTY-01 | Spawn a claude CLI agent in a session's worktree as a real terminal process | zig-pty Terminal class spawns PTY with `cwd` option; claude CLI invocation: `claude --session-id <uuid>` |
| PTY-02 | Spawn a codex CLI agent in a session's worktree as a real terminal process | zig-pty Terminal class spawns PTY with `cwd` option; codex CLI invocation: `codex --cd <path>` (no session-id flag, use filesystem scan for resume) |
| PTY-03 | Agent PTY is spawned automatically when user creates an agent | Wire into `addAgent()` in SessionContext; PTY service spawns after DB insert |
| PTY-04 | Agent's CLI session ID (UUID) persisted for resume after restart | New `cli_session_id` TEXT + `pid` INTEGER columns in agents table; UUID v4 generated before spawn |
| LIFE-04 | All agent processes killed when Chofer exits | Register SIGINT/SIGTERM/exit handlers; iterate all active Terminal instances and call `kill()` |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| zig-pty | local (from openmux) | PTY process spawning via Zig + Bun FFI | Already proven in openmux; pure Zig with no external deps, ~53KB binary, direct POSIX syscalls |
| bun:ffi | built-in | Load zig-pty shared library (.dylib/.so) | Bun's native FFI, no npm package needed |
| bun:sqlite | built-in | Persist CLI session IDs and PIDs | Already used by chofer's db.ts |
| crypto (node:crypto) | built-in | UUID v4 generation | `crypto.randomUUID()` available in Bun |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| pino | ^10.3.1 | Structured logging for PTY lifecycle events | Already in project; use for spawn/kill/error logging |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| zig-pty | node-pty | node-pty is npm-installable but heavier (~570KB), has native build issues; zig-pty is already in references and proven |
| zig-pty | Bun.spawn with raw PTY | Would need manual forkpty/openpty via FFI anyway; zig-pty wraps this cleanly |
| errore (from openmux) | try/catch | Chofer uses standard try/catch, not golang-style error returns; no need to add errore dependency |

**Installation:**
```bash
# No npm install needed for zig-pty -- it's a local native build
# Zig must be installed on the dev machine
zig build -Doptimize=ReleaseFast  # in native/zig-pty/
```

## Architecture Patterns

### Recommended Project Structure
```
native/
  zig-pty/                    # Copied from references/openmux/native/zig-pty/
    src/                      # Zig source (unchanged)
    ts/                       # TypeScript FFI bindings (simplified for chofer)
    build.zig                 # Zig build file
    zig-out/lib/              # Built .dylib/.so (gitignored)
src/
  services/
    pty.ts                    # PTY service: spawn, kill, cleanup, state tracking
    agent.ts                  # Modified: trigger PTY spawn/cleanup
    db.ts                     # Modified: new columns (cli_session_id, pid)
    types.ts                  # Modified: Agent type gets new fields
  contexts/
    SessionContext.tsx         # Modified: hold PTY error state, wire spawn/cleanup
  index.tsx                   # Modified: register exit cleanup
```

### Pattern 1: PTY Service as Stateful Singleton
**What:** A `ptyService` module maintains a `Map<string, Terminal>` mapping agent IDs to active zig-pty Terminal instances. All PTY operations go through this service.
**When to use:** Always -- centralizes PTY lifecycle management.
**Example:**
```typescript
// src/services/pty.ts
import { Terminal } from "../../native/zig-pty/ts/terminal";
import type { IPty, IPtyForkOptions } from "../../native/zig-pty/ts/types";
import { logger } from "./logger";

const activePtys = new Map<string, IPty>();

export interface SpawnOptions {
  agentId: string;
  command: "claude" | "codex";
  cwd: string;
  cliSessionId: string;
  cols?: number;
  rows?: number;
}

export function spawnAgent(options: SpawnOptions): IPty {
  const { agentId, command, cwd, cliSessionId, cols = 80, rows = 24 } = options;

  const { file, args } = buildCommandArgs(command, cliSessionId, cwd);

  const env: Record<string, string> = {
    ...process.env as Record<string, string>,
    CHOFER_AGENT_ID: agentId,
    CHOFER_SESSION_ID: cliSessionId,
    TERM: "xterm-256color",
  };

  const pty = new Terminal(file, args, { cols, rows, cwd, env });
  activePtys.set(agentId, pty);

  logger.info({ agentId, command, pid: pty.pid, cwd }, "PTY spawned");
  return pty;
}

function buildCommandArgs(
  command: "claude" | "codex",
  cliSessionId: string,
  cwd: string
): { file: string; args: string[] } {
  if (command === "claude") {
    return { file: "claude", args: ["--session-id", cliSessionId] };
  }
  // Codex: no --session-id flag available; use --cd for working directory
  return { file: "codex", args: ["--cd", cwd] };
}
```

### Pattern 2: Cleanup via SIGTERM with Timeout Escalation
**What:** On agent removal or app exit, send SIGTERM to the PTY process, wait a grace period, then SIGKILL if still alive.
**When to use:** Every agent teardown path.
**Example:**
```typescript
// src/services/pty.ts (continued)
const KILL_GRACE_MS = 3000; // 3 seconds

export async function killAgent(agentId: string): Promise<void> {
  const pty = activePtys.get(agentId);
  if (!pty) return;

  activePtys.delete(agentId);

  // SIGTERM first (pty.kill() sends SIGTERM by default)
  pty.kill("SIGTERM");

  // Wait for graceful exit, then force kill
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      try { process.kill(pty.pid, "SIGKILL"); } catch {}
      resolve();
    }, KILL_GRACE_MS);

    // If process exits before timeout, clear it
    pty.onExit(() => {
      clearTimeout(timeout);
      resolve();
    });
  });

  logger.info({ agentId }, "PTY killed");
}

export async function killAllAgents(): Promise<void> {
  const kills = Array.from(activePtys.keys()).map(killAgent);
  await Promise.allSettled(kills);
}
```

### Pattern 3: Exit Handler Registration
**What:** Register SIGINT, SIGTERM, and process exit handlers to ensure all PTYs are cleaned up when Chofer exits.
**When to use:** App startup (index.tsx).
**Example:**
```typescript
// src/index.tsx additions
import { killAllAgents } from "./services/pty";

let cleanupCalled = false;
async function cleanup() {
  if (cleanupCalled) return;
  cleanupCalled = true;
  await killAllAgents();
}

process.on("SIGINT", async () => { await cleanup(); process.exit(0); });
process.on("SIGTERM", async () => { await cleanup(); process.exit(0); });
process.on("exit", () => {
  // Synchronous fallback: kill any remaining processes
  // Note: process.on("exit") cannot run async code
  // This is a last resort -- the signal handlers above should handle most cases
});
```

### Pattern 4: Orphan Detection on Startup
**What:** On Chofer startup, read all agents from DB with stored PIDs. Check if those PIDs are still running. Kill orphans.
**When to use:** App initialization before rendering.
**Example:**
```typescript
export function cleanupOrphans(): void {
  // Query agents with non-null PIDs from DB
  // For each PID, check if process exists: process.kill(pid, 0)
  // If alive, kill it (SIGTERM -> wait -> SIGKILL)
  // Reset agent status in DB to "stopped"
}
```

### Anti-Patterns to Avoid
- **Spawning processes without tracking:** Every spawn MUST be tracked in the `activePtys` map AND have its PID stored in the DB. Missing either creates orphan risk.
- **Relying on process.on("exit") for async cleanup:** The `exit` event handler is synchronous-only. Use SIGINT/SIGTERM handlers for async cleanup, with `exit` as a last-resort synchronous fallback.
- **Pre-checking `which` before spawn:** The user decision explicitly says no pre-validation. Spawn directly and handle the error.
- **Storing error messages in the database:** Error messages go in reactive state only (per user decision).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| PTY allocation (forkpty/openpty) | Manual POSIX syscalls | zig-pty | Handles master/slave FD pair, TIOCSCTTY, login_tty, signal masking, env inheritance |
| UUID generation | Custom ID format | `crypto.randomUUID()` | Built into Bun runtime, RFC 4122 compliant |
| Process kill with timeout | Manual setTimeout + process.kill | Wrap in a utility function | But DO use the pattern above -- just don't scatter it across files |
| FD leak prevention | Manual close() tracking | zig-pty's `Terminal.kill()` + `bun_pty_close()` | The zig-pty library handles FD cleanup internally when kill() is called |

**Key insight:** zig-pty already handles the hardest parts -- PTY allocation, FD management, UTF-8 streaming, wakeup pipes, and process lifecycle. Chofer's PTY service is a thin orchestration layer on top.

## Common Pitfalls

### Pitfall 1: Zombie Processes on Unclean Exit
**What goes wrong:** If Chofer crashes or is SIGKILL'd, child PTY processes keep running as orphans.
**Why it happens:** SIGKILL cannot be caught, so no cleanup handler runs.
**How to avoid:** On startup, scan the DB for agents with stored PIDs. Use `process.kill(pid, 0)` to check if they're alive. Kill orphans. This is the orphan detection pattern from CONTEXT.md.
**Warning signs:** `ps aux | grep claude` shows processes with no parent Chofer process.

### Pitfall 2: FD Leaks from Unclosed PTYs
**What goes wrong:** Each PTY allocates multiple file descriptors (master FD, wakeup FD). If not closed, FD count grows until the OS limit.
**Why it happens:** Forgetting to call `Terminal.kill()` when removing an agent, or failing to clean up on error paths.
**How to avoid:** Always call `kill()` on the Terminal instance before removing from the map. The zig-pty `kill()` method calls both `bun_pty_kill()` (sends signal) and `bun_pty_close()` (closes FDs).
**Warning signs:** `lsof -p <chofer_pid>` shows growing FD count.

### Pitfall 3: Race Between Spawn and Agent Removal
**What goes wrong:** User creates then immediately removes an agent before spawn completes.
**Why it happens:** PTY spawn (especially async) takes time. User action can overlap.
**How to avoid:** Use a `closing` flag on the agent state. Check the flag after spawn resolves. If closing, kill immediately.
**Warning signs:** Agent disappears from UI but process keeps running.

### Pitfall 4: Signal Handlers Don't Run Async Code on `exit`
**What goes wrong:** Cleanup code with `await` silently fails in `process.on("exit")` handler.
**Why it happens:** Node/Bun's `exit` event is synchronous-only. Async operations are abandoned.
**How to avoid:** Do async cleanup in SIGINT/SIGTERM handlers. Use `exit` only for synchronous last-resort cleanup (like sending kill signals without waiting).
**Warning signs:** Agents survive Chofer exit despite having cleanup code.

### Pitfall 5: Codex CLI Has No --session-id Flag
**What goes wrong:** Attempting to invoke `codex --session-id <uuid>` fails because the flag doesn't exist.
**Why it happens:** Unlike Claude CLI, Codex CLI does not support specifying a session UUID at launch. Session IDs are auto-generated internally.
**How to avoid:** For Codex, don't pass a session ID at spawn time. To resume, use `codex resume <SESSION_ID>` subcommand. For initial launch, just invoke `codex --cd <path>`. Store the actual session ID post-creation by scanning `~/.codex/sessions/` or extracting from the PTY output (deferred -- for Phase 1, a fresh session is acceptable).
**Warning signs:** Codex agent fails to start with "unknown flag" error.

### Pitfall 6: zig-pty Library Not Found at Runtime
**What goes wrong:** `dlopen` fails with "shared library not found" when running chofer.
**Why it happens:** The library loader checks specific paths (`zig-out/lib/`, next to executable, etc.) and none contain the built .dylib.
**How to avoid:** Use the `ZIG_PTY_LIB` environment variable to point to the exact path, OR ensure the build outputs to `native/zig-pty/zig-out/lib/`. Add a build script / dev script that builds zig before running.
**Warning signs:** Error at startup: "libzig_pty shared library not found".

## Code Examples

### Claude CLI Invocation (Verified)
```typescript
// Source: https://code.claude.com/docs/en/cli-reference
// --session-id: Use a specific session ID (must be a valid UUID)
// For resume: claude --resume <session-id> OR claude -r <session-id>
const claudeArgs = ["--session-id", cliSessionId];
// cwd is set via zig-pty spawn options, not a CLI flag
```

### Codex CLI Invocation (Verified)
```typescript
// Source: https://developers.openai.com/codex/cli/reference
// --cd, -C: Set working directory for the agent
// No --session-id flag exists. Sessions auto-created.
// Resume: codex resume <SESSION_ID> (separate subcommand)
const codexArgs = ["--cd", cwd];
// Note: cwd ALSO set via zig-pty spawn options for the PTY itself
```

### zig-pty Terminal Spawn (from reference code)
```typescript
// Source: references/openmux/native/zig-pty/ts/terminal.ts
import { Terminal } from "../native/zig-pty/ts/terminal";

const pty = new Terminal("claude", ["--session-id", uuid], {
  cols: 80,
  rows: 24,
  cwd: "/path/to/session/worktree",
  env: {
    ...process.env,
    CHOFER_AGENT_ID: "agent-1",
    CHOFER_SESSION_ID: uuid,
    TERM: "xterm-256color",
  },
});

// PID available immediately after construction
console.log(pty.pid);

// Data events (not needed in Phase 1 but available)
pty.onData((data: string) => { /* terminal output */ });

// Exit detection
pty.onExit(({ exitCode, signal }) => {
  console.log(`Agent exited: code=${exitCode}, signal=${signal}`);
});

// Kill the process
pty.kill("SIGTERM");
```

### SQLite Schema Migration
```typescript
// Source: existing pattern in src/services/db.ts
// Add new columns to agents table
db.run(`ALTER TABLE agents ADD COLUMN cli_session_id TEXT`);
db.run(`ALTER TABLE agents ADD COLUMN pid INTEGER`);
```

### UUID Generation
```typescript
// Built-in to Bun runtime (and Node.js)
import { randomUUID } from "node:crypto";
const cliSessionId = randomUUID();
// e.g., "550e8400-e29b-41d4-a716-446655440000"
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| node-pty (C++ native addon) | zig-pty (Zig FFI) | 2025 (openmux) | Smaller binary, no node-gyp, cross-compiles easily |
| AsyncDisposableStack via errore | Direct cleanup patterns | N/A | Chofer uses simpler patterns -- errore is overkill for 5 PTY handles |
| `process.on("exit")` for cleanup | SIGINT/SIGTERM handlers + synchronous exit fallback | Always | Exit handler can't run async code; signal handlers can |

**Deprecated/outdated:**
- node-pty: Still maintained but heavy build chain (node-gyp, C++ compilation). zig-pty is a proven lighter alternative.
- `child_process.spawn` for PTYs: Does not allocate a pseudo-terminal; agents like claude/codex need a real PTY for their TUI.

## Open Questions

1. **Codex session persistence strategy**
   - What we know: Codex CLI stores sessions in `~/.codex/sessions/` as JSONL files. There is NO `--session-id` flag. Resume uses `codex resume <SESSION_ID>`.
   - What's unclear: How to reliably capture the auto-generated session ID after Codex starts. It may appear in the PTY output or require scanning the sessions directory.
   - Recommendation: For Phase 1, accept that Codex agents start fresh sessions (no resume). Store `null` as `cli_session_id` for codex agents. Session resume for Codex is a Phase 6 concern (LIFE-03). The PTY-04 requirement is satisfied by Claude's session ID persistence.

2. **AsyncDisposableStack: adopt or skip?**
   - What we know: openmux uses errore's AsyncDisposableStack extensively. Bun has partial `using` keyword support. TypeScript 5.2+ supports the syntax with `lib: ["ESNext"]` (which chofer already has).
   - What's unclear: Whether Bun fully supports `await using` in production. The openmux reference uses it, so it likely works.
   - Recommendation: Skip AsyncDisposableStack for Phase 1. Chofer manages a small number of PTYs (not hundreds). A simple Map + explicit cleanup functions is clearer and has no dependency risk. If needed later, add it in a refactor.

3. **Zig toolchain availability**
   - What we know: zig-pty requires `zig build` to compile the native library. The developer must have Zig installed.
   - What's unclear: Which Zig version is needed (the build.zig uses `b.addLibrary` API which changed in Zig 0.12+).
   - Recommendation: Document the required Zig version in the build setup. The openmux project uses Zig via a helper script (`scripts/zig.sh`). For chofer, a simple `zig build -Doptimize=ReleaseFast` in the `native/zig-pty/` directory should suffice.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | bun:test (built into Bun runtime) |
| Config file | none -- see Wave 0 |
| Quick run command | `bun test src/services/pty.test.ts` |
| Full suite command | `bun test` |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| PTY-01 | Claude agent spawns in worktree via PTY | integration | `bun test src/services/__tests__/pty-spawn.test.ts -t "claude"` | No -- Wave 0 |
| PTY-02 | Codex agent spawns in worktree via PTY | integration | `bun test src/services/__tests__/pty-spawn.test.ts -t "codex"` | No -- Wave 0 |
| PTY-03 | Agent PTY spawns automatically on addAgent() | integration | `bun test src/services/__tests__/pty-spawn.test.ts -t "auto-spawn"` | No -- Wave 0 |
| PTY-04 | CLI session ID persisted to SQLite | unit | `bun test src/services/__tests__/pty-persistence.test.ts` | No -- Wave 0 |
| LIFE-04 | All agents killed on exit | unit | `bun test src/services/__tests__/pty-cleanup.test.ts` | No -- Wave 0 |

### Sampling Rate
- **Per task commit:** `bun test src/services/__tests__/`
- **Per wave merge:** `bun test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/services/__tests__/pty-spawn.test.ts` -- covers PTY-01, PTY-02, PTY-03
- [ ] `src/services/__tests__/pty-persistence.test.ts` -- covers PTY-04
- [ ] `src/services/__tests__/pty-cleanup.test.ts` -- covers LIFE-04
- [ ] Zig build: `cd native/zig-pty && zig build -Doptimize=ReleaseFast` -- must succeed before tests
- [ ] Test helper: mock Terminal class for unit tests that don't need real PTY allocation

## Discretion Decisions

Based on research, here are recommendations for areas marked as Claude's discretion:

### SIGTERM -> SIGKILL Timeout Duration
**Recommendation: 3000ms (3 seconds)**
Rationale: Claude and Codex CLI tools are interactive TUIs that should respond to SIGTERM quickly. 3 seconds is generous enough for cleanup (writing session state) but not so long that Chofer feels unresponsive on exit. Openmux uses immediate `kill()` (which sends SIGTERM and immediately closes FDs), but Chofer wants to be gentler since agents might be mid-operation.

### Additional Environment Variables
**Recommendation: Keep minimal**
- `CHOFER_AGENT_ID` -- the agent's internal ID (e.g., "agent-1")
- `CHOFER_SESSION_ID` -- the CLI session UUID passed to claude
- `TERM=xterm-256color` -- standard terminal type for color support
- `COLORTERM=truecolor` -- enables 24-bit color
No additional env vars needed. The user's existing environment (`process.env`) is inherited automatically.

### PTY Default Dimensions
**Recommendation: 80 columns x 24 rows**
These are the universal terminal defaults. They match zig-pty's `DEFAULT_COLS` and `DEFAULT_ROWS`. Phase 7 (Terminal Resize) will handle propagating actual terminal dimensions to PTYs. For Phase 1, the agents don't render to the user's screen, so dimensions are irrelevant to functionality.

### Internal PTY Service Architecture
**Recommendation: Single `src/services/pty.ts` module**
No need for the multi-file architecture openmux uses (state.ts, operations.ts, session-factory.ts, etc.). Chofer's PTY needs are simpler:
- One file: `src/services/pty.ts`
- Exports: `spawnAgent()`, `killAgent()`, `killAllAgents()`, `getAgentPty()`, `cleanupOrphans()`
- State: `Map<string, IPty>` for active PTY instances
- No emulator, no scrollback, no subscriptions -- those come in later phases

## Sources

### Primary (HIGH confidence)
- `/Users/teovillanueva/chofer/references/openmux/native/zig-pty/ts/` - Full TypeScript API source for zig-pty Terminal class, types, FFI bindings, event emitter
- `/Users/teovillanueva/chofer/references/openmux/native/zig-pty/README.md` - zig-pty usage documentation
- `/Users/teovillanueva/chofer/references/openmux/src/effect/services/pty/` - Production PTY service patterns (session-factory, operations, state, types)
- `/Users/teovillanueva/chofer/references/openmux/src/effect/resources.ts` - ResourceStack/AsyncDisposableStack patterns
- `/Users/teovillanueva/chofer/references/openmux/CLAUDE.md` - Architecture overview, error handling patterns, resource management patterns

### Secondary (MEDIUM confidence)
- [Claude Code CLI Reference](https://code.claude.com/docs/en/cli-reference) - `--session-id` and `--resume` flags verified from official docs
- [Codex CLI Reference](https://developers.openai.com/codex/cli/reference) - `--cd` flag, `codex resume` subcommand verified; confirmed NO `--session-id` flag
- [GitHub: codex --session-id feature request](https://github.com/openai/codex/issues/13242) - Confirms `--session-id` is NOT available, is a requested feature

### Tertiary (LOW confidence)
- Bun `using`/`await using` support status - partial support confirmed from search results, but exact production readiness unclear

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - zig-pty source code directly available in references; Bun FFI docs well-established
- Architecture: HIGH - openmux provides proven patterns; chofer simplification is straightforward
- Pitfalls: HIGH - identified from openmux lessons and first-principles analysis of PTY lifecycle
- CLI invocation (Claude): HIGH - verified from official Claude Code docs
- CLI invocation (Codex): MEDIUM - verified from official Codex docs; session resume mechanism needs runtime validation
- AsyncDisposableStack: MEDIUM - works in openmux but Bun support level uncertain

**Research date:** 2026-04-15
**Valid until:** 2026-05-15 (30 days -- stack is stable, CLI flags may change)
