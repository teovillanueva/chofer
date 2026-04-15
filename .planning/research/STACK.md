# Technology Stack: PTY and Terminal Emulation

**Project:** Chofer
**Research Date:** 2026-04-15
**Confidence:** MEDIUM-HIGH

## Executive Summary

For adding PTY-based terminal emulation to a Bun + Solid.js + @opentui/solid TUI app, the proven 2025-2026 stack is:
1. **zig-pty** (custom Zig FFI library) for PTY spawning and management
2. **libghostty-vt** (Ghostty's VT parser wrapped in Zig) for terminal emulation
3. **Event-driven architecture** for process lifecycle management

This stack is battle-tested in openmux (a production terminal multiplexer built with the same base stack) and addresses known compatibility issues with Bun.

## Core Stack

### PTY Spawning: zig-pty (Custom, Zig-based)

| Aspect | Details |
|--------|---------|
| **Library** | Custom `zig-pty` (extracted from openmux reference) |
| **Version** | 0.1.0 (from reference codebase) |
| **Language** | Pure Zig with TypeScript FFI wrapper |
| **Binary Size** | ~53KB (vs ~570KB for Rust alternatives) |
| **Confidence** | HIGH |

**Why zig-pty:**
- **Bun FFI compatible** — Built specifically for Bun's FFI system (`bun:ffi`)
- **Pure Zig** — No external dependencies, direct POSIX syscalls
- **Proven in production** — Powers openmux (same UI framework)
- **Performance** — Direct syscalls, no overhead from Node.js C++ addons
- **Feature complete** for Chofer's needs:
  - PTY spawning (`bun_pty_spawn`, `bun_pty_spawn_async`)
  - Read/write operations with UTF-8 streaming
  - Terminal resize with pixel dimensions
  - Process tracking (foreground PID, CWD, process name)
  - Event-based lifecycle (onData, onExit, onForegroundProcessChange)
  - Async spawning to prevent UI stutter on process creation

**Key APIs:**
```typescript
import { Terminal, spawn, spawnAsync } from 'zig-pty';

// Synchronous spawn
const term = new Terminal("bash", [], {
  cols: 80,
  rows: 24,
  cwd: "/path/to/worktree",
  env: { /* custom env */ }
});

// Async spawn (preferred - prevents UI blocking on fork)
const term = await spawnAsync("claude", [], { cols: 80, rows: 24 });

term.onData((data: string) => { /* handle output */ });
term.onExit(({ exitCode }) => { /* handle exit */ });
term.write("input data\n");
term.resize(cols, rows);
term.kill('SIGTERM');
```

**Source:** `/Users/teovillanueva/chofer/references/openmux/native/zig-pty/`

### Alternatives Considered: PTY

| Alternative | Why NOT |
|-------------|---------|
| **node-pty** | Incompatible with Bun — depends on V8/libuv APIs not available in Bun. Confirmed by openmux investigation and GitHub issues. |
| **bun-pty** (npm package) | Known read-loop issues causing visual smearing with high-frequency output (documented in openmux). Uses Rust portable-pty with 4KB buffer + 8ms polling that fragments frames. |
| **@zenyr/bun-pty** | Same underlying portable-pty library as bun-pty, same fragmentation issues. |
| **Bun native PTY** | Not available as of 2025-2026. Bun.spawn() exists but has no PTY mode. |

**Confidence:** HIGH (directly verified in reference codebase and documentation)

---

### Terminal Emulation: libghostty-vt (Ghostty VT Parser)

| Aspect | Details |
|--------|---------|
| **Library** | libghostty-vt (Ghostty's VT parser) via `zig-ghostty-wrapper` |
| **Version** | Tracks Ghostty submodule (latest stable from vendor/ghostty) |
| **Language** | Zig wrapper around Ghostty's Zig VT implementation |
| **Confidence** | HIGH |

**Why libghostty-vt:**
- **Production-grade VT parser** — From Ghostty terminal emulator, handles full VT100/VT220/xterm/modern escape sequences
- **Stateful emulator** — Maintains screen buffer, cursor position, colors, scrollback, alternate screen
- **Dirty-state optimization** — Tracks which rows changed for efficient rendering
- **Feature-rich:**
  - Full ANSI/VT escape sequence parsing
  - Scrollback buffer management (configurable limit)
  - Alternate screen support
  - Mouse tracking modes
  - Kitty graphics protocol (images in terminal)
  - Search capabilities
  - Color palette configuration
- **FFI-friendly** — Exposes C-compatible API via Zig wrapper
- **Proven with @opentui** — Used in openmux with same UI framework

**Key APIs:**
```typescript
import { GhosttyVtTerminal } from './ghostty-vt/terminal';

const term = new GhosttyVtTerminal(cols, rows, {
  scrollbackLimit: 10000,
  fgColor: 0xffffff,
  bgColor: 0x000000,
  palette: [/* 16 ANSI colors */]
});

// Write PTY data to emulator
term.write(ptyData);

// Check for changes and get dirty state
const dirtyState = term.update();
if (dirtyState !== 0) {
  // Re-render needed
  const cells = term.getViewport(); // Array of GhosttyCell
  const cursor = term.getCursor();
  // ... render to @opentui
  term.markClean();
}

// Handle resize
term.resize(newCols, newRows);

// Cleanup
term.free();
```

**Cell structure** (what gets rendered):
```typescript
interface GhosttyCell {
  codepoint: number;     // Unicode codepoint
  fg_r: number;          // Foreground RGB
  fg_g: number;
  fg_b: number;
  bg_r: number;          // Background RGB
  bg_g: number;
  bg_b: number;
  flags: number;         // Bold, italic, underline, etc.
  width: number;         // Cell width (1 or 2 for wide chars)
  hyperlink_id: number;  // OSC 8 hyperlink support
  grapheme_len: number;  // Grapheme cluster length
}
```

**Source:** `/Users/teovillanueva/chofer/references/openmux/native/zig-ghostty-wrapper/` and `/Users/teovillanueva/chofer/references/openmux/src/terminal/ghostty-vt/`

### Alternatives Considered: Terminal Emulation

| Alternative | Why NOT |
|-------------|---------|
| **xterm.js headless** | Designed for browser, heavy dependencies (230+ npm packages), expects DOM/browser APIs. Not optimized for native terminal rendering. |
| **Custom VT parser** | Reinventing the wheel. VT parsing is complex (thousands of escape sequences, edge cases). Ghostty VT is battle-tested and maintained. |
| **vtparse (Rust)** | Would require Rust FFI setup, additional build complexity. Ghostty VT already proven with Bun + OpenTUI. |
| **node-ansiparser** | Parsing only, no emulator state. Would need to build screen buffer, cursor tracking, scrollback, etc. on top. |

**Confidence:** HIGH (proven in reference codebase with same UI framework)

---

## Process Lifecycle Management

### Pattern: Event-Driven Architecture

**Recommended approach** (from openmux):

```typescript
// Agent lifecycle state machine
type AgentStatus = 'starting' | 'running' | 'stopped' | 'error';

interface Agent {
  id: string;
  sessionId: string;
  command: 'claude' | 'codex';
  status: AgentStatus;
  pid?: number;
  exitCode?: number;
}

// Lifecycle management
class AgentManager {
  private ptys = new Map<string, Terminal>();
  private emulators = new Map<string, GhosttyVtTerminal>();

  async spawnAgent(agent: Agent, cwd: string): Promise<void> {
    // Use async spawn to avoid UI blocking
    const pty = await spawnAsync(agent.command, [], {
      cols: 80,
      rows: 24,
      cwd,
      env: { ...process.env, TERM: 'xterm-256color' }
    });

    const emulator = new GhosttyVtTerminal(80, 24);

    pty.onData((data) => {
      emulator.write(data);
      // Trigger UI update
      this.notifyDirty(agent.id);
    });

    pty.onExit(({ exitCode }) => {
      // Update agent status
      updateAgentStatus(agent.id, 'stopped', exitCode);
      // Keep agent in list (per requirements)
      this.cleanup(agent.id);
    });

    this.ptys.set(agent.id, pty);
    this.emulators.set(agent.id, emulator);
    updateAgentStatus(agent.id, 'running', pty.pid);
  }

  writeToAgent(agentId: string, input: string): void {
    const pty = this.ptys.get(agentId);
    if (pty) pty.write(input);
  }

  resizeAgent(agentId: string, cols: number, rows: number): void {
    const pty = this.ptys.get(agentId);
    const emulator = this.emulators.get(agentId);
    if (pty) pty.resize(cols, rows);
    if (emulator) emulator.resize(cols, rows);
  }

  killAgent(agentId: string, signal = 'SIGTERM'): void {
    const pty = this.ptys.get(agentId);
    if (pty) pty.kill(signal);
  }

  private cleanup(agentId: string): void {
    const emulator = this.emulators.get(agentId);
    if (emulator) {
      emulator.free(); // Free native memory
      this.emulators.delete(agentId);
    }
    this.ptys.delete(agentId);
  }
}
```

**Key patterns:**
- **Async spawning** — Use `spawnAsync()` to prevent UI freeze on process creation
- **Event-driven** — PTY onData → emulator write → UI dirty flag → render
- **Status tracking** — starting → running (on spawn) → stopped (on exit, keep in list)
- **Memory management** — Call `emulator.free()` on cleanup to release native memory
- **Input forwarding** — Active/focused agent gets keyboard input via `pty.write()`

---

## Integration with OpenTUI + Solid.js

### Rendering Pipeline

```
PTY data → GhosttyVtTerminal → Dirty state check → Solid.js reactive update → @opentui rendering
```

**Key integration points:**

1. **SolidJS Store for agent state:**
```typescript
const [state, setState] = createStore({
  agents: [] as Agent[],
  activeAgentId: null as string | null,
  dirtyAgents: new Set<string>()
});
```

2. **Reactive dirty tracking:**
```typescript
createEffect(() => {
  // Runs when dirtyAgents changes
  state.dirtyAgents.forEach(agentId => {
    const emulator = emulators.get(agentId);
    if (!emulator) return;

    const dirtyState = emulator.update();
    if (dirtyState !== 0) {
      renderTerminalView(agentId, emulator);
      emulator.markClean();
    }
  });

  // Clear dirty set after processing
  setState('dirtyAgents', new Set());
});
```

3. **OpenTUI terminal rendering:**
```typescript
function TerminalView(props: { agentId: string }) {
  const emulator = emulators.get(props.agentId);
  const cells = emulator?.getViewport() || [];
  const cursor = emulator?.getCursor() || { x: 0, y: 0, visible: false };

  return (
    <Box>
      {/* Render cells row by row */}
      <For each={chunkArray(cells, cols)}>
        {(row, rowIndex) => (
          <Box>
            <For each={row}>
              {(cell) => (
                <Text
                  color={rgbToHex(cell.fg_r, cell.fg_g, cell.fg_b)}
                  backgroundColor={rgbToHex(cell.bg_r, cell.bg_g, cell.bg_b)}
                  bold={(cell.flags & BOLD_FLAG) !== 0}
                  italic={(cell.flags & ITALIC_FLAG) !== 0}
                  underline={(cell.flags & UNDERLINE_FLAG) !== 0}
                >
                  {String.fromCodePoint(cell.codepoint)}
                </Text>
              )}
            </For>
          </Box>
        )}
      </For>
      {/* Render cursor if visible */}
      {cursor.visible && <Cursor x={cursor.x} y={cursor.y} />}
    </Box>
  );
}
```

**Performance considerations** (from openmux):
- **Dirty-row optimization** — Only re-render changed rows via `emulator.isRowDirty(y)`
- **Cell pooling** — GhosttyVtTerminal reuses cell array to reduce allocations
- **Batch updates** — Collect multiple onData events before triggering render
- **Viewport-only rendering** — Don't render scrollback until user scrolls

---

## Build Configuration

### Dependencies

**Add to package.json:**
```json
{
  "dependencies": {
    "solid-js": "^1.9.9",
    "@opentui/core": "^0.1.99",
    "@opentui/solid": "^0.1.99",
    "pino": "^10.3.1"
  },
  "devDependencies": {
    "typescript": "^6.0.2"
  }
}
```

**Note:** zig-pty and zig-ghostty-wrapper are **not npm packages** — they're custom Zig libraries built from source.

### Build Process

**Required steps:**

1. **Copy Zig sources** from openmux reference:
   - `references/openmux/native/zig-pty/` → `native/zig-pty/`
   - `references/openmux/native/zig-ghostty-wrapper/` → `native/zig-ghostty-wrapper/`
   - `references/openmux/vendor/ghostty/` → `vendor/ghostty/` (Git submodule)

2. **Build Zig libraries:**
```bash
# Build zig-pty
cd native/zig-pty
zig build -Doptimize=ReleaseFast
# Produces: zig-out/lib/libzig_pty.dylib (macOS) or .so (Linux)

# Build zig-ghostty-wrapper
cd ../zig-ghostty-wrapper
zig build -Doptimize=ReleaseFast
# Produces: zig-out/lib/libghostty-vt.dylib (macOS) or .so (Linux)
```

3. **TypeScript wrapper compilation:**
```bash
# Build TS wrapper for zig-pty
cd native/zig-pty
bun build ./ts/index.ts --outdir ./dist --target bun

# Import in Chofer code:
# import { Terminal, spawnAsync } from '../native/zig-pty/dist/index.js';
```

4. **Platform-specific notes:**
   - **macOS:** Requires libproc (system library, no install needed)
   - **Linux:** Standard POSIX APIs
   - **Cross-compilation:** Zig supports cross-compilation trivially:
     ```bash
     zig build -Doptimize=ReleaseFast -Dtarget=x86_64-linux
     zig build -Doptimize=ReleaseFast -Dtarget=aarch64-linux
     ```

### Build Script Integration

**Add to package.json:**
```json
{
  "scripts": {
    "build:native": "./scripts/build-native.sh",
    "build": "bun run build:native && bun build src/index.tsx --outdir dist --target bun",
    "dev": "bun run build:native && bun run --watch src/index.tsx",
    "clean:native": "rm -rf native/*/zig-out native/*/dist native/*/.zig-cache"
  }
}
```

**scripts/build-native.sh:**
```bash
#!/bin/bash
set -e

echo "Building zig-pty..."
cd native/zig-pty
zig build -Doptimize=ReleaseFast
bun build ./ts/index.ts --outdir ./dist --target bun
cd ../..

echo "Building zig-ghostty-wrapper..."
cd native/zig-ghostty-wrapper
zig build -Doptimize=ReleaseFast
cd ../..

echo "Native libraries built successfully"
```

---

## Platform Requirements

### Development Environment

| Requirement | Version | Notes |
|-------------|---------|-------|
| **Bun** | ≥1.0.0 | Runtime, package manager, FFI support |
| **Zig** | ≥0.11.0 | For building native PTY/emulator libraries |
| **Git** | Any | For repository operations and submodules |
| **TypeScript** | ^6.0.2 | Peer dependency |

### Runtime Requirements

| Platform | Requirements |
|----------|-------------|
| **macOS** | macOS 10.15+ (for libproc), x86_64 or arm64 |
| **Linux** | glibc 2.17+ (or musl), x86_64 or arm64, /proc filesystem |
| **Windows** | Not supported in openmux reference (PTY APIs are POSIX-specific) |

### File System Layout

```
~/.chofer/
├── data.db              # SQLite (existing)
├── repositories/        # Cloned repos (existing)
├── sessions/            # Git worktrees (existing)
└── chofer.log           # Pino logs (existing)

<project>/
├── native/
│   ├── zig-pty/
│   │   ├── src/         # Zig source
│   │   ├── ts/          # TypeScript FFI wrapper
│   │   ├── zig-out/lib/ # Built .dylib/.so
│   │   └── dist/        # Built TypeScript
│   └── zig-ghostty-wrapper/
│       ├── src/         # Zig wrapper source
│       ├── zig-out/lib/ # Built .dylib/.so
│       └── include/     # C headers (for FFI)
└── vendor/
    └── ghostty/         # Git submodule (Ghostty VT library)
```

---

## Known Issues & Mitigations

### Issue 1: High-Frequency Output Smearing

**Problem:** Rapid animations (spinners, progress bars) may exhibit visual "smearing" due to PTY read loop chunking.

**Impact:** Cosmetic only, doesn't affect functionality. Most noticeable with 60fps animations outputting 20KB+ per frame.

**Mitigation:**
- zig-pty's streaming TextDecoder reduces smearing vs naive `toString()`
- Use 64KB read buffer (zig-pty default) vs 4KB in bun-pty
- Batch PTY data events before triggering emulator write (5-10ms debounce)

**Source:** `/Users/teovillanueva/chofer/references/openmux/docs/development/bun-pty-smearing-issue.md`

**Confidence:** HIGH (documented in reference codebase)

### Issue 2: Memory Management

**Problem:** GhosttyVtTerminal allocates native memory that must be manually freed.

**Mitigation:**
- Call `emulator.free()` in cleanup handlers
- Use SolidJS `onCleanup()` lifecycle for automatic cleanup
- Track emulators in a Map, clean up on agent removal

**Example:**
```typescript
onCleanup(() => {
  const emulator = emulators.get(agentId);
  if (emulator) {
    emulator.free();
    emulators.delete(agentId);
  }
});
```

### Issue 3: Terminal Resize Race Conditions

**Problem:** Terminal dimension changes need to propagate to both PTY and emulator.

**Mitigation:**
- Resize emulator first, then PTY (order matters)
- Debounce resize events (terminal resize can fire rapidly)
- Clear dirty state after resize

**Example:**
```typescript
let resizeTimeout: Timer;

function handleResize(cols: number, rows: number) {
  clearTimeout(resizeTimeout);
  resizeTimeout = setTimeout(() => {
    const emulator = emulators.get(activeAgentId);
    const pty = ptys.get(activeAgentId);

    // Order: emulator first, then PTY
    if (emulator) emulator.resize(cols, rows);
    if (pty) pty.resize(cols, rows);
  }, 100); // 100ms debounce
}
```

---

## Testing Strategy

### Unit Tests

**PTY spawning:**
```typescript
test('spawns PTY with correct dimensions', async () => {
  const pty = await spawnAsync('echo', ['hello'], { cols: 80, rows: 24 });
  expect(pty.cols).toBe(80);
  expect(pty.rows).toBe(24);
  expect(pty.pid).toBeGreaterThan(0);
  pty.kill();
});
```

**Terminal emulation:**
```typescript
test('handles ANSI escape sequences', () => {
  const term = new GhosttyVtTerminal(80, 24);
  term.write('\x1b[31mRed text\x1b[0m');
  term.update();
  const cells = term.getViewport();

  // First cell should be red 'R'
  expect(cells[0].codepoint).toBe(82); // 'R'
  expect(cells[0].fg_r).toBe(/* red value */);

  term.free();
});
```

### Integration Tests

**Agent lifecycle:**
```typescript
test('agent lifecycle: spawn → running → stopped', async () => {
  const agent = createAgent({ command: 'bash' });

  await spawnAgent(agent, '/tmp');
  expect(agent.status).toBe('running');

  await killAgent(agent.id);
  // Wait for onExit event
  await waitForStatus(agent.id, 'stopped');

  expect(agent.status).toBe('stopped');
  expect(agent.exitCode).toBeDefined();
});
```

**Input forwarding:**
```typescript
test('forwards input to active agent', async () => {
  const agent = await spawnTestAgent('cat'); // Echo input back
  const output: string[] = [];

  subscribeToAgentOutput(agent.id, (data) => output.push(data));

  writeToAgent(agent.id, 'test input\n');
  await waitForOutput(output, 'test input');

  expect(output.join('')).toContain('test input');
});
```

---

## Migration Path from Openmux

### Files to Extract (in priority order)

1. **PTY layer** (essential):
   - `native/zig-pty/` — Complete directory
   - Copy build.zig, Zig sources, TypeScript wrapper

2. **Terminal emulation** (essential):
   - `native/zig-ghostty-wrapper/` — Complete directory
   - `vendor/ghostty/` — Git submodule (init + update)
   - `src/terminal/ghostty-vt/terminal.ts` — TypeScript wrapper
   - `src/terminal/ghostty-vt/types.ts` — Type definitions
   - `src/terminal/ghostty-vt/ffi.ts` — FFI bindings

3. **Utilities** (optional but recommended):
   - `src/terminal/emulator-utils/` — Utility functions (dirty state, cell helpers)
   - `src/terminal/input-handler.ts` — Keyboard input → ANSI sequences
   - `src/terminal/title-parser.ts` — Extract window titles from OSC sequences

4. **Error handling** (if adopting errore pattern):
   - `src/effect/errors.ts` — Tagged error definitions
   - `src/effect/resources.ts` — ResourceStack (using + defer patterns)

### Adaptation Steps

1. **Strip openmux-specific features:**
   - Remove shim/detach logic (not needed in Chofer v1)
   - Remove workspace/pane layout code (Chofer has simpler agent list)
   - Remove session persistence features (Chofer uses different model)

2. **Integrate with Chofer's data model:**
   - Map openmux PTY sessions → Chofer agents
   - Use existing SQLite agent table, add `pid`, `status`, `exitCode` columns
   - Integrate with existing SessionContext instead of openmux SessionBridge

3. **Adapt UI rendering:**
   - Replace openmux PaneContainer → Chofer ContentArea
   - Use existing TabBar for agent switching
   - Render terminal cells in ContentArea when agent is active

---

## Future Considerations

### v2 Features (out of scope for initial implementation)

- **Background persistence** — Detach/reattach like openmux shim (complex, defer)
- **Multiplexing** — Multiple terminals in split panes (Chofer shows one agent at a time in v1)
- **Scrollback search** — Ghostty VT supports it, needs UI layer
- **Kitty graphics** — Images in terminal (Ghostty VT supports it, needs renderer)
- **Copy/paste** — Text selection in terminal view (openmux has implementation to extract)

### Monitoring Upstream

- **Bun native PTY** — Watch for `Bun.spawn({ pty: true })` in future Bun releases
- **Ghostty updates** — openmux tracks as submodule, easy to update
- **zig-pty improvements** — If openmux releases as standalone package, migrate to it

---

## Installation Instructions

### Quick Start

```bash
# 1. Clone Chofer
git clone <chofer-repo>
cd chofer

# 2. Copy native libraries from openmux reference
./scripts/setup-native.sh  # Script to copy zig-pty, zig-ghostty-wrapper, vendor/ghostty

# 3. Build native libraries
bun run build:native

# 4. Install dependencies
bun install

# 5. Run in dev mode
bun run dev
```

### Manual Setup (if scripts not available)

```bash
# Copy PTY library
cp -r references/openmux/native/zig-pty native/

# Copy terminal emulator
cp -r references/openmux/native/zig-ghostty-wrapper native/

# Initialize Ghostty submodule
git submodule add https://github.com/ghostty-org/ghostty vendor/ghostty
git submodule update --init --recursive

# Build native libraries
cd native/zig-pty && zig build -Doptimize=ReleaseFast && cd ../..
cd native/zig-ghostty-wrapper && zig build -Doptimize=ReleaseFast && cd ../..

# Build TypeScript wrappers
cd native/zig-pty && bun build ./ts/index.ts --outdir ./dist --target bun && cd ../..
```

---

## Confidence Assessment

| Component | Confidence | Rationale |
|-----------|------------|-----------|
| **zig-pty** | HIGH | Proven in openmux production, complete reference implementation available |
| **libghostty-vt** | HIGH | Battle-tested VT parser, used in Ghostty terminal and openmux |
| **Bun FFI integration** | HIGH | Reference codebase shows working FFI bindings |
| **OpenTUI rendering** | MEDIUM-HIGH | Openmux proves it works, but need to adapt to Chofer's simpler layout |
| **Process lifecycle** | HIGH | Standard event-driven pattern, well-documented in openmux |
| **Build process** | MEDIUM | Requires Zig toolchain setup, cross-platform considerations |
| **Platform support** | MEDIUM | macOS/Linux proven in openmux, Windows unsupported (POSIX PTY APIs) |

---

## Sources

1. **Openmux reference codebase** — `/Users/teovillanueva/chofer/references/openmux/`
   - `native/zig-pty/` — PTY implementation
   - `native/zig-ghostty-wrapper/` — Terminal emulator wrapper
   - `src/terminal/ghostty-vt/` — TypeScript integration
   - `docs/development/bun-pty-smearing-issue.md` — Known issues
   - `package.json` — Dependency versions
   - `CLAUDE.md` — Architecture and patterns

2. **Project context** — `/Users/teovillanueva/chofer/.planning/PROJECT.md`

3. **Current stack** — `/Users/teovillanueva/chofer/.planning/codebase/STACK.md`

---

*Research conducted 2026-04-15. Based on openmux 0.3.81 reference implementation (Bun 1.1.15, Solid.js 1.9.12, @opentui 0.1.99).*
