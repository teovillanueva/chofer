# Domain Pitfalls: Terminal Multiplexer with PTY Integration

**Domain:** Terminal-based AI agent multiplexer with embedded PTYs
**Researched:** 2026-04-15
**Confidence:** MEDIUM

_Based on openmux reference implementation and established terminal multiplexer patterns. WebSearch unavailable; relying on proven patterns from production terminal multiplexer codebase._

---

## Critical Pitfalls

### Pitfall 1: PTY File Descriptor Leaks

**What goes wrong:**
PTY master file descriptors are not closed when agents are removed or sessions are destroyed, leading to file descriptor exhaustion. On Unix systems, the default limit is typically 256 or 1024 file descriptors per process. Each PTY consumes 2-3 file descriptors (master, slave, wakeup pipe). Leaking PTYs means the app can only create ~80-300 agents before crashing with "too many open files" errors.

**Why it happens:**
- PTY cleanup is async, but removal logic is sync — race condition where session is deleted from state before PTY.kill() completes
- Exception thrown during agent removal prevents cleanup code from running
- Event listeners registered on PTY are never unsubscribed, keeping PTY object alive even after session removal
- Circular references between PTY → emulator → session → PTY prevent garbage collection

**Consequences:**
- App crashes after creating 100-200 agents across multiple sessions
- Users forced to restart the app to continue working
- Background agents continue consuming resources invisibly
- File descriptor exhaustion affects the entire process, breaking other I/O operations (database writes, git commands)

**Prevention:**

1. **Use explicit resource management** — TypeScript's `using` keyword with `AsyncDisposableStack`:
   ```typescript
   async function createAgent(sessionId: string): Promise<Agent | Error> {
     await using resources = new ResourceStack();

     const pty = await spawnPty(cwd, shell);
     resources.defer(() => pty.kill());

     const unsub = pty.onData(handler);
     resources.registerSubscription(unsub);

     // If error occurs, cleanup runs automatically
     return registerAgent(pty);
   }
   ```

2. **Centralized cleanup registry** — Track all active PTYs in a Map, ensure cleanup on app exit:
   ```typescript
   const activePtys = new Map<AgentId, PTY>();

   process.on('SIGTERM', async () => {
     for (const [id, pty] of activePtys) {
       await killPty(id, pty);
     }
   });
   ```

3. **Validate cleanup in tests** — Check file descriptor count before/after agent lifecycle:
   ```typescript
   const fdsBefore = fs.readdirSync('/proc/self/fd').length;
   await createAndDestroyAgent();
   const fdsAfter = fs.readdirSync('/proc/self/fd').length;
   expect(fdsAfter).toBe(fdsBefore); // No leaks
   ```

**Detection (Warning Signs):**
- Increasing file descriptor count over time (check `/proc/self/fd` on Linux, `lsof -p $PID` on macOS)
- "EMFILE: too many open files" errors after sustained usage
- Agents don't terminate cleanly — `ps aux | grep claude` shows orphaned processes
- Memory usage grows linearly with agent creation, even after removal

**Phase Mapping:**
- **Phase 1 (PTY Integration):** Implement cleanup from the start — retrofitting is painful
- **Phase 2 (Multi-Agent):** Add cleanup validation tests before scaling to multiple agents
- **Phase 3 (Lifecycle Management):** Audit all cleanup paths, add leak detection

---

### Pitfall 2: Zombie Process Accumulation

**What goes wrong:**
Child processes spawned by agents (build tools, npm, docker) are not reaped when the agent's PTY exits. These zombies accumulate until `init` reaps them (when parent dies), but within the app's lifetime they consume PIDs and show up in process listings.

**Why it happens:**
- PTY is killed with `SIGTERM` but never calls `waitpid()` to reap the exit status
- Child processes spawn grandchildren (e.g., shell script that spawns `docker run`) — grandchildren are orphaned when PTY dies
- Agent removal doesn't kill the PTY's process group, only the PTY master file descriptor
- Shell job control creates process groups — killing the shell doesn't automatically kill background jobs

**Consequences:**
- `ps aux` shows hundreds of `<defunct>` processes
- PID exhaustion on systems with low PID limits (32768 on many Linux systems)
- Monitoring tools flag high zombie count as a system health issue
- Grandchild processes keep running in the background consuming CPU/memory (e.g., lingering docker containers)

**Prevention:**

1. **Kill entire process group, not just PTY**:
   ```typescript
   function killAgent(agent: Agent): void {
     const pid = agent.pty.pid;
     // Send SIGTERM to entire process group (negative PID)
     process.kill(-pid, 'SIGTERM');

     // Give processes time to cleanup
     setTimeout(() => {
       // Force kill stragglers
       try {
         process.kill(-pid, 'SIGKILL');
       } catch (e) {
         // Process group already dead
       }
     }, 1000);

     // Close PTY master to prevent further I/O
     agent.pty.kill();
   }
   ```

2. **Register SIGCHLD handler to reap zombies**:
   ```typescript
   // Automatically reap any child process that exits
   process.on('SIGCHLD', () => {
     while (true) {
       try {
         const result = Bun.spawn(['true']).waitSync(); // Reap one zombie
         if (result === null) break;
       } catch (e) {
         break; // No more zombies
       }
     }
   });
   ```

3. **Use session leaders to isolate process trees**:
   ```typescript
   // When spawning PTY, create new session
   const pty = spawn(shell, args, {
     setsid: true, // Becomes session leader
     cwd,
   });
   // Now killing the session leader kills all descendants
   ```

**Detection (Warning Signs):**
- Growing `<defunct>` count in `ps aux | grep defunct | wc -l`
- PID counter in `/proc/sys/kernel/pid_max` approaching limit
- Stale docker containers persist after agent removal
- Background processes (npm watch, file watchers) outlive their parent agents

**Phase Mapping:**
- **Phase 1 (PTY Integration):** Implement process group killing from the start
- **Phase 2 (Multi-Agent):** Add zombie detection tests
- **Phase 4 (Production Hardening):** Add monitoring for zombie accumulation

---

### Pitfall 3: Terminal Resize Race Conditions

**What goes wrong:**
SIGWINCH (window size change) handling races with PTY read operations, causing terminal emulator state corruption. Symptoms: cursor positioned incorrectly, text wraps at wrong column, terminal renders garbled output.

**Why it happens:**
- SIGWINCH arrives mid-frame — terminal emulator is processing escape sequences for old dimensions
- Resize happens before emulator finishes writing buffered data
- Multiple rapid resizes (user dragging window edge) flood the system with SIGWINCH signals
- PTY output contains hard-coded coordinates from old dimensions (e.g., `\e[80;1H` to move to column 80, but terminal is now 100 cols wide)

**Consequences:**
- Visual corruption — text appears in wrong positions
- TUI layout breaks — sidebar overlaps content area
- Agent output becomes unreadable
- Emulator state diverges from PTY process's expectations (PTY thinks terminal is 80 cols, emulator renders 100)

**Prevention:**

1. **Debounce resize events**:
   ```typescript
   let resizeTimer: Timer | null = null;
   const RESIZE_DEBOUNCE_MS = 16; // ~60fps

   function handleTerminalResize(cols: number, rows: number): void {
     if (resizeTimer) clearTimeout(resizeTimer);

     resizeTimer = setTimeout(() => {
       for (const agent of activeAgents) {
         agent.pty.resize(cols, rows);
         agent.emulator.resize(cols, rows);
       }
       resizeTimer = null;
     }, RESIZE_DEBOUNCE_MS);
   }
   ```

2. **Synchronize emulator + PTY resize atomically**:
   ```typescript
   async function resizeAgent(agent: Agent, cols: number, rows: number): Promise<void> {
     // 1. Stop processing PTY data
     agent.emulator.setUpdateEnabled(false);

     // 2. Resize emulator (clears screen state)
     agent.emulator.resize(cols, rows);

     // 3. Resize PTY (sends SIGWINCH to child process)
     agent.pty.resize(cols, rows);

     // 4. Resume processing (fresh state)
     agent.emulator.setUpdateEnabled(true);
   }
   ```

3. **Track last resize time to avoid mid-frame resizes**:
   ```typescript
   const MIN_RESIZE_INTERVAL_MS = 100;

   function canResize(agent: Agent): boolean {
     const now = Date.now();
     const elapsed = now - agent.lastResizeTime;
     return elapsed > MIN_RESIZE_INTERVAL_MS;
   }
   ```

**Detection (Warning Signs):**
- Agent output wraps at incorrect columns
- Cursor jumps to unexpected positions
- Blank lines appear in terminal output
- TUI layout breaks when terminal window is resized
- Agent command prompts render off-screen

**Phase Mapping:**
- **Phase 1 (PTY Integration):** Implement resize handling from the start
- **Phase 2 (Multi-Agent):** Test resize behavior with multiple active agents
- **Phase 3 (Terminal Emulation):** Add resize debouncing and synchronization

---

### Pitfall 4: Input Routing Conflicts (TUI Keyboard vs PTY Passthrough)

**What goes wrong:**
Keyboard input intended for the agent's PTY is intercepted by TUI keyboard handlers, or vice versa. Users press `Ctrl+K` expecting to clear the agent's terminal line, but it opens the command palette. Agent terminal apps (like `vim`) don't receive arrow keys because TUI consumes them for navigation.

**Why it happens:**
- No distinction between "TUI mode" (command palette, navigation) and "agent focus mode" (passthrough to PTY)
- All keyboard events handled by single global listener
- Special keys (Alt, Ctrl) are always intercepted for TUI shortcuts
- Focus state is not synchronized between TUI and PTY — TUI thinks sidebar is focused, but user expects agent input

**Consequences:**
- Agent terminal apps are unusable (vim, emacs, htop can't receive navigation keys)
- Users can't type special characters because TUI intercepts them
- `Ctrl+C` kills the entire app instead of the agent's foreground process
- No way to escape back to TUI mode when agent has focus

**Prevention:**

1. **Explicit focus mode with visual indicator**:
   ```typescript
   type FocusMode = 'tui' | 'agent';

   let focusMode: FocusMode = 'tui';

   function renderStatusBar(): string {
     const indicator = focusMode === 'agent' ? '[AGENT FOCUS]' : '[TUI]';
     return `${indicator} | Agent: ${activeAgent.name}`;
   }
   ```

2. **Mode toggle keybinding** (e.g., `Ctrl+A` to enter agent focus, `Escape` to exit):
   ```typescript
   function handleKeyboard(key: KeyEvent): void {
     // Global mode toggle
     if (key === 'Ctrl+A') {
       focusMode = focusMode === 'tui' ? 'agent' : 'tui';
       return;
     }

     if (focusMode === 'agent') {
       // Passthrough to PTY (except mode toggle)
       activeAgent.pty.write(key.raw);
     } else {
       // Handle TUI shortcuts
       handleTuiKeyboard(key);
     }
   }
   ```

3. **Whitelist TUI shortcuts, default to PTY passthrough**:
   ```typescript
   const TUI_SHORTCUTS = new Set(['Ctrl+K', 'Alt+1', 'Alt+2', /* ... */]);

   function handleKeyboard(key: KeyEvent): void {
     if (TUI_SHORTCUTS.has(key.combo)) {
       handleTuiKeyboard(key);
     } else {
       // Everything else goes to agent
       activeAgent.pty.write(key.raw);
     }
   }
   ```

**Detection (Warning Signs):**
- Users report "can't use vim in agents"
- Special characters don't appear in agent terminal
- `Ctrl+C` kills the entire app instead of current agent command
- Arrow keys don't work in agent's interactive prompts
- Users confused about when TUI shortcuts work vs. when they don't

**Phase Mapping:**
- **Phase 1 (PTY Integration):** Design input routing before implementing keyboard handling
- **Phase 2 (Input Forwarding):** Implement focus modes and visual indicators
- **Phase 3 (UX Polish):** User testing to validate focus mode transitions

---

### Pitfall 5: Terminal Emulator Output Buffer Overflow

**What goes wrong:**
Agent generates output faster than TUI can render (e.g., `cat large-file.log`, `npm install` with verbose logging). Terminal emulator's internal buffer grows unbounded until memory exhaustion crashes the app.

**Why it happens:**
- No backpressure mechanism — PTY keeps reading data regardless of emulator's processing capacity
- TUI rendering is slow (OpenTUI reconciliation takes 16-50ms per frame on complex layouts)
- Emulator stores full scrollback history in memory without archiving
- Read loop processes PTY output synchronously — can't yield to event loop

**Consequences:**
- App becomes unresponsive (event loop blocked by emulator updates)
- Memory usage spikes from MB to GB
- Other agents freeze because event loop is saturated
- OOM crash when system runs out of memory
- Terminal output is delayed by seconds or minutes

**Prevention:**

1. **Limit scrollback buffer size**:
   ```typescript
   const MAX_SCROLLBACK_LINES = 10000;

   class TerminalEmulator {
     private scrollback: Line[] = [];

     addLine(line: Line): void {
       this.scrollback.push(line);
       if (this.scrollback.length > MAX_SCROLLBACK_LINES) {
         // Archive or discard oldest lines
         const excess = this.scrollback.splice(0, this.scrollback.length - MAX_SCROLLBACK_LINES);
         this.archiveLines(excess);
       }
     }
   }
   ```

2. **Yield to event loop during data processing** (pattern from openmux bun-pty read loop):
   ```typescript
   const DRAIN_YIELD_INTERVAL = 8; // Yield every N chunks

   async function drainPtyData(pty: PTY): Promise<void> {
     let chunksSinceYield = 0;

     while (true) {
       const data = pty.read();
       if (!data) break;

       emulator.write(data);

       chunksSinceYield += 1;
       if (chunksSinceYield >= DRAIN_YIELD_INTERVAL) {
         chunksSinceYield = 0;
         await Bun.sleep(0); // Yield to event loop
       }
     }
   }
   ```

3. **Archive scrollback to disk**:
   ```typescript
   class ScrollbackArchive {
     async archiveLines(lines: Line[]): Promise<void> {
       const chunk = { timestamp: Date.now(), lines };
       await fs.appendFile(this.archivePath, JSON.stringify(chunk) + '\n');
     }

     async loadRange(start: number, end: number): Promise<Line[]> {
       // Lazy-load archived lines when user scrolls up
       return await this.readArchiveRange(start, end);
     }
   }
   ```

**Detection (Warning Signs):**
- Memory usage grows continuously during agent execution
- TUI becomes sluggish when agents produce output
- Event loop lag spikes to 500ms+ (check `performance.now()` delta)
- Other agents freeze when one agent outputs heavily
- OOM crash dumps show large terminal emulator objects

**Phase Mapping:**
- **Phase 2 (Terminal Emulation):** Implement scrollback limits before stress testing
- **Phase 3 (Performance):** Add event loop yielding and backpressure
- **Phase 4 (Scalability):** Implement disk-based scrollback archiving

---

## Moderate Pitfalls

### Pitfall 6: ANSI Escape Sequence State Machine Bugs

**What goes wrong:**
Partial ANSI escape sequences are split across PTY reads, causing state machine to output garbage characters or crash on malformed sequences.

**Why it happens:**
PTY reads are chunked (typically 4KB-64KB buffers). Multi-byte escape sequences like `\e[38;2;255;128;0m` (24-bit color) can be split: first read gets `\e[38;2;25`, second read gets `5;128;0m`.

**Prevention:**
- Use stateful parser that buffers incomplete sequences (libghostty-vt from Ghostty does this correctly)
- Test with artificially small read buffers (e.g., 8 bytes) to trigger edge cases
- Fuzz test with malformed/truncated escape sequences

**Phase Mapping:**
- **Phase 2 (Terminal Emulation):** Choose battle-tested parser (libghostty-vt, xterm.js) instead of writing custom parser

---

### Pitfall 7: Environment Variable Inheritance

**What goes wrong:**
Agent PTYs inherit all environment variables from the parent process, including sensitive data (API keys, tokens) and conflicting settings (PATH modifications).

**Why it happens:**
`Bun.spawn()` defaults to inheriting `process.env` unless explicit `env` option is provided.

**Prevention:**
```typescript
const ALLOWED_ENV_VARS = ['HOME', 'USER', 'SHELL', 'TERM', 'PATH', 'LANG'];

function spawnAgentPty(cwd: string, shell: string): PTY {
  const cleanEnv = Object.fromEntries(
    ALLOWED_ENV_VARS.map(key => [key, process.env[key]]).filter(([_, v]) => v)
  );

  return spawn(shell, [], {
    env: {
      ...cleanEnv,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
    },
    cwd,
  });
}
```

**Phase Mapping:**
- **Phase 1 (PTY Integration):** Explicitly set environment variables instead of inheriting

---

### Pitfall 8: Terminal Color Escape Sequence Rendering

**What goes wrong:**
Agent output uses 24-bit color (`\e[38;2;R;G;Bm`) but host terminal only supports 256 colors, causing colors to render incorrectly or not at all.

**Why it happens:**
Modern CLI tools (ripgrep, bat, delta) default to 24-bit color. If emulator doesn't support it, colors are ignored or rendered as escape code literals.

**Prevention:**
- Set `COLORTERM=truecolor` in agent environment
- Use terminal emulator that supports 24-bit color (libghostty-vt does)
- Fallback: downsample 24-bit to 256-color palette if host terminal doesn't support truecolor

**Phase Mapping:**
- **Phase 2 (Terminal Emulation):** Verify color support in chosen emulator library

---

### Pitfall 9: Process Group Cleanup on App Crash

**What goes wrong:**
When the main app crashes, orphaned PTY processes remain running. Users see `claude` processes consuming CPU/memory hours after closing the app.

**Why it happens:**
Parent process terminates abruptly (unhandled exception, SIGKILL), leaving PTYs running. PTYs are reparented to `init` but never receive cleanup signals.

**Prevention:**
```typescript
// Register cleanup handler
process.on('uncaughtException', async (error) => {
  console.error('Fatal error:', error);
  await cleanupAllAgents();
  process.exit(1);
});

process.on('SIGINT', async () => {
  await cleanupAllAgents();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await cleanupAllAgents();
  process.exit(0);
});
```

**Phase Mapping:**
- **Phase 1 (PTY Integration):** Implement signal handlers before deploying

---

## Minor Pitfalls

### Pitfall 10: Git Worktree CWD Conflicts

**What goes wrong:**
Multiple agents in the same session worktree conflict when both try to modify the working directory (e.g., both run `git checkout`).

**Why it happens:**
Git worktrees share `.git` directory state. Concurrent operations can corrupt the index.

**Prevention:**
- Document that users should coordinate agent operations (or accept conflicts)
- Future: detect git operations and warn when multiple agents attempt conflicting operations
- Alternative: one agent per worktree (serialize operations)

**Phase Mapping:**
- **Phase 3 (Multi-Agent Coordination):** Add warnings for detected git conflicts

---

### Pitfall 11: Terminal Dimension Mismatch on Session Restore

**What goes wrong:**
Session persists terminal dimensions (80x24). On restore, user's terminal is 120x40. Agent spawns with 80x24, output is formatted for small terminal.

**Why it happens:**
Saved session dimensions are applied to restored PTYs without checking current terminal size.

**Prevention:**
```typescript
function restoreSession(session: Session): void {
  const currentCols = process.stdout.columns;
  const currentRows = process.stdout.rows;

  for (const agent of session.agents) {
    agent.pty.resize(currentCols, currentRows);
    agent.emulator.resize(currentCols, currentRows);
  }
}
```

**Phase Mapping:**
- **Phase 4 (Session Persistence):** Resize PTYs to current terminal dimensions on restore

---

### Pitfall 12: High-Frequency Animation Smearing (bun-pty specific)

**What goes wrong:**
Rapid terminal animations (spinners, progress bars) exhibit visual "smearing" — colors from previous frames persist briefly in wrong positions.

**Why it happens:**
bun-pty's read loop uses a small fixed buffer (4KB) and 8ms polling interval. High-volume output (spinning animations output 20KB+ per frame at 60fps) gets fragmented across multiple reads, each triggering render immediately. Frames are partially rendered before next frame arrives.

**Consequences:**
- Cosmetic issue only — doesn't affect functionality
- Most noticeable with 60fps animations
- Normal shell usage (text editors, command output) is unaffected

**Prevention:**
- Accept as known limitation of bun-pty (documented in openmux)
- Medium-term: fork bun-pty to increase buffer size and add frame-aware batching
- Long-term: wait for Bun native PTY support

**Detection:**
- Single cells appear to "lag behind" during animations
- Colors from previous frames briefly persist in wrong positions
- Only affects high-frequency animations (>30fps)

**Phase Mapping:**
- **Phase 2 (Terminal Emulation):** Document as known limitation
- **Phase 5 (Polish):** Consider bun-pty fork if issue is critical to UX

---

## Phase-Specific Warnings

| Phase | Topic | Likely Pitfall | Mitigation |
|-------|-------|----------------|------------|
| Phase 1 | PTY Spawning | File descriptor leaks | Use `ResourceStack` and `AsyncDisposableStack` from day one |
| Phase 1 | PTY Cleanup | Zombie processes | Kill process groups, not just PTY master FD |
| Phase 2 | Terminal Emulation | Partial escape sequence handling | Use battle-tested parser (libghostty-vt) |
| Phase 2 | Multi-Agent | Input routing conflicts | Design focus modes before implementing keyboard handling |
| Phase 3 | Resize Handling | SIGWINCH race conditions | Debounce resizes, synchronize emulator+PTY atomically |
| Phase 3 | Performance | Emulator buffer overflow | Limit scrollback, yield to event loop, archive to disk |
| Phase 4 | Session Persistence | Dimension mismatch on restore | Resize PTYs to current terminal on restore |
| Phase 4 | Crash Recovery | Orphaned PTYs on crash | Register cleanup on SIGINT/SIGTERM/uncaughtException |

---

## Research Confidence Assessment

| Area | Confidence | Source | Notes |
|------|------------|--------|-------|
| PTY Lifecycle | HIGH | openmux reference + codebase concerns | Patterns validated in production |
| Terminal Emulation | HIGH | openmux libghostty-vt integration | Battle-tested VT parser |
| Input Routing | MEDIUM | openmux keyboard context + training data | Design patterns from openmux, implementation details may vary |
| Performance | MEDIUM | openmux buffering strategies + training data | Specific thresholds need tuning per app |
| bun-pty Issues | HIGH | openmux documented issue (bun-pty-smearing-issue.md) | Confirmed root cause analysis |
| Zombie Processes | MEDIUM | Unix process management patterns + training data | Standard Unix pitfalls, not specific to terminal multiplexers |

---

## Sources

**Reference Implementation:**
- openmux terminal multiplexer (references/openmux/)
  - ARCHITECTURE.md — PTY lifecycle, resource management patterns
  - docs/development/bun-pty-smearing-issue.md — Animation rendering issues
  - docs/architecture/background-sessions.md — Process management and cleanup
  - native/zig-pty/ts/terminal.ts — PTY read loop implementation
  - src/effect/services/pty/session-factory.ts — PTY session creation with cleanup
  - src/effect/resources.ts — ResourceStack and AsyncDisposableStack patterns

**Project Context:**
- .planning/PROJECT.md — Chofer architecture and requirements
- .planning/codebase/CONCERNS.md — Known tech debt and bugs

**Confidence Level:** MEDIUM — Based on proven patterns from production terminal multiplexer (openmux) running on same stack (Bun + Solid.js + @opentui). WebSearch unavailable for external validation, but reference implementation provides authoritative source for Bun-specific PTY pitfalls. Generic Unix process management pitfalls based on training data.
